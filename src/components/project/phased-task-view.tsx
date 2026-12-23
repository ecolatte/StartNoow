'use client'

import * as React from 'react'
import {
    ChevronDown,
    ChevronRight,
    Plus,
    MoreHorizontal,
    Inbox,
    Pencil,
    Sparkles,
    Trash2,
    GripVertical,
    Milestone,
    Edit,
} from 'lucide-react'
import {
    DndContext,
    closestCenter,
    pointerWithin,
    rectIntersection,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
    DragOverlay,
    DragStartEvent,
    useDroppable,
    useDraggable,
    CollisionDetection,
} from '@dnd-kit/core'
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ShortcutKeycap } from '@/components/ui/shortcut-keycap'
import { useRouter, useSearchParams } from 'next/navigation'
import { TaskWithSubtasks, updateTaskStatus, deleteTask, updateTask } from '@/app/actions/task'
import { reorderProjectPhases, updateProjectPhase, deleteProjectPhase } from '@/app/actions/project'
import { TaskDetailDialog } from '@/components/task/task-detail-dialog'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { toast } from 'sonner'
import { formatTaskCode } from '@/lib/identifier'
import { useUIStore } from '@/stores/ui-store'
import { TaskStatus } from '@prisma/client'
import { buildProjectTaskReturnTrail, buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { X, User, Calendar as CalendarIcon } from 'lucide-react'
import { STATUS_CONFIG } from '@/components/task/status-selector'
import { PRIORITY_CONFIG } from '@/components/task/priority-selector'
import { StatusToggle } from '@/components/task/status-toggle'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import { findAssignedMember } from '@/lib/assignable-members'

interface Phase {
    id: string
    name: string
    order: number
    status: string
    startDate: Date | null
    endDate: Date | null
    tasks: TaskWithSubtasks[]
}

export interface Member {
    id: string
    name: string | null
    email: string
    avatarUrl: string | null
}

interface PhasedTaskViewProps {
    phases: Phase[]
    backlog: TaskWithSubtasks[]
    projectId: string
    projectName?: string  // 用于任务详情页的面包屑导航
    workspaceId: string
    members: Member[]
    onRefresh: () => void
    onCreateTask: (phaseId: string | null) => void
    onCreateMilestone?: (name: string) => Promise<void>  // 新建里程碑
    isFromStarredProjects?: boolean  // 是否从星标项目入口进入
}

function getDefaultOpenPhaseIds(phases: Phase[]) {
    return new Set(
        phases
            .filter(phase => phase.tasks.length > 0)
            .map(phase => phase.id)
    )
}

// 可放置区域组件 - 用于接收拖拽的任务
function DroppableTaskZone({
    id,
    children,
    className,
}: {
    id: string
    children: React.ReactNode
    className?: string
}) {
    const { setNodeRef, isOver } = useDroppable({
        id,
    })

    return (
        <div
            ref={setNodeRef}
            className={cn(
                className,
                isOver && 'bg-primary/5 ring-2 ring-primary/20 ring-inset rounded-md'
            )}
        >
            {children}
        </div>
    )
}

// 可排序的阶段组件
interface SortablePhaseProps {
    phase: Phase
    isOpen: boolean
    onToggle: () => void
    stats: { total: number; done: number; percentage: number }
    onCreateTask: (phaseId: string | null) => void
    openAddExistingTaskDialog: (phaseId: string) => void
    availableTasksForPhase: TaskWithSubtasks[]
    flattenTasks: (tasks: TaskWithSubtasks[]) => { task: TaskWithSubtasks; parentTitle?: string; isLastSubtask?: boolean }[]
    onRefresh: () => void
    handleTaskClick: (task: TaskWithSubtasks) => void
    handleTaskEdit: (task: TaskWithSubtasks) => void
    handleTaskToggle: (taskId: string, currentStatus: string) => void
    handleTaskDelete: (taskId: string) => void
    handleAskAI: (prompt: string) => void
    onUpdatePhase: (phaseId: string, data: { name?: string; status?: string }) => void
    onDeletePhase: (phaseId: string) => void
    members: Member[]
    editingPhaseId: string | null
    setEditingPhaseId: (id: string | null) => void
}


function SortablePhase({
    phase,
    isOpen,
    onToggle,
    stats,
    onCreateTask,
    flattenTasks,
    onRefresh,
    handleTaskClick,
    handleTaskEdit,
    handleTaskToggle,
    handleTaskDelete,
    handleAskAI,
    onUpdatePhase,
    members,
    onDeletePhase,
    editingPhaseId,
    setEditingPhaseId,
}: SortablePhaseProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: phase.id })

    const [editName, setEditName] = React.useState(phase.name)
    const isEditing = editingPhaseId === phase.id

    React.useEffect(() => {
        if (isEditing) {
            setEditName(phase.name)
        }
    }, [isEditing, phase.name])

    const handleSaveName = async () => {
        if (!editName.trim() || editName === phase.name) {
            setEditingPhaseId(null)
            return
        }
        onUpdatePhase(phase.id, { name: editName.trim() })
        setEditingPhaseId(null)
    }

    // 为折叠状态的里程碑 header 添加 droppable 区域
    const { setNodeRef: setDroppableRef, isOver: isHeaderOver } = useDroppable({
        id: `phase:${phase.id}:header`,
        data: { phaseId: phase.id },
    })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    }

    return (
        <Collapsible
            open={isOpen}
            onOpenChange={onToggle}
        >
            <div
                ref={setNodeRef}
                style={style}
                className={cn(
                    'rounded-lg overflow-hidden mb-1', // Removed border and bg-background
                    isDragging && 'opacity-50 shadow-lg z-50 relative'
                )}
            >
                {/* Phase Header - Styled like ProjectMilestones */}
                <div
                    ref={setDroppableRef}
                    className={cn(
                        "group flex min-w-0 items-center gap-2 pl-2 pr-0.5 h-10 bg-muted/40 hover:bg-muted/60 transition-colors mx-1 rounded-md sm:gap-4",
                        isHeaderOver && !isOpen && 'bg-primary/10 ring-2 ring-primary/30 ring-inset'
                    )}
                >
                    {/* 1. Drag Handle & Expander */}
                    <div className="flex items-center gap-0 shrink-0">
                        <div
                            {...attributes}
                            {...listeners}
                            className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-foreground transition-colors w-6 h-6 flex items-center justify-center mr-1"
                        >
                            <Milestone className="h-4 w-4 group-hover:hidden" />
                            <GripVertical className="h-4 w-4 hidden group-hover:block" />
                        </div>
                        <CollapsibleTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground p-0 hover:bg-transparent">
                                {isOpen ? (
                                    <ChevronDown className="h-4 w-4" />
                                ) : (
                                    <ChevronRight className="h-4 w-4" />
                                )}
                            </Button>
                        </CollapsibleTrigger>
                    </div>

                    {/* 2. Name */}
                    <div className="flex-1 min-w-0" onClick={(e) => {
                        if (isEditing) e.stopPropagation()
                        else onToggle()
                    }}>
                        {isEditing ? (
                            <div className="flex items-center gap-2 max-w-sm" onClick={(e) => e.stopPropagation()}>
                                <Input
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveName()
                                        if (e.key === 'Escape') {
                                            setEditingPhaseId(null)
                                            setEditName(phase.name)
                                        }
                                        e.stopPropagation()
                                    }}
                                    onBlur={() => {
                                        setEditingPhaseId(null)
                                        setEditName(phase.name)
                                    }}
                                    className="h-7 text-sm"
                                    autoFocus
                                />
                                <Button
                                    size="sm"
                                    className="h-7 px-2"
                                    onClick={handleSaveName}
                                >
                                    保存
                                </Button>
                            </div>
                        ) : (
                            <span className="font-medium text-sm truncate block cursor-pointer select-none" title={phase.name}>
                                {phase.name}
                            </span>
                        )}
                        {/* Mobile date view or subtitle could go here if needed */}
                    </div>



                    {/* Right Side Stats & Actions */}
                    <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-3">
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                            {stats.done}/{stats.total} 任务
                        </span>
                        <div
                            role="button"
                            tabIndex={0}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground transition-colors text-muted-foreground"
                            onClick={(e) => {
                                e.stopPropagation()
                                onCreateTask(phase.id)
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.stopPropagation()
                                    onCreateTask(phase.id)
                                }
                            }}
                            title="新建任务"
                        >
                            <Plus className="h-4 w-4" />
                        </div>

                        {/* More Actions */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={(e) => {
                                    e.stopPropagation()
                                    setEditingPhaseId(phase.id)
                                }}>
                                    <Edit className="h-4 w-4 mr-2" />
                                    编辑
                                </DropdownMenuItem>
                                <ConfirmPopover
                                    title="删除阶段"
                                    description="删除后，该阶段下的任务将移动到收件箱（未分配）。"
                                    onConfirm={() => onDeletePhase(phase.id)}
                                >
                                    <DropdownMenuItem
                                        onSelect={(e) => {
                                            e.preventDefault()
                                        }}
                                        className="text-destructive focus:text-destructive"
                                    >
                                        <Trash2 className="h-4 w-4 mr-2" />
                                        删除
                                    </DropdownMenuItem>
                                </ConfirmPopover>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Phase Tasks */}
                <CollapsibleContent>
                    <DroppableTaskZone
                        id={`phase:${phase.id}`}
                        className="pb-2 min-h-[40px]"
                    >
                        {phase.tasks.length > 0 ? (
                            flattenTasks(phase.tasks).map(({ task, parentTitle, isLastSubtask }) => (
                                <DraggableTaskItem
                                    key={task.id}
                                    task={task}
                                    onRefresh={onRefresh}
                                    onClick={handleTaskClick}
                                    onEdit={handleTaskEdit}
                                    onToggle={handleTaskToggle}
                                    onDelete={handleTaskDelete}
                                    onAskAI={handleAskAI}
                                    parentTitle={parentTitle}
                                    isLastSubtask={isLastSubtask}
                                    members={members}
                                />
                            ))
                        ) : (
                            <div
                                onClick={() => onCreateTask(phase.id)}
                                className="group flex items-center justify-between gap-5 h-10 mx-1 rounded-md border border-dashed border-muted-foreground/30 pl-10 pr-3 text-sm text-muted-foreground hover:bg-muted/50 cursor-pointer transition-colors mt-1"
                            >
                                <div className="flex items-center gap-5">
                                    <Plus className="h-4 w-4" />
                                    <span>新建任务</span>
                                </div>
                                <ShortcutKeycap shortcut="C" />
                            </div>
                        )}
                    </DroppableTaskZone>
                </CollapsibleContent>
            </div>
        </Collapsible>
    )
}

