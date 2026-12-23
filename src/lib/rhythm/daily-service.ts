import { Prisma, prisma } from '@/lib/prisma'
import { calculateTaskLoad } from '@/lib/math/irs-engine'
import {
    DAILY_RHYTHM_MODEL_VERSION,
    computeOffsetScore,
    deriveDailyRhythmSignals,
    evaluateCooldownTrigger,
    evaluateDailyRhythm,
    getDailyRhythmZone,
    shouldRecoverFromCooldown,
    type DailyRhythmActionPlan,
    type DailyRhythmComputationResult,
    type DailyRhythmContextType,
    type DailyRhythmEvaluationInput,
    type DailyRhythmSignals,
    type DailyRhythmZone,
} from '@/lib/rhythm/daily-engine'
import { isCompletedTaskStatus, normalizeTaskStatusValue } from '@/lib/rhythm/engine'

const DEFAULT_DAILY_BASELINE = 18
const DAILY_RECOMPUTE_WINDOW_DAYS = 7
const COOLDOWN_WINDOW_DAYS = 7

type DailyTaskRecord = {
    id: string
    createdAt: Date
    status: string
    priority: string
    dueDate: Date | null
    startTime: Date | null
    endTime: Date | null
    projectId: string | null
    assigneeId: string | null
    complexity: number
    risk: number
    timeCost: number
    isRecurrent: boolean
    estimate: number | null
    loadScore: number | null
    assignees: Array<{ userId: string }>
    activities: Array<{
        createdAt: Date
        action: string
        field: string | null
        oldValue: string | null
        newValue: string | null
    }>
}

export interface DailyRhythmPoint {
    date: Date
    offsetScore: number
    baseZone: DailyRhythmZone
    effectiveZone: DailyRhythmZone
    contextType: DailyRhythmContextType
    reasonTags: string[]
}

export interface WeeklyRhythmSummary {
    userId: string
    startDate: Date
    endDate: Date
    averageOffsetScore: number
    crossZoneCount7d: number
    volatility7d: number
    highPressureStreak: number
    hasRecoveryDay: boolean
    recoveryWindowIntruded: boolean
    points: DailyRhythmPoint[]
}

export interface WorkspaceDailyRhythmBackfillResult {
    workspaceId: string
    userIds: string[]
    startDate: Date
    endDate: Date
}

export interface WorkspaceDailyRhythmUserSummary {
    userId: string
    name: string | null
    email: string | null
    offsetScore: number
    effectiveZone: DailyRhythmZone
    contextType: DailyRhythmContextType
    reasonTags: string[]
    rawLoad: number
    baselineLoad14d: number
    actionSummary: string | null
    actionPriority: 'low' | 'medium' | 'high' | null
}

export interface ProjectDailyRhythmSummary {
    projectId: string
    projectName: string
    taskCount: number
    contributorCount: number
    averageOffsetScore: number
    zoneCounts: Record<DailyRhythmZone, number>
    highPressureUserCount: number
    overloadUserCount: number
    recoveryUserCount: number
    reasonTags: string[]
    topPressureUsers: WorkspaceDailyRhythmUserSummary[]
}

export interface WorkspaceDailyRhythmOverview {
    workspaceId: string
    date: Date
    userCount: number
    averageOffsetScore: number
    zoneCounts: Record<DailyRhythmZone, number>
    contextCounts: Record<DailyRhythmContextType, number>
    highPressureUserCount: number
    overloadUserCount: number
    recoveryUserCount: number
    cooldownUserCount: number
    recoveryWindowIntrudedUserCount: number
    reasonTags: string[]
    users: WorkspaceDailyRhythmUserSummary[]
    topPressureUsers: WorkspaceDailyRhythmUserSummary[]
    projectSummaries: ProjectDailyRhythmSummary[]
}

export interface WorkspaceCalendarDayRecord {
    id: string
    workspaceId: string
    date: Date
    dayType: 'WORKDAY' | 'WEEKEND' | 'HOLIDAY' | 'OPTIONAL_REST' | 'OPTIONAL_WORKDAY'
    source: 'SYSTEM' | 'MANUAL'
    note: string | null
}

type WorkspaceDailyRhythmRecord = {
    userId: string
    offsetScore: number
    effectiveZone: DailyRhythmZone
    contextType: DailyRhythmContextType
    reasonTags: string[]
    rawLoad: number
    baselineLoad14d: number
    actionJson: Prisma.JsonValue | null
    user: {
        id: string
        name: string | null
        email: string | null
    } | null
}

type DailyProjectTaskRecord = DailyTaskRecord & {
    project: {
        id: string
        name: string
    } | null
}

export interface DailyProjectTaskLink {
    taskId: string
    projectId: string
    projectName: string
    ownerIds: string[]
}

function round1(value: number): number {
    return Math.round(value * 10) / 10
}

function toJsonValue(value: Record<string, unknown>): Prisma.InputJsonValue {
    return value as Prisma.InputJsonValue
}

function createZoneCounts(): Record<DailyRhythmZone, number> {
    return {
        OVERLOAD: 0,
        HIGH_PRESSURE: 0,
        HEALTHY: 0,
        RECOVERY: 0,
        UNDER_RHYTHM: 0,
    }
}

function createContextCounts(): Record<DailyRhythmContextType, number> {
    return {
        STANDARD_WORKDAY: 0,
        NATURAL_RECOVERY_DAY: 0,
        COOLDOWN: 0,
        SPRINT_WINDOW: 0,
        ANOMALOUS_DATA: 0,
    }
}

function readDailyRhythmActionInfo(value: unknown) {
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

function addDays(date: Date, days: number): Date {
    const next = new Date(date)
    next.setUTCDate(next.getUTCDate() + days)
    return next
}

function formatDayKey(date: Date, timeZone: string): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date)
}

function getDateTimePartsInTimeZone(date: Date, timeZone: string) {
    return Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hourCycle: 'h23',
        })
            .formatToParts(date)
            .filter((part) => part.type !== 'literal')
            .map((part) => [part.type, part.value])
    ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>
}

