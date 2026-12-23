import { describe, expect, it, vi } from 'vitest'
import { calculateCycleIRS, calculateCyclePRS } from './irs-engine'

describe('calculateCycleIRS', () => {
    it('returns 0 for empty cycles', () => {
        expect(calculateCycleIRS({ tasks: [] }).normalizedScore).toBe(0)
    })

    it('returns 0 when a cycle only contains archived tasks', () => {
        const result = calculateCycleIRS({
            tasks: [
                {
                    id: 'task-1',
                    status: 'ARCHIVED',
                    complexity: 3,
                    risk: 2,
                    timeCost: 3,
                    isRecurrent: false,
                },
            ],
        })

        expect(result.normalizedScore).toBe(0)
        expect(result.rawScore).toBe(0)
    })

    it('uses the provided referenceDate when evaluating historical deadline pressure', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-10T08:00:00.000Z'))

        const task = {
            id: 'task-1',
            status: 'TODO',
            complexity: 3,
            risk: 2,
            timeCost: 3,
            isRecurrent: false,
            priority: 'MEDIUM',
            dueDate: new Date('2026-04-03T18:00:00.000Z'),
        } as const

        const liveResult = calculateCycleIRS({ tasks: [task] })
        const historicalResult = calculateCycleIRS({
            tasks: [task],
            referenceDate: new Date('2026-04-02T12:00:00.000Z'),
        })

        vi.useRealTimers()

        expect(liveResult.normalizedScore).toBeGreaterThan(historicalResult.normalizedScore)
        expect(historicalResult.normalizedScore).toBeLessThan(50)
    })
})

describe('calculateCyclePRS', () => {
    it('recomputes task load instead of trusting stale cached loadScore', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-03T08:00:00.000Z'))

        const prs = calculateCyclePRS([
            {
                id: 'done-task',
                status: 'DONE',
                complexity: 3,
                risk: 2,
                timeCost: 3,
                isRecurrent: false,
                priority: 'NONE',
                dueDate: new Date('2026-04-03T12:00:00.000Z'),
                loadScore: 1,
            },
            {
                id: 'todo-task',
                status: 'TODO',
                complexity: 3,
                risk: 2,
                timeCost: 3,
                isRecurrent: false,
                priority: 'NONE',
                dueDate: null,
                loadScore: 10,
            },
        ])

        vi.useRealTimers()

        expect(prs).toBe(55.5)
    })
})
