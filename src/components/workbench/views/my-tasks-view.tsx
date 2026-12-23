'use client'

import * as React from 'react'
import dynamic from 'next/dynamic'
import { useRouter, useSearchParams } from 'next/navigation'
import { format, isToday } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Plus, ChevronDown, ChevronRight, MoreHorizontal, Trash2, Pencil, Copy, Check, ListTodo } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ShortcutKeycap } from '@/components/ui/shortcut-keycap'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import {
    getFilteredTasks,
    getCrossWorkspaceProjects,
    type MyTask,
    type CrossWorkspaceProject,
} from '@/app/actions/dashboard'
import { createTask, updateTask, deleteTask } from '@/app/actions/task'
import { getWorkspaceAssignableMembers } from '@/app/actions/workspace'
import { getProjectPhases, getWorkspaceProjects } from '@/app/actions/project'
import { PrioritySignal } from '@/components/task/priority-signal'
import { StatusToggle } from '@/components/task/status-toggle'
import { AssigneeSelector, type Member } from '@/components/task/assignee-selector'
import type { TaskFormData, TaskFormDialogProps } from '@/components/task/task-form-dialog'
import type { PhaseData } from '@/components/task/phase-selector'
import { TaskFilter, type TaskFilterValues } from '@/components/task/task-filter'
import { TaskDisplayOptions, type DisplayOptions, type OrderBy, DEFAULT_DISPLAY_OPTIONS } from '@/components/task/task-display-options'
import { toast } from 'sonner'
import type { TaskPriority, TaskStatus } from '@prisma/client'
import { useTaskNavigationStore } from '@/stores/task-navigation-store'
import { useUIStore } from '@/stores/ui-store'
import { useSession } from 'next-auth/react'
import { useRealtimeEvents, useRealtimeRefresh } from '@/hooks/use-realtime'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { RealtimeEventType } from '@/lib/realtime/types'
import { formatTaskCode } from '@/lib/identifier'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { useElementWidth } from '@/hooks/use-element-width'
import { doesTaskIntersectDisplayedDates } from '@/lib/task-schedule'
import { isTimelineTodoTask } from '@/lib/task-timeline'
import { markStartup, measureStartup, scheduleAfterFirstPaint } from '@/lib/startup-performance'
import {
    findAssignedMember,
    getAssignedMemberKey,
    mapWorkspaceAssignableMemberToOption,
    parseAssignableMemberKey,
    type WorkspaceAssignableMemberRecord,
} from '@/lib/assignable-members'

function TaskSubviewLoadingFallback() {
    return (
        <div className="flex h-full items-center justify-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
    )
}

const TaskFormDialog = dynamic<TaskFormDialogProps>(
    () => import('@/components/task/task-form-dialog').then(mod => mod.TaskFormDialog),
    { ssr: false }
)

const TaskTimelineView = dynamic(
    () => import('@/components/task/task-timeline-view').then(mod => mod.TaskTimelineView),
    {
        ssr: false,
        loading: TaskSubviewLoadingFallback,
    }
)

const DailyTimeline = dynamic(
    () => import('@/components/dashboard/daily-timeline').then(mod => mod.DailyTimeline),
    {
        ssr: false,
        loading: TaskSubviewLoadingFallback,
    }
)

// 分组状态图标
const GROUP_STATUS_ICONS: Record<string, React.ReactNode> = {
    TODO: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        </svg>
    ),
    IN_PROGRESS: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 1A7 7 0 0 1 8 15V8Z" fill="currentColor" />
        </svg>
    ),
    DONE: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="8" fill="currentColor" />
            <path d="M5 8.5L7 10.5L11 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-background" />
        </svg>
    ),
    ARCHIVED: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="8" fill="currentColor" />
            <path d="M5.5 5.5L10.5 10.5M5.5 10.5L10.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-background" />
        </svg>
    ),
    BACKLOG: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path d="M5 8H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
    ),
    DELETED: (
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-destructive" />
        </svg>
    ),
}

interface MyTasksViewProps {
    workspaceId?: string
    isFocused?: boolean
    initialTasks?: {
        userId: string
        workspaceId: string
        tab: BackendTaskTab
        tasks: MyTask[]
        fetchedAt?: string
    } | null
}

type TaskTab = 'assigned' | 'created' | 'subscribed' | 'inbox' | 'all'
type BackendTaskTab = 'assigned' | 'inbox' | 'all'

// localStorage key for display options persistence
const DISPLAY_OPTIONS_STORAGE_KEY = 'sme-task-display-options'
const STATUS_COLLAPSED_GROUPS_STORAGE_KEY = 'sme-task-status-collapsed-groups'
const TASK_LIST_CACHE_VERSION = 1
const TASK_LIST_CACHE_PREFIX = `startnoow:my-tasks:v${TASK_LIST_CACHE_VERSION}`
const TASK_LIST_CACHE_TTL_MS = 1000 * 60 * 10
const TASK_LIST_CACHE_LIMIT = 200

type StoredTaskList = {
    cachedAt: number
    userId: string
    workspaceId: string
    tab: BackendTaskTab
    tasks: MyTask[]
}

type TaskGroup = {
    key: string
    title: string
    tasks: MyTask[]
    status?: TaskStatus
}

const VALID_VIEW_MODES = new Set<DisplayOptions['viewMode']>(['list', 'board', 'timeline', 'schedule'])
const VALID_GROUP_BY_VALUES = new Set<DisplayOptions['groupBy']>(['status', 'priority', 'assignee', 'project'])
const VALID_ORDER_BY_VALUES = new Set<OrderBy>(['startTime', 'createdAt', 'updatedAt', 'dueDate', 'priority', 'status'])
const VALID_ORDER_DIRECTIONS = new Set<DisplayOptions['orderDirection']>(['asc', 'desc'])
const DATE_GROUP_ORDER_BY_VALUES = new Set<OrderBy>(['startTime', 'createdAt', 'updatedAt', 'dueDate'])

const STATUS_GROUP_ORDER: { status: TaskStatus; title: string }[] = [
    { status: 'IN_PROGRESS', title: '进行中' },
    { status: 'TODO', title: '未启动' },
    { status: 'BACKLOG', title: '已延期' },
    { status: 'DONE', title: '已完成' },
    { status: 'ARCHIVED', title: '已取消' },
]
const DEFAULT_STATUS_COLLAPSED_GROUP_KEYS = new Set<string>(['ARCHIVED'])

const PRIORITY_GROUP_ORDER: { priority: TaskPriority; title: string }[] = [
    { priority: 'URGENT', title: '紧急' },
    { priority: 'HIGH', title: '高' },
    { priority: 'MEDIUM', title: '中' },
    { priority: 'LOW', title: '低' },
    { priority: 'NONE', title: '无' },
]

const STATUS_SORT_RANK: Record<TaskStatus, number> = {
    IN_PROGRESS: 0,
    TODO: 1,
    BACKLOG: 2,
    DONE: 3,
    ARCHIVED: 4,
    DELETED: 5,
}

