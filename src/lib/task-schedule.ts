export const DEFAULT_SCHEDULE_TASK_DURATION_MINUTES = 30

type DateLike = Date | string | null | undefined

export interface ScheduleTaskLike {
    id?: string
    title?: string
    projectId?: string | null
    phaseId?: string | null
    order?: number | null
    parentId?: string | null
    startTime?: DateLike
    endTime?: DateLike
    dueDate?: DateLike
    isAllDay?: boolean
}

function toValidDate(value: DateLike) {
    if (!value) {
        return null
    }

    const date = value instanceof Date ? new Date(value) : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}

export function getDayBounds(date: Date) {
    const start = new Date(date)
    start.setHours(0, 0, 0, 0)

    const end = new Date(start)
    end.setDate(end.getDate() + 1)

    return { start, end }
}

export function getTaskScheduleInterval(
    task: ScheduleTaskLike,
    fallbackDurationMinutes: number = DEFAULT_SCHEDULE_TASK_DURATION_MINUTES
) {
    const start = toValidDate(task.startTime ?? task.dueDate)
    if (!start) {
        return null
    }

    const explicitEnd = toValidDate(task.endTime)
    const end = explicitEnd && explicitEnd.getTime() > start.getTime()
        ? explicitEnd
        : new Date(start.getTime() + fallbackDurationMinutes * 60 * 1000)

    return { start, end }
}

export function addMinutesToDateLike(value: DateLike, minutes: number): Date | null {
    const date = toValidDate(value)
    if (!date) {
        return null
    }

    return new Date(date.getTime() + minutes * 60 * 1000)
}

export function getTaskScheduleDurationMinutes(
    task: ScheduleTaskLike,
    fallbackDurationMinutes: number = DEFAULT_SCHEDULE_TASK_DURATION_MINUTES
) {
    const interval = getTaskScheduleInterval(task, fallbackDurationMinutes)
    if (!interval) {
        return fallbackDurationMinutes
    }

    const duration = Math.round((interval.end.getTime() - interval.start.getTime()) / 60000)
    return duration > 0 ? duration : fallbackDurationMinutes
}

export function buildTaskScheduleShiftPreview<T extends ScheduleTaskLike>(
    tasks: T[],
    anchorTaskId: string,
    shiftMinutes: number,
    options: {
        includeAnchor?: boolean
        sameProjectOnly?: boolean
        samePhaseOnly?: boolean
    } = {}
) {
    const anchor = tasks.find((task) => task.id === anchorTaskId)
    if (!anchor) {
        return []
    }

    const anchorOrder = typeof anchor.order === 'number' ? anchor.order : 0
    const anchorStart = getTaskScheduleInterval(anchor)?.start
    const includeAnchor = options.includeAnchor ?? true

    return tasks
        .filter((task) => {
            if (!task.id) return false
            if (!includeAnchor && task.id === anchorTaskId) return false
            if (task.parentId) return false

            if (options.sameProjectOnly !== false && anchor.projectId && task.projectId !== anchor.projectId) {
                return false
            }

            if (options.samePhaseOnly && anchor.phaseId && task.phaseId !== anchor.phaseId) {
                return false
            }

            if (task.id === anchorTaskId) {
                return true
            }

            const taskOrder = typeof task.order === 'number' ? task.order : 0
            if (taskOrder > anchorOrder) {
                return true
            }

            const taskStart = getTaskScheduleInterval(task)?.start
            return Boolean(anchorStart && taskStart && taskStart.getTime() >= anchorStart.getTime())
        })
        .map((task) => ({
            task,
            before: {
                startTime: toValidDate(task.startTime),
                endTime: toValidDate(task.endTime),
                dueDate: toValidDate(task.dueDate),
            },
            after: {
                startTime: addMinutesToDateLike(task.startTime, shiftMinutes),
                endTime: addMinutesToDateLike(task.endTime, shiftMinutes),
                dueDate: addMinutesToDateLike(task.dueDate, shiftMinutes),
            },
        }))
        .filter((change) => change.after.startTime || change.after.endTime || change.after.dueDate)
}

export function doesTaskIntersectDay(task: ScheduleTaskLike, date: Date) {
    const interval = getTaskScheduleInterval(task)
    if (!interval) {
        return false
    }

    const { start: dayStart, end: dayEnd } = getDayBounds(date)
    return interval.start < dayEnd && interval.end > dayStart
}

export function shouldDisplayTaskInAllDayRow(task: ScheduleTaskLike, date: Date) {
    if (!doesTaskIntersectDay(task, date)) {
        return false
    }

    if (task.isAllDay) {
        return true
    }

    const interval = getTaskScheduleInterval(task)
    if (!interval) {
        return false
    }

    const { start: dayStart, end: dayEnd } = getDayBounds(date)
    return interval.start < dayStart || interval.end >= dayEnd
}

export function doesTaskIntersectDisplayedDates(
    task: ScheduleTaskLike,
    selectedDate: Date,
    isDualDayView: boolean
) {
    if (doesTaskIntersectDay(task, selectedDate)) {
        return true
    }

    if (!isDualDayView) {
        return false
    }

    const nextDate = new Date(selectedDate)
    nextDate.setDate(nextDate.getDate() + 1)
    return doesTaskIntersectDay(task, nextDate)
}
