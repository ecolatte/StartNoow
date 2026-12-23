'use server'

import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { CalendarDayType, CooldownTriggerType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import {
    deleteWorkspaceCalendarDay,
    ensureUserDailyRhythmCoverage,
    getActiveCooldownWindow,
    getWorkspaceCalendarDayRange,
    getWorkspaceTimeZone,
    getUserDailyRhythmRange,
    getUserWeeklyRhythmSummary,
    normalizeDailyRhythmDate,
    refreshDailyRhythmsForUsers,
    upsertWorkspaceCalendarDay,
} from '@/lib/rhythm/daily-service'
import { backfillAllWorkspaceRhythmMetrics, backfillWorkspaceRhythmMetrics, recomputeCycleRhythmMetrics, refreshRhythmSnapshots, type RhythmRefreshSnapshot } from '@/lib/rhythm/service'
import type { DailyRhythmContextType, DailyRhythmZone } from '@/lib/rhythm/daily-engine'
import { updateCycleIRSScore } from './cycle'

export interface PersonalDailyRhythmPanelPoint {
    date: Date
    offsetScore: number
    effectiveZone: DailyRhythmZone
    contextType: DailyRhythmContextType
    reasonTags: string[]
}

export interface PersonalDailyRhythmPanelData {
    anchorDate: Date
    latestPoint: {
        date: Date
        offsetScore: number
        effectiveZone: DailyRhythmZone
        contextType: DailyRhythmContextType
        reasonTags: string[]
        rawLoad: number
        baselineLoad14d: number
        actionSummary: string | null
        actionPriority: 'low' | 'medium' | 'high' | null
    } | null
    summary7d: {
        averageOffsetScore: number
        highPressureStreak: number
        volatility7d: number
        crossZoneCount7d: number
        hasRecoveryDay: boolean
        recoveryWindowIntruded: boolean
    }
    activeCooldown: {
        startDate: Date
        endDate: Date
        triggerType: CooldownTriggerType
    } | null
    points: PersonalDailyRhythmPanelPoint[]
}

export interface WorkspaceCalendarDayItem {
    id: string
    date: Date
    dayType: CalendarDayType
    source: 'SYSTEM' | 'MANUAL'
    note: string | null
}

function addDays(date: Date, days: number) {
    const next = new Date(date)
    next.setUTCDate(next.getUTCDate() + days)
    return next
}

async function getAffectedWorkspaceDailyRhythmUserIds(
    workspaceId: string,
    startDate: Date,
    endDate: Date
) {
    const timeZone = await getWorkspaceTimeZone(workspaceId)
    const normalizedStartDate = normalizeDailyRhythmDate(startDate, timeZone)
    const normalizedEndDate = normalizeDailyRhythmDate(endDate, timeZone)

    const [tasks, existingRecords] = await Promise.all([
        prisma.task.findMany({
            where: {
                workspaceId,
                deletedAt: null,
                status: { not: 'DELETED' },
                OR: [
                    { assigneeId: { not: null } },
                    { assignees: { some: {} } },
                ],
                AND: [
                    {
                        OR: [
                            { createdAt: { gte: normalizedStartDate, lte: normalizedEndDate } },
                            { startTime: { gte: normalizedStartDate, lte: normalizedEndDate } },
                            { endTime: { gte: normalizedStartDate, lte: normalizedEndDate } },
                            { dueDate: { gte: normalizedStartDate, lte: normalizedEndDate } },
                            {
                                activities: {
                                    some: {
                                        createdAt: {
                                            gte: normalizedStartDate,
                                            lte: normalizedEndDate,
                                        },
                                    },
                                },
                            },
                        ],
                    },
                ],
            },
            select: {
                assigneeId: true,
                assignees: {
                    select: { userId: true },
                },
            },
        }),
        prisma.userDailyRhythm.findMany({
            where: {
                workspaceId,
                date: {
                    gte: normalizedStartDate,
                    lte: normalizedEndDate,
                },
            },
            distinct: ['userId'],
            select: {
                userId: true,
            },
        }),
    ])

    return [...new Set([
        ...tasks.flatMap((task) => [
            task.assigneeId,
            ...task.assignees.map((assignee) => assignee.userId),
        ]),
        ...existingRecords.map((record) => record.userId),
    ].filter((value): value is string => Boolean(value)))].sort()
}

async function buildCalendarRefreshDates(workspaceId: string, date: Date) {
    const timeZone = await getWorkspaceTimeZone(workspaceId)
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)
    return Array.from({ length: 8 }, (_, index) => addDays(normalizedDate, index))
}

