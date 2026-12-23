'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check, MoreHorizontal, Trash2, Edit, GripVertical, Milestone } from 'lucide-react'
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from '@dnd-kit/core'
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
    updateProjectPhase,
    deleteProjectPhase,
    getProjectPhases,
    reorderProjectPhases,
} from '@/app/actions/project'
import { eventBus } from '@/lib/realtime/event-bus'
import { RealtimeEventType } from '@/lib/realtime/types'

interface PhaseData {
    id: string
    name: string
    order: number
    status: string
    startDate: Date | null
    endDate: Date | null
    _count?: {
        tasks: number
    }
    completedTasks?: number
    totalTasks?: number
}

interface ProjectMilestonesProps {
    projectId: string
    className?: string
    isProjectOwner?: boolean
    onActivityChange?: () => void
}



// 可排序的阶段项组件
interface SortablePhaseItemProps {
    phase: PhaseData
    editingId: string | null
    editName: string
    setEditName: (name: string) => void
    setEditingId: (id: string | null) => void
    onUpdatePhase: (phaseId: string, data: { name?: string; status?: string }) => void
    onDeletePhase: (phaseId: string) => void
    onStartEdit: (phase: PhaseData) => void
    onPhaseClick: () => void
    canEdit: boolean
}

function getPhaseProgress(phase: PhaseData) {
    const total = Math.max(phase.totalTasks || 0, 0)
    const completed = Math.min(Math.max(phase.completedTasks || 0, 0), total)
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0

    return {
        total,
        completed,
        percentage,
        isComplete: total > 0 && percentage === 100,
    }
}

function SortablePhaseItem({
    phase,
    editingId,
    editName,
    setEditName,
    setEditingId,
    onUpdatePhase,
    onDeletePhase,
    onStartEdit,
    onPhaseClick,
    canEdit,
}: SortablePhaseItemProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: phase.id })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    }
    const progress = getPhaseProgress(phase)
    const showProgressFill = progress.total > 0 && !progress.isComplete

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={cn(
                'group relative my-0.5 overflow-hidden rounded-md bg-background transition-colors hover:bg-muted/50',
                isDragging && 'opacity-50 shadow-lg z-50 relative'
            )}
            title={progress.total > 0 ? `已完成 ${progress.completed}/${progress.total}` : undefined}
        >
            {showProgressFill && (
                <div
                    className="pointer-events-none absolute inset-y-0.5 left-0 rounded-md bg-gradient-to-r from-slate-200/34 via-blue-200/26 to-indigo-300/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-[1px] transition-[width] duration-300 ease-out dark:from-slate-400/16 dark:via-blue-400/14 dark:to-indigo-400/12"
                    style={{ width: `${progress.percentage}%` }}
                />
            )}

            <div className="relative z-10 flex items-center gap-4 px-2 py-2">
                {/* 1. 拖动手柄/阶段图标 */}
                <div
                    {...attributes}
                    {...listeners}
                    className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-foreground transition-colors shrink-0 w-4 h-4"
                >
                    {progress.isComplete ? (
                        <Check className="h-4 w-4 group-hover:hidden" />
                    ) : (
                        <Milestone className="h-4 w-4 group-hover:hidden" />
                    )}
                    <GripVertical className="h-4 w-4 hidden group-hover:block" />
                </div>

                {/* 2. 阶段名称 */}
                <div className="flex-1 min-w-0" onPointerDown={editingId === phase.id ? (e) => e.stopPropagation() : undefined}>
                    {editingId === phase.id ? (
                        <div className="flex gap-2 max-w-sm">
                            <Input
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        onUpdatePhase(phase.id, { name: editName })
                                    }
                                    if (e.key === 'Escape') {
                                        setEditingId(null)
                                        setEditName('')
                                    }
                                }}
                                onBlur={() => onUpdatePhase(phase.id, { name: editName })}
                                autoFocus
                                className="h-7 text-sm"
                            />
                            <Button
                                size="sm"
                                className="h-7 px-2"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => onUpdatePhase(phase.id, { name: editName })}
                            >
                                保存
                            </Button>
                        </div>
                    ) : (
                        <span
                            className="font-medium text-sm truncate block cursor-pointer hover:underline"
                            title={phase.name}
                            onClick={onPhaseClick}
                        >
                            {phase.name}
                        </span>
                    )}
                </div>

                {/* 4. 进度统计 */}
                <div
                    className="shrink-0 text-right"
                    aria-label={`已完成 ${progress.completed}/${progress.total}，进度 ${progress.percentage}%`}
                >
                    <span className="text-xs text-muted-foreground">
                        {progress.percentage}%
                    </span>
                    <span className="ml-2 text-xs text-muted-foreground/80">
                        {progress.completed}/{progress.total}
                    </span>
                </div>

                {/* 6. 更多 Button - 仅项目负责人可见 */}
                {canEdit && (
                    <div className="w-8 shrink-0 flex justify-end">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity"
                                    onPointerDown={(e) => e.stopPropagation()}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => onStartEdit(phase)}>
                                    <Edit className="h-4 w-4 mr-2" />
                                    编辑
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onClick={() => onDeletePhase(phase.id)}
                                    className="text-destructive"
                                >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    删除
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                )}
            </div>
        </div>
    )
}

