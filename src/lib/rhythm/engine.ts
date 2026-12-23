import type { TaskPriority, TaskStatus } from '@prisma/client'
import {
    calculateCycleIRS,
    calculateTaskLoad,
    type IRSTask,
} from '@/lib/math/irs-engine'
import {
    getTaskWeeklyPlanDateRange,
    getWeeklyPlanRange,
    type WeeklyPlanTaskTimeFields,
} from '@/lib/weekly-plan'

export const RHYTHM_MODEL_VERSION = '2026-04-10-v3'

export interface RhythmMembershipInput extends WeeklyPlanTaskTimeFields {
    completionDates?: Array<Date | string | null>
}

export interface RhythmTaskInput extends RhythmMembershipInput {
    id: string
    status: TaskStatus | string
    priority: TaskPriority | string
    projectId?: string | null
    complexity: number
    risk: number
    timeCost: number
    isRecurrent: boolean
    estimate?: number | null
    loadScore?: number | null
    ownerIds: string[]
}

export interface EffectiveRhythmTask extends RhythmTaskInput {
    effectiveStatus: TaskStatus | string
    completedInCycle: boolean
    load: number
}

export interface UserRhythmMetrics {
    irsScore: number
    rawLoad: number
    taskCount: number
    completedTaskCount: number
    riskLevel: 'low' | 'moderate' | 'high' | 'critical'
    breakdown: Record<string, unknown>
}

export interface TeamRhythmMetrics {
    score: number
    pressureScore: number
    executionScore: number
    loadBalanceScore: number
    ownershipClarityScore: number
    focusScore: number
    taskCount: number
    completedTaskCount: number
    contributorCount: number
    breakdown: Record<string, unknown>
}

export interface PlanningDebtMetrics {
    undatedOpenTaskCount: number
    undatedOpenLoad: number
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}

function round1(value: number): number {
    return Math.round(value * 10) / 10
}

function toDate(value?: Date | string | null): Date | null {
    if (!value) return null
    const date = value instanceof Date ? new Date(value) : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
}

function getTaskLoad(
    task: Pick<RhythmTaskInput, 'complexity' | 'risk' | 'timeCost' | 'isRecurrent' | 'estimate' | 'priority' | 'dueDate' | 'loadScore'>,
    options?: {
        referenceDate?: Date
    }
): number {
    return task.loadScore ?? calculateTaskLoad({
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        estimate: task.estimate ?? undefined,
        priority: task.priority,
        dueDate: toDate(task.dueDate),
    }, { referenceDate: options?.referenceDate })
}

function getOwnershipShare(ownerIds: string[]): number {
    return ownerIds.length > 1 ? 1 / ownerIds.length : 1
}

export function isCompletedTaskStatus(status: string | null | undefined): boolean {
    if (!status) return false
    return status === 'DONE' || status === 'ARCHIVED'
}

export function normalizeTaskStatusValue(value: string | null | undefined): TaskStatus | null {
    if (!value) return null

    const normalized = value.trim().toUpperCase()
    switch (normalized) {
        case 'BACKLOG':
        case '待规划':
        case '延期':
            return 'BACKLOG'
        case 'TODO':
        case '待办':
        case '未启动':
            return 'TODO'
        case 'IN_PROGRESS':
        case '进行中':
            return 'IN_PROGRESS'
        case 'DONE':
        case '完成':
        case '已完成':
            return 'DONE'
        case 'ARCHIVED':
        case '已取消':
        case '取消':
        case '已归档':
            return 'ARCHIVED'
        default:
            return null
    }
}

export function normalizeTaskPriorityValue(value: string | null | undefined): TaskPriority | null {
    if (!value) return null

    const normalized = value.trim().toUpperCase()
    switch (normalized) {
        case 'URGENT':
        case '紧急':
            return 'URGENT'
        case 'HIGH':
        case '高':
            return 'HIGH'
        case 'MEDIUM':
        case '中':
            return 'MEDIUM'
        case 'LOW':
        case '低':
            return 'LOW'
        case 'NONE':
        case '无':
            return 'NONE'
        default:
            return null
    }
}

export function getCompletionDates(input: RhythmMembershipInput): Date[] {
    return (input.completionDates ?? [])
        .map((value) => toDate(value))
        .filter((value): value is Date => Boolean(value))
}

export function getCompletionOnlyCycleNumbers(input: RhythmMembershipInput): number[] {
    const hasScheduledRange = Boolean(getTaskWeeklyPlanDateRange(input))
    if (hasScheduledRange) return []

    const numbers = new Set<number>()
    for (const completionDate of getCompletionDates(input)) {
        numbers.add(getWeeklyPlanRange(completionDate).number)
    }

    return [...numbers].sort((left, right) => left - right)
}

