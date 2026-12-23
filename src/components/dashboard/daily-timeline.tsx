"use client"

import * as React from "react"
import { useSearchParams, useRouter } from "next/navigation"
import {
    DndContext,
    DragOverlay,
    useDraggable,
    useDroppable,
    closestCenter,
    pointerWithin,
    DragStartEvent,
    DragMoveEvent,
    DragEndEvent,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core"
import { Check, Plus, ChevronDown, ChevronLeft, ChevronRight, GripVertical, Clock, Bell, Columns2, X, Sparkles, Trash2, Pencil, ListTodo, Calendar as CalendarIcon, Palmtree } from "lucide-react"
import { format } from "date-fns"
import { zhCN } from "date-fns/locale"
import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import { updateTaskTime, type MyTask } from "@/app/actions/dashboard"
import { createTask, updateTask, deleteTask, updateTaskStatus } from "@/app/actions/task"
import { getWorkspaceCalendarDays, type WorkspaceCalendarDayItem } from "@/app/actions/rhythm"
import { useUIStore } from "@/stores/ui-store"
import { StatusToggle, TaskFormDialog, type TaskFormData, type Member } from "@/components/task"
import type { CalendarDayType, TaskStatus, TaskPriority } from "@prisma/client"
import type { PhaseData } from "@/components/task/phase-selector"
import { useSession } from 'next-auth/react'
import { buildTaskDetailUrl } from "@/lib/navigation/task-detail"
import { getTaskScheduleInterval, shouldDisplayTaskInAllDayRow } from "@/lib/task-schedule"
import { formatMonthDayWithChineseWeekday } from "@/lib/chinese-weekday"
// 移除 TaskCreationPopover 导入

// 时间常量
const HOUR_HEIGHT = 60 // 每小时的像素高度
const TIME_SLOT_MINUTES = 15 // 时间槽的分钟数（15分钟一格）
const DEFAULT_DURATION_MINUTES = 30 // 默认任务时长
const QUARTER_HEIGHT = HOUR_HEIGHT / 4 // 每15分钟的像素高度
const TIMELINE_PADDING_TOP = 16 // pt-4 = 16px

// 时间段颜色
const PROJECT_COLOR_POOL = [
    "#EF4444", // Red-500
    "#F97316", // Orange-500
    "#F59E0B", // Amber-500
    "#84CC16", // Lime-500
    "#10B981", // Emerald-500
    "#06B6D4", // Cyan-500
    "#3B82F6", // Blue-500
    "#8B5CF6", // Violet-500
    "#D946EF", // Fuchsia-500
    "#F43F5E", // Rose-500
]

const PERSONAL_TASK_COLOR = '#6366F1' // Indigo-500

// 已完成任务颜色
const COMPLETED_TASK_COLOR = "bg-gray-100 dark:bg-white/5 border-gray-300 dark:border-white/10 text-gray-500 dark:text-gray-400"
const COMPLETED_TASK_COLOR_HEX = "#6B7280" // Gray-500

interface TimelineTask extends MyTask {
    color?: string
    // 用于并排布局
    column?: number
    totalColumns?: number
    isRestDay?: boolean
    restDayDate?: Date
    restDayType?: CalendarDayType
    restDayDetail?: string | null
}

interface DailyTimelineProps {
    tasks: MyTask[]
    inboxTasks: MyTask[]
    completedTasks: MyTask[]
    selectedDate: Date
    onTaskUpdate?: (taskId: string, startTime: Date, endTime: Date) => void
    onTaskComplete?: (taskId: string, newStatus: TaskStatus) => void
    onTaskCreate?: (task: MyTask) => void
    showTodoPanel?: boolean
    /** 工具栏额外操作按钮（渲染在双日视图按钮右侧） */
    toolbarActions?: React.ReactNode
    /** 是否为列表视图模式 */
    isListView?: boolean
    /** 可选的项目列表，用于待安排任务筛选 */
    projects?: { id: string; name: string; color: string }[]
    /** 待办面板文案，默认“待安排任务” */
    todoPanelLabel?: string
    /** 触发全量数据刷新 */
    onRefresh?: () => void
    /** 当前选中的项目ID，用于新建任务时自动关联 */
    selectedProjectId?: string | null
    /** 当前工作区ID */
    workspaceId?: string
    /** 日期变更回调 */
    onDateChange?: (date: Date) => void
    /** 任务表单所需的成员列表 */
    members?: Member[]
    /** 任务表单动态加载里程碑 */
    onPhasesLoad?: (projectId: string) => Promise<PhaseData[]>
    /** 任务详情页返回来源标签 */
    taskDetailReturnLabel?: string
    /** 任务详情页返回地址兜底 */
    taskDetailReturnHref?: string
}

// 将像素位置转换为时间（对齐到15分钟）
function pixelToTime(y: number, baseDate: Date): Date {
    const totalMinutes = Math.floor(y / HOUR_HEIGHT * 60)
    const snappedMinutes = Math.round(totalMinutes / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES
    const hours = Math.floor(snappedMinutes / 60)
    const minutes = snappedMinutes % 60

    const time = new Date(baseDate)
    time.setHours(Math.min(23, Math.max(0, hours)), Math.min(59, minutes), 0, 0)
    return time
}

// 将时间转换为像素位置
function timeToPixel(time: Date): number {
    const hours = time.getHours()
    const minutes = time.getMinutes()
    return (hours + minutes / 60) * HOUR_HEIGHT
}

// 对齐到15分钟格子
function snapToQuarter(y: number): number {
    return Math.round(y / QUARTER_HEIGHT) * QUARTER_HEIGHT
}

function snapToQuarterStart(y: number): number {
    return Math.floor(y / QUARTER_HEIGHT) * QUARTER_HEIGHT
}

// 格式化时间显示
function formatTime(date: Date): string {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function formatRestDayDate(date: Date) {
    return format(date, 'M月d日 EEEE', { locale: zhCN })
}

function getRestDayTypeLabel(dayType: CalendarDayType | undefined) {
    switch (dayType) {
        case 'HOLIDAY':
            return '节假日'
        case 'OPTIONAL_REST':
            return '主动休息日'
        default:
            return '休息日'
    }
}

function isCustomRestDay(record: WorkspaceCalendarDayItem) {
    return record.dayType === 'HOLIDAY' || record.dayType === 'OPTIONAL_REST'
}

function buildRestDayTask(record: WorkspaceCalendarDayItem, workspaceId: string): TimelineTask {
    const date = new Date(record.date)
    return {
        id: `workspace-rest-day-${record.id}`,
        number: 0,
        title: '休息日',
        description: record.note,
        status: 'TODO',
        priority: 'NONE',
        dueDate: date,
        startTime: date,
        endTime: date,
        reminderTime: null,
        isAllDay: true,
        createdAt: date,
        updatedAt: date,
        projectId: null,
        workspaceId,
        assigneeId: null,
        assignedAiEmployeeId: null,
        creatorId: null,
        parentId: null,
        weeklyPlanIds: [],
        weeklyPlans: [],
        assignee: null,
        parent: null,
        project: null,
        isRestDay: true,
        restDayDate: date,
        restDayType: record.dayType,
        restDayDetail: record.note,
    }
}

function isPointerLikeEvent(
    event: Event | React.SyntheticEvent | undefined | null
): event is MouseEvent | PointerEvent {
    return Boolean(
        event &&
        'clientX' in event &&
        'clientY' in event &&
        typeof event.clientX === 'number' &&
        typeof event.clientY === 'number'
    )
}

// 计算重叠任务的列布局（只影响重叠的任务，不重叠的任务保持全宽）
function calculateTaskColumns(tasks: TimelineTask[]): TimelineTask[] {
    if (tasks.length === 0) return []

    // 按开始时间排序
    const sorted = [...tasks].sort((a, b) => {
        const aStart = a.startTime ? new Date(a.startTime).getTime() : 0
        const bStart = b.startTime ? new Date(b.startTime).getTime() : 0
        return aStart - bStart
    })

    // 找出重叠组
    const groups: TimelineTask[][] = []
    let currentGroup: TimelineTask[] = []
    let groupEnd = 0

    sorted.forEach(task => {
        const taskStart = task.startTime ? new Date(task.startTime).getTime() : 0
        const taskEnd = task.endTime ? new Date(task.endTime).getTime() : taskStart + DEFAULT_DURATION_MINUTES * 60 * 1000

        if (currentGroup.length === 0) {
            // 开始新组
            currentGroup.push(task)
            groupEnd = taskEnd
        } else if (taskStart < groupEnd) {
            // 与当前组重叠，加入当前组
            currentGroup.push(task)
            groupEnd = Math.max(groupEnd, taskEnd)
        } else {
            // 不重叠，保存当前组，开始新组
            groups.push(currentGroup)
            currentGroup = [task]
            groupEnd = taskEnd
        }
    })

    // 保存最后一组
    if (currentGroup.length > 0) {
        groups.push(currentGroup)
    }

    // 为每个组分配列
    const result: TimelineTask[] = []

    groups.forEach(group => {
        if (group.length === 1) {
            // 单个任务，不需要分列
            result.push({ ...group[0], column: 0, totalColumns: 1 })
        } else {
            // 多个任务重叠，分配列
            const columns: TimelineTask[][] = []

            group.forEach(task => {
                const taskStart = task.startTime ? new Date(task.startTime).getTime() : 0
                const taskEnd = task.endTime ? new Date(task.endTime).getTime() : taskStart + DEFAULT_DURATION_MINUTES * 60 * 1000

                // 找到第一个不冲突的列
                let placed = false
                for (let col = 0; col < columns.length; col++) {
                    const canPlace = columns[col].every(existingTask => {
                        const existStart = existingTask.startTime ? new Date(existingTask.startTime).getTime() : 0
                        const existEnd = existingTask.endTime ? new Date(existingTask.endTime).getTime() : existStart + DEFAULT_DURATION_MINUTES * 60 * 1000
                        return taskEnd <= existStart || taskStart >= existEnd
                    })

                    if (canPlace) {
                        columns[col].push({ ...task, column: col })
                        placed = true
                        break
                    }
                }

                if (!placed) {
                    columns.push([{ ...task, column: columns.length }])
                }
            })

            // 更新该组的总列数
            const totalColumns = columns.length
            columns.forEach(col => {
                col.forEach(task => {
                    result.push({ ...task, totalColumns })
                })
            })
        }
    })

    return result
}

// 可拖拽的待办任务
function DraggableInboxTask({
    task,
    color,
    onToggle,
    isHighlighted,
    onDelete,
    onAskAI,
    onEdit,
    onOpenTask,
}: {
    task: MyTask
    color: string
    onToggle: (taskId: string, currentStatus: string) => void
    isHighlighted?: boolean
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    onEdit?: (task: MyTask) => void
    onOpenTask?: (task: MyTask) => void
}) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
        id: `inbox-${task.id}`,
        data: { task, type: 'inbox' }
    })
    const [toggling, setToggling] = React.useState(false)

    const style = transform ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
    } : undefined

    const isCompleted = task.status === 'DONE'

    // 默认样式类
    // border-l-4: 左侧粗边框
    // text-foreground: 默认文字颜色（深灰）
    const defaultClasses = isCompleted ? "" : "border-l-4 text-foreground"

    const handleToggle = async (e: React.MouseEvent) => {
        // 阻止事件冒泡，防止触发拖拽点击
        e.stopPropagation()
        // 此处不需要 preventDefault，否则 checkbox 无法交互
        setToggling(true)
        await onToggle(task.id, task.status)
        setToggling(false)
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div
                    ref={setNodeRef}
                    style={{
                        ...style,
                        backgroundColor: isCompleted ? undefined : `${color}15`, // Hex + Alpha
                        borderLeftColor: isCompleted ? undefined : color,
                    }}
                    {...attributes}
                    {...listeners}
                    onDoubleClick={() => onOpenTask?.(task)}
                    className={cn(
                        "group flex items-center gap-1.5 px-2 py-1 rounded-lg", // py-1.5 -> py-1, gap-2 -> gap-1.5
                        "transition-all duration-200 cursor-grab active:cursor-grabbing",
                        defaultClasses,
                        isCompleted ? COMPLETED_TASK_COLOR : undefined,
                        isDragging && "opacity-50 shadow-lg",
                        toggling && "opacity-60",
                        isHighlighted && "ring-2 ring-primary ring-offset-2 animate-pulse"
                    )}
                >
                    {/* 重新实现 Button 逻辑以注入颜色 */}
                    <ColorCheckbox
                        color={color}
                        isCompleted={isCompleted}
                        toggling={toggling}
                        onToggle={handleToggle}
                    />

                    {/* 内容 */}
                    <div className="flex-1 min-w-0">
                        <div className={cn(
                            "text-xs font-medium truncate", // text-sm -> text-xs
                            isCompleted && "line-through opacity-60"
                        )}>{task.title}</div>
                        {task.project && (
                            <div className="text-[10px] opacity-70 truncate">{task.project.name}</div>
                        )}
                    </div>
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                {/* 编辑操作 */}
                <ContextMenuItem onClick={() => onEdit?.(task)}>
                    <Pencil className="mr-2 h-4 w-4" />
                    编辑任务
                </ContextMenuItem>

                {/* 状态操作 */}
                <ContextMenuItem onClick={() => onToggle(task.id, task.status)}>
                    <Check className="mr-2 h-4 w-4" />
                    {isCompleted ? '标记为未完成' : '标记为完成'}
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* AI 操作 */}
                <ContextMenuItem
                    onClick={() => onAskAI?.(`帮我把任务"${task.title}"拆解成可执行的子任务`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    让 AI 拆解此任务
                </ContextMenuItem>
                <ContextMenuItem
                    onClick={() => onAskAI?.(`关于任务"${task.title}"，有什么建议？`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    询问 AI 建议
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* 危险操作 */}
                <ContextMenuItem
                    onClick={() => onDelete?.(task.id)}
                    className="text-destructive focus:text-destructive"
                >
                    <Trash2 className="mr-2 h-4 w-4" />
                    删除任务
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}

// 辅助组件：带颜色的 Checkbox
function ColorCheckbox({
    color,
    isCompleted,
    toggling,
    onToggle
}: {
    color: string
    isCompleted: boolean
    toggling: boolean
    onToggle: (e: React.MouseEvent) => void
}) {
    return (
        <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onToggle}
            disabled={toggling}
            className={cn(
                "flex-shrink-0 w-3 h-3 rounded-full border transition-colors", // w-4 h-4 -> w-3 h-3, border-2 -> border
                "flex items-center justify-center hover:bg-black/10",
                (toggling || isCompleted) && "bg-current border-current"
            )}
            style={{
                borderColor: isCompleted ? undefined : color,
                color: isCompleted ? undefined : '#fff' // Check icon color
            }}
        >
            {(toggling || isCompleted) && <Check className="w-2 h-2" />}
        </button>
    )
}

// 时间轴上的任务块（支持并排显示）
function TimelineTaskBlock({
    task,
    startY,
    height,
    color,
    column = 0,
    totalColumns = 1,
    onResizeStart,
    onToggle,
    isHighlighted,
    onDelete,
    onAskAI,
    onEdit,
    onOpenTask,
}: {
    task: TimelineTask
    startY: number
    height: number
    color: string
    column?: number
    totalColumns?: number
    onResizeStart: (taskId: string, edge: 'top' | 'bottom', startY: number) => void
    onToggle: (taskId: string, currentStatus: string) => void
    isHighlighted?: boolean
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    onEdit?: (task: TimelineTask) => void
    onOpenTask?: (task: TimelineTask) => void
}) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
        id: `timeline-${task.id}`,
        data: { task, type: 'timeline', startY }
    })
    const [toggling, setToggling] = React.useState(false)
    const isCompleted = task.status === 'DONE'

    // 计算并排布局的宽度和位置
    const widthPercent = 100 / totalColumns
    const leftPercent = column * widthPercent
    const gap = 2 // 像素间隙

    // 拖拽时不应用 transform，让 DragOverlay 处理视觉反馈
    const style: React.CSSProperties = {
        top: startY,
        height: Math.max(QUARTER_HEIGHT, height),
        left: `calc(${leftPercent}% + ${gap}px)`,
        width: `calc(${widthPercent}% - ${gap * 2}px)`,
        // 动态颜色
        backgroundColor: isCompleted ? undefined : `${color}20`, // 12% opacity
        borderLeftColor: isCompleted ? undefined : color,
    }

    const handleToggle = async (e: React.MouseEvent) => {
        e.stopPropagation()
        setToggling(true)
        await onToggle(task.id, task.status)
        setToggling(false)
    }

    const handleResizeMouseDown = (e: React.MouseEvent, edge: 'top' | 'bottom') => {
        e.stopPropagation()
        e.preventDefault()
        onResizeStart(task.id, edge, startY)
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div
                    ref={setNodeRef}
                    style={style}
                    data-task-id={task.id}
                    onDoubleClick={() => onOpenTask?.(task)}
                    className={cn(
                        "absolute rounded-lg border-l-4 px-2 py-1",
                        "cursor-grab active:cursor-grabbing group",
                        "transition-shadow hover:shadow-md",
                        isCompleted ? COMPLETED_TASK_COLOR : "text-foreground", // 移除之前的 color 类
                        isDragging && "opacity-0", // 拖拽时隐藏原始元素
                        toggling && "opacity-60",
                        isHighlighted && "ring-2 ring-primary ring-offset-2 z-10 animate-pulse"
                    )}
                >
                    {/* 调整大小手柄 - 顶部 */}
                    <div
                        className="absolute top-0 left-0 right-0 h-2 cursor-ns-resize hover:bg-black/10 rounded-t"
                        onMouseDown={(e) => handleResizeMouseDown(e, 'top')}
                    />

                    {/* 内容 */}
                    <div {...attributes} {...listeners} className="flex items-start gap-1 h-full overflow-hidden">
                        {/* 勾选框 */}
                        <button
                            onClick={handleToggle}
                            disabled={toggling}
                            className={cn(
                                "flex-shrink-0 w-3 h-3 mt-0.5 rounded-full border border-current",
                                "flex items-center justify-center",
                                "hover:bg-current/20 transition-colors",
                                (toggling || isCompleted) && "bg-current"
                            )}
                        >
                            {(toggling || isCompleted) && <Check className="w-2 h-2 text-white" />}
                        </button>

                        <div className="flex-1 min-w-0">
                            <div className={cn(
                                "text-xs font-medium truncate",
                                isCompleted && "line-through"
                            )}>
                                {task.title}
                                {task.project && (
                                    <span className="ml-1 opacity-70">· {task.project.name}</span>
                                )}
                                {task.reminderTime && (
                                    <Bell className="inline-block ml-1 h-3 w-3 opacity-70" />
                                )}
                            </div>
                            {height > 40 && task.startTime && task.endTime && (
                                <div className="text-[10px] opacity-70">
                                    {formatTime(new Date(task.startTime))} - {formatTime(new Date(task.endTime))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 调整大小手柄 - 底部 */}
                    <div
                        className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize hover:bg-black/10 rounded-b"
                        onMouseDown={(e) => handleResizeMouseDown(e, 'bottom')}
                    />
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                {/* 编辑操作 */}
                <ContextMenuItem onClick={() => onEdit?.(task)}>
                    <Pencil className="mr-2 h-4 w-4" />
                    编辑任务
                </ContextMenuItem>

                {/* 状态操作 */}
                <ContextMenuItem onClick={() => onToggle(task.id, task.status)}>
                    <Check className="mr-2 h-4 w-4" />
                    {isCompleted ? '标记为未完成' : '标记为完成'}
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* AI 操作 */}
                <ContextMenuItem
                    onClick={() => onAskAI?.(`帮我把任务"${task.title}"拆解成可执行的子任务`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    让 AI 拆解此任务
                </ContextMenuItem>
                <ContextMenuItem
                    onClick={() => onAskAI?.(`关于任务"${task.title}"，有什么建议？`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    询问 AI 建议
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* 危险操作 */}
                <ContextMenuItem
                    onClick={() => onDelete?.(task.id)}
                    className="text-destructive focus:text-destructive"
                >
                    <Trash2 className="mr-2 h-4 w-4" />
                    删除任务
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}

// 当前时间指示线
function CurrentTimeLine({ selectedDate }: { selectedDate: Date }) {
    const [now, setNow] = React.useState(new Date())

    React.useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000) // 每分钟更新
        return () => clearInterval(timer)
    }, [])

    // 只在当天显示
    if (now.toDateString() !== selectedDate.toDateString()) {
        return null
    }

    const top = timeToPixel(now)

    return (
        <div
            className="absolute left-0 right-0 z-20 pointer-events-none"
            style={{ top }}
        >
            <div className="flex items-center">
                <div className="w-2 h-2 rounded-full bg-red-500" />
                <div className="flex-1 h-0.5 bg-red-500" />
            </div>
        </div>
    )
}

// 日期头部显示
// 日期头部显示
function DateHeader({
    selectedDate,
    onDateChange,
    isDualView = false,
    onToggleDualView,
    extraActions
}: {
    selectedDate: Date
    onDateChange?: (date: Date) => void
    isDualView?: boolean
    onToggleDualView?: () => void
    extraActions?: React.ReactNode
}) {
    const handleRelativeDateChange = React.useCallback((offset: number) => {
        if (!onDateChange) return

        const nextDate = new Date(selectedDate)
        nextDate.setDate(nextDate.getDate() + offset)
        onDateChange(nextDate)
    }, [onDateChange, selectedDate])

    const dateNavigationButtons = onDateChange ? (
        <div className="flex items-center">
            <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                onClick={() => handleRelativeDateChange(-1)}
                title="前一天"
                aria-label="切换到前一天"
            >
                <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                onClick={() => handleRelativeDateChange(1)}
                title="后一天"
                aria-label="切换到后一天"
            >
                <ChevronRight className="h-4 w-4" />
            </Button>
        </div>
    ) : null

    const renderDateDisplay = (date: Date) => (
        <Popover>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    className={cn(
                        "h-auto py-1.5 px-3 hover:bg-muted/50 font-normal",
                        !onDateChange && "pointer-events-none"
                    )}
                >
                    <div className="flex items-center gap-2">
                        <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                        <span className={cn(
                            "text-[13px] text-foreground",
                            date.toDateString() === new Date().toDateString() && "font-medium"
                        )}>
                            {formatMonthDayWithChineseWeekday(date)}
                        </span>
                    </div>
                </Button>
            </PopoverTrigger>
            {onDateChange && (
                <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                        selected={date}
                        onSelect={(newDate) => {
                            if (newDate) {
                                onDateChange(newDate)
                            }
                        }}
                    />
                </PopoverContent>
            )}
        </Popover>
    )

    if (isDualView) {
        const nextDate = new Date(selectedDate)
        nextDate.setDate(nextDate.getDate() + 1)

        return (
            <div className="flex h-10 border-b border-border/40 shrink-0">
                {/* 第一个日期 - 左侧面板 */}
                <div className="flex-1 flex items-center border-r border-border/20 px-2">
                    <div className="flex items-center gap-1">
                        {renderDateDisplay(selectedDate)}
                        {dateNavigationButtons}
                    </div>
                </div>

                {/* 第二个日期 - 右侧面板 */}
                <div className="flex-1 flex items-center px-2">
                    {renderDateDisplay(nextDate)}

                    {/* 工具栏按钮组 - 放在右侧面板的最右边 */}
                    <div className="flex items-center gap-1 ml-auto">
                        {onToggleDualView && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={onToggleDualView}
                                title="切换到单日视图"
                            >
                                <Columns2 className="h-4 w-4 text-primary" />
                            </Button>
                        )}
                        {extraActions}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="flex h-10 items-center justify-between border-b border-border/40 shrink-0 px-2">
            {/* 单日视图 */}
            <div className="flex items-center gap-1">
                {renderDateDisplay(selectedDate)}
                {dateNavigationButtons}
            </div>

            {/* 工具栏按钮组 */}
            <div className="flex items-center gap-1">
                {onToggleDualView && (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={onToggleDualView}
                        title="切换到双日视图"
                    >
                        <Columns2 className="h-4 w-4" />
                    </Button>
                )}
                {extraActions}
            </div>
        </div>
    )
}



function AllDayTaskCard({
    task,
    color,
    onOpenTask,
    onStatusChange,
}: {
    task: TimelineTask
    color: string
    onOpenTask?: (task: TimelineTask) => void
    onStatusChange?: (taskId: string, status: TaskStatus) => void
}) {
    const isCompleted = task.status === 'DONE'
    const isRestDay = Boolean(task.isRestDay)
    const cardColor = isRestDay ? '#0F766E' : color

    return (
        <div
            onClick={() => {
                if (isRestDay) {
                    onOpenTask?.(task)
                }
            }}
            onDoubleClick={() => {
                if (!isRestDay) {
                    onOpenTask?.(task)
                }
            }}
            className={cn(
                "flex h-5 min-w-0 items-center gap-1.5 rounded-lg border-l-4 px-2 text-xs font-medium transition-shadow",
                onOpenTask && "cursor-pointer hover:shadow-sm"
            )}
            style={isCompleted ? {
                backgroundColor: `${COMPLETED_TASK_COLOR_HEX}1F`,
                borderLeftColor: COMPLETED_TASK_COLOR_HEX,
            } : {
                backgroundColor: `${cardColor}15`,
                borderLeftColor: cardColor,
            }}
            title={task.title}
        >
            {isRestDay ? (
                <Palmtree className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-300" />
            ) : (
                <StatusToggle
                    status={task.status}
                    onChange={(status) => onStatusChange?.(task.id, status)}
                    className="shrink-0"
                    forceBlack
                />
            )}
            <span className={cn("truncate leading-4 text-foreground", isCompleted && "line-through text-muted-foreground")}>{task.title}</span>
        </div>
    )
}

function AllDayRowPanel({
    tasks,
    colors,
    onOpenTask,
    onStatusChange,
}: {
    tasks: TimelineTask[]
    colors: Map<string, string>
    onOpenTask?: (task: TimelineTask) => void
    onStatusChange?: (taskId: string, status: TaskStatus) => void
}) {
    return (
        <div className="min-w-0 bg-background px-3 py-1">
            <div className="grid grid-cols-4 gap-2">
                {tasks.map((task) => (
                    <AllDayTaskCard
                        key={task.id}
                        task={task}
                        color={colors.get(task.id) || PERSONAL_TASK_COLOR}
                        onOpenTask={onOpenTask}
                        onStatusChange={onStatusChange}
                    />
                ))}
            </div>
        </div>
    )
}

// 全天任务行
function AllDayRow({
    primaryTasks,
    secondaryTasks,
    colors,
    isDualView,
    onOpenTask,
    onStatusChange,
}: {
    primaryTasks: TimelineTask[]
    secondaryTasks?: TimelineTask[]
    colors: Map<string, string>
    isDualView?: boolean
    onOpenTask?: (task: TimelineTask) => void
    onStatusChange?: (taskId: string, status: TaskStatus) => void
}) {
    const hasPrimaryTasks = primaryTasks.length > 0
    const hasSecondaryTasks = (secondaryTasks?.length ?? 0) > 0

    if (!hasPrimaryTasks && !hasSecondaryTasks) {
        return null
    }

    if (isDualView) {
        return (
            <div className="flex border-b border-border/40 bg-background">
                <div className="flex w-12 shrink-0 items-center justify-end pr-2 text-right">
                    <span className="text-[10px] text-muted-foreground">全天</span>
                </div>
                <div className="min-w-0 flex-1 border-r border-border/20">
                    <AllDayRowPanel
                        tasks={primaryTasks}
                        colors={colors}
                        onOpenTask={onOpenTask}
                        onStatusChange={onStatusChange}
                    />
                </div>
                <div className="min-w-0 flex-1">
                    <AllDayRowPanel
                        tasks={secondaryTasks ?? []}
                        colors={colors}
                        onOpenTask={onOpenTask}
                        onStatusChange={onStatusChange}
                    />
                </div>
            </div>
        )
    }

    return (
        <div className="flex border-b border-border/40 bg-background">
            <div className="flex w-12 shrink-0 items-center justify-end pr-2 text-right">
                <span className="text-[10px] text-muted-foreground">全天</span>
            </div>
            <div className="min-w-0 flex-1">
                <AllDayRowPanel
                    tasks={primaryTasks}
                    colors={colors}
                    onOpenTask={onOpenTask}
                    onStatusChange={onStatusChange}
                />
            </div>
        </div>
    )
}

// 列表视图任务卡片
function ListViewTaskCard({
    task,
    color,
    onToggle,
    isHighlighted,
    onDelete,
    onAskAI,
    onEdit,
    onOpenTask,
}: {
    task: TimelineTask
    color: string
    onToggle: (taskId: string, currentStatus: string) => void
    isHighlighted?: boolean
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    onEdit?: (task: TimelineTask) => void
    onOpenTask?: (task: TimelineTask) => void
}) {
    const { setNodeRef, isOver } = useDroppable({
        id: `list-task-${task.id}`,
        data: { task, type: 'list-task' }
    })
    const [toggling, setToggling] = React.useState(false)
    const isCompleted = task.status === 'DONE'

    const handleToggle = async (e: React.MouseEvent) => {
        e.stopPropagation()
        setToggling(true)
        await onToggle(task.id, task.status)
        setToggling(false)
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div
                    ref={setNodeRef}
                    onDoubleClick={() => onOpenTask?.(task)}
                    className={cn(
                        "flex items-center gap-1.5 px-2 py-1 rounded-lg border-l-4 transition-all cursor-pointer",
                        toggling && "opacity-60",
                        isHighlighted && "ring-2 ring-primary ring-offset-2 animate-pulse",
                        isOver && "ring-2 ring-primary/50"
                    )}
                    style={isCompleted ? {
                        backgroundColor: `${COMPLETED_TASK_COLOR_HEX}40`,
                        borderLeftColor: COMPLETED_TASK_COLOR_HEX,
                        color: COMPLETED_TASK_COLOR_HEX
                    } : {
                        backgroundColor: `${color}15`,
                        borderLeftColor: color,
                        color: color
                    }}
                >
                    <button
                        onClick={handleToggle}
                        disabled={toggling}
                        className={cn(
                            "flex-shrink-0 w-3 h-3 rounded-full border border-current",
                            "flex items-center justify-center",
                            "hover:bg-current/20 transition-colors",
                            (toggling || isCompleted) && "bg-current"
                        )}
                    >
                        {(toggling || isCompleted) && <Check className="w-2 h-2 text-white" />}
                    </button>
                    <div className="flex-1 min-w-0">
                        <div className={cn(
                            "text-xs font-medium truncate",
                            isCompleted && "line-through opacity-60"
                        )}>
                            {task.title}
                            {task.project && (
                                <span className="ml-1 opacity-70">· {task.project.name}</span>
                            )}
                            {task.reminderTime && (
                                <Bell className="inline-block ml-1 h-3 w-3 opacity-70" />
                            )}
                        </div>
                    </div>
                    {task.startTime && task.endTime && (
                        <div className="text-[10px] text-muted-foreground shrink-0">
                            {formatTime(new Date(task.startTime))} - {formatTime(new Date(task.endTime))}
                        </div>
                    )}
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                {/* 编辑操作 */}
                <ContextMenuItem onClick={() => onEdit?.(task)}>
                    <Pencil className="mr-2 h-4 w-4" />
                    编辑任务
                </ContextMenuItem>

                {/* 状态操作 */}
                <ContextMenuItem onClick={() => onToggle(task.id, task.status)}>
                    <Check className="mr-2 h-4 w-4" />
                    {isCompleted ? '标记为未完成' : '标记为完成'}
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* AI 操作 */}
                <ContextMenuItem
                    onClick={() => onAskAI?.(`帮我把任务"${task.title}"拆解成可执行的子任务`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    让 AI 拆解此任务
                </ContextMenuItem>
                <ContextMenuItem
                    onClick={() => onAskAI?.(`关于任务"${task.title}"，有什么建议？`)}
                    className="text-violet-600"
                >
                    <Sparkles className="mr-2 h-4 w-4" />
                    询问 AI 建议
                </ContextMenuItem>

                <ContextMenuSeparator />

                {/* 危险操作 */}
                <ContextMenuItem
                    onClick={() => onDelete?.(task.id)}
                    className="text-destructive focus:text-destructive"
                >
                    <Trash2 className="mr-2 h-4 w-4" />
                    删除任务
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}

// 列表视图单天列
function ListViewColumn({
    date,
    tasks,
    colors,
    onToggle,
    highlightedId,
    onDelete,
    onAskAI,
    onEdit,
    onOpenTask,
}: {
    date: Date
    tasks: TimelineTask[]
    colors: Map<string, string>
    onToggle: (taskId: string, currentStatus: string) => void
    highlightedId: string | null
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    onEdit?: (task: TimelineTask) => void
    onOpenTask?: (task: TimelineTask) => void
}) {
    // 底部放置区域
    const { setNodeRef: setBottomRef, isOver: isBottomOver } = useDroppable({
        id: `list-bottom-${date.toISOString().split('T')[0]}`,
        data: { date, type: 'list-bottom' }
    })

    // 筛选当天任务并按开始时间排序
    const dayTasks = React.useMemo(() => {
        return tasks
            .filter(task => {
                if (!task.startTime) return false
                const taskDate = new Date(task.startTime).toDateString()
                return taskDate === date.toDateString()
            })
            .sort((a, b) => {
                const aTime = a.startTime ? new Date(a.startTime).getTime() : 0
                const bTime = b.startTime ? new Date(b.startTime).getTime() : 0
                return aTime - bTime
            })
    }, [tasks, date])

    return (
        <div className="flex-1 flex flex-col p-3 space-y-1.5 min-h-[200px]">
            {dayTasks.map((task) => (
                <ListViewTaskCard
                    key={task.id}
                    task={task}
                    color={colors.get(task.id) || PERSONAL_TASK_COLOR}
                    onToggle={onToggle}
                    isHighlighted={task.id === highlightedId}
                    onDelete={onDelete}
                    onAskAI={onAskAI}
                    onEdit={onEdit}
                    onOpenTask={onOpenTask}
                />
            ))}
            {dayTasks.length === 0 && (
                <div className="text-xs text-muted-foreground text-center py-8">
                    暂无任务
                </div>
            )}
            {/* 底部放置区域 */}
            <div
                ref={setBottomRef}
                className={cn(
                    "flex-1 min-h-[40px] rounded-lg border-2 border-dashed border-transparent transition-colors",
                    isBottomOver && "border-primary/50 bg-primary/5"
                )}
            />
        </div>
    )
}

// 时间轴网格（带15分钟格线）
function TimelineGrid({
    children,
    selectedDate,
    onTimeClick,
}: {
    children: React.ReactNode
    selectedDate: Date
    onTimeClick: (time: Date, position: { x: number; y: number }, isReminder?: boolean) => void
}) {
    const hours = Array.from({ length: 24 }, (_, i) => i)
    const gridRef = React.useRef<HTMLDivElement>(null)
    const [contextMenuPosition, setContextMenuPosition] = React.useState<{ x: number; y: number; time: Date } | null>(null)
    const [hoveredSlotY, setHoveredSlotY] = React.useState<number | null>(null)

    const getSnappedSlotYFromPointer = React.useCallback((clientY: number) => {
        if (!gridRef.current) return null

        const rect = gridRef.current.getBoundingClientRect()
        const rawY = clientY - rect.top + gridRef.current.scrollTop - TIMELINE_PADDING_TOP
        const clampedY = Math.max(0, Math.min(rawY, 24 * HOUR_HEIGHT - QUARTER_HEIGHT))
        return snapToQuarterStart(clampedY)
    }, [])

    const getSnappedTimeFromPointer = React.useCallback((clientY: number) => {
        const snappedY = getSnappedSlotYFromPointer(clientY)
        if (snappedY === null) return null

        return pixelToTime(snappedY, selectedDate)
    }, [getSnappedSlotYFromPointer, selectedDate])

    const handleMouseMove = React.useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('[data-task-id]')) {
            setHoveredSlotY(null)
            return
        }

        setHoveredSlotY(getSnappedSlotYFromPointer(e.clientY))
    }, [getSnappedSlotYFromPointer])

    // 双击新建任务
    const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!gridRef.current) return
        // 只处理直接点击网格背景的情况（不是点击任务卡片）
        if (e.target !== gridRef.current && !(e.target as HTMLElement).classList.contains('timeline-bg')) return

        const time = getSnappedTimeFromPointer(e.clientY)
        if (!time) return
        // 传递鼠标点击位置（相对于视口）
        onTimeClick(time, { x: e.clientX, y: e.clientY }, false)
    }

    // 右键菜单
    const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!gridRef.current) return
        // 只处理直接点击网格背景的情况（不是点击任务卡片）
        if (e.target !== gridRef.current && !(e.target as HTMLElement).classList.contains('timeline-bg')) return

        e.preventDefault()
        const time = getSnappedTimeFromPointer(e.clientY)
        if (!time) return
        setContextMenuPosition({ x: e.clientX, y: e.clientY, time })
    }

    // 点击新建任务
    const handleCreateTask = () => {
        if (contextMenuPosition) {
            onTimeClick(contextMenuPosition.time, { x: contextMenuPosition.x, y: contextMenuPosition.y }, false)
            setContextMenuPosition(null)
        }
    }

    // 点击创建提醒（自动开启提醒选项）
    const handleCreateReminder = () => {
        if (contextMenuPosition) {
            onTimeClick(contextMenuPosition.time, { x: contextMenuPosition.x, y: contextMenuPosition.y }, true)
            setContextMenuPosition(null)
        }
    }

    // 关闭菜单
    React.useEffect(() => {
        if (!contextMenuPosition) return
        const handleClick = () => setContextMenuPosition(null)
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setContextMenuPosition(null)
        }
        // 延迟添加事件，避免立即触发关闭
        const timer = setTimeout(() => {
            document.addEventListener('click', handleClick)
            document.addEventListener('keydown', handleKeyDown)
        }, 50)
        return () => {
            clearTimeout(timer)
            document.removeEventListener('click', handleClick)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [contextMenuPosition])

    return (
        <>
            <div
                ref={gridRef}
                className="relative timeline-bg pt-4 pb-6"
                style={{ height: 24 * HOUR_HEIGHT + 40 }} /* 额外高度用于顶部和底部padding */
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoveredSlotY(null)}
                onDoubleClick={handleDoubleClick}
                onContextMenu={handleContextMenu}
            >
                {hoveredSlotY !== null && (
                    <div
                        className="pointer-events-none absolute left-14 right-0 rounded-sm bg-muted/50 transition-opacity duration-100"
                        style={{
                            top: TIMELINE_PADDING_TOP + hoveredSlotY,
                            height: QUARTER_HEIGHT,
                        }}
                    />
                )}
                {/* 小时线和15分钟格线 */}
                {hours.map((hour) => (
                    <React.Fragment key={hour}>
                        {/* 整点线 */}
                        <div
                            className="absolute left-14 right-0 border-t border-border/40 pointer-events-none"
                            style={{ top: 16 + hour * HOUR_HEIGHT }} /* 16px 顶部偏移 */
                        />
                        {/* 整点时间标签 */}
                        <span
                            className="absolute left-0 text-[10px] text-muted-foreground w-12 text-right pr-2"
                            style={{ top: 16 + hour * HOUR_HEIGHT - 6 }}
                        >
                            {hour.toString().padStart(2, '0')}:00
                        </span>
                        {/* 15分钟、30分钟、45分钟格线 */}
                        {[1, 2, 3].map((quarter) => (
                            <div
                                key={`${hour}-${quarter}`}
                                className="absolute left-14 right-0 border-t border-border/20 pointer-events-none"
                                style={{ top: 16 + hour * HOUR_HEIGHT + quarter * QUARTER_HEIGHT }}
                            />
                        ))}
                    </React.Fragment>
                ))}
                {/* 24:00 标记 */}
                <div
                    className="absolute left-14 right-0 border-t border-border/40 pointer-events-none"
                    style={{ top: 16 + 24 * HOUR_HEIGHT }}
                />
                <span
                    className="absolute left-0 text-[10px] text-muted-foreground w-12 text-right pr-2"
                    style={{ top: 16 + 24 * HOUR_HEIGHT - 6 }}
                >
                    24:00
                </span>
                {/* 任务区域 - 添加 timeline-bg 让双击事件可以在整个区域触发 */}
                <div
                    className="absolute left-14 right-0 timeline-bg"
                    style={{ top: 16, bottom: 24 }}
                >
                    {children}
                </div>
            </div>

            {/* 右键菜单 */}
            {contextMenuPosition && (
                <div
                    className="fixed z-50 min-w-[12rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95"
                    style={{
                        left: contextMenuPosition.x,
                        top: contextMenuPosition.y,
                    }}
                >
                    <button
                        onClick={handleCreateTask}
                        className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
                    >
                        <ListTodo className="mr-2 h-4 w-4" />
                        新建任务
                        <span className="ml-auto text-xs text-muted-foreground">
                            {formatTime(contextMenuPosition.time)}
                        </span>
                    </button>
                    <button
                        onClick={handleCreateReminder}
                        className="relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
                    >
                        <Bell className="mr-2 h-4 w-4" />
                        新建提醒
                        <span className="ml-auto text-xs text-muted-foreground">
                            {formatTime(contextMenuPosition.time)}
                        </span>
                    </button>
                </div>
            )}
        </>
    )
}

