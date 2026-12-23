export interface DateTimeRangeValue {
    start: Date | null
    end: Date | null
}

export type TimeField = 'startHour' | 'startMinute' | 'endHour' | 'endMinute'

export function applyTime(date: Date, hour: number, minute: number) {
    const nextDate = new Date(date)
    nextDate.setHours(hour, minute, 0, 0)
    return nextDate
}

export function isSameCalendarDay(left: Date, right: Date) {
    return (
        left.getFullYear() === right.getFullYear() &&
        left.getMonth() === right.getMonth() &&
        left.getDate() === right.getDate()
    )
}

export function resolveAutoEndOnStartTimeChange(params: {
    start: Date | null
    end: Date | null
    shouldAutoAdjustEnd: boolean
    autoDurationMinutes?: number
}) {
    const {
        start,
        end,
        shouldAutoAdjustEnd,
        autoDurationMinutes = 30,
    } = params

    if (!shouldAutoAdjustEnd || !start || !end) {
        return end
    }

    if (!isSameCalendarDay(start, end)) {
        return end
    }

    return new Date(start.getTime() + autoDurationMinutes * 60_000)
}

export function resolveRangeForTimeFieldChange(params: {
    value: DateTimeRangeValue
    startHour: number
    startMinute: number
    endHour: number
    endMinute: number
    field: TimeField
    nextValue: number
}) {
    const {
        value,
        startHour,
        startMinute,
        endHour,
        endMinute,
        field,
        nextValue,
    } = params

    const resolvedStartHour = field === 'startHour' ? nextValue : startHour
    const resolvedStartMinute = field === 'startMinute' ? nextValue : startMinute
    const resolvedEndHour = field === 'endHour' ? nextValue : endHour
    const resolvedEndMinute = field === 'endMinute' ? nextValue : endMinute

    const anchorDate = value.start ?? value.end ?? new Date()
    const startBaseDate = value.start ?? anchorDate
    const endBaseDate = value.end ?? anchorDate

    return {
        start: applyTime(startBaseDate, resolvedStartHour, resolvedStartMinute),
        end: applyTime(endBaseDate, resolvedEndHour, resolvedEndMinute),
    }
}
