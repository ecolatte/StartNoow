import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DailyRhythmPoint } from './daily-service'
import {
    ensureUserDailyRhythmCoverage,
    normalizeDailyRhythmDate,
    summarizeDailyRhythmPoints,
    summarizeWorkspaceDailyRhythmOverview,
    type WorkspaceDailyRhythmUserSummary,
} from './daily-service'

const prismaMock = vi.hoisted(() => ({
    userAIProfile: {
        findUnique: vi.fn(),
    },
    workspace: {
        findUnique: vi.fn(),
    },
    workspaceCalendarDay: {
        findUnique: vi.fn(),
    },
    task: {
        findMany: vi.fn(),
    },
    userDailyRhythm: {
        count: vi.fn(),
        findMany: vi.fn(),
        upsert: vi.fn(),
    },
    userCooldownWindow: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
}))

vi.mock('@/lib/prisma', () => ({
    Prisma: {},
    prisma: prismaMock,
}))

function createPoint(input: Partial<DailyRhythmPoint> & Pick<DailyRhythmPoint, 'date' | 'offsetScore'>): DailyRhythmPoint {
    return {
        date: input.date,
        offsetScore: input.offsetScore,
        baseZone: input.baseZone ?? 'HEALTHY',
        effectiveZone: input.effectiveZone ?? 'HEALTHY',
        contextType: input.contextType ?? 'STANDARD_WORKDAY',
        reasonTags: input.reasonTags ?? [],
    }
}

function createUserSummary(input: Partial<WorkspaceDailyRhythmUserSummary> & Pick<WorkspaceDailyRhythmUserSummary, 'userId' | 'offsetScore'>): WorkspaceDailyRhythmUserSummary {
    return {
        userId: input.userId,
        name: input.name ?? input.userId,
        email: input.email ?? `${input.userId}@example.com`,
        offsetScore: input.offsetScore,
        effectiveZone: input.effectiveZone ?? 'HEALTHY',
        contextType: input.contextType ?? 'STANDARD_WORKDAY',
        reasonTags: input.reasonTags ?? [],
        rawLoad: input.rawLoad ?? 0,
        baselineLoad14d: input.baselineLoad14d ?? 18,
        actionSummary: input.actionSummary ?? null,
        actionPriority: input.actionPriority ?? null,
    }
}

