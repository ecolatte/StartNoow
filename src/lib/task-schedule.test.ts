import { describe, expect, it } from 'vitest'
import {
    doesTaskIntersectDay,
    doesTaskIntersectDisplayedDates,
    getDayBounds,
    getTaskScheduleInterval,
    buildTaskScheduleShiftPreview,
    shouldDisplayTaskInAllDayRow,
} from './task-schedule'

describe('task schedule helpers', () => {
    const selectedDate = new Date('2026-04-06T12:00:00+08:00')

    it('builds local day bounds for the selected date', () => {
        const { start, end } = getDayBounds(selectedDate)

        expect(start.toISOString()).toBe('2026-04-05T16:00:00.000Z')
        expect(end.toISOString()).toBe('2026-04-06T16:00:00.000Z')
    })

    it('derives a fallback interval for tasks without endTime', () => {
        const interval = getTaskScheduleInterval({
            startTime: new Date('2026-04-06T10:00:00+08:00'),
            endTime: null,
        })

        expect(interval?.start.toISOString()).toBe('2026-04-06T02:00:00.000Z')
        expect(interval?.end.toISOString()).toBe('2026-04-06T02:30:00.000Z')
    })

    it('detects tasks that overlap the selected day', () => {
        expect(doesTaskIntersectDay({
            startTime: new Date('2026-04-05T22:00:00+08:00'),
            endTime: new Date('2026-04-06T11:00:00+08:00'),
        }, selectedDate)).toBe(true)

        expect(doesTaskIntersectDay({
            startTime: new Date('2026-04-07T09:00:00+08:00'),
            endTime: new Date('2026-04-07T10:00:00+08:00'),
        }, selectedDate)).toBe(false)
    })

    it('routes spanning tasks and all-day tasks into the all-day row', () => {
        expect(shouldDisplayTaskInAllDayRow({
            startTime: new Date('2026-04-05T22:00:00+08:00'),
            endTime: new Date('2026-04-06T11:00:00+08:00'),
            isAllDay: false,
        }, selectedDate)).toBe(true)

        expect(shouldDisplayTaskInAllDayRow({
            startTime: new Date('2026-04-06T10:00:00+08:00'),
            endTime: new Date('2026-04-06T12:00:00+08:00'),
            isAllDay: false,
        }, selectedDate)).toBe(false)

        expect(shouldDisplayTaskInAllDayRow({
            startTime: new Date('2026-04-06T00:00:00+08:00'),
            endTime: new Date('2026-04-07T00:00:00+08:00'),
            isAllDay: true,
        }, selectedDate)).toBe(true)
    })

    it('checks both dates when dual-day view is active', () => {
        expect(doesTaskIntersectDisplayedDates({
            startTime: new Date('2026-04-07T09:00:00+08:00'),
            endTime: new Date('2026-04-07T10:00:00+08:00'),
        }, selectedDate, true)).toBe(true)

        expect(doesTaskIntersectDisplayedDates({
            startTime: new Date('2026-04-08T09:00:00+08:00'),
            endTime: new Date('2026-04-08T10:00:00+08:00'),
        }, selectedDate, true)).toBe(false)
    })

    it('builds a downstream project schedule shift preview from the anchor task', () => {
        const changes = buildTaskScheduleShiftPreview([
            {
                id: 'task_1',
                title: '调研',
                projectId: 'project_1',
                order: 1,
                startTime: new Date('2026-04-06T09:00:00+08:00'),
                endTime: new Date('2026-04-06T10:00:00+08:00'),
                dueDate: new Date('2026-04-06T18:00:00+08:00'),
            },
            {
                id: 'task_2',
                title: '设计',
                projectId: 'project_1',
                order: 2,
                startTime: new Date('2026-04-07T09:00:00+08:00'),
                endTime: new Date('2026-04-07T10:00:00+08:00'),
                dueDate: new Date('2026-04-07T18:00:00+08:00'),
            },
            {
                id: 'task_3',
                title: '其他项目',
                projectId: 'project_2',
                order: 3,
                startTime: new Date('2026-04-08T09:00:00+08:00'),
                endTime: new Date('2026-04-08T10:00:00+08:00'),
            },
        ], 'task_1', 120)

        expect(changes.map((change) => change.task.id)).toEqual(['task_1', 'task_2'])
        expect(changes[0]?.after.startTime?.toISOString()).toBe('2026-04-06T03:00:00.000Z')
        expect(changes[1]?.after.dueDate?.toISOString()).toBe('2026-04-07T12:00:00.000Z')
    })
})