// 时间轴放置区
function TimelineDropZone({ selectedDate, dropZoneId = 'timeline-drop-zone' }: { selectedDate: Date; dropZoneId?: string }) {
    const { setNodeRef, isOver } = useDroppable({
        id: dropZoneId,
        data: { selectedDate }
    })

    return (
        <div
            ref={setNodeRef}
            className={cn(
                "absolute inset-0 pointer-events-none",
                isOver && "outline-none"
            )}
        />
    )
}

function TimelineDragPreview({
    top,
    height,
}: {
    top: number
    height: number
}) {
    return (
        <div
            className="pointer-events-none absolute left-1 right-1 rounded-lg border-l-4 border-primary bg-primary/10 shadow-sm"
            style={{
                top,
                height: Math.max(QUARTER_HEIGHT, height),
            }}
        />
    )
}

function TodoPanelDropZone({
    children,
}: {
    children: React.ReactNode
}) {
    const { setNodeRef, isOver } = useDroppable({
        id: 'todo-panel-drop-zone',
        data: { type: 'todo-panel' }
    })

    return (
        <div
            ref={setNodeRef}
            className={cn(
                "flex-1 overflow-y-auto p-2 transition-colors",
                isOver && "bg-primary/5 ring-1 ring-inset ring-primary/30"
            )}
        >
            {children}
        </div>
    )
}