function parseDayKey(dayKey: string, timeZone: string): Date {
    const [year, month, day] = dayKey.split('-').map(Number)
    let utcDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0))

    for (let index = 0; index < 5; index += 1) {
        const parts = getDateTimePartsInTimeZone(utcDate, timeZone)
        const observedUtc = Date.UTC(
            Number(parts.year),
            Number(parts.month) - 1,
            Number(parts.day),
            Number(parts.hour),
            Number(parts.minute),
            Number(parts.second),
        )
        const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0)
        const diff = observedUtc - targetUtc

        if (diff === 0) {
            return utcDate
        }

        utcDate = new Date(utcDate.getTime() - diff)
    }

    return utcDate
}

function getSafeTimeZone(timezone?: string | null) {
    if (!timezone) return 'UTC'

    try {
        Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date())
        return timezone
    } catch {
        return 'UTC'
    }
}

function getTaskOwnerIds(task: Pick<DailyTaskRecord, 'assigneeId' | 'assignees'>): string[] {
    return [...new Set([
        task.assigneeId,
        ...task.assignees.map((assignee) => assignee.userId),
    ].filter((value): value is string => Boolean(value)))].sort()
}

function getOwnershipShare(task: Pick<DailyTaskRecord, 'assigneeId' | 'assignees'>): number {
    const ownerCount = getTaskOwnerIds(task).length
    return ownerCount > 1 ? 1 / ownerCount : 1
}

function isTaskAssignedToUser(task: DailyTaskRecord, userId: string): boolean {
    return task.assigneeId === userId || task.assignees.some((assignee) => assignee.userId === userId)
}

function getTaskLoadForUser(task: DailyTaskRecord): number {
    const baseLoad = task.loadScore ?? calculateTaskLoad({
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        estimate: task.estimate ?? undefined,
        priority: task.priority,
        dueDate: task.dueDate ?? undefined,
    })

    return round1(baseLoad * getOwnershipShare(task))
}

function isTaskScheduledOnDay(task: DailyTaskRecord, dayKey: string, timeZone: string): boolean {
    if (task.startTime && task.endTime) {
        const startKey = formatDayKey(task.startTime, timeZone)
        const endKey = formatDayKey(task.endTime, timeZone)
        return startKey <= dayKey && dayKey <= endKey
    }

    if (task.startTime) {
        return formatDayKey(task.startTime, timeZone) === dayKey
    }

    if (task.endTime) {
        return formatDayKey(task.endTime, timeZone) === dayKey
    }

    if (task.dueDate) {
        return formatDayKey(task.dueDate, timeZone) === dayKey
    }

    return false
}

function isTaskUnscheduled(task: DailyTaskRecord): boolean {
    return !task.startTime && !task.endTime && !task.dueDate
}

function getActivitiesOnDay(task: DailyTaskRecord, dayKey: string, timeZone: string) {
    return task.activities.filter((activity) => formatDayKey(activity.createdAt, timeZone) === dayKey)
}

function didTaskEnterExecutionOnDay(task: DailyTaskRecord, dayKey: string, timeZone: string): boolean {
    if (formatDayKey(task.createdAt, timeZone) === dayKey && normalizeTaskStatusValue(task.status) === 'IN_PROGRESS') {
        return true
    }

    return getActivitiesOnDay(task, dayKey, timeZone).some((activity) =>
        activity.field === 'status' && normalizeTaskStatusValue(activity.newValue) === 'IN_PROGRESS'
    )
}

function didTaskCompleteOnDay(task: DailyTaskRecord, dayKey: string, timeZone: string): boolean {
    if (formatDayKey(task.createdAt, timeZone) === dayKey && isCompletedTaskStatus(task.status)) {
        return true
    }

    return getActivitiesOnDay(task, dayKey, timeZone).some((activity) =>
        activity.field === 'status' && isCompletedTaskStatus(normalizeTaskStatusValue(activity.newValue))
    )
}

function buildDateRangeKeys(startDate: Date, endDate: Date, timeZone: string): string[] {
    const keys: string[] = []
    const seen = new Set<string>()

    for (let cursor = new Date(startDate); cursor.getTime() <= endDate.getTime(); cursor = addDays(cursor, 1)) {
        const key = formatDayKey(cursor, timeZone)
        if (!seen.has(key)) {
            seen.add(key)
            keys.push(key)
        }
    }

    return keys.sort()
}

function computeHighPressureStreak(recentScores: number[]): number {
    let streak = 0
    for (const score of recentScores) {
        if (score >= 20) {
            streak += 1
        } else {
            break
        }
    }

    return streak
}

function computeRecoveryIntrusionStreak(recentPoints: Array<Pick<DailyRhythmPoint, 'contextType' | 'offsetScore'>>): number {
    let streak = 0
    for (const point of recentPoints) {
        if (point.contextType === 'NATURAL_RECOVERY_DAY' && point.offsetScore >= 20) {
            streak += 1
        } else {
            break
        }
    }

    return streak
}

async function getUserTimeZone(userId: string): Promise<string> {
    const profile = await prisma.userAIProfile.findUnique({
        where: { userId },
        select: { timezone: true },
    })

    return getSafeTimeZone(profile?.timezone)
}

export async function getWorkspaceTimeZone(
    workspaceId: string,
    fallbackUserId?: string
): Promise<string> {
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { timezone: true, ownerId: true },
    })

    if (workspace?.timezone) {
        return getSafeTimeZone(workspace.timezone)
    }

    if (fallbackUserId) {
        const userTimeZone = await getUserTimeZone(fallbackUserId)
        if (userTimeZone) {
            return userTimeZone
        }
    }

    if (workspace?.ownerId) {
        return getUserTimeZone(workspace.ownerId)
    }

    return 'UTC'
}