export function PhasedTaskView({
    phases: initialPhases,
    backlog,
    projectId,
    projectName,
    workspaceId,
    members,
    onRefresh,
    onCreateTask,
    onCreateMilestone,
    isFromStarredProjects = false,
}: PhasedTaskViewProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const currentProjectHref = React.useMemo(() => {
        const currentSearch = searchParams.toString()
        return currentSearch ? `/dashboard?${currentSearch}` : '/dashboard'
    }, [searchParams])
    const projectTaskReturnLabel = React.useMemo(() => {
        return [projectName || '项目', '任务'].join(' · ')
    }, [projectName])
    const projectTaskReturnTrail = React.useMemo(() => {
        return buildProjectTaskReturnTrail({
            projectName,
            projectHref: currentProjectHref,
            fromStarred: isFromStarredProjects,
        })
    }, [currentProjectHref, isFromStarredProjects, projectName])
    // 本地状态管理阶段顺序（用于乐观更新）
    const [phases, setPhases] = React.useState(initialPhases)

    // 当 props 变化时同步状态
    React.useEffect(() => {
        setPhases(initialPhases)
    }, [initialPhases])

    const touchedPhaseIdsRef = React.useRef<Set<string>>(new Set())

    // 监听 AI 创建里程碑事件
    React.useEffect(() => {
        const handleCreateMilestone = (e: CustomEvent<{ projectId?: string }>) => {
            if (!e.detail?.projectId || e.detail.projectId === projectId) {
                // 确保 onCreateMilestone 存在才开启编辑模式
                if (onCreateMilestone) {
                    setIsCreatingMilestone(true)
                    // 等待 DOM 更新后聚焦
                    setTimeout(() => {
                        milestoneInputRef.current?.focus()
                    }, 50)
                }
            }
        }
        window.addEventListener('ai-create-milestone', handleCreateMilestone as EventListener)
        return () => {
            window.removeEventListener('ai-create-milestone', handleCreateMilestone as EventListener)
        }
    }, [projectId, onCreateMilestone])

    const [openPhases, setOpenPhases] = React.useState<Set<string>>(() =>
        getDefaultOpenPhaseIds(initialPhases)
    )

    React.useEffect(() => {
        setOpenPhases(prev => {
            const next = new Set<string>()
            const existingPhaseIds = new Set(initialPhases.map(phase => phase.id))

            initialPhases.forEach(phase => {
                if (prev.has(phase.id)) {
                    next.add(phase.id)
                    return
                }

                if (!touchedPhaseIdsRef.current.has(phase.id) && phase.tasks.length > 0) {
                    next.add(phase.id)
                }
            })

            // 清理已删除的里程碑，避免保留失效状态
            touchedPhaseIdsRef.current.forEach(phaseId => {
                if (!existingPhaseIds.has(phaseId)) {
                    touchedPhaseIdsRef.current.delete(phaseId)
                }
            })

            return next
        })
    }, [initialPhases])

    // 任务详情对话框状态
    const [selectedTask] = React.useState<TaskWithSubtasks | null>(null)
    const [isDetailOpen, setIsDetailOpen] = React.useState(false)

    // 添加已有任务对话框状态
    const [addExistingTaskOpen, setAddExistingTaskOpen] = React.useState(false)
    const [targetPhaseId, setTargetPhaseId] = React.useState<string | null>(null)
    const [editingPhaseId, setEditingPhaseId] = React.useState<string | null>(null)

    // 新建里程碑输入状态
    const [isCreatingMilestone, setIsCreatingMilestone] = React.useState(false)
    const [newMilestoneName, setNewMilestoneName] = React.useState('')
    const milestoneInputRef = React.useRef<HTMLInputElement>(null)

    // 子任务展开状态（未使用但保留以备将来使用）
    const [isBacklogOpen, setIsBacklogOpen] = React.useState(true)

    // 当前拖拽的任务
    const [activeTask, setActiveTask] = React.useState<TaskWithSubtasks | null>(null)

    // 拖拽传感器
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    )

    // 自定义碰撞检测：当拖拽任务时，优先检测 phase droppable 区域（包括 header）
    const customCollisionDetection: CollisionDetection = React.useCallback((args) => {
        // 检查是否正在拖拽任务
        const activeId = String(args.active.id)
        const isDraggingTask = activeId.startsWith('task:')

        if (isDraggingTask) {
            // 对于任务拖拽，使用 pointerWithin 来检测鼠标是否在 droppable 区域内
            const pointerCollisions = pointerWithin(args)

            // 过滤出 phase 相关的 droppable 区域（包括 header 和内容区域）
            const phaseCollisions = pointerCollisions.filter(collision =>
                String(collision.id).startsWith('phase:')
            )

            if (phaseCollisions.length > 0) {
                // 优先返回 header 区域（用于折叠状态）
                const headerCollision = phaseCollisions.find(c =>
                    String(c.id).endsWith(':header')
                )
                if (headerCollision) {
                    return [headerCollision]
                }
                return phaseCollisions
            }

            // 如果 pointerWithin 没有检测到，尝试使用 rectIntersection
            const rectCollisions = rectIntersection(args)
            const phaseRectCollisions = rectCollisions.filter(collision =>
                String(collision.id).startsWith('phase:')
            )
            if (phaseRectCollisions.length > 0) {
                const headerCollision = phaseRectCollisions.find(c =>
                    String(c.id).endsWith(':header')
                )
                if (headerCollision) {
                    return [headerCollision]
                }
                return phaseRectCollisions
            }

            return pointerCollisions
        }

        // 对于里程碑排序，使用 closestCenter
        return closestCenter(args)
    }, [])

    // 获取所有可添加到里程碑的任务（backlog 中的根任务）
    const availableTasksForPhase = React.useMemo(() => {
        return backlog.filter(t => !t.parentId)  // 只显示根任务
    }, [backlog])

    // 处理添加已有任务到里程碑
    const handleAddExistingTask = async (taskId: string) => {
        if (!targetPhaseId) return
        const result = await updateTask(taskId, { phaseId: targetPhaseId })
        if (result.success) {
            setAddExistingTaskOpen(false)
            setTargetPhaseId(null)
            onRefresh()
        }
    }

    // 打开添加已有任务对话框
    const openAddExistingTaskDialog = (phaseId: string) => {
        setTargetPhaseId(phaseId)
        setAddExistingTaskOpen(true)
    }

    const togglePhase = (phaseId: string) => {
        touchedPhaseIdsRef.current.add(phaseId)
        setOpenPhases(prev => {
            const next = new Set(prev)
            if (next.has(phaseId)) {
                next.delete(phaseId)
            } else {
                next.add(phaseId)
            }
            return next
        })
    }

    const getTaskStats = (tasks: TaskWithSubtasks[]) => {
        // 统计所有任务（包括子任务）
        let total = 0
        let done = 0
        tasks.forEach(t => {
            total++
            if (t.status === 'DONE') done++
            // 统计子任务
            if (t.subtasks) {
                t.subtasks.forEach(sub => {
                    total++
                    if (sub.status === 'DONE') done++
                })
            }
        })
        return { total, done, percentage: total > 0 ? Math.round((done / total) * 100) : 0 }
    }

    // 展平任务列表：根任务 + 子任务并列显示
    const flattenTasks = (tasks: TaskWithSubtasks[]): { task: TaskWithSubtasks; parentTitle?: string; isLastSubtask?: boolean }[] => {
        const result: { task: TaskWithSubtasks; parentTitle?: string; isLastSubtask?: boolean }[] = []
        tasks.forEach(task => {
            result.push({ task })
            if (task.subtasks && task.subtasks.length > 0) {
                task.subtasks.forEach((subtask, index) => {
                    const isLast = index === task.subtasks.length - 1
                    result.push({
                        task: subtask as TaskWithSubtasks,
                        parentTitle: task.title,
                        isLastSubtask: isLast
                    })
                })
            }
        })
        return result
    }

    // 处理任务点击编辑 - 导航到任务详情页
    const handleTaskClick = (task: TaskWithSubtasks) => {
        router.push(buildTaskDetailUrl({
            taskId: task.id,
            returnTrail: projectTaskReturnTrail,
            returnLabel: projectTaskReturnLabel,
            returnHref: currentProjectHref,
            source: 'project',
            sourceProjectId: projectId,
            sourceProjectName: projectName || '项目',
            sourceTab: 'tasks',
            fromStarred: isFromStarredProjects,
        }))
    }

    // 处理任务编辑（从右键菜单触发）- 导航到任务详情页
    const handleTaskEdit = (task: TaskWithSubtasks) => {
        router.push(buildTaskDetailUrl({
            taskId: task.id,
            returnTrail: projectTaskReturnTrail,
            returnLabel: projectTaskReturnLabel,
            returnHref: currentProjectHref,
            source: 'project',
            sourceProjectId: projectId,
            sourceProjectName: projectName || '项目',
            sourceTab: 'tasks',
            fromStarred: isFromStarredProjects,
        }))
    }

    // 处理任务状态切换
    const handleTaskToggle = async (taskId: string, currentStatus: string) => {
        const newStatus = currentStatus === 'DONE' ? 'TODO' : 'DONE'
        await updateTaskStatus(taskId, newStatus)
        onRefresh()
    }

    // 处理任务删除
    const handleTaskDelete = async (taskId: string) => {
        await deleteTask(taskId)
        onRefresh()
    }

    // 处理 AI 请求
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const handleAskAI = (prompt: string) => {
        triggerAiMessage(prompt)
    }

    // 处理拖拽开始
    const handleDragStart = (event: DragStartEvent) => {
        const activeId = String(event.active.id)
        if (activeId.startsWith('task:')) {
            const taskId = activeId.replace('task:', '')
            // 从 phases 或 backlog 中找到任务
            let foundTask: TaskWithSubtasks | null = null
            for (const phase of phases) {
                foundTask = phase.tasks.find(t => t.id === taskId) || null
                if (foundTask) break
            }
            if (!foundTask) {
                foundTask = backlog.find(t => t.id === taskId) || null
            }
            setActiveTask(foundTask)
        }
    }

    const handleDragEnd = async (event: DragEndEvent) => {
        setActiveTask(null) // 重置拖拽状态
        const { active, over } = event

        if (!over) return

        const activeId = String(active.id)
        const overId = String(over.id)

        // 处理任务拖拽到里程碑区域（包括 header 和内容区域）
        if (activeId.startsWith('task:') && overId.startsWith('phase:')) {
            const taskId = activeId.replace('task:', '')
            // 处理 phase:${id}:header 和 phase:${id} 两种格式
            let targetPhaseId = overId.replace('phase:', '')
            if (targetPhaseId.endsWith(':header')) {
                targetPhaseId = targetPhaseId.replace(':header', '')
            }

            // 获取新的 phaseId（backlog 表示 null）
            const newPhaseId = targetPhaseId === 'backlog' ? null : targetPhaseId

            // 找到任务当前所在的 phaseId
            let currentPhaseId: string | null = null
            for (const phase of phases) {
                if (phase.tasks.some(t => t.id === taskId)) {
                    currentPhaseId = phase.id
                    break
                }
            }
            // 如果在 backlog 中
            if (currentPhaseId === null && backlog.some(t => t.id === taskId)) {
                currentPhaseId = null
            }

            // 如果目标和当前相同，不需要更新
            if (newPhaseId === currentPhaseId) return

            // 更新任务的 phaseId
            const result = await updateTask(taskId, { phaseId: newPhaseId })
            if (result.success) {
                onRefresh()
            } else {
                toast.error(result.message || '移动任务失败')
            }
            return
        }

        // 处理里程碑排序（原有逻辑）
        if (active.id !== over.id) {
            const oldIndex = phases.findIndex((p) => p.id === active.id)
            const newIndex = phases.findIndex((p) => p.id === over.id)

            if (oldIndex !== -1 && newIndex !== -1) {
                // 乐观更新 UI
                const newPhases = arrayMove(phases, oldIndex, newIndex)
                setPhases(newPhases)

                // 保存到数据库
                const result = await reorderProjectPhases(
                    projectId,
                    newPhases.map((p) => p.id)
                )

                if (!result.success) {
                    // 如果失败，恢复原来的顺序
                    setPhases(initialPhases)
                    toast.error(result.message || '调整顺序失败')
                } else {
                    onRefresh()
                }
            }
        }
    }

    const handleUpdatePhase = async (phaseId: string, data: { name?: string; status?: string }) => {
        try {
            const result = await updateProjectPhase(phaseId, data)
            if (result.success) {
                onRefresh()
            } else {
                toast.error(result.message || '更新阶段失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '更新阶段失败')
        }
    }

    const handleDeletePhase = async (phaseId: string) => {
        try {
            const result = await deleteProjectPhase(phaseId)
            if (result.success) {
                onRefresh()
            } else {
                toast.error(result.message || '删除阶段失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除阶段失败')
        }
    }

    return (
        <>
            <div className="space-y-3">
                {/* Phases with drag and drop */}
                <DndContext
                    sensors={sensors}
                    collisionDetection={customCollisionDetection}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                >
                    <SortableContext
                        items={phases.map((p) => p.id)}
                        strategy={verticalListSortingStrategy}
                    >
                        {phases.map((phase) => {
                            const stats = getTaskStats(phase.tasks)
                            const isOpen = openPhases.has(phase.id)

                            return (
                                <SortablePhase
                                    key={phase.id}
                                    phase={phase}
                                    isOpen={isOpen}
                                    onToggle={() => togglePhase(phase.id)}
                                    stats={stats}
                                    onCreateTask={onCreateTask}
                                    openAddExistingTaskDialog={openAddExistingTaskDialog}
                                    availableTasksForPhase={availableTasksForPhase}
                                    flattenTasks={flattenTasks}
                                    onRefresh={onRefresh}
                                    handleTaskClick={handleTaskClick}
                                    handleTaskEdit={handleTaskEdit}
                                    handleTaskToggle={handleTaskToggle}
                                    handleTaskDelete={handleTaskDelete}
                                    handleAskAI={handleAskAI}
                                    onUpdatePhase={handleUpdatePhase}
                                    onDeletePhase={handleDeletePhase}
                                    members={members}
                                    editingPhaseId={editingPhaseId}
                                    setEditingPhaseId={setEditingPhaseId}
                                />
                            )
                        })}
                    </SortableContext>

                    {/* 新建阶段按钮/输入框 */}
                    {onCreateMilestone && (
                        isCreatingMilestone ? (
                            <div className="flex items-center gap-2 h-10 mx-1 rounded-md border border-primary/50 bg-background pl-4 pr-2">
                                <Milestone className="h-4 w-4 text-muted-foreground" />
                                <Input
                                    ref={milestoneInputRef}
                                    value={newMilestoneName}
                                    onChange={(e) => setNewMilestoneName(e.target.value)}
                                    onKeyDown={async (e) => {
                                        if (e.key === 'Enter' && newMilestoneName.trim()) {
                                            await onCreateMilestone(newMilestoneName.trim())
                                            setNewMilestoneName('')
                                            setIsCreatingMilestone(false)
                                        }
                                        if (e.key === 'Escape') {
                                            setNewMilestoneName('')
                                            setIsCreatingMilestone(false)
                                        }
                                    }}
                                    onBlur={() => {
                                        if (!newMilestoneName.trim()) {
                                            setIsCreatingMilestone(false)
                                        }
                                    }}
                                    placeholder="输入阶段名称..."
                                    className="h-7 border-0 shadow-none focus-visible:ring-0 px-0 text-sm"
                                    autoFocus
                                />
                                <Button
                                    size="sm"
                                    className="h-7 px-2"
                                    disabled={!newMilestoneName.trim()}
                                    onClick={async () => {
                                        if (newMilestoneName.trim()) {
                                            await onCreateMilestone(newMilestoneName.trim())
                                            setNewMilestoneName('')
                                            setIsCreatingMilestone(false)
                                        }
                                    }}
                                >
                                    创建
                                </Button>
                            </div>
                        ) : (
                            <div
                                onClick={() => setIsCreatingMilestone(true)}
                                className="group flex min-w-0 items-center gap-2 h-10 mx-1 rounded-md border border-dashed border-muted-foreground/30 pl-4 pr-3 text-sm text-muted-foreground hover:bg-muted/50 cursor-pointer transition-colors"
                            >
                                <Plus className="h-4 w-4" />
                                <span>新建阶段</span>
                            </div>
                        )
                    )}

                    {/* Backlog Section - 始终显示 */}
                    <Collapsible
                        open={isBacklogOpen}
                        onOpenChange={setIsBacklogOpen}
                    >
                        <div className="rounded-lg overflow-hidden mb-1">
                            <div className="group flex min-w-0 items-center gap-2 pl-2 pr-0.5 h-10 bg-muted/40 hover:bg-muted/60 transition-colors mx-1 rounded-md sm:gap-4">
                                {/* 1. Icon & Toggle */}
                                <div className="flex items-center gap-0 shrink-0">
                                    <div className="text-muted-foreground/40 w-6 h-6 flex items-center justify-center mr-1">
                                        <Inbox className="h-4 w-4" />
                                    </div>
                                    <CollapsibleTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground p-0 hover:bg-transparent">
                                            {isBacklogOpen ? (
                                                <ChevronDown className="h-4 w-4" />
                                            ) : (
                                                <ChevronRight className="h-4 w-4" />
                                            )}
                                        </Button>
                                    </CollapsibleTrigger>
                                </div>

                                {/* 2. Name */}
                                <div className="flex-1 min-w-0" onClick={() => setIsBacklogOpen(!isBacklogOpen)}>
                                    <span className="font-medium text-sm text-muted-foreground truncate block cursor-pointer select-none">
                                        未分配任务
                                    </span>
                                </div>

                                {/* 3. Right Stats */}
                                <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-3">
                                    <span className="hidden text-xs text-muted-foreground sm:inline">
                                        {backlog.length} 个任务
                                    </span>
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground transition-colors text-muted-foreground"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            onCreateTask(null)
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.stopPropagation()
                                                onCreateTask(null)
                                            }
                                        }}
                                    >
                                        <Plus className="h-4 w-4" />
                                    </div>
                                    <div className="w-7" />
                                </div>
                            </div>

                            <CollapsibleContent>
                                <DroppableTaskZone
                                    id="phase:backlog"
                                    className="pb-2 min-h-[40px]"
                                >
                                    {backlog.length > 0 ? (
                                        flattenTasks(backlog).map(({ task, parentTitle, isLastSubtask }) => (
                                            <DraggableTaskItem
                                                key={task.id}
                                                task={task}
                                                onRefresh={onRefresh}
                                                onClick={handleTaskClick}
                                                onEdit={handleTaskEdit}
                                                onToggle={handleTaskToggle}
                                                onDelete={handleTaskDelete}
                                                onAskAI={handleAskAI}
                                                parentTitle={parentTitle}
                                                isLastSubtask={isLastSubtask}
                                                members={members}
                                            />
                                        ))
                                    ) : (
                                        <div
                                            onClick={() => onCreateTask(null)}
                                            className="group flex items-center justify-between gap-5 h-10 mx-1 rounded-md border border-dashed border-muted-foreground/30 pl-10 pr-3 text-sm text-muted-foreground hover:bg-muted/50 cursor-pointer transition-colors mt-1"
                                        >
                                            <div className="flex items-center gap-5">
                                                <Plus className="h-4 w-4" />
                                                <span>新建任务</span>
                                            </div>
                                            <ShortcutKeycap shortcut="C" />
                                        </div>
                                    )}
                                </DroppableTaskZone>
                            </CollapsibleContent>
                        </div>
                    </Collapsible>

                    {/* 拖拽预览层 */}
                    <DragOverlay>
                        {activeTask ? (
                            <div className="bg-background border rounded-lg shadow-lg px-3 py-2 text-sm">
                                {activeTask.title}
                            </div>
                        ) : null}
                    </DragOverlay>
                </DndContext>
            </div >

            {/* 任务详情对话框 */}
            < TaskDetailDialog
                task={selectedTask}
                open={isDetailOpen}
                onOpenChange={setIsDetailOpen}
                onUpdate={onRefresh}
                workspaceId={workspaceId}
                phases={phases.map(p => ({ id: p.id, name: p.name, status: p.status }))}
            />

            {/* 添加已有任务对话框 */}
            < Dialog open={addExistingTaskOpen} onOpenChange={setAddExistingTaskOpen} >
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>添加已有任务到阶段</DialogTitle>
                    </DialogHeader>
                    <ScrollArea className="max-h-[400px] pr-4">
                        <div className="space-y-2">
                            {availableTasksForPhase.length > 0 ? (
                                availableTasksForPhase.map((task) => (
                                    <div
                                        key={task.id}
                                        onClick={() => handleAddExistingTask(task.id)}
                                        className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                                    >
                                        <Checkbox
                                            checked={false}
                                            className="pointer-events-none"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium truncate">{task.title}</p>
                                            {task.dueDate && (
                                                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                                                    <CalendarIcon className="h-3 w-3" />
                                                    {new Date(task.dueDate).toLocaleDateString('zh-CN')}
                                                </p>
                                            )}
                                        </div>
                                        {task.subtasks && task.subtasks.length > 0 && (
                                            <Badge variant="secondary" className="text-xs">
                                                {task.subtasks.length} 子任务
                                            </Badge>
                                        )}
                                    </div>
                                ))
                            ) : (
                                <div className="text-center py-8 text-sm text-muted-foreground">
                                    <Inbox className="h-8 w-8 mx-auto mb-2 opacity-50" />
                                    <p>没有可添加的任务</p>
                                    <p className="text-xs mt-1">所有任务都已分配到阶段</p>
                                </div>
                            )}
                        </div>
                    </ScrollArea>
                </DialogContent>
            </Dialog >
        </>
    )
}

