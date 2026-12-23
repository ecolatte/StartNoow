'use client'

import * as React from 'react'
import { Milestone, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'

export interface PhaseData {
    id: string
    name: string
    status: string
}

interface PhaseSelectorProps {
    value: string | null
    onChange: (value: string | null) => void
    phases: PhaseData[]
    size?: 'sm' | 'default'
    disabled?: boolean
    placeholder?: string
}

export function PhaseSelector({
    value,
    onChange,
    phases,
    size = 'default',
    disabled = false,
    placeholder = '阶段'
}: PhaseSelectorProps) {
    const [open, setOpen] = React.useState(false)

    const selectedPhase = phases.find(p => p.id === value)

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'IN_PROGRESS': return '#3B82F6'
            case 'COMPLETED': return '#22C55E'
            default: return '#6B7280'
        }
    }

    const getStatusLabel = (status: string) => {
        switch (status) {
            case 'IN_PROGRESS': return '进行中'
            case 'COMPLETED': return '已完成'
            default: return '计划中'
        }
    }

    if (disabled || phases.length === 0) {
        return null
    }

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
                    {selectedPhase ? (
                        <>
                            <Milestone className="h-4 w-4" style={{ color: getStatusColor(selectedPhase.status) }} />
                            <span className="hidden sm:inline max-w-24 truncate">{selectedPhase.name}</span>
                        </>
                    ) : (
                        <>
                            <Milestone className="h-4 w-4 text-muted-foreground" />
                            <span className="hidden sm:inline text-muted-foreground">{placeholder}</span>
                        </>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-1" align="start">
                {value && (
                    <button
                        onClick={() => {
                            onChange(null)
                            setOpen(false)
                        }}
                        className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent transition-colors"
                    >
                        <X className="h-4 w-4" />
                        <span>移除阶段</span>
                    </button>
                )}

                <div className="max-h-48 overflow-y-auto">
                    {phases.length === 0 ? (
                        <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                            暂无阶段
                        </div>
                    ) : (
                        phases.map((phase) => (
                            <button
                                key={phase.id}
                                onClick={() => {
                                    onChange(phase.id)
                                    setOpen(false)
                                }}
                                className={cn(
                                    'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm',
                                    'hover:bg-accent transition-colors',
                                    value === phase.id && 'bg-accent'
                                )}
                            >
                                <Milestone className="h-4 w-4" style={{ color: getStatusColor(phase.status) }} />
                                <div className="flex-1 text-left">
                                    <div className="truncate">{phase.name}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {getStatusLabel(phase.status)}
                                    </div>
                                </div>
                            </button>
                        ))
                    )}
                </div>
            </PopoverContent>
        </Popover>
    )
}