async function fetchUserAssignedTasks(
    workspaceId: string,
    userId: string,
    windowStart: Date,
    windowEnd: Date
): Promise<DailyTaskRecord[]> {
    return prisma.task.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { assigneeId: userId },
                { assignees: { some: { userId } } },
            ],
            AND: [
                {
                    OR: [
                        { createdAt: { lte: windowEnd } },
                        { startTime: { lte: windowEnd } },
                        { endTime: { lte: windowEnd } },
                        { dueDate: { lte: windowEnd } },
                        {
                            activities: {
                                some: {
                                    createdAt: {
                                        gte: windowStart,
                                        lte: windowEnd,
                                    },
                                },
                            },
                        },
                    ],
                },
            ],
        },
        select: {
            id: true,
            createdAt: true,
            status: true,
            priority: true,
            dueDate: true,
            startTime: true,
            endTime: true,
            projectId: true,
            assigneeId: true,
            complexity: true,
            risk: true,
            timeCost: true,
            isRecurrent: true,
            estimate: true,
            loadScore: true,
            assignees: {
                select: { userId: true },
            },
            activities: {
                where: {
                    createdAt: {
                        gte: windowStart,
                        lte: windowEnd,
                    },
                },
                select: {
                    createdAt: true,
                    action: true,
                    field: true,
                    oldValue: true,
                    newValue: true,
                },
                orderBy: {
                    createdAt: 'asc',
                },
            },
        },
        orderBy: {
            createdAt: 'desc',
        },
    }) as Promise<DailyTaskRecord[]>
}

async function fetchWorkspaceDailyProjectTasks(
    workspaceId: string,
    dayStart: Date,
    dayEnd: Date
): Promise<DailyProjectTaskRecord[]> {
    return prisma.task.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            projectId: { not: null },
            OR: [
                { startTime: { gte: dayStart, lt: dayEnd } },
                { endTime: { gte: dayStart, lt: dayEnd } },
                { dueDate: { gte: dayStart, lt: dayEnd } },
                {
                    AND: [
                        { startTime: { lt: dayEnd } },
                        { endTime: { gte: dayStart } },
                    ],
                },
                { createdAt: { gte: dayStart, lt: dayEnd } },
                {
                    activities: {
                        some: {
                            createdAt: {
                                gte: dayStart,
                                lt: dayEnd,
                            },
                        },
                    },
                },
            ],
        },
        select: {
            id: true,
            createdAt: true,
            status: true,
            priority: true,
            dueDate: true,
            startTime: true,
            endTime: true,
            projectId: true,
            assigneeId: true,
            complexity: true,
            risk: true,
            timeCost: true,
            isRecurrent: true,
            estimate: true,
            loadScore: true,
            assignees: {
                select: { userId: true },
            },
            project: {
                select: {
                    id: true,
                    name: true,
                },
            },
            activities: {
                where: {
                    createdAt: {
                        gte: dayStart,
                        lt: dayEnd,
                    },
                },
                select: {
                    createdAt: true,
                    action: true,
                    field: true,
                    oldValue: true,
                    newValue: true,
                },
                orderBy: {
                    createdAt: 'asc',
                },
            },
        },
        orderBy: {
            createdAt: 'desc',
        },
    }) as Promise<DailyProjectTaskRecord[]>
}

async function getHistoricalLoadSamples(
    workspaceId: string,
    userId: string,
    targetDate: Date,
    timeZone: string
) {
    const startDate = addDays(targetDate, -14)
    return prisma.userDailyRhythm.findMany({
        where: {
            workspaceId,
            userId,
            date: {
                gte: normalizeDailyRhythmDate(startDate, timeZone),
                lt: normalizeDailyRhythmDate(targetDate, timeZone),
            },
            contextType: {
                not: 'ANOMALOUS_DATA',
            },
        },
        orderBy: {
            date: 'desc',
        },
        select: {
            date: true,
            rawLoad: true,
            contextType: true,
        },
    })
}

function computeBaselineLoad(
    history: Array<{
        date: Date
        rawLoad: number
        contextType: string
    }>
): { baselineLoad14d: number; isColdStart: boolean } {
    if (history.length === 0) {
        return {
            baselineLoad14d: DEFAULT_DAILY_BASELINE,
            isColdStart: true,
        }
    }

    const weighted = history.map((entry, index) => {
        let weight = index < 7 ? 1 : 0.7
        if (entry.contextType === 'NATURAL_RECOVERY_DAY') {
            weight *= 0.5
        }
        return {
            value: entry.rawLoad,
            weight,
        }
    })

    const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0)
    const weightedSum = weighted.reduce((sum, entry) => sum + (entry.value * entry.weight), 0)

    return {
        baselineLoad14d: round1(totalWeight > 0 ? weightedSum / totalWeight : DEFAULT_DAILY_BASELINE),
        isColdStart: history.length < 5,
    }
}

async function resolveCalendarDayType(workspaceId: string, date: Date, timeZone: string) {
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)
    const calendarDay = await prisma.workspaceCalendarDay.findUnique({
        where: {
            workspaceId_date: {
                workspaceId,
                date: normalizedDate,
            },
        },
        select: {
            dayType: true,
        },
    })

    if (calendarDay?.dayType) {
        return calendarDay.dayType
    }

    const localDate = new Date(date.toLocaleString('en-US', { timeZone }))
    const day = localDate.getDay()
    return day === 0 || day === 6 ? 'WEEKEND' : 'WORKDAY'
}