export function getRhythmCycleNumbersForTask(input: RhythmMembershipInput): number[] {
    const numbers = new Set<number>()
    const scheduledRange = getTaskWeeklyPlanDateRange(input)

    if (scheduledRange) {
        const firstWeek = getWeeklyPlanRange(scheduledRange.startDate).startDate
        const lastWeek = getWeeklyPlanRange(scheduledRange.endDate).startDate
        for (const cursor = new Date(firstWeek); cursor.getTime() <= lastWeek.getTime(); cursor.setDate(cursor.getDate() + 7)) {
            numbers.add(getWeeklyPlanRange(cursor).number)
        }
    } else {
        for (const number of getCompletionOnlyCycleNumbers(input)) {
            numbers.add(number)
        }
    }

    return [...numbers].sort((left, right) => left - right)
}

export function getRhythmRangesForTask(input: RhythmMembershipInput) {
    return getRhythmCycleNumbersForTask(input).map((number) => {
        const date = getCompletionDates(input).find((candidate) => getWeeklyPlanRange(candidate).number === number)
        if (date) {
            return getWeeklyPlanRange(date)
        }

        const range = getTaskWeeklyPlanDateRange(input)
        if (!range) {
            throw new Error(`Unable to resolve weekly range for rhythm cycle ${number}`)
        }

        const firstWeek = getWeeklyPlanRange(range.startDate).startDate
        for (const cursor = new Date(firstWeek); cursor.getTime() <= getWeeklyPlanRange(range.endDate).startDate.getTime(); cursor.setDate(cursor.getDate() + 7)) {
            const candidateRange = getWeeklyPlanRange(cursor)
            if (candidateRange.number === number) {
                return candidateRange
            }
        }

        throw new Error(`Unable to resolve weekly range for rhythm cycle ${number}`)
    })
}

export function buildEffectiveRhythmTask(
    task: RhythmTaskInput,
    cycleNumber: number,
    options?: {
        referenceDate?: Date
    }
): EffectiveRhythmTask {
    const completionOnlyNumbers = new Set(getCompletionOnlyCycleNumbers(task))
    const effectiveStatus = completionOnlyNumbers.has(cycleNumber) ? 'DONE' : task.status
    const dueDate = toDate(task.dueDate)
    const load = calculateTaskLoad({
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        estimate: task.estimate ?? undefined,
        priority: task.priority,
        dueDate,
    }, { referenceDate: options?.referenceDate })

    return {
        ...task,
        dueDate,
        effectiveStatus,
        completedInCycle: isCompletedTaskStatus(effectiveStatus),
        load,
    }
}

export function calculatePlanningDebt(
    tasks: RhythmTaskInput[],
    options?: { shareByOwners?: boolean }
): PlanningDebtMetrics {
    const undatedOpenTasks = tasks.filter((task) =>
        !task.startTime &&
        !task.endTime &&
        !task.dueDate &&
        !isCompletedTaskStatus(task.status)
    )

    const undatedOpenLoad = undatedOpenTasks.reduce((sum, task) => {
        const ownershipShare = options?.shareByOwners ? getOwnershipShare(task.ownerIds) : 1
        return sum + (getTaskLoad(task) * ownershipShare)
    }, 0)

    return {
        undatedOpenTaskCount: undatedOpenTasks.length,
        undatedOpenLoad: round1(undatedOpenLoad),
    }
}

export function calculateUserRhythm(
    tasks: EffectiveRhythmTask[],
    options?: {
        referenceDate?: Date
    }
): UserRhythmMetrics {
    if (tasks.length === 0) {
        return {
            irsScore: 0,
            rawLoad: 0,
            taskCount: 0,
            completedTaskCount: 0,
            riskLevel: 'low',
            breakdown: {
                taskLoads: [],
            },
        }
    }

    const irsTasks: IRSTask[] = tasks.map((task) => ({
        id: task.id,
        status: task.effectiveStatus,
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        loadScore: round1(task.load * getOwnershipShare(task.ownerIds)),
        estimate: task.estimate ?? undefined,
        priority: task.priority,
        dueDate: toDate(task.dueDate),
        projectId: task.projectId ?? null,
    }))

    const result = calculateCycleIRS({
        tasks: irsTasks,
        referenceDate: options?.referenceDate,
        useTaskLoadScore: true,
    })

    return {
        irsScore: result.normalizedScore,
        rawLoad: round1(result.rawScore),
        taskCount: tasks.length,
        completedTaskCount: tasks.filter((task) => task.completedInCycle).length,
        riskLevel: result.riskLevel,
        breakdown: {
            contextSwitchCost: result.contextSwitchCost,
            deadlinePressure: result.deadlinePressure,
            taskLoads: tasks.map((task) => ({
                taskId: task.id,
                load: round1(task.load * getOwnershipShare(task.ownerIds)),
                ownershipShare: round1(getOwnershipShare(task.ownerIds)),
                completedInCycle: task.completedInCycle,
            })),
        },
    }
}

