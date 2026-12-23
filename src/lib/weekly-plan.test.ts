import { describe, expect, it } from 'vitest'
import {
    getCycleReferenceDate,
    getWeeklyPlanRange,
    getWeeklyPlanRangesForTask,
    getTaskWeeklyPlanDateRange,
    selectWeeklyPlanOverviewItems,
} from './weekly-plan'

describe('weekly-plan helpers', () => {
    it('maps start-only tasks to the week containing the start time', () => {
        const ranges = getWeeklyPlanRangesForTask({
            startTime: new Date('2026-04-08T10:00:00Z'),
            endTime: null,
            dueDate: null,
        })

        expect(ranges).toHaveLength(1)
        expect(ranges[0].number).toBe(getWeeklyPlanRange(new Date('2026-04-08T10:00:00Z')).number)
    })

    it('maps due-date-only tasks to the week containing the due date', () => {
        const ranges = getWeeklyPlanRangesForTask({
            startTime: null,
            endTime: null,
            dueDate: new Date('2026-04-16T00:00:00Z'),
        })

        expect(ranges).toHaveLength(1)
        expect(ranges[0].number).toBe(getWeeklyPlanRange(new Date('2026-04-16T12:00:00Z')).number)
    })

    it('maps multi-week tasks to every overlapping week', () => {
        const ranges = getWeeklyPlanRangesForTask({
            startTime: new Date('2026-04-06T09:00:00Z'),
            endTime: new Date('2026-04-15T18:00:00Z'),
            dueDate: null,
        })

        expect(ranges.map((range) => range.number)).toEqual([
            getWeeklyPlanRange(new Date('2026-04-06T09:00:00Z')).number,
            getWeeklyPlanRange(new Date('2026-04-13T09:00:00Z')).number,
        ])
    })

    it('uses the ISO week year for cross-year week numbers', () => {
        const firstWeek2024 = getWeeklyPlanRange(new Date('2024-01-02T12:00:00Z'))
        const firstWeek2025 = getWeeklyPlanRange(new Date('2024-12-31T12:00:00Z'))

        expect(firstWeek2024.number).toBe(202401)
        expect(firstWeek2025.year).toBe(2025)
        expect(firstWeek2025.weekNumber).toBe(1)
        expect(firstWeek2025.number).toBe(202501)
    })

    it('returns null for tasks with no time information', () => {
        expect(getTaskWeeklyPlanDateRange({
            startTime: null,
            endTime: null,
            dueDate: null,
        })).toBeNull()
        expect(getWeeklyPlanRangesForTask({
            startTime: null,
            endTime: null,
            dueDate: null,
        })).toEqual([])
    })

    it('clamps cycle reference time into the cycle window', () => {
        const startDate = new Date('2026-04-06T00:00:00Z')
        const endDate = new Date('2026-04-12T23:59:59.999Z')

        expect(getCycleReferenceDate(startDate, endDate, new Date('2026-04-01T12:00:00Z')).getTime()).toBe(startDate.getTime())
        expect(getCycleReferenceDate(startDate, endDate, new Date('2026-04-09T12:00:00Z')).getTime()).toBe(new Date('2026-04-09T12:00:00Z').getTime())
        expect(getCycleReferenceDate(startDate, endDate, new Date('2026-04-20T12:00:00Z')).getTime()).toBe(endDate.getTime())
    })

    it('keeps overview items in reverse chronological order while expanding current cycle', () => {
        const referenceDate = new Date('2026-04-08T12:00:00Z')
        const current = getWeeklyPlanRange(referenceDate)
        const next = getWeeklyPlanRange(new Date('2026-04-15T12:00:00Z'))
        const future = getWeeklyPlanRange(new Date('2026-04-22T12:00:00Z'))
        const historical = getWeeklyPlanRange(new Date('2026-03-30T12:00:00Z'))

        const result = selectWeeklyPlanOverviewItems([
            { id: 'future', startDate: future.startDate, endDate: future.endDate, status: 'PLANNED' },
            { id: 'historical', startDate: historical.startDate, endDate: historical.endDate, status: 'COMPLETED' },
            { id: 'current', startDate: current.startDate, endDate: current.endDate, status: 'ACTIVE' },
            { id: 'next', startDate: next.startDate, endDate: next.endDate, status: 'PLANNED' },
        ], referenceDate)

        expect(result.expandedItem?.id).toBe('current')
        expect(result.nextItem?.id).toBe('next')
        expect(result.items.map((item) => item.id)).toEqual(['future', 'next', 'current', 'historical'])
    })

    it('keeps reverse chronological order when current cycle is missing', () => {
        const referenceDate = new Date('2026-04-08T12:00:00Z')
        const next = getWeeklyPlanRange(new Date('2026-04-15T12:00:00Z'))
        const future = getWeeklyPlanRange(new Date('2026-04-22T12:00:00Z'))
        const historical = getWeeklyPlanRange(new Date('2026-03-30T12:00:00Z'))

        const result = selectWeeklyPlanOverviewItems([
            { id: 'future', startDate: future.startDate, endDate: future.endDate, status: 'PLANNED' },
            { id: 'historical', startDate: historical.startDate, endDate: historical.endDate, status: 'COMPLETED' },
            { id: 'next', startDate: next.startDate, endDate: next.endDate, status: 'PLANNED' },
        ], referenceDate)

        expect(result.expandedItem).toBeNull()
        expect(result.nextItem?.id).toBe('next')
        expect(result.items.map((item) => item.id)).toEqual(['future', 'next', 'historical'])
    })
})