async function buildDailySignalsForDate(input: {
    workspaceId: string
    userId: string
    date: Date
    timeZone: string
    tasks: DailyTaskRecord[]
}) {
    const dayKey = formatDayKey(input.date, input.timeZone)
    const relevantTasks = input.tasks.filter((task) => isTaskAssignedToUser(task, input.userId))

    const scheduledTasks = relevantTasks.filter((task) => isTaskScheduledOnDay(task, dayKey, input.timeZone))
    const unscheduledExecutionTasks = relevantTasks.filter((task) =>
        isTaskUnscheduled(task) && (didTaskEnterExecutionOnDay(task, dayKey, input.timeZone) || didTaskCompleteOnDay(task, dayKey, input.timeZone))
    )
    const completionOnlyTasks = relevantTasks.filter((task) =>
        isTaskUnscheduled(task) && didTaskCompleteOnDay(task, dayKey, input.timeZone)
    )

    const taskLoadTasks = new Map<string, DailyTaskRecord>()
    for (const task of [...scheduledTasks, ...unscheduledExecutionTasks, ...completionOnlyTasks]) {
        taskLoadTasks.set(task.id, task)
    }

    const taskLoadSum = round1(
        [...taskLoadTasks.values()].reduce((sum, task) => sum + getTaskLoadForUser(task), 0)
    )

    const planningChangeCount = relevantTasks.reduce((sum, task) =>
        sum + getActivitiesOnDay(task, dayKey, input.timeZone).filter((activity) =>
            activity.field === 'startTime' || activity.field === 'endTime' || activity.field === 'dueDate'
        ).length,
    0)

    const interruptTasks = relevantTasks.filter((task) =>
        isTaskUnscheduled(task)
        && formatDayKey(task.createdAt, input.timeZone) === dayKey
        && didTaskEnterExecutionOnDay(task, dayKey, input.timeZone)
    )
    const interruptCount = interruptTasks.length

    const executionTasks = relevantTasks.filter((task) =>
        didTaskEnterExecutionOnDay(task, dayKey, input.timeZone) || didTaskCompleteOnDay(task, dayKey, input.timeZone)
    )

    const temporaryTaskRatio = executionTasks.length > 0
        ? round1(interruptTasks.length / executionTasks.length)
        : 0
    const unscheduledExecutionRatio = executionTasks.length > 0
        ? round1(unscheduledExecutionTasks.length / executionTasks.length)
        : 0

    const planningChangePenalty = planningChangeCount * 0.8
    const interruptPenalty = interruptCount * 1.2
    const maxPenalty = taskLoadSum * 0.4
    const penaltyTotal = round1(Math.min(maxPenalty, planningChangePenalty + interruptPenalty))
    const rawLoad = round1(taskLoadSum + penaltyTotal)

    const activeProjectCount = new Set(
        [...taskLoadTasks.values()]
            .map((task) => task.projectId)
            .filter((projectId): projectId is string => Boolean(projectId))
    ).size

    return {
        rawLoad,
        planningChangeCount,
        temporaryTaskRatio,
        unscheduledExecutionRatio,
        activeProjectCount,
        interruptCount,
    }
}

async function getRecentDailyPoints(
    workspaceId: string,
    userId: string,
    targetDate: Date,
    limit: number,
    timeZone: string
): Promise<DailyRhythmPoint[]> {
    const records = await prisma.userDailyRhythm.findMany({
        where: {
            workspaceId,
            userId,
            date: {
                lt: normalizeDailyRhythmDate(targetDate, timeZone),
            },
        },
        orderBy: {
            date: 'desc',
        },
        take: limit,
        select: {
            date: true,
            offsetScore: true,
            baseZone: true,
            effectiveZone: true,
            contextType: true,
            reasonTags: true,
        },
    })

    return records.map((record) => ({
        date: record.date,
        offsetScore: record.offsetScore,
        baseZone: record.baseZone as DailyRhythmZone,
        effectiveZone: record.effectiveZone as DailyRhythmZone,
        contextType: record.contextType as DailyRhythmContextType,
        reasonTags: record.reasonTags,
    }))
}

function createPointFromComputation(
    date: Date,
    result: DailyRhythmComputationResult
): DailyRhythmPoint {
    return {
        date,
        offsetScore: result.offsetScore,
        baseZone: result.baseZone,
        effectiveZone: result.effectiveZone,
        contextType: result.contextType,
        reasonTags: result.reasonTags,
    }
}

function buildRecentScores(currentScore: number, priorPoints: DailyRhythmPoint[]): number[] {
    return [currentScore, ...priorPoints.map((point) => point.offsetScore)].slice(0, 7)
}

async function syncCooldownWindow(input: {
    workspaceId: string
    userId: string
    date: Date
    recentScores: number[]
    priorPoints: DailyRhythmPoint[]
    provisionalPoint: DailyRhythmPoint
    timeZone: string
}) {
    const normalizedDate = normalizeDailyRhythmDate(input.date, input.timeZone)
    const activeWindow = await prisma.userCooldownWindow.findFirst({
        where: {
            workspaceId: input.workspaceId,
            userId: input.userId,
            status: 'ACTIVE',
            startDate: { lte: normalizedDate },
            endDate: { gte: normalizedDate },
        },
        orderBy: {
            startDate: 'desc',
        },
    })

    if (activeWindow) {
        if (shouldRecoverFromCooldown(input.recentScores)) {
            await prisma.userCooldownWindow.update({
                where: { id: activeWindow.id },
                data: {
                    status: 'ENDED',
                    endDate: normalizedDate,
                },
            })
            return false
        }

        return true
    }

    const recentPoints = [input.provisionalPoint, ...input.priorPoints].slice(0, 7)
    const triggerType = evaluateCooldownTrigger({
        recentScores: input.recentScores,
        hasRecoveryDayIn7d: recentPoints.some((point) =>
            point.effectiveZone === 'RECOVERY' || point.effectiveZone === 'UNDER_RHYTHM'
        ),
        recoveryIntrusionStreak: computeRecoveryIntrusionStreak(recentPoints),
    })

    if (!triggerType) {
        return false
    }

    await prisma.userCooldownWindow.create({
        data: {
            workspaceId: input.workspaceId,
            userId: input.userId,
            startDate: normalizedDate,
            endDate: addDays(normalizedDate, COOLDOWN_WINDOW_DAYS - 1),
            triggerType,
            triggerSnapshotJson: toJsonValue({
                recentScores: input.recentScores,
                provisionalPoint: {
                    date: input.provisionalPoint.date.toISOString(),
                    offsetScore: input.provisionalPoint.offsetScore,
                    effectiveZone: input.provisionalPoint.effectiveZone,
                    contextType: input.provisionalPoint.contextType,
                },
            }),
        },
    })

    return true
}

export function normalizeDailyRhythmDate(date: Date, timeZone: string = 'UTC'): Date {
    return parseDayKey(formatDayKey(date, timeZone), timeZone)
}

