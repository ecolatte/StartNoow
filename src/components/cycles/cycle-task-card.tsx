'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { TaskLoadBadge } from './irs-progress'
import {
    Circle,
    CircleCheck,
    CircleDot,
    Clock,
    GripVertical,
    MoreHorizontal,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { CycleTaskData } from '@/app/actions/cycle'
import { calculateTaskLoad } from '@/lib/math/irs-engine'

interface CycleTaskCardProps {
    task: CycleTaskData
    onStatusChange?: (taskId: string, done: boolean) => void
    onRemove?: (taskId: string) => void
    onEdit?: (taskId: string) => void
    draggable?: boolean
    className?: string
}

const STATUS_ICONS = {
    BACKLOG: Circle,
    TODO: Circle,
    IN_PROGRESS: CircleDot,
    DONE: CircleCheck,
    ARCHIVED: CircleCheck,
    DELETED: Circle,
}

const STATUS_COLORS = {
    BACKLOG: 'text-muted-foreground',
    TODO: 'text-muted-foreground',
    IN_PROGRESS: 'text-blue-500',
    DONE: 'text-green-500',
    ARCHIVED: 'text-zinc-400',
    DELETED: 'text-destructive',
}

const PRIORITY_COLORS = {
    URGENT: 'bg-red-500',
    HIGH: 'bg-orange-500',
    MEDIUM: 'bg-yellow-500',
    LOW: 'bg-blue-500',
    NONE: 'bg-transparent',
}

export function CycleTaskCard({
    task,
    onStatusChange,
    onRemove,
    onEdit,
    draggable = false,
    className,
}: CycleTaskCardProps) {
    const StatusIcon = STATUS_ICONS[task.status] || Circle
    const priorityColor = PRIORITY_COLORS[task.priority as keyof typeof PRIORITY_COLORS] || 'bg-transparent'

    const loadScore = task.loadScore ?? calculateTaskLoad({
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        estimate: task.estimate ?? undefined,
    })

    const isDone = task.status === 'DONE' || task.status === 'ARCHIVED'

    return (
        <div
            className={cn(
                'group flex items-center gap-2 px-3 py-2.5 rounded-lg border bg-card',
                'hover:border-border/80 hover:shadow-sm transition-all',
                isDone && 'opacity-60',
                className
            )}
        >
            {/* 拖拽手柄 */}
            {draggable && (
                <div className="cursor-grab opacity-0 group-hover:opacity-50 transition-opacity">
                    <GripVertical className="h-4 w-4 text-muted-foreground" />
                </div>
            )}

            {/* 优先级指示器 */}
            {priorityColor !== 'bg-transparent' && (
                <div className={cn('w-1 h-8 rounded-full', priorityColor)} />
            )}

            {/* 状态复选框 */}
            <button
                onClick={() => onStatusChange?.(task.id, !isDone)}
                className="flex-shrink-0"
            >
                <StatusIcon className={cn('h-4 w-4', STATUS_COLORS[task.status])} />
            </button>

            {/* 任务内容 */}
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                    <span className={cn(
                        'text-sm font-medium truncate',
                        isDone && 'line-through text-muted-foreground'
                    )}>
                        {task.title}
                    </span>
                </div>

                {/* 元信息行 */}
                <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                    {task.project && (
                        <span className="truncate max-w-[120px]">{task.project.name}</span>
                    )}
                    {task.dueDate && (
                        <span className="flex items-center gap-0.5">
                            <Clock className="h-3 w-3" />
                            {formatDate(task.dueDate)}
                        </span>
                    )}
                </div>
            </div>

            {/* 负载分数 */}
            <TaskLoadBadge load={loadScore} />

            {/* 指派人 */}
            {task.assignee && (
                <Avatar className="h-6 w-6">
                    <AvatarImage src={task.assignee.avatarUrl || ''} />
                    <AvatarFallback className="text-xs">
                        {task.assignee.name?.charAt(0) || '?'}
                    </AvatarFallback>
                </Avatar>
            )}

            {/* 操作菜单 */}
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                        <MoreHorizontal className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onEdit?.(task.id)}>
                        编辑任务
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onStatusChange?.(task.id, !isDone)}>
                        {isDone ? '标记为未完成' : '标记为完成'}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        onClick={() => onRemove?.(task.id)}
                        className="text-red-600"
                    >
                        从周期中移除
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    )
}

/**
 * 周期任务列表分组标题
 */
interface TaskGroupHeaderProps {
    title: string
    count: number
    totalLoad?: number
    className?: string
}

export function TaskGroupHeader({ title, count, totalLoad, className }: TaskGroupHeaderProps) {
    return (
        <div className={cn(
            'flex items-center justify-between py-2 px-1',
            className
        )}>
            <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-muted-foreground">{title}</span>
                <Badge variant="secondary" className="h-5 px-1.5 text-xs">
                    {count}
                </Badge>
            </div>
            {totalLoad !== undefined && (
                <span className="text-xs text-muted-foreground">
                    负载: {totalLoad.toFixed(1)}
                </span>
            )}
        </div>
    )
}

function formatDate(date: Date): string {
    const d = new Date(date)
    const today = new Date()
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    if (d.toDateString() === today.toDateString()) {
        return '今天'
    }
    if (d.toDateString() === tomorrow.toDateString()) {
        return '明天'
    }

    return `${d.getMonth() + 1}/${d.getDate()}`
}