// 已完成任务折叠区
function CompletedTasksSection({
    tasks,
    colors
}: {
    tasks: MyTask[]
    colors: Map<string, string>
}) {
    const [open, setOpen] = React.useState(false)

    if (tasks.length === 0) return null

    return (
        <Collapsible open={open} onOpenChange={setOpen} className="mt-2">
            <CollapsibleTrigger asChild>
                <button className="flex items-center gap-1 w-full px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted/50 rounded transition-colors">
                    <ChevronDown className={cn(
                        "w-3 h-3 transition-transform",
                        open && "rotate-180"
                    )} />
                    <Check className="w-3 h-3" />
                    <span>已完成 ({tasks.length})</span>
                </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-1 mt-1">
                {tasks.map((task) => (
                    <div
                        key={task.id}
                        className={cn(
                            "px-2 py-1.5 rounded text-xs line-through opacity-60",
                            // COMPLETED_TASK_COLOR // Removed this class
                        )}
                        style={{
                            backgroundColor: `${COMPLETED_TASK_COLOR_HEX}40`,
                            borderLeftColor: COMPLETED_TASK_COLOR_HEX,
                            color: COMPLETED_TASK_COLOR_HEX
                        }}
                    >
                        {task.title}
                    </div>
                ))}
            </CollapsibleContent>
        </Collapsible>
    )
}

