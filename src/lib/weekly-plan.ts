import { addWeeks, endOfDay, endOfWeek, startOfWeek } from 'date-fns'

export const WEEKLY_PLAN_MANUAL_PLACEHOLDER = '__WEEKLY_PLAN_MANUAL__'
export const WEEKLY_PLAN_WEEK_STARTS_ON = 1 as const

export interface WeeklyPlanTaskTimeFields {
    startTime?: Date | string | null
    endTime?: Date | string | null
    dueDate?: Date | string | null
}

export interface WeeklyPlanRange {
    startDate: Date
    endDate: Date
    number: number
    year: number
    weekNumber: number
    name: string
}

export interface WeeklyPlanOverviewLike {
    id: string
    startDate: Date
    endDate: Date
    status?: string
}

function toDate(value?: Date | string | null): Date | null {
    if (!value) return null
    const date = value instanceof Date ? new Date(value) : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}

export function getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    const dayNum = d.getUTCDay() || 7
    d.setUTCDate(d.getUTCDate() + 4 - dayNum)
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
    return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}

function getWeekYear(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    const dayNum = d.getUTCDay() || 7
    d.setUTCDate(d.getUTCDate() + 4 - dayNum)
    return d.getUTCFullYear()
}

export function getWeeklyPlanRange(date: Date): WeeklyPlanRange {
    const startDate = startOfWeek(date, { weekStartsOn: WEEKLY_PLAN_WEEK_STARTS_ON })
    startDate.setHours(0, 0, 0, 0)

    const endDate = endOfWeek(date, { weekStartsOn: WEEKLY_PLAN_WEEK_STARTS_ON })
    endDate.setHours(23, 59, 59, 999)

    const year = getWeekYear(startDate)
    const weekNumber = getWeekNumber(startDate)

    return {
        startDate,
        endDate,
        year,
        weekNumber,
        number: year * 100 + weekNumber,
        name: `Week ${weekNumber}`,
    }
}

export function getCurrentAndNextWeeklyPlanRanges(referenceDate: Date = new Date()) {
    return {
        current: getWeeklyPlanRange(referenceDate),
        next: getWeeklyPlanRange(addWeeks(referenceDate, 1)),
    }
}

export function getTaskWeeklyPlanDateRange(task: WeeklyPlanTaskTimeFields): { startDate: Date; endDate: Date } | null {
    const startTime = toDate(task.startTime)
    const endTime = toDate(task.endTime)
    const dueDate = toDate(task.dueDate)
    const effectiveEnd = endTime ?? (dueDate ? endOfDay(dueDate) : null)

    if (startTime && effectiveEnd) {
        if (effectiveEnd.getTime() >= startTime.getTime()) {
            return { startDate: startTime, endDate: effectiveEnd }
        }

        return { startDate: effectiveEnd, endDate: startTime }
    }

    if (startTime) {
        return { startDate: startTime, endDate: startTime }
    }

    if (effectiveEnd) {
        return { startDate: effectiveEnd, endDate: effectiveEnd }
    }

    return null
}

export function getWeeklyPlanRangesForTask(task: WeeklyPlanTaskTimeFields): WeeklyPlanRange[] {
    const range = getTaskWeeklyPlanDateRange(task)
    if (!range) return []

    const firstWeek = getWeeklyPlanRange(range.startDate).startDate
    const lastWeek = getWeeklyPlanRange(range.endDate).startDate
    const results: WeeklyPlanRange[] = []

    for (let cursor = new Date(firstWeek); cursor.getTime() <= lastWeek.getTime(); cursor.setDate(cursor.getDate() + 7)) {
        results.push(getWeeklyPlanRange(cursor))
    }

    return results
}

export function getWeeklyPlanNumbersForTask(task: WeeklyPlanTaskTimeFields): number[] {
    return getWeeklyPlanRangesForTask(task).map((range) => range.number)
}

export function isCurrentWeeklyPlan(startDate: Date, endDate: Date, referenceDate: Date = new Date()): boolean {
    const current = getWeeklyPlanRange(referenceDate)
    return startDate.getTime() === current.startDate.getTime() && endDate.getTime() === current.endDate.getTime()
}

export function isNextWeeklyPlan(startDate: Date, endDate: Date, referenceDate: Date = new Date()): boolean {
    const next = getWeeklyPlanRange(addWeeks(referenceDate, 1))
    return startDate.getTime() === next.startDate.getTime() && endDate.getTime() === next.endDate.getTime()
}

export function getCycleReferenceDate(
    startDate: Date,
    endDate: Date,
    referenceDate: Date = new Date()
): Date {
    const start = startDate.getTime()
    const end = endDate.getTime()
    const current = referenceDate.getTime()

    if (current <= start) {
        return new Date(startDate)
    }

    if (current >= end) {
        return new Date(endDate)
    }

    return new Date(referenceDate)
}

export function selectWeeklyPlanOverviewItems<T extends WeeklyPlanOverviewLike>(
    cycles: T[],
    referenceDate: Date = new Date()
): {
    expandedItem: T | null
    nextItem: T | null
    items: T[]
} {
    const now = referenceDate.getTime()
    const expandedItem = cycles.find((cycle) =>
        cycle.startDate.getTime() <= now && cycle.endDate.getTime() >= now
    ) ?? cycles.find((cycle) => cycle.status === 'ACTIVE') ?? null

    const nextItem = cycles
        .filter((cycle) => cycle.startDate.getTime() > now)
        .sort((left, right) => left.startDate.getTime() - right.startDate.getTime())[0] ?? null

    const items = [...cycles].sort((left, right) => right.startDate.getTime() - left.startDate.getTime())

    return {
        expandedItem,
        nextItem,
        items,
    }
}