// 可拖拽的任务项包装组件
function DraggableTaskItem({
    task,
    onRefresh,
    onClick,
    onEdit,
    onToggle,
    onDelete,
    onAskAI,
    parentTitle,
    isLastSubtask,
    members,
}: {
    task: TaskWithSubtasks
    onRefresh: () => void
    onClick?: (task: TaskWithSubtasks) => void
    onEdit?: (task: TaskWithSubtasks) => void
    onToggle?: (taskId: string, currentStatus: string) => void
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    parentTitle?: string
    isLastSubtask?: boolean
    members: Member[]
}) {
    // 只有根任务（没有 parentTitle）才可以拖拽
    const isRootTask = !parentTitle
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        isDragging,
    } = useDraggable({
        id: `task:${task.id}`,
        disabled: !isRootTask,
        data: { task },
    })

    const style = transform ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        zIndex: isDragging ? 999 : undefined,
    } : undefined

    return (
        <div ref={setNodeRef} style={style}>
            <TaskItemSimple
                task={task}
                onRefresh={onRefresh}
                onClick={onClick}
                onEdit={onEdit}
                onToggle={onToggle}
                onDelete={onDelete}
                onAskAI={onAskAI}
                parentTitle={parentTitle}
                isLastSubtask={isLastSubtask}
                members={members}
                dragHandleProps={isRootTask ? { ...attributes, ...listeners } : undefined}
                isDragging={isDragging}
            />
        </div>
    )
}