const PRIORITY_SORT_RANK: Record<TaskPriority, number> = {
    URGENT: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
    NONE: 4,
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function isStatusGroupKey(value: unknown): value is TaskStatus {
    return typeof value === 'string' && STATUS_GROUP_ORDER.some(group => group.status === value)
}

function normalizeDisplayOptions(value: unknown): DisplayOptions | null {
    if (!isRecord(value)) return null

    const legacyCreatedAtDefault =
        value.viewMode === 'list' &&
        value.groupBy === 'status' &&
        value.orderBy === 'createdAt' &&
        value.orderDirection === 'desc'
    const legacyStartTimeAscendingDefault =
        value.viewMode === 'list' &&
        value.groupBy === 'status' &&
        value.orderBy === 'startTime' &&
        value.orderDirection === 'asc'

    if (legacyCreatedAtDefault || legacyStartTimeAscendingDefault) {
        return DEFAULT_DISPLAY_OPTIONS
    }

    return {
        viewMode: VALID_VIEW_MODES.has(value.viewMode as DisplayOptions['viewMode'])
            ? value.viewMode as DisplayOptions['viewMode']
            : DEFAULT_DISPLAY_OPTIONS.viewMode,
        groupBy: VALID_GROUP_BY_VALUES.has(value.groupBy as DisplayOptions['groupBy'])
            ? value.groupBy as DisplayOptions['groupBy']
            : DEFAULT_DISPLAY_OPTIONS.groupBy,
        orderBy: VALID_ORDER_BY_VALUES.has(value.orderBy as OrderBy)
            ? value.orderBy as OrderBy
            : DEFAULT_DISPLAY_OPTIONS.orderBy,
        orderDirection: VALID_ORDER_DIRECTIONS.has(value.orderDirection as DisplayOptions['orderDirection'])
            ? value.orderDirection as DisplayOptions['orderDirection']
            : DEFAULT_DISPLAY_OPTIONS.orderDirection,
    }
}

function getTaskDateValue(task: MyTask, orderBy: OrderBy): Date | null {
    switch (orderBy) {
        case 'startTime':
            return task.startTime ? new Date(task.startTime) : null
        case 'dueDate':
            return task.dueDate ? new Date(task.dueDate) : null
        case 'updatedAt':
            return new Date(task.updatedAt)
        case 'createdAt':
        default:
            return new Date(task.createdAt)
    }
}

function getNoDateGroupTitle(orderBy: OrderBy): string {
    switch (orderBy) {
        case 'startTime':
            return '无开始时间'
        case 'dueDate':
            return '无结束日期'
        case 'updatedAt':
            return '无更新时间'
        case 'createdAt':
        default:
            return '无创建时间'
    }
}

function getDateGroupMeta(date: Date | null, orderBy: OrderBy) {
    if (!date) {
        return {
            key: `${orderBy}:none`,
            title: getNoDateGroupTitle(orderBy),
        }
    }

    const groupDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const weekday = format(groupDate, 'eee', { locale: zhCN })

    return {
        key: `${orderBy}:${format(groupDate, 'yyyy-MM-dd')}`,
        title: isToday(groupDate)
            ? `今天 ${weekday}`
            : format(groupDate, 'M月d日 eee', { locale: zhCN }),
    }
}

function getDateGroupDateFromKey(groupKey: string, orderBy: OrderBy): Date | null {
    const prefix = `${orderBy}:`
    if (!groupKey.startsWith(prefix)) return null

    const dateValue = groupKey.slice(prefix.length)
    if (dateValue === 'none') return null

    return parseDashboardDateParam(dateValue)
}

function getPreferredDateGroupKey(groups: TaskGroup[], orderBy: OrderBy, now = new Date()): string | null {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const dateGroups = groups
        .map(group => ({
            group,
            date: getDateGroupDateFromKey(group.key, orderBy),
        }))
        .filter((entry): entry is { group: TaskGroup; date: Date } => entry.date !== null)

    if (dateGroups.length === 0) return null

    const todayGroup = dateGroups.find(entry => entry.date.getTime() === today)
    if (todayGroup) return todayGroup.group.key

    const futureGroups = dateGroups
        .filter(entry => entry.date.getTime() > today)
        .sort((a, b) => a.date.getTime() - b.date.getTime())

    if (futureGroups.length > 0) {
        return futureGroups[0].group.key
    }

    const pastGroups = dateGroups
        .filter(entry => entry.date.getTime() < today)
        .sort((a, b) => b.date.getTime() - a.date.getTime())

    return pastGroups[0]?.group.key ?? null
}

function compareOptionalTime(aTime: number | null, bTime: number | null, direction: DisplayOptions['orderDirection']) {
    if (aTime === null && bTime === null) return 0
    if (aTime === null) return 1
    if (bTime === null) return -1

    const multiplier = direction === 'asc' ? 1 : -1
    return (aTime - bTime) * multiplier
}

function compareTasksByDisplayOptions(a: MyTask, b: MyTask, options: Pick<DisplayOptions, 'orderBy' | 'orderDirection'>) {
    const { orderBy, orderDirection } = options
    const multiplier = orderDirection === 'asc' ? 1 : -1
    let comparison = 0

    switch (orderBy) {
        case 'startTime':
        case 'dueDate':
        case 'createdAt':
        case 'updatedAt': {
            const aDate = getTaskDateValue(a, orderBy)
            const bDate = getTaskDateValue(b, orderBy)
            comparison = compareOptionalTime(aDate?.getTime() ?? null, bDate?.getTime() ?? null, orderDirection)
            break
        }
        case 'priority':
            comparison = (PRIORITY_SORT_RANK[a.priority] - PRIORITY_SORT_RANK[b.priority]) * multiplier
            break
        case 'status':
            comparison = (STATUS_SORT_RANK[a.status] - STATUS_SORT_RANK[b.status]) * multiplier
            break
    }

    if (comparison !== 0) return comparison

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
}

function sortTasksByDisplayOptions(tasks: MyTask[], options: Pick<DisplayOptions, 'orderBy' | 'orderDirection'>) {
    return [...tasks].sort((a, b) => compareTasksByDisplayOptions(a, b, options))
}

function formatGroupCompletionCount(tasks: MyTask[]) {
    const completed = tasks.filter(task => task.status === 'DONE').length
    return `${completed}/${tasks.length}`
}

function parseDashboardDateParam(value: string | null): Date | null {
    if (!value) return null

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return null

    const [, year, month, day] = match
    const parsed = new Date(Number(year), Number(month) - 1, Number(day))

    if (
        parsed.getFullYear() !== Number(year) ||
        parsed.getMonth() !== Number(month) - 1 ||
        parsed.getDate() !== Number(day)
    ) {
        return null
    }

    return parsed
}

function getBackendTaskTab(tab: TaskTab): BackendTaskTab {
    return tab === 'assigned' || tab === 'inbox' || tab === 'all' ? tab : 'all'
}

function getTaskListCacheKey(userId: string, workspaceId: string, tab: BackendTaskTab) {
    return `${TASK_LIST_CACHE_PREFIX}:${userId}:${workspaceId}:${tab}`
}

function parseTaskDate(value: unknown): Date | null {
    if (!value) return null

    const date = value instanceof Date ? value : new Date(String(value))
    return Number.isNaN(date.getTime()) ? null : date
}

function normalizeCachedTask(task: MyTask): MyTask {
    return {
        ...task,
        dueDate: parseTaskDate(task.dueDate),
        startTime: parseTaskDate(task.startTime),
        endTime: parseTaskDate(task.endTime),
        reminderTime: parseTaskDate(task.reminderTime),
        createdAt: parseTaskDate(task.createdAt) ?? new Date(),
        updatedAt: parseTaskDate(task.updatedAt) ?? new Date(),
        weeklyPlanIds: task.weeklyPlanIds ?? [],
        weeklyPlans: (task.weeklyPlans ?? []).map(plan => ({
            ...plan,
            startDate: parseTaskDate(plan.startDate) ?? new Date(),
            endDate: parseTaskDate(plan.endDate) ?? new Date(),
        })),
        parent: task.parent ?? null,
        project: task.project ?? null,
        assignee: task.assignee ?? null,
    }
}

function readStoredTaskList(userId: string | undefined, workspaceId: string | null, tab: BackendTaskTab): MyTask[] | null {
    if (typeof window === 'undefined' || !userId || !workspaceId) return null

    try {
        const raw = window.localStorage.getItem(getTaskListCacheKey(userId, workspaceId, tab))
        if (!raw) return null

        const stored = JSON.parse(raw) as StoredTaskList
        if (
            !stored ||
            stored.userId !== userId ||
            stored.workspaceId !== workspaceId ||
            stored.tab !== tab ||
            typeof stored.cachedAt !== 'number' ||
            Date.now() - stored.cachedAt > TASK_LIST_CACHE_TTL_MS ||
            !Array.isArray(stored.tasks)
        ) {
            return null
        }

        return stored.tasks.map(normalizeCachedTask)
    } catch {
        return null
    }
}

function writeStoredTaskList(userId: string | undefined, workspaceId: string | null, tab: BackendTaskTab, tasks: MyTask[]) {
    if (typeof window === 'undefined' || !userId || !workspaceId) return

    try {
        const stored: StoredTaskList = {
            cachedAt: Date.now(),
            userId,
            workspaceId,
            tab,
            tasks: tasks.slice(0, TASK_LIST_CACHE_LIMIT),
        }
        window.localStorage.setItem(getTaskListCacheKey(userId, workspaceId, tab), JSON.stringify(stored))
    } catch {
        // Cache is only a fast-path. Server data remains authoritative.
    }
}

// Helper to get initial display options from localStorage
function getInitialDisplayOptions(): DisplayOptions {
    if (typeof window === 'undefined') return DEFAULT_DISPLAY_OPTIONS
    try {
        const saved = localStorage.getItem(DISPLAY_OPTIONS_STORAGE_KEY)
        if (saved) {
            const parsed = JSON.parse(saved)
            const normalized = normalizeDisplayOptions(parsed)
            if (normalized) return normalized
        }
    } catch (e) {
        console.error('Failed to load display options from localStorage:', e)
    }
    return DEFAULT_DISPLAY_OPTIONS
}

function getInitialStatusCollapsedGroups(): Set<string> {
    if (typeof window === 'undefined') {
        return new Set(DEFAULT_STATUS_COLLAPSED_GROUP_KEYS)
    }

    try {
        const saved = window.localStorage.getItem(STATUS_COLLAPSED_GROUPS_STORAGE_KEY)
        if (saved === null) {
            return new Set(DEFAULT_STATUS_COLLAPSED_GROUP_KEYS)
        }

        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
            return new Set(parsed.filter(isStatusGroupKey))
        }
    } catch (error) {
        console.error('Failed to load status collapsed groups from localStorage:', error)
    }

    return new Set(DEFAULT_STATUS_COLLAPSED_GROUP_KEYS)
}

function persistStatusCollapsedGroups(groups: Set<string>) {
    if (typeof window === 'undefined') return

    try {
        const statusGroups = Array.from(groups).filter(isStatusGroupKey)
        window.localStorage.setItem(STATUS_COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify(statusGroups))
    } catch {
        // UI state persistence is best-effort; the current interaction should still work.
    }
}