// 任务编辑弹窗（跟随鼠标位置）
function TaskEditPopover({
    task,
    position,
    onClose,
    onSave,
    onDelete,
}: {
    task: TimelineTask | null
    position: { x: number; y: number } | null
    onClose: () => void
    onSave: (taskId: string, data: { title?: string; startTime?: Date | null; endTime?: Date | null; reminderTime?: Date | null }) => Promise<void>
    onDelete?: (taskId: string) => Promise<void>
}) {
    const popoverRef = React.useRef<HTMLDivElement>(null)
    const [title, setTitle] = React.useState('')
    const [startHour, setStartHour] = React.useState('09')
    const [startMinute, setStartMinute] = React.useState('00')
    const [endHour, setEndHour] = React.useState('10')
    const [endMinute, setEndMinute] = React.useState('00')
    const [enableReminder, setEnableReminder] = React.useState(false)
    const [reminderMinutes, setReminderMinutes] = React.useState('0') // 默认任务开始时提醒
    const [saving, setSaving] = React.useState(false)
    const [deleting, setDeleting] = React.useState(false)

    // 当 task 变化时更新表单
    React.useEffect(() => {
        if (task) {
            setTitle(task.title)
            if (task.startTime) {
                const start = new Date(task.startTime)
                setStartHour(start.getHours().toString().padStart(2, '0'))
                setStartMinute(start.getMinutes().toString().padStart(2, '0'))
            }
            if (task.endTime) {
                const end = new Date(task.endTime)
                setEndHour(end.getHours().toString().padStart(2, '0'))
                setEndMinute(end.getMinutes().toString().padStart(2, '0'))
            }
            if (task.reminderTime && task.startTime) {
                setEnableReminder(true)
                const diff = (new Date(task.startTime).getTime() - new Date(task.reminderTime).getTime()) / (1000 * 60)
                setReminderMinutes(diff.toString())
            } else {
                setEnableReminder(false)
                setReminderMinutes('0')
            }
        }
    }, [task])

    // 点击外部关闭
    React.useEffect(() => {
        if (!task || !position) return

        const handleClickOutside = (e: MouseEvent) => {
            if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
                onClose()
            }
        }

        const timer = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside)
        }, 100)

        return () => {
            clearTimeout(timer)
            document.removeEventListener('mousedown', handleClickOutside)
        }
    }, [task, position, onClose])

    // ESC 键关闭
    const handleSave = async () => {
        if (!task) return
        setSaving(true)

        try {
            // 构建新的时间
            const baseDate = task.startTime ? new Date(task.startTime) : new Date()
            const newStartTime = new Date(baseDate)
            newStartTime.setHours(parseInt(startHour), parseInt(startMinute), 0, 0)

            const newEndTime = new Date(baseDate)
            newEndTime.setHours(parseInt(endHour), parseInt(endMinute), 0, 0)

            // 计算提醒时间
            let reminderTime = null;
            if (enableReminder) {
                reminderTime = new Date(newStartTime);
                reminderTime.setMinutes(reminderTime.getMinutes() - parseInt(reminderMinutes));
            }

            await onSave(task.id, {
                title: title.trim() || task.title,
                startTime: newStartTime,
                endTime: newEndTime,
                reminderTime: reminderTime,
            })
            onClose()
        } catch (error) {
            console.error('Failed to save task:', error)
        } finally {
            setSaving(false)
        }
    }

    // 键盘事件：ESC 关闭，Enter 保存
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose()
            } else if (e.key === 'Enter') {
                e.preventDefault()
                // 防止多次提交
                if (!saving) {
                    handleSave()
                }
            }
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [onClose, handleSave, saving])

    const handleDelete = async () => {
        if (!task || !onDelete) return
        setDeleting(true)

        try {
            await onDelete(task.id)
            onClose()
        } catch (error) {
            console.error('Failed to delete task:', error)
        } finally {
            setDeleting(false)
        }
    }

    if (!task || !position) return null

    // 计算弹窗位置（避免超出视口）
    const popoverStyle: React.CSSProperties = {
        position: 'fixed',
        left: Math.min(position.x, window.innerWidth - 280),
        top: Math.min(position.y, window.innerHeight - 200),
        zIndex: 9999,
    }

    return (
        <div
            ref={popoverRef}
            style={popoverStyle}
            className="w-64 bg-popover border border-border rounded-lg shadow-xl p-3 space-y-3"
        >
            {/* 头部 */}
            <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">编辑任务</span>
                <button
                    onClick={onClose}
                    className="p-0.5 rounded hover:bg-muted transition-colors"
                >
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
            </div>

            {/* 标题 */}
            <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="任务标题"
                className="h-8 text-sm"
                autoFocus
            />

            {/* 项目归属 */}
            <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">项目</span>
                {task.project ? (
                    <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
                        style={{
                            backgroundColor: `${task.project.color || '#3B82F6'}15`,
                            color: task.project.color || '#3B82F6'
                        }}
                    >
                        <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: task.project.color || '#3B82F6' }}
                        />
                        {task.project.name}
                    </span>
                ) : (
                    <span className="text-muted-foreground">无</span>
                )}
            </div>

            {/* 时间 */}
            <div className="space-y-2">
                <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <div className="flex items-center gap-1 flex-1">
                        <Input
                            type="text"
                            value={startHour}
                            onChange={(e) => setStartHour(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            className="w-10 h-7 text-xs text-center px-1"
                            maxLength={2}
                        />
                        <span className="text-xs">:</span>
                        <Input
                            type="text"
                            value={startMinute}
                            onChange={(e) => setStartMinute(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            className="w-10 h-7 text-xs text-center px-1"
                            maxLength={2}
                        />
                        <span className="text-xs text-muted-foreground mx-1">-</span>
                        <Input
                            type="text"
                            value={endHour}
                            onChange={(e) => setEndHour(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            className="w-10 h-7 text-xs text-center px-1"
                            maxLength={2}
                        />
                        <span className="text-xs">:</span>
                        <Input
                            type="text"
                            value={endMinute}
                            onChange={(e) => setEndMinute(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            className="w-10 h-7 text-xs text-center px-1"
                            maxLength={2}
                        />
                    </div>
                </div>
            </div>

            {/* 提醒设置 */}
            <div className="flex items-center justify-between pt-1 border-t border-border/50">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Bell className="h-3.5 w-3.5" />
                    提醒
                </label>
                <div className="flex items-center gap-2">
                    <input
                        type="checkbox"
                        checked={enableReminder}
                        onChange={(e) => setEnableReminder(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-border"
                    />
                    {enableReminder && (
                        <select
                            value={reminderMinutes}
                            onChange={(e) => setReminderMinutes(e.target.value)}
                            className="bg-background border rounded px-1 py-0.5 text-xs h-6"
                        >
                            <option value="0">任务开始时</option>
                            <option value="5">5分钟前</option>
                            <option value="10">10分钟前</option>
                            <option value="15">15分钟前</option>
                            <option value="30">30分钟前</option>
                            <option value="60">1小时前</option>
                        </select>
                    )}
                </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex justify-between pt-1">
                {/* 左侧删除按钮 */}
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={handleDelete}
                    disabled={deleting || !onDelete}
                >
                    {deleting ? '删除中...' : '删除'}
                </Button>

                {/* 右侧取消和保存 */}
                <div className="flex gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={onClose}
                    >
                        取消
                    </Button>
                    <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={handleSave}
                        disabled={saving}
                    >
                        {saving ? '保存中...' : '保存'}
                    </Button>
                </div>
            </div>
        </div>
    )
}

export function DailyTimeline({
    tasks,
    inboxTasks,
    completedTasks = [],
    selectedDate,
    onTaskUpdate,
    onTaskComplete,
    onTaskCreate,
    showTodoPanel = true,
    toolbarActions,
    isListView = false,
    projects = [],
    todoPanelLabel = '待安排任务',
    onRefresh,
    selectedProjectId,
    workspaceId,
    onDateChange,
    members = [],
    onPhasesLoad,
    taskDetailReturnLabel,
    taskDetailReturnHref,
}: DailyTimelineProps) {
    const { data: session } = useSession()
    const currentUserId = session?.user?.id
    // 弹窗状态
    const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
    const [taskFormData, setTaskFormData] = React.useState<Partial<TaskFormData>>({})
    const [taskFormMode, setTaskFormMode] = React.useState<'create' | 'edit'>('create')
    // 双日视图状态
    const { isDualDayView, toggleDualDayView } = useUIStore()
    const router = useRouter()

    // 待安排任务筛选状态: null 表示显示所有待安排任务，string 表示按项目筛选
    const [inboxFilterProjectId, setInboxFilterProjectId] = React.useState<string | null>(null)

    // 高亮逻辑
    const searchParams = useSearchParams()
    const highlightTaskId = searchParams.get('highlightTaskId')
    const [highlightedId, setHighlightedId] = React.useState<string | null>(null)

    React.useEffect(() => {
        if (highlightTaskId) {
            setHighlightedId(highlightTaskId)
            const timer = setTimeout(() => setHighlightedId(null), 2000)
            return () => clearTimeout(timer)
        }
    }, [highlightTaskId])

    const currentSearch = searchParams.toString()
    const resolvedTaskDetailReturnHref = taskDetailReturnHref || (currentSearch ? `/dashboard?${currentSearch}` : '/dashboard')
    const resolvedTaskDetailReturnLabel = taskDetailReturnLabel || '日程'

    const navigateToTaskDetail = React.useCallback((taskId: string) => {
        router.push(buildTaskDetailUrl({
            taskId,
            returnLabel: resolvedTaskDetailReturnLabel,
            returnHref: resolvedTaskDetailReturnHref,
        }))
    }, [resolvedTaskDetailReturnHref, resolvedTaskDetailReturnLabel, router])

    // 计算第二天日期
    const nextDate = React.useMemo(() => {
        const next = new Date(selectedDate)
        next.setDate(next.getDate() + 1)
        return next
    }, [selectedDate])

    const [activeTask, setActiveTask] = React.useState<TimelineTask | null>(null)
    const [activeTaskWidth, setActiveTaskWidth] = React.useState<number | null>(null)
    const [dragPreview, setDragPreview] = React.useState<{
        zoneId: string
        top: number
        height: number
    } | null>(null)

    const [resizingTask, setResizingTask] = React.useState<{
        taskId: string
        edge: 'top' | 'bottom'
        initialY: number
        initialStartY: number
        initialHeight: number
    } | null>(null)
    const [localTasks, setLocalTasks] = React.useState<TimelineTask[]>([])
    const [workspaceCalendarDays, setWorkspaceCalendarDays] = React.useState<WorkspaceCalendarDayItem[]>([])
    const [selectedRestDay, setSelectedRestDay] = React.useState<TimelineTask | null>(null)
    const [locallyUnscheduledTaskIds, setLocallyUnscheduledTaskIds] = React.useState<Set<string>>(new Set())
    const [optimisticInboxTasks, setOptimisticInboxTasks] = React.useState<Map<string, MyTask>>(new Map())
    // 已删除任务的 ID 集合（用于立即从 UI 移除）
    const [deletedTaskIds, setDeletedTaskIds] = React.useState<Set<string>>(new Set())
    const timelineRef = React.useRef<HTMLDivElement>(null)
    const scrollAreaRef = React.useRef<HTMLDivElement>(null)
    const headerRef = React.useRef<HTMLDivElement>(null)
    const dragPointerOffsetRef = React.useRef<{ x: number; y: number } | null>(null)
    const [currentTime, setCurrentTime] = React.useState(new Date())

    React.useEffect(() => {
        if (!workspaceId) {
            setWorkspaceCalendarDays([])
            return
        }

        let cancelled = false
        const startDate = new Date(selectedDate)
        const endDate = isDualDayView ? new Date(nextDate) : new Date(selectedDate)

        getWorkspaceCalendarDays(workspaceId, startDate, endDate)
            .then((records) => {
                if (!cancelled) {
                    setWorkspaceCalendarDays(records)
                }
            })
            .catch((error) => {
                if (!cancelled) {
                    console.error('Failed to load workspace calendar days:', error)
                    setWorkspaceCalendarDays([])
                }
            })

        return () => {
            cancelled = true
        }
    }, [isDualDayView, nextDate, selectedDate, workspaceId])

    // 配置拖拽传感器
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        })
    )
    const collisionDetectionStrategy = React.useCallback((args: Parameters<typeof closestCenter>[0]) => {
        const pointerCollisions = pointerWithin(args)
        if (pointerCollisions.length > 0) {
            return pointerCollisions
        }
        return closestCenter(args)
    }, [])

    const effectiveInboxTasks = React.useMemo(() => {
        const merged = new Map<string, MyTask>()
        optimisticInboxTasks.forEach((task, id) => merged.set(id, task))
        inboxTasks.forEach((task) => merged.set(task.id, task))
        return Array.from(merged.values())
    }, [inboxTasks, optimisticInboxTasks])

    // 根据筛选条件过滤 inboxTasks
    const filteredInboxTasks = React.useMemo(() => {
        if (inboxFilterProjectId === null) {
            return effectiveInboxTasks
        }
        return effectiveInboxTasks.filter(task => task.projectId === inboxFilterProjectId)
    }, [effectiveInboxTasks, inboxFilterProjectId])

    const getTimelineDropYFromClientY = React.useCallback((clientY: number) => {
        const scrollContainer = scrollAreaRef.current
        if (!scrollContainer) return null

        const containerRect = scrollContainer.getBoundingClientRect()
        const scrollTop = scrollContainer.scrollTop
        const headerHeight = headerRef.current?.offsetHeight || 0

        return clientY - containerRect.top + scrollTop - headerHeight - TIMELINE_PADDING_TOP
    }, [])

    // 处理新任务创建请求
    const handleCreateRequest = (time: Date | null, position?: { x: number; y: number }, isReminder = false) => {
        if (!workspaceId) {
            // 如果没有 workspaceId，可能需要提示用户
            console.warn('Missing workspaceId for task creation')
            return
        }

        // 预填充数据
        const initialData: Partial<TaskFormData> = {
            status: 'TODO',
            priority: 'NONE',
            projectId: selectedProjectId !== undefined ? selectedProjectId : undefined,
        }

        if (time) {
            const end = new Date(time)
            end.setMinutes(end.getMinutes() + DEFAULT_DURATION_MINUTES)

            initialData.startDate = time
            initialData.dueDate = end

            if (isReminder) {
                initialData.reminderTime = new Date(time)
            }
        }

        setTaskFormData(initialData)
        setTaskFormMode('create')
        setCreateDialogOpen(true)
    }

    // 处理任务编辑请求
    const handleTaskEdit = React.useCallback((task: TimelineTask) => {
        navigateToTaskDetail(task.id)
    }, [navigateToTaskDetail])

    const handleInboxTaskEdit = React.useCallback((task: MyTask) => {
        navigateToTaskDetail(task.id)
    }, [navigateToTaskDetail])

    const handleTimelineTaskOpen = React.useCallback((task: TimelineTask) => {
        if (task.isRestDay) {
            setSelectedRestDay(task)
            return
        }
        navigateToTaskDetail(task.id)
    }, [navigateToTaskDetail])

    const handleInboxTaskOpen = React.useCallback((task: MyTask) => {
        navigateToTaskDetail(task.id)
    }, [navigateToTaskDetail])

    const handleListTaskOpen = React.useCallback((task: TimelineTask) => {
        if (task.isRestDay) {
            setSelectedRestDay(task)
            return
        }
        navigateToTaskDetail(task.id)
    }, [navigateToTaskDetail])

    // 提交任务表单


    // 为任务分配颜色
    const taskColors = React.useMemo(() => {
        const colors = new Map<string, string>()
        const allTasks = [...tasks, ...effectiveInboxTasks, ...completedTasks]

        allTasks.forEach((task) => {
            // 1. 如果有项目，优先使用项目颜色
            if (task.project) {
                if (task.project.color) {
                    colors.set(task.id, task.project.color)
                } else {
                    // 旧项目无颜色：根据 ID Hash 分配一个稳定颜色
                    let hash = 0
                    for (let i = 0; i < task.project.id.length; i++) {
                        hash = task.project.id.charCodeAt(i) + ((hash << 5) - hash)
                    }
                    const index = Math.abs(hash) % PROJECT_COLOR_POOL.length
                    colors.set(task.id, PROJECT_COLOR_POOL[index])
                }
            } else {
                // 2. 个人任务：使用固定颜色
                colors.set(task.id, PERSONAL_TASK_COLOR)
            }
        })
        return colors
    }, [tasks, effectiveInboxTasks, completedTasks])

    // 分离全天任务和有时间的任务，并计算并排布局
    const { selectedDayAllDayTasks, nextDayAllDayTasks, timedTasks } = React.useMemo(() => {
        const allDayForSelected: TimelineTask[] = []
        const allDayForNext: TimelineTask[] = []
        const timed: TimelineTask[] = []
        const nextDisplayedDate = new Date(selectedDate)
        nextDisplayedDate.setDate(nextDisplayedDate.getDate() + 1)

        // 合并当前任务和已完成任务（去重）
        const taskIds = new Set(tasks.map(t => t.id))
        const uniqueCompletedTasks = completedTasks.filter(ct =>
            (ct.startTime || ct.dueDate || ct.isAllDay) && !taskIds.has(ct.id)
        )
        const allTasksToProcess = [...tasks, ...uniqueCompletedTasks]

        allTasksToProcess.forEach(task => {
            const t = task as TimelineTask
            const showInSelectedAllDay = shouldDisplayTaskInAllDayRow(t, selectedDate)
            const showInNextAllDay = isDualDayView && shouldDisplayTaskInAllDayRow(t, nextDisplayedDate)

            if (showInSelectedAllDay || showInNextAllDay) {
                if (showInSelectedAllDay) {
                    allDayForSelected.push(t)
                }
                if (showInNextAllDay) {
                    allDayForNext.push(t)
                }
                return
            }

            const interval = getTaskScheduleInterval(t, DEFAULT_DURATION_MINUTES)
            if (interval) {
                timed.push({
                    ...t,
                    startTime: interval.start,
                    endTime: interval.end,
                })
            }
        })

        if (workspaceId) {
            workspaceCalendarDays
                .filter(isCustomRestDay)
                .forEach((record) => {
                    const restDayTask = buildRestDayTask(record, workspaceId)
                    const recordDateString = new Date(record.date).toDateString()
                    if (recordDateString === selectedDate.toDateString()) {
                        allDayForSelected.unshift(restDayTask)
                    }
                    if (isDualDayView && recordDateString === nextDisplayedDate.toDateString()) {
                        allDayForNext.unshift(restDayTask)
                    }
                })
        }

        // 计算并排布局
        const layoutedTimed = calculateTaskColumns(timed)
        const sortAllDayTasks = (dayTasks: TimelineTask[]) =>
            [...dayTasks].sort((a, b) => {
                if (a.isRestDay !== b.isRestDay) {
                    return a.isRestDay ? -1 : 1
                }
                const aStart = getTaskScheduleInterval(a, DEFAULT_DURATION_MINUTES)?.start.getTime() ?? 0
                const bStart = getTaskScheduleInterval(b, DEFAULT_DURATION_MINUTES)?.start.getTime() ?? 0
                if (aStart !== bStart) {
                    return aStart - bStart
                }
                return a.title.localeCompare(b.title, 'zh-CN')
            })

        return {
            selectedDayAllDayTasks: sortAllDayTasks(allDayForSelected),
            nextDayAllDayTasks: sortAllDayTasks(allDayForNext),
            timedTasks: layoutedTimed,
        }
    }, [tasks, completedTasks, selectedDate, isDualDayView, workspaceCalendarDays, workspaceId])

    // 更新 localTasks（过滤掉已删除的任务）
    React.useEffect(() => {
        setLocalTasks(timedTasks.filter(t => !deletedTaskIds.has(t.id) && !locallyUnscheduledTaskIds.has(t.id)))
    }, [timedTasks, deletedTaskIds, locallyUnscheduledTaskIds])

    // 处理时间轴双击新建任务
    const handleTimeClick = (time: Date, position: { x: number; y: number }, isReminder: boolean = false) => {
        if (!workspaceId) return
        const end = new Date(time)
        end.setMinutes(end.getMinutes() + DEFAULT_DURATION_MINUTES)
        const initialData: Partial<TaskFormData> = {
            status: 'TODO',
            priority: 'NONE',
            projectId: selectedProjectId !== undefined ? selectedProjectId : undefined,
            startDate: time,
            dueDate: end,
            reminderTime: isReminder ? new Date(time) : undefined,
        }
        setTaskFormData(initialData)
        setTaskFormMode('create')
        setCreateDialogOpen(true)
    }

    const handleTaskFormSubmit = async (data: TaskFormData) => {
        if (!workspaceId) {
            toast.error('缺少团队，无法创建任务')
            return
        }

        const result = await createTask({
            title: data.title,
            description: data.description,
            status: data.status || 'TODO',
            priority: data.priority || 'NONE',
            assigneeId: data.assigneeId || undefined,
            workspaceId,
            projectId: data.projectId ?? selectedProjectId ?? null,
            startTime: data.startDate || undefined,
            endTime: data.dueDate || undefined,
            dueDate: data.dueDate || undefined,
            reminderTime: data.reminderTime || undefined,
            phaseId: data.phaseId || undefined,
        })

        if (!result.success || !result.task) {
            toast.error(result.message || '新建任务失败')
            return
        }

        const selectedProject = result.task.projectId
            ? projects.find(project => project.id === result.task.projectId) || null
            : null

        const createdTask: MyTask = {
            ...result.task,
            weeklyPlanIds: [],
            weeklyPlans: [],
            assignee: null,
            parent: null,
            project: selectedProject,
        }

        if (createdTask.startTime) {
            setLocalTasks(prev => calculateTaskColumns([
                ...prev.filter(task => task.id !== createdTask.id),
                createdTask,
            ]))
        }

        onTaskCreate?.(createdTask)
        setCreateDialogOpen(false)
        toast.success('任务新建成功')
        onRefresh?.()
    }

    // 保存任务编辑
    const handleTaskSave = async (taskId: string, data: { title?: string; startTime?: Date | null; endTime?: Date | null; reminderTime?: Date | null }) => {
        try {
            await updateTask(taskId, data)

            // 更新本地状态
            setLocalTasks(prev => prev.map(t =>
                t.id === taskId ? { ...t, ...data } : t
            ))

            //  triggering parent refresh
            if (data.startTime && data.endTime) {
                onTaskUpdate?.(taskId, data.startTime, data.endTime)
            }

            // 触发全量数据刷新
            onRefresh?.()
        } catch (error) {
            console.error('Failed to save task:', error)
            throw error
        }
    }

    // 删除任务
    const handleTaskDelete = async (taskId: string) => {
        try {
            // 立即从 UI 移除（添加到已删除集合）
            setDeletedTaskIds(prev => new Set(prev).add(taskId))
            setLocalTasks(prev => prev.filter(t => t.id !== taskId))

            // 调用后端删除
            await deleteTask(taskId)

            // 刷新数据
            onRefresh?.()
        } catch (error) {
            // 如果删除失败，从已删除集合移除（恢复显示）
            setDeletedTaskIds(prev => {
                const next = new Set(prev)
                next.delete(taskId)
                return next
            })
            console.error('Failed to delete task:', error)
            throw error
        }
    }

    // 获取 AI 消息触发器
    const triggerAiMessage = useUIStore((s) => s.triggerAiMessage)

    // 处理 AI 请求
    const handleAskAI = (prompt: string) => {
        triggerAiMessage(prompt)
    }

    // 处理任务状态切换（完成/取消完成）
    const handleTaskStatusChange = async (taskId: string, newStatus: TaskStatus) => {
        if (taskId.startsWith('workspace-rest-day-')) {
            return
        }
        try {
            const result = await updateTaskStatus(taskId, newStatus)
            if (!result.success) return
            const updatedTask = 'task' in result ? result.task : undefined

            setLocalTasks(prev => prev.map(t =>
                t.id === taskId
                    ? {
                        ...t,
                        status: newStatus,
                        dueDate: updatedTask?.dueDate ?? t.dueDate,
                        endTime: updatedTask?.endTime ?? t.endTime,
                    }
                    : t
            ))
            onTaskComplete?.(taskId, newStatus)
            onRefresh?.()
        } catch (error) {
            console.error('Failed to update task status:', error)
        }
    }

    // 处理任务状态切换（完成/取消完成）
    const handleTaskToggle = async (taskId: string, currentStatus: string) => {
        const newStatus: TaskStatus = currentStatus === 'DONE' ? 'TODO' : 'DONE'
        await handleTaskStatusChange(taskId, newStatus)
    }

    // 处理任务创建
    const handleTaskCreate = (task: MyTask) => {
        onTaskCreate?.(task)
    }

    // 拖拽开始
    const handleDragStart = (event: DragStartEvent) => {
        const { active, activatorEvent } = event
        const data = active.data.current as { task: TimelineTask; type: string }
        const initialRect = active.rect.current.initial

        if (initialRect && isPointerLikeEvent(activatorEvent)) {
            dragPointerOffsetRef.current = {
                x: activatorEvent.clientX - initialRect.left,
                y: activatorEvent.clientY - initialRect.top,
            }
        } else {
            dragPointerOffsetRef.current = null
        }

        if (data.type === 'timeline') {
            // 从 localTasks 获取最新的任务数据（包含调整后的时间）
            const localTask = localTasks.find(t => t.id === data.task.id)
            setActiveTask(localTask || data.task)

            // 获取被拖动元素的实际宽度
            const element = document.querySelector(`[data-task-id="${data.task.id}"]`)
            if (element) {
                setActiveTaskWidth(element.getBoundingClientRect().width)
            }
        } else if (data.type === 'inbox') {
            // 从 inbox 拖拽的任务，使用传入的数据
            setActiveTask(data.task as TimelineTask)
            setActiveTaskWidth(180) // inbox 任务使用固定宽度
        }
    }

    const handleDragMove = (event: DragMoveEvent) => {
        const activeData = event.active.data.current as { task: TimelineTask; type: string } | undefined
        const overId = event.over?.id as string | undefined

        if (activeData?.type !== 'inbox') {
            setDragPreview(null)
            return
        }

        if (overId !== 'timeline-drop-zone-1' && overId !== 'timeline-drop-zone-2') {
            setDragPreview(null)
            return
        }

        const translatedRect = event.active.rect.current.translated
        if (!translatedRect) {
            setDragPreview(null)
            return
        }

        let durationMs = DEFAULT_DURATION_MINUTES * 60 * 1000
        if (activeData.task.startTime && activeData.task.endTime) {
            const originalStart = new Date(activeData.task.startTime).getTime()
            const originalEnd = new Date(activeData.task.endTime).getTime()
            durationMs = originalEnd - originalStart
        }

        const pointerOffsetY = dragPointerOffsetRef.current?.y ?? translatedRect.height / 2
        const pointerClientY = translatedRect.top + pointerOffsetY
        const dropY = getTimelineDropYFromClientY(pointerClientY)
        if (dropY === null) {
            setDragPreview(null)
            return
        }
        const snappedY = snapToQuarter(Math.max(0, dropY))
        const previewHeight = (durationMs / (60 * 60 * 1000)) * HOUR_HEIGHT

        setDragPreview({
            zoneId: overId,
            top: snappedY,
            height: Math.max(QUARTER_HEIGHT, previewHeight),
        })
    }

    // 拖拽结束
    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event
        const dragPointerOffset = dragPointerOffsetRef.current
        setActiveTask(null)
        setActiveTaskWidth(null)
        setDragPreview(null)
        dragPointerOffsetRef.current = null

        if (!over) return

        const activeData = active.data.current as { task: TimelineTask; type: string; startY?: number }
        const task = activeData.task
        const overId = over.id as string

        if (overId === 'todo-panel-drop-zone' && activeData.type === 'timeline') {
            const movedTask: MyTask = {
                ...task,
                startTime: null,
                endTime: null,
                dueDate: null,
                isAllDay: false,
            }

            setLocallyUnscheduledTaskIds(prev => new Set(prev).add(task.id))
            setOptimisticInboxTasks(prev => {
                const next = new Map(prev)
                next.set(task.id, movedTask)
                return next
            })

            try {
                await updateTaskTime({
                    taskId: task.id,
                    startTime: null,
                    endTime: null,
                    isAllDay: false,
                })
                onRefresh?.()
            } catch (error) {
                console.error('Failed to move task back to inbox:', error)
                setLocallyUnscheduledTaskIds(prev => {
                    const next = new Set(prev)
                    next.delete(task.id)
                    return next
                })
                setOptimisticInboxTasks(prev => {
                    const next = new Map(prev)
                    next.delete(task.id)
                    return next
                })
            }
            return
        }

        // 计算任务的原有时长（如果有的话）
        let durationMs = DEFAULT_DURATION_MINUTES * 60 * 1000
        if (task.startTime && task.endTime) {
            const originalStart = new Date(task.startTime).getTime()
            const originalEnd = new Date(task.endTime).getTime()
            durationMs = originalEnd - originalStart
        }

        // 处理列表视图拖拽
        if (overId.startsWith('list-task-') || overId.startsWith('list-bottom-')) {
            const overData = over.data.current as { task?: TimelineTask; date?: Date; type: string }
            let startTime: Date
            let endTime: Date

            if (overId.startsWith('list-bottom-')) {
                // 拖拽到列表底部：将任务设为当天最后一个任务结束之后或 9:00
                const dateStr = overId.replace('list-bottom-', '')
                const targetDate = new Date(dateStr)

                // 找到该日期最后一个任务的结束时间
                const dayTasks = localTasks.filter(t => {
                    if (!t.startTime) return false
                    return new Date(t.startTime).toDateString() === targetDate.toDateString()
                }).sort((a, b) => {
                    const aEnd = a.endTime ? new Date(a.endTime).getTime() : 0
                    const bEnd = b.endTime ? new Date(b.endTime).getTime() : 0
                    return bEnd - aEnd
                })

                if (dayTasks.length > 0 && dayTasks[0].endTime) {
                    startTime = new Date(dayTasks[0].endTime)
                } else {
                    // 默认 9:00
                    startTime = new Date(targetDate)
                    startTime.setHours(9, 0, 0, 0)
                }
                endTime = new Date(startTime.getTime() + durationMs)
            } else {
                // 拖拽到任务卡片上：插入到目标任务之前
                const targetTask = overData.task
                if (targetTask && targetTask.startTime) {
                    endTime = new Date(targetTask.startTime)
                    startTime = new Date(endTime.getTime() - durationMs)
                } else {
                    return
                }
            }

            // 乐观更新
            onTaskUpdate?.(task.id, startTime, endTime)
            setLocallyUnscheduledTaskIds(prev => {
                if (!prev.has(task.id)) return prev
                const next = new Set(prev)
                next.delete(task.id)
                return next
            })
            setOptimisticInboxTasks(prev => {
                if (!prev.has(task.id)) return prev
                const next = new Map(prev)
                next.delete(task.id)
                return next
            })

            // 服务端更新
            try {
                await updateTaskTime({
                    taskId: task.id,
                    startTime,
                    endTime,
                })
            } catch (error) {
                console.error('Failed to update task time:', error)
            }
            return
        }

        // 确定结束日期（根据放置的时间轴）
        let targetDate = selectedDate
        if (overId === 'timeline-drop-zone-2') {
            targetDate = nextDate
        }

        // 计算新的开始时间（对齐到15分钟）
        let dropY = event.delta.y

        if (activeData.type === 'timeline' && activeData.startY !== undefined) {
            // 时间轴内部拖拽
            dropY += activeData.startY
        } else if (activeData.type === 'inbox' && (overId === 'timeline-drop-zone-1' || overId === 'timeline-drop-zone-2')) {
            // 从收件箱拖拽到时间轴
            const dropRect = active.rect.current.translated

            if (dropRect) {
                const pointerOffsetY = dragPointerOffset?.y ?? dropRect.height / 2
                const pointerClientY = dropRect.top + pointerOffsetY
                const computedDropY = getTimelineDropYFromClientY(pointerClientY)
                if (computedDropY === null) return
                dropY = computedDropY
            }
        } else {
            // 其他情况（如未识别的放置）
            return
        }

        const snappedY = snapToQuarter(Math.max(0, dropY))
        const startTime = pixelToTime(snappedY, targetDate)
        const endTime = new Date(startTime.getTime() + durationMs)

        // 乐观更新
        onTaskUpdate?.(task.id, startTime, endTime)
        setLocallyUnscheduledTaskIds(prev => {
            if (!prev.has(task.id)) return prev
            const next = new Set(prev)
            next.delete(task.id)
            return next
        })
        setOptimisticInboxTasks(prev => {
            if (!prev.has(task.id)) return prev
            const next = new Map(prev)
            next.delete(task.id)
            return next
        })

        // 服务端更新
        try {
            await updateTaskTime({
                taskId: task.id,
                startTime,
                endTime,
            })
        } catch (error) {
            console.error('Failed to update task time:', error)
        }
    }

    // 调整大小开始
    const handleResizeStart = (taskId: string, edge: 'top' | 'bottom', startY: number) => {
        const task = localTasks.find(t => t.id === taskId)
        if (!task || !task.startTime) return

        const taskStartY = timeToPixel(new Date(task.startTime))
        const taskEndY = task.endTime
            ? timeToPixel(new Date(task.endTime))
            : taskStartY + DEFAULT_DURATION_MINUTES / 60 * HOUR_HEIGHT

        setResizingTask({
            taskId,
            edge,
            initialY: startY,
            initialStartY: taskStartY,
            initialHeight: taskEndY - taskStartY,
        })
    }

    // 调整大小处理
    React.useEffect(() => {
        if (!resizingTask) return

        const handleMouseMove = (e: MouseEvent) => {
            if (!scrollAreaRef.current) return

            const TIMELINE_PADDING_TOP = 16 // pt-4 = 16px
            const headerHeight = headerRef.current?.offsetHeight || 0
            const rect = scrollAreaRef.current.getBoundingClientRect()
            const scrollTop = scrollAreaRef.current.scrollTop
            // 鼠标 Y 相对于时间网格 0:00 的位置
            const mouseY = e.clientY - rect.top + scrollTop - headerHeight - TIMELINE_PADDING_TOP
            const snappedY = snapToQuarter(Math.max(0, mouseY))

            setLocalTasks(prev => prev.map(task => {
                if (task.id !== resizingTask.taskId) return task

                let newStartY = resizingTask.initialStartY
                let newHeight = resizingTask.initialHeight

                if (resizingTask.edge === 'top') {
                    // 调整顶部
                    const maxStartY = resizingTask.initialStartY + resizingTask.initialHeight - QUARTER_HEIGHT
                    newStartY = Math.min(maxStartY, Math.max(0, snappedY))
                    newHeight = resizingTask.initialStartY + resizingTask.initialHeight - newStartY
                } else {
                    // 调整底部
                    const minEndY = resizingTask.initialStartY + QUARTER_HEIGHT
                    const endY = Math.max(minEndY, snappedY)
                    newHeight = endY - resizingTask.initialStartY
                }

                // 使用任务原本的日期（而不是 selectedDate）
                const taskDate = task.startTime ? new Date(task.startTime) : selectedDate
                const baseDate = new Date(taskDate.getFullYear(), taskDate.getMonth(), taskDate.getDate())

                const newStartTime = pixelToTime(newStartY, baseDate)
                const newEndTime = pixelToTime(newStartY + newHeight, baseDate)

                return {
                    ...task,
                    startTime: newStartTime,
                    endTime: newEndTime,
                }
            }))
        }

        const handleMouseUp = async () => {
            if (!resizingTask) return

            const task = localTasks.find(t => t.id === resizingTask.taskId)
            if (task && task.startTime && task.endTime) {
                try {
                    await updateTaskTime({
                        taskId: task.id,
                        startTime: new Date(task.startTime),
                        endTime: new Date(task.endTime),
                    })
                    onTaskUpdate?.(task.id, new Date(task.startTime), new Date(task.endTime))
                } catch (error) {
                    console.error('Failed to update task time:', error)
                }
            }

            setResizingTask(null)
        }

        document.addEventListener('mousemove', handleMouseMove)
        document.addEventListener('mouseup', handleMouseUp)

        return () => {
            document.removeEventListener('mousemove', handleMouseMove)
            document.removeEventListener('mouseup', handleMouseUp)
        }
    }, [resizingTask, localTasks, selectedDate, onTaskUpdate])

    // 滚动到当前时间居中
    React.useEffect(() => {
        const now = new Date()
        const scrollContainer = scrollAreaRef.current
        if (!scrollContainer) return

        const TIMELINE_PADDING_TOP = 16 // 与 TimelineGrid 的 pt-4 对应
        const headerHeight = headerRef.current?.offsetHeight || 0

        if (now.toDateString() === selectedDate.toDateString()) {
            // 当天：滚动到当前时间居中
            const currentY = headerHeight + TIMELINE_PADDING_TOP + timeToPixel(now)
            const containerHeight = scrollContainer.clientHeight
            const scrollY = currentY - containerHeight / 2
            scrollContainer.scrollTop = Math.max(0, scrollY)
        } else {
            // 其他日期：滚动到早上8点
            const morningY = headerHeight + TIMELINE_PADDING_TOP + 8 * HOUR_HEIGHT
            scrollContainer.scrollTop = morningY
        }
    }, [selectedDate])

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={collisionDetectionStrategy}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragCancel={() => {
                setActiveTask(null)
                setActiveTaskWidth(null)
                setDragPreview(null)
                dragPointerOffsetRef.current = null
            }}
            onDragEnd={handleDragEnd}
        >
            <div ref={timelineRef} className="flex h-full overflow-hidden">
                {/* 左侧：时间轴 */}
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                    {/* 时间轴/列表视图 - 使用 overflow-auto 确保滚动 */}
                    <div ref={scrollAreaRef} className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin relative">
                        {/* 头部区域 (Sticky) */}
                        <div ref={headerRef} className="sticky top-0 z-30 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
                            <DateHeader
                                selectedDate={selectedDate}
                                isDualView={isDualDayView}
                                onToggleDualView={toggleDualDayView}
                                extraActions={toolbarActions}
                                onDateChange={onDateChange}
                            />
                            <AllDayRow
                                primaryTasks={selectedDayAllDayTasks}
                                secondaryTasks={isDualDayView ? nextDayAllDayTasks : undefined}
                                colors={taskColors}
                                isDualView={isDualDayView}
                                onOpenTask={isListView ? handleListTaskOpen : handleTimelineTaskOpen}
                                onStatusChange={handleTaskStatusChange}
                            />
                        </div>
                        {isListView ? (
                            /* 列表视图 */
                            <div className={cn("flex min-h-full", isDualDayView && "gap-px")}>
                                {/* 第一天 */}
                                <div className={cn("flex-1 min-w-0", isDualDayView && "border-r border-border/20")}>
                                    <ListViewColumn
                                        date={selectedDate}
                                        tasks={localTasks}
                                        colors={taskColors}
                                        onToggle={handleTaskToggle}
                                        highlightedId={highlightedId}
                                        onDelete={handleTaskDelete}
                                        onAskAI={handleAskAI}
                                        onEdit={handleTaskEdit}
                                        onOpenTask={handleListTaskOpen}
                                    />
                                </div>
                                {/* 第二天（双视图时显示） */}
                                {isDualDayView && (
                                    <div className="flex-1 min-w-0">
                                        <ListViewColumn
                                            date={nextDate}
                                            tasks={localTasks}
                                            colors={taskColors}
                                            onToggle={handleTaskToggle}
                                            highlightedId={highlightedId}
                                            onDelete={handleTaskDelete}
                                            onAskAI={handleAskAI}
                                            onEdit={handleTaskEdit}
                                            onOpenTask={handleListTaskOpen}
                                        />
                                    </div>
                                )}
                            </div>
                        ) : (
                            /* 时间轴视图 */
                            <div className={cn("flex", isDualDayView && "gap-px")}>
                                {/* 第一天的时间轴 */}
                                <div className={cn("flex-1 min-w-0", isDualDayView && "border-r border-border/20")}>
                                    <TimelineGrid
                                        selectedDate={selectedDate}
                                        onTimeClick={handleTimeClick}
                                    >
                                        <TimelineDropZone selectedDate={selectedDate} dropZoneId="timeline-drop-zone-1" />
                                        {dragPreview?.zoneId === 'timeline-drop-zone-1' && (
                                            <TimelineDragPreview top={dragPreview.top} height={dragPreview.height} />
                                        )}
                                        <CurrentTimeLine selectedDate={selectedDate} />

                                        {/* 渲染第一天的任务 */}
                                        {localTasks
                                            .filter(task => {
                                                if (!task.startTime) return false
                                                const taskDate = new Date(task.startTime).toDateString()
                                                return taskDate === selectedDate.toDateString()
                                            })
                                            .map((task) => {
                                                const startY = timeToPixel(new Date(task.startTime!))
                                                const endY = task.endTime
                                                    ? timeToPixel(new Date(task.endTime))
                                                    : startY + DEFAULT_DURATION_MINUTES / 60 * HOUR_HEIGHT
                                                const height = Math.max(QUARTER_HEIGHT, endY - startY)

                                                return (
                                                    <TimelineTaskBlock
                                                        key={task.id}
                                                        task={task}
                                                        startY={startY}
                                                        height={height}
                                                        color={taskColors.get(task.id) || PERSONAL_TASK_COLOR}
                                                        column={task.column}
                                                        totalColumns={task.totalColumns}
                                                        onResizeStart={handleResizeStart}
                                                        onToggle={handleTaskToggle}
                                                        isHighlighted={task.id === highlightedId}
                                                        onDelete={handleTaskDelete}
                                                        onAskAI={handleAskAI}
                                                        onEdit={handleTaskEdit}
                                                        onOpenTask={handleTimelineTaskOpen}
                                                    />
                                                )
                                            })}
                                    </TimelineGrid>
                                </div>

                                {/* 第二天的时间轴（双视图时显示） */}
                                {isDualDayView && (
                                    <div className="flex-1 min-w-0">
                                        <TimelineGrid
                                            selectedDate={nextDate}
                                            onTimeClick={(time, position, isReminder) => {
                                                // 使用 nextDate 新建任务
                                                const adjustedTime = new Date(nextDate)
                                                adjustedTime.setHours(time.getHours(), time.getMinutes(), 0, 0)
                                                handleTimeClick(adjustedTime, position, isReminder)
                                            }}
                                        >
                                            <TimelineDropZone selectedDate={nextDate} dropZoneId="timeline-drop-zone-2" />
                                            {dragPreview?.zoneId === 'timeline-drop-zone-2' && (
                                                <TimelineDragPreview top={dragPreview.top} height={dragPreview.height} />
                                            )}
                                            <CurrentTimeLine selectedDate={nextDate} />

                                            {/* 渲染第二天的任务 */}
                                            {localTasks
                                                .filter(task => {
                                                    if (!task.startTime) return false
                                                    const taskDate = new Date(task.startTime).toDateString()
                                                    return taskDate === nextDate.toDateString()
                                                })
                                                .map((task) => {
                                                    const startY = timeToPixel(new Date(task.startTime!))
                                                    const endY = task.endTime
                                                        ? timeToPixel(new Date(task.endTime))
                                                        : startY + DEFAULT_DURATION_MINUTES / 60 * HOUR_HEIGHT
                                                    const height = Math.max(QUARTER_HEIGHT, endY - startY)

                                                    return (
                                                        <TimelineTaskBlock
                                                            key={task.id}
                                                            task={task}
                                                            startY={startY}
                                                            height={height}
                                                            color={taskColors.get(task.id) || PERSONAL_TASK_COLOR}
                                                            column={task.column}
                                                            totalColumns={task.totalColumns}
                                                            onResizeStart={handleResizeStart}
                                                            onToggle={handleTaskToggle}
                                                            isHighlighted={task.id === highlightedId}
                                                            onDelete={handleTaskDelete}
                                                            onAskAI={handleAskAI}
                                                            onEdit={handleTaskEdit}
                                                            onOpenTask={handleTimelineTaskOpen}
                                                        />
                                                    )
                                                })}
                                        </TimelineGrid>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* 右侧：待安排任务 - 可折叠 */}
                {showTodoPanel && (
                    <div className="w-56 flex flex-col h-full overflow-hidden">
                        <div className="px-2 h-10 border-b border-border/40 flex items-center justify-between shrink-0">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button className="flex items-center gap-1 text-xs font-medium hover:bg-accent/50 rounded px-1.5 py-1 transition-colors">
                                        <span className="truncate max-w-[120px]">
                                            {inboxFilterProjectId === null
                                                ? todoPanelLabel
                                                : projects.find(p => p.id === inboxFilterProjectId)?.name || todoPanelLabel}
                                        </span>
                                        <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
                                    </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-48">
                                    <DropdownMenuItem
                                        onClick={() => setInboxFilterProjectId(null)}
                                        className={cn(inboxFilterProjectId === null && "bg-accent")}
                                    >
                                        {todoPanelLabel}
                                        <span className="ml-auto text-xs text-muted-foreground">
                                            {effectiveInboxTasks.length}
                                        </span>
                                    </DropdownMenuItem>
                                    {projects.length > 0 && <DropdownMenuSeparator />}
                                    {projects.map(project => {
                                        const count = effectiveInboxTasks.filter(t => t.projectId === project.id).length
                                        return (
                                            <DropdownMenuItem
                                                key={project.id}
                                                onClick={() => setInboxFilterProjectId(project.id)}
                                                className={cn(inboxFilterProjectId === project.id && "bg-accent")}
                                            >
                                                <span
                                                    className="w-2 h-2 rounded-full mr-2 shrink-0"
                                                    style={{ backgroundColor: project.color }}
                                                />
                                                <span className="truncate">{project.name}</span>
                                                <span className="ml-auto text-xs text-muted-foreground">
                                                    {count}
                                                </span>
                                            </DropdownMenuItem>
                                        )
                                    })}
                                </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() => handleCreateRequest(null)}
                            >
                                <Plus className="h-3.5 w-3.5" />
                            </Button>
                        </div>
                        <TodoPanelDropZone>
                            <div className="space-y-1.5">
                                {filteredInboxTasks.map((task) => (
                                    <DraggableInboxTask
                                        key={task.id}
                                        task={task}
                                        color={taskColors.get(task.id) || PERSONAL_TASK_COLOR}
                                        onToggle={handleTaskToggle}
                                        isHighlighted={task.id === highlightedId}
                                        onDelete={handleTaskDelete}
                                        onAskAI={handleAskAI}
                                        onEdit={handleInboxTaskEdit}
                                        onOpenTask={handleInboxTaskOpen}
                                    />
                                ))}
                                {filteredInboxTasks.length === 0 && (
                                    <p className="text-[10px] text-muted-foreground text-center py-4">
                                        {`暂无${todoPanelLabel}`}
                                    </p>
                                )}
                            </div>

                            {/* 已完成任务 */}
                            <CompletedTasksSection
                                tasks={completedTasks}
                                colors={taskColors}
                            />
                        </TodoPanelDropZone>
                    </div>
                )}

                {/* 快速新建任务弹窗 */}
                {/* 快速新建任务弹窗 */}
                {/* 任务表单弹窗 */}
                {workspaceId && (
                    <>
                        <TaskFormDialog
                            open={createDialogOpen}
                            onOpenChange={setCreateDialogOpen}
                            mode={taskFormMode}
                            initialData={taskFormData}
                            projects={projects}
                            selectedProjectId={selectedProjectId}
                            workspaceId={workspaceId}
                            currentUserId={currentUserId}
                            members={members}
                            onPhasesLoad={onPhasesLoad}
                            onSubmit={handleTaskFormSubmit}
                        />
                    </>
                )}
                <Dialog open={Boolean(selectedRestDay)} onOpenChange={(open) => !open && setSelectedRestDay(null)}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                    <Palmtree className="h-4 w-4" />
                                </span>
                                休息日
                            </DialogTitle>
                            <DialogDescription>
                                {selectedRestDay?.restDayDate ? formatRestDayDate(selectedRestDay.restDayDate) : '团队自定义休息日'}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 text-sm">
                            <div className="flex items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3 py-2">
                                <span className="text-muted-foreground">类型</span>
                                <span className="font-medium text-foreground">{getRestDayTypeLabel(selectedRestDay?.restDayType)}</span>
                            </div>
                            <div className="space-y-2">
                                <div className="text-xs font-medium text-muted-foreground">详情</div>
                                <div className="min-h-20 rounded-md border border-border/60 bg-background px-3 py-2 leading-6 text-foreground">
                                    {selectedRestDay?.restDayDetail?.trim() || '暂无详情'}
                                </div>
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            </div>

            {/* 拖拽覆盖层 - 放在 DndContext 根级别确保在所有元素上方 */}
            <DragOverlay dropAnimation={null} style={{ zIndex: 9999 }}>
                {activeTask && (() => {
                    // Calculate task height
                    let height = DEFAULT_DURATION_MINUTES / 60 * HOUR_HEIGHT
                    if (activeTask.startTime && activeTask.endTime) {
                        const start = new Date(activeTask.startTime).getTime()
                        const end = new Date(activeTask.endTime).getTime()
                        const durationMs = end - start
                        height = (durationMs / (60 * 60 * 1000)) * HOUR_HEIGHT
                    }

                    const isCompleted = activeTask.status === 'DONE'
                    const color = taskColors.get(activeTask.id) || PERSONAL_TASK_COLOR

                    return (
                        <div
                            className={cn(
                                "rounded-lg border-l-4 px-2 py-1 shadow-lg",
                                // isCompleted ? COMPLETED_TASK_COLOR : color // Removed this class
                            )}
                            style={{
                                height: Math.max(QUARTER_HEIGHT, height),
                                width: activeTaskWidth || 200,
                                backgroundColor: isCompleted ? `${COMPLETED_TASK_COLOR}40` : `${color}40`, // Hex + Alpha for background
                                borderLeft: `4px solid ${isCompleted ? COMPLETED_TASK_COLOR : color}`, // Hex for border
                            }}
                        >
                            <div className="flex items-start gap-1 h-full overflow-hidden">
                                <div
                                    className={cn(
                                        "flex-shrink-0 w-3 h-3 mt-0.5 rounded-full transition-colors z-20",
                                        "flex items-center justify-center hover:bg-black/10",
                                    )}
                                    style={{
                                        borderColor: isCompleted ? COMPLETED_TASK_COLOR : color, // Hex for border
                                        borderWidth: '1px',
                                        borderStyle: 'solid',
                                        backgroundColor: isCompleted ? COMPLETED_TASK_COLOR : 'transparent', // Hex for background
                                    }}
                                >
                                    {isCompleted && <Check className="w-2 h-2 text-white" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className={cn(
                                        "text-xs font-medium truncate",
                                        isCompleted && "line-through"
                                    )}>{activeTask.title}</div>
                                    {height > 40 && activeTask.startTime && activeTask.endTime && (
                                        <div className="text-[10px] opacity-70">
                                            {formatTime(new Date(activeTask.startTime))} - {formatTime(new Date(activeTask.endTime))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )
                })()}
            </DragOverlay>
        </DndContext>
    )
}
