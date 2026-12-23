'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Check, Circle, Loader2, ChevronRight, Trash2, Pencil, Sparkles, MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    createTask,
    updateTaskStatus,
    deleteTask,
    type TaskWithSubtasks,
} from '@/app/actions/task'
import { TaskDetailDialog } from './task-detail-dialog'
import { TaskFormDialog, type TaskFormData } from './task-form-dialog'
import type { Member } from './assignee-selector'
import { buildProjectTaskReturnTrail, buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { useUIStore } from '@/stores/ui-store'
import { toast } from 'sonner'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { getAssignedMemberKey } from '@/lib/assignable-members'

interface TaskListProps {
    projectId: string
    workspaceId: string
    currentUserId?: string  // 当前用户ID，用于新建任务时默认指派
    tasks: TaskWithSubtasks[]
    onRefresh: () => Promise<void>
    projectName?: string  // 项目名称，用于显示在弹窗中
    projectColor?: string | null  // 项目颜色
    members?: Member[]  // 成员列表
}

export function TaskList({ projectId, workspaceId, currentUserId, tasks, onRefresh, projectName, projectColor, members = [] }: TaskListProps) {
    const router = useRouter()
    const [expandedTasks, setExpandedTasks] = React.useState<Set<string>>(new Set())
    const [addingTo, setAddingTo] = React.useState<string | null>(null) // null = root, taskId = subtask
    const [newTaskTitle, setNewTaskTitle] = React.useState('')
    const [loading, setLoading] = React.useState(false)
    const [highlightTaskId, setHighlightTaskId] = React.useState<string | null>(null)
    const [selectedTask, setSelectedTask] = React.useState<TaskWithSubtasks | null>(null)
    const [isDetailOpen, setIsDetailOpen] = React.useState(false)
    const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
    const projectTaskReturnTrail = React.useMemo(() => {
        return buildProjectTaskReturnTrail({
            projectName,
            projectHref: `/dashboard?view=project&id=${projectId}&tab=tasks`,
        })
    }, [projectId, projectName])

    // AI 辅助
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)

    // 任务点击 - 导航到任务详情页
    const handleTaskClick = (task: TaskWithSubtasks) => {
        router.push(buildTaskDetailUrl({
            taskId: task.id,
            returnTrail: projectTaskReturnTrail,
            source: 'project',
            sourceProjectId: projectId,
            sourceProjectName: projectName || '项目',
            sourceTab: 'tasks',
        }))
    }

    // 任务双击 - 导航到任务详情页
    const handleTaskDoubleClick = (task: TaskWithSubtasks) => {
        handleTaskClick(task)
    }

    const handleTaskUpdate = () => {
        onRefresh()
    }

    const toggleExpand = (taskId: string) => {
        setExpandedTasks(prev => {
            const next = new Set(prev)
            if (next.has(taskId)) {
                next.delete(taskId)
            } else {
                next.add(taskId)
            }
            return next
        })
    }

    const handleAddTask = async (parentId?: string) => {
        if (!newTaskTitle.trim()) return
        setLoading(true)
        try {
            const result = await createTask({
                projectId,
                workspaceId,
                title: newTaskTitle.trim(),
                parentId,
            })
            if (!result.success) {
                console.error('Create task failed:', result.message)
                toast.error(result.message || '新建任务失败')
                return
            }
            const newTaskId = result.task?.id
            setNewTaskTitle('')
            setAddingTo(null)
            await onRefresh()

            // 高亮新创建的任务
            if (newTaskId) {
                setHighlightTaskId(newTaskId)
                setTimeout(() => setHighlightTaskId(null), 2000)
            }
        } catch (error) {
            console.error('Create task error:', error)
            toast.error('新建任务失败')
        } finally {
            setLoading(false)
        }
    }

    const handleToggleStatus = async (taskId: string, currentStatus: string) => {
        const newStatus = currentStatus === 'DONE' ? 'TODO' : 'DONE'
        const result = await updateTaskStatus(taskId, newStatus)
        if (!result.success) {
            toast.error(result.message || '更新状态失败')
            return
        }
        await onRefresh()
    }

    const handleDelete = async (taskId: string) => {
        await deleteTask(taskId)
        await onRefresh()
    }

    const handleAskAI = (prompt: string) => {
        triggerAiMessage(prompt)
    }

    // 通过弹窗新建任务
    const handleCreateTask = React.useCallback(async (data: TaskFormData) => {
        try {
            const result = await createTask({
                projectId,
                workspaceId,
                title: data.title,
                description: data.description,
                status: data.status || 'TODO',
                priority: data.priority || 'NONE',
                assigneeId: data.assigneeId || undefined,
                startTime: data.startDate || undefined,
                dueDate: data.dueDate || undefined,
            })

            if (!result.success) {
                toast.error(result.message || '新建任务失败')
                return
            }

            toast.success('任务新建成功')
            setCreateDialogOpen(false)
            await onRefresh()

            // 高亮新创建的任务
            if (result.task?.id) {
                setHighlightTaskId(result.task.id)
                setTimeout(() => setHighlightTaskId(null), 2000)
            }
        } catch (error) {
            console.error('Failed to create task:', error)
            toast.error('新建任务失败')
        }
    }, [projectId, workspaceId, onRefresh])

    // 新建任务的初始数据
    const createTaskInitialData = React.useMemo(() => ({
        status: 'TODO' as TaskStatus,
        priority: 'NONE' as TaskPriority,
    }), [])

    const renderTask = (task: TaskWithSubtasks, isSubtask = false) => {
        const isDone = task.status === 'DONE'
        const hasSubtasks = task.subtasks.length > 0
        const isExpanded = expandedTasks.has(task.id)

        return (
            <div key={task.id} className={cn('group', isSubtask && 'ml-10')}>
                <ContextMenu>
                    <ContextMenuTrigger asChild>
                        <div
                            onDoubleClick={() => handleTaskDoubleClick(task)}
                            className={cn(
                                'flex items-center gap-2 px-2 h-[44px] rounded-lg hover:bg-muted/50 transition-colors cursor-pointer',
                                isDone && 'opacity-60',
                                highlightTaskId === task.id && 'bg-green-100 dark:bg-green-900/30 animate-pulse'
                            )}
                        >
                            {/* Expand toggle for root tasks with subtasks */}
                            {!isSubtask && hasSubtasks ? (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        toggleExpand(task.id)
                                    }}
                                    className="p-1 hover:bg-muted rounded"
                                >
                                    <ChevronRight
                                        className={cn(
                                            'h-4 w-4 text-muted-foreground transition-transform',
                                            isExpanded && 'rotate-90'
                                        )}
                                    />
                                </button>
                            ) : isSubtask ? (
                                // 子任务：显示小圆点标识
                                <div className="w-6 flex items-center justify-center">
                                    <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
                                </div>
                            ) : (
                                <div className="w-6" />
                            )}

                            {/* Checkbox */}
                            <Checkbox
                                checked={isDone}
                                onCheckedChange={() => handleToggleStatus(task.id, task.status)}
                                className={cn(
                                    'data-[state=checked]:bg-green-500 data-[state=checked]:border-green-500'
                                )}
                            />

                            {/* Title */}
                            <span
                                className={cn(
                                    'flex-1 text-sm cursor-pointer font-medium transition-all truncate text-black dark:text-foreground',
                                    isDone && 'line-through text-muted-foreground'
                                )}
                                onClick={() => handleTaskClick(task)}
                                title={task.title}
                            >
                                {task.title}
                                {getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId) && (
                                    <span className="ml-2 text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full inline-flex items-center shrink-0">
                                        已分配
                                    </span>
                                )}
                            </span>

                            {/* Actions */}
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {/* Add subtask button - only for root tasks */}
                                {!isSubtask && (
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            setAddingTo(task.id)
                                            setExpandedTasks(prev => new Set(prev).add(task.id))
                                        }}
                                    >
                                        <Plus className="h-4 w-4" />
                                    </Button>
                                )}
                                {/* More actions dropdown */}
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <MoreHorizontal className="h-4 w-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-48">
                                        <DropdownMenuItem onClick={() => handleTaskClick(task)}>
                                            <Pencil className="mr-2 h-4 w-4" />
                                            编辑
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <ConfirmPopover
                                            title="删除任务"
                                            description="确定要删除这个任务吗？此操作无法撤销。"
                                            onConfirm={() => handleDelete(task.id)}
                                        >
                                            <DropdownMenuItem
                                                onSelect={(e) => e.preventDefault()}
                                                className="text-destructive focus:text-destructive"
                                            >
                                                <Trash2 className="mr-2 h-4 w-4" />
                                                删除
                                            </DropdownMenuItem>
                                        </ConfirmPopover>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-48">
                        {/* 编辑操作 */}
                        <ContextMenuItem onClick={() => handleTaskClick(task)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            编辑任务
                        </ContextMenuItem>

                        {/* 状态操作 */}
                        <ContextMenuItem onClick={() => handleToggleStatus(task.id, task.status)}>
                            <Check className="mr-2 h-4 w-4" />
                            {isDone ? '标记为未完成' : '标记为完成'}
                        </ContextMenuItem>

                        <ContextMenuSeparator />

                        {/* AI 操作 */}
                        <ContextMenuItem
                            onClick={() => handleAskAI(`帮我把任务"${task.title}"拆解成可执行的子任务`)}
                            className="text-violet-600"
                        >
                            <Sparkles className="mr-2 h-4 w-4" />
                            让 AI 拆解此任务
                        </ContextMenuItem>
                        <ContextMenuItem
                            onClick={() => handleAskAI(`关于任务"${task.title}"，有什么建议？`)}
                            className="text-violet-600"
                        >
                            <Sparkles className="mr-2 h-4 w-4" />
                            询问 AI 建议
                        </ContextMenuItem>

                        <ContextMenuSeparator />

                        {/* 危险操作 */}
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
                                删除任务
                            </ContextMenuItem>
                        </ConfirmPopover>
                    </ContextMenuContent>
                </ContextMenu>

                {/* Subtasks */}
                {!isSubtask && isExpanded && (
                    <div className="mt-1">
                        {task.subtasks.map(sub => renderTask(sub, true))}

                        {/* Add subtask input */}
                        {addingTo === task.id && (
                            <div className="ml-6 flex items-center gap-2 p-2">
                                <div className="w-6" />
                                <Circle className="h-4 w-4 text-muted-foreground" />
                                <Input
                                    value={newTaskTitle}
                                    onChange={(e) => setNewTaskTitle(e.target.value)}
                                    placeholder="子任务名称..."
                                    className="h-8 flex-1"
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleAddTask(task.id)
                                        if (e.key === 'Escape') {
                                            setAddingTo(null)
                                            setNewTaskTitle('')
                                        }
                                    }}
                                />
                                <Button
                                    size="sm"
                                    onClick={() => handleAddTask(task.id)}
                                    disabled={loading || !newTaskTitle.trim()}
                                >
                                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        )
    }

    return (
        <div className="space-y-2">
            {/* Task list */}
            {tasks.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                    <p className="text-sm">暂无任务</p>
                    <p className="text-xs mt-1">点击下方按钮添加第一个任务</p>
                </div>
            ) : (
                <div className="space-y-1">
                    {tasks.map(task => renderTask(task))}
                </div>
            )}

            {/* Add root task - 使用弹窗 */}
            <Button
                variant="outline"
                className="w-full border-dashed"
                onClick={() => setCreateDialogOpen(true)}
            >
                <Plus className="h-4 w-4 mr-2" />
                添加任务
            </Button>

            <TaskDetailDialog
                task={selectedTask}
                open={isDetailOpen}
                onOpenChange={setIsDetailOpen}
                onUpdate={handleTaskUpdate}
                workspaceId={workspaceId}
            />

            {/* 新建任务弹窗 */}
            <TaskFormDialog
                open={createDialogOpen}
                onOpenChange={setCreateDialogOpen}
                mode="create"
                initialData={createTaskInitialData}
                workspaceId={workspaceId}
                currentUserId={currentUserId}
                selectedProjectId={projectId}
                projects={projectName ? [{ id: projectId, name: projectName, color: projectColor }] : []}
                members={members}
                onSubmit={handleCreateTask}
                title="新建任务"
            />
        </div>
    )
}