function readActionSummary(value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {
            summary: null,
            priority: null,
        } as const
    }

    const record = value as Record<string, unknown>
    return {
        summary: typeof record.summary === 'string' ? record.summary : null,
        priority: record.priority === 'low' || record.priority === 'medium' || record.priority === 'high'
            ? record.priority
            : null,
    } as const
}

async function isWorkspaceOwner(userId: string, workspaceId: string) {
    const membership = await prisma.workspaceMember.findFirst({
        where: {
            userId,
            workspaceId,
            role: 'OWNER',
        },
        select: { id: true },
    })

    return Boolean(membership)
}

export async function refreshRhythmsForTasks(workspaceId: string, snapshots: RhythmRefreshSnapshot[]) {
    const { results, cycleIds, deletedCycleIds } = await refreshRhythmSnapshots(workspaceId, snapshots)
    const deletedCycleIdSet = new Set(deletedCycleIds)

    await Promise.all(
        cycleIds
            .filter((cycleId) => !deletedCycleIdSet.has(cycleId))
            .map((cycleId) => updateCycleIRSScore(cycleId))
    )

    return results
}

export async function refreshDailyRhythmsForTaskChanges(
    workspaceId: string,
    userIds: string[],
    dates: Date[]
) {
    return refreshDailyRhythmsForUsers(workspaceId, userIds, dates)
}

export async function getWorkspaceCalendarDays(
    workspaceId: string,
    startDate: Date,
    endDate: Date
): Promise<WorkspaceCalendarDayItem[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId || !(await checkWorkspacePermission(userId, workspaceId, 'WORKSPACE', 'READ'))) {
        return []
    }

    const records = await getWorkspaceCalendarDayRange(workspaceId, startDate, endDate)
    return records.map((record) => ({
        id: record.id,
        date: record.date,
        dayType: record.dayType,
        source: record.source,
        note: record.note,
    }))
}

export async function setWorkspaceCalendarDayType(input: {
    workspaceId: string
    date: Date
    dayType: CalendarDayType
    note?: string | null
}) {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    const isOwner = await isWorkspaceOwner(userId, input.workspaceId)
    if (!isOwner) {
        return { success: false, message: '仅团队所有者可以设置自定义休息日' }
    }

    const refreshDates = await buildCalendarRefreshDates(input.workspaceId, input.date)
    const affectedUserIds = await getAffectedWorkspaceDailyRhythmUserIds(
        input.workspaceId,
        refreshDates[0],
        refreshDates[refreshDates.length - 1],
    )

    await upsertWorkspaceCalendarDay({
        workspaceId: input.workspaceId,
        date: input.date,
        dayType: input.dayType,
        source: 'MANUAL',
        note: input.note ?? null,
    })

    if (affectedUserIds.length > 0) {
        await refreshDailyRhythmsForUsers(input.workspaceId, affectedUserIds, refreshDates)
    }

    revalidatePath('/dashboard')
    revalidatePath('/cycles')

    return { success: true as const }
}

export async function clearWorkspaceCalendarDayType(
    workspaceId: string,
    date: Date
) {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    const isOwner = await isWorkspaceOwner(userId, workspaceId)
    if (!isOwner) {
        return { success: false, message: '仅团队所有者可以设置自定义休息日' }
    }

    const refreshDates = await buildCalendarRefreshDates(workspaceId, date)
    const affectedUserIds = await getAffectedWorkspaceDailyRhythmUserIds(
        workspaceId,
        refreshDates[0],
        refreshDates[refreshDates.length - 1],
    )

    await deleteWorkspaceCalendarDay(workspaceId, date)

    if (affectedUserIds.length > 0) {
        await refreshDailyRhythmsForUsers(workspaceId, affectedUserIds, refreshDates)
    }

    revalidatePath('/dashboard')
    revalidatePath('/cycles')

    return { success: true as const }
}

