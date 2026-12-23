import { describe, expect, it } from 'vitest'
import { sortTasksByDefaultSchedule } from './task-ordering'

describe('sortTasksByDefaultSchedule', () => {
    it('sorts by start time first, then end time, then undated tasks last', () => {
        const tasks = sortTasksByDefaultSchedule([
            {
                id: 'created-first',
                order: 2,
                createdAt: new Date('2026-04-01T08:00:00Z'),
                startTime: null,
                endTime: null,
            },
            {
                id: 'start-late',
                order: 0,
                createdAt: new Date('2026-04-03T08:00:00Z'),
                startTime: new Date('2026-04-05T10:00:00Z'),
                endTime: null,
            },
            {
                id: 'end-early',
                order: 1,
                createdAt: new Date('2026-04-02T08:00:00Z'),
                startTime: null,
                endTime: new Date('2026-04-04T10:00:00Z'),
            },
            {
                id: 'start-early',
                order: 3,
                createdAt: new Date('2026-04-04T08:00:00Z'),
                startTime: new Date('2026-04-01T10:00:00Z'),
                endTime: new Date('2026-04-02T10:00:00Z'),
            },
        ])

        expect(tasks.map((task) => task.id)).toEqual([
            'start-early',
            'start-late',
            'end-early',
            'created-first',
        ])
    })

    it('keeps a stable tie-break order for tasks with the same schedule', () => {
        const tasks = sortTasksByDefaultSchedule([
            {
                id: 'b',
                order: 1,
                createdAt: new Date('2026-04-02T08:00:00Z'),
                startTime: new Date('2026-04-03T10:00:00Z'),
                endTime: null,
            },
            {
                id: 'a',
                order: 0,
                createdAt: new Date('2026-04-01T08:00:00Z'),
                startTime: new Date('2026-04-03T10:00:00Z'),
                endTime: null,
            },
        ])

        expect(tasks.map((task) => task.id)).toEqual(['a', 'b'])
    })
})
