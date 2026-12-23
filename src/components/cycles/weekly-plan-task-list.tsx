'use client'

import * as React from 'react'
import { differenceInDays, format, isToday, isYesterday } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Check, ChevronDown, Copy, MoreHorizontal, Pencil } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { formatTaskCode } from '@/lib/identifier'
import { buildTaskDetailUrl, type TaskDetailReturnTrailItem } from '@/lib/navigation/task-detail'
import { PrioritySignal } from '@/components/task/priority-signal'
import { StatusToggle } from '@/components/task/status-toggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { updateTask, updateTaskStatus } from '@/app/actions/task'
import type { WeeklyPlanTaskData } from '@/app/actions/weekly-plan'
import type { TaskPriority, TaskStatus } from '@prisma/client'
import { useElementWidth } from '@/hooks/use-element-width'
import { toast } from 'sonner'

interface WeeklyPlanTaskListProps {
    tasks: WeeklyPlanTaskData[]
    className?: string
    onRefresh: () => Promise<void>
    taskDetailReturnTrail?: TaskDetailReturnTrailItem[]
}

export function WeeklyPlanTaskList({ tasks, className, onRefresh, taskDetailReturnTrail = [] }: WeeklyPlanTaskListProps) {
    const router = useRouter()
    const listRef = React.useRef<HTMLDivElement>(null)
    const listWidth = useElementWidth(listRef)
    const [openOverflowTaskId, setOpenOverflowTaskId] = React.useState<string | null>(null)
    const [copiedTaskId, setCopiedTaskId] = React.useState<string | null>(null)
    const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(new Set())

    const taskGroups = React.useMemo(() => {
        const grouped = new Map<string, WeeklyPlanTaskData[]>()
        const sortedTasks = [...tasks].sort((a, b) => getTaskGroupDate(b).getTime() - getTaskGroupDate(a).getTime())

        for (const task of sortedTasks) {
            const title = getTaskGroupTitle(task)
            const existing = grouped.get(title) ?? []
            existing.push(task)
            grouped.set(title, existing)
        }

        return Array.from(grouped.entries()).map(([title, groupTasks]) => ({
            title,
            tasks: groupTasks,
        }))
    }, [tasks])

    const toggleGroup = React.useCallback((title: string) => {
        setCollapsedGroups((prev) => {
            const next = new Set(prev)
            if (next.has(title)) {
                next.delete(title)
            } else {
                next.add(title)
            }
            return next
        })
    }, [])

    const handleStatusChange = async (taskId: string, status: TaskStatus) => {
        try {
            await updateTaskStatus(taskId, status)
            await onRefresh()
        } catch (error) {
            console.error('Failed to update task status:', error)
            toast.error('更新状态失败')
        }
    }

    const handlePriorityChange = async (taskId: string, priority: TaskPriority) => {
        try {
            await updateTask(taskId, { priority })
            await onRefresh()
        } catch (error) {
            console.error('Failed to update task priority:', error)
            toast.error('更新优先级失败')
        }
    }

    const openTaskDetail = React.useCallback((taskId: string) => {
        router.push(buildTaskDetailUrl({
            taskId,
            returnTrail: taskDetailReturnTrail,
        }))
    }, [router, taskDetailReturnTrail])

    if (tasks.length === 0) {
        return (
            <div className={cn('px-1 py-12 text-center', className)}>
                <div className="text-sm font-medium text-foreground">本周期暂无指派给我的任务</div>
                <div className="mt-1 text-sm text-muted-foreground">任务加入当前周计划后会出现在这里。</div>
            </div>
        )
    }

    return (
        <div ref={listRef} className={cn('overflow-hidden bg-transparent', className)}>
            <div className="px-2 py-2.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                本周期任务
            </div>
            <div>
                {taskGroups.map((group, index) => (
                    <div key={group.title}>
                        <div
                            className={cn(
                                'group/header flex h-7 cursor-pointer select-none items-center gap-2 bg-muted/30 px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50',
                                index > 0 && 'mt-2'
                            )}
                            onClick={() => toggleGroup(group.title)}
                        >
                            <div className="rounded-sm p-1 text-muted-foreground/50 transition-colors group-hover/header:bg-muted-foreground/10 group-hover/header:text-muted-foreground">
                                <ChevronDown
                                    className={cn(
                                        'h-3.5 w-3.5 transition-transform duration-200',
                                        collapsedGroups.has(group.title) && '-rotate-90'
                                    )}
                                />
                            </div>
                            <h3>{group.title}</h3>
                            <Badge variant="secondary" className="h-4 min-w-5 justify-center border-0 bg-transparent px-1.5 text-[10px] font-normal text-muted-foreground/70">
                                {group.tasks.length}
                            </Badge>
                        </div>
                        <div
                            className={cn(
                                'overflow-hidden transition-all duration-200 ease-in-out',
                                collapsedGroups.has(group.title) ? 'max-h-0 opacity-0' : 'max-h-[5000px] opacity-100'
                            )}
                        >
                            {group.tasks.map((task) => {
                            const showTaskCode = listWidth === 0 || listWidth >= 700
                            const showDate = listWidth === 0 || listWidth >= 980
                            const showProject = listWidth === 0 || listWidth >= 920
                            const hasOverflowMeta = !showTaskCode || !showDate || (!showProject && Boolean(task.project))
                            const taskCode = formatTaskCode(task.number)

                            return (
                                <div
                                    key={task.id}
                                    onClick={() => openTaskDetail(task.id)}
                                    className={cn(
                                        'group flex min-w-0 items-center gap-2 py-2.5 pr-3 transition-colors hover:bg-muted/50 cursor-pointer',
                                        'pl-4 sm:gap-3 sm:pl-6 sm:pr-6 xl:pl-9 xl:pr-12'
                                    )}
                                >
                                    <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
                                        <PrioritySignal
                                            priority={task.priority}
                                            onChange={(priority) => handlePriorityChange(task.id, priority)}
                                        />
                                    </div>

                                    <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
                                        <StatusToggle
                                            status={task.status}
                                            onChange={(status) => handleStatusChange(task.id, status)}
                                        />
                                    </div>

                                    {showTaskCode && (
                                        <div
                                            className="shrink-0 flex items-center gap-1 group/taskid w-14"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <span className="text-xs font-mono text-muted-foreground">
                                                {taskCode}
                                            </span>
                                            <button
                                                onClick={() => {
                                                    navigator.clipboard.writeText(taskCode)
                                                    setCopiedTaskId(task.id)
                                                    setTimeout(() => setCopiedTaskId(null), 1000)
                                                }}
                                                className={cn(
                                                    'p-0.5 rounded transition-all',
                                                    copiedTaskId === task.id
                                                        ? 'text-green-500 opacity-100'
                                                        : 'hover:bg-muted-foreground/10 text-muted-foreground/40 hover:text-muted-foreground opacity-0 group-hover/taskid:opacity-100'
                                                )}
                                                title="复制任务编号"
                                            >
                                                {copiedTaskId === task.id ? (
                                                    <Check className="h-3 w-3" />
                                                ) : (
                                                    <Copy className="h-3 w-3" />
                                                )}
                                            </button>
                                        </div>
                                    )}

                                    <div
                                        className={cn(
                                            'min-w-0 flex-1 text-sm text-foreground',
                                            task.status === 'ARCHIVED' && 'line-through text-muted-foreground'
                                        )}
                                        style={listWidth >= 360 ? { minWidth: '16em' } : undefined}
                                    >
                                        <div className={cn(
                                            'truncate',
                                            task.status === 'DONE' && 'line-through text-muted-foreground'
                                        )}>
                                            {task.title}
                                        </div>
                                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground lg:hidden">
                                            {task.project && !showProject && (
                                                <Badge
                                                    variant="secondary"
                                                    className="flex max-w-[120px] items-center gap-1 text-[10px] font-normal"
                                                >
                                                    <span
                                                        className="h-2 w-2 shrink-0 rounded-full"
                                                        style={{ backgroundColor: task.project.color || '#94A3B8' }}
                                                    />
                                                    <span className="truncate">{task.project.name}</span>
                                                </Badge>
                                            )}
                                            {!showDate && <span>{formatTaskSchedule(task)}</span>}
                                        </div>
                                    </div>

                                    {showDate && (
                                        <div className="hidden w-[140px] shrink-0 whitespace-nowrap text-xs text-muted-foreground sm:block">
                                            {formatTaskSchedule(task)}
                                        </div>
                                    )}

                                    {showProject && (
                                        <div className="hidden w-[120px] shrink-0 md:block">
                                            {task.project ? (
                                                <Badge variant="secondary" className="flex w-fit max-w-[120px] items-center gap-1 text-xs font-normal">
                                                    <span
                                                        className="h-2 w-2 shrink-0 rounded-full"
                                                        style={{ backgroundColor: task.project.color || '#94A3B8' }}
                                                    />
                                                    <span className="truncate">{task.project.name}</span>
                                                </Badge>
                                            ) : (
                                                <div />
                                            )}
                                        </div>
                                    )}

                                    <div className="shrink-0" onClick={(event) => event.stopPropagation()}>
                                        <Popover
                                            open={openOverflowTaskId === task.id}
                                            onOpenChange={(open) => setOpenOverflowTaskId(open ? task.id : null)}
                                        >
                                            <PopoverTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className={cn(
                                                        'h-7 w-7 transition-opacity',
                                                        openOverflowTaskId === task.id
                                                            ? 'opacity-100'
                                                            : 'opacity-0 group-hover:opacity-100'
                                                    )}
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent align="end" className="w-72 p-3" onClick={(event) => event.stopPropagation()}>
                                                <div className="space-y-3">
                                                    {!showTaskCode && (
                                                        <div className="flex items-center justify-between text-xs">
                                                            <span className="text-muted-foreground">任务编号</span>
                                                            <span className="font-mono text-foreground">{taskCode}</span>
                                                        </div>
                                                    )}
                                                    {!showDate && (
                                                        <div className="flex items-center justify-between text-sm">
                                                            <span className="text-muted-foreground">时间</span>
                                                            <span className="max-w-[180px] truncate text-right">{formatTaskSchedule(task)}</span>
                                                        </div>
                                                    )}
                                                    {!showProject && task.project && (
                                                        <div className="flex items-center justify-between gap-3 text-sm">
                                                            <span className="shrink-0 text-muted-foreground">项目</span>
                                                            <Badge variant="secondary" className="max-w-[180px] text-xs font-normal flex items-center gap-1">
                                                                <span
                                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                                    style={{ backgroundColor: task.project.color || '#94A3B8' }}
                                                                />
                                                                <span className="truncate">{task.project.name}</span>
                                                            </Badge>
                                                        </div>
                                                    )}
                                                    <div className={cn('space-y-1', hasOverflowMeta && 'pt-2')}>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 w-full justify-start px-2 text-sm"
                                                            onClick={() => {
                                                                setOpenOverflowTaskId(null)
                                                                openTaskDetail(task.id)
                                                            }}
                                                        >
                                                            <Pencil className="mr-2 h-4 w-4" />
                                                            编辑
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 w-full justify-start px-2 text-sm"
                                                            onClick={() => {
                                                                navigator.clipboard.writeText(taskCode)
                                                                setOpenOverflowTaskId(null)
                                                                setCopiedTaskId(task.id)
                                                                setTimeout(() => setCopiedTaskId(null), 1000)
                                                            }}
                                                        >
                                                            <Copy className="mr-2 h-4 w-4" />
                                                            复制编号
                                                        </Button>
                                                    </div>
                                                </div>
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                </div>
                            )
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}

function getTaskGroupDate(task: WeeklyPlanTaskData) {
    return new Date(task.startTime || task.dueDate || task.createdAt)
}

function getTaskGroupTitle(task: WeeklyPlanTaskData) {
    const date = getTaskGroupDate(task)

    if (isToday(date)) return '今天'
    if (isYesterday(date)) return '昨天'

    const days = differenceInDays(new Date(), date)
    if (days < 30 && days > 0) return `${days} 天前`
    if (days === 0) return '今天'

    return format(date, 'yyyy年M月d日', { locale: zhCN })
}

function formatTaskSchedule(task: WeeklyPlanTaskData) {
    if (task.startTime && task.dueDate) {
        const start = new Date(task.startTime)
        const due = new Date(task.dueDate)
        const sameDay = start.toDateString() === due.toDateString()

        if (sameDay) {
            return `${format(start, 'M/d HH:mm', { locale: zhCN })} - ${format(due, 'HH:mm', { locale: zhCN })}`
        }

        return `${format(start, 'M/d HH:mm', { locale: zhCN })} - ${format(due, 'M/d HH:mm', { locale: zhCN })}`
    }

    if (task.startTime) {
        return format(new Date(task.startTime), 'M/d HH:mm', { locale: zhCN })
    }

    if (task.dueDate) {
        return format(new Date(task.dueDate), 'M/d HH:mm', { locale: zhCN })
    }

    return format(new Date(task.createdAt), 'M/d', { locale: zhCN })
}