// 简单任务项组件 - styled to match LinearTaskList
function TaskItemSimple({
    task,
    onRefresh,
    onClick,
    onEdit,
    onToggle,
    onDelete,
    onAskAI,
    parentTitle,
    isLastSubtask,
    members,
    dragHandleProps,
    isDragging,
}: {
    task: TaskWithSubtasks
    onRefresh: () => void
    onClick?: (task: TaskWithSubtasks) => void
    onEdit?: (task: TaskWithSubtasks) => void
    onToggle?: (taskId: string, currentStatus: string) => void
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    parentTitle?: string  // 父任务标题（子任务时显示）
    isLastSubtask?: boolean
    members: Member[]
    dragHandleProps?: React.HTMLAttributes<HTMLDivElement>
    isDragging?: boolean
}) {
    const isDone = task.status === 'DONE'
    const priorityConfig = PRIORITY_CONFIG[task.priority]
    const PriorityIcon = priorityConfig.icon
    const assignee = findAssignedMember(members, task) ?? undefined
    const isSubtask = !!parentTitle
    const rowRef = React.useRef<HTMLDivElement>(null)
    const [rowWidth, setRowWidth] = React.useState(0)
    const [overflowOpen, setOverflowOpen] = React.useState(false)

    React.useLayoutEffect(() => {
        if (!rowRef.current) return

        const observer = new ResizeObserver(([entry]) => {
            setRowWidth(entry.contentRect.width)
        })

        observer.observe(rowRef.current)
        return () => observer.disconnect()
    }, [])

    const showCode = rowWidth === 0 || rowWidth >= 460
    const showDate = rowWidth === 0 || rowWidth >= 620
    const showAssignee = rowWidth === 0 || rowWidth >= 560
    const dateColumnWidth = rowWidth >= 980 ? 220 : rowWidth >= 820 ? 180 : 140
    const hasOverflowMeta =
        (!showCode) ||
        (!showDate) ||
        (!showAssignee)

    const handleStatusChange = async (newStatus: TaskStatus) => {
        if (onToggle) {
            // Note: onToggle currently expects (taskId, currentStatus) to toggle between DONE/TODO
            // We might want to update it to support specific status, but for now we can adapt or just use it for toggling
            // If onToggle is used for optimistic UI, we should probably update PhaseTaskView logic to support arbitrary status.
            // For now, let's use the direct updateTaskStatus if onToggle is not strictly required to be a toggle.
            // But PhasedTaskView's handleTaskToggle is a simple toggler.
            // Let's call update directly here if we want full status support, OR adapt logic.
            // Since we are changing the UI to a full selector, direct update is better.
            await updateTaskStatus(task.id, newStatus)
            onRefresh()
        } else {
            await updateTaskStatus(task.id, newStatus)
            onRefresh()
        }
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div
                    ref={rowRef}
                    onClick={() => onClick?.(task)}
                    className={cn(
                        'group relative mx-1 flex min-w-0 items-center gap-1.5 pr-0.5 h-10',
                        'hover:bg-muted/50 cursor-pointer transition-colors text-sm',
                        isDone && 'opacity-60 bg-muted/10',
                        isDragging && 'opacity-50 shadow-lg bg-background',
                        isSubtask ? 'pl-10' : 'pl-2',
                        'sm:gap-2'
                    )}
                >

                    {/* 拖动手柄 - 只对根任务显示，hover时才可见 */}
                    {!parentTitle && dragHandleProps ? (
                        <div
                            {...dragHandleProps}
                            className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-foreground transition-colors touch-none opacity-0 group-hover:opacity-100 pl-1"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <GripVertical className="h-4 w-4" />
                        </div>
                    ) : (
                        // 子任务：连线
                        <>
                            <div className="absolute left-[46px] top-0 bottom-0 w-0">
                                <div className={cn("absolute left-0 top-0 w-px bg-muted-foreground/30", isLastSubtask ? "h-1/2" : "h-full")} />
                                <div className="absolute left-0 top-1/2 w-[24px] h-px bg-muted-foreground/30" />
                            </div>
                            <div className="w-4" />
                        </>
                    )}

                    {/* 优先级图标 - 移动到最左侧 */}
                    {task.priority !== 'NONE' && (
                        <PriorityIcon
                            className="h-4 w-4 shrink-0 ml-1"
                            style={{ color: priorityConfig.color }}
                        />
                    )}

                    {/* 状态切换器 */}
                    <div onClick={(e) => e.stopPropagation()} className={cn('shrink-0', task.priority === 'NONE' ? 'ml-1' : '')}>
                        <StatusToggle status={task.status as TaskStatus} onChange={handleStatusChange} />
                    </div>

                    {/* 任务编号 */}
                    {showCode && (
                        <span className="shrink-0 text-xs text-muted-foreground font-mono w-12 hidden sm:inline-block">
                            {formatTaskCode(task.number)}
                        </span>
                    )}

                    {/* 标题 */}
                    <div className="min-w-0 flex-1">
                        <span
                            className="block truncate font-medium text-foreground/90"
                            title={task.title}
                        >
                            {task.title}
                        </span>
                    </div>

                    {/* 指派人 (可交互) */}
                    {showAssignee && (
                        <div className="hidden shrink-0 w-7 justify-center sm:flex" onClick={(e) => e.stopPropagation()}>
                            <AssigneeAvatarSelector
                                taskId={task.id}
                                assignee={assignee}
                                members={members}
                                onUpdate={onRefresh}
                            />
                        </div>
                    )}

                    {/* 日期范围选择 (可交互) */}
                    {showDate && (
                        <div
                            className="min-w-0 shrink sm:-ml-1 md:-ml-2"
                            style={{ width: dateColumnWidth }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <DateTimeRangePicker
                                value={{
                                    start: task.startTime ? new Date(task.startTime) : null,
                                    end: task.endTime ? new Date(task.endTime) : null,
                                }}
                                onChange={async ({ start, end }) => {
                                    await updateTask(task.id, { startTime: start, endTime: end })
                                    onRefresh()
                                }}
                                showTime
                                requireEndAfterStart
                                minEndOffsetMs={60_000}
                                deferOnChange
                                buttonVariant="ghost"
                                buttonSize="sm"
                                buttonClassName={cn(
                                    "h-7 w-full justify-start border-transparent bg-transparent pl-1.5 pr-[5px] text-xs shadow-none hover:bg-muted/50 font-normal gap-1 sm:pl-2 sm:gap-1.5",
                                    (!task.startTime && !task.endTime) && "text-muted-foreground/30 hover:text-muted-foreground",
                                    (task.endTime && new Date(task.endTime) < new Date() && !isDone) && "text-red-500 hover:text-red-600"
                                )}
                                placeholder="- -"
                                startLabel="开始"
                                endLabel="结束"
                                display="singleLine"
                            />
                        </div>
                    )}

                    {/* More Menu (Hover) - Moved to far right */}
                    <Popover open={overflowOpen} onOpenChange={setOverflowOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className={cn(
                                    "ml-0.5 h-7 w-7 shrink-0 transition-opacity",
                                    hasOverflowMeta ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                                )}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-72 p-3" onClick={(e) => e.stopPropagation()}>
                            <div className="space-y-3">
                                {!showCode && (
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-muted-foreground">任务编号</span>
                                        <span className="font-mono text-foreground">{formatTaskCode(task.number)}</span>
                                    </div>
                                )}

                                {!showAssignee && (
                                    <div className="flex items-center justify-between gap-3 text-sm">
                                        <span className="shrink-0 text-muted-foreground">负责人</span>
                                        <div className="flex min-w-0 items-center gap-2">
                                            <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                                                <AssigneeAvatarSelector
                                                    taskId={task.id}
                                                    assignee={assignee}
                                                    members={members}
                                                    onUpdate={onRefresh}
                                                />
                                            </div>
                                            <span className="truncate">
                                                {assignee?.name || assignee?.email || '未指派'}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {!showDate && (
                                    <div onClick={(e) => e.stopPropagation()}>
                                            <DateTimeRangePicker
                                                value={{
                                                    start: task.startTime ? new Date(task.startTime) : null,
                                                    end: task.endTime ? new Date(task.endTime) : null,
                                                }}
                                                onChange={async ({ start, end }) => {
                                                    await updateTask(task.id, { startTime: start, endTime: end })
                                                    onRefresh()
                                                }}
                                                showTime
                                                requireEndAfterStart
                                                minEndOffsetMs={60_000}
                                                deferOnChange
                                                buttonVariant="outline"
                                                buttonSize="sm"
                                                buttonClassName={cn(
                                                    "h-8 w-full justify-start text-xs font-normal",
                                                    (task.endTime && new Date(task.endTime) < new Date() && !isDone) && "text-red-500 hover:text-red-600"
                                                )}
                                                placeholder="未设置时间"
                                                startLabel="开始"
                                                endLabel="结束"
                                                display="singleLine"
                                            />
                                    </div>
                                )}

                                <div className={cn("space-y-1", hasOverflowMeta && "border-t pt-2")}>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 w-full justify-start px-2 text-sm"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            setOverflowOpen(false)
                                            onEdit?.(task)
                                        }}
                                    >
                                        <Pencil className="mr-2 h-4 w-4" />
                                        编辑
                                    </Button>
                                    <ConfirmPopover
                                        title="删除任务"
                                        description="确定要删除这个任务吗？此操作无法撤销。"
                                        onConfirm={() => onDelete?.(task.id)}
                                    >
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-full justify-start px-2 text-sm text-destructive hover:text-destructive"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            删除
                                        </Button>
                                    </ConfirmPopover>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                {/* 编辑操作 */}
                <ContextMenuItem onClick={() => onEdit?.(task)}>
                    <Pencil className="mr-2 h-4 w-4" />
                    编辑任务
                </ContextMenuItem>

                {/* 状态操作 */}
                <ContextMenuSeparator />
                {['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED'].filter(s => s !== 'ARCHIVED').map(status => (
                    <ContextMenuItem
                        key={status}
                        onClick={() => handleStatusChange(status as TaskStatus)}
                        disabled={task.status === status}
                    >
                        {React.createElement(STATUS_CONFIG[status as TaskStatus].icon, {
                            className: 'mr-2 h-4 w-4',
                            style: { color: STATUS_CONFIG[status as TaskStatus].color }
                        })}
                        {STATUS_CONFIG[status as TaskStatus].label}
                    </ContextMenuItem>
                ))}

                <ContextMenuSeparator />

                {/* AI 操作 */}
                <ContextMenuItem
                    onClick={() => onAskAI?.(`帮我把任务"${task.title}"拆解成可执行的子任务`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    让 AI 拆解此任务
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* 危险操作 */}
                <ConfirmPopover
                    title="删除任务"
                    description="确定要删除这个任务吗？此操作无法撤销。"
                    onConfirm={() => onDelete?.(task.id)}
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
    )
}

function AssigneeAvatarSelector({
    taskId,
    assignee,
    members,
    onUpdate
}: {
    taskId: string
    assignee?: Member
    members: Member[]
    onUpdate: () => void
}) {
    const [open, setOpen] = React.useState(false)
    const [search, setSearch] = React.useState('')

    const filteredMembers = members.filter(m =>
        m.name?.toLowerCase().includes(search.toLowerCase()) ||
        m.email.toLowerCase().includes(search.toLowerCase())
    )

    const handleSelect = async (assigneeId: string | null) => {
        setOpen(false)
        await updateTask(taskId, { assigneeId })
        onUpdate()
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <div
                    className={cn(
                        "shrink-0 cursor-pointer rounded-full transition-shadow hover:shadow-sm",
                        !assignee && "h-5 w-5 rounded-full border border-dashed border-muted-foreground/30 flex items-center justify-center hover:bg-muted"
                    )}
                    role="button"
                    tabIndex={0}
                >
                    {assignee ? (
                        <Avatar className="h-5 w-5">
                            <AvatarImage src={assignee.avatarUrl || undefined} />
                            <AvatarFallback className="text-[10px]">
                                {getAvatarInitials(assignee.name)}
                            </AvatarFallback>
                        </Avatar>
                    ) : (
                        <User className="h-2.5 w-2.5 text-muted-foreground/50" />
                    )}
                </div>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-1" align="end" side="bottom">
                <div className="px-2 pb-2 pt-1">
                    <Input
                        placeholder="搜索成员..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-8 text-xs"
                        autoFocus
                    />
                </div>

                {assignee && (
                    <button
                        onClick={() => handleSelect(null)}
                        className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent transition-colors mb-1"
                    >
                        <X className="h-3 w-3" />
                        <span>取消指派</span>
                    </button>
                )}

                <div className="max-h-48 overflow-y-auto">
                    {filteredMembers.map((member) => (
                        <button
                            key={member.id}
                            onClick={() => handleSelect(member.id)}
                            className={cn(
                                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-xs',
                                'hover:bg-accent transition-colors',
                                assignee?.id === member.id && 'bg-accent'
                            )}
                        >
                            <Avatar className="h-5 w-5">
                                <AvatarImage src={member.avatarUrl || undefined} />
                                <AvatarFallback className="text-[10px]">
                                    {getAvatarInitials(member.name)}
                                </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 text-left truncate">
                                <div className="truncate">{member.name || member.email}</div>
                            </div>
                        </button>
                    ))}
                    {filteredMembers.length === 0 && (
                        <div className="px-2 py-2 text-center text-xs text-muted-foreground">
                            未找到成员
                        </div>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    )
}
