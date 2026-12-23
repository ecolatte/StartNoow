import { describe, expect, it } from 'vitest'
import {
    PROJECT_COLOR_PALETTE,
    normalizeProjectColor,
    pickAvailableProjectColor,
    planProjectColorRepairs,
} from '@/lib/project-colors'

describe('project color helpers', () => {
    it('normalizes valid hex colors and rejects invalid values', () => {
        expect(normalizeProjectColor(' #3b82f6 ')).toBe('#3B82F6')
        expect(normalizeProjectColor('blue')).toBeNull()
        expect(normalizeProjectColor('#FFF')).toBeNull()
    })

    it('picks an unused palette color before generating a new one', () => {
        const nextColor = pickAvailableProjectColor(PROJECT_COLOR_PALETTE.slice(0, 3))

        expect(nextColor).toBe(PROJECT_COLOR_PALETTE[3])
    })

    it('respects a preferred color when it is valid and still unused', () => {
        const nextColor = pickAvailableProjectColor(
            [PROJECT_COLOR_PALETTE[0]],
            '#06b6d4'
        )

        expect(nextColor).toBe('#06B6D4'.toUpperCase())
    })

    it('generates a unique extra color after the fixed palette is exhausted', () => {
        const nextColor = pickAvailableProjectColor(PROJECT_COLOR_PALETTE)

        expect(PROJECT_COLOR_PALETTE).not.toContain(nextColor as (typeof PROJECT_COLOR_PALETTE)[number])
        expect(nextColor).toMatch(/^#[0-9A-F]{6}$/)
    })

    it('reassigns duplicate and invalid project colors while preserving the first valid occurrence', () => {
        const updates = planProjectColorRepairs([
            { id: 'p1', color: '#EF4444' },
            { id: 'p2', color: '#EF4444' },
            { id: 'p3', color: null },
            { id: 'p4', color: 'not-a-color' },
            { id: 'p5', color: '#10b981' },
        ])

        expect(updates).toEqual([
            { id: 'p2', color: '#F97316' },
            { id: 'p3', color: '#F59E0B' },
            { id: 'p4', color: '#84CC16' },
            { id: 'p5', color: '#10B981' },
        ])
    })
})
