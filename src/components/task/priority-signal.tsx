'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Check } from 'lucide-react'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { type TaskPriority } from '@prisma/client'

// 优先级映射
const PRIORITY_LEVELS: Record<TaskPriority, number> = {
    URGENT: 3,
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1,
    NONE: 0,
}

// 选项配置
const PRIORITY_OPTIONS: { value: TaskPriority; label: string; level: number }[] = [
    { value: 'HIGH', label: '高', level: 3 },
    { value: 'MEDIUM', label: '中', level: 2 },
    { value: 'LOW', label: '低', level: 1 },
    { value: 'NONE', label: '无优先级', level: 0 },
]

interface PrioritySignalProps {
    priority: TaskPriority
    onChange?: (priority: TaskPriority) => void
    readonly?: boolean
    className?: string
    showLabel?: boolean
}

// 标签映射
const PRIORITY_LABELS: Record<TaskPriority, string> = {
    URGENT: '紧急',
    HIGH: '高',
    MEDIUM: '中',
    LOW: '低',
    NONE: '优先级',
}

export function PrioritySignal({ priority, onChange, readonly = false, className, showLabel = false }: PrioritySignalProps) {
    const level = PRIORITY_LEVELS[priority] || 0

    const SignalIcon = (
        <div className="flex items-end gap-[1.5px] h-3.5 w-3.5">
            {/* Bar 1 - Low */}
            <div
                className={cn(
                    "w-[3px] rounded-[1px] transition-colors",
                    "h-[40%]",
                    level >= 1 ? "bg-foreground" : "bg-muted-foreground/30"
                )}
            />
            {/* Bar 2 - Medium */}
            <div
                className={cn(
                    "w-[3px] rounded-[1px] transition-colors",
                    "h-[70%]",
                    level >= 2 ? "bg-foreground" : "bg-muted-foreground/30"
                )}
            />
            {/* Bar 3 - High */}
            <div
                className={cn(
                    "w-[3px] rounded-[1px] transition-colors",
                    "h-full",
                    level >= 3 ? "bg-foreground" : "bg-muted-foreground/30"
                )}
            />
        </div>
    )

    if (readonly || !onChange) {
        return (
            <div className={cn("flex items-center gap-2 p-1", className)} title={`Priority: ${priority}`}>
                {SignalIcon}
                {showLabel && <span className="text-xs text-muted-foreground">{PRIORITY_LABELS[priority]}</span>}
            </div>
        )
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    className={cn(
                        "flex items-center justify-center rounded hover:bg-muted/50 transition-colors outline-none focus:bg-muted/50",
                        showLabel ? "gap-2 px-2 py-1.5 hover:bg-muted w-auto" : "p-1",
                        "data-[state=open]:bg-muted/50",
                        className
                    )}
                    onClick={(e) => e.stopPropagation()}
                >
                    {SignalIcon}
                    {showLabel && <span className="text-xs text-muted-foreground">{PRIORITY_LABELS[priority]}</span>}
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[140px]">
                {PRIORITY_OPTIONS.map((option) => (
                    <DropdownMenuItem
                        key={option.value}
                        onClick={(e) => {
                            e.stopPropagation()
                            onChange(option.value)
                        }}
                        className="flex items-center gap-2"
                    >
                        <div className="flex items-end gap-[1.5px] h-3.5 w-3.5">
                            <div className={cn("w-[2.5px] rounded-[0.5px] h-[40%]", option.level >= 1 ? "bg-foreground" : "bg-muted-foreground/30")} />
                            <div className={cn("w-[2.5px] rounded-[0.5px] h-[70%]", option.level >= 2 ? "bg-foreground" : "bg-muted-foreground/30")} />
                            <div className={cn("w-[2.5px] rounded-[0.5px] h-full", option.level >= 3 ? "bg-foreground" : "bg-muted-foreground/30")} />
                        </div>
                        <span className="text-xs flex-1">{option.label}</span>
                        {priority === option.value && <Check className="h-3.5 w-3.5" />}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