export function summarizeDailyRhythmPoints(
    userId: string,
    startDate: Date,
    endDate: Date,
    points: DailyRhythmPoint[]
): WeeklyRhythmSummary {
    const orderedPoints = [...points].sort((left, right) => left.date.getTime() - right.date.getTime())
    const averageOffsetScore = orderedPoints.length > 0
        ? round1(orderedPoints.reduce((sum, point) => sum + point.offsetScore, 0) / orderedPoints.length)
        : 0

    let crossZoneCount7d = 0
    for (let index = 1; index < orderedPoints.length; index++) {
        if (orderedPoints[index - 1].effectiveZone !== orderedPoints[index].effectiveZone) {
            crossZoneCount7d += 1
        }
    }

    const scores = orderedPoints.map((point) => point.offsetScore)
    const volatility7d = scores.length > 0
        ? Math.max(...scores) - Math.min(...scores)
        : 0

    let highPressureStreak = 0
    for (let index = orderedPoints.length - 1; index >= 0; index -= 1) {
        const point = orderedPoints[index]
        if (point.offsetScore >= 20) {
            highPressureStreak += 1
        } else {
            break
        }
    }

    const hasRecoveryDay = orderedPoints.some((point) =>
        point.effectiveZone === 'RECOVERY' || point.effectiveZone === 'UNDER_RHYTHM'
    )
    const recoveryWindowIntruded = orderedPoints.some((point) =>
        point.contextType === 'NATURAL_RECOVERY_DAY' && point.offsetScore >= 20
    )

    return {
        userId,
        startDate,
        endDate,
        averageOffsetScore,
        crossZoneCount7d,
        volatility7d: round1(volatility7d),
        highPressureStreak,
        hasRecoveryDay,
        recoveryWindowIntruded,
        points: orderedPoints,
    }
}

function buildDailyProjectTaskLinks(
    tasks: DailyProjectTaskRecord[],
    date: Date,
    timeZone: string
): DailyProjectTaskLink[] {
    const dayKey = formatDayKey(date, timeZone)
    const links = new Map<string, DailyProjectTaskLink>()

    for (const task of tasks) {
        if (!task.projectId || !task.project) continue

        const relevant = isTaskScheduledOnDay(task, dayKey, timeZone)
            || (isTaskUnscheduled(task) && (didTaskEnterExecutionOnDay(task, dayKey, timeZone) || didTaskCompleteOnDay(task, dayKey, timeZone)))

        if (!relevant) continue

        const ownerIds = getTaskOwnerIds(task)
        links.set(task.id, {
            taskId: task.id,
            projectId: task.project.id,
            projectName: task.project.name,
            ownerIds,
        })
    }

    return [...links.values()]
}

function toWorkspaceDailyRhythmUserSummary(record: WorkspaceDailyRhythmRecord): WorkspaceDailyRhythmUserSummary {
    const actionInfo = readDailyRhythmActionInfo(record.actionJson)

    return {
        userId: record.userId,
        name: record.user?.name ?? null,
        email: record.user?.email ?? null,
        offsetScore: record.offsetScore,
        effectiveZone: record.effectiveZone,
        contextType: record.contextType,
        reasonTags: record.reasonTags,
        rawLoad: record.rawLoad,
        baselineLoad14d: record.baselineLoad14d,
        actionSummary: actionInfo.summary,
        actionPriority: actionInfo.priority,
    }
}

