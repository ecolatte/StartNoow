'use client'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { format, formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
    FolderKanban,
    CheckCircle2,
    FileText,
    Plus,
    MoreHorizontal,
    Users,
    Share2,
    Trash2,
    AlertTriangle,
    Building2,
    Wallet,
    XCircle,
    PenSquare,
    MessageCircle,
    Pencil,
    Star,
    LayoutList,
    CalendarDays,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AdaptiveToolbar } from '@/components/ui/adaptive-toolbar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TaskFormDialog, type TaskFormData } from '@/components/task'
import { TaskFilter, type TaskFilterValues } from '@/components/task/task-filter'
import { AssigneeSelector } from '@/components/task/assignee-selector'
import { PhasedTaskView } from '@/components/project/phased-task-view'
import { ProjectHealthSelector } from '@/components/project/project-health-selector'
import { ProjectMilestones } from '@/components/project/project-milestones'
import { ProjectStatusSelector } from '@/components/project/project-status-selector'
import { ProjectMemberManager } from '@/components/project/project-member-manager'
import { ProjectUpdates } from '@/components/project/project-updates'
import { ProjectManagerOverviewModule } from '@/components/project/project-manager-overview-module'
import { ProjectTaskTimelineView } from '@/components/project/project-task-timeline-view'
import { createAiInterventionIdentity } from '@/lib/ai/chat-agent-identity'
import { AiEditor } from '@/components/editor/ai-editor'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import {
    deleteProject,
    getProjectDeleteImpact,
    updateProject,
    updateProjectStatus,
    updateProjectHealth,
    updateProjectOwner,
    updateProjectDateRange,
    createProjectPhase,
    startProject as startProjectAction,
} from '@/app/actions/project'
import {
    createProjectUpdate,
    getProjectUpdates,
    getProjectUpdateComments,
    createProjectUpdateComment,
    updateProjectUpdateComment,
    deleteProjectUpdateComment,
    deleteProjectUpdate,
    type ProjectUpdateCommentData,
    type ProjectUpdateData,
} from '@/app/actions/project-update'
import { createTask, type TaskWithSubtasks } from '@/app/actions/task'
import { getDocs, createDoc, deleteDoc } from '@/app/actions/doc'
import { getClients, type ClientListItem } from '@/app/actions/client'
import { getWorkspaceAssignableMembers, getWorkspaceMembers } from '@/app/actions/workspace'
import { isProjectStarred, toggleProjectStar } from '@/app/actions/starred-projects'
import { useUIStore } from '@/stores/ui-store'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { emitAiTaskMutationRefresh } from '@/lib/events'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { WorkspaceBreadcrumb } from '@/components/workbench/workspace-breadcrumb'
import type { ProjectHealth, ProjectStatus } from '@prisma/client'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { appToast } from '@/lib/app-toast'
import { normalizeRichTextDescription } from '@/lib/rich-text'
import { getAvatarInitials } from '@/lib/identifier'
import { buildProjectTaskReturnTrail, buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { toast } from 'sonner'
import { useProjectRealtimeUpdates, useRealtimeRefresh, useRealtimeEvent } from '@/hooks/use-realtime'
import { RealtimeEventType } from '@/lib/realtime/types'
import {
    useProjectOverview,
    useProjectStructure,
    useProjectTaskStats,
    useStoredProjectOverview,
    type ProjectBasicData,
    type ProjectOverview,
    type ProjectPhase,
} from '@/hooks/use-project-data'
import { ProjectWorkspaceSkeleton } from './project-workspace-skeleton'
import {
    getAssignedMemberKey,
    mapWorkspaceAssignableMemberToOption,
    type WorkspaceAssignableMemberRecord,
} from '@/lib/assignable-members'

const QUICK_HEALTH_OPTIONS: { value: ProjectHealth; label: string; icon: React.ElementType; color: string }[] = [
    { value: 'ON_TRACK', label: '正常', icon: CheckCircle2, color: 'text-green-600' },
    { value: 'AT_RISK', label: '有风险', icon: AlertTriangle, color: 'text-amber-600' },
    { value: 'OFF_TRACK', label: '偏离', icon: XCircle, color: 'text-red-600' },
]

const overviewEmptyActionClassName = cn(
    'group h-14 w-full justify-center gap-2.5 rounded-lg border border-dashed border-border/60 bg-background px-4 text-sm font-medium text-muted-foreground shadow-none',
    'transition-colors hover:border-border hover:bg-muted/40 hover:text-foreground'
)

const PROJECT_TASK_FILTER_SECTIONS = ['status', 'assignee', 'startDate'] as const
const EMPTY_PROJECT_PHASES: ProjectPhase[] = []
const EMPTY_PROJECT_TASKS: TaskWithSubtasks[] = []

interface ProjectWorkspaceProps {
    projectId: string
    onBack?: () => void
    onDocOpen?: (docId: string) => void
    onTitleChange?: (title: string) => void
    isFocused?: boolean
    /** Initial project data from list page for instant display */
    initialData?: Partial<ProjectBasicData> | null
}

type ProjectWorkspaceDoc = {
    id: string
    title: string | null
    updatedAt: Date
    docType?: string | null
}

type WorkspaceMemberRecord = {
    id: string
    role: string
    user: {
        id: string
        name: string | null
        email: string | null
        avatarUrl: string | null
    }
}

type ProjectWorkspaceTab = 'overview' | 'tasks' | 'updates'

function isProjectWorkspaceTab(value: string | null): value is ProjectWorkspaceTab {
    return value === 'overview' || value === 'tasks' || value === 'updates'
}

function DeleteDocButton({
    docId,
    onDelete
}: {
    docId: string
    onDelete: (id: string) => Promise<void>
}) {
    return (
        <ConfirmPopover
            title="确认删除？"
            onConfirm={() => onDelete(docId)}
            variant="destructive"
        >
            <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-destructive transition-opacity opacity-0 group-hover:opacity-100"
                onClick={(e) => e.stopPropagation()}
            >
                <Trash2 className="h-4 w-4" />
            </Button>
        </ConfirmPopover>
    )
}

function DeleteUpdateButton({
    updateId,
    onDelete
}: {
    updateId: string
    onDelete: (id: string) => Promise<void>
}) {
    return (
        <ConfirmPopover
            title="确认删除此更新？"
            onConfirm={() => onDelete(updateId)}
            variant="destructive"
        >
            <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-destructive transition-opacity opacity-0 group-hover:opacity-100"
                onClick={(e) => e.stopPropagation()}
            >
                <Trash2 className="h-4 w-4" />
            </Button>
        </ConfirmPopover>
    )
}

export function ProjectWorkspace({ projectId, onTitleChange, isFocused = true, initialData }: ProjectWorkspaceProps) {
    const router = useRouter()
    const { data: session } = useSession()
    const searchParams = useSearchParams()
    const urlTab = searchParams.get('tab')
    const [activeTab, setActiveTab] = React.useState<ProjectWorkspaceTab>(isProjectWorkspaceTab(urlTab) ? urlTab : 'overview')
    // 检测是否从星标项目入口进入（URL 中使用 projectId 而不是 id）
    const isFromStarredProjects = searchParams.get('projectId') !== null
    const setAiContext = useUIStore((state) => state.setAiContext)
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const cachedOverview = useStoredProjectOverview(projectId, session?.user?.id)

    // ============ SWR Hooks for Core Data ============
    // Convert initialData to the format expected by the first-screen overview cache.
    const swrInitialOverview = React.useMemo<ProjectOverview | undefined>(() => {
        if (!initialData) return cachedOverview ?? undefined

        return {
            project: initialData as ProjectBasicData,
            workspaceId: initialData.workspace?.id ?? null,
            currentUserId: '',
            currentUserProjectRole: null,
            taskStats: { total: 0, done: 0, inProgress: 0, todo: 0, completionRate: 0 },
            phaseCount: 0,
            backlogTaskCount: 0,
            canStartProject: false,
            permissions: {
                canReadProject: true,
                canReadTasks: false,
            },
        } as ProjectOverview
    }, [cachedOverview, initialData])

    // First-screen data: project metadata, user role, and lightweight task stats.
    const {
        data: overviewData,
        isLoading: isOverviewLoading,
        mutate: mutateOverview,
        error: overviewError,
    } = useProjectOverview(projectId, swrInitialOverview, session?.user?.id)

    // Full task structure is only needed in the tasks tab.
    const shouldLoadTaskStructure = activeTab === 'tasks'
    const {
        data: structureData,
        isLoading: isStructureLoading,
        mutate: mutateStructure,
        error: structureError
    } = useProjectStructure(shouldLoadTaskStructure ? projectId : null)

    React.useEffect(() => {
        if (process.env.NODE_ENV !== 'development') return

        console.debug('[ProjectWorkspace] State Update:', {
            projectId,
            isLoading: isOverviewLoading,
            hasOverview: !!overviewData,
            hasStructure: !!structureData,
            error: overviewError || structureError,
            isInitialLoading: isOverviewLoading && !overviewData
        })
    }, [projectId, isOverviewLoading, overviewData, structureData, overviewError, structureError])

    const {
        data: swrTaskStats,
        mutate: mutateTaskStats
    } = useProjectTaskStats(shouldLoadTaskStructure ? projectId : null)

    // Derive state from SWR data
    const project = overviewData?.project ?? null
    const phases = structureData?.phases ?? EMPTY_PROJECT_PHASES
    const backlog = structureData?.backlog ?? EMPTY_PROJECT_TASKS
    const workspaceId = overviewData?.workspaceId ?? structureData?.workspaceId ?? null

    // Local state for non-SWR data (these don't benefit from caching)
    const [docs, setDocs] = React.useState<ProjectWorkspaceDoc[]>([])
    const userId = overviewData?.currentUserId || null

    const taskStats = swrTaskStats ?? overviewData?.taskStats ?? null

    // Overall loading state - true only when we have NO data at all
    const isInitialLoading = isOverviewLoading && !overviewData

    // 🔧 骨架屏超时保护：如果加载超过 8 秒仍在骨架屏，自动重试获取数据
    React.useEffect(() => {
        if (!isInitialLoading) return

        const retryTimer = setTimeout(() => {
            console.warn('[ProjectWorkspace] ⚠️ Initial loading exceeded 8s, triggering SWR retry for project:', projectId)
            mutateOverview()
        }, 8000)

        return () => clearTimeout(retryTimer)
    }, [isInitialLoading, projectId, mutateOverview])

    // Helper to optimistically update project data in SWR cache
    const updateProjectOptimistic = React.useCallback((
        updater: (current: typeof project) => typeof project
    ) => {
        mutateOverview((current) => {
            if (!current) return current
            return {
                ...current,
                project: updater(current.project) as typeof current.project,
            }
        }, false)
    }, [mutateOverview])

    // 删除项目相关状态
    const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)
    const [deleteConfirmName, setDeleteConfirmName] = React.useState('')
    const [isDeleting, setIsDeleting] = React.useState(false)
    const [deleteImpact, setDeleteImpact] = React.useState<{ tasks: number; documents: number } | null>(null)
    const [deleteImpactLoading, setDeleteImpactLoading] = React.useState(false)

    // 概览页快速更新
    const [quickUpdateContent, setQuickUpdateContent] = React.useState('')
    const [quickUpdateHealth, setQuickUpdateHealth] = React.useState<ProjectHealth>('ON_TRACK')
    const [quickUpdateSubmitting, setQuickUpdateSubmitting] = React.useState(false)
    const [latestUpdate, setLatestUpdate] = React.useState<ProjectUpdateData | null>(null)
    const [latestUpdateLoading, setLatestUpdateLoading] = React.useState(false)
    const [showQuickUpdateForm, setShowQuickUpdateForm] = React.useState(false)
    const quickUpdateFormRef = React.useRef<HTMLDivElement | null>(null)
    const [latestComments, setLatestComments] = React.useState<ProjectUpdateCommentData[]>([])
    const [commentContent, setCommentContent] = React.useState('')
    const [commentSubmitting, setCommentSubmitting] = React.useState(false)
    const [showComments, setShowComments] = React.useState(false)
    const [editingCommentId, setEditingCommentId] = React.useState<string | null>(null)
    const [editCommentContent, setEditCommentContent] = React.useState('')
    const [description, setDescription] = React.useState('')
    const [startingProject, setStartingProject] = React.useState(false)
    const compactRichText = React.useCallback((html: string) => {
        if (!html) return ''
        // 去掉多余空段落，避免评论区被编辑器空内容撑高
        return html
            .replace(/(<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*)+$/gi, '')
            .replace(/(<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*){2,}/gi, '<p><br></p>')
    }, [])

    const getPlainText = React.useCallback((html: string) => {
        return html.replace(/<[^>]*>/g, '').trim()
    }, [])

    // 新建任务弹窗相关状态
    const [createTaskDialogOpen, setCreateTaskDialogOpen] = React.useState(false)
    const [createTaskPhaseId, setCreateTaskPhaseId] = React.useState<string | null>(null)

    // 成员管理弹窗
    const [memberDialogOpen, setMemberDialogOpen] = React.useState(false)
    // 工作区成员（用于负责人选择）
    const [workspaceMembers, setWorkspaceMembers] = React.useState<WorkspaceMemberRecord[]>([])
    const [workspaceMembersLoaded, setWorkspaceMembersLoaded] = React.useState(false)
    const [taskAssignableMembers, setTaskAssignableMembers] = React.useState<Array<{
        id: string
        name: string | null
        email: string
        avatarUrl: string | null
        memberType?: 'human' | 'ai'
        subtitle?: string | null
    }>>([])
    const [taskAssignableMembersLoaded, setTaskAssignableMembersLoaded] = React.useState(false)
    const [docsLoaded, setDocsLoaded] = React.useState(false)
    const latestDocsLoadRef = React.useRef(0)
    const [propertyClientsLoaded, setPropertyClientsLoaded] = React.useState(false)
    // 活动记录刷新 key
    const [activityRefreshKey, setActivityRefreshKey] = React.useState(0)
    // 当前激活的 Tab - 从 URL 参数读取，默认为 overview
    const currentProjectHref = React.useMemo(() => {
        const currentSearch = searchParams.toString()
        return currentSearch ? `/dashboard?${currentSearch}` : `/dashboard?view=project&id=${projectId}`
    }, [projectId, searchParams])

    useOperationScope({
        workspaceId,
        surface: 'project',
        subView: activeTab,
        rootEntity: project ? {
            type: 'project',
            id: projectId,
            name: project.name,
        } : {
            type: 'project',
            id: projectId,
        },
        enabled: isFocused,
    })
    // 任务视图模式：列表 vs 时间线
    const [tasksView, setTasksView] = React.useState<'list' | 'timeline'>('list')
    const [taskFilters, setTaskFilters] = React.useState<TaskFilterValues>({})

    // Sync activeTab with URL parameters
    React.useEffect(() => {
        const started = project?.status !== 'PLANNED' || !!latestUpdate

        if (urlTab === 'updates' && !started) {
            setActiveTab('overview')
            return
        }

        if (isProjectWorkspaceTab(urlTab)) {
            setActiveTab(urlTab)
        } else if (!urlTab) {
            setActiveTab('overview')
        }
    }, [latestUpdate, project?.status, urlTab])

    React.useEffect(() => {
        if (!optionalFeaturesEnabled || urlTab !== 'ai-execution' || !workspaceId) {
            return
        }

        const params = new URLSearchParams(searchParams.toString())
        params.set('view', 'ai-execution')
        params.set('id', workspaceId)
        params.set('aiProjectFilter', projectId)
        params.delete('projectId')
        params.delete('tab')
        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    }, [projectId, router, searchParams, urlTab, workspaceId])

    React.useEffect(() => {
        if (activeTab !== 'updates' || project?.status !== 'PLANNED' || !!latestUpdate) return

        const params = new URLSearchParams(searchParams.toString())
        params.delete('tab')
        setActiveTab('overview')
        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    }, [activeTab, latestUpdate, project?.status, router, searchParams])
    // 内联编辑标题
    const [isEditingTitle, setIsEditingTitle] = React.useState(false)
    const [inlineTitle, setInlineTitle] = React.useState('')
    // 属性面板客户列表
    const [propertyClients, setPropertyClients] = React.useState<ClientListItem[]>([])
    // 星标状态
    const [isStarred, setIsStarred] = React.useState(false)
    const [isTogglingStarred, setIsTogglingStarred] = React.useState(false)
    const loadLatestUpdate = React.useCallback(async (pid: string) => {
        setLatestUpdateLoading(true)
        try {
            const latestRes = await getProjectUpdates(pid, 1)
            if (latestRes.success && latestRes.updates?.length) {
                const latest = latestRes.updates[0]
                setLatestUpdate(latest)
                const commentsRes = await getProjectUpdateComments(latest.id)
                if (commentsRes.success) {
                    setLatestComments(commentsRes.comments)
                } else {
                    setLatestComments([])
                }
            } else {
                setLatestUpdate(null)
                setLatestComments([])
            }
        } catch (error) {
            console.error('Failed to load latest update:', error)
            setLatestUpdate(null)
            setLatestComments([])
        } finally {
            setLatestUpdateLoading(false)
        }
    }, [])

    // 使用 ref 存储回调，避免依赖变化导致无限循环
    const onTitleChangeRef = React.useRef(onTitleChange)
    React.useEffect(() => {
        onTitleChangeRef.current = onTitleChange
    }, [onTitleChange])

    // 判断是否为复杂项目（有阶段）
    const overviewPhaseCount = overviewData?.phaseCount ?? phases.length
    const isComplexProject = overviewPhaseCount > 0

    // 获取当前用户的项目角色
    const userProjectRole = React.useMemo(() => {
        if (overviewData?.currentUserProjectRole) return overviewData.currentUserProjectRole
        if (!userId || !project?.members) return null
        const member = project.members.find(m => m.id === userId)
        return member?.role || null
    }, [overviewData?.currentUserProjectRole, userId, project?.members])

    // 权限控制：
    // OWNER - 可编辑所有属性
    // MEMBER - 只读
    // EXTERNAL - 只读，看不到客户
    const canEdit = userProjectRole === 'OWNER'
    const canManageStatus = userProjectRole === 'OWNER' || userProjectRole === 'MEMBER'
    const canViewClient = optionalFeaturesEnabled && (userProjectRole === 'OWNER' || userProjectRole === 'MEMBER')
    const hasStarted = project?.status !== 'PLANNED' || !!latestUpdate
    const canStartProject = overviewData?.canStartProject ?? (phases.length > 0 || backlog.length > 0)

    const handleProjectMembersUpdated = React.useCallback((update: {
        members: { id: string; name: string | null; avatarUrl: string | null; role: string }[]
        lead: { id: string; name: string | null; avatarUrl: string | null } | null
        leadId: string | null
    }) => {
        // Update SWR cache with new member data
        mutateOverview(current => {
            if (!current) return current
            return {
                ...current,
                project: {
                    ...current.project,
                    members: update.members,
                    lead: update.lead,
                    leadId: update.leadId,
                }
            }
        }, false)
    }, [mutateOverview])

    React.useEffect(() => {
        if (!deleteDialogOpen) return
        setDeleteImpact(null)
        setDeleteImpactLoading(true)
        getProjectDeleteImpact(projectId)
            .then((res) => {
                if (res.success && res.counts) {
                    setDeleteImpact(res.counts)
                } else if (!res.success) {
                    toast.error(res.message || '获取删除影响失败')
                }
            })
            .catch(() => {
                toast.error('获取删除影响失败')
            })
            .finally(() => setDeleteImpactLoading(false))
    }, [deleteDialogOpen, projectId])

    const loadDocs = React.useCallback(async ({ force = false }: { force?: boolean } = {}) => {
        if (!projectId || !workspaceId || (!force && docsLoaded)) return
        const loadId = latestDocsLoadRef.current + 1
        latestDocsLoadRef.current = loadId

        try {
            const docsResult = await getDocs(workspaceId, projectId)
            if (latestDocsLoadRef.current !== loadId) return

            if (docsResult.success) {
                setDocs((docsResult.data as ProjectWorkspaceDoc[] | undefined) || [])
            }
            setDocsLoaded(true)
        } catch (error) {
            console.error('Failed to fetch project docs:', error)
        }
    }, [docsLoaded, projectId, workspaceId])

    const loadWorkspaceMembers = React.useCallback(async () => {
        if (!workspaceId || workspaceMembersLoaded) return
        try {
            const membersResult = await getWorkspaceMembers(workspaceId)
            if (membersResult.success && membersResult.members && membersResult.members.length > 0) {
                setWorkspaceMembers(membersResult.members as WorkspaceMemberRecord[])
            }
            setWorkspaceMembersLoaded(true)
        } catch (error) {
            console.error('Failed to fetch workspace members:', error)
        }
    }, [workspaceId, workspaceMembersLoaded])

    const loadAssignableMembers = React.useCallback(async () => {
        if (!workspaceId || taskAssignableMembersLoaded) return
        try {
            const assignableMembersResult = await getWorkspaceAssignableMembers(workspaceId)
            if (assignableMembersResult.success && assignableMembersResult.members) {
                setTaskAssignableMembers(
                    (assignableMembersResult.members as WorkspaceAssignableMemberRecord[]).map(mapWorkspaceAssignableMemberToOption)
                )
            }
            setTaskAssignableMembersLoaded(true)
        } catch (error) {
            console.error('Failed to fetch assignable members:', error)
        }
    }, [taskAssignableMembersLoaded, workspaceId])

    const loadTaskFormOptions = React.useCallback(() => {
        loadAssignableMembers()
    }, [loadAssignableMembers])

    const loadPropertyClients = React.useCallback(async () => {
        if (!workspaceId || propertyClientsLoaded) return
        try {
            const clientList = await getClients(workspaceId)
            setPropertyClients(clientList)
            setPropertyClientsLoaded(true)
        } catch (error) {
            console.error('Failed to fetch clients:', error)
        }
    }, [propertyClientsLoaded, workspaceId])

    const loadStarred = React.useCallback(async () => {
        try {
            const starred = await isProjectStarred(projectId)
            setIsStarred(starred)
        } catch (error) {
            console.error('Failed to fetch starred state:', error)
        }
    }, [projectId])

    // Update description when project data changes
    React.useEffect(() => {
        if (project?.description !== undefined) {
            setDescription(normalizeRichTextDescription(project.description) ?? '')
        }
    }, [project?.description])

    // Notify parent about the title for tab display
    React.useEffect(() => {
        if (project?.name) {
            onTitleChangeRef.current?.(project.name)
        }
    }, [project?.name])

    const resetQuickUpdateForm = React.useCallback(() => {
        setQuickUpdateContent('')
        setQuickUpdateHealth(project?.health || 'ON_TRACK')
        setShowQuickUpdateForm(false)
    }, [project?.health])

    React.useEffect(() => {
        if (!showQuickUpdateForm) return

        const handlePointerDownOutside = (event: PointerEvent) => {
            if (quickUpdateSubmitting) return

            const textContent = getPlainText(quickUpdateContent)
            if (textContent) return

            const target = event.target
            if (!(target instanceof Node)) return

            if (quickUpdateFormRef.current?.contains(target)) return

            if (target instanceof Element && target.closest('[data-radix-popper-content-wrapper]')) return

            resetQuickUpdateForm()
        }

        document.addEventListener('pointerdown', handlePointerDownOutside)
        return () => {
            document.removeEventListener('pointerdown', handlePointerDownOutside)
        }
    }, [showQuickUpdateForm, quickUpdateSubmitting, quickUpdateContent, resetQuickUpdateForm, getPlainText])

    // 概览页快速发布更新
    const handleQuickUpdateSubmit = React.useCallback(async () => {
        const textContent = getPlainText(quickUpdateContent)
        if (!textContent) return
        setQuickUpdateSubmitting(true)
        try {
            const result = await createProjectUpdate({
                projectId,
                health: quickUpdateHealth,
                content: quickUpdateContent,
            })
            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setQuickUpdateContent('')
                setQuickUpdateHealth(project?.health || 'ON_TRACK')
                setActivityRefreshKey(k => k + 1)
                await loadLatestUpdate(projectId)
                setShowQuickUpdateForm(false)
            } else {
                toast.error(result.message || '发布更新失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '发布更新失败')
        } finally {
            setQuickUpdateSubmitting(false)
        }
    }, [projectId, quickUpdateContent, quickUpdateHealth, project?.health, loadLatestUpdate, getPlainText, triggerAiMessage])

    const handleAddComment = React.useCallback(async () => {
        const textContent = getPlainText(commentContent)
        if (!textContent || !latestUpdate) return
        setCommentSubmitting(true)
        try {
            // AIEditor 输出的是 HTML，直接保存
            const res = await createProjectUpdateComment(latestUpdate.id, commentContent)
            if (res.success) {
                if (res.aiIntervention?.triggered) {
                    triggerAiMessage(
                        res.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            res.aiIntervention.aiEmployeeId,
                            res.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${res.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setCommentContent('')
                await loadLatestUpdate(projectId)
            } else {
                toast.error(res.message || '评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '评论失败')
        } finally {
            setCommentSubmitting(false)
        }
    }, [commentContent, latestUpdate, loadLatestUpdate, projectId, getPlainText, triggerAiMessage])

    // 编辑评论
    const handleEditComment = React.useCallback((comment: { id: string; content: string }) => {
        setEditingCommentId(comment.id)
        setEditCommentContent(comment.content)
    }, [])

    // 保存评论
    const handleSaveComment = React.useCallback(async () => {
        if (!editingCommentId) return
        const textContent = getPlainText(editCommentContent)
        if (!textContent) return

        try {
            const result = await updateProjectUpdateComment(editingCommentId, editCommentContent)
            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setEditingCommentId(null)
                setEditCommentContent('')
                await loadLatestUpdate(projectId)
            } else {
                toast.error(result.message || '更新评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '更新评论失败')
        }
    }, [editingCommentId, editCommentContent, loadLatestUpdate, projectId, getPlainText, triggerAiMessage])

    // 删除评论
    const handleDeleteComment = React.useCallback(async (commentId: string) => {
        try {
            const result = await deleteProjectUpdateComment(commentId)
            if (result.success) {
                await loadLatestUpdate(projectId)
            } else {
                toast.error(result.message || '删除评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除评论失败')
        }
    }, [loadLatestUpdate, projectId])

    // 轻量级刷新：只刷新任务数据 - 使用 SWR mutate
    const refreshTasks = React.useCallback(async () => {
        if (!projectId) return
        try {
            const refreshes: Promise<unknown>[] = [
                mutateOverview(),
                mutateTaskStats(),
            ]
            if (shouldLoadTaskStructure || structureData) {
                refreshes.push(mutateStructure())
            }
            await Promise.all(refreshes)
        } catch (error) {
            console.error('Failed to refresh tasks:', error)
        }
    }, [projectId, mutateOverview, mutateStructure, mutateTaskStats, shouldLoadTaskStructure, structureData])

    // 切换 Tab 并更新 URL 参数（保持刷新后 Tab 状态不变）
    const handleTabChange = React.useCallback((tab: ProjectWorkspaceTab) => {
        if (tab === 'updates' && !hasStarted) {
            tab = 'overview'
        }
        setActiveTab(tab)
        // 更新 URL 参数，保持其他参数不变
        const params = new URLSearchParams(searchParams.toString())
        if (tab === 'overview') {
            params.delete('tab')  // 默认值不需要在 URL 中显示
        } else {
            params.set('tab', tab)
        }
        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    }, [hasStarted, searchParams, router])

    const handleStartProject = React.useCallback(async () => {
        if (startingProject) return

        if (!canManageStatus) {
            toast.error('没有权限启动该项目')
            return
        }

        if (!canStartProject) {
            toast.error('项目中还没有任何内容，无法启动')
            return
        }

        setStartingProject(true)
        try {
            const result = await startProjectAction(projectId)
            if (!result.success) {
                toast.error(result.message || '启动项目失败')
                return
            }

            updateProjectOptimistic(prev => prev ? { ...prev, status: 'STARTED' } : null)
            await Promise.all([
                mutateOverview(),
                shouldLoadTaskStructure ? mutateStructure() : Promise.resolve(),
                mutateTaskStats(),
                loadLatestUpdate(projectId),
            ])
            setActivityRefreshKey(k => k + 1)
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '启动项目失败')
        } finally {
            setStartingProject(false)
        }
    }, [
        canManageStatus,
        canStartProject,
        loadLatestUpdate,
        mutateOverview,
        mutateStructure,
        mutateTaskStats,
        projectId,
        shouldLoadTaskStructure,
        startingProject,
        updateProjectOptimistic,
    ])

    // 打开新建任务弹窗
    const handleCreateTask = React.useCallback((phaseId: string | null) => {
        loadTaskFormOptions()
        setCreateTaskPhaseId(phaseId)
        setCreateTaskDialogOpen(true)
    }, [loadTaskFormOptions])

    // 新建阶段
    const handleCreateMilestone = React.useCallback(async (name: string) => {
        const result = await createProjectPhase({
            projectId,
            name,
        })
        if (result.success) {
            refreshTasks()
            toast.success(result.message)
        } else {
            toast.error(result.message || '新建阶段失败')
        }
    }, [projectId, refreshTasks])

    // 提交新建任务
    const handleSubmitCreateTask = React.useCallback(async (data: TaskFormData) => {
        if (!workspaceId) return
        try {
            const result = await createTask({
                projectId,
                workspaceId,
                title: data.title,
                description: data.description,
                status: data.status,
                priority: data.priority,
                assigneeId: data.assigneeId || undefined,
                phaseId: createTaskPhaseId || undefined,
                startTime: data.startDate || undefined,
                dueDate: data.dueDate || undefined,
            })
            if (!result.success) {
                toast.error(result.message || '新建任务失败')
                return
            }
            setCreateTaskDialogOpen(false)
            refreshTasks()
            emitAiTaskMutationRefresh({
                taskId: result.task?.id,
                projectId,
            })
        } catch (error) {
            console.error('Failed to create task:', error)
        }
    }, [projectId, workspaceId, createTaskPhaseId, refreshTasks])

    // 切换星标状态
    const handleToggleStar = React.useCallback(async () => {
        if (isTogglingStarred) return
        setIsTogglingStarred(true)
        try {
            const result = await toggleProjectStar(projectId)
            if (result.success) {
                setIsStarred(result.isStarred ?? false)
                appToast.success(result.autoEnabled ? '已添加星标，并自动开启了星标导航' : result.message)
                // 统一触发刷新事件，后端已处理所有逻辑
                window.dispatchEvent(new Event('navigation-settings-changed'))
                window.dispatchEvent(new Event('starred-projects-changed'))
                window.dispatchEvent(new Event('starred-items-changed'))
            } else {
                toast.error(result.message)
            }
        } catch {
            toast.error('操作失败')
        } finally {
            setIsTogglingStarred(false)
        }
    }, [projectId, isTogglingStarred])


    const handleDeleteLatestUpdate = async (id: string) => {
        try {
            const res = await deleteProjectUpdate(id)
            if (res.success) {
                // 删除成功后重新加载最新更新
                await loadLatestUpdate(projectId)
                // 同时也刷新活动列表，因为可能有新的"删除"活动记录（如果有的话，或者只是列表变了）
                setActivityRefreshKey(k => k + 1)
            } else {
                toast.error(res.message || '删除更新失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除更新失败')
        }
    }

    const handleUpdateDescription = async (nextHtml?: string) => {
        if (!project) return

        const nextDescription = normalizeRichTextDescription(nextHtml ?? description) ?? null
        if (description !== (nextDescription ?? '')) {
            setDescription(nextDescription ?? '')
        }
        if (project.description === nextDescription) return

        try {
            await updateProject(projectId, { description: nextDescription })
            updateProjectOptimistic(prev => prev ? { ...prev, description: nextDescription } : null)
        } catch (error) {
            console.error('Failed to update project description:', error)
        }
    }

    const handleTitleSave = async () => {
        if (!inlineTitle.trim() || inlineTitle === project?.name) {
            setIsEditingTitle(false)
            if (project?.name) setInlineTitle(project.name)
            return
        }

        try {
            const result = await updateProject(projectId, { name: inlineTitle })
            if (result.success) {
                updateProjectOptimistic(prev => prev ? { ...prev, name: inlineTitle } : null)
                toast.success('项目名称已更新')
            } else {
                toast.error(result.message || '更新失败')
                setInlineTitle(project?.name || '')
            }
        } catch {
            toast.error('更新失败')
            setInlineTitle(project?.name || '')
        } finally {
            setIsEditingTitle(false)
        }
    }

    React.useEffect(() => {
        if (activeTab === 'overview') {
            loadDocs()
        }
    }, [activeTab, loadDocs])

    React.useEffect(() => {
        if (activeTab === 'tasks' || createTaskDialogOpen) {
            loadTaskFormOptions()
        }
    }, [activeTab, createTaskDialogOpen, loadTaskFormOptions])

    React.useEffect(() => {
        if (memberDialogOpen) {
            loadWorkspaceMembers()
        }
    }, [loadWorkspaceMembers, memberDialogOpen])

    React.useEffect(() => {
        window.setTimeout(() => {
            loadStarred()
        }, 0)
    }, [loadStarred])

    // 独立加载最新发布，避免被补充数据链路的失败/早返回影响
    React.useEffect(() => {
        if (!projectId) return
        loadLatestUpdate(projectId)
    }, [projectId, loadLatestUpdate])

    // 监听 AI 工具触发的任务刷新事件
    React.useEffect(() => {
        const handleRefreshTasks = (e: CustomEvent<{ projectId?: string }>) => {
            // 添加空值检查：e.detail 可能为 null
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                refreshTasks()
            }
        }

        window.addEventListener('ai-refresh-tasks', handleRefreshTasks as EventListener)
        return () => {
            window.removeEventListener('ai-refresh-tasks', handleRefreshTasks as EventListener)
        }
    }, [projectId, refreshTasks])

    // 监听 AI 工具触发的成员弹窗事件
    React.useEffect(() => {
        const handleOpenMembers = (e: CustomEvent<{ projectId?: string }>) => {
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                setMemberDialogOpen(true)
            }
        }

        const handleOpenCreateTask = (e: CustomEvent<{ projectId?: string; projectName?: string }>) => {
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                loadTaskFormOptions()
                setCreateTaskDialogOpen(true)
            }
        }

        const handleCreateMilestone = (e: CustomEvent<{ projectId?: string }>) => {
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                handleTabChange('tasks')
            }
        }

        window.addEventListener('ai-open-project-members', handleOpenMembers as EventListener)
        window.addEventListener('ai-open-create-task', handleOpenCreateTask as EventListener)
        window.addEventListener('ai-create-milestone', handleCreateMilestone as EventListener)

        return () => {
            window.removeEventListener('ai-open-project-members', handleOpenMembers as EventListener)
            window.removeEventListener('ai-open-create-task', handleOpenCreateTask as EventListener)
            window.removeEventListener('ai-create-milestone', handleCreateMilestone as EventListener)
        }
    }, [projectId, handleTabChange, loadTaskFormOptions])

    const refreshProjectSummary = React.useCallback(() => {
        mutateOverview()
        if (shouldLoadTaskStructure) {
            mutateStructure()
        }
        mutateTaskStats()
        setActivityRefreshKey(k => k + 1)
    }, [mutateOverview, mutateStructure, mutateTaskStats, shouldLoadTaskStructure])

    // AI 刷新项目事件监听
    React.useEffect(() => {
        const handleRefreshProject = (e: CustomEvent<{ projectId?: string }>) => {
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                refreshProjectSummary()
            }
        }

        window.addEventListener('ai-refresh-project', handleRefreshProject as EventListener)
        return () => {
            window.removeEventListener('ai-refresh-project', handleRefreshProject as EventListener)
        }
    }, [projectId, refreshProjectSummary])

    // 实时更新：监听项目相关的实时事件
    const triggerTaskRefresh = useRealtimeRefresh(refreshTasks)
    const triggerProjectRefresh = useRealtimeRefresh(() => {
        refreshProjectSummary()
        loadLatestUpdate(projectId)
    })

    // 快捷键 C：打开任务创建弹窗
    React.useEffect(() => {
        if (!isFocused) return

        const handleKeyDown = (e: KeyboardEvent) => {
            // 检查是否按下了 C 键（不区分大小写）
            if (e.key.toLowerCase() !== 'c') return

            // 如果有修饰键，不处理
            if (e.metaKey || e.ctrlKey || e.altKey) return

            // 检查当前焦点是否在编辑框中
            const activeElement = document.activeElement
            if (activeElement) {
                const tagName = activeElement.tagName.toLowerCase()
                // 排除 input、textarea 和 contenteditable 元素
                if (
                    tagName === 'input' ||
                    tagName === 'textarea' ||
                    (activeElement as HTMLElement).isContentEditable
                ) {
                    return
                }
            }

            // 阻止默认行为并打开任务创建弹窗
            e.preventDefault()
            loadTaskFormOptions()
            setCreateTaskPhaseId(null)
            setCreateTaskDialogOpen(true)
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => {
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [isFocused, loadTaskFormOptions])

    useProjectRealtimeUpdates(projectId, (eventType) => {
        switch (eventType) {
            case RealtimeEventType.TASK_CREATED:
            case RealtimeEventType.TASK_UPDATED:
            case RealtimeEventType.TASK_DELETED:
            case RealtimeEventType.TASK_STATUS_CHANGED:
            case RealtimeEventType.PHASE_CREATED:
            case RealtimeEventType.PHASE_UPDATED:
            case RealtimeEventType.PHASE_DELETED:
            case RealtimeEventType.PHASE_REORDERED:
                triggerTaskRefresh()
                break
            case RealtimeEventType.PROJECT_UPDATED:
            case RealtimeEventType.PROJECT_UPDATE_POSTED:
            case RealtimeEventType.PROJECT_UPDATE_COMMENT_ADDED:
            case RealtimeEventType.MEMBER_ADDED:
            case RealtimeEventType.MEMBER_REMOVED:
            case RealtimeEventType.MEMBER_ROLE_CHANGED:
                triggerProjectRefresh()
                break
            case RealtimeEventType.DOC_CREATED:
            case RealtimeEventType.DOC_UPDATED:
            case RealtimeEventType.DOC_DELETED:
                // 刷新文档列表
                mutateOverview()
                void loadDocs({ force: true })
                break
        }
    })

    // 监听项目被删除事件：当其他用户删除项目时，自动退出并导航回项目列表
    useRealtimeEvent(
        RealtimeEventType.PROJECT_DELETED,
        (event) => {
            const payload = event.payload
            if (payload.projectId === projectId) {
                toast.info(`项目「${payload.projectName || project?.name || ''}」已被删除`)
                // 关闭当前 Tab
                window.dispatchEvent(new CustomEvent('close-project-tab', { detail: { projectId } }))
                // 导航回项目列表
                router.push('/dashboard?view=projects')
                // 触发资源管理器刷新
                setTimeout(() => {
                    window.dispatchEvent(new CustomEvent('explorer-refresh'))
                }, 200)
            }
        },
        { ignoreSelf: true }
    )

    // 设置 AI 上下文
    const aiContextPhases = React.useMemo(
        () => phases.map(p => ({ id: p.id, name: p.name, status: p.status })),
        [phases]
    )
    const aiContextTaskStats = React.useMemo(
        () => taskStats
            ? { total: taskStats.total, done: taskStats.done, completionRate: taskStats.completionRate }
            : null,
        [taskStats]
    )

    React.useEffect(() => {
        if (!isFocused) return

        if (project) {
            setAiContext('project', projectId, {
                projectId,
                projectName: project.name,
                projectStatus: project.status,
                isComplexProject,
                phases: aiContextPhases,
                taskStats: aiContextTaskStats,
            })
        }

        return () => {
            if (isFocused) {
                setAiContext('global')
            }
        }
    }, [setAiContext, projectId, project, isComplexProject, aiContextPhases, aiContextTaskStats, isFocused])

    const formatDate = (date: Date | string) => {
        const d = new Date(date)
        const now = new Date()
        const diffMs = now.getTime() - d.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

        if (diffDays === 0) return '今天'
        if (diffDays === 1) return '昨天'
        if (diffDays < 7) return `${diffDays}天前`
        return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
    }

    const handleCreateDoc = async () => {
        try {
            const targetWorkspaceId = project?.workspace?.id ?? workspaceId
            if (!targetWorkspaceId) {
                toast.error('无法确定项目所属团队，创建文档失败')
                return
            }
            const result = await createDoc(
                '',  // 空标题，让用户在编辑器中输入
                projectId,
                undefined,  // folderId
                undefined,  // docFolderId
                undefined,  // docType
                targetWorkspaceId  // workspaceId
            )
            if (result.success && result.data) {
                // 构建带来源信息的 URL，用于面包屑导航
                // 文档已在服务器创建，不传递 isNew=true，让编辑器加载已存在的文档
                const params = new URLSearchParams({
                    view: 'doc',
                    id: result.data.id,
                    source: 'project',
                    sourceProjectId: projectId,
                    sourceProjectName: encodeURIComponent(project?.name || '项目'),
                })
                router.push(`/dashboard?${params.toString()}`)
            } else {
                console.error('创建文档失败:', result.error)
            }
        } catch (error) {
            console.error('创建文档异常:', error)
        }
    }

    const handleDocClick = (docId: string) => {
        // 构建带来源信息的 URL，用于面包屑导航
        const params = new URLSearchParams({
            view: 'doc',
            id: docId,
            source: 'project',
            sourceProjectId: projectId,
            sourceProjectName: encodeURIComponent(project?.name || '项目'),
        })
        router.push(`/dashboard?${params.toString()}`)
    }

    const handleDeleteDoc = async (docId: string) => {
        const result = await deleteDoc(docId)
        if (result.success) {
            setDocs((prev) => prev.filter((doc) => doc.id !== docId))
        } else {
            console.error('Failed to delete doc:', result.error)
        }
    }

    // 删除项目处理
    const handleDeleteProject = async () => {
        if (!project || deleteConfirmName !== project.name) return

        setIsDeleting(true)
        try {
            const result = await deleteProject(projectId)
            if (result.success) {
                // 关闭当前 Tab
                window.dispatchEvent(new CustomEvent('close-project-tab', { detail: { projectId } }))
                // 导航回首页
                router.push('/dashboard?view=projects')
                // 延迟触发资源管理器刷新，确保导航完成后组件已准备好
                setTimeout(() => {
                    window.dispatchEvent(new CustomEvent('explorer-refresh'))
                }, 200)
            } else {
                toast.error(result.message || '删除失败')
            }
        } catch (error) {
            console.error('Delete project error:', error)
            toast.error('删除项目失败')
        } finally {
            setIsDeleting(false)
            setDeleteDialogOpen(false)
            setDeleteConfirmName('')
        }
    }

    const filteredProjectTaskData = React.useMemo(() => {
        const hasTaskFilters = Boolean(
            taskFilters.status?.length ||
            taskFilters.assigneeId?.length ||
            taskFilters.startDatePreset ||
            taskFilters.startDateRange?.start ||
            taskFilters.startDateRange?.end
        )

        if (!hasTaskFilters) {
            return { phases, backlog }
        }

        const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
        const endOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
        const matchesTask = (task: TaskWithSubtasks) => {
            if (taskFilters.status?.length && !taskFilters.status.includes(task.status)) {
                return false
            }

            if (taskFilters.assigneeId?.length) {
                const assignedMemberKey = getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)
                if (!assignedMemberKey || !taskFilters.assigneeId.includes(assignedMemberKey)) {
                    return false
                }
            }

            if (taskFilters.startDatePreset) {
                if (!task.startTime) {
                    return taskFilters.startDatePreset === 'none'
                }

                const now = new Date()
                const today = startOfDay(now)
                const weekEnd = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000)
                const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate())
                const startDate = new Date(task.startTime)

                switch (taskFilters.startDatePreset) {
                    case 'today':
                        if (startDate < today || startDate >= new Date(today.getTime() + 24 * 60 * 60 * 1000)) return false
                        break
                    case 'week':
                        if (startDate < today || startDate >= weekEnd) return false
                        break
                    case 'month':
                        if (startDate < today || startDate >= monthEnd) return false
                        break
                    case 'overdue':
                        if (startDate >= today || task.status === 'DONE' || task.status === 'ARCHIVED') return false
                        break
                    case 'none':
                        return false
                }
            }

            if (taskFilters.startDateRange?.start || taskFilters.startDateRange?.end) {
                if (!task.startTime) return false
                const taskDate = new Date(task.startTime)
                const rangeStart = taskFilters.startDateRange?.start
                const rangeEnd = taskFilters.startDateRange?.end

                if (rangeStart && rangeEnd) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeEnd)
                }
                if (rangeStart) {
                    return taskDate >= startOfDay(rangeStart) && taskDate <= endOfDay(rangeStart)
                }
                if (rangeEnd) {
                    return taskDate >= startOfDay(rangeEnd) && taskDate <= endOfDay(rangeEnd)
                }
            }

            return true
        }

        const filterTaskTree = (tasks: TaskWithSubtasks[]) => {
            const filterWithSubtasks = (task: TaskWithSubtasks): TaskWithSubtasks | null => {
                const filteredSubtasks = (task.subtasks ?? [])
                    .map(filterWithSubtasks)
                    .filter((subtask): subtask is TaskWithSubtasks => Boolean(subtask))

                if (matchesTask(task)) {
                    return filteredSubtasks === task.subtasks ? task : { ...task, subtasks: filteredSubtasks }
                }

                return filteredSubtasks.length > 0 ? { ...task, subtasks: filteredSubtasks } : null
            }

            return tasks
                .map(filterWithSubtasks)
                .filter((task): task is TaskWithSubtasks => Boolean(task))
        }

        return {
            phases: phases
                .map(phase => ({
                    ...phase,
                    tasks: filterTaskTree(phase.tasks),
                }))
                .filter(phase => phase.tasks.length > 0),
            backlog: filterTaskTree(backlog),
        }
    }, [backlog, phases, taskFilters])
    const hasActiveTaskFilters = Boolean(
        taskFilters.status?.length ||
        taskFilters.assigneeId?.length ||
        taskFilters.startDatePreset ||
        taskFilters.startDateRange?.start ||
        taskFilters.startDateRange?.end
    )
    const hasFilteredProjectTasks = filteredProjectTaskData.phases.length > 0 || filteredProjectTaskData.backlog.length > 0

    // Show skeleton when loading with no cached data
    if (isInitialLoading) {
        return <ProjectWorkspaceSkeleton projectName={initialData?.name} />
    }

    if (structureError && !structureData) {
        // 只在完全没有数据时才显示错误页面
        // 如果已有缓存数据但后台 revalidation 失败，保持显示已有内容（SWR stale-while-revalidate 模式）
        return (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-4">
                <div className="text-lg font-medium">加载项目失败</div>
                <div className="text-sm opacity-80">{structureError.message || '请稍后重试'}</div>
                <button
                    onClick={() => mutateStructure()}
                    className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                >
                    重试
                </button>
            </div>
        )
    }

    if (!project) {
        return (
            <div className="flex items-center justify-center h-full text-muted-foreground/60">
                项目不存在
            </div>
        )
    }

    const projectBreadcrumbItems = [
        ...(!isFromStarredProjects ? [{ label: '项目', href: '/dashboard?view=projects' }] : []),
        { label: project.name },
    ]
    const projectTaskReturnTrail = buildProjectTaskReturnTrail({
        projectName: project.name,
        projectHref: currentProjectHref,
        fromStarred: isFromStarredProjects,
    })

    return (
        <div className="h-full min-w-0 flex flex-col">
            {/* Header with Tabs */}
            <div className="flex h-12 items-center justify-between shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 z-10 border-b border-border/60" style={{ paddingLeft: '36px', paddingRight: '28px' }}>
                <div className="flex items-center gap-4">
                    <WorkspaceBreadcrumb items={projectBreadcrumbItems} />

                    {/* Tab 切换 */}
                    <div className="flex items-center gap-1 ml-4">
                        <Tabs value={activeTab} onValueChange={(v) => handleTabChange(v as ProjectWorkspaceTab)}>
                            <TabsList>
                                <TabsTrigger value="overview">
                                    总览
                                </TabsTrigger>
                                <TabsTrigger value="tasks">
                                    任务
                                    {taskStats && taskStats.total > 0 && (
                                        <span className="ml-1.5 text-[10px] text-muted-foreground/70 group-data-[state=active]:text-primary/80">
                                            {taskStats.done}/{taskStats.total}
                                        </span>
                                    )}
                                </TabsTrigger>
                                {hasStarted && (
                                    <TabsTrigger value="updates">
                                        进程
                                    </TabsTrigger>
                                )}
                            </TabsList>
                        </Tabs>
                    </div>
                </div>

                {/* 右侧操作按钮 */}
                <div className="flex items-center gap-2">
                    {/* 任务视图切换按钮 */}
                    {activeTab === 'tasks' && (
                        <>
                            <TaskFilter
                                filters={taskFilters}
                                onFiltersChange={setTaskFilters}
                                members={taskAssignableMembers}
                                visibleFilters={PROJECT_TASK_FILTER_SECTIONS}
                                triggerClassName="h-8 w-8"
                                onOpen={loadAssignableMembers}
                            />
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground"
                                onClick={() => setTasksView(v => v === 'list' ? 'timeline' : 'list')}
                                title={tasksView === 'list' ? "切换到时间线视图" : "切换到列表视图"}
                            >
                                {tasksView === 'list' ? <CalendarDays className="h-4 w-4" /> : <LayoutList className="h-4 w-4" />}
                            </Button>
                        </>
                    )}
                    {/* 星标按钮 */}
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        onClick={handleToggleStar}
                        disabled={isTogglingStarred}
                        title={isStarred ? '取消星标' : '添加星标'}
                    >
                        <Star className={cn("h-4 w-4", isStarred && "fill-yellow-400 text-yellow-400")} />
                    </Button>
                    {/* 更多操作 */}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">

                            <DropdownMenuItem onClick={() => {
                                loadWorkspaceMembers()
                                setMemberDialogOpen(true)
                            }}>
                                <Users className="mr-2 h-4 w-4" />
                                成员管理
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                                <Share2 className="mr-2 h-4 w-4" />
                                分享项目
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setDeleteDialogOpen(true)}
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                删除项目
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* 主内容区域 - 左右分栏 */}
            <div className="flex-1 flex min-w-0 overflow-hidden">
                {/* 左侧主内容 */}
                <div className="flex-1 min-w-0 overflow-hidden">
                    <ScrollArea className="h-full w-full">
                        <div className={cn("mx-auto min-w-0 p-6 space-y-4", activeTab !== 'tasks' && "max-w-[920px]")}>
                            {activeTab === 'overview' && (
                                <>
                                    {/* 项目图标和名称 */}
                                    <div className="flex items-center gap-4 group/title">
                                        <div
                                            className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xl shrink-0 shadow-sm ring-1 ring-black/5 dark:ring-white/10"
                                            style={{ backgroundColor: project.color || '#6366F1' }}
                                        >
                                            <FolderKanban className="h-5 w-5" />
                                        </div>
                                        {isEditingTitle ? (
                                            <Input
                                                value={inlineTitle}
                                                onChange={(e) => setInlineTitle(e.target.value)}
                                                onBlur={handleTitleSave}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') handleTitleSave()
                                                    if (e.key === 'Escape') {
                                                        setIsEditingTitle(false)
                                                        setInlineTitle(project.name)
                                                    }
                                                }}
                                                className="text-2xl font-bold h-auto py-1 px-2 -ml-2 flex-1"
                                                autoFocus
                                            />
                                        ) : (
                                            <h1
                                                className={cn(
                                                    "text-2xl font-bold flex-1 tracking-tight text-foreground rounded px-2 -ml-2 py-1 transition-colors flex items-center gap-2",
                                                    canEdit && "cursor-pointer hover:bg-muted/50"
                                                )}
                                                onClick={() => {
                                                    if (!canEdit) return
                                                    setInlineTitle(project.name)
                                                    setIsEditingTitle(true)
                                                }}
                                                title={canEdit ? "点击编辑项目名称" : undefined}
                                            >
                                                {project.name}
                                                {canEdit && (
                                                    <span className="opacity-0 group-hover/title:opacity-100 text-muted-foreground text-sm font-normal flex items-center">
                                                        <Pencil className="h-4 w-4" />
                                                    </span>
                                                )}
                                            </h1>
                                        )}
                                    </div>

                                    {/* 属性栏 (Horizontal) */}
                                    <AdaptiveToolbar className="mt-4 ml-[44px] text-sm">


                                        {/* 健康度 */}
                                        {hasStarted && (
                                            <div className="flex items-center gap-2">
                                                <ProjectHealthSelector
                                                    value={project.health}
                                                    size="sm"
                                                    onChange={async (health) => {
                                                        const result = await updateProjectHealth(projectId, health)
                                                        if (result.success) {
                                                            updateProjectOptimistic(prev => prev ? { ...prev, health } : null)
                                                            setActivityRefreshKey(k => k + 1)
                                                        } else {
                                                            toast.error(result.message || '更新风险状态失败')
                                                        }
                                                    }}
                                                />
                                            </div>
                                        )}

                                        {/* 状态 */}
                                        <div className="flex items-center gap-2">
                                            {canManageStatus ? (
                                                <ProjectStatusSelector
                                                    value={project.status as ProjectStatus}
                                                    size="sm"
                                                    disabled={!hasStarted}
                                                    onChange={async (status) => {
                                                        const result = await updateProjectStatus(projectId, status)
                                                        if (result.success) {
                                                            updateProjectOptimistic(prev => prev ? { ...prev, status } : null)
                                                            if (status === 'STARTED') {
                                                                await loadLatestUpdate(projectId)
                                                            }
                                                            setActivityRefreshKey(k => k + 1)
                                                            mutateOverview()
                                                            if (shouldLoadTaskStructure) {
                                                                mutateStructure()
                                                            }
                                                        } else {
                                                            toast.error(result.message || '更新状态失败')
                                                        }
                                                    }}
                                                />
                                            ) : (
                                                <ProjectStatusSelector
                                                    value={project.status as ProjectStatus}
                                                    size="sm"
                                                    disabled={true}
                                                    onChange={() => { }}
                                                    className="pointer-events-none"
                                                />
                                            )}
                                        </div>

                                        {/* 日期范围 */}
                                        <div className="flex items-center gap-2">
                                            {canEdit ? (
                                                <DateTimeRangePicker
                                                    value={{
                                                        start: project.startDate ? new Date(project.startDate) : null,
                                                        end: project.endDate ? new Date(project.endDate) : null,
                                                    }}
                                                    onChange={async ({ start, end }) => {
                                                        const result = await updateProjectDateRange(projectId, start, end)
                                                        if (result.success) {
                                                            mutateOverview(current => current ? {
                                                                ...current,
                                                                project: { ...current.project, startDate: start, endDate: end }
                                                            } : current, false)
                                                            setActivityRefreshKey(k => k + 1)
                                                        } else {
                                                            toast.error(result.message || '更新日期失败')
                                                        }
                                                    }}
                                                    showTime={false}
                                                    deferOnChange
                                                    placeholder="日期"
                                                    startLabel="开始"
                                                    endLabel="结束"
                                                    display="singleLine"
                                                    buttonVariant="ghost"
                                                    buttonSize="sm"
                                                    buttonClassName="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md"
                                                />
                                            ) : (
                                                <span className="text-xs px-2 h-7 flex items-center">
                                                    {project.startDate || project.endDate
                                                        ? `${project.startDate ? format(new Date(project.startDate), 'M/d', { locale: zhCN }) : ''}${project.startDate && project.endDate ? ' - ' : ''}${project.endDate ? format(new Date(project.endDate), 'M/d', { locale: zhCN }) : ''}`
                                                        : '-'}
                                                </span>
                                            )}
                                        </div>

                                        {/* 负责人 */}
                                        <div className="flex items-center gap-2">
                                            {canEdit ? (
                                                <AssigneeSelector
                                                    value={project.leadId || null}
                                                    onOpen={() => loadWorkspaceMembers()}
                                                    onChange={async (leadId) => {
                                                        const result = await updateProjectOwner(projectId, leadId)
                                                        if (result.success) {
                                                            const selectedMember = workspaceMembers.find(member => member.user.id === leadId)
                                                            updateProjectOptimistic(prev => prev ? {
                                                                ...prev,
                                                                lead: selectedMember
                                                                    ? {
                                                                        id: selectedMember.user.id,
                                                                        name: selectedMember.user.name,
                                                                        avatarUrl: selectedMember.user.avatarUrl,
                                                                    }
                                                                    : null,
                                                                leadId,
                                                            } : null)
                                                            setActivityRefreshKey(k => k + 1)
                                                        }
                                                    }}
                                                    members={workspaceMembers.map(member => ({
                                                        id: member.user.id,
                                                        name: member.user.name,
                                                        email: member.user.email || '',
                                                        avatarUrl: member.user.avatarUrl,
                                                    }))}
                                                    size="sm"
                                                    emptyLabel="负责人"
                                                    className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 border-0 shadow-none bg-transparent"
                                                />
                                            ) : (
                                                <div className="flex items-center gap-1.5 text-xs h-7 px-2">
                                                    {project.lead ? (
                                                        <>
                                                            <Avatar className="h-4 w-4">
                                                                <AvatarImage src={project.lead.avatarUrl || undefined} />
                                                                <AvatarFallback className="text-[9px]">
                                                                    {getAvatarInitials(project.lead.name)}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <span>{project.lead.name}</span>
                                                        </>
                                                    ) : (
                                                        <span>-</span>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* 成员 */}
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => {
                                                    loadWorkspaceMembers()
                                                    setMemberDialogOpen(true)
                                                }}
                                                className="flex items-center -space-x-1.5 overflow-hidden px-2 h-7 rounded-md cursor-pointer text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                                            >
                                                {(() => {
                                                    const membersToShow = project.members?.filter(m => m.id !== project.leadId) || []
                                                    const hasMembers = membersToShow.length > 0

                                                    if (!hasMembers) {
                                                        return (
                                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mr-1">
                                                                <Users className="h-3.5 w-3.5" />
                                                                成员
                                                            </div>
                                                        )
                                                    }

                                                    return (
                                                        <>
                                                            {membersToShow.slice(0, 5).map((member, index) => (
                                                                <Avatar
                                                                    key={member.id}
                                                                    className="h-5 w-5 border-2 border-background"
                                                                    style={{ zIndex: 5 - index }}
                                                                >
                                                                    <AvatarImage src={member.avatarUrl || undefined} />
                                                                    <AvatarFallback className="text-[8px] bg-muted text-muted-foreground">
                                                                        {(member.name || '?').slice(0, 1).toUpperCase()}
                                                                    </AvatarFallback>
                                                                </Avatar>
                                                            ))}
                                                            {membersToShow.length > 5 && (
                                                                <span className="ml-2 text-xs text-muted-foreground">
                                                                    +{membersToShow.length - 5}
                                                                </span>
                                                            )}
                                                            <div className="flex items-center justify-center h-5 w-5 rounded-full bg-muted hover:bg-muted/80 border-2 border-background text-[10px] text-muted-foreground ml-1">
                                                                <Plus className="h-3.5 w-3.5" />
                                                            </div>
                                                        </>
                                                    )
                                                })()}
                                            </button>
                                        </div>

                                        {/* 客户 */}
                                        {canViewClient && (
                                            <div className="flex items-center gap-2">
                                                {canEdit ? (
                                                    <Select
                                                        value={project.clientId || 'none'}
                                                        onOpenChange={(open) => {
                                                            if (open) loadPropertyClients()
                                                        }}
                                                        onValueChange={async (value) => {
                                                            const newClientId = value === 'none' ? null : value
                                                            const result = await updateProject(projectId, { clientId: newClientId })
                                                            if (result.success) {
                                                                const selectedClient = propertyClients.find(c => c.id === newClientId)
                                                                mutateOverview(current => current ? {
                                                                    ...current,
                                                                    project: {
                                                                        ...current.project,
                                                                        clientId: newClientId,
                                                                        client: selectedClient ? { id: selectedClient.id, name: selectedClient.name } : null
                                                                    }
                                                                } : current, false)
                                                                setActivityRefreshKey(k => k + 1)
                                                            }
                                                        }}
                                                    >
                                                        <SelectTrigger className="w-auto h-7! gap-1.5 rounded-md border-0! bg-transparent! px-2 py-0! text-xs font-normal text-muted-foreground shadow-none! transition-colors hover:bg-muted/50 hover:text-foreground focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:bg-transparent dark:bg-transparent! dark:hover:bg-muted/50">
                                                            <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                                                            <SelectValue placeholder="选择客户">
                                                                {project.client?.name || <span className="text-muted-foreground">客户</span>}
                                                            </SelectValue>
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="none">无</SelectItem>
                                                            {propertyClients.map(client => (
                                                                <SelectItem key={client.id} value={client.id}>
                                                                    {client.name}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                ) : (
                                                    <span className="text-xs px-2 h-7 flex items-center gap-1.5">
                                                        <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                                                        {project.client?.name || '-'}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </AdaptiveToolbar>

                                    {/* 项目简介 */}
                                    <div className="min-h-[24px] -ml-2">
                                        <AiEditor
                                            key={`desc-${projectId}`}
                                            content={description}
                                            onChange={(html) => setDescription(html)}
                                            onBlur={handleUpdateDescription}
                                            placeholder="添加项目描述..."
                                            variant="minimal"
                                            minHeight="24px"
                                            editable={canEdit}
                                        />
                                    </div>
                                </>
                            )}

                            {/* Tab 内容切换 */}
                            {activeTab === 'overview' && (
                                <div className="mt-6 space-y-8">
                                    {/* 最新更新卡片 */}
                                    {hasStarted ? (
                                        <Card className={cn("border-border/40 bg-transparent dark:bg-transparent group", !latestUpdate && !latestUpdateLoading && !showQuickUpdateForm && "cursor-pointer transition-colors hover:bg-muted/50")}>
                                        {(latestUpdate || latestUpdateLoading) && !showQuickUpdateForm && (
                                            <CardHeader className="pb-0 flex flex-col gap-2">
                                                <div className="flex items-center w-full">
                                                    <CardTitle className="text-[13px] font-medium text-muted-foreground">最新发布</CardTitle>
                                                    {latestUpdate && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="gap-1 text-[13px] ml-auto"
                                                            onClick={() => setShowQuickUpdateForm((v) => !v)}
                                                        >
                                                            <PenSquare className="h-3.5 w-3.5" />
                                                            发布更新
                                                        </Button>
                                                    )}
                                                </div>
                                                {!showQuickUpdateForm && (
                                                    <div className="flex items-center w-full gap-2 text-sm text-foreground relative h-6">
                                                        {latestUpdateLoading ? (
                                                            <div className="flex items-center gap-2">
                                                                <Skeleton className="h-4 w-20" />
                                                                <Skeleton className="h-4 w-32" />
                                                            </div>
                                                        ) : latestUpdate ? (
                                                            <>
                                                                {(() => {
                                                                    const cfg = QUICK_HEALTH_OPTIONS.find(o => o.value === latestUpdate.health) || QUICK_HEALTH_OPTIONS[0]
                                                                    const Icon = cfg.icon
                                                                    return (
                                                                        <span className="flex items-center gap-1.5 text-xs">
                                                                            <Icon className={`h-4 w-4 ${cfg.color}`} />
                                                                            <span>{cfg.label}</span>
                                                                        </span>
                                                                    )
                                                                })()}
                                                                {latestUpdate.author && (
                                                                    <div className="flex items-center gap-2 ml-4">
                                                                        <Avatar className="h-4 w-4">
                                                                            <AvatarImage src={latestUpdate.author.avatarUrl || undefined} />
                                                                            <AvatarFallback className="text-[10px]">
                                                                                {getAvatarInitials(latestUpdate.author.name)}
                                                                            </AvatarFallback>
                                                                        </Avatar>
                                                                        <span className="text-xs text-muted-foreground">
                                                                            {latestUpdate.author.name || '未命名'}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                                <span className="text-xs text-muted-foreground">
                                                                    {formatDistanceToNow(new Date(latestUpdate.createdAt), { addSuffix: true, locale: zhCN })}
                                                                </span>

                                                                {/* Delete Button */}
                                                                {userId && (latestUpdate.author?.id === userId || project.members?.some(m => m.id === userId && m.role === 'OWNER')) && (
                                                                    <div className="ml-auto flex items-center">
                                                                        <DeleteUpdateButton
                                                                            updateId={latestUpdate.id}
                                                                            onDelete={handleDeleteLatestUpdate}
                                                                        />
                                                                    </div>
                                                                )}
                                                            </>
                                                        ) : null}
                                                    </div>
                                                )}
                                            </CardHeader>
                                        )}
                                        {showQuickUpdateForm ? (
                                            <CardContent className="p-0">
                                                <div ref={quickUpdateFormRef} className="text-card-foreground relative">
                                                    <div className="pb-0 space-y-4">
                                                        {/* Status Selector - Absolute styled like a badge/pill */}
                                                        <div className="px-4">
                                                            <Select value={quickUpdateHealth} onValueChange={(v) => setQuickUpdateHealth(v as ProjectHealth)}>
                                                                <SelectTrigger className="w-auto !h-7 px-2.5 text-xs border-0 bg-muted/50 hover:bg-muted transition-colors rounded-lg gap-1.5 shadow-none focus:ring-0">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    {QUICK_HEALTH_OPTIONS.map(({ value, label, icon: Icon, color }) => (
                                                                        <SelectItem key={value} value={value}>
                                                                            <div className="flex items-center gap-2">
                                                                                <Icon className={`h-3 w-3 ${color}`} />
                                                                                <span>{label}</span>
                                                                            </div>
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                        </div>

                                                        {/* Editor area - minimal styling */}
                                                        <div className="min-h-[80px]">
                                                            <AiEditor
                                                                content={quickUpdateContent}
                                                                onChange={(html) => setQuickUpdateContent(html)}
                                                                placeholder="撰写项目更新..."
                                                                minHeight="80px"
                                                                enableAI={true}
                                                                showToolbar={false}
                                                                className="bg-transparent p-0"
                                                                onKeyDown={(e) => {
                                                                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                                                        e.preventDefault()
                                                                        handleQuickUpdateSubmit()
                                                                        return true
                                                                    }
                                                                    return false
                                                                }}
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Footer Toolbar */}
                                                    <div className="flex items-center justify-between px-4 pt-2 pb-0">
                                                        <div className="flex items-center gap-2">
                                                            {/* Removed file upload button */}
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-8 px-3 text-xs"
                                                                onClick={resetQuickUpdateForm}
                                                            >
                                                                取消
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                className="h-8 px-3 text-xs"
                                                                onClick={handleQuickUpdateSubmit}
                                                                disabled={quickUpdateSubmitting || !getPlainText(quickUpdateContent)}
                                                            >
                                                                {quickUpdateSubmitting ? (
                                                                    '发布中...'
                                                                ) : (
                                                                    <>
                                                                        发布更新
                                                                        <span className="ml-2 text-xs text-muted-foreground/60">⌘↵</span>
                                                                    </>
                                                                )}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </CardContent>
                                        ) : latestUpdate ? (
                                            <CardContent className="pt-0 mt-0">
                                                <div
                                                    className="text-[14px] prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-p:text-[14px] prose-headings:my-1 prose-headings:text-[14px] prose-ul:my-1 prose-ol:my-1 prose-li:text-[14px]"
                                                    dangerouslySetInnerHTML={{ __html: compactRichText(latestUpdate.content) }}
                                                />

                                                {/* 操作按钮 - Linear 风格 */}
                                                <div className="flex items-center gap-2 pt-2 pb-0">
                                                    <button
                                                        onClick={() => setShowComments(!showComments)}
                                                        className={cn(
                                                            'inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-sm text-muted-foreground hover:bg-muted transition-colors',
                                                            showComments && 'bg-muted'
                                                        )}
                                                    >
                                                        <MessageCircle className="h-4 w-4" />
                                                        {latestComments.length > 0 && <span>{latestComments.length} 条评论</span>}
                                                    </button>
                                                </div>

                                                {/* 评论区 - 可展开/收起 */}
                                                {showComments && (
                                                    <div className="pt-2">
                                                        {/* 评论列表 */}
                                                        {latestComments.map((c) => {
                                                            const isEditingThisComment = editingCommentId === c.id

                                                            return (
                                                                <div key={c.id} className="py-1.5 group/comment">
                                                                    <div className="flex items-start gap-2.5">
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className="flex items-center gap-2">
                                                                            <span className="text-xs text-muted-foreground shrink-0">
                                                                                {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true, locale: zhCN })}
                                                                            </span>
                                                                            <Avatar className="h-5 w-5 shrink-0">
                                                                                <AvatarImage src={c.author?.avatarUrl || undefined} />
                                                                                <AvatarFallback className="text-[10px]">
                                                                                    {getAvatarInitials(c.author?.name)}
                                                                                </AvatarFallback>
                                                                            </Avatar>
                                                                            <span className="text-xs text-muted-foreground">{c.author?.name || '未命名'}</span>
                                                                            <div className="flex-1" />
                                                                            {!isEditingThisComment && userId && (c.author?.id === userId || project.members?.some(m => m.id === userId && m.role === 'OWNER')) && (
                                                                                <DropdownMenu>
                                                                                    <DropdownMenuTrigger asChild>
                                                                                        <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover/comment:opacity-100 hover:opacity-100">
                                                                                            <MoreHorizontal className="h-4 w-4" />
                                                                                        </Button>
                                                                                    </DropdownMenuTrigger>
                                                                                    <DropdownMenuContent align="end">
                                                                                        {c.author?.id === userId && (
                                                                                            <>
                                                                                                <DropdownMenuItem onClick={() => handleEditComment(c)}>
                                                                                                    <Pencil className="h-4 w-4 mr-2" />
                                                                                                    编辑
                                                                                                </DropdownMenuItem>
                                                                                                <DropdownMenuSeparator />
                                                                                            </>
                                                                                        )}
                                                                                        <ConfirmPopover
                                                                                            title="删除评论"
                                                                                            description="确定要删除这条评论吗？"
                                                                                            onConfirm={() => handleDeleteComment(c.id)}
                                                                                        >
                                                                                            <DropdownMenuItem
                                                                                                onSelect={(e) => e.preventDefault()}
                                                                                                className="text-destructive"
                                                                                            >
                                                                                                <Trash2 className="h-4 w-4 mr-2" />
                                                                                                删除
                                                                                            </DropdownMenuItem>
                                                                                        </ConfirmPopover>
                                                                                    </DropdownMenuContent>
                                                                                </DropdownMenu>
                                                                            )}
                                                                        </div>
                                                                        {isEditingThisComment ? (
                                                                            <div className="mt-2 space-y-2">
                                                                                <AiEditor
                                                                                    content={editCommentContent}
                                                                                    onChange={(html) => setEditCommentContent(html)}
                                                                                    placeholder="编辑评论..."
                                                                                    minHeight="60px"
                                                                                    enableAI={false}
                                                                                    showToolbar={false}
                                                                                />
                                                                                <div className="flex justify-end gap-2">
                                                                                    <Button variant="ghost" size="sm" className="h-8 px-3 text-xs" onClick={() => setEditingCommentId(null)}>
                                                                                        取消
                                                                                    </Button>
                                                                                    <Button size="sm" className="h-8 px-3 text-xs" onClick={handleSaveComment} disabled={!getPlainText(editCommentContent)}>
                                                                                        保存
                                                                                    </Button>
                                                                                </div>
                                                                            </div>
                                                                        ) : (
                                                                            <div
                                                                                className="mt-0 text-[14px] prose prose-sm dark:prose-invert max-w-none prose-p:my-0.5 prose-p:text-[14px] prose-headings:my-0.5 prose-headings:text-[14px] prose-ul:my-0.5 prose-ol:my-0.5 prose-li:text-[14px]"
                                                                                dangerouslySetInnerHTML={{ __html: compactRichText(c.content) }}
                                                                            />
                                                                        )}
                                                                    </div>
                                                                    </div>
                                                                </div>
                                                            )
                                                        })}

                                                        {/* 评论输入框 */}
                                                        <div className="pt-2 pb-6">
                                                            <div className="border rounded-lg bg-card text-card-foreground shadow-sm relative pt-2 pb-2">
                                                                <AiEditor
                                                                    content={commentContent}
                                                                    onChange={(html) => setCommentContent(html)}
                                                                    placeholder="留下评论..."
                                                                    minHeight="80px"
                                                                    enableAI={false}
                                                                    showToolbar={false}
                                                                    className="bg-transparent p-0"
                                                                    onKeyDown={(e) => {
                                                                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                                                            e.preventDefault()
                                                                            handleAddComment()
                                                                            return true
                                                                        }
                                                                        return false
                                                                    }}
                                                                />
                                                                <div className="flex items-center justify-between px-4 pt-2 pb-0">
                                                                    <div className="flex items-center gap-2" />
                                                                    <div className="flex items-center gap-2">
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="sm"
                                                                            className="h-8 px-3 text-xs"
                                                                            onClick={() => {
                                                                                setCommentContent('')
                                                                                setShowComments(false)
                                                                            }}
                                                                        >
                                                                            取消
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            className="h-8 px-3 text-xs"
                                                                            onClick={handleAddComment}
                                                                            disabled={commentSubmitting || !getPlainText(commentContent)}
                                                                        >
                                                                            {commentSubmitting ? (
                                                                                '评论中...'
                                                                            ) : (
                                                                                <>
                                                                                    评论
                                                                                    <span className="ml-2 text-xs text-muted-foreground/60">⌘↵</span>
                                                                                </>
                                                                            )}
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                            </CardContent>
                                        ) : !latestUpdateLoading ? (
                                            <CardContent className="p-0">
                                                <button
                                                    onClick={() => setShowQuickUpdateForm(true)}
                                                    className="w-full h-[60px] flex items-center justify-center gap-2 text-sm text-muted-foreground transition-colors cursor-pointer"
                                                >
                                                    <PenSquare className="h-4 w-4" />
                                                    撰写项目更新
                                                </button>
                                            </CardContent>
                                        ) : null}
                                        </Card>
                                    ) : (
                                        <button
                                            onClick={handleStartProject}
                                            className={cn(
                                                'group w-full overflow-hidden rounded-2xl border text-left transition-all',
                                                canStartProject && canManageStatus
                                                    ? [
                                                        'border-sky-200/80 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.95),_rgba(255,255,255,0.35)_32%,_transparent_62%),linear-gradient(135deg,_rgba(225,244,255,0.98)_0%,_rgba(214,236,255,0.96)_34%,_rgba(202,245,255,0.94)_100%)]',
                                                        'shadow-[0_12px_32px_rgba(56,189,248,0.10)] hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(14,165,233,0.16)]',
                                                        'dark:border-cyan-500/25 dark:bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.18),_rgba(14,165,233,0.10)_24%,_transparent_58%),linear-gradient(135deg,_rgba(8,18,32,0.98)_0%,_rgba(11,34,56,0.96)_42%,_rgba(8,56,73,0.92)_100%)]',
                                                        'dark:shadow-[0_16px_36px_rgba(8,145,178,0.18)] dark:hover:shadow-[0_22px_52px_rgba(6,182,212,0.24)]',
                                                    ]
                                                    : [
                                                        'border-border bg-card shadow-none',
                                                        'cursor-not-allowed',
                                                    ]
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-6 px-6 py-6 md:px-7">
                                                <div>
                                                    <div className={cn(
                                                        'text-base font-semibold tracking-[0.01em]',
                                                        canStartProject && canManageStatus
                                                            ? 'text-sky-950 dark:text-cyan-50'
                                                            : 'text-foreground'
                                                    )}>启动项目</div>
                                                    <p className={cn(
                                                        'mt-1.5 text-sm leading-6',
                                                        canStartProject && canManageStatus
                                                            ? 'text-sky-900/80 dark:text-cyan-100/75'
                                                            : 'text-muted-foreground'
                                                    )}>
                                                        启动后会自动发布一条“项目启动”更新，并将项目状态切换为进行中。
                                                    </p>
                                                    {!canStartProject && (
                                                        <p className="mt-2 text-xs font-medium tracking-[0.01em] text-muted-foreground">
                                                            项目中还没有任何内容，无法启动。
                                                        </p>
                                                    )}
                                                </div>
                                                <div
                                                    className={cn(
                                                        'shrink-0 inline-flex h-11 items-center rounded-xl border px-5 text-sm font-semibold tracking-[0.02em] transition-all',
                                                        canStartProject && canManageStatus
                                                            ? [
                                                                'border-cyan-300/60 bg-[linear-gradient(135deg,_rgba(14,165,233,0.98)_0%,_rgba(59,130,246,0.96)_54%,_rgba(6,182,212,0.95)_100%)] text-white shadow-[0_10px_24px_rgba(14,165,233,0.28)]',
                                                                'group-hover:brightness-105 dark:border-cyan-300/30 dark:shadow-[0_14px_32px_rgba(6,182,212,0.28)]',
                                                            ]
                                                            : 'border-border bg-muted text-muted-foreground shadow-none',
                                                        startingProject && 'opacity-85'
                                                    )}
                                                >
                                                    {startingProject ? '启动中...' : '启动项目'}
                                                </div>
                                            </div>
                                        </button>
                                    )}

                                    <ProjectManagerOverviewModule
                                        projectId={projectId}
                                        className="pt-4 pb-4"
                                    />



                                    {/* 阶段 */}
                                    <Card className="border-0 shadow-none gap-2 pt-4 pb-4 dark:bg-transparent">
                                        <div className="pb-1.5">
                                            <h3 className="text-sm font-medium text-muted-foreground">阶段</h3>
                                        </div>
                                        <CardContent className="px-0">
                                            {overviewPhaseCount === 0 && canEdit ? (
                                                <Button
                                                    variant="ghost"
                                                    className={overviewEmptyActionClassName}
                                                    onClick={() => handleTabChange('tasks')}
                                                >
                                                    <Plus className="h-4 w-4 transition-transform group-hover:scale-110" />
                                                    前往编辑阶段
                                                </Button>
                                            ) : (
                                                <ProjectMilestones
                                                    projectId={projectId}
                                                    isProjectOwner={project.members?.some(m => m.id === userId && m.role === 'OWNER') || false}
                                                    onActivityChange={() => {
                                                        setActivityRefreshKey(k => k + 1)
                                                        refreshTasks()  // 刷新 phases 数据，同步到任务列表
                                                    }}
                                                />
                                            )}
                                        </CardContent>
                                    </Card>

                                    {/* Project Documents */}
                                    <Card className="border-0 shadow-none pt-4 pb-4 dark:bg-transparent">
                                        <div className="pb-2 px-1 flex items-center justify-between">
                                            <h3 className="text-sm font-medium text-muted-foreground">项目文档</h3>
                                            <Button
                                                size="sm"
                                                className="h-7 px-3 text-xs font-normal"
                                                onClick={handleCreateDoc}
                                            >
                                                <Plus className="h-3.5 w-3.5 mr-1" />
                                                新建
                                            </Button>
                                        </div>
                                        <CardContent className="px-0">
                                            {docs.length > 0 ? (
                                                <div className="space-y-1">
                                                    {docs.map((doc) => (
                                                        <div
                                                            key={doc.id}
                                                            onClick={() => handleDocClick(doc.id)}
                                                            className="flex items-center py-2 px-2 rounded-md hover:bg-accent/50 group cursor-pointer transition-all relative"
                                                        >
                                                            {doc.docType === 'CONTRACT' ? (
                                                                <FileText className="h-4 w-4 text-blue-500 mr-2 shrink-0" />
                                                            ) : (
                                                                <FileText className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
                                                            )}
                                                            <span className="text-sm flex-1 truncate">{doc.title || '无标题文档'}</span>
                                                            <div className="flex items-center gap-2 ml-2 shrink-0">
                                                                <span className="text-xs text-muted-foreground">
                                                                    {formatDate(doc.updatedAt)}
                                                                </span>
                                                                <DeleteDocButton docId={doc.id} onDelete={handleDeleteDoc} />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    onClick={handleCreateDoc}
                                                    className={overviewEmptyActionClassName}
                                                >
                                                    <Plus className="h-4 w-4 transition-transform group-hover:scale-110" />
                                                    <span>新建文档</span>
                                                </Button>
                                            )}
                                        </CardContent>
                                    </Card>

                                </div>
                            )}

                            {/* Tasks Tab */}
                            {activeTab === 'tasks' && workspaceId && (
                                <div className="min-w-0 space-y-4">
                                    {isStructureLoading && !structureData ? (
                                        <div className="space-y-3 p-1">
                                            <Skeleton className="h-10 w-full" />
                                            <Skeleton className="h-24 w-full" />
                                            <Skeleton className="h-24 w-full" />
                                            <Skeleton className="h-24 w-full" />
                                        </div>
                                    ) : structureError && !structureData ? (
                                        <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-muted-foreground">
                                            <div className="text-sm">加载任务失败</div>
                                            <Button size="sm" variant="outline" onClick={() => mutateStructure()}>
                                                重试
                                            </Button>
                                        </div>
                                    ) : hasActiveTaskFilters && !hasFilteredProjectTasks ? (
                                        <div className="flex min-h-[220px] items-center justify-center rounded-lg border border-dashed border-border/60 text-sm text-muted-foreground">
                                            没有符合筛选条件的任务
                                        </div>
                                    ) : tasksView === 'list' ? (
                                        <PhasedTaskView
                                            phases={filteredProjectTaskData.phases}
                                            backlog={filteredProjectTaskData.backlog}
                                            projectId={projectId}
                                            projectName={project?.name}
                                            workspaceId={workspaceId}
                                            onRefresh={refreshTasks}
                                            onCreateTask={handleCreateTask}
                                            onCreateMilestone={handleCreateMilestone}
                                            members={taskAssignableMembers}
                                            isFromStarredProjects={isFromStarredProjects}
                                        />
                                    ) : (
                                        <ProjectTaskTimelineView
                                            phases={filteredProjectTaskData.phases}
                                            backlog={filteredProjectTaskData.backlog}
                                            projectId={projectId}
                                            workspaceId={workspaceId}
                                            members={taskAssignableMembers}
                                            onTaskClick={(task) => {
                                                router.push(buildTaskDetailUrl({
                                                    taskId: task.id,
                                                    returnTrail: projectTaskReturnTrail,
                                                    source: 'project',
                                                    sourceProjectId: projectId,
                                                    sourceProjectName: project?.name || '项目',
                                                    sourceTab: 'tasks',
                                                    fromStarred: isFromStarredProjects,
                                                }))
                                            }}
                                        />
                                    )}
                                </div>
                            )}

                            {/* 更新 Tab 内容 */}
                            {activeTab === 'updates' && hasStarted && (
                                <div className="space-y-6">


                                    <ProjectUpdates
                                        projectId={projectId}
                                        currentHealth={project.health}
                                        currentUserId={userId || undefined}
                                        isProjectOwner={project.members?.some(m => m.id === userId && m.role === 'OWNER') || false}
                                        refreshKey={activityRefreshKey}
                                        onActivityChange={() => setActivityRefreshKey(k => k + 1)}
                                    />
                                </div>
                            )}

                            {/* 底部留白 */}
                            <div className="h-48" />
                        </div>
                    </ScrollArea >
                </div >


            </div >

            {/* 成员管理弹窗 */}
            {
                workspaceId && (
                    <ProjectMemberManager
                        projectId={projectId}
                        workspaceId={workspaceId}
                        open={memberDialogOpen}
                        onOpenChange={setMemberDialogOpen}
                        onActivityChange={() => setActivityRefreshKey(k => k + 1)}
                        onProjectMembersUpdated={handleProjectMembersUpdated}
                    />
                )
            }

            {/* 删除项目确认弹窗 */}
            <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-destructive">
                            <AlertTriangle className="h-5 w-5" />
                            删除项目
                        </DialogTitle>
                        <DialogDescription>
                            确认删除项目 <strong className="text-foreground">{project.name}</strong>？
                            项目中任务和文档会同步删除，并可在回收站恢复。
                            <div className="mt-2 text-xs text-muted-foreground">
                                {deleteImpactLoading
                                    ? '正在统计删除影响...'
                                    : deleteImpact
                                        ? `将删除任务 ${deleteImpact.tasks} 个、文档 ${deleteImpact.documents} 个。`
                                        : null}
                            </div>
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="confirm-name" className="text-sm text-muted-foreground">
                            请输入项目名称 <strong className="text-foreground">{project.name}</strong> 以确认删除：
                        </Label>
                        <Input
                            id="confirm-name"
                            value={deleteConfirmName}
                            onChange={(e) => setDeleteConfirmName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && deleteConfirmName === project.name && !isDeleting && !deleteImpactLoading) {
                                    e.preventDefault()
                                    handleDeleteProject()
                                }
                            }}
                            placeholder="输入项目名称"
                            className="mt-2"
                            autoComplete="off"
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setDeleteDialogOpen(false)
                                setDeleteConfirmName('')
                            }}
                        >
                            取消
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteProject}
                            disabled={deleteConfirmName !== project.name || isDeleting || deleteImpactLoading}
                        >
                            {isDeleting ? '删除中...' : '确认删除'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 新建任务弹窗 */}
            {
                workspaceId && (
                    <TaskFormDialog
                        open={createTaskDialogOpen}
                        onOpenChange={setCreateTaskDialogOpen}
                        mode="create"
                        workspaceId={workspaceId}
                        currentUserId={userId || undefined}
                        selectedProjectId={projectId}
                        projects={project ? [{ id: project.id, name: project.name, color: project.color }] : []}
                        members={taskAssignableMembers}
                        onSubmit={handleSubmitCreateTask}
                        title="新建任务"
                    />
                )
            }
        </div >
    )
}
