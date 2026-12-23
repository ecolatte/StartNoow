'use client'

import * as React from 'react'
import {
    CircleDot,
    User,
    Signal,
    Folder,
    Calendar,
    ListFilter,
    CalendarClock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { getStatusConfigs } from './status-toggle'
import { PRIORITY_CONFIG } from './priority-selector'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import type { DateTimeRangeValue } from '@/components/ui/date-time-range-picker-utils'

// 筛选条件类型
export interface TaskFilterValues {
    status?: TaskStatus[]
    priority?: TaskPriority[]
    assigneeId?: string[]
    creatorId?: string[]
    projectId?: (string | null)[]  // null 表示收件箱
    dueDatePreset?: 'today' | 'week' | 'month' | 'overdue' | 'none'
    startDatePreset?: 'today' | 'week' | 'month' | 'overdue' | 'none'  // 开始日期筛选
    dueDateRange?: DateTimeRangeValue
    startDateRange?: DateTimeRangeValue
}

// 成员类型
interface Member {
    id: string
    name: string | null
    email: string
    avatarUrl?: string | null
}

// 项目类型
interface Project {
    id: string
    name: string
    color?: string | null
}

interface TaskFilterProps {
    filters: TaskFilterValues
    onFiltersChange: (filters: TaskFilterValues) => void
    members?: Member[]
    projects?: Project[]
    hideAssigneeFilter?: boolean
    visibleFilters?: readonly TaskFilterSection[]
    triggerClassName?: string
    onOpen?: () => void
}

export type TaskFilterSection = 'status' | 'priority' | 'assignee' | 'creator' | 'project' | 'startDate' | 'dueDate'

const DEFAULT_VISIBLE_FILTERS: readonly TaskFilterSection[] = [
    'status',
    'priority',
    'assignee',
    'creator',
    'project',
    'startDate',
    'dueDate',
]

// 状态选项
const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
    { value: 'TODO', label: '未启动' },
    { value: 'IN_PROGRESS', label: '进行中' },
    { value: 'DONE', label: '已完成' },
    { value: 'ARCHIVED', label: '已取消' },
    { value: 'BACKLOG', label: '已延期' },
]

// 优先级选项
const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
    { value: 'URGENT', label: '紧急' },
    { value: 'HIGH', label: '高' },
    { value: 'MEDIUM', label: '中' },
    { value: 'LOW', label: '低' },
    { value: 'NONE', label: '无' },
]

// 日期预设选项
const DATE_OPTIONS: { value: TaskFilterValues['dueDatePreset']; label: string }[] = [
    { value: 'today', label: '今天' },
    { value: 'week', label: '本周' },
    { value: 'month', label: '本月' },
    { value: 'overdue', label: '已过期' },
    { value: 'none', label: '无结束日期' },
]