function summarizeReasonTags(users: WorkspaceDailyRhythmUserSummary[]): string[] {
    const counts = new Map<string, number>()
    for (const user of users) {
        for (const tag of user.reasonTags) {
            counts.set(tag, (counts.get(tag) ?? 0) + 1)
        }
    }

    return [...counts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .slice(0, 4)
        .map(([tag]) => tag)
}

function countZones(users: WorkspaceDailyRhythmUserSummary[]): Record<DailyRhythmZone, number> {
    const zoneCounts = createZoneCounts()
    for (const user of users) {
        zoneCounts[user.effectiveZone] += 1
    }
    return zoneCounts
}

function getTopPressureUsers(users: WorkspaceDailyRhythmUserSummary[], limit = 5): WorkspaceDailyRhythmUserSummary[] {
    return [...users]
        .sort((left, right) => right.offsetScore - left.offsetScore)
        .slice(0, limit)
}

export function summarizeWorkspaceDailyRhythmOverview(input: {
    workspaceId: string
    date: Date
    users: WorkspaceDailyRhythmUserSummary[]
    projectTaskLinks: DailyProjectTaskLink[]
}): WorkspaceDailyRhythmOverview {
    const users = [...input.users].sort((left, right) => right.offsetScore - left.offsetScore)
    const userById = new Map(users.map((user) => [user.userId, user]))
    const averageOffsetScore = users.length > 0
        ? round1(users.reduce((sum, user) => sum + user.offsetScore, 0) / users.length)
        : 0
    const zoneCounts = countZones(users)
    const contextCounts = createContextCounts()
    for (const user of users) {
        contextCounts[user.contextType] += 1
    }

    const linksByProject = new Map<string, DailyProjectTaskLink[]>()
    const projectNames = new Map<string, string>()
    for (const link of input.projectTaskLinks) {
        const existing = linksByProject.get(link.projectId) ?? []
        existing.push(link)
        linksByProject.set(link.projectId, existing)
        projectNames.set(link.projectId, link.projectName)
    }

    const projectSummaries = [...linksByProject.entries()]
        .map(([projectId, links]) => {
            const contributorIds = [...new Set(links.flatMap((link) => link.ownerIds))]
            const contributorUsers = contributorIds
                .map((userId) => userById.get(userId))
                .filter((user): user is WorkspaceDailyRhythmUserSummary => Boolean(user))
            const projectZoneCounts = countZones(contributorUsers)
            const projectAverageOffsetScore = contributorUsers.length > 0
                ? round1(contributorUsers.reduce((sum, user) => sum + user.offsetScore, 0) / contributorUsers.length)
                : 0

            return {
                projectId,
                projectName: projectNames.get(projectId) ?? projectId,
                taskCount: new Set(links.map((link) => link.taskId)).size,
                contributorCount: contributorUsers.length,
                averageOffsetScore: projectAverageOffsetScore,
                zoneCounts: projectZoneCounts,
                highPressureUserCount: projectZoneCounts.HIGH_PRESSURE + projectZoneCounts.OVERLOAD,
                overloadUserCount: projectZoneCounts.OVERLOAD,
                recoveryUserCount: projectZoneCounts.RECOVERY + projectZoneCounts.UNDER_RHYTHM,
                reasonTags: summarizeReasonTags(contributorUsers),
                topPressureUsers: getTopPressureUsers(contributorUsers, 3),
            } satisfies ProjectDailyRhythmSummary
        })
        .sort((left, right) =>
            right.averageOffsetScore - left.averageOffsetScore
            || right.taskCount - left.taskCount
            || left.projectName.localeCompare(right.projectName)
        )

    return {
        workspaceId: input.workspaceId,
        date: input.date,
        userCount: users.length,
        averageOffsetScore,
        zoneCounts,
        contextCounts,
        highPressureUserCount: zoneCounts.HIGH_PRESSURE + zoneCounts.OVERLOAD,
        overloadUserCount: zoneCounts.OVERLOAD,
        recoveryUserCount: zoneCounts.RECOVERY + zoneCounts.UNDER_RHYTHM,
        cooldownUserCount: contextCounts.COOLDOWN,
        recoveryWindowIntrudedUserCount: users.filter((user) =>
            user.contextType === 'NATURAL_RECOVERY_DAY' && user.offsetScore >= 20
        ).length,
        reasonTags: summarizeReasonTags(users),
        users,
        topPressureUsers: getTopPressureUsers(users),
        projectSummaries,
    }
}

export async function upsertUserDailyRhythm(input: {
    workspaceId: string
    userId: string
    date: Date
    result: DailyRhythmComputationResult
    signals: DailyRhythmSignals
    modelVersion: string
    timeZone?: string
}): Promise<void> {
    const normalizedDate = normalizeDailyRhythmDate(input.date, input.timeZone)
    const actionJson = input.result.actionPlan as unknown as Record<string, unknown>
    const signalJson = input.signals as unknown as Record<string, unknown>

    await prisma.userDailyRhythm.upsert({
        where: {
            workspaceId_userId_date: {
                workspaceId: input.workspaceId,
                userId: input.userId,
                date: normalizedDate,
            },
        },
        create: {
            workspaceId: input.workspaceId,
            userId: input.userId,
            date: normalizedDate,
            offsetScore: input.result.offsetScore,
            baseZone: input.result.baseZone,
            effectiveZone: input.result.effectiveZone,
            contextType: input.result.contextType,
            rawLoad: input.signals.rawLoad,
            baselineLoad14d: input.signals.baselineLoad14d,
            reasonTags: input.result.reasonTags,
            signalJson: toJsonValue(signalJson),
            actionJson: toJsonValue(actionJson),
            modelVersion: input.modelVersion,
            computedAt: new Date(),
        },
        update: {
            offsetScore: input.result.offsetScore,
            baseZone: input.result.baseZone,
            effectiveZone: input.result.effectiveZone,
            contextType: input.result.contextType,
            rawLoad: input.signals.rawLoad,
            baselineLoad14d: input.signals.baselineLoad14d,
            reasonTags: input.result.reasonTags,
            signalJson: toJsonValue(signalJson),
            actionJson: toJsonValue(actionJson),
            modelVersion: input.modelVersion,
            computedAt: new Date(),
        },
    })
}

export async function recomputeUserDailyRhythm(
    workspaceId: string,
    userId: string,
    date: Date,
    options?: {
        modelVersion?: string
    }
): Promise<DailyRhythmComputationResult> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userId)
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)
    const calendarDayType = await resolveCalendarDayType(workspaceId, normalizedDate, timeZone)
    const isNaturalRecoveryDay = calendarDayType === 'WEEKEND' || calendarDayType === 'HOLIDAY' || calendarDayType === 'OPTIONAL_REST'

    const tasksWindowStart = addDays(normalizedDate, -21)
    const tasksWindowEnd = addDays(normalizedDate, 1)
    const tasks = await fetchUserAssignedTasks(workspaceId, userId, tasksWindowStart, tasksWindowEnd)
    const currentSignals = await buildDailySignalsForDate({
        workspaceId,
        userId,
        date: normalizedDate,
        timeZone,
        tasks,
    })

    const history = await getHistoricalLoadSamples(workspaceId, userId, normalizedDate, timeZone)
    const baseline = computeBaselineLoad(history)
    const provisionalScore = computeOffsetScore(currentSignals.rawLoad, baseline.baselineLoad14d)
    const provisionalBaseZone = getDailyRhythmZone(provisionalScore)
    const priorPoints = await getRecentDailyPoints(workspaceId, userId, normalizedDate, 6, timeZone)
    const recentScores = buildRecentScores(provisionalScore, priorPoints)

    const historicalZones = priorPoints.map((point) => point.effectiveZone)
    const crossZoneCount7d = ([provisionalBaseZone, ...historicalZones].slice(0, 7)).reduce((sum, zone, index, arr) => {
        if (index === 0) return 0
        return sum + (arr[index - 1] !== zone ? 1 : 0)
    }, 0)
    const volatility7d = recentScores.length > 0 ? Math.max(...recentScores) - Math.min(...recentScores) : 0
    const highPressureStreak = computeHighPressureStreak(recentScores)
    const recoveryDayIn7d = priorPoints.some((point) =>
        point.effectiveZone === 'RECOVERY' || point.effectiveZone === 'UNDER_RHYTHM'
    )
    const intrusionOnRecoveryDay = isNaturalRecoveryDay && provisionalScore >= 20

    const baseInput: DailyRhythmEvaluationInput = {
        rawLoad: currentSignals.rawLoad,
        baselineLoad14d: baseline.baselineLoad14d,
        planningChangeCount: currentSignals.planningChangeCount,
        temporaryTaskRatio: currentSignals.temporaryTaskRatio,
        unscheduledExecutionRatio: currentSignals.unscheduledExecutionRatio,
        activeProjectCount: currentSignals.activeProjectCount,
        interruptCount: currentSignals.interruptCount,
        highPressureStreak,
        recoveryDayIn7d,
        crossZoneCount7d,
        volatility7d,
        intrusionOnRecoveryDay,
        isColdStart: baseline.isColdStart,
        isNaturalRecoveryDay,
        cooldownActive: false,
    }

    let result = evaluateDailyRhythm(baseInput)
    const cooldownActive = await syncCooldownWindow({
        workspaceId,
        userId,
        date: normalizedDate,
        recentScores,
        priorPoints,
        provisionalPoint: createPointFromComputation(normalizedDate, result),
        timeZone,
    })

    if (cooldownActive) {
        result = evaluateDailyRhythm({
            ...baseInput,
            cooldownActive: true,
        })
    }

    const signals = deriveDailyRhythmSignals({
        ...baseInput,
        cooldownActive,
    })

    await upsertUserDailyRhythm({
        workspaceId,
        userId,
        date: normalizedDate,
        result,
        signals,
        modelVersion: options?.modelVersion ?? DAILY_RHYTHM_MODEL_VERSION,
        timeZone,
    })

    return result
}