export function ProjectMilestones({ projectId, className, isProjectOwner = false, onActivityChange }: ProjectMilestonesProps) {
    const [phases, setPhases] = React.useState<PhaseData[]>([])
    const [loading, setLoading] = React.useState(true)
    const [editingId, setEditingId] = React.useState<string | null>(null)
    const [editName, setEditName] = React.useState('')
    const latestLoadRef = React.useRef(0)
    const hasLoadedRef = React.useRef(false)

    const router = useRouter()
    const searchParams = useSearchParams()

    const handlePhaseClick = () => {
        const params = new URLSearchParams(searchParams.toString())
        params.set('tab', 'tasks')
        router.push(`${window.location.pathname}?${params.toString()}`)
    }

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

    const loadPhases = React.useCallback(async () => {
        const loadId = latestLoadRef.current + 1
        latestLoadRef.current = loadId
        if (!hasLoadedRef.current) {
            setLoading(true)
        }
        try {
            const result = await getProjectPhases(projectId)
            if (latestLoadRef.current !== loadId) return

            setPhases(result)
            hasLoadedRef.current = true
        } finally {
            if (latestLoadRef.current === loadId) {
                setLoading(false)
            }
        }
    }, [projectId])

    React.useEffect(() => {
        loadPhases()
    }, [projectId, loadPhases])

    // 监听 AI 工具触发的项目刷新事件（尽早设置监听器）
    React.useEffect(() => {
        const handleRefresh = (event: Event) => {
            const customEvent = event as CustomEvent<{ projectId?: string }>

            // 只刷新当前项目
            if (!customEvent.detail?.projectId || customEvent.detail.projectId === projectId) {
                loadPhases()
            }
        }

        window.addEventListener('ai-refresh-project', handleRefresh)

        return () => {
            window.removeEventListener('ai-refresh-project', handleRefresh)
        }
    }, [projectId, loadPhases])

    // 订阅里程碑相关的实时事件
    React.useEffect(() => {
        const unsubscribe = eventBus.subscribeMultiple(
            [
                RealtimeEventType.PROJECT_UPDATED,
                RealtimeEventType.PHASE_CREATED,
                RealtimeEventType.PHASE_UPDATED,
                RealtimeEventType.PHASE_DELETED,
                RealtimeEventType.PHASE_REORDERED,
                RealtimeEventType.TASK_CREATED,
                RealtimeEventType.TASK_UPDATED,
                RealtimeEventType.TASK_DELETED,
                RealtimeEventType.TASK_STATUS_CHANGED,
            ],
            (event) => {
                // 只处理当前项目的事件
                const payload = event.payload as { projectId?: string }
                if (payload.projectId === projectId) {
                    // 静默刷新数据，不显示提示
                    loadPhases()
                }
            },
            { projectId }  // 移除 ignoreSelf，让自己的操作也能触发刷新
        )

        return () => {
            unsubscribe()
        }
    }, [projectId, loadPhases])

    const handleUpdatePhase = async (phaseId: string, data: { name?: string; status?: string }) => {
        const result = await updateProjectPhase(phaseId, data)
        if (result.success) {
            setEditingId(null)
            setEditName('')
            await loadPhases()
            onActivityChange?.()
        } else {
            toast.error(result.message || '更新阶段失败')
        }
    }

    const handleDeletePhase = async (phaseId: string) => {
        if (!confirm('删除这个阶段吗？阶段下的任务将移至收件箱')) return

        const result = await deleteProjectPhase(phaseId)
        if (result.success) {
            await loadPhases()
            onActivityChange?.()
        } else {
            toast.error(result.message || '删除阶段失败')
        }
    }

    const startEdit = (phase: PhaseData) => {
        setEditingId(phase.id)
        setEditName(phase.name)
    }

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event

        if (over && active.id !== over.id) {
            const oldIndex = phases.findIndex((p) => p.id === active.id)
            const newIndex = phases.findIndex((p) => p.id === over.id)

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
                await loadPhases()
                toast.error(result.message || '调整顺序失败')
            } else {
                onActivityChange?.()
            }
        }
    }

    if (loading) {
        return (
            <div className={cn('p-4', className)}>
                <div className="animate-pulse space-y-3">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-16 bg-muted rounded-lg" />
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className={cn('space-y-0.5', className)}>
            {/* 阶段列表 */}
            {phases.length > 0 && (
                <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                >
                    <SortableContext
                        items={phases.map((p) => p.id)}
                        strategy={verticalListSortingStrategy}
                    >
                        <div>
                            {phases.map((phase) => (
                                <SortablePhaseItem
                                    key={phase.id}
                                    phase={phase}
                                    editingId={editingId}
                                    editName={editName}
                                    setEditName={setEditName}
                                    setEditingId={setEditingId}
                                    onUpdatePhase={handleUpdatePhase}
                                    onDeletePhase={handleDeletePhase}
                                    onStartEdit={startEdit}
                                    onPhaseClick={handlePhaseClick}
                                    canEdit={isProjectOwner}
                                />
                            ))}
                        </div>
                    </SortableContext>
                </DndContext>
            )}

            {/* 空状态提示 - 成员视角 */}
            {phases.length === 0 && !isProjectOwner && (
                <div className="h-10 flex items-center justify-center text-sm text-muted-foreground bg-muted/50 rounded-md">
                    项目负责人暂未新建阶段
                </div>
            )}
        </div>
    )
}