export function TaskFilter({
    filters,
    onFiltersChange,
    members = [],
    projects = [],
    hideAssigneeFilter = false,
    visibleFilters = DEFAULT_VISIBLE_FILTERS,
    triggerClassName,
    onOpen,
}: TaskFilterProps) {
    const statusConfigs = React.useMemo(() => getStatusConfigs(), [])
    const visibleFilterSet = React.useMemo(() => new Set<TaskFilterSection>(visibleFilters), [visibleFilters])
    const showStatusFilter = visibleFilterSet.has('status')
    const showPriorityFilter = visibleFilterSet.has('priority')
    const showAssigneeFilter = visibleFilterSet.has('assignee') && !hideAssigneeFilter
    const showCreatorFilter = visibleFilterSet.has('creator')
    const showProjectFilter = visibleFilterSet.has('project')
    const showStartDateFilter = visibleFilterSet.has('startDate')
    const showDueDateFilter = visibleFilterSet.has('dueDate')
    const hasStartDateFilter = Boolean(
        filters.startDatePreset || filters.startDateRange?.start || filters.startDateRange?.end
    )
    const hasDueDateFilter = Boolean(
        filters.dueDatePreset || filters.dueDateRange?.start || filters.dueDateRange?.end
    )

    // 计算当前激活的筛选数量
    const activeCount = React.useMemo(() => {
        let count = 0
        if (showStatusFilter && filters.status?.length) count++
        if (showPriorityFilter && filters.priority?.length) count++
        if (showAssigneeFilter && filters.assigneeId?.length) count++
        if (showCreatorFilter && filters.creatorId?.length) count++
        if (showProjectFilter && filters.projectId?.length) count++
        if (showDueDateFilter && hasDueDateFilter) count++
        if (showStartDateFilter && hasStartDateFilter) count++
        return count
    }, [
        filters,
        hasDueDateFilter,
        hasStartDateFilter,
        showAssigneeFilter,
        showCreatorFilter,
        showDueDateFilter,
        showPriorityFilter,
        showProjectFilter,
        showStartDateFilter,
        showStatusFilter,
    ])

    // 切换状态筛选
    const toggleStatus = (status: TaskStatus) => {
        const current = filters.status || []
        const newStatus = current.includes(status)
            ? current.filter(s => s !== status)
            : [...current, status]
        onFiltersChange({
            ...filters,
            status: newStatus.length > 0 ? newStatus : undefined,
        })
    }

    // 切换优先级筛选
    const togglePriority = (priority: TaskPriority) => {
        const current = filters.priority || []
        const newPriority = current.includes(priority)
            ? current.filter(p => p !== priority)
            : [...current, priority]
        onFiltersChange({
            ...filters,
            priority: newPriority.length > 0 ? newPriority : undefined,
        })
    }

    // 切换负责人筛选
    const toggleAssignee = (assigneeId: string) => {
        const current = filters.assigneeId || []
        const newAssignees = current.includes(assigneeId)
            ? current.filter(a => a !== assigneeId)
            : [...current, assigneeId]
        onFiltersChange({
            ...filters,
            assigneeId: newAssignees.length > 0 ? newAssignees : undefined,
        })
    }

    // 切换创建者筛选
    const toggleCreator = (creatorId: string) => {
        const current = filters.creatorId || []
        const newCreators = current.includes(creatorId)
            ? current.filter(c => c !== creatorId)
            : [...current, creatorId]
        onFiltersChange({
            ...filters,
            creatorId: newCreators.length > 0 ? newCreators : undefined,
        })
    }

    // 切换项目筛选
    const toggleProject = (projectId: string | null) => {
        const current = filters.projectId || []
        const newProjects = current.includes(projectId)
            ? current.filter(p => p !== projectId)
            : [...current, projectId]
        onFiltersChange({
            ...filters,
            projectId: newProjects.length > 0 ? newProjects : undefined,
        })
    }

    // 设置结束日期筛选
    const setDatePreset = (preset: TaskFilterValues['dueDatePreset']) => {
        onFiltersChange({
            ...filters,
            dueDatePreset: filters.dueDatePreset === preset ? undefined : preset,
            dueDateRange: undefined,
        })
    }

    // 设置开始日期筛选
    const setStartDatePreset = (preset: TaskFilterValues['startDatePreset']) => {
        onFiltersChange({
            ...filters,
            startDatePreset: filters.startDatePreset === preset ? undefined : preset,
            startDateRange: undefined,
        })
    }

    // 设置自定义开始日期筛选（支持单日/区间）
    const setStartDateRange = (range: DateTimeRangeValue) => {
        const hasValue = Boolean(range.start || range.end)
        onFiltersChange({
            ...filters,
            startDatePreset: undefined,
            startDateRange: hasValue ? range : undefined,
        })
    }

    // 设置自定义截止日期筛选（支持单日/区间）
    const setDueDateRange = (range: DateTimeRangeValue) => {
        const hasValue = Boolean(range.start || range.end)
        onFiltersChange({
            ...filters,
            dueDatePreset: undefined,
            dueDateRange: hasValue ? range : undefined,
        })
    }

    // 清除所有筛选
    const clearAll = () => {
        const next = { ...filters }
        if (showStatusFilter) delete next.status
        if (showPriorityFilter) delete next.priority
        if (showAssigneeFilter) delete next.assigneeId
        if (showCreatorFilter) delete next.creatorId
        if (showProjectFilter) delete next.projectId
        if (showStartDateFilter) {
            delete next.startDatePreset
            delete next.startDateRange
        }
        if (showDueDateFilter) {
            delete next.dueDatePreset
            delete next.dueDateRange
        }
        onFiltersChange(next)
    }

    return (
        <DropdownMenu onOpenChange={(open) => {
            if (open) onOpen?.()
        }}>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                        "h-7 w-7 text-muted-foreground hover:text-foreground transition-colors relative",
                        triggerClassName,
                        activeCount > 0 && "text-primary"
                    )}
                    title="筛选任务"
                    aria-label="筛选任务"
                >
                    <ListFilter className="h-3.5 w-3.5" />
                    {activeCount > 0 && (
                        <span className="absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-primary text-[9px] text-primary-foreground flex items-center justify-center font-medium">
                            {activeCount}
                        </span>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="flex items-center justify-between">
                    <span className="text-xs">筛选</span>
                    {activeCount > 0 && (
                        <button
                            onClick={clearAll}
                            className="text-xs text-muted-foreground hover:text-foreground"
                        >
                            清除
                        </button>
                    )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                {/* 状态筛选 */}
                {showStatusFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <CircleDot className="h-4 w-4 mr-2" />
                            <span>状态</span>
                            {filters.status?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.status.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48">
                            {STATUS_OPTIONS.map(option => {
                                const config = statusConfigs[option.value]
                                return (
                                    <DropdownMenuCheckboxItem
                                        key={option.value}
                                        checked={filters.status?.includes(option.value)}
                                        onCheckedChange={() => toggleStatus(option.value)}
                                    >
                                        <span className="mr-2 shrink-0">{config.icon}</span>
                                        {option.label}
                                    </DropdownMenuCheckboxItem>
                                )
                            })}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 优先级筛选 */}
                {showPriorityFilter && (
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                        <Signal className="h-4 w-4 mr-2" />
                        <span>优先级</span>
                        {filters.priority?.length ? (
                            <span className="ml-auto text-xs text-muted-foreground">
                                {filters.priority.length}
                            </span>
                        ) : null}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                        {PRIORITY_OPTIONS.map(option => {
                            const config = PRIORITY_CONFIG[option.value]
                            const Icon = config.icon
                            return (
                                <DropdownMenuCheckboxItem
                                    key={option.value}
                                    checked={filters.priority?.includes(option.value)}
                                    onCheckedChange={() => togglePriority(option.value)}
                                >
                                    <Icon
                                        className="h-4 w-4 mr-2"
                                        style={{ color: config.color }}
                                    />
                                    {option.label}
                                </DropdownMenuCheckboxItem>
                            )
                        })}
                    </DropdownMenuSubContent>
                </DropdownMenuSub>
                )}

                {/* 负责人筛选 */}
                {members.length > 0 && showAssigneeFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <User className="h-4 w-4 mr-2" />
                            <span>负责人</span>
                            {filters.assigneeId?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.assigneeId.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            {members.map(member => (
                                <DropdownMenuCheckboxItem
                                    key={member.id}
                                    checked={filters.assigneeId?.includes(member.id)}
                                    onCheckedChange={() => toggleAssignee(member.id)}
                                >
                                    {member.name || member.email}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 创建者筛选 */}
                {members.length > 0 && showCreatorFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <User className="h-4 w-4 mr-2" />
                            <span>创建者</span>
                            {filters.creatorId?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.creatorId.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            {members.map(member => (
                                <DropdownMenuCheckboxItem
                                    key={member.id}
                                    checked={filters.creatorId?.includes(member.id)}
                                    onCheckedChange={() => toggleCreator(member.id)}
                                >
                                    {member.name || member.email}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 项目筛选 */}
                {projects.length > 0 && showProjectFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <Folder className="h-4 w-4 mr-2" />
                            <span>项目</span>
                            {filters.projectId?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.projectId.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            <DropdownMenuCheckboxItem
                                checked={filters.projectId?.includes(null)}
                                onCheckedChange={() => toggleProject(null)}
                            >
                                <span className="w-3 h-3 rounded-sm mr-2 bg-muted" />
                                收件箱
                            </DropdownMenuCheckboxItem>
                            {projects.map(project => (
                                <DropdownMenuCheckboxItem
                                    key={project.id}
                                    checked={filters.projectId?.includes(project.id)}
                                    onCheckedChange={() => toggleProject(project.id)}
                                >
                                    <span
                                        className="w-3 h-3 rounded-sm mr-2"
                                        style={{ backgroundColor: project.color || '#6366F1' }}
                                    />
                                    {project.name}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 开始日期筛选 */}
                {showStartDateFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <CalendarClock className="h-4 w-4 mr-2" />
                            <span>开始日期</span>
                            {hasStartDateFilter && (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    1
                                </span>
                            )}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-56">
                            {DATE_OPTIONS.map(option => (
                                <DropdownMenuCheckboxItem
                                    key={option.value}
                                    checked={filters.startDatePreset === option.value}
                                    onCheckedChange={() => setStartDatePreset(option.value)}
                                >
                                    {option.label === '无结束日期' ? '无开始日期' : option.label}
                                </DropdownMenuCheckboxItem>
                            ))}
                            <DropdownMenuSeparator />
                            <div className="px-1.5 py-1.5">
                                <DateTimeRangePicker
                                    value={{
                                        start: filters.startDateRange?.start || null,
                                        end: filters.startDateRange?.end || null,
                                    }}
                                    onChange={setStartDateRange}
                                    showTime={false}
                                    placeholder="选择日期或区间"
                                    startLabel="开始"
                                    endLabel="结束"
                                    buttonVariant="ghost"
                                    buttonSize="sm"
                                    buttonClassName="h-8 w-full justify-start px-2 text-xs"
                                />
                            </div>
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 结束日期筛选 */}
                {showDueDateFilter && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <Calendar className="h-4 w-4 mr-2" />
                            <span>结束日期</span>
                            {hasDueDateFilter && (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    1
                                </span>
                            )}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-56">
                            {DATE_OPTIONS.map(option => (
                                <DropdownMenuCheckboxItem
                                    key={option.value}
                                    checked={filters.dueDatePreset === option.value}
                                    onCheckedChange={() => setDatePreset(option.value)}
                                >
                                    {option.label}
                                </DropdownMenuCheckboxItem>
                            ))}
                            <DropdownMenuSeparator />
                            <div className="px-1.5 py-1.5">
                                <DateTimeRangePicker
                                    value={{
                                        start: filters.dueDateRange?.start || null,
                                        end: filters.dueDateRange?.end || null,
                                    }}
                                    onChange={setDueDateRange}
                                    showTime={false}
                                    placeholder="选择日期或区间"
                                    startLabel="开始"
                                    endLabel="结束"
                                    buttonVariant="ghost"
                                    buttonSize="sm"
                                    buttonClassName="h-8 w-full justify-start px-2 text-xs"
                                />
                            </div>
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