export async function recomputeUserDailyRhythmWindow(
    workspaceId: string,
    userId: string,
    startDate: Date,
    endDate: Date,
    options?: {
        modelVersion?: string
    }
): Promise<void> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userId)
    const dayKeys = buildDateRangeKeys(
        normalizeDailyRhythmDate(startDate, timeZone),
        normalizeDailyRhythmDate(endDate, timeZone),
        timeZone,
    )

    for (const dayKey of dayKeys) {
        await recomputeUserDailyRhythm(workspaceId, userId, parseDayKey(dayKey, timeZone), options)
    }
}

export async function refreshDailyRhythmsForUsers(
    workspaceId: string,
    userIds: string[],
    dates: Date[]
): Promise<void> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userIds[0])
    const uniqueUserIds = [...new Set(userIds.filter((value): value is string => Boolean(value)))]
    const uniqueDates = [...new Set(dates.map((date) => normalizeDailyRhythmDate(date, timeZone).toISOString()))]
        .map((value) => new Date(value))

    if (uniqueUserIds.length === 0 || uniqueDates.length === 0) {
        return
    }

    const startDate = uniqueDates.reduce((min, date) => date.getTime() < min.getTime() ? date : min, uniqueDates[0])
    const endDate = uniqueDates.reduce((max, date) => date.getTime() > max.getTime() ? date : max, uniqueDates[0])
    const windowStart = addDays(startDate, -DAILY_RECOMPUTE_WINDOW_DAYS)
    const windowEnd = addDays(endDate, DAILY_RECOMPUTE_WINDOW_DAYS)

    for (const userId of uniqueUserIds) {
        await recomputeUserDailyRhythmWindow(workspaceId, userId, windowStart, windowEnd)
    }
}

function getInclusiveDayCount(startDate: Date, endDate: Date, timeZone: string): number {
    const start = normalizeDailyRhythmDate(startDate, timeZone)
    const end = normalizeDailyRhythmDate(endDate, timeZone)
    return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1
}

export async function ensureUserDailyRhythmCoverage(
    workspaceId: string,
    userId: string,
    startDate: Date,
    endDate: Date,
    options?: {
        warmupDays?: number
    }
): Promise<boolean> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userId)
    const normalizedStartDate = normalizeDailyRhythmDate(startDate, timeZone)
    const normalizedEndDate = normalizeDailyRhythmDate(endDate, timeZone)

    if (normalizedEndDate.getTime() < normalizedStartDate.getTime()) {
        return false
    }

    const expectedCount = getInclusiveDayCount(normalizedStartDate, normalizedEndDate, timeZone)
    const existingCount = await prisma.userDailyRhythm.count({
        where: {
            workspaceId,
            userId,
            date: {
                gte: normalizedStartDate,
                lte: normalizedEndDate,
            },
        },
    })

    if (existingCount >= expectedCount) {
        return false
    }

    const warmupDays = Math.max(options?.warmupDays ?? 14, 0)
    const warmupStartDate = addDays(normalizedStartDate, -warmupDays)

    await recomputeUserDailyRhythmWindow(
        workspaceId,
        userId,
        warmupStartDate,
        normalizedEndDate,
    )

    return true
}

export async function getUserDailyRhythmRange(
    workspaceId: string,
    userId: string,
    startDate: Date,
    endDate: Date
): Promise<DailyRhythmPoint[]> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userId)
    const records = await prisma.userDailyRhythm.findMany({
        where: {
            workspaceId,
            userId,
            date: {
                gte: normalizeDailyRhythmDate(startDate, timeZone),
                lte: normalizeDailyRhythmDate(endDate, timeZone),
            },
        },
        orderBy: {
            date: 'asc',
        },
        select: {
            date: true,
            offsetScore: true,
            baseZone: true,
            effectiveZone: true,
            contextType: true,
            reasonTags: true,
        },
    })

    return records.map((record) => ({
        date: record.date,
        offsetScore: record.offsetScore,
        baseZone: record.baseZone as DailyRhythmZone,
        effectiveZone: record.effectiveZone as DailyRhythmZone,
        contextType: record.contextType as DailyRhythmContextType,
        reasonTags: record.reasonTags,
    }))
}

export async function getUserWeeklyRhythmSummary(
    workspaceId: string,
    userId: string,
    startDate: Date,
    endDate: Date
): Promise<WeeklyRhythmSummary> {
    const points = await getUserDailyRhythmRange(workspaceId, userId, startDate, endDate)
    return summarizeDailyRhythmPoints(userId, startDate, endDate, points)
}

