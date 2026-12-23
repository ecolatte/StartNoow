'use client'

import * as React from 'react'
import { CircleDot, Loader2, CheckCircle2, Archive, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import type { TaskStatus } from '@prisma/client'

// 自定义延期状态图标：圆形中间带一条短横线
const CircleMinus = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
    <svg viewBox="0 0 24 24" className={className} style={style} fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
        <path d="M8 12H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
)

export const STATUS_CONFIG: Record<TaskStatus, { label: string; color: string; icon: React.ElementType }> = {
    BACKLOG: { label: '延期', color: '#EF4444', icon: CircleMinus },
    TODO: { label: '未启动', color: '#8B5CF6', icon: CircleDot },
    IN_PROGRESS: { label: '进行中', color: '#F59E0B', icon: Loader2 },
    DONE: { label: '完成', color: '#22C55E', icon: CheckCircle2 },
    ARCHIVED: { label: '取消', color: '#9CA3AF', icon: Archive },
    DELETED: { label: '已删除', color: '#EF4444', icon: Trash2 },
}

const STATUS_ORDER: TaskStatus[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED']

interface StatusSelectorProps {
    value: TaskStatus
    onChange: (value: TaskStatus) => void
    size?: 'sm' | 'default'
    showArchived?: boolean
}

export function StatusSelector({ value, onChange, size = 'default', showArchived = true }: StatusSelectorProps) {
    const [open, setOpen] = React.useState(false)
    const config = STATUS_CONFIG[value]
    const Icon = config.icon

    const statuses = showArchived ? STATUS_ORDER : STATUS_ORDER.filter(s => s !== 'ARCHIVED')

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
                {statuses.map((status) => {
                    const cfg = STATUS_CONFIG[status]
                    const StatusIcon = cfg.icon
                    return (
                        <button
                            key={status}
                            onClick={() => {
                                onChange(status)
                                setOpen(false)
                            }}
                            className={cn(
                                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm',
                                'hover:bg-accent transition-colors',
                                value === status && 'bg-accent'
                            )}
                        >
                            <StatusIcon className="h-4 w-4" style={{ color: cfg.color }} />
                            <span>{cfg.label}</span>
                        </button>
                    )
                })}
            </PopoverContent>
        </Popover>
    )
}
