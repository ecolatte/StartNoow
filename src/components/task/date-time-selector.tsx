'use client'

import * as React from 'react'
import { Calendar as CalendarIcon, X } from 'lucide-react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar } from '@/components/ui/calendar'
import { cn } from '@/lib/utils'

interface DateTimeSelectorProps {
    value: Date | null
    onChange: (date: Date | null) => void
    placeholder?: string
    icon?: React.ElementType
    className?: string
    showTime?: boolean
}

export function DateTimeSelector({
    value,
    onChange,
    placeholder = '选择日期',
    icon: Icon = CalendarIcon,
    className,
    showTime = true
}: DateTimeSelectorProps) {
    const [open, setOpen] = React.useState(false)

    const handleClear = (e: React.MouseEvent) => {
        e.stopPropagation()
        onChange(null)
        setOpen(false)
    }

    const handleSelect = (date: Date | undefined) => {
        onChange(date || null)
        // Only close popover if not showing time, or if user wants to close manually?
        // With time picker, user needs to adjust time after picking date.
        // So we shouldn't auto close immediately if showTime is true?
        // But current Calendar implementation selects date immediately.
        // Usually we want to keep it open.
        if (!showTime) {
            setOpen(false)
        }
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                        "justify-start px-2 h-8 text-muted-foreground font-normal hover:text-foreground min-w-0 max-w-full",
                        className
                    )}
                >
                    <Icon className="w-4 h-4 mr-2" />
                    <span className="min-w-0 flex-1 whitespace-nowrap overflow-x-auto">
                        {value ? format(value, showTime ? 'M月d日 HH:mm' : 'M月d日', { locale: zhCN }) : placeholder}
                    </span>
                    {value && (
                        <X
                            className="w-3 h-3 ml-2 hover:text-destructive shrink-0"
                            onClick={handleClear}
                            role="button"
                            aria-label="Clear date"
                        />
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                    selected={value || undefined}
                    onSelect={handleSelect}
                    showTime={showTime}
                />
            </PopoverContent>
        </Popover>
    )
}
