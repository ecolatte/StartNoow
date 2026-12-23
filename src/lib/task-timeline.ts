import type { TaskStatus } from '@prisma/client'

type DateLike = Date | string | null | undefined

export interface TimelineTaskLike {
    status: TaskStatus
    startTime?: DateLike
}

export function isTimelineTodoTask(task: TimelineTaskLike) {
    return !task.startTime && task.status !== 'DONE'
}

export function splitTasksForTimeline<T extends TimelineTaskLike>(tasks: T[]) {
    const scheduled: T[] = []
    const unscheduled: T[] = []
    const completed: T[] = []

    tasks.forEach((task) => {
        if (task.status === 'DONE') {
            completed.push(task)
        } else if (task.startTime) {
            scheduled.push(task)
        } else {
            unscheduled.push(task)
        }
    })

    return { scheduled, unscheduled, completed }
}
