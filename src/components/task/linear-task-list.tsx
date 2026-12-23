'use client'

import * as React from 'react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
    ChevronRight,
    ChevronDown,
    Plus,
    MoreHorizontal,
    Pencil,
    Trash2,
    Copy,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatTaskCode, getAvatarInitials } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Checkbox } from '@/components/ui/checkbox'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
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
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { STATUS_CONFIG } from './status-selector'
import { PRIORITY_CONFIG } from './priority-selector'
import { InlineTaskCreator } from './inline-task-creator'
import { BatchActionBar } from './batch-action-bar'
import {
    updateTaskStatus,
    deleteTask,
    type TaskWithSubtasks,
} from '@/app/actions/task'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import type { Member } from './assignee-selector'
import { useElementWidth } from '@/hooks/use-element-width'
import { findAssignedMember } from '@/lib/assignable-members'
import { toast } from 'sonner'

interface LinearTaskListProps {
    tasks: TaskWithSubtasks[]
    workspaceId: string
    projectId?: string
    members?: Member[]
    onRefresh: () => Promise<void>
    onTaskClick?: (task: TaskWithSubtasks) => void
    onCreateTask?: (data: { title: string; status: TaskStatus; priority: TaskPriority; assigneeId: string | null }) => Promise<void>
    groupBy?: 'status' | 'priority' | 'none'
    showProject?: boolean
    currentUserId?: string | null
}

// 状态分组顺序
const STATUS_ORDER: TaskStatus[] = ['IN_PROGRESS', 'TODO', 'BACKLOG', 'DONE', 'ARCHIVED']
const PRIORITY_ORDER: TaskPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']