export async function getPersonalDailyRhythmPanel(
    workspaceId: string,
    referenceDate?: Date
): Promise<PersonalDailyRhythmPanelData | null> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId || !(await checkWorkspacePermission(userId, workspaceId, 'TASK', 'READ'))) {
        return null
    }

    const now = new Date()
    const anchorDate = referenceDate && referenceDate.getTime() < now.getTime()
        ? new Date(referenceDate)
        : now
    const pointsStartDate = addDays(anchorDate, -13)
    const summaryStartDate = addDays(anchorDate, -6)

    await ensureUserDailyRhythmCoverage(workspaceId, userId, pointsStartDate, anchorDate)

    const [points, summary7d, latestRecord, activeCooldown] = await Promise.all([
        getUserDailyRhythmRange(workspaceId, userId, pointsStartDate, anchorDate),
        getUserWeeklyRhythmSummary(workspaceId, userId, summaryStartDate, anchorDate),
        prisma.userDailyRhythm.findFirst({
            where: {
                workspaceId,
                userId,
                date: {
                    lte: anchorDate,
                },
            },
            orderBy: {
                date: 'desc',
            },
            select: {
                date: true,
                offsetScore: true,
                effectiveZone: true,
                contextType: true,
                reasonTags: true,
                rawLoad: true,
                baselineLoad14d: true,
                actionJson: true,
            },
        }),
        getActiveCooldownWindow(workspaceId, userId, anchorDate),
    ])

    const actionInfo = readActionSummary(latestRecord?.actionJson)

    return {
        anchorDate,
        latestPoint: latestRecord
            ? {
                date: latestRecord.date,
                offsetScore: latestRecord.offsetScore,
                effectiveZone: latestRecord.effectiveZone as DailyRhythmZone,
                contextType: latestRecord.contextType as DailyRhythmContextType,
                reasonTags: latestRecord.reasonTags,
                rawLoad: latestRecord.rawLoad,
                baselineLoad14d: latestRecord.baselineLoad14d,
                actionSummary: actionInfo.summary,
                actionPriority: actionInfo.priority,
            }
            : null,
        summary7d: {
            averageOffsetScore: summary7d.averageOffsetScore,
            highPressureStreak: summary7d.highPressureStreak,
            volatility7d: summary7d.volatility7d,
            crossZoneCount7d: summary7d.crossZoneCount7d,
            hasRecoveryDay: summary7d.hasRecoveryDay,
            recoveryWindowIntruded: summary7d.recoveryWindowIntruded,
        },
        activeCooldown: activeCooldown
            ? {
                startDate: activeCooldown.startDate,
                endDate: activeCooldown.endDate,
                triggerType: activeCooldown.triggerType,
            }
            : null,
        points: points.map((point) => ({
            date: point.date,
            offsetScore: point.offsetScore,
            effectiveZone: point.effectiveZone,
            contextType: point.contextType,
            reasonTags: point.reasonTags,
        })),
    }
}

export async function refreshRhythmsForCycles(cycleIds: string[]) {
    const uniqueCycleIds = [...new Set(cycleIds)]
    if (uniqueCycleIds.length === 0) {
        return []
    }

    const results = []
    for (const cycleId of uniqueCycleIds) {
        const [rhythmResult] = await Promise.all([
            recomputeCycleRhythmMetrics(cycleId),
            updateCycleIRSScore(cycleId),
        ])
        results.push(rhythmResult)
    }

    return results
}

export async function refreshRhythmsForWorkspace(workspaceId: string) {
    const cycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { not: null },
        },
        select: {
            id: true,
        },
        orderBy: {
            startDate: 'asc',
        },
    })

    return refreshRhythmsForCycles(cycles.map((cycle) => cycle.id))
}

export async function refreshRhythmsForProject(projectId: string) {
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
            workspaceId: true,
        },
    })

    if (!project) {
        return []
    }

    return refreshRhythmsForWorkspace(project.workspaceId)
}

export async function backfillWorkspaceRhythms(workspaceId: string) {
    const results = await backfillWorkspaceRhythmMetrics(workspaceId)
    await Promise.all(results.map((result) => updateCycleIRSScore(result.cycleId)))
    return results
}

export async function backfillAllWorkspacesRhythms() {
    const results = await backfillAllWorkspaceRhythmMetrics()
    await Promise.all(results.map((result) => updateCycleIRSScore(result.cycleId)))
    return results
}