export function MyTasksView({ workspaceId: propWorkspaceId, isFocused = true, initialTasks = null }: MyTasksViewProps) {
    const { data: session } = useSession()
    const currentUserId = session?.user?.id
    const searchParams = useSearchParams()
    const [tasks, setTasks] = React.useState<MyTask[]>([])
    const [tasksWorkspaceId, setTasksWorkspaceId] = React.useState<string | null>(null)
    const [projects, setProjects] = React.useState<CrossWorkspaceProject[]>([])
    const [currentWorkspaceProjects, setCurrentWorkspaceProjects] = React.useState<{ id: string; name: string; color: string | null }[]>([])
    const [members, setMembers] = React.useState<Member[]>([])
    const [loading, setLoading] = React.useState(true)
    const [copiedTaskId, setCopiedTaskId] = React.useState<string | null>(null)
    // 使用持久化的 Tab 状态
    const setPageTab = useUIStore((state) => state.setPageTab)
    const getPageTab = useUIStore((state) => state.getPageTab)
    const [activeTab, setActiveTab] = React.useState<TaskTab>(() => getPageTab('my-tasks', 'assigned') as TaskTab)
    const handleTabChange = React.useCallback((tab: TaskTab) => {
        setActiveTab(tab)
        setPageTab('my-tasks', tab)
    }, [setPageTab])
    const [timelineDate, setTimelineDate] = React.useState(() => parseDashboardDateParam(searchParams.get('date')) ?? new Date())
    const [showScheduleTodoPanel, setShowScheduleTodoPanel] = React.useState(true)
    const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
    const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(getInitialStatusCollapsedGroups)
    const [expandedParentTasks, setExpandedParentTasks] = React.useState<Set<string>>(new Set())  // 展开的父任务
    const [filters, setFilters] = React.useState<TaskFilterValues>({})
    const [displayOptions, setDisplayOptions] = React.useState<DisplayOptions>(getInitialDisplayOptions)
    const router = useRouter()
    const activeTabRef = React.useRef<TaskTab>(activeTab)
    const taskRequestSeqRef = React.useRef(0)
    const contextRequestSeqRef = React.useRef(0)
    const hasWorkspaceContextRef = React.useRef(false)
    const workspaceContextLoadingRef = React.useRef<string | null>(null)
    const initialTasksAppliedRef = React.useRef(false)

    // 从全局状态获取当前工作空间 ID
    const globalWorkspaceId = useUIStore((state) => state.currentContext.workspaceId)
    const isDualDayView = useUIStore((state) => state.isDualDayView)
    // 优先使用 prop，其次使用全局状态
    const currentWorkspaceId = propWorkspaceId || globalWorkspaceId || null
    const currentWorkspaceIdRef = React.useRef<string | null>(currentWorkspaceId)
    const displayedTasks = React.useMemo(() => {
        return tasksWorkspaceId === currentWorkspaceId ? tasks : []
    }, [currentWorkspaceId, tasks, tasksWorkspaceId])

    React.useEffect(() => {
        currentWorkspaceIdRef.current = currentWorkspaceId
        taskRequestSeqRef.current += 1
        contextRequestSeqRef.current += 1
        hasWorkspaceContextRef.current = false
        workspaceContextLoadingRef.current = null
        setTasksWorkspaceId(null)
        setProjects([])
        setCurrentWorkspaceProjects([])
        setMembers([])
        setLoading(true)
    }, [currentWorkspaceId])

    useOperationScope({
        workspaceId: currentWorkspaceId,
        surface: 'my-tasks',
        subView: activeTab,
        rootEntity: currentWorkspaceId ? {
            type: 'workspace',
            id: currentWorkspaceId,
        } : undefined,
        surfaceState: {
            viewMode: displayOptions.viewMode,
            groupBy: displayOptions.groupBy,
            timelineDate: timelineDate.toISOString(),
        },
        enabled: isFocused,
    })

    // AI 新建任务后的高亮功能
    const highlightTaskId = useUIStore((state) => state.highlightTaskId)
    const clearHighlightTaskId = useUIStore((state) => state.clearHighlightTaskId)
    const expandParentTaskId = useUIStore((state) => state.expandParentTaskId)
    const clearExpandParentTaskId = useUIStore((state) => state.clearExpandParentTaskId)
    const [localHighlightTaskId, setLocalHighlightTaskId] = React.useState<string | null>(null)
    const taskRowRefs = React.useRef<Map<string, HTMLDivElement>>(new Map())
    const groupHeaderRefs = React.useRef<Map<string, HTMLDivElement>>(new Map())
    const dateGroupScrollSignatureRef = React.useRef<string | null>(null)
    const listContainerRef = React.useRef<HTMLDivElement>(null)
    const boardScrollRef = React.useRef<HTMLDivElement>(null)
    const boardContentRef = React.useRef<HTMLDivElement>(null)
    const boardScrollbarTrackRef = React.useRef<HTMLDivElement>(null)
    const listWidth = useElementWidth(listContainerRef)
    const [openOverflowTaskId, setOpenOverflowTaskId] = React.useState<string | null>(null)
    const [pendingDeleteTaskId, setPendingDeleteTaskId] = React.useState<string | null>(null)
    const [isDeletingTask, setIsDeletingTask] = React.useState(false)
    const [boardScrollState, setBoardScrollState] = React.useState({
        scrollLeft: 0,
        scrollWidth: 0,
        clientWidth: 0,
    })

    // 接收 highlightTaskId 并设置本地状态
    React.useEffect(() => {
        activeTabRef.current = activeTab
    }, [activeTab])

    // 指派给我页固定为当前用户任务，不保留负责人二次筛选
    React.useEffect(() => {
        if (activeTab !== 'assigned') return
        if (!filters.assigneeId?.length) return
        setFilters(prev => ({ ...prev, assigneeId: undefined }))
    }, [activeTab, filters.assigneeId])

    React.useEffect(() => {
        if (highlightTaskId) {
            // 切换到 "全部任务" tab 以确保能看到新建的任务
            handleTabChange('all')
            setLocalHighlightTaskId(highlightTaskId)
            // 清除全局状态，避免重复触发
            clearHighlightTaskId()
        }
    }, [highlightTaskId, clearHighlightTaskId, handleTabChange])

    // 接收 expandParentTaskId 并展开父任务
    React.useEffect(() => {
        if (expandParentTaskId) {
            // 展开父任务
            setExpandedParentTasks(prev => {
                const newSet = new Set(prev)
                newSet.add(expandParentTaskId)
                return newSet
            })
            // 清除全局状态，避免重复触发
            clearExpandParentTaskId()
        }
    }, [expandParentTaskId, clearExpandParentTaskId])

    // 高亮任务后自动滚动并在 1.5s 后清除高亮
    React.useEffect(() => {
        if (localHighlightTaskId && !loading) {
            // 等待 DOM 更新后滚动到高亮任务
            const scrollTimer = setTimeout(() => {
                const taskRow = taskRowRefs.current.get(localHighlightTaskId)
                if (taskRow) {
                    taskRow.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }
            }, 100)

            // 1.5s 后清除高亮
            const clearTimer = setTimeout(() => {
                setLocalHighlightTaskId(null)
            }, 1500)

            return () => {
                clearTimeout(scrollTimer)
                clearTimeout(clearTimer)
            }
        }
    }, [localHighlightTaskId, loading])

    // 如果高亮 ID 变化，确保列表渲染时应用新样式
    // (虽然 React 本身会处理，但为了确保 ref 滚动逻辑顺滑，这里确认一下)

    // Persist display options to localStorage
    React.useEffect(() => {
        localStorage.setItem(DISPLAY_OPTIONS_STORAGE_KEY, JSON.stringify(displayOptions))
    }, [displayOptions])

    React.useEffect(() => {
        const dateFromUrl = parseDashboardDateParam(searchParams.get('date'))
        if (!dateFromUrl) return
        if (dateFromUrl.toDateString() === timelineDate.toDateString()) return
        setTimelineDate(dateFromUrl)
    }, [searchParams, timelineDate])

    const handleTimelineDateChange = React.useCallback((date: Date) => {
        setTimelineDate(date)

        const params = new URLSearchParams(searchParams.toString())
        params.set('date', format(date, 'yyyy-MM-dd'))

        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    }, [router, searchParams])

    // 键盘快捷键：C 键打开新建任务弹窗
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // 检查是否有对话框打开（Radix UI Dialog / AlertDialog 等）
            const hasOpenDialog = document.querySelector('[role="dialog"]')
            if (hasOpenDialog) return

            if (e.key === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey &&
                !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
                e.preventDefault()
                if (!currentWorkspaceId) {
                    toast.error('请先创建或加入一个团队')
                    return
                }
                setCreateDialogOpen(true)
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [currentWorkspaceId])

    const toggleGroup = (groupKey: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev)
            if (next.has(groupKey)) {
                next.delete(groupKey)
            } else {
                next.add(groupKey)
            }

            if (isStatusGroupKey(groupKey)) {
                persistStatusCollapsedGroups(next)
            }

            return next
        })
    }

    // 切换父任务展开/折叠状态
    const toggleParentTask = (taskId: string) => {
        setExpandedParentTasks(prev => {
            const newSet = new Set(prev)
            if (newSet.has(taskId)) {
                newSet.delete(taskId)
            } else {
                newSet.add(taskId)
            }
            return newSet
        })
    }

    const loadTasks = React.useCallback(async (
        tabType?: TaskTab,
        options: { showLoading?: boolean; useCache?: boolean } = {}
    ) => {
        if (!currentWorkspaceId) return

        const currentTabType = tabType || activeTabRef.current
        const backendTabType = getBackendTaskTab(currentTabType)
        const requestSeq = taskRequestSeqRef.current + 1
        taskRequestSeqRef.current = requestSeq
        const { showLoading = false, useCache = false } = options

        if (showLoading) {
            setLoading(true)
        }

        if (useCache) {
            const cachedTasks = readStoredTaskList(currentUserId, currentWorkspaceId, backendTabType)
            if (cachedTasks && cachedTasks.every(task => task.workspaceId === currentWorkspaceId)) {
                markStartup('tasks:list:cache-hit')
                setTasks(cachedTasks)
                setTasksWorkspaceId(currentWorkspaceId)
                setLoading(false)
            }
        }

        markStartup('tasks:list:fetch:start')
        try {
            const myTasks = await getFilteredTasks(undefined, currentWorkspaceId, backendTabType, {
                includeWeeklyPlans: false,
            })

            if (
                taskRequestSeqRef.current !== requestSeq ||
                currentWorkspaceIdRef.current !== currentWorkspaceId ||
                myTasks.some(task => task.workspaceId !== currentWorkspaceId)
            ) {
                return
            }

            setTasks(myTasks)
            setTasksWorkspaceId(currentWorkspaceId)
            writeStoredTaskList(currentUserId, currentWorkspaceId, backendTabType, myTasks)
        } catch (error) {
            console.error('Failed to load tasks:', error)
        } finally {
            if (taskRequestSeqRef.current === requestSeq) {
                markStartup('tasks:list:fetch:end')
                measureStartup('tasks:list:fetch', 'tasks:list:fetch:start', 'tasks:list:fetch:end')
            }
            if (taskRequestSeqRef.current === requestSeq && showLoading) {
                setLoading(false)
            }
        }
    }, [currentUserId, currentWorkspaceId])

    const loadWorkspaceContext = React.useCallback(async () => {
        if (!currentWorkspaceId) return
        if (workspaceContextLoadingRef.current === currentWorkspaceId) return

        const requestSeq = contextRequestSeqRef.current + 1
        contextRequestSeqRef.current = requestSeq
        workspaceContextLoadingRef.current = currentWorkspaceId

        try {
            const [workspaceProjects, allProjects, membersResult] = await Promise.all([
                getWorkspaceProjects(currentWorkspaceId),
                getCrossWorkspaceProjects(),
                getWorkspaceAssignableMembers(currentWorkspaceId),
            ])

            if (contextRequestSeqRef.current !== requestSeq || currentWorkspaceIdRef.current !== currentWorkspaceId) {
                return
            }

            setProjects(allProjects)
            setCurrentWorkspaceProjects(workspaceProjects)
            hasWorkspaceContextRef.current = true

            if (membersResult.success && membersResult.members) {
                setMembers((membersResult.members as WorkspaceAssignableMemberRecord[]).map(mapWorkspaceAssignableMemberToOption))
            }
        } catch (error) {
            console.error('Failed to load workspace context:', error)
        } finally {
            if (workspaceContextLoadingRef.current === currentWorkspaceId) {
                workspaceContextLoadingRef.current = null
            }
        }
    }, [currentWorkspaceId])

    const refreshData = React.useCallback(async (tabType?: TaskTab) => {
        await loadTasks(tabType)
    }, [loadTasks])

    const ensureWorkspaceContext = React.useCallback(() => {
        if (hasWorkspaceContextRef.current) return
        void loadWorkspaceContext()
    }, [loadWorkspaceContext])

    const navigateToTaskDetail = React.useCallback((taskId: string) => {
        router.push(buildTaskDetailUrl({
            taskId,
            returnTrail: [{ label: '任务', href: '/dashboard?view=my-tasks' }],
        }))
    }, [router])

    // 初始加载和工作空间变化时加载数据
    React.useEffect(() => {
        if (!currentWorkspaceId) return

        let cancelled = false

        const load = async () => {
            const initialTasksMatch =
                !initialTasksAppliedRef.current &&
                initialTasks &&
                currentUserId &&
                initialTasks.userId === currentUserId &&
                initialTasks.workspaceId === currentWorkspaceId &&
                initialTasks.tab === getBackendTaskTab(activeTab)

            if (initialTasksMatch) {
                const normalizedTasks = initialTasks.tasks.map(normalizeCachedTask)
                if (normalizedTasks.some(task => task.workspaceId !== currentWorkspaceId)) {
                    return
                }
                setTasks(normalizedTasks)
                setTasksWorkspaceId(currentWorkspaceId)
                setLoading(false)
                writeStoredTaskList(currentUserId, currentWorkspaceId, initialTasks.tab, normalizedTasks)
                markStartup('tasks:list:bootstrap-hit')
                initialTasksAppliedRef.current = true
                await loadTasks(activeTab, { showLoading: false, useCache: false })
                return
            }

            await loadTasks(activeTab, { showLoading: true, useCache: true })
            if (cancelled) return
        }

        load()

        return () => {
            cancelled = true
        }
    }, [activeTab, currentUserId, currentWorkspaceId, initialTasks, loadTasks])

    React.useEffect(() => {
        if (!currentWorkspaceId) return

        hasWorkspaceContextRef.current = false
        workspaceContextLoadingRef.current = null
        contextRequestSeqRef.current += 1
        return scheduleAfterFirstPaint(ensureWorkspaceContext, { delayMs: 600, timeoutMs: 2500 })
    }, [currentWorkspaceId, ensureWorkspaceContext])

    React.useEffect(() => {
        if (!createDialogOpen) return
        ensureWorkspaceContext()
    }, [createDialogOpen, ensureWorkspaceContext])

    // 实时更新：监听任务相关事件
    const triggerRefresh = useRealtimeRefresh(refreshData)
    useRealtimeEvents(
        [
            RealtimeEventType.TASK_CREATED,
            RealtimeEventType.TASK_UPDATED,
            RealtimeEventType.TASK_DELETED,
            RealtimeEventType.TASK_STATUS_CHANGED,
            RealtimeEventType.PROJECT_DELETED,
        ],
        () => {
            // 任务变更或项目删除时触发刷新
            triggerRefresh()
        },
        { ignoreSelf: true }
    )

    // 监听 AI 工具触发的任务刷新事件（用于 AI 创建/更新任务）
    React.useEffect(() => {
        const handleAiRefreshTasks = () => {
            triggerRefresh()
        }

        window.addEventListener('ai-refresh-tasks', handleAiRefreshTasks as EventListener)
        return () => {
            window.removeEventListener('ai-refresh-tasks', handleAiRefreshTasks as EventListener)
        }
    }, [triggerRefresh])

    // 新建任务
    const handleCreateTask = React.useCallback(async (data: TaskFormData) => {
        const wsId = currentWorkspaceId
        if (!wsId) {
            toast.error('请先选择团队')
            return
        }
        try {
            const result = await createTask({
                title: data.title,
                description: data.description,
                status: data.status || 'TODO',
                priority: data.priority || 'NONE',
                assigneeId: data.assigneeId || undefined,
                workspaceId: wsId,
                projectId: data.projectId || undefined,  // 不选则后端自动使用个人项目
                startTime: data.startDate || undefined,  // 开始时间
                dueDate: data.dueDate || undefined,
                phaseId: data.phaseId || undefined,  // 里程碑
            })

            if (!result.success) {
                toast.error(result.message || '新建任务失败')
                return
            }

            toast.success('任务新建成功')
            await refreshData()
            setCreateDialogOpen(false)
        } catch (error) {
            console.error('Failed to create task:', error)
            toast.error('新建任务失败')
        }
    }, [currentWorkspaceId, refreshData])

    // 新建任务的初始数据 - 使用 useMemo 避免每次渲染创建新对象
    const createTaskInitialData = React.useMemo(() => {
        const baseData = {
            status: 'TODO' as TaskStatus,
            priority: 'NONE' as TaskPriority,
        }

        if (activeTab === 'inbox') {
            return {
                ...baseData,
                projectId: null,
            }
        }

        return baseData
    }, [activeTab])

    // 加载项目里程碑 - 使用 useCallback 避免每次渲染创建新函数
    const handlePhasesLoad = React.useCallback(async (projectId: string): Promise<PhaseData[]> => {
        const phases = await getProjectPhases(projectId)
        return phases.map(p => ({
            id: p.id,
            name: p.name,
            status: p.status,
        }))
    }, [])

    const getTaskCode = (task: MyTask) => formatTaskCode(task.number)

    // 任务优先级更新
    const handlePriorityUpdate = React.useCallback(async (taskId: string, priority: TaskPriority) => {
        // 乐观更新
        setTasks(prev => prev.map(t =>
            t.id === taskId ? { ...t, priority } : t
        ))

        try {
            await updateTask(taskId, { priority })
        } catch (error) {
            console.error('Failed to update task priority:', error)
            toast.error('Failed to update priority')
            refreshData()
        }
    }, [refreshData])

    const getTaskAssigneeOption = React.useCallback((task: MyTask): Member | null => {
        const existing = findAssignedMember(members, task)
        if (existing) return existing

        if (task.assigneeId && task.assignee) {
            return {
                id: task.assigneeId,
                name: task.assignee.name,
                email: task.assignee.email,
                avatarUrl: task.assignee.avatarUrl,
                memberType: 'human',
            }
        }

        if (task.assignedAiEmployeeId) {
            return {
                id: task.assignedAiEmployeeId,
                name: null,
                email: 'AI 成员',
                avatarUrl: null,
                memberType: 'ai',
            }
        }

        return null
    }, [members])

    const getTaskAssigneeOptions = React.useCallback((task: MyTask): Member[] => {
        const fallback = getTaskAssigneeOption(task)
        if (!fallback || members.some(member => member.id === fallback.id)) {
            return members
        }

        return [fallback, ...members]
    }, [getTaskAssigneeOption, members])

    // 任务状态更新
    const handleStatusUpdate = React.useCallback(async (taskId: string, status: TaskStatus) => {
        // 乐观更新
        setTasks(prev => prev.map(t =>
            t.id === taskId ? { ...t, status } : t
        ))

        try {
            const result = await updateTask(taskId, { status })
            if (!result.success) {
                toast.error(result.message || '更新状态失败')
                refreshData()
                return
            }

            if (!result.task) {
                refreshData()
                return
            }

            setTasks(prev => prev.map(t =>
                t.id === taskId ? {
                    ...t,
                    status: result.task.status,
                    startTime: result.task.startTime,
                    endTime: result.task.endTime,
                    dueDate: result.task.dueDate,
                    updatedAt: result.task.updatedAt,
                } : t
            ))
        } catch (error) {
            console.error('Failed to update task status:', error)
            toast.error('Failed to update status')
            refreshData()
        }
    }, [refreshData])

    // 任务负责人更新
    const handleAssigneeUpdate = React.useCallback(async (taskId: string, assigneeKey: string | null) => {
        // 乐观更新
        const assignee = assigneeKey ? members.find(m => m.id === assigneeKey) : null
        const parsedAssignee = parseAssignableMemberKey(assigneeKey)
        const humanAssigneeId = parsedAssignee?.memberType === 'human' ? parsedAssignee.userId : null
        const assignedAiEmployeeId = parsedAssignee?.memberType === 'ai' ? parsedAssignee.aiEmployeeId : null

        // 如果是"指派给我"或"收件箱" tab，且任务被指派给其他人，则从列表中移除
        const shouldRemoveFromList =
            (activeTab === 'assigned' || activeTab === 'inbox') &&
            humanAssigneeId !== currentUserId

        if (shouldRemoveFromList) {
            // 从列表中移除该任务
            setTasks(prev => prev.filter(t => t.id !== taskId))
        } else {
            // 只更新任务信息
            setTasks(prev => prev.map(t =>
                t.id === taskId ? {
                    ...t,
                    assigneeId: humanAssigneeId,
                    assignedAiEmployeeId,
                    assignee: assignee && assignee.memberType !== 'ai' ? {
                        id: assignee.id,
                        name: assignee.name,
                        email: assignee.email,
                        avatarUrl: assignee.avatarUrl,
                    } : null
                } : t
            ))
        }

        try {
            await updateTask(taskId, { assigneeId: assigneeKey })
        } catch (error) {
            console.error('Failed to update task assignee:', error)
            toast.error('更新负责人失败')
            refreshData()
        }
    }, [members, refreshData, activeTab, currentUserId])

    // 删除任务
    const handleDeleteTask = React.useCallback(async (taskId: string) => {
        setOpenOverflowTaskId(currentTaskId => currentTaskId === taskId ? null : currentTaskId)

        // 乐观更新
        setTasks(prev => prev.filter(t => t.id !== taskId))

        try {
            await deleteTask(taskId)
            toast.success('任务已删除')
        } catch (error) {
            console.error('Failed to delete task:', error)
            toast.error('删除任务失败')
            refreshData()
        }
    }, [refreshData])

    const handleConfirmOverflowDelete = React.useCallback(async (event: React.MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
        if (!pendingDeleteTaskId) return

        setIsDeletingTask(true)
        try {
            await handleDeleteTask(pendingDeleteTaskId)
            setPendingDeleteTaskId(null)
        } finally {
            setIsDeletingTask(false)
        }
    }, [handleDeleteTask, pendingDeleteTaskId])

    const getTaskProjectOption = React.useCallback((task: MyTask) => {
        if (!task.projectId) return null

        return projects.find(project => project.id === task.projectId)
            ?? (task.project ? {
                id: task.project.id,
                name: task.project.name,
                color: task.project.color,
            } : null)
    }, [projects])

    // 渲染任务行（支持层级显示，仅"全部任务" tab）
    const renderTaskRow = (task: MyTask, isSubtask = false, isLastSubtask = false) => {
        const project = getTaskProjectOption(task)
        const isCanceled = task.status === 'ARCHIVED'
        const scheduleText = (() => {
            if (task.startTime && task.dueDate) {
                const start = new Date(task.startTime)
                const due = new Date(task.dueDate)
                const isSameDay = start.getDate() === due.getDate() &&
                    start.getMonth() === due.getMonth() &&
                    start.getFullYear() === due.getFullYear()

                if (isSameDay) {
                    return `${format(start, 'M/d HH:mm', { locale: zhCN })} - ${format(due, 'HH:mm', { locale: zhCN })}`
                } else {
                    return `${format(start, 'M/d HH:mm', { locale: zhCN })} - ${format(due, 'M/d HH:mm', { locale: zhCN })}`
                }
            } else if (task.startTime) {
                return format(new Date(task.startTime), 'M/d HH:mm', { locale: zhCN })
            } else if (task.dueDate) {
                return format(new Date(task.dueDate), 'M/d HH:mm', { locale: zhCN })
            } else {
                return format(new Date(task.createdAt), 'M/d', { locale: zhCN })
            }
        })()
        const showTaskCode = listWidth === 0 || listWidth >= 920
        const showAssignee = listWidth === 0 || listWidth >= 1040
        const showSchedule = listWidth === 0 || listWidth >= 1160
        const showProjectBadge = listWidth === 0 || listWidth >= 1280
        const hasOverflowMeta =
            !showTaskCode ||
            !showAssignee ||
            !showSchedule ||
            (!showProjectBadge && !!project)

        // 只有"全部任务" tab 且 list 视图才显示层级
        const showHierarchy = activeTab === 'all' && displayOptions.viewMode === 'list'
        const childTasks = showHierarchy ? (taskHierarchy.parentToChildren[task.id] || []) : []
        const hasChildren = childTasks.length > 0
        const isExpanded = expandedParentTasks.has(task.id)

        // 判断是否为高亮任务
        const isHighlighted = localHighlightTaskId === task.id

        return (
            <React.Fragment key={task.id}>
                <div
                    ref={(el) => {
                        if (el) taskRowRefs.current.set(task.id, el)
                        else taskRowRefs.current.delete(task.id)
                    }}
                    onClick={() => navigateToTaskDetail(task.id)}
                    className={cn(
                        'group relative flex min-w-0 items-center gap-2 pr-3 py-2.5',
                        'hover:bg-muted/50 cursor-pointer transition-colors',
                        // 层级模式下子任务往后缩进更多
                        showHierarchy && isSubtask ? 'pl-16' : 'pl-4 sm:pl-6 xl:pl-9',
                        'sm:gap-3 sm:pr-6 xl:pr-12'
                    )}
                >
                    {/* 高亮背景层 - 使用渐变和透明度实现自然过渡 */}
                    <div
                        className={cn(
                            "absolute inset-0 pointer-events-none transition-opacity duration-1000 ease-in-out",
                            "bg-gradient-to-r from-blue-500/5 via-purple-500/5 to-blue-500/5 dark:from-blue-400/5 dark:via-purple-400/5 dark:to-blue-400/5",
                            isHighlighted ? "opacity-100" : "opacity-0"
                        )}
                    />
                    {/* 展开/折叠按钮（仅"全部任务" tab 的父任务显示） */}
                    {showHierarchy && !isSubtask && (
                        <div className="shrink-0 w-5 -ml-1" onClick={(e) => e.stopPropagation()}>
                            {hasChildren ? (
                                <button
                                    onClick={() => toggleParentTask(task.id)}
                                    className="p-0.5 rounded hover:bg-muted-foreground/10 text-muted-foreground/60 hover:text-muted-foreground transition-colors"
                                >
                                    {isExpanded ? (
                                        <ChevronDown className="h-4 w-4" />
                                    ) : (
                                        <ChevronRight className="h-4 w-4" />
                                    )}
                                </button>
                            ) : null}
                        </div>
                    )}
                    {/* 子任务连接线标识 */}
                    {showHierarchy && isSubtask && (
                        <>
                            <div className="absolute left-[71px] top-0 bottom-0 w-0">
                                <div className={cn("absolute left-0 top-0 w-px bg-muted-foreground/30", isLastSubtask ? "h-1/2" : "h-full")} />
                                <div className="absolute left-0 top-1/2 w-[22px] h-px bg-muted-foreground/30" />
                            </div>
                            <div className="shrink-0 w-5 -ml-1" />
                        </>
                    )}

                    {/* 优先级指示器 (PrioritySignal) */}
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <PrioritySignal
                            priority={task.priority}
                            onChange={(p) => handlePriorityUpdate(task.id, p)}
                        />
                    </div>

                    {/* 任务编号 */}
                    <div
                        className={cn(
                            "shrink-0 flex items-center gap-1 group/taskid transition-[width,opacity]",
                            showTaskCode ? "w-14" : "w-0 overflow-hidden opacity-0"
                        )}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {showTaskCode && (
                            <>
                                <span className="text-xs font-mono text-muted-foreground">
                                    {getTaskCode(task)}
                                </span>
                                <button
                                    onClick={() => {
                                        navigator.clipboard.writeText(getTaskCode(task))
                                        setCopiedTaskId(task.id)
                                        setTimeout(() => setCopiedTaskId(null), 1000)
                                    }}
                                    className={cn(
                                        "p-0.5 rounded transition-all",
                                        copiedTaskId === task.id
                                            ? "text-green-500 opacity-100"
                                            : "hover:bg-muted-foreground/10 text-muted-foreground/40 hover:text-muted-foreground opacity-0 group-hover/taskid:opacity-100"
                                    )}
                                    title="复制任务编号"
                                >
                                    {copiedTaskId === task.id ? (
                                        <Check className="h-3 w-3" />
                                    ) : (
                                        <Copy className="h-3 w-3" />
                                    )}
                                </button>
                            </>
                        )}
                    </div>

                    {/* 状态切换器 (StatusToggle) */}
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <StatusToggle
                            status={task.status}
                            onChange={(s) => handleStatusUpdate(task.id, s)}
                        />
                    </div>

                    {/* 任务标题 */}
                    <div
                        className={cn(
                            'min-w-[10em] flex-1 text-sm text-foreground flex items-center gap-1.5',
                            isCanceled && 'line-through text-muted-foreground'
                        )}
                    >
                        <span className="min-w-0 flex-1 truncate">{task.title}</span>
                        {/* 非层级模式下，子任务显示父任务名称（原有样式） */}
                        {!showHierarchy && task.parent && (
                            <span className="text-muted-foreground text-xs shrink-0">
                                › {task.parent.title}
                            </span>
                        )}
                        {/* 层级模式下，父任务显示子任务数量徽章 */}
                        {showHierarchy && !isSubtask && hasChildren && (
                            <Badge
                                variant="secondary"
                                className="h-4 px-1.5 text-[10px] text-muted-foreground/70 font-normal shrink-0"
                            >
                                {childTasks.length} 子任务
                            </Badge>
                        )}
                    </div>

                    {/* 负责人选择器 */}
                    {showAssignee && (
                        <div className="shrink-0 w-[120px]" onClick={(e) => e.stopPropagation()}>
                            <AssigneeSelector
                                value={getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)}
                                onChange={(id) => handleAssigneeUpdate(task.id, id)}
                                members={getTaskAssigneeOptions(task)}
                                size="sm"
                                className="w-full"
                                onOpen={ensureWorkspaceContext}
                            />
                        </div>
                    )}

                    {/* 创建日期 */}
                    {showSchedule && (
                        <span className="shrink-0 text-xs text-muted-foreground hidden sm:block w-[140px] whitespace-nowrap text-left">
                            {scheduleText}
                        </span>
                    )}

                    {/* 所属项目 - 固定宽度占位 */}
                    {showProjectBadge && (
                    <div className="shrink-0 w-[120px] hidden md:block">
                        {project && (
                            <Badge
                                variant="secondary"
                                className="text-xs font-normal flex items-center gap-1 max-w-[120px] w-fit"
                            >
                                <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: project.color ?? undefined }}
                                />
                                <span className="truncate">{project.name}</span>
                            </Badge>
                        )}
                    </div>
                    )}

                    {/* 更多操作 */}
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Popover
                            open={openOverflowTaskId === task.id}
                            onOpenChange={(open) => setOpenOverflowTaskId(open ? task.id : null)}
                        >
                            <PopoverTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className={cn(
                                        "h-7 w-7 transition-opacity",
                                        hasOverflowMeta ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                                    )}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-36 p-2" onClick={(e) => e.stopPropagation()}>
                                <div className="space-y-3">
                                    {!showTaskCode && (
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground">任务编号</span>
                                            <span className="font-mono text-foreground">{getTaskCode(task)}</span>
                                        </div>
                                    )}

                                    {!showAssignee && (
                                        <div className="space-y-2">
                                            <div className="text-xs text-muted-foreground">负责人</div>
                                                <AssigneeSelector
                                                    value={getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)}
                                                    onChange={(id) => handleAssigneeUpdate(task.id, id)}
                                                    members={getTaskAssigneeOptions(task)}
                                                    size="sm"
                                                    className="w-full"
                                                    onOpen={ensureWorkspaceContext}
                                                />
                                        </div>
                                    )}

                                    {!showSchedule && (
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-muted-foreground">时间</span>
                                            <span className="max-w-[180px] truncate text-right">{scheduleText}</span>
                                        </div>
                                    )}

                                    {!showProjectBadge && project && (
                                        <div className="flex items-center justify-between gap-3 text-sm">
                                            <span className="shrink-0 text-muted-foreground">项目</span>
                                            <Badge
                                                variant="secondary"
                                                className="max-w-[180px] text-xs font-normal flex items-center gap-1"
                                            >
                                                <span
                                                    className="w-2 h-2 rounded-full shrink-0"
                                                    style={{ backgroundColor: project.color ?? undefined }}
                                                />
                                                <span className="truncate">{project.name}</span>
                                            </Badge>
                                        </div>
                                    )}

                                    <div className={cn("space-y-1", hasOverflowMeta && "border-t pt-2")}>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-full justify-start px-2 text-sm"
                                            onClick={() => {
                                                setOpenOverflowTaskId(null)
                                                navigateToTaskDetail(task.id)
                                            }}
                                        >
                                            <Pencil className="mr-2 h-4 w-4" />
                                            编辑
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-full justify-start px-2 text-sm text-destructive hover:text-destructive"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                setOpenOverflowTaskId(null)
                                                setPendingDeleteTaskId(task.id)
                                            }}
                                        >
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            删除
                                        </Button>
                                    </div>
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>

                {/* 渲染子任务（展开时） */}
                {!isSubtask && isExpanded && childTasks.map((child, index) => renderTaskRow(child, true, index === childTasks.length - 1))}
            </React.Fragment>
        )
    }

    // 根据选项卡过滤任务（Tab 筛选已在后端完成，这里只做额外的前端筛选）
    const filteredTasks = React.useMemo(() => {
        let result = displayedTasks

        // Tab 筛选已在后端 getFilteredTasks 中通过 tabType 参数完成
        // 这里不再需要前端筛选 assigned/inbox/all

        // 应用筛选条件
        if (filters.status?.length) {
            result = result.filter(t => filters.status!.includes(t.status))
        }
        if (filters.priority?.length) {
            result = result.filter(t => filters.priority!.includes(t.priority))
        }
        if (filters.assigneeId?.length) {
            result = result.filter(t => {
                const assignedMemberKey = getAssignedMemberKey(t.assigneeId, t.assignedAiEmployeeId)
                return assignedMemberKey ? filters.assigneeId!.includes(assignedMemberKey) : false
            })
        }
        if (filters.creatorId?.length) {
            result = result.filter(t => t.creatorId && filters.creatorId!.includes(t.creatorId))
        }
        if (filters.projectId?.length) {
            result = result.filter(t => filters.projectId!.includes(t.projectId))
        }
        const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
        const endOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)

        if (filters.startDatePreset) {
            const now = new Date()
            const today = startOfDay(now)
            const weekEnd = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000)
            const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate())

            result = result.filter(t => {
                if (!t.startTime) {
                    return filters.startDatePreset === 'none'
                }
                const startDate = new Date(t.startTime)
                switch (filters.startDatePreset) {
                    case 'today':
                        return startDate >= today && startDate < new Date(today.getTime() + 24 * 60 * 60 * 1000)
                    case 'week':
                        return startDate >= today && startDate < weekEnd
                    case 'month':
                        return startDate >= today && startDate < monthEnd
                    case 'overdue':
                        return startDate < today && t.status !== 'DONE' && t.status !== 'ARCHIVED'
                    default:
                        return false
                }
            })
        }
        if (filters.startDateRange?.start || filters.startDateRange?.end) {
            result = result.filter(t => {
                if (!t.startTime) return false
                const taskDate = new Date(t.startTime)
                const rangeStart = filters.startDateRange?.start
                const rangeEnd = filters.startDateRange?.end

                if (rangeStart && rangeEnd) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeEnd)
                }
                if (rangeStart) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeStart)
                }
                if (rangeEnd) {
                    return taskDate >= startOfDay(rangeEnd) && taskDate <= endOfDay(rangeEnd)
                }
                return true
            })
        }
        if (filters.dueDatePreset) {
            const now = new Date()
            const today = startOfDay(now)
            const weekEnd = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000)
            const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate())

            result = result.filter(t => {
                if (!t.dueDate) {
                    return filters.dueDatePreset === 'none'
                }
                const dueDate = new Date(t.dueDate)
                switch (filters.dueDatePreset) {
                    case 'today':
                        return dueDate >= today && dueDate < new Date(today.getTime() + 24 * 60 * 60 * 1000)
                    case 'week':
                        return dueDate >= today && dueDate < weekEnd
                    case 'month':
                        return dueDate >= today && dueDate < monthEnd
                    case 'overdue':
                        return dueDate < today && t.status !== 'DONE' && t.status !== 'ARCHIVED'
                    default:
                        return false
                }
            })
        }
        if (filters.dueDateRange?.start || filters.dueDateRange?.end) {
            result = result.filter(t => {
                if (!t.dueDate) return false
                const taskDate = new Date(t.dueDate)
                const rangeStart = filters.dueDateRange?.start
                const rangeEnd = filters.dueDateRange?.end

                if (rangeStart && rangeEnd) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeEnd)
                }
                if (rangeStart) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeStart)
                }
                if (rangeEnd) {
                    return taskDate >= startOfDay(rangeEnd) && taskDate <= endOfDay(rangeEnd)
                }
                return true
            })
        }

        return sortTasksByDisplayOptions(result, displayOptions)
    }, [displayedTasks, filters, displayOptions])

    const timelineScheduledTasks = React.useMemo(() => {
        return filteredTasks.filter(task => {
            if (!task.startTime) return false
            return doesTaskIntersectDisplayedDates(task, timelineDate, isDualDayView)
        })
    }, [filteredTasks, timelineDate, isDualDayView])

    const timelineInboxTasks = React.useMemo(() => {
        return filteredTasks.filter(isTimelineTodoTask)
    }, [filteredTasks])

    // 构建任务层级结构（用于 list 视图）
    const taskHierarchy = (() => {
        const parentToChildren: Record<string, MyTask[]> = {}
        const childIdLookup: Record<string, true> = {}

        // 找出所有子任务并按父任务分组
        filteredTasks.forEach(task => {
            if (task.parentId) {
                childIdLookup[task.id] = true
                parentToChildren[task.parentId] = [...(parentToChildren[task.parentId] || []), task]
            }
        })

        // 对每个父任务的子任务按当前排序方式排序
        Object.entries(parentToChildren).forEach(([parentId, children]) => {
            parentToChildren[parentId] = sortTasksByDisplayOptions(children, displayOptions)
        })

        return {
            parentToChildren,
            rootTasks: filteredTasks.filter(task => !childIdLookup[task.id]),
        }
    })()

    // 更新任务导航 store
    const setTaskIds = useTaskNavigationStore(state => state.setTaskIds)
    React.useEffect(() => {
        setTaskIds(filteredTasks.map(t => t.id))
    }, [filteredTasks, setTaskIds])

    // 分组逻辑（列表视图的分组方式与当前排序字段联动）
    const taskGroups: TaskGroup[] | null = (() => {
        // 只有"全部任务" tab 且 list 视图模式下使用 rootTasks（层级显示）
        // 其他 tab 保持原来的平铺显示
        const useHierarchy = activeTab === 'all' && displayOptions.viewMode === 'list'
        const tasksToGroup = useHierarchy ? taskHierarchy.rootTasks : filteredTasks
        const orderedTasks = sortTasksByDisplayOptions(tasksToGroup, displayOptions)

        if (orderedTasks.length === 0) return null

        if (displayOptions.orderBy === 'status') {
            const statusGroups = STATUS_GROUP_ORDER
                .map(({ status, title }) => ({
                    key: status,
                    title,
                    status,
                    tasks: orderedTasks.filter(task => task.status === status),
                }))
                .filter(group => group.tasks.length > 0)

            return statusGroups
        }

        if (displayOptions.orderBy === 'priority') {
            const priorityGroups = PRIORITY_GROUP_ORDER
                .map(({ priority, title }) => ({
                    key: priority,
                    title,
                    tasks: orderedTasks.filter(task => task.priority === priority),
                }))
                .filter(group => group.tasks.length > 0)

            return displayOptions.orderDirection === 'desc'
                ? priorityGroups.reverse()
                : priorityGroups
        }

        const groupMap = new Map<string, TaskGroup>()

        orderedTasks.forEach(task => {
            const meta = getDateGroupMeta(getTaskDateValue(task, displayOptions.orderBy), displayOptions.orderBy)
            const existing = groupMap.get(meta.key)

            if (existing) {
                existing.tasks.push(task)
            } else {
                groupMap.set(meta.key, {
                    key: meta.key,
                    title: meta.title,
                    tasks: [task],
                })
            }
        })

        const groups = Array.from(groupMap.values())
        return groups
    })()

    const preferredDateGroupKey = DATE_GROUP_ORDER_BY_VALUES.has(displayOptions.orderBy) && taskGroups?.length
        ? getPreferredDateGroupKey(taskGroups, displayOptions.orderBy)
        : null
    const todayDateGroupKey = DATE_GROUP_ORDER_BY_VALUES.has(displayOptions.orderBy)
        ? `${displayOptions.orderBy}:${format(new Date(), 'yyyy-MM-dd')}`
        : null

    React.useEffect(() => {
        if (activeTab === 'assigned' && displayOptions.viewMode === 'list') return

        dateGroupScrollSignatureRef.current = null
    }, [activeTab, displayOptions.viewMode])

    React.useEffect(() => {
        if (
            loading ||
            activeTab !== 'assigned' ||
            displayOptions.viewMode !== 'list' ||
            !preferredDateGroupKey ||
            !taskGroups
        ) {
            return
        }

        const filterSignature = JSON.stringify(filters)
        const scrollSignature = [
            currentWorkspaceId ?? 'no-workspace',
            preferredDateGroupKey,
            displayOptions.orderDirection,
            filterSignature,
        ].join('|')

        if (dateGroupScrollSignatureRef.current === scrollSignature) return

        const frameId = window.requestAnimationFrame(() => {
            const container = listContainerRef.current
            const targetGroupHeader = groupHeaderRefs.current.get(preferredDateGroupKey)

            if (!container || !targetGroupHeader) return

            dateGroupScrollSignatureRef.current = scrollSignature

            const containerTop = container.getBoundingClientRect().top
            const targetGroupTop = targetGroupHeader.getBoundingClientRect().top

            container.scrollTo({
                top: container.scrollTop + targetGroupTop - containerTop,
                behavior: 'auto',
            })
        })

        return () => window.cancelAnimationFrame(frameId)
    }, [
        activeTab,
        currentWorkspaceId,
        displayOptions.orderDirection,
        displayOptions.viewMode,
        filters,
        loading,
        taskGroups,
        preferredDateGroupKey,
    ])

    // 看板视图专用分组逻辑 - 根据 displayOptions.groupBy 动态分组
    const boardGroups = React.useMemo(() => {
        if (displayOptions.viewMode !== 'board') return null

        const groups: TaskGroup[] = []

        switch (displayOptions.groupBy) {
            case 'status': {
                STATUS_GROUP_ORDER.forEach(({ status, title }) => {
                    const groupTasks = filteredTasks.filter(t => t.status === status)
                    groups.push({ key: status, title, tasks: sortTasksByDisplayOptions(groupTasks, displayOptions), status })
                })
                break
            }
            case 'priority': {
                const priorityOrder: { priority: TaskPriority; title: string }[] = [
                    { priority: 'URGENT', title: '紧急' },
                    { priority: 'HIGH', title: '高' },
                    { priority: 'MEDIUM', title: '中' },
                    { priority: 'LOW', title: '低' },
                    { priority: 'NONE', title: '无' },
                ]
                priorityOrder.forEach(({ priority, title }) => {
                    const groupTasks = filteredTasks.filter(t => t.priority === priority)
                    groups.push({ key: priority, title, tasks: sortTasksByDisplayOptions(groupTasks, displayOptions) })
                })
                break
            }
            case 'assignee': {
                // 未分配
                const unassignedTasks = filteredTasks.filter(t => !getAssignedMemberKey(t.assigneeId, t.assignedAiEmployeeId))
                groups.push({ key: 'unassigned', title: '未分配', tasks: sortTasksByDisplayOptions(unassignedTasks, displayOptions) })
                // 按负责人分组
                const assigneeMap = new Map<string, { name: string, tasks: MyTask[] }>()
                filteredTasks.forEach(task => {
                    const assignedMember = getTaskAssigneeOption(task)
                    const assignedMemberKey = getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)

                    if (assignedMember && assignedMemberKey) {
                        const existing = assigneeMap.get(assignedMemberKey)
                        if (existing) {
                            existing.tasks.push(task)
                        } else {
                            assigneeMap.set(assignedMemberKey, {
                                name: assignedMember.name || assignedMember.email || assignedMember.subtitle || '未命名成员',
                                tasks: [task]
                            })
                        }
                    }
                })
                assigneeMap.forEach((value, key) => {
                    groups.push({ key, title: value.name, tasks: sortTasksByDisplayOptions(value.tasks, displayOptions) })
                })
                break
            }
            case 'project': {
                // 收件箱（无项目）
                const inboxTasks = filteredTasks.filter(t => !t.projectId)
                groups.push({ key: 'inbox', title: '收件箱', tasks: sortTasksByDisplayOptions(inboxTasks, displayOptions) })
                // 按项目分组
                const projectMap = new Map<string, { name: string, tasks: MyTask[] }>()
                filteredTasks.forEach(task => {
                    if (task.projectId && task.project) {
                        const existing = projectMap.get(task.projectId)
                        if (existing) {
                            existing.tasks.push(task)
                        } else {
                            projectMap.set(task.projectId, {
                                name: task.project.name,
                                tasks: [task]
                            })
                        }
                    }
                })
                projectMap.forEach((value, key) => {
                    groups.push({ key, title: value.name, tasks: sortTasksByDisplayOptions(value.tasks, displayOptions) })
                })
                break
            }
        }

        return groups
    }, [filteredTasks, displayOptions, getTaskAssigneeOption])

    const updateBoardScrollState = React.useCallback(() => {
        const scrollEl = boardScrollRef.current
        if (!scrollEl) return

        const nextState = {
            scrollLeft: scrollEl.scrollLeft,
            scrollWidth: scrollEl.scrollWidth,
            clientWidth: scrollEl.clientWidth,
        }

        setBoardScrollState(prev => (
            prev.scrollLeft === nextState.scrollLeft &&
                prev.scrollWidth === nextState.scrollWidth &&
                prev.clientWidth === nextState.clientWidth
                ? prev
                : nextState
        ))
    }, [])

    const handleBoardScroll = React.useCallback(() => {
        updateBoardScrollState()
    }, [updateBoardScrollState])

    React.useEffect(() => {
        if (displayOptions.viewMode !== 'board') return

        updateBoardScrollState()

        const scrollEl = boardScrollRef.current
        const contentEl = boardContentRef.current
        const resizeObserver = typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(updateBoardScrollState)
            : null

        if (scrollEl) resizeObserver?.observe(scrollEl)
        if (contentEl) resizeObserver?.observe(contentEl)

        window.addEventListener('resize', updateBoardScrollState)
        const frameId = window.requestAnimationFrame(updateBoardScrollState)

        return () => {
            window.cancelAnimationFrame(frameId)
            window.removeEventListener('resize', updateBoardScrollState)
            resizeObserver?.disconnect()
        }
    }, [boardGroups, displayOptions.viewMode, updateBoardScrollState])

    const boardMaxScrollLeft = Math.max(boardScrollState.scrollWidth - boardScrollState.clientWidth, 0)
    const hasBoardHorizontalOverflow = boardMaxScrollLeft > 1
    const boardScrollbarThumb = React.useMemo(() => {
        if (!hasBoardHorizontalOverflow || boardScrollState.scrollWidth <= 0) {
            return { width: 100, left: 0 }
        }

        const width = Math.max(8, (boardScrollState.clientWidth / boardScrollState.scrollWidth) * 100)
        const maxLeft = Math.max(100 - width, 0)
        const left = boardMaxScrollLeft > 0
            ? (boardScrollState.scrollLeft / boardMaxScrollLeft) * maxLeft
            : 0

        return { width, left }
    }, [boardMaxScrollLeft, boardScrollState, hasBoardHorizontalOverflow])

    const scrollBoardTo = React.useCallback((left: number, behavior: ScrollBehavior = 'auto') => {
        const scrollEl = boardScrollRef.current
        if (!scrollEl) return

        const targetLeft = Math.max(0, Math.min(left, boardMaxScrollLeft))
        scrollEl.scrollTo({ left: targetLeft, behavior })
    }, [boardMaxScrollLeft])

    const handleBoardScrollbarTrackPointerDown = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget) return

        const trackEl = boardScrollbarTrackRef.current
        if (!trackEl || !hasBoardHorizontalOverflow) return

        const rect = trackEl.getBoundingClientRect()
        const clickRatio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0
        scrollBoardTo((clickRatio * boardScrollState.scrollWidth) - (boardScrollState.clientWidth / 2), 'smooth')
    }, [boardScrollState.clientWidth, boardScrollState.scrollWidth, hasBoardHorizontalOverflow, scrollBoardTo])

    const handleBoardScrollbarThumbPointerDown = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        const scrollEl = boardScrollRef.current
        const trackEl = boardScrollbarTrackRef.current
        if (!scrollEl || !trackEl || !hasBoardHorizontalOverflow) return

        event.preventDefault()
        event.stopPropagation()

        const startX = event.clientX
        const startScrollLeft = scrollEl.scrollLeft
        const trackWidth = Math.max(trackEl.clientWidth, 1)
        const thumbWidth = trackWidth * (boardScrollbarThumb.width / 100)
        const draggableWidth = Math.max(trackWidth - thumbWidth, 1)
        const scrollPerPixel = boardMaxScrollLeft / draggableWidth

        const handlePointerMove = (moveEvent: PointerEvent) => {
            const deltaX = moveEvent.clientX - startX
            scrollBoardTo(startScrollLeft + (deltaX * scrollPerPixel))
        }

        const handlePointerUp = () => {
            window.removeEventListener('pointermove', handlePointerMove)
            window.removeEventListener('pointerup', handlePointerUp)
        }

        window.addEventListener('pointermove', handlePointerMove)
        window.addEventListener('pointerup', handlePointerUp)
    }, [boardMaxScrollLeft, boardScrollbarThumb.width, hasBoardHorizontalOverflow, scrollBoardTo])

    const handleBoardScrollbarKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
        if (!hasBoardHorizontalOverflow) return

        const pageStep = Math.max(boardScrollState.clientWidth * 0.85, 1)
        const smallStep = 80

        if (event.key === 'ArrowLeft') {
            event.preventDefault()
            scrollBoardTo(boardScrollState.scrollLeft - smallStep)
        } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            scrollBoardTo(boardScrollState.scrollLeft + smallStep)
        } else if (event.key === 'PageUp') {
            event.preventDefault()
            scrollBoardTo(boardScrollState.scrollLeft - pageStep)
        } else if (event.key === 'PageDown') {
            event.preventDefault()
            scrollBoardTo(boardScrollState.scrollLeft + pageStep)
        } else if (event.key === 'Home') {
            event.preventDefault()
            scrollBoardTo(0)
        } else if (event.key === 'End') {
            event.preventDefault()
            scrollBoardTo(boardMaxScrollLeft)
        }
    }, [boardMaxScrollLeft, boardScrollState.clientWidth, boardScrollState.scrollLeft, hasBoardHorizontalOverflow, scrollBoardTo])

    // 等待工作空间 ID 准备好或数据加载中时显示 loading
    if (loading || !currentWorkspaceId || tasksWorkspaceId !== currentWorkspaceId) {
        return (
            <div className="h-full flex flex-col">
                <div className="flex items-center gap-2 px-6 py-3 border-b border-border/40">
                    <div className="h-6 w-32 bg-muted/30 rounded animate-pulse" />
                </div>
                <div className="flex-1 p-4 space-y-2">
                    {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="h-12 bg-muted/30 rounded animate-pulse" />
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className="h-full min-w-0 flex flex-col">
            {/* 页面头部 Header */}
            <div className="flex h-10 min-w-0 items-center justify-between pl-9 pr-7 border-b border-border/40 bg-background">
                <div className="flex min-w-0 items-center gap-4">
                    <h1 className="text-sm font-normal text-foreground">任务</h1>
                    <Tabs value={activeTab} onValueChange={(v) => handleTabChange(v as TaskTab)}>
                        <TabsList>
                            <TabsTrigger value="assigned">
                                指派给我
                            </TabsTrigger>
                            {/* TODO: 我创建的功能暂时隐藏 */}
                            {/* <TabsTrigger value="created">
                                我创建的
                            </TabsTrigger> */}
                            {/* TODO: 订阅功能暂未实现，先隐藏 */}
                            {/* <TabsTrigger value="subscribed">
                                订阅
                            </TabsTrigger> */}
                            <TabsTrigger value="inbox">
                                收件箱
                            </TabsTrigger>
                            <TabsTrigger value="all">
                                全部任务
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        size="sm"
                        className="h-7 min-w-[104px] justify-between gap-3 px-3 text-xs font-normal"
                        onClick={() => {
                            if (!currentWorkspaceId) {
                                toast.error('请先创建或加入一个团队')
                                return
                            }
                            setCreateDialogOpen(true)
                        }}
                    >
                        <span className="flex items-center gap-1">
                            <Plus className="h-3.5 w-3.5" />
                            <span>新建任务</span>
                        </span>
                        <ShortcutKeycap shortcut="C" />
                    </Button>
                    <div className="w-px h-4 bg-border/60 mx-1" />
                    <TaskFilter
                        filters={filters}
                        onFiltersChange={setFilters}
                        members={members}
                        projects={projects.map(p => ({ id: p.id, name: p.name, color: p.color }))}
                        hideAssigneeFilter={activeTab === 'assigned'}
                        onOpen={ensureWorkspaceContext}
                    />
                    <TaskDisplayOptions
                        options={displayOptions}
                        onOptionsChange={setDisplayOptions}
                    />
                </div>
            </div>

            <div className="flex-1 min-h-0 min-w-0 flex">
                {/* 任务列表/看板 */}
                <div
                    ref={listContainerRef}
                    className={cn(
                        "flex-1 min-w-0 min-h-0",
                        displayOptions.viewMode === 'board'
                            ? "overflow-hidden"
                            : displayOptions.viewMode !== 'schedule' && "overflow-auto list-scrollbar-clean"
                    )}
                >
                {displayOptions.viewMode === 'board' && boardGroups ? (
                    /* 看板视图 */
                    <div className="flex h-full min-h-0 flex-col">
                        <div
                            ref={boardScrollRef}
                            onScroll={handleBoardScroll}
                            className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden task-board-native-scrollbar-hidden"
                        >
                            <div ref={boardContentRef} className="flex h-full min-h-0 w-max gap-4 p-4 pb-3">
                                {boardGroups.map(group => (
                            <div
                                key={group.key}
                                className="flex-shrink-0 w-72 bg-muted/30 rounded-lg flex flex-col max-h-full"
                            >
                                {/* 列头 */}
                                <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
                                    {group.status && GROUP_STATUS_ICONS[group.status] && (
                                        <div className="text-muted-foreground">
                                            {GROUP_STATUS_ICONS[group.status]}
                                        </div>
                                    )}
                                    <h3 className="font-mono text-xs font-medium text-muted-foreground">{group.title}</h3>
                                    <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[10px] text-muted-foreground/70 font-normal min-w-5 justify-center bg-transparent border-0">
                                        {formatGroupCompletionCount(group.tasks)}
                                    </Badge>
                                </div>
                                {/* 任务卡片列表 */}
                                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                                    {group.tasks.map(task => {
                                        const project = getTaskProjectOption(task)
                                        const isCanceled = task.status === 'ARCHIVED'
                                        return (
                                            <div
                                                key={task.id}
                                                onClick={() => navigateToTaskDetail(task.id)}
                                                className={cn(
                                                    'p-3 bg-background rounded-md border border-border/40',
                                                    'hover:border-border hover:shadow-sm cursor-pointer transition-all'
                                                )}
                                            >
                                                {/* 任务编号和优先级 */}
                                                <div className="flex items-center gap-2 mb-2">
                                                    <div onClick={(e) => e.stopPropagation()}>
                                                        <PrioritySignal
                                                            priority={task.priority}
                                                            onChange={(p) => handlePriorityUpdate(task.id, p)}
                                                        />
                                                    </div>
                                                    <span className="text-xs font-mono text-muted-foreground">
                                                        {getTaskCode(task)}
                                                    </span>
                                                </div>
                                                {/* 任务标题 */}
                                                <p
                                                    className={cn(
                                                        'text-sm mb-2 line-clamp-2',
                                                        isCanceled && 'line-through text-muted-foreground'
                                                    )}
                                                    title={task.title}
                                                >
                                                    {task.title}
                                                    {task.parent && (
                                                        <span className="text-muted-foreground text-xs ml-1.5">
                                                            › {task.parent.title.length > 15 ? task.parent.title.slice(0, 15) + '...' : task.parent.title}
                                                        </span>
                                                    )}
                                                </p>
                                                {/* 底部信息 */}
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        {project && (
                                                            <Badge
                                                                variant="secondary"
                                                                className="text-[10px] font-normal px-1.5 py-0 h-4 flex items-center gap-1"
                                                            >
                                                                <span
                                                                    className="w-1.5 h-1.5 rounded-full"
                                                                    style={{ backgroundColor: project.color ?? undefined }}
                                                                />
                                                                <span className="truncate max-w-[60px]">{project.name}</span>
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <div onClick={(e) => e.stopPropagation()}>
                                                        <AssigneeSelector
                                                            value={getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)}
                                                            onChange={(id) => handleAssigneeUpdate(task.id, id)}
                                                            members={getTaskAssigneeOptions(task)}
                                                            size="sm"
                                                            onOpen={ensureWorkspaceContext}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                            </div>
                        </div>

                        <div className="shrink-0 px-4 pb-3 pt-1">
                            <div
                                ref={boardScrollbarTrackRef}
                                role="slider"
                                tabIndex={hasBoardHorizontalOverflow ? 0 : -1}
                                aria-label="横向滚动任务看板"
                                aria-valuemin={0}
                                aria-valuemax={Math.round(boardMaxScrollLeft)}
                                aria-valuenow={Math.round(boardScrollState.scrollLeft)}
                                onPointerDown={handleBoardScrollbarTrackPointerDown}
                                onKeyDown={handleBoardScrollbarKeyDown}
                                className={cn(
                                    "relative h-3 rounded-full bg-muted/70 transition-opacity",
                                    hasBoardHorizontalOverflow ? "opacity-100" : "opacity-40"
                                )}
                            >
                                <div
                                    className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-foreground/35 shadow-sm transition-colors hover:bg-foreground/50"
                                    style={{
                                        width: `${boardScrollbarThumb.width}%`,
                                        left: `${boardScrollbarThumb.left}%`,
                                    }}
                                    onPointerDown={handleBoardScrollbarThumbPointerDown}
                                />
                            </div>
                        </div>
                    </div>
                ) : displayOptions.viewMode === 'timeline' ? (
                    /* 时间线视图 */
                    <TaskTimelineView
                        tasks={filteredTasks.map(task => ({
                            id: task.id,
                            number: task.number,
                            title: task.title,
                            status: task.status,
                            priority: task.priority,
                            startTime: task.startTime,
                            endTime: task.endTime, // Pass endTime
                            dueDate: task.dueDate,
                            assignee: getTaskAssigneeOption(task) ?? task.assignee,
                            project: task.project ? {
                                id: task.project.id,
                                name: task.project.name,
                                color: task.project.color,
                            } : undefined,
                        }))}
                        onTaskClick={(task) => navigateToTaskDetail(task.id)}
                        onTaskStatusChange={(taskId, status) => handleStatusUpdate(taskId, status)}
                    />
                ) : displayOptions.viewMode === 'schedule' ? (
                    /* 时间轴视图 - 展示一天中的任务时段分配 */
                    <DailyTimeline
                        tasks={timelineScheduledTasks}
                        inboxTasks={timelineInboxTasks}
                        completedTasks={[]}
                        selectedDate={timelineDate}
                        onDateChange={handleTimelineDateChange}
                        onTaskUpdate={async (taskId, startTime, endTime) => {
                            try {
                                await updateTask(taskId, { startTime, endTime })
                                refreshData()
                            } catch (error) {
                                console.error('Failed to update task time:', error)
                                toast.error('更新任务时间失败')
                            }
                        }}
                        onTaskComplete={(taskId, newStatus) => {
                            setTasks(prev => prev.map(task =>
                                task.id === taskId ? { ...task, status: newStatus } : task
                            ))
                        }}
                        onTaskCreate={async () => {
                            await refreshData()
                        }}
                        onRefresh={refreshData}
                        showTodoPanel={showScheduleTodoPanel}
                        toolbarActions={
                            <Button
                                variant={showScheduleTodoPanel ? "secondary" : "ghost"}
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => setShowScheduleTodoPanel(prev => !prev)}
                                title={showScheduleTodoPanel ? '隐藏待处理' : '显示待处理'}
                                aria-label={showScheduleTodoPanel ? '隐藏待处理' : '显示待处理'}
                            >
                                <ListTodo className="h-4 w-4" />
                            </Button>
                        }
                        todoPanelLabel="待处理"
                        projects={currentWorkspaceProjects.map(p => ({ id: p.id, name: p.name, color: p.color || '#6366F1' }))}
                        selectedProjectId={activeTab === 'inbox' ? null : undefined}
                        workspaceId={currentWorkspaceId || undefined}
                        members={members}
                        onPhasesLoad={handlePhasesLoad}
                    />
                ) : (
                    /* 列表视图 */
                    <>
                        {filteredTasks.length === 0 && (
                            <div className="px-2 mt-2">
                                <div
                                    onClick={() => setCreateDialogOpen(true)}
                                    className="flex items-center justify-between py-2.5 px-3 border border-dashed border-border/60 rounded-lg cursor-pointer hover:bg-muted/50 transition-colors group"
                                >
                                    <div className="flex items-center gap-3 text-muted-foreground group-hover:text-foreground transition-colors ml-4">
                                        <Plus className="h-4 w-4" />
                                        <span className="text-sm">新建任务</span>
                                    </div>
                                    <ShortcutKeycap shortcut="C" />
                                </div>
                            </div>
                        )}
                        {(activeTab === 'all' || activeTab === 'assigned' || activeTab === 'inbox') && taskGroups ? (
                            <div className="pb-6">
                                {taskGroups.map(group => {
                                    const isCollapsed = collapsedGroups.has(group.key)
                                    const isTodayGroup = group.key === todayDateGroupKey
                                    return (
                                        <div key={group.title}>
                                            <div
                                                ref={(el) => {
                                                    if (el) groupHeaderRefs.current.set(group.key, el)
                                                    else groupHeaderRefs.current.delete(group.key)
                                                }}
                                                className={cn(
                                                    "group/header sticky top-0 z-20 mt-2 first:mt-0 flex h-7 items-center gap-2 px-2 cursor-pointer select-none transition-colors supports-[backdrop-filter]:backdrop-blur-sm",
                                                    isTodayGroup
                                                        ? "bg-sky-50/90 hover:bg-sky-100/90 dark:bg-sky-400/10 dark:hover:bg-sky-400/15"
                                                        : "bg-muted/30 hover:bg-muted/50"
                                                )}
                                                onClick={() => toggleGroup(group.key)}
                                            >
                                                <div className="p-1 rounded-sm hover:bg-muted-foreground/10 text-muted-foreground/50 group-hover/header:text-muted-foreground transition-colors">
                                                    <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isCollapsed && "-rotate-90")} />
                                                </div>
                                                {group.status && GROUP_STATUS_ICONS[group.status] && (
                                                    <div className="text-muted-foreground">
                                                        {GROUP_STATUS_ICONS[group.status]}
                                                    </div>
                                                )}
                                                <h3 className="truncate font-mono text-xs font-medium text-muted-foreground">{group.title}</h3>
                                                <Badge variant="secondary" className="h-4 min-w-5 justify-center border-0 bg-transparent px-1.5 font-mono text-[10px] font-normal text-muted-foreground/70">
                                                    {formatGroupCompletionCount(group.tasks)}
                                                </Badge>
                                            </div>

                                            <div className={cn(
                                                "transition-all duration-200 ease-in-out overflow-hidden",
                                                isCollapsed ? "max-h-0 opacity-0" : "max-h-[5000px] opacity-100"
                                            )}>
                                                {group.tasks.map(task => renderTaskRow(task))}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <div>
                                {filteredTasks.map(task => renderTaskRow(task))}
                            </div>
                        )}
                    </>
                )}
                </div>

            </div>

            {/* 新建任务对话框 */}
            {currentWorkspaceId && (
                <TaskFormDialog
                    open={createDialogOpen}
                    onOpenChange={setCreateDialogOpen}
                    mode="create"
                    initialData={createTaskInitialData}
                    workspaceId={currentWorkspaceId}
                    currentUserId={currentUserId}
                    projects={currentWorkspaceProjects}
                    members={members}
                    onPhasesLoad={handlePhasesLoad}
                    onSubmit={handleCreateTask}
                />
            )}

            <AlertDialog
                open={pendingDeleteTaskId !== null}
                onOpenChange={(open) => {
                    if (!open && !isDeletingTask) {
                        setPendingDeleteTaskId(null)
                    }
                }}
            >
                <AlertDialogContent
                    className="max-w-sm"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>删除任务</AlertDialogTitle>
                        <AlertDialogDescription>
                            确定要删除这个任务吗？此操作无法撤销。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isDeletingTask}>
                            取消
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmOverflowDelete}
                            disabled={isDeletingTask}
                            className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60"
                        >
                            {isDeletingTask ? '处理中...' : '确认'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default MyTasksView
