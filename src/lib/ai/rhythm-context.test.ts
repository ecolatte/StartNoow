import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
    buildAIRhythmContextPrompt,
    getAIRhythmContext,
    shouldInjectAIRhythmContext,
    type AIRhythmContext,
} from './rhythm-context'

const serviceMock = vi.hoisted(() => ({
    ensureUserDailyRhythmCoverage: vi.fn(),
    getActiveCooldownWindow: vi.fn(),
    getUserDailyRhythmRange: vi.fn(),
    getUserWeeklyRhythmSummary: vi.fn(),
    getWorkspaceDailyRhythmOverview: vi.fn(),
}))

vi.mock('@/lib/rhythm/daily-service', () => serviceMock)

function createContext(): AIRhythmContext {
    const anchorDate = new Date('2026-04-20T00:00:00.000Z')
    const personal = {
        userId: 'user-1',
        name: 'Alan',
        email: 'alan@example.com',
        offsetScore: 26,
        effectiveZone: 'HIGH_PRESSURE' as const,
        contextType: 'STANDARD_WORKDAY' as const,
        reasonTags: ['计划失真', '恢复不足'],
        rawLoad: 41,
        baselineLoad14d: 22,
        actionSummary: '推迟低优先级任务，保留恢复窗口',
        actionPriority: 'high' as const,
    }

    return {
        anchorDate,
        personal,
        summary7d: {
            userId: 'user-1',
            startDate: new Date('2026-04-14T00:00:00.000Z'),
            endDate: anchorDate,
            averageOffsetScore: 18.4,
            crossZoneCount7d: 2,
            volatility7d: 31,
            highPressureStreak: 3,
            hasRecoveryDay: true,
            recoveryWindowIntruded: true,
        },
        activeCooldown: {
            startDate: new Date('2026-04-19T00:00:00.000Z'),
            endDate: new Date('2026-04-25T00:00:00.000Z'),
            triggerType: 'SUSTAINED_HIGH_PRESSURE',
        },
        workspace: {
            workspaceId: 'workspace-1',
            date: anchorDate,
            userCount: 3,
            averageOffsetScore: 17.2,
            zoneCounts: {
                OVERLOAD: 1,
                HIGH_PRESSURE: 1,
                HEALTHY: 1,
                RECOVERY: 0,
                UNDER_RHYTHM: 0,
            },
            contextCounts: {
                STANDARD_WORKDAY: 2,
                NATURAL_RECOVERY_DAY: 0,
                COOLDOWN: 1,
                SPRINT_WINDOW: 0,
                ANOMALOUS_DATA: 0,
            },
            highPressureUserCount: 2,
            overloadUserCount: 1,
            recoveryUserCount: 0,
            cooldownUserCount: 1,
            recoveryWindowIntrudedUserCount: 1,
            reasonTags: ['计划失真', '恢复不足'],
            users: [personal],
            topPressureUsers: [personal],
            projectSummaries: [
                {
                    projectId: 'project-1',
                    projectName: 'Launch',
                    taskCount: 4,
                    contributorCount: 2,
                    averageOffsetScore: 29.5,
                    zoneCounts: {
                        OVERLOAD: 1,
                        HIGH_PRESSURE: 1,
                        HEALTHY: 0,
                        RECOVERY: 0,
                        UNDER_RHYTHM: 0,
                    },
                    highPressureUserCount: 2,
                    overloadUserCount: 1,
                    recoveryUserCount: 0,
                    reasonTags: ['计划失真'],
                    topPressureUsers: [personal],
                },
            ],
        },
        project: {
            projectId: 'project-1',
            projectName: 'Launch',
            taskCount: 4,
            contributorCount: 2,
            averageOffsetScore: 29.5,
            zoneCounts: {
                OVERLOAD: 1,
                HIGH_PRESSURE: 1,
                HEALTHY: 0,
                RECOVERY: 0,
                UNDER_RHYTHM: 0,
            },
            highPressureUserCount: 2,
            overloadUserCount: 1,
            recoveryUserCount: 0,
            reasonTags: ['计划失真'],
            topPressureUsers: [personal],
        },
        points: [],
    }
}

describe('AI rhythm context', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('injects for weekly planning and load-related messages only', () => {
        expect(shouldInjectAIRhythmContext({
            message: '随便聊聊',
            surface: 'weekly-plan',
        })).toBe(true)
        expect(shouldInjectAIRhythmContext({
            message: '帮我看看今天任务是不是太多了',
        })).toBe(true)
        expect(shouldInjectAIRhythmContext({
            message: '写一段项目介绍',
        })).toBe(false)
    })

    it('builds personal, workspace, project and safety prompt lines', () => {
        const prompt = buildAIRhythmContextPrompt(createContext())

        expect(prompt).toContain('## IRS 2.0 节律上下文')
        expect(prompt).toContain('今日个人偏移：+26.0')
        expect(prompt).toContain('今日负载：41.0 / 14d 基线 22.0')
        expect(prompt).toContain('团队今日：3 人有记录')
        expect(prompt).toContain('当前项目今日：Launch')
        expect(prompt).toContain('不要把 IRS 当绩效评价')
    })

    it('loads coverage, weekly summary, cooldown and workspace overview for the prompt context', async () => {
        const context = createContext()
        serviceMock.ensureUserDailyRhythmCoverage.mockResolvedValue(true)
        serviceMock.getUserDailyRhythmRange.mockResolvedValue([
            {
                date: new Date('2026-04-20T00:00:00.000Z'),
                offsetScore: 26,
                baseZone: 'HIGH_PRESSURE',
                effectiveZone: 'HIGH_PRESSURE',
                contextType: 'STANDARD_WORKDAY',
                reasonTags: ['计划失真'],
            },
        ])
        serviceMock.getUserWeeklyRhythmSummary.mockResolvedValue({
            ...context.summary7d,
            points: [],
        })
        serviceMock.getActiveCooldownWindow.mockResolvedValue(context.activeCooldown)
        serviceMock.getWorkspaceDailyRhythmOverview.mockResolvedValue(context.workspace)

        const result = await getAIRhythmContext({
            workspaceId: 'workspace-1',
            userId: 'user-1',
            projectId: 'project-1',
            referenceDate: context.anchorDate,
        })

        expect(serviceMock.ensureUserDailyRhythmCoverage).toHaveBeenCalledWith(
            'workspace-1',
            'user-1',
            new Date('2026-04-07T00:00:00.000Z'),
            context.anchorDate,
        )
        expect(serviceMock.getUserWeeklyRhythmSummary).toHaveBeenCalledWith(
            'workspace-1',
            'user-1',
            new Date('2026-04-14T00:00:00.000Z'),
            context.anchorDate,
        )
        expect(serviceMock.getWorkspaceDailyRhythmOverview).toHaveBeenCalledWith(
            'workspace-1',
            context.anchorDate,
            'user-1',
        )
        expect(result?.personal?.userId).toBe('user-1')
        expect(result?.project?.projectId).toBe('project-1')
        expect(result?.points).toHaveLength(1)
    })
})