export function calculateTeamRhythm(
    tasks: EffectiveRhythmTask[],
    contributorIds: string[],
    options?: {
        referenceDate?: Date
    }
): TeamRhythmMetrics {
    const contributorCount = contributorIds.length
    const completedTaskCount = tasks.filter((task) => task.completedInCycle).length

    if (tasks.length === 0) {
        return {
            score: 100,
            pressureScore: 0,
            executionScore: 100,
            loadBalanceScore: 100,
            ownershipClarityScore: 100,
            focusScore: 100,
            taskCount: 0,
            completedTaskCount: 0,
            contributorCount,
            breakdown: {
                contributorLoads: [],
            },
        }
    }

    const groupedTasks = new Map<string, EffectiveRhythmTask[]>()
    for (const contributorId of contributorIds) {
        groupedTasks.set(contributorId, [])
    }

    const contributorLoads = new Map<string, number>()
    for (const contributorId of contributorIds) {
        contributorLoads.set(contributorId, 0)
    }

    for (const task of tasks) {
        const owners = task.ownerIds.length > 0 ? task.ownerIds : []
        for (const ownerId of owners) {
            if (!groupedTasks.has(ownerId)) {
                groupedTasks.set(ownerId, [])
            }
            groupedTasks.get(ownerId)?.push(task)
        }

        const splitOwners = owners.length > 0 ? owners : []
        const sharedLoad = splitOwners.length > 0 ? task.load / splitOwners.length : 0
        for (const ownerId of splitOwners) {
            contributorLoads.set(ownerId, round1((contributorLoads.get(ownerId) ?? 0) + sharedLoad))
        }
    }

    const activeContributorIds = [...groupedTasks.entries()]
        .filter(([, contributorTasks]) => contributorTasks.length > 0)
        .map(([contributorId]) => contributorId)

    const pressureSamples = activeContributorIds.map((contributorId) =>
        calculateUserRhythm(groupedTasks.get(contributorId) ?? [], { referenceDate: options?.referenceDate }).irsScore
    )
    const pressureScore = pressureSamples.length > 0
        ? round1(pressureSamples.reduce((sum, value) => sum + value, 0) / pressureSamples.length)
        : 0

    const totalLoad = tasks.reduce((sum, task) => sum + task.load, 0)
    const completedLoad = tasks
        .filter((task) => task.completedInCycle)
        .reduce((sum, task) => sum + task.load, 0)
    const executionScore = totalLoad === 0 ? 100 : round1((completedLoad / totalLoad) * 100)

    const loadValues = contributorIds.map((contributorId) => contributorLoads.get(contributorId) ?? 0)
    const meanLoad = loadValues.length > 0
        ? loadValues.reduce((sum, value) => sum + value, 0) / loadValues.length
        : 0
    const variance = meanLoad === 0
        ? 0
        : loadValues.reduce((sum, value) => sum + ((value - meanLoad) ** 2), 0) / loadValues.length
    const coefficientOfVariation = meanLoad === 0 ? 0 : Math.sqrt(variance) / meanLoad
    const distributionScore = meanLoad === 0 ? 100 : clamp(100 - (coefficientOfVariation * 35), 0, 100)
    const coverageScore = contributorCount === 0
        ? 100
        : clamp((activeContributorIds.length / contributorCount) * 100, 0, 100)
    const loadBalanceScore = round1((distributionScore * 0.7) + (coverageScore * 0.3))

    const unassignedCount = tasks.filter((task) => task.ownerIds.length === 0).length
    const multiAssignedCount = tasks.filter((task) => task.ownerIds.length > 1).length
    const ownershipClarityScore = round1(clamp(
        100 - ((unassignedCount / tasks.length) * 70) - ((multiAssignedCount / tasks.length) * 20),
        0,
        100
    ))

    const openTaskCount = tasks.filter((task) => !task.completedInCycle).length
    const activeContributorCount = activeContributorIds.length || 1
    const avgOpenTasksPerContributor = openTaskCount / activeContributorCount
    const avgProjectSpread = activeContributorIds.length > 0
        ? activeContributorIds.reduce((sum, contributorId) => {
            const projectCount = new Set(
                (groupedTasks.get(contributorId) ?? [])
                    .map((task) => task.projectId)
                    .filter((projectId): projectId is string => Boolean(projectId))
            ).size
            return sum + projectCount
        }, 0) / activeContributorIds.length
        : 0

    const focusScore = round1(clamp(
        100 - (Math.max(0, avgOpenTasksPerContributor - 5) * 10) - (Math.max(0, avgProjectSpread - 2) * 15),
        0,
        100
    ))

    const score = round1(
        ((100 - pressureScore) * 0.30) +
        (executionScore * 0.25) +
        (loadBalanceScore * 0.20) +
        (ownershipClarityScore * 0.15) +
        (focusScore * 0.10)
    )

    return {
        score,
        pressureScore,
        executionScore,
        loadBalanceScore,
        ownershipClarityScore,
        focusScore,
        taskCount: tasks.length,
        completedTaskCount,
        contributorCount,
        breakdown: {
            activeContributorCount: activeContributorIds.length,
            coverageScore: round1(coverageScore),
            coefficientOfVariation: round1(coefficientOfVariation),
            unassignedCount,
            multiAssignedCount,
            avgOpenTasksPerContributor: round1(avgOpenTasksPerContributor),
            avgProjectSpread: round1(avgProjectSpread),
            contributorLoads: contributorIds.map((contributorId) => ({
                contributorId,
                load: round1(contributorLoads.get(contributorId) ?? 0),
                taskCount: (groupedTasks.get(contributorId) ?? []).length,
            })),
        },
    }
}
