'use client'

import * as React from 'react'
import { Calendar as CalendarIcon } from 'lucide-react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
    applyTime,
    resolveAutoEndOnStartTimeChange,
    resolveRangeForTimeFieldChange,
    type DateTimeRangeValue,
} from './date-time-range-picker-utils'

export interface DateTimeRangePickerProps {
    value: DateTimeRangeValue
    onChange: (value: DateTimeRangeValue) => void | Promise<void>
    showTime?: boolean
    requireEndAfterStart?: boolean
    minEndOffsetMs?: number
    placeholder?: string
    startLabel?: string
    endLabel?: string
    display?: 'singleLine' | 'twoLine'
    icon?: React.ElementType
    disabled?: boolean
    buttonVariant?: React.ComponentProps<typeof Button>['variant']
    buttonSize?: React.ComponentProps<typeof Button>['size']
    buttonClassName?: string
    contentAlign?: React.ComponentProps<typeof PopoverContent>['align']
    deferOnChange?: boolean
}

export function DateTimeRangePicker({
    value,
    onChange,
    showTime = false,
    requireEndAfterStart = false,
    minEndOffsetMs,
    placeholder = '选择时间范围',
    startLabel = '开始',
    endLabel = '结束',
    display = 'singleLine',
    icon: Icon = CalendarIcon,
    disabled = false,
    buttonVariant = 'outline',
    buttonSize = 'sm',
    buttonClassName,
    contentAlign = 'start',
    deferOnChange = false,
}: DateTimeRangePickerProps) {
    const [open, setOpen] = React.useState(false)
    const [hasManuallyChangedEndTime, setHasManuallyChangedEndTime] = React.useState(Boolean(value.end))
    const valueStartTime = value.start?.getTime() ?? null
    const valueEndTime = value.end?.getTime() ?? null
    const [draftValue, setDraftValue] = React.useState<DateTimeRangeValue>(() => ({
        start: value.start ? new Date(value.start) : null,
        end: value.end ? new Date(value.end) : null,
    }))

    const [startHour, setStartHour] = React.useState<number>(value.start ? value.start.getHours() : 9)
    const [startMinute, setStartMinute] = React.useState<number>(value.start ? value.start.getMinutes() : 0)
    const [endHour, setEndHour] = React.useState<number>(value.end ? value.end.getHours() : 10)
    const [endMinute, setEndMinute] = React.useState<number>(value.end ? value.end.getMinutes() : 0)

    const effectiveMinOffsetMs = React.useMemo(() => {
        if (!requireEndAfterStart) return 0
        return Math.max(60_000, minEndOffsetMs ?? 60_000)
    }, [minEndOffsetMs, requireEndAfterStart])

    const fmt = showTime ? 'M/d HH:mm' : 'M月d日'

    React.useEffect(() => {
        const nextValue = {
            start: valueStartTime !== null ? new Date(valueStartTime) : null,
            end: valueEndTime !== null ? new Date(valueEndTime) : null,
        }

        setDraftValue(nextValue)

        if (nextValue.start) {
            setStartHour(nextValue.start.getHours())
            setStartMinute(nextValue.start.getMinutes())
        }
        if (nextValue.end) {
            setEndHour(nextValue.end.getHours())
            setEndMinute(nextValue.end.getMinutes())
        }
    }, [valueEndTime, valueStartTime])

    const emitChange = React.useCallback((nextValue: DateTimeRangeValue) => {
        const normalizedValue = {
            start: nextValue.start ? new Date(nextValue.start) : null,
            end: nextValue.end ? new Date(nextValue.end) : null,
        }
        setDraftValue(normalizedValue)

        const notifyChange = () => {
            try {
                const result = onChange(normalizedValue)
                if (result && typeof result.catch === 'function') {
                    result.catch((error) => {
                        console.error('Failed to update date range:', error)
                    })
                }
            } catch (error) {
                console.error('Failed to update date range:', error)
            }
        }

        if (deferOnChange) {
            React.startTransition(notifyChange)
            return
        }

        notifyChange()
    }, [deferOnChange, onChange])

    const startText = React.useMemo(() => {
        return draftValue.start ? format(draftValue.start, fmt, { locale: zhCN }) : null
    }, [draftValue.start, fmt])
    const endText = React.useMemo(() => {
        return draftValue.end ? format(draftValue.end, fmt, { locale: zhCN }) : null
    }, [draftValue.end, fmt])
    const buttonText = React.useMemo(() => {
        if (startText && endText) return `${startText} - ${endText}`
        if (startText) return `${startLabel}: ${startText}`
        if (endText) return `${endLabel}: ${endText}`
        return placeholder
    }, [endLabel, endText, placeholder, startLabel, startText])

    const handleOpenChange = (nextOpen: boolean) => {
        setOpen(nextOpen)
        if (nextOpen) {
            setHasManuallyChangedEndTime(Boolean(draftValue.end))
        }
    }

    const handleClearSelection = (e: React.MouseEvent, closePopover: boolean) => {
        e.stopPropagation()
        setHasManuallyChangedEndTime(false)
        emitChange({ start: null, end: null })
        if (closePopover) {
            setOpen(false)
        }
    }

    const ensureValidEnd = (nextStart: Date | null, nextEnd: Date | null) => {
        if (!requireEndAfterStart || !nextStart || !nextEnd) return nextEnd
        if (nextEnd.getTime() > nextStart.getTime()) return nextEnd
        return new Date(nextStart.getTime() + effectiveMinOffsetMs)
    }

    const handleSelectRange = (range: { start?: Date; end?: Date }) => {
        setHasManuallyChangedEndTime(false)

        const rawStart = range.start ? new Date(range.start) : null
        const rawEnd = range.end ? new Date(range.end) : null

        const nextStart = rawStart
            ? (showTime ? applyTime(rawStart, startHour, startMinute) : applyTime(rawStart, 0, 0))
            : null
        let nextEnd = rawEnd
            ? (showTime ? applyTime(rawEnd, endHour, endMinute) : applyTime(rawEnd, 0, 0))
            : null

        nextEnd = ensureValidEnd(nextStart, nextEnd)
        emitChange({ start: nextStart, end: nextEnd })
    }

    const hours = React.useMemo(() => Array.from({ length: 24 }, (_, i) => i), [])
    const minutes = React.useMemo(() => Array.from({ length: 60 }, (_, i) => i), [])

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button
                    variant={buttonVariant}
                    size={buttonSize}
                    disabled={disabled}
                    className={cn(
                        'justify-start text-left font-normal gap-2 min-w-0 max-w-full',
                        display === 'twoLine' && 'items-start',
                        !draftValue.start && !draftValue.end && 'text-muted-foreground',
                        buttonClassName
                    )}
                >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    {display === 'twoLine' && startText && endText ? (
                        <span className="min-w-0 flex-1 leading-snug">
                            <span className="block">{startText}</span>
                            <span className="block text-muted-foreground">{endText}</span>
                        </span>
                    ) : (
                        <span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis">{buttonText}</span>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-3" align={contentAlign}>
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-4">
                        <div className="text-xs text-muted-foreground">
                            选择{startLabel}日期，再选择{endLabel}日期
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs font-normal text-muted-foreground hover:text-destructive"
                            disabled={!draftValue.start && !draftValue.end}
                            onClick={(e) => handleClearSelection(e, false)}
                        >
                            清除
                        </Button>
                    </div>

                    <Calendar
                        mode="range"
                        selectedRange={{
                            start: draftValue.start || undefined,
                            end: draftValue.end || undefined,
                        }}
                        onSelectRange={handleSelectRange}
                        fromDate={undefined}
                        toDate={undefined}
                    />

                    {showTime && (
                        <div className="border-t pt-3 space-y-2">
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <div className="text-xs text-muted-foreground">{startLabel}</div>
                                    <div className="flex items-center gap-1">
                                        <select
                                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-2 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring w-full"
                                            value={startHour}
                                            onChange={(e) => {
                                                const next = parseInt(e.target.value)
                                                setStartHour(next)
                                                const nextRange = resolveRangeForTimeFieldChange({
                                                    value: draftValue,
                                                    startHour,
                                                    startMinute,
                                                    endHour,
                                                    endMinute,
                                                    field: 'startHour',
                                                    nextValue: next,
                                                })
                                                const autoEnd = resolveAutoEndOnStartTimeChange({
                                                    start: nextRange.start,
                                                    end: nextRange.end,
                                                    shouldAutoAdjustEnd: !hasManuallyChangedEndTime,
                                                })
                                                if (autoEnd) {
                                                    setEndHour(autoEnd.getHours())
                                                    setEndMinute(autoEnd.getMinutes())
                                                }
                                                const nextEnd = ensureValidEnd(nextRange.start, autoEnd)
                                                if (nextEnd) {
                                                    setEndHour(nextEnd.getHours())
                                                    setEndMinute(nextEnd.getMinutes())
                                                }
                                                emitChange({ start: nextRange.start, end: nextEnd })
                                            }}
                                        >
                                            {hours.map(h => (
                                                <option key={h} value={h}>{h.toString().padStart(2, '0')}</option>
                                            ))}
                                        </select>
                                        <span className="text-muted-foreground">:</span>
                                        <select
                                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-2 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring w-full"
                                            value={startMinute}
                                            onChange={(e) => {
                                                const next = parseInt(e.target.value)
                                                setStartMinute(next)
                                                const nextRange = resolveRangeForTimeFieldChange({
                                                    value: draftValue,
                                                    startHour,
                                                    startMinute,
                                                    endHour,
                                                    endMinute,
                                                    field: 'startMinute',
                                                    nextValue: next,
                                                })
                                                const autoEnd = resolveAutoEndOnStartTimeChange({
                                                    start: nextRange.start,
                                                    end: nextRange.end,
                                                    shouldAutoAdjustEnd: !hasManuallyChangedEndTime,
                                                })
                                                if (autoEnd) {
                                                    setEndHour(autoEnd.getHours())
                                                    setEndMinute(autoEnd.getMinutes())
                                                }
                                                const nextEnd = ensureValidEnd(nextRange.start, autoEnd)
                                                if (nextEnd) {
                                                    setEndHour(nextEnd.getHours())
                                                    setEndMinute(nextEnd.getMinutes())
                                                }
                                                emitChange({ start: nextRange.start, end: nextEnd })
                                            }}
                                        >
                                            {minutes.map(m => (
                                                <option key={m} value={m}>{m.toString().padStart(2, '0')}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="text-xs text-muted-foreground">{endLabel}</div>
                                    <div className="flex items-center gap-1">
                                        <select
                                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-2 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring w-full"
                                            value={endHour}
                                            onChange={(e) => {
                                                const next = parseInt(e.target.value)
                                                setHasManuallyChangedEndTime(true)
                                                setEndHour(next)
                                                const nextRange = resolveRangeForTimeFieldChange({
                                                    value: draftValue,
                                                    startHour,
                                                    startMinute,
                                                    endHour,
                                                    endMinute,
                                                    field: 'endHour',
                                                    nextValue: next,
                                                })
                                                const nextEnd = ensureValidEnd(nextRange.start, nextRange.end)
                                                if (nextEnd) {
                                                    setEndHour(nextEnd.getHours())
                                                    setEndMinute(nextEnd.getMinutes())
                                                }
                                                emitChange({ start: nextRange.start, end: nextEnd })
                                            }}
                                        >
                                            {hours.map(h => (
                                                <option key={h} value={h}>{h.toString().padStart(2, '0')}</option>
                                            ))}
                                        </select>
                                        <span className="text-muted-foreground">:</span>
                                        <select
                                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-2 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring w-full"
                                            value={endMinute}
                                            onChange={(e) => {
                                                const next = parseInt(e.target.value)
                                                setHasManuallyChangedEndTime(true)
                                                setEndMinute(next)
                                                const nextRange = resolveRangeForTimeFieldChange({
                                                    value: draftValue,
                                                    startHour,
                                                    startMinute,
                                                    endHour,
                                                    endMinute,
                                                    field: 'endMinute',
                                                    nextValue: next,
                                                })
                                                const nextEnd = ensureValidEnd(nextRange.start, nextRange.end)
                                                if (nextEnd) {
                                                    setEndHour(nextEnd.getHours())
                                                    setEndMinute(nextEnd.getMinutes())
                                                }
                                                emitChange({ start: nextRange.start, end: nextEnd })
                                            }}
                                        >
                                            {minutes.map(m => (
                                                <option key={m} value={m}>{m.toString().padStart(2, '0')}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>

                        </div>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    )
}
