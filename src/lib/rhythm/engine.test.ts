import { describe, expect, it } from 'vitest'
import {
    buildEffectiveRhythmTask,
    calculatePlanningDebt,
    calculateTeamRhythm,
    calculateUserRhythm,
    getCompletionOnlyCycleNumbers,
    getRhythmCycleNumbersForTask,
} from './engine'

describe('rhythm engine membership helpers', () => {
    it('uses scheduled time range when task spans multiple weeks', () => {
        const numbers = getRhythmCycleNumbersForTask({
            startTime: new Date('2026-03-30T09:00:00.000Z'),
            endTime: new Date('2026-04-08T18:00:00.000Z'),
        })

        expect(numbers).toHaveLength(2)
        expect(numbers[0]).toBeLessThan(numbers[1])
    })

    it('falls back to completion week for undated completed tasks', () => {
        const completionNumbers = getCompletionOnlyCycleNumbers({
            completionDates: [new Date('2026-04-03T10:00:00.000Z')],
        })

        expect(completionNumbers).toHaveLength(1)
        expect(getRhythmCycleNumbersForTask({
            completionDates: [new Date('2026-04-03T10:00:00.000Z')],
        })).toEqual(completionNumbers)
    })
})

describe('rhythm engine metrics', () => {
    it('marks completion-only tasks as done in the matching cycle', () => {
        const cycleNumber = getRhythmCycleNumbersForTask({
            completionDates: [new Date('2026-04-03T10:00:00.000Z')],
        })[0]

        const effectiveTask = buildEffectiveRhythmTask({
            id: 'task-1',
            status: 'TODO',
            priority: 'HIGH',
            dueDate: null,
            startTime: null,
            endTime: null,
            completionDates: [new Date('2026-04-03T10:00:00.000Z')],
            projectId: null,
            complexity: 3,
            risk: 2,
            timeCost: 3,
            isRecurrent: false,
            estimate: 4,
            ownerIds: ['user-1'],
        }, cycleNumber)

        expect(effectiveTask.effectiveStatus).toBe('DONE')
        expect(effectiveTask.completedInCycle).toBe(true)
    })

    it('calculates personal IRS and team health with ownership and balance penalties', () => {
        const cycleNumber = getRhythmCycleNumbersForTask({
            startTime: new Date('2026-03-31T09:00:00.000Z'),
            endTime: new Date('2026-04-02T18:00:00.000Z'),
        })[0]

        const tasks = [
            buildEffectiveRhythmTask({
                id: 'task-1',
                status: 'IN_PROGRESS',
                priority: 'HIGH',
                dueDate: new Date('2026-04-02T18:00:00.000Z'),
                startTime: new Date('2026-03-31T09:00:00.000Z'),
                endTime: new Date('2026-04-02T18:00:00.000Z'),
                projectId: 'project-1',
                complexity: 4,
                risk: 4,
                timeCost: 4,
                isRecurrent: false,
                estimate: 6,
                ownerIds: ['user-1'],
            }, cycleNumber),
            buildEffectiveRhythmTask({
                id: 'task-2',
                status: 'DONE',
                priority: 'MEDIUM',
                dueDate: new Date('2026-04-03T18:00:00.000Z'),
                startTime: new Date('2026-04-01T09:00:00.000Z'),
                endTime: new Date('2026-04-03T18:00:00.000Z'),
                projectId: 'project-1',
                complexity: 2,
                risk: 2,
                timeCost: 2,
                isRecurrent: false,
                estimate: 2,
                ownerIds: ['user-1', 'user-2'],
            }, cycleNumber),
            buildEffectiveRhythmTask({
                id: 'task-3',
                status: 'TODO',
                priority: 'LOW',
                dueDate: new Date('2026-04-04T18:00:00.000Z'),
                startTime: new Date('2026-04-04T09:00:00.000Z'),
                endTime: new Date('2026-04-04T18:00:00.000Z'),
                projectId: 'project-1',
                complexity: 1,
                risk: 1,
                timeCost: 1,
                isRecurrent: false,
                estimate: 1,
                ownerIds: [],
            }, cycleNumber),
        ]

        const userMetrics = calculateUserRhythm(tasks.filter((task) => task.ownerIds.includes('user-1')))
        const teamMetrics = calculateTeamRhythm(tasks, ['user-1', 'user-2', 'user-3'])

        expect(userMetrics.irsScore).toBeGreaterThan(0)
        expect(teamMetrics.executionScore).toBeGreaterThan(0)
        expect(teamMetrics.ownershipClarityScore).toBeLessThan(100)
        expect(teamMetrics.loadBalanceScore).toBeLessThan(100)
        expect(teamMetrics.score).toBeLessThan(100)
    })

    it('splits multi-assigned load for personal IRS while preserving task count', () => {
        const cycleNumber = getRhythmCycleNumbersForTask({
            startTime: new Date('2026-03-31T09:00:00.000Z'),
            endTime: new Date('2026-04-02T18:00:00.000Z'),
        })[0]

        const soloTask = buildEffectiveRhythmTask({
            id: 'solo-task',
            status: 'IN_PROGRESS',
            priority: 'HIGH',
            dueDate: new Date('2026-04-02T18:00:00.000Z'),
            startTime: new Date('2026-03-31T09:00:00.000Z'),
            endTime: new Date('2026-04-02T18:00:00.000Z'),
            projectId: 'project-1',
            complexity: 4,
            risk: 4,
            timeCost: 4,
            isRecurrent: false,
            estimate: 6,
            ownerIds: ['user-1'],
        }, cycleNumber)

        const sharedTask = buildEffectiveRhythmTask({
            id: 'shared-task',
            status: 'IN_PROGRESS',
            priority: 'HIGH',
            dueDate: new Date('2026-04-02T18:00:00.000Z'),
            startTime: new Date('2026-03-31T09:00:00.000Z'),
            endTime: new Date('2026-04-02T18:00:00.000Z'),
            projectId: 'project-1',
            complexity: 4,
            risk: 4,
            timeCost: 4,
            isRecurrent: false,
            estimate: 6,
            ownerIds: ['user-1', 'user-2'],
        }, cycleNumber)

        const soloMetrics = calculateUserRhythm([soloTask])
        const sharedMetrics = calculateUserRhythm([sharedTask])
        const soloTaskEntry = (soloMetrics.breakdown.taskLoads as Array<{ load: number; ownershipShare?: number }>)[0]
        const sharedTaskEntry = (sharedMetrics.breakdown.taskLoads as Array<{ load: number; ownershipShare?: number }>)[0]

        expect(sharedMetrics.taskCount).toBe(1)
        expect(sharedMetrics.irsScore).toBeLessThan(soloMetrics.irsScore)
        expect(sharedTaskEntry?.load ?? 0).toBeLessThan(soloTaskEntry?.load ?? 0)
        expect(sharedTaskEntry?.ownershipShare).toBe(0.5)
    })

    it('captures undated open tasks as planning debt without mixing them into weekly membership', () => {
        const planningDebt = calculatePlanningDebt([
            {
                id: 'undated-open',
                status: 'TODO',
                priority: 'HIGH',
                dueDate: null,
                startTime: null,
                endTime: null,
                completionDates: [],
                projectId: 'project-1',
                complexity: 3,
                risk: 2,
                timeCost: 3,
                isRecurrent: false,
                estimate: 4,
                ownerIds: ['user-1', 'user-2'],
            },
            {
                id: 'scheduled-open',
                status: 'TODO',
                priority: 'HIGH',
                dueDate: new Date('2026-04-02T18:00:00.000Z'),
                startTime: null,
                endTime: null,
                completionDates: [],
                projectId: 'project-1',
                complexity: 3,
                risk: 2,
                timeCost: 3,
                isRecurrent: false,
                estimate: 4,
                ownerIds: ['user-1'],
            },
        ], { shareByOwners: true })

        expect(planningDebt.undatedOpenTaskCount).toBe(1)
        expect(planningDebt.undatedOpenLoad).toBeGreaterThan(0)
    })
})