export function LinearTaskList({
    tasks,
    workspaceId,
    projectId,
    members = [],
    onRefresh,
    onTaskClick,
    onCreateTask,
    groupBy = 'status',
    showProject = false,
    currentUserId,
}: LinearTaskListProps) {
    const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(new Set())
    const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null)
    const [selectedTaskIds, setSelectedTaskIds] = React.useState<Set<string>>(new Set())
    const [creatingInGroup, setCreatingInGroup] = React.useState<string | null>(null)
    const [openOverflowTaskId, setOpenOverflowTaskId] = React.useState<string | null>(null)
    const [pendingDeleteTaskId, setPendingDeleteTaskId] = React.useState<string | null>(null)
    const [isDeletingTask, setIsDeletingTask] = React.useState(false)
    const listRef = React.useRef<HTMLDivElement>(null)
    const listWidth = useElementWidth(listRef)

    // 多选逻辑
    const toggleTaskSelection = (taskId: string, e: React.MouseEvent) => {
        e.stopPropagation()
        setSelectedTaskIds(prev => {
            const next = new Set(prev)
            if (next.has(taskId)) {
                next.delete(taskId)
            } else {
                next.add(taskId)
            }
            return next
        })
    }

    const clearSelection = () => {
        setSelectedTaskIds(new Set())
    }

    // 按分组组织任务
    const groupedTasks = React.useMemo(() => {
        if (groupBy === 'none') {
            return { all: tasks }
        }

        const groups: Record<string, TaskWithSubtasks[]> = {}

        if (groupBy === 'status') {
            STATUS_ORDER.forEach(status => {
                groups[status] = []
            })
            tasks.forEach(task => {
                if (groups[task.status]) {
                    groups[task.status].push(task)
                }
            })
        } else if (groupBy === 'priority') {
            PRIORITY_ORDER.forEach(priority => {
                groups[priority] = []
            })
            tasks.forEach(task => {
                if (groups[task.priority]) {
                    groups[task.priority].push(task)
                }
            })
        }

        return groups
    }, [tasks, groupBy])

    const toggleGroup = (group: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev)
            if (next.has(group)) {
                next.delete(group)
            } else {
                next.add(group)
            }
            return next
        })
    }

    const handleStatusChange = async (taskId: string, newStatus: TaskStatus) => {
        const result = await updateTaskStatus(taskId, newStatus)
        if (!result.success) {
            toast.error(result.message || '更新状态失败')
            return
        }
        await onRefresh()
    }

    const handleDelete = async (taskId: string) => {
        await deleteTask(taskId)
        setOpenOverflowTaskId(currentTaskId => currentTaskId === taskId ? null : currentTaskId)
        await onRefresh()
    }

    const handleConfirmOverflowDelete = async (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (!pendingDeleteTaskId) return

        setIsDeletingTask(true)
        try {
            await handleDelete(pendingDeleteTaskId)
            setPendingDeleteTaskId(null)
        } finally {
            setIsDeletingTask(false)
        }
    }

    const handleCreateInGroup = async (groupKey: string, data: { title: string; status: TaskStatus; priority: TaskPriority; assigneeId: string | null }) => {
        if (!onCreateTask) return

        // 根据分组设置默认值
        if (groupBy === 'status') {
            data.status = groupKey as TaskStatus
        } else if (groupBy === 'priority') {
            data.priority = groupKey as TaskPriority
        }

        await onCreateTask(data)
        setCreatingInGroup(null)
        onRefresh()
    }

    // 键盘导航
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return

            // 检查是否有对话框打开（Radix UI Dialog / AlertDialog 等）
            const hasOpenDialog = document.querySelector('[role="dialog"]')
            if (hasOpenDialog) return

            const flatTasks = Object.values(groupedTasks).flat()
            const currentIndex = flatTasks.findIndex(t => t.id === selectedTaskId)

            if (e.key === 'ArrowDown' || e.key === 'j') {
                e.preventDefault()
                const nextIndex = currentIndex < flatTasks.length - 1 ? currentIndex + 1 : 0
                setSelectedTaskId(flatTasks[nextIndex]?.id || null)
            } else if (e.key === 'ArrowUp' || e.key === 'k') {
                e.preventDefault()
                const prevIndex = currentIndex > 0 ? currentIndex - 1 : flatTasks.length - 1
                setSelectedTaskId(flatTasks[prevIndex]?.id || null)
            } else if (e.key === 'Enter' && selectedTaskId) {
                e.preventDefault()
                const task = flatTasks.find(t => t.id === selectedTaskId)
                if (task) onTaskClick?.(task)
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [groupedTasks, selectedTaskId, onTaskClick])

    const renderTaskRow = (task: TaskWithSubtasks) => {
        const statusConfig = STATUS_CONFIG[task.status]
        const priorityConfig = PRIORITY_CONFIG[task.priority]
        const StatusIcon = statusConfig.icon
        const PriorityIcon = priorityConfig.icon
        const assignee = findAssignedMember(members, task)
        const isSelected = selectedTaskId === task.id
        const isChecked = selectedTaskIds.has(task.id)
        const taskCode = formatTaskCode(task.number)
        const dueDateText = task.dueDate
            ? format(new Date(task.dueDate), 'M/d', { locale: zhCN })
            : '未设置'
        const showCode = listWidth === 0 || listWidth >= 520
        const showDueDate = listWidth === 0 || listWidth >= 760
        const showAssignee = listWidth === 0 || listWidth >= 680
        const hasOverflowMeta =
            !showCode ||
            (task.dueDate && !showDueDate) ||
            !showAssignee

        return (
            <ContextMenu key={task.id}>
                <ContextMenuTrigger asChild>
                    <div
                        onClick={() => {
                            setSelectedTaskId(task.id)
                            onTaskClick?.(task)
                        }}
                        className={cn(
                            'group flex min-w-0 items-center gap-2 px-3 h-[44px] border-b border-border/50',
                            'hover:bg-muted/50 cursor-pointer transition-colors',
                            isSelected && 'bg-accent',
                            isChecked && 'bg-primary/5'
                        )}
                    >
                        {/* 复选框 */}
                        <Checkbox
                            checked={isChecked}
                            onClick={(e) => toggleTaskSelection(task.id, e)}
                            className="shrink-0 opacity-0 group-hover:opacity-100 data-[state=checked]:opacity-100"
                        />

                        {/* 状态图标 */}
                        <button
                            onClick={(e) => {
                                e.stopPropagation()
                                // 循环切换状态
                                const currentIndex = STATUS_ORDER.indexOf(task.status)
                                const nextStatus = STATUS_ORDER[(currentIndex + 1) % (STATUS_ORDER.length - 1)] // 排除 ARCHIVED
                                handleStatusChange(task.id, nextStatus)
                            }}
                            className="shrink-0 p-0.5 rounded hover:bg-muted"
                        >
                            <StatusIcon
                                className={cn('h-4 w-4', task.status === 'IN_PROGRESS' && 'animate-spin')}
                                style={{ color: statusConfig.color }}
                            />
                        </button>

                        {/* 任务编号 */}
                        {showCode && (
                            <span className="shrink-0 text-xs text-muted-foreground font-mono w-12">
                                {taskCode}
                            </span>
                        )}

                        {/* 标题 */}
                        <div
                            className="min-w-0 flex-1"
                            style={listWidth >= 360 ? { minWidth: '16em' } : undefined}
                        >
                            <span className={cn(
                                'block text-sm font-medium truncate text-black dark:text-foreground',
                                task.status === 'DONE' && 'line-through text-muted-foreground'
                            )}>
                                {task.title}
                            </span>
                        </div>

                        {/* 优先级 */}
                        {task.priority !== 'NONE' && (
                            <PriorityIcon
                                className="h-4 w-4 shrink-0"
                                style={{ color: priorityConfig.color }}
                            />
                        )}

                        {/* 结束日期 */}
                        {task.dueDate && showDueDate && (
                            <span className={cn(
                                'block text-xs shrink-0',
                                new Date(task.dueDate) < new Date() && task.status !== 'DONE'
                                    ? 'text-red-500'
                                    : 'text-muted-foreground'
                            )}>
                                {dueDateText}
                            </span>
                        )}

                        {/* 指派人 */}
                        {showAssignee && (
                            assignee ? (
                                <Avatar className="h-5 w-5 shrink-0">
                                    <AvatarImage src={assignee.avatarUrl || undefined} />
                                    <AvatarFallback className="text-[10px]">
                                        {getAvatarInitials(assignee.name, assignee.email)}
                                    </AvatarFallback>
                                </Avatar>
                            ) : (
                                <div className="h-5 w-5 shrink-0" />
                            )
                        )}

                        {/* 更多操作 */}
                        <Popover
                            open={openOverflowTaskId === task.id}
                            onOpenChange={(open) => setOpenOverflowTaskId(open ? task.id : null)}
                        >
                            <PopoverTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className={cn(
                                        'h-6 w-6 shrink-0',
                                        hasOverflowMeta ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                    )}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-36 p-2" onClick={(e) => e.stopPropagation()}>
                                <div className="space-y-3">
                                    {!showCode && (
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground">任务编号</span>
                                            <span className="font-mono text-foreground">{taskCode}</span>
                                        </div>
                                    )}

                                    {task.dueDate && !showDueDate && (
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-muted-foreground">截止日期</span>
                                            <span className={cn(
                                                new Date(task.dueDate) < new Date() && task.status !== 'DONE'
                                                    ? 'text-red-500'
                                                    : 'text-foreground'
                                            )}>
                                                {dueDateText}
                                            </span>
                                        </div>
                                    )}

                                    {!showAssignee && (
                                        <div className="flex items-center justify-between gap-3 text-sm">
                                            <span className="shrink-0 text-muted-foreground">负责人</span>
                                            <div className="flex min-w-0 items-center gap-2">
                                                {assignee ? (
                                                    <Avatar className="h-5 w-5 shrink-0">
                                                        <AvatarImage src={assignee.avatarUrl || undefined} />
                                                        <AvatarFallback className="text-[10px]">
                                                            {getAvatarInitials(assignee.name, assignee.email)}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                ) : (
                                                    <div className="h-5 w-5 shrink-0 rounded-full border border-dashed border-muted-foreground/30" />
                                                )}
                                                <span className="truncate">
                                                    {assignee?.name || assignee?.email || '未指派'}
                                                </span>
                                            </div>
                                        </div>
                                    )}

                                    <div className={cn('space-y-1', hasOverflowMeta && 'border-t pt-2')}>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-full justify-start px-2 text-sm"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                setOpenOverflowTaskId(null)
                                                onTaskClick?.(task)
                                            }}
                                        >
                                            <Pencil className="mr-2 h-4 w-4" />
                                            编辑
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-full justify-start px-2 text-sm"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                navigator.clipboard.writeText(taskCode)
                                                setOpenOverflowTaskId(null)
                                            }}
                                        >
                                            <Copy className="mr-2 h-4 w-4" />
                                            复制编号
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
                </ContextMenuTrigger>
                <ContextMenuContent className="w-48">
                    <ContextMenuItem onClick={() => onTaskClick?.(task)}>
                        <Pencil className="mr-2 h-4 w-4" />
                        编辑任务
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    {STATUS_ORDER.filter(s => s !== 'ARCHIVED').map(status => (
                        <ContextMenuItem
                            key={status}
                            onClick={() => handleStatusChange(task.id, status)}
                            disabled={task.status === status}
                        >
                            {React.createElement(STATUS_CONFIG[status].icon, {
                                className: 'mr-2 h-4 w-4',
                                style: { color: STATUS_CONFIG[status].color }
                            })}
                            {STATUS_CONFIG[status].label}
                        </ContextMenuItem>
                    ))}
                    <ContextMenuSeparator />
                    <ConfirmPopover
                        title="删除任务"
                        description="确定要删除这个任务吗？此操作无法撤销。"
                        onConfirm={() => handleDelete(task.id)}
                    >
                        <ContextMenuItem
                            onSelect={(e) => e.preventDefault()}
                            className="text-destructive focus:text-destructive"
                        >
                            <Trash2 className="mr-2 h-4 w-4" />
                            删除
                        </ContextMenuItem>
                    </ConfirmPopover>
                </ContextMenuContent>
            </ContextMenu>
        )
    }

    const renderGroup = (groupKey: string, groupTasks: TaskWithSubtasks[]) => {
        const isCollapsed = collapsedGroups.has(groupKey)
        const isCreating = creatingInGroup === groupKey

        let groupLabel = groupKey
        let groupColor = '#6B7280'
        let GroupIcon: React.ElementType = ChevronRight

        if (groupBy === 'status' && groupKey in STATUS_CONFIG) {
            const config = STATUS_CONFIG[groupKey as TaskStatus]
            groupLabel = config.label
            groupColor = config.color
            GroupIcon = config.icon
        } else if (groupBy === 'priority' && groupKey in PRIORITY_CONFIG) {
            const config = PRIORITY_CONFIG[groupKey as TaskPriority]
            groupLabel = config.label
            groupColor = config.color
            GroupIcon = config.icon
        }

        return (
            <div key={groupKey} className="mb-4">
                {/* 分组头 */}
                <div
                    className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted/30 rounded-md"
                    onClick={() => toggleGroup(groupKey)}
                >
                    {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                    <GroupIcon className="h-4 w-4" style={{ color: groupColor }} />
                    <span className="text-sm font-medium">{groupLabel}</span>
                    <span className="text-xs text-muted-foreground">
                        {groupTasks.length}
                    </span>

                    {/* 添加按钮 */}
                    {onCreateTask && (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 ml-auto opacity-0 group-hover:opacity-100"
                            onClick={(e) => {
                                e.stopPropagation()
                                setCreatingInGroup(groupKey)
                            }}
                        >
                            <Plus className="h-4 w-4" />
                        </Button>
                    )}
                </div>

                {/* 任务列表 */}
                {!isCollapsed && (
                    <div className="border rounded-md overflow-x-auto">
                        {groupTasks.length === 0 ? (
                            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
                                暂无任务
                            </div>
                        ) : (
                            groupTasks.map(renderTaskRow)
                        )}

                        {/* 内联创建 */}
                        {isCreating && onCreateTask && (
                            <div className="p-2 border-t">
                                <InlineTaskCreator
                                    members={members}
                                    defaultStatus={groupBy === 'status' ? groupKey as TaskStatus : 'TODO'}
                                    onSubmit={(data) => handleCreateInGroup(groupKey, data)}
                                    currentUserId={currentUserId}
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>
        )
    }

    const overflowDeleteDialog = (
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
    )

    if (groupBy === 'none') {
        return (
            <>
                <div ref={listRef} className="space-y-2">
                    <div className="border rounded-md overflow-x-auto">
                        {tasks.length === 0 ? (
                            <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                                暂无任务
                            </div>
                        ) : (
                            tasks.map(renderTaskRow)
                        )}
                    </div>

                    {onCreateTask && (
                        <InlineTaskCreator
                            members={members}
                            onSubmit={onCreateTask}
                            currentUserId={currentUserId}
                        />
                    )}
                </div>

                {/* 批量操作栏 */}
                <BatchActionBar
                    selectedIds={Array.from(selectedTaskIds)}
                    onClear={clearSelection}
                    onComplete={onRefresh}
                    members={members}
                />
                {overflowDeleteDialog}
            </>
        )
    }

    const groupOrder = groupBy === 'status' ? STATUS_ORDER : PRIORITY_ORDER

    return (
        <>
            <div ref={listRef} className="space-y-2">
                {groupOrder.map(groupKey => {
                    const groupTasks = groupedTasks[groupKey] || []
                    // 隐藏空的 ARCHIVED 分组
                    if (groupKey === 'ARCHIVED' && groupTasks.length === 0) return null
                    return renderGroup(groupKey, groupTasks)
                })}
            </div>

            {/* 批量操作栏 */}
            <BatchActionBar
                selectedIds={Array.from(selectedTaskIds)}
                onClear={clearSelection}
                onComplete={onRefresh}
                members={members}
            />
            {overflowDeleteDialog}
        </>
    )
}
