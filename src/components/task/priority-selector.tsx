'use client'

import * as React from 'react'
import { AlertTriangle, SignalHigh, SignalMedium, SignalLow, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import type { TaskPriority } from '@prisma/client'

export const PRIORITY_CONFIG: Record<TaskPriority, { label: string; color: string; icon: React.ElementType; level: number }> = {
    URGENT: { label: '紧急', color: '#EF4444', icon: AlertTriangle, level: 3 },
    HIGH: { label: '高', color: '#F97316', icon: SignalHigh, level: 3 },
    MEDIUM: { label: '中', color: '#EAB308', icon: SignalMedium, level: 2 },
    LOW: { label: '低', color: '#3B82F6', icon: SignalLow, level: 1 },
    NONE: { label: '无', color: '#6B7280', icon: Minus, level: 0 },
}

const PRIORITY_ORDER: TaskPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']

interface PrioritySelectorProps {
    value: TaskPriority
    onChange: (value: TaskPriority) => void
    size?: 'sm' | 'default'
}

export function PrioritySelector({ value, onChange, size = 'default' }: PrioritySelectorProps) {
    const [open, setOpen] = React.useState(false)
    const config = PRIORITY_CONFIG[value]
    const Icon = config.icon

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size={size === 'sm' ? 'sm' : 'default'}
                    className={cn(
                        'gap-1.5 px-2',
                        size === 'sm' && 'h-7 text-xs'
                    )}
                >
                    <Icon className="h-4 w-4" style={{ color: config.color }} />
                    <span className="hidden sm:inline">{config.label}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-40 p-1" align="start">
                {PRIORITY_ORDER.map((priority) => {
                    const cfg = PRIORITY_CONFIG[priority]
                    const PriorityIcon = cfg.icon
                    return (
                        <button
                            key={priority}
                            onClick={() => {
                                onChange(priority)
                                setOpen(false)
                            }}
                            className={cn(
                                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm',
                                'hover:bg-accent transition-colors',
                                value === priority && 'bg-accent'
                            )}
                        >
                            <PriorityIcon className="h-4 w-4" style={{ color: cfg.color }} />
                            <span>{cfg.label}</span>
                        </button>
                    )
                })}
            </PopoverContent>
        </Popover>
    )
}