export async function getWorkspaceDailyRhythmOverview(
    workspaceId: string,
    date: Date,
    fallbackUserId?: string
): Promise<WorkspaceDailyRhythmOverview> {
    const timeZone = await getWorkspaceTimeZone(workspaceId, fallbackUserId)
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)
    const dayEnd = addDays(normalizedDate, 1)

    const [records, projectTasks] = await Promise.all([
        prisma.userDailyRhythm.findMany({
            where: {
                workspaceId,
                date: normalizedDate,
            },
            orderBy: {
                offsetScore: 'desc',
            },
            select: {
                userId: true,
                offsetScore: true,
                effectiveZone: true,
                contextType: true,
                reasonTags: true,
                rawLoad: true,
                baselineLoad14d: true,
                actionJson: true,
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
            },
        }) as Promise<WorkspaceDailyRhythmRecord[]>,
        fetchWorkspaceDailyProjectTasks(workspaceId, normalizedDate, dayEnd),
    ])

    return summarizeWorkspaceDailyRhythmOverview({
        workspaceId,
        date: normalizedDate,
        users: records.map(toWorkspaceDailyRhythmUserSummary),
        projectTaskLinks: buildDailyProjectTaskLinks(projectTasks, normalizedDate, timeZone),
    })
}

export async function getActiveCooldownWindow(
    workspaceId: string,
    userId: string,
    date: Date
) {
    const timeZone = await getWorkspaceTimeZone(workspaceId, userId)
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)

    return prisma.userCooldownWindow.findFirst({
        where: {
            workspaceId,
            userId,
            status: 'ACTIVE',
            startDate: { lte: normalizedDate },
            endDate: { gte: normalizedDate },
        },
        orderBy: {
            startDate: 'desc',
        },
    })
}

export async function backfillWorkspaceDailyRhythms(input: {
    workspaceId: string
    startDate: Date
    endDate: Date
    userIds?: string[]
    modelVersion?: string
}): Promise<WorkspaceDailyRhythmBackfillResult> {
    const timeZone = await getWorkspaceTimeZone(input.workspaceId, input.userIds?.[0])
    const normalizedStartDate = normalizeDailyRhythmDate(input.startDate, timeZone)
    const normalizedEndDate = normalizeDailyRhythmDate(input.endDate, timeZone)

    if (normalizedEndDate.getTime() < normalizedStartDate.getTime()) {
        throw new Error('endDate must be on or after startDate')
    }

    const [workspace, members] = await Promise.all([
        prisma.workspace.findUnique({
            where: { id: input.workspaceId },
            select: { ownerId: true },
        }),
        prisma.workspaceMember.findMany({
            where: { workspaceId: input.workspaceId },
            select: { userId: true },
        }),
    ])

    if (!workspace) {
        throw new Error(`Workspace not found: ${input.workspaceId}`)
    }

    const availableUserIds = [...new Set([
        workspace.ownerId,
        ...members.map((member) => member.userId),
    ])]
    const requestedUserIds = input.userIds && input.userIds.length > 0
        ? [...new Set(input.userIds.filter((value): value is string => Boolean(value)))]
        : availableUserIds
    const targetUserIds = requestedUserIds.filter((userId) => availableUserIds.includes(userId))

    if (targetUserIds.length === 0) {
        return {
            workspaceId: input.workspaceId,
            userIds: [],
            startDate: normalizedStartDate,
            endDate: normalizedEndDate,
        }
    }

    const warmupStartDate = addDays(normalizedStartDate, -14)

    for (const userId of targetUserIds) {
        await recomputeUserDailyRhythmWindow(
            input.workspaceId,
            userId,
            warmupStartDate,
            normalizedEndDate,
            {
                modelVersion: input.modelVersion ?? `${DAILY_RHYTHM_MODEL_VERSION}-backfill`,
            },
        )
    }

    return {
        workspaceId: input.workspaceId,
        userIds: targetUserIds,
        startDate: normalizedStartDate,
        endDate: normalizedEndDate,
    }
}

export async function getWorkspaceCalendarDayRange(
    workspaceId: string,
    startDate: Date,
    endDate: Date
): Promise<WorkspaceCalendarDayRecord[]> {
    const timeZone = await getWorkspaceTimeZone(workspaceId)
    const records = await prisma.workspaceCalendarDay.findMany({
        where: {
            workspaceId,
            date: {
                gte: normalizeDailyRhythmDate(startDate, timeZone),
                lte: normalizeDailyRhythmDate(endDate, timeZone),
            },
        },
        orderBy: {
            date: 'asc',
        },
        select: {
            id: true,
            workspaceId: true,
            date: true,
            dayType: true,
            source: true,
            note: true,
        },
    })

    return records.map((record) => ({
        id: record.id,
        workspaceId: record.workspaceId,
        date: record.date,
        dayType: record.dayType,
        source: record.source,
        note: record.note ?? null,
    }))
}

export async function deleteWorkspaceCalendarDay(
    workspaceId: string,
    date: Date
) {
    const timeZone = await getWorkspaceTimeZone(workspaceId)
    const normalizedDate = normalizeDailyRhythmDate(date, timeZone)

    return prisma.workspaceCalendarDay.deleteMany({
        where: {
            workspaceId,
            date: normalizedDate,
        },
    })
}

export async function upsertWorkspaceCalendarDay(input: {
    workspaceId: string
    date: Date
    dayType: 'WORKDAY' | 'WEEKEND' | 'HOLIDAY' | 'OPTIONAL_REST' | 'OPTIONAL_WORKDAY'
    source?: 'SYSTEM' | 'MANUAL'
    note?: string | null
}) {
    const timeZone = await getWorkspaceTimeZone(input.workspaceId)
    const normalizedDate = normalizeDailyRhythmDate(input.date, timeZone)

    return prisma.workspaceCalendarDay.upsert({
        where: {
            workspaceId_date: {
                workspaceId: input.workspaceId,
                date: normalizedDate,
            },
        },
        create: {
            workspaceId: input.workspaceId,
            date: normalizedDate,
            dayType: input.dayType,
            source: input.source ?? 'SYSTEM',
            note: input.note ?? null,
        },
        update: {
            dayType: input.dayType,
            source: input.source ?? 'SYSTEM',
            note: input.note ?? null,
        },
    })
}

export function toActionJsonValue(actionPlan: DailyRhythmActionPlan): Prisma.InputJsonValue {
    return toJsonValue(actionPlan as unknown as Record<string, unknown>)
}
