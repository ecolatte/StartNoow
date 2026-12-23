import { describe, expect, it } from 'vitest'
import {
    formatBlueprintDateRange,
    formatBlueprintDateTime,
    formatBlueprintTaskSchedule,
} from './planning-workspace-utils'

describe('planning-workspace date formatting', () => {
    it('formats blueprint task times as yyyy-MM-dd HH:mm', () => {
        expect(formatBlueprintDateTime('2026-05-22T09:00:00.000Z')).toBe('2026-05-22 09:00')
    })

    it('formats task schedule without raw ISO characters', () => {
        expect(
            formatBlueprintTaskSchedule(
                '2026-05-22T09:00:00.000Z',
                '2026-05-23T18:00:00.000Z'
            )
        ).toBe('2026-05-22 09:00 - 2026-05-23 18:00')
    })

    it('formats date ranges with fallback labels', () => {
        expect(formatBlueprintDateRange(null, '2026-05-23T18:00:00.000Z')).toBe('未定 - 2026-05-23 18:00')
    })
})