describe('daily rhythm service', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        prismaMock.workspace.findUnique.mockResolvedValue({
            timezone: 'UTC',
            ownerId: 'owner-1',
        })
        prismaMock.userAIProfile.findUnique.mockResolvedValue({
            timezone: 'UTC',
        })
        prismaMock.workspaceCalendarDay.findUnique.mockResolvedValue(null)
        prismaMock.task.findMany.mockResolvedValue([])
        prismaMock.userDailyRhythm.count.mockResolvedValue(0)
        prismaMock.userDailyRhythm.findMany.mockResolvedValue([])
        prismaMock.userDailyRhythm.upsert.mockResolvedValue({})
        prismaMock.userCooldownWindow.findFirst.mockResolvedValue(null)
        prismaMock.userCooldownWindow.create.mockResolvedValue({})
        prismaMock.userCooldownWindow.update.mockResolvedValue({})
    })

    it('normalizes stored dates to workspace-local midnight instead of UTC midnight', () => {
        expect(normalizeDailyRhythmDate(new Date('2026-04-22T18:00:00.000Z'), 'Asia/Shanghai').toISOString())
            .toBe('2026-04-22T16:00:00.000Z')

        expect(normalizeDailyRhythmDate(new Date('2026-04-22T06:00:00.000Z'), 'America/Los_Angeles').toISOString())
            .toBe('2026-04-21T07:00:00.000Z')
    })

    it.each([
        ['UTC', '2026-04-06T00:00:00.000Z', '2026-04-06T00:00:00.000Z'],
        ['Asia/Shanghai', '2026-04-22T16:00:00.000Z', '2026-04-22T16:00:00.000Z'],
        ['America/Los_Angeles', '2026-03-08T20:00:00.000Z', '2026-03-08T08:00:00.000Z'],
        ['America/Los_Angeles', '2026-11-01T20:00:00.000Z', '2026-11-01T07:00:00.000Z'],
    ])('keeps midnight stable across normalization in %s for %s', (timeZone, input, expected) => {
        const normalized = normalizeDailyRhythmDate(new Date(input), timeZone)
        expect(normalized.toISOString()).toBe(expected)
        expect(normalizeDailyRhythmDate(normalized, timeZone).toISOString()).toBe(expected)
    })

    it('summarizes average score, volatility, zone crossing, and recovery flags from daily points', () => {
        const points: DailyRhythmPoint[] = [
            createPoint({
                date: new Date('2026-04-07T00:00:00.000Z'),
                offsetScore: -28,
                baseZone: 'RECOVERY',
                effectiveZone: 'RECOVERY',
                contextType: 'NATURAL_RECOVERY_DAY',
            }),
            createPoint({
                date: new Date('2026-04-08T00:00:00.000Z'),
                offsetScore: 12,
            }),
            createPoint({
                date: new Date('2026-04-09T00:00:00.000Z'),
                offsetScore: 26,
                baseZone: 'HIGH_PRESSURE',
                effectiveZone: 'HIGH_PRESSURE',
            }),
        ]

        const summary = summarizeDailyRhythmPoints(
            'user-1',
            new Date('2026-04-07T00:00:00.000Z'),
            new Date('2026-04-09T23:59:59.999Z'),
            points,
        )

        expect(summary.averageOffsetScore).toBe(3.3)
        expect(summary.crossZoneCount7d).toBe(2)
        expect(summary.volatility7d).toBe(54)
        expect(summary.highPressureStreak).toBe(1)
        expect(summary.hasRecoveryDay).toBe(true)
        expect(summary.recoveryWindowIntruded).toBe(false)
    })

    it('tracks the current high-pressure streak and recovery-window intrusion', () => {
        const points: DailyRhythmPoint[] = [
            createPoint({
                date: new Date('2026-04-10T00:00:00.000Z'),
                offsetScore: 24,
                baseZone: 'HIGH_PRESSURE',
                effectiveZone: 'HIGH_PRESSURE',
            }),
            createPoint({
                date: new Date('2026-04-11T00:00:00.000Z'),
                offsetScore: 38,
                baseZone: 'HIGH_PRESSURE',
                effectiveZone: 'HIGH_PRESSURE',
                contextType: 'NATURAL_RECOVERY_DAY',
            }),
            createPoint({
                date: new Date('2026-04-12T00:00:00.000Z'),
                offsetScore: 61,
                baseZone: 'OVERLOAD',
                effectiveZone: 'OVERLOAD',
            }),
            createPoint({
                date: new Date('2026-04-13T00:00:00.000Z'),
                offsetScore: 5,
            }),
        ]

        const summary = summarizeDailyRhythmPoints(
            'user-2',
            new Date('2026-04-10T00:00:00.000Z'),
            new Date('2026-04-13T23:59:59.999Z'),
            points,
        )

        expect(summary.averageOffsetScore).toBe(32)
        expect(summary.highPressureStreak).toBe(0)
        expect(summary.recoveryWindowIntruded).toBe(true)
        expect(summary.hasRecoveryDay).toBe(false)
    })

    it('does not reuse an older high-pressure streak after a healthy day', () => {
        const summary = summarizeDailyRhythmPoints(
            'user-3',
            new Date('2026-04-01T00:00:00.000Z'),
            new Date('2026-04-04T23:59:59.999Z'),
            [
                createPoint({
                    date: new Date('2026-04-01T00:00:00.000Z'),
                    offsetScore: 62,
                    baseZone: 'OVERLOAD',
                    effectiveZone: 'OVERLOAD',
                }),
                createPoint({
                    date: new Date('2026-04-02T00:00:00.000Z'),
                    offsetScore: 28,
                    baseZone: 'HIGH_PRESSURE',
                    effectiveZone: 'HIGH_PRESSURE',
                }),
                createPoint({
                    date: new Date('2026-04-03T00:00:00.000Z'),
                    offsetScore: 0,
                }),
                createPoint({
                    date: new Date('2026-04-04T00:00:00.000Z'),
                    offsetScore: 35,
                    baseZone: 'HIGH_PRESSURE',
                    effectiveZone: 'HIGH_PRESSURE',
                }),
            ],
        )

        expect(summary.highPressureStreak).toBe(1)
    })

    it('fills missing daily rhythm coverage even when the user has no assigned tasks', async () => {
        const filled = await ensureUserDailyRhythmCoverage(
            'workspace-1',
            'user-1',
            new Date('2026-04-06T12:00:00.000Z'),
            new Date('2026-04-07T12:00:00.000Z'),
            { warmupDays: 0 },
        )

        expect(filled).toBe(true)
        expect(prismaMock.task.findMany).toHaveBeenCalledTimes(2)
        expect(prismaMock.userDailyRhythm.upsert).toHaveBeenCalledTimes(2)
        expect(prismaMock.userDailyRhythm.upsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
            where: {
                workspaceId_userId_date: {
                    workspaceId: 'workspace-1',
                    userId: 'user-1',
                    date: new Date('2026-04-06T00:00:00.000Z'),
                },
            },
            create: expect.objectContaining({
                workspaceId: 'workspace-1',
                userId: 'user-1',
                date: new Date('2026-04-06T00:00:00.000Z'),
                rawLoad: 0,
            }),
        }))
        expect(prismaMock.userDailyRhythm.upsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: {
                workspaceId_userId_date: {
                    workspaceId: 'workspace-1',
                    userId: 'user-1',
                    date: new Date('2026-04-07T00:00:00.000Z'),
                },
            },
            create: expect.objectContaining({
                workspaceId: 'workspace-1',
                userId: 'user-1',
                date: new Date('2026-04-07T00:00:00.000Z'),
                rawLoad: 0,
            }),
        }))
    })

    it('summarizes workspace and project daily rhythm from user records and project task links', () => {
        const overview = summarizeWorkspaceDailyRhythmOverview({
            workspaceId: 'workspace-1',
            date: new Date('2026-04-08T00:00:00.000Z'),
            users: [
                createUserSummary({
                    userId: 'user-1',
                    offsetScore: 72,
                    effectiveZone: 'OVERLOAD',
                    reasonTags: ['恢复不足', '计划失真'],
                }),
                createUserSummary({
                    userId: 'user-2',
                    offsetScore: 34,
                    effectiveZone: 'HIGH_PRESSURE',
                    reasonTags: ['计划失真'],
                }),
                createUserSummary({
                    userId: 'user-3',
                    offsetScore: -22,
                    effectiveZone: 'RECOVERY',
                    contextType: 'NATURAL_RECOVERY_DAY',
                    reasonTags: ['正常恢复'],
                }),
            ],
            projectTaskLinks: [
                {
                    taskId: 'task-1',
                    projectId: 'project-1',
                    projectName: 'Launch',
                    ownerIds: ['user-1', 'user-2'],
                },
                {
                    taskId: 'task-2',
                    projectId: 'project-2',
                    projectName: 'Ops',
                    ownerIds: ['user-3'],
                },
            ],
        })

        expect(overview.averageOffsetScore).toBe(28)
        expect(overview.highPressureUserCount).toBe(2)
        expect(overview.recoveryUserCount).toBe(1)
        expect(overview.zoneCounts.OVERLOAD).toBe(1)
        expect(overview.reasonTags).toEqual(['计划失真', '恢复不足', '正常恢复'])
        expect(overview.projectSummaries).toHaveLength(2)
        expect(overview.projectSummaries[0]).toEqual(expect.objectContaining({
            projectId: 'project-1',
            projectName: 'Launch',
            taskCount: 1,
            contributorCount: 2,
            averageOffsetScore: 53,
            highPressureUserCount: 2,
            overloadUserCount: 1,
        }))
        expect(overview.projectSummaries[0].topPressureUsers.map((user) => user.userId)).toEqual(['user-1', 'user-2'])
    })
})
