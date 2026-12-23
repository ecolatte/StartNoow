import { describe, expect, it } from 'vitest'

import { isTimelineTodoTask, splitTasksForTimeline } from './task-timeline'

describe('task timeline helpers', () => {
    it('excludes completed unscheduled tasks from the todo panel', () => {
        expect(
            isTimelineTodoTask({
                status: 'DONE',
                startTime: null,
            })
        ).toBe(false)

        expect(
            isTimelineTodoTask({
                status: 'TODO',
                startTime: null,
            })
        ).toBe(true)
    })

    it('splits completed tasks out of unscheduled tasks', () => {
        const taskA = { id: 'task_a', status: 'TODO' as const, startTime: null }
        const taskB = { id: 'task_b', status: 'DONE' as const, startTime: null }
        const taskC = { id: 'task_c', status: 'IN_PROGRESS' as const, startTime: new Date('2026-04-20T09:00:00.000Z') }

        const result = splitTasksForTimeline([taskA, taskB, taskC])

        expect(result.unscheduled).toEqual([taskA])
        expect(result.completed).toEqual([taskB])
        expect(result.scheduled).toEqual([taskC])
    })
})
