import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveAutoEndOnStartTimeChange, resolveRangeForTimeFieldChange } from './date-time-range-picker-utils'

describe('resolveRangeForTimeFieldChange', () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it('fills the missing end date from the selected start date when editing time', () => {
        const selectedDate = new Date(2026, 3, 2)

        const result = resolveRangeForTimeFieldChange({
            value: { start: selectedDate, end: null },
            startHour: 14,
            startMinute: 0,
            endHour: 15,
            endMinute: 0,
            field: 'startHour',
            nextValue: 14,
        })

        expect(result.start).not.toBeNull()
        expect(result.end).not.toBeNull()
        expect(result.start?.getFullYear()).toBe(2026)
        expect(result.start?.getMonth()).toBe(3)
        expect(result.start?.getDate()).toBe(2)
        expect(result.end?.getFullYear()).toBe(2026)
        expect(result.end?.getMonth()).toBe(3)
        expect(result.end?.getDate()).toBe(2)
        expect(result.start?.getHours()).toBe(14)
        expect(result.end?.getHours()).toBe(15)
    })

    it('falls back to today when no date has been selected yet', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date(2026, 3, 2, 8, 30, 0, 0))

        const result = resolveRangeForTimeFieldChange({
            value: { start: null, end: null },
            startHour: 9,
            startMinute: 0,
            endHour: 10,
            endMinute: 0,
            field: 'endMinute',
            nextValue: 30,
        })

        expect(result.start).not.toBeNull()
        expect(result.end).not.toBeNull()
        expect(result.start?.getFullYear()).toBe(2026)
        expect(result.start?.getMonth()).toBe(3)
        expect(result.start?.getDate()).toBe(2)
        expect(result.end?.getFullYear()).toBe(2026)
        expect(result.end?.getMonth()).toBe(3)
        expect(result.end?.getDate()).toBe(2)
        expect(result.start?.getHours()).toBe(9)
        expect(result.end?.getMinutes()).toBe(30)
    })

    it('auto shifts same-day end time to 30 minutes after start', () => {
        const start = new Date(2026, 3, 2, 14, 0, 0, 0)
        const end = new Date(2026, 3, 2, 15, 0, 0, 0)

        const result = resolveAutoEndOnStartTimeChange({
            start,
            end,
            shouldAutoAdjustEnd: true,
        })

        expect(result?.getFullYear()).toBe(2026)
        expect(result?.getMonth()).toBe(3)
        expect(result?.getDate()).toBe(2)
        expect(result?.getHours()).toBe(14)
        expect(result?.getMinutes()).toBe(30)
    })

    it('keeps the current end time when auto adjust is disabled', () => {
        const start = new Date(2026, 3, 2, 14, 0, 0, 0)
        const end = new Date(2026, 3, 2, 17, 0, 0, 0)

        const result = resolveAutoEndOnStartTimeChange({
            start,
            end,
            shouldAutoAdjustEnd: false,
        })

        expect(result).toEqual(end)
    })
})
