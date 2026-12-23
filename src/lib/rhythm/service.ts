import { Prisma, prisma } from '@/lib/prisma'
import {
    RHYTHM_MODEL_VERSION,
    buildEffectiveRhythmTask,
    calculatePlanningDebt,
    calculateTeamRhythm,
    calculateUserRhythm,
    getCompletionDates,
    getRhythmCycleNumbersForTask,
    getRhythmRangesForTask,
    isCompletedTaskStatus,
    normalizeTaskPriorityValue,
    normalizeTaskStatusValue,
    type RhythmMembershipInput,
    type RhythmTaskInput,
} from '@/lib/rhythm/engine'
import { WEEKLY_PLAN_MANUAL_PLACEHOLDER, getCycleReferenceDate, getWeeklyPlanNumbersForTask } from '@/lib/weekly-plan'

type CycleRecord = {
    id: string
    workspaceId: string
    number: number | null
    name: string
    startDate: Date
    endDate: Date
    status: string
}

type WorkspaceRecord = {
    id: string
    ownerId: string
    members: Array<{
        userId: string
        role: string
    }>
}

type ProjectRecord = {
    id: string
    ownerId: string
    members: Array<{
        userId: string
        role: string
    }>
}

type TaskActivityRecord = {
    createdAt: Date
    action: string
    field: string | null
    oldValue: string | null
    newValue: string | null
}

type RhythmTaskRecord = {
    id: string
    createdAt: Date
    status: string
    priority: string
    dueDate: Date | null
    startTime: Date | null
    endTime: Date | null
    deletedAt: Date | null
    projectId: string | null
    assigneeId: string | null
    complexity: number
    risk: number
    timeCost: number
    isRecurrent: boolean
    estimate: number | null
    loadScore: number | null
    assignees: Array<{ userId: string }>
    activities: TaskActivityRecord[]
}

type WorkspaceRhythmDataset = {
    workspace: WorkspaceRecord
    projects: Map<string, ProjectRecord>
    tasks: RhythmTaskRecord[]
}

export interface RhythmRefreshSnapshot extends RhythmMembershipInput {
    status?: string | null
}

export interface CycleRhythmRecomputeResult {
    cycleId: string
    workspaceId: string
    taskCount: number
    userRhythmCount: number
    projectRhythmCount: number
    workspaceScore: number | null
    anomalies: string[]
}

function toJsonValue(value: Record<string, unknown>): Prisma.InputJsonValue {
    return value as Prisma.InputJsonValue
}

function getTaskCompletionDates(task: Pick<RhythmTaskRecord, 'activities'>): Date[] {
    return task.activities
        .map((activity) => ({
            createdAt: activity.createdAt,
            status: normalizeTaskStatusValue(activity.newValue),
        }))
        .filter((activity) => isCompletedTaskStatus(activity.status))
        .map((activity) => activity.createdAt)
}

function parseDateValue(value: string | null | undefined): Date | null {
    if (!value) return null
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseStringArrayValue(value: string | null | undefined): string[] {
    if (!value) return []

    try {
        const parsed = JSON.parse(value)
        return Array.isArray(parsed)
            ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
            : []
    } catch {
        return []
    }
}

function resolveTaskInputAtCycle(task: RhythmTaskRecord, cycle: Pick<CycleRecord, 'startDate' | 'endDate'>): RhythmTaskInput | null {
    if (task.createdAt.getTime() > cycle.endDate.getTime()) {
        return null
    }

    let status = normalizeTaskStatusValue(task.status) ?? task.status
    let priority = normalizeTaskPriorityValue(task.priority) ?? task.priority
    let projectId = task.projectId
    let assigneeId = task.assigneeId
    let assigneeIds = task.assignees.map((assignee) => assignee.userId)
    let startTime = task.startTime
    let endTime = task.endTime
    let dueDate = task.dueDate
    let deletedAt = task.deletedAt
    let complexity = task.complexity
    let risk = task.risk
    let timeCost = task.timeCost
    let isRecurrent = task.isRecurrent

    const laterActivities = [...task.activities]
        .filter((activity) => activity.createdAt.getTime() > cycle.endDate.getTime())
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())

    for (const activity of laterActivities) {
        switch (activity.field) {
            case 'status':
                status = normalizeTaskStatusValue(activity.oldValue) ?? status
                break
            case 'priority':
                priority = normalizeTaskPriorityValue(activity.oldValue) ?? priority
                break
            case 'projectId':
                projectId = activity.oldValue || null
                break
            case 'assigneeId':
                assigneeId = activity.oldValue || null
                break
            case 'assigneeIds':
                assigneeIds = parseStringArrayValue(activity.oldValue)
                break
            case 'startTime':
                startTime = parseDateValue(activity.oldValue)
                break
            case 'endTime':
                endTime = parseDateValue(activity.oldValue)
                break
            case 'dueDate':
                dueDate = parseDateValue(activity.oldValue)
                break
            case 'complexity':
                complexity = activity.oldValue ? Number(activity.oldValue) : complexity
                break
            case 'risk':
                risk = activity.oldValue ? Number(activity.oldValue) : risk
                break
            case 'timeCost':
                timeCost = activity.oldValue ? Number(activity.oldValue) : timeCost
                break
            case 'isRecurrent':
                isRecurrent = activity.oldValue === 'true'
                break
            case 'deletedAt':
                deletedAt = parseDateValue(activity.oldValue)
                break
            default:
                break
        }
    }

    if (deletedAt && deletedAt.getTime() <= cycle.startDate.getTime()) {
        return null
    }

    const completionDates = task.activities
        .map((activity) => ({
            createdAt: activity.createdAt,
            status: normalizeTaskStatusValue(activity.newValue),
            field: activity.field,
        }))
        .filter((activity) =>
            activity.field === 'status' &&
            isCompletedTaskStatus(activity.status) &&
            activity.createdAt.getTime() <= cycle.endDate.getTime()
        )
        .map((activity) => activity.createdAt)

    return {
        id: task.id,
        status,
        priority,
        projectId,
        startTime,
        endTime,
        dueDate,
        completionDates,
        complexity,
        risk,
        timeCost,
        isRecurrent,
        estimate: task.estimate,
        loadScore: task.loadScore,
        ownerIds: [...new Set([assigneeId, ...assigneeIds].filter((value): value is string => Boolean(value)))],
    }
}

function getHistoricalMembershipSeeds(task: RhythmTaskRecord): RhythmMembershipInput[] {
    const seeds: RhythmMembershipInput[] = [{
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        completionDates: getTaskCompletionDates(task),
    }]

    for (const activity of task.activities) {
        if (activity.field !== 'startTime' && activity.field !== 'endTime' && activity.field !== 'dueDate') {
            continue
        }

        const oldDate = parseDateValue(activity.oldValue)
        const newDate = parseDateValue(activity.newValue)
        if (oldDate) {
            seeds.push({ dueDate: oldDate })
        }
        if (newDate) {
            seeds.push({ dueDate: newDate })
        }
    }

    return seeds
}

async function fetchWorkspaceRhythmDataset(workspaceId: string): Promise<WorkspaceRhythmDataset | null> {
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: {
            id: true,
            ownerId: true,
            members: {
                where: {
                    role: { in: ['OWNER', 'ADMIN', 'MEMBER', 'EXTERNAL'] },
                },
                select: {
                    userId: true,
                    role: true,
                },
            },
        },
    })

    if (!workspace) return null

    const [projects, tasks] = await Promise.all([
        prisma.project.findMany({
            where: {
                workspaceId,
            },
            select: {
                id: true,
                ownerId: true,
                members: {
                    where: {
                        role: { in: ['OWNER', 'MEMBER', 'EXTERNAL'] },
                    },
                    select: {
                        userId: true,
                        role: true,
                    },
                },
            },
        }),
        prisma.task.findMany({
            where: {
                workspaceId,
                status: { not: 'DELETED' },
            },
            select: {
                id: true,
                createdAt: true,
                status: true,
                priority: true,
                dueDate: true,
                startTime: true,
                endTime: true,
                deletedAt: true,
                projectId: true,
                assigneeId: true,
                complexity: true,
                risk: true,
                timeCost: true,
                isRecurrent: true,
                estimate: true,
                loadScore: true,
                assignees: {
                    select: {
                        userId: true,
                    },
                },
                activities: {
                    select: {
                        createdAt: true,
                        action: true,
                        field: true,
                        oldValue: true,
                        newValue: true,
                    },
                },
            },
        }),
    ])

    return {
        workspace,
        projects: new Map(projects.map((project) => [project.id, project])),
        tasks,
    }
}

async function ensureCyclesForRanges(workspaceId: string, ranges: Array<{ number: number; name: string; startDate: Date; endDate: Date }>) {
    if (ranges.length === 0) return new Map<number, string>()

    const uniqueRanges = new Map<number, { number: number; name: string; startDate: Date; endDate: Date }>()
    for (const range of ranges) {
        uniqueRanges.set(range.number, range)
    }

    const existingCycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { in: [...uniqueRanges.keys()] },
        },
        select: {
            id: true,
            number: true,
        },
    })

    const cycleIdByNumber = new Map<number, string>()
    for (const cycle of existingCycles) {
        if (typeof cycle.number === 'number') {
            cycleIdByNumber.set(cycle.number, cycle.id)
        }
    }

    const now = new Date()
    for (const range of uniqueRanges.values()) {
        if (cycleIdByNumber.has(range.number)) continue

        const created = await prisma.cycle.create({
            data: {
                workspaceId,
                name: range.name,
                number: range.number,
                startDate: range.startDate,
                endDate: range.endDate,
                status: range.startDate.getTime() <= now.getTime() && range.endDate.getTime() >= now.getTime()
                    ? 'ACTIVE'
                    : range.startDate.getTime() > now.getTime()
                        ? 'PLANNED'
                        : 'COMPLETED',
            },
            select: {
                id: true,
                number: true,
            },
        })

        if (typeof created.number === 'number') {
            cycleIdByNumber.set(created.number, created.id)
        }
    }

    return cycleIdByNumber
}

async function cleanupFutureOrphanedCycles(workspaceId: string, snapshots: RhythmRefreshSnapshot[]): Promise<string[]> {
    const affectedNumbers = [...new Set(
        snapshots.flatMap((snapshot) => getRhythmRangesForTask({
            startTime: snapshot.startTime,
            endTime: snapshot.endTime,
            dueDate: snapshot.dueDate,
            completionDates: getCompletionDates(snapshot),
        }).map((range) => range.number))
    )]

    if (affectedNumbers.length === 0) {
        return []
    }

    const now = new Date()
    const candidateCycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { in: affectedNumbers },
            startDate: { gt: now },
            OR: [
                { description: null },
                { description: { not: WEEKLY_PLAN_MANUAL_PLACEHOLDER } },
            ],
        },
        select: {
            id: true,
            number: true,
        },
    })

    if (candidateCycles.length === 0) {
        return []
    }

    const tasks = await prisma.task.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            AND: [
                {
                    OR: [
                        { startTime: { not: null } },
                        { endTime: { not: null } },
                        { dueDate: { not: null } },
                    ],
                },
                {
                    OR: [
                        { projectId: null },
                        { project: { deletedAt: null, status: { not: 'DELETED' } } },
                    ],
                },
            ],
        },
        select: {
            startTime: true,
            endTime: true,
            dueDate: true,
        },
    })

    const numbersWithTasks = new Set<number>()
    const affectedNumberSet = new Set(affectedNumbers)
    for (const task of tasks) {
        for (const number of getWeeklyPlanNumbersForTask(task)) {
            if (affectedNumberSet.has(number)) {
                numbersWithTasks.add(number)
            }
        }
    }

    const orphanCycleIds = candidateCycles
        .filter((cycle) => typeof cycle.number === 'number' && !numbersWithTasks.has(cycle.number))
        .map((cycle) => cycle.id)

    if (orphanCycleIds.length === 0) {
        return []
    }

    await prisma.cycle.deleteMany({
        where: {
            id: { in: orphanCycleIds },
        },
    })

    return orphanCycleIds
}

function getWorkspaceContributorIds(workspace: WorkspaceRecord, tasks: RhythmTaskInput[]): string[] {
    const contributorIds = new Set<string>([workspace.ownerId])
    for (const member of workspace.members) {
        contributorIds.add(member.userId)
    }
    for (const task of tasks) {
        for (const ownerId of task.ownerIds) {
            contributorIds.add(ownerId)
        }
    }
    return [...contributorIds]
}

function getProjectContributorIds(project: ProjectRecord | undefined, tasks: RhythmTaskInput[]): { contributorIds: string[]; outsiderIds: string[] } {
    const contributorIds = new Set<string>()
    const outsiderIds = new Set<string>()

    if (project) {
        contributorIds.add(project.ownerId)
        for (const member of project.members) {
            contributorIds.add(member.userId)
        }
    }

    for (const task of tasks) {
        for (const ownerId of task.ownerIds) {
            if (project && !contributorIds.has(ownerId)) {
                outsiderIds.add(ownerId)
            }
            contributorIds.add(ownerId)
        }
    }

    return {
        contributorIds: [...contributorIds],
        outsiderIds: [...outsiderIds],
    }
}

async function persistCycleRhythmMetrics(
    cycle: CycleRecord,
    dataset: WorkspaceRhythmDataset,
): Promise<CycleRhythmRecomputeResult> {
    if (typeof cycle.number !== 'number') {
        throw new Error(`Cycle ${cycle.id} has no weekly number`)
    }

    const resolvedTasks = dataset.tasks
        .map((task) => resolveTaskInputAtCycle(task, cycle))
        .filter((task): task is RhythmTaskInput => Boolean(task))

    const rhythmTasks = resolvedTasks
        .filter((task) => getRhythmCycleNumbersForTask(task).includes(cycle.number!))

    const cycleReferenceDate = getCycleReferenceDate(cycle.startDate, cycle.endDate)
    const effectiveTasks = rhythmTasks.map((task) =>
        buildEffectiveRhythmTask(task, cycle.number!, { referenceDate: cycleReferenceDate })
    )
    const taskCount = effectiveTasks.length
    const anomalies = new Set<string>()
    const workspacePlanningDebt = calculatePlanningDebt(resolvedTasks)

    const userTaskMap = new Map<string, typeof effectiveTasks>()
    for (const task of effectiveTasks) {
        for (const ownerId of task.ownerIds) {
            const existing = userTaskMap.get(ownerId) ?? []
            existing.push(task)
            userTaskMap.set(ownerId, existing)
        }
    }

    const userResolvedTaskMap = new Map<string, RhythmTaskInput[]>()
    for (const task of resolvedTasks) {
        for (const ownerId of task.ownerIds) {
            const existing = userResolvedTaskMap.get(ownerId) ?? []
            existing.push(task)
            userResolvedTaskMap.set(ownerId, existing)
        }
    }

    const activeUserIds = [...userTaskMap.keys()]
    if (activeUserIds.length === 0) {
        await prisma.userCycleRhythm.deleteMany({
            where: {
                cycleId: cycle.id,
            },
        })
    } else {
        await prisma.userCycleRhythm.deleteMany({
            where: {
                cycleId: cycle.id,
                userId: { notIn: activeUserIds },
            },
        })

        for (const [userId, tasks] of userTaskMap.entries()) {
            const metrics = calculateUserRhythm(tasks, { referenceDate: cycleReferenceDate })
            const planningDebt = calculatePlanningDebt(userResolvedTaskMap.get(userId) ?? [], { shareByOwners: true })
            await prisma.userCycleRhythm.upsert({
                where: {
                    workspaceId_userId_cycleId: {
                        workspaceId: cycle.workspaceId,
                        userId,
                        cycleId: cycle.id,
                    },
                },
                create: {
                    workspaceId: cycle.workspaceId,
                    userId,
                    cycleId: cycle.id,
                    irsScore: metrics.irsScore,
                    rawLoad: metrics.rawLoad,
                    taskCount: metrics.taskCount,
                    completedTaskCount: metrics.completedTaskCount,
                    riskLevel: metrics.riskLevel,
                    breakdownJson: toJsonValue({
                        ...metrics.breakdown,
                        ...planningDebt,
                    }),
                    modelVersion: RHYTHM_MODEL_VERSION,
                    computedAt: new Date(),
                },
                update: {
                    irsScore: metrics.irsScore,
                    rawLoad: metrics.rawLoad,
                    taskCount: metrics.taskCount,
                    completedTaskCount: metrics.completedTaskCount,
                    riskLevel: metrics.riskLevel,
                    breakdownJson: toJsonValue({
                        ...metrics.breakdown,
                        ...planningDebt,
                    }),
                    modelVersion: RHYTHM_MODEL_VERSION,
                    computedAt: new Date(),
                },
            })
        }
    }

    const projectTaskMap = new Map<string, typeof effectiveTasks>()
    for (const task of effectiveTasks) {
        if (!task.projectId) continue
        const existing = projectTaskMap.get(task.projectId) ?? []
        existing.push(task)
        projectTaskMap.set(task.projectId, existing)
    }

    const projectResolvedTaskMap = new Map<string, RhythmTaskInput[]>()
    for (const task of resolvedTasks) {
        if (!task.projectId) continue
        const existing = projectResolvedTaskMap.get(task.projectId) ?? []
        existing.push(task)
        projectResolvedTaskMap.set(task.projectId, existing)
    }

    const activeProjectIds = [...projectTaskMap.keys()]
    if (activeProjectIds.length === 0) {
        await prisma.projectCycleRhythm.deleteMany({
            where: {
                cycleId: cycle.id,
            },
        })
    } else {
        await prisma.projectCycleRhythm.deleteMany({
            where: {
                cycleId: cycle.id,
                projectId: { notIn: activeProjectIds },
            },
        })

        for (const [projectId, tasks] of projectTaskMap.entries()) {
            const project = dataset.projects.get(projectId)
            const { contributorIds, outsiderIds } = getProjectContributorIds(project, tasks)
            outsiderIds.forEach((userId) => anomalies.add(`project:${projectId}:assignee_outside_membership:${userId}`))

            const metrics = calculateTeamRhythm(tasks, contributorIds, { referenceDate: cycleReferenceDate })
            const planningDebt = calculatePlanningDebt(projectResolvedTaskMap.get(projectId) ?? [])
            await prisma.projectCycleRhythm.upsert({
                where: {
                    workspaceId_projectId_cycleId: {
                        workspaceId: cycle.workspaceId,
                        projectId,
                        cycleId: cycle.id,
                    },
                },
                create: {
                    workspaceId: cycle.workspaceId,
                    projectId,
                    cycleId: cycle.id,
                    prsScore: metrics.score,
                    pressureScore: metrics.pressureScore,
                    executionScore: metrics.executionScore,
                    loadBalanceScore: metrics.loadBalanceScore,
                    ownershipClarityScore: metrics.ownershipClarityScore,
                    focusScore: metrics.focusScore,
                    taskCount: metrics.taskCount,
                    completedTaskCount: metrics.completedTaskCount,
                    contributorCount: metrics.contributorCount,
                    breakdownJson: toJsonValue({
                        ...metrics.breakdown,
                        ...planningDebt,
                        outsiderContributorIds: outsiderIds,
                    }),
                    modelVersion: RHYTHM_MODEL_VERSION,
                    computedAt: new Date(),
                },
                update: {
                    prsScore: metrics.score,
                    pressureScore: metrics.pressureScore,
                    executionScore: metrics.executionScore,
                    loadBalanceScore: metrics.loadBalanceScore,
                    ownershipClarityScore: metrics.ownershipClarityScore,
                    focusScore: metrics.focusScore,
                    taskCount: metrics.taskCount,
                    completedTaskCount: metrics.completedTaskCount,
                    contributorCount: metrics.contributorCount,
                    breakdownJson: toJsonValue({
                        ...metrics.breakdown,
                        ...planningDebt,
                        outsiderContributorIds: outsiderIds,
                    }),
                    modelVersion: RHYTHM_MODEL_VERSION,
                    computedAt: new Date(),
                },
            })
        }
    }

    const workspaceContributorIds = getWorkspaceContributorIds(dataset.workspace, rhythmTasks)
    let workspaceScore: number | null = null
    if (effectiveTasks.length === 0) {
        await prisma.workspaceCycleRhythm.deleteMany({
            where: {
                cycleId: cycle.id,
            },
        })
    } else {
        const workspaceMetrics = calculateTeamRhythm(effectiveTasks, workspaceContributorIds, { referenceDate: cycleReferenceDate })
        workspaceScore = workspaceMetrics.score
        await prisma.workspaceCycleRhythm.upsert({
            where: {
                workspaceId_cycleId: {
                    workspaceId: cycle.workspaceId,
                    cycleId: cycle.id,
                },
            },
            create: {
                workspaceId: cycle.workspaceId,
                cycleId: cycle.id,
                crsScore: workspaceMetrics.score,
                pressureScore: workspaceMetrics.pressureScore,
                executionScore: workspaceMetrics.executionScore,
                loadBalanceScore: workspaceMetrics.loadBalanceScore,
                ownershipClarityScore: workspaceMetrics.ownershipClarityScore,
                focusScore: workspaceMetrics.focusScore,
                taskCount: workspaceMetrics.taskCount,
                completedTaskCount: workspaceMetrics.completedTaskCount,
                contributorCount: workspaceMetrics.contributorCount,
                breakdownJson: toJsonValue({
                    ...workspaceMetrics.breakdown,
                    ...workspacePlanningDebt,
                    anomalyCount: anomalies.size,
                    anomalies: [...anomalies],
                }),
                modelVersion: RHYTHM_MODEL_VERSION,
                computedAt: new Date(),
            },
            update: {
                crsScore: workspaceMetrics.score,
                pressureScore: workspaceMetrics.pressureScore,
                executionScore: workspaceMetrics.executionScore,
                loadBalanceScore: workspaceMetrics.loadBalanceScore,
                ownershipClarityScore: workspaceMetrics.ownershipClarityScore,
                focusScore: workspaceMetrics.focusScore,
                taskCount: workspaceMetrics.taskCount,
                completedTaskCount: workspaceMetrics.completedTaskCount,
                contributorCount: workspaceMetrics.contributorCount,
                breakdownJson: toJsonValue({
                    ...workspaceMetrics.breakdown,
                    ...workspacePlanningDebt,
                    anomalyCount: anomalies.size,
                    anomalies: [...anomalies],
                }),
                modelVersion: RHYTHM_MODEL_VERSION,
                computedAt: new Date(),
            },
        })
    }

    return {
        cycleId: cycle.id,
        workspaceId: cycle.workspaceId,
        taskCount,
        userRhythmCount: activeUserIds.length,
        projectRhythmCount: activeProjectIds.length,
        workspaceScore,
        anomalies: [...anomalies],
    }
}

export async function recomputeCycleRhythmMetrics(cycleId: string): Promise<CycleRhythmRecomputeResult> {
    const cycle = await prisma.cycle.findUnique({
        where: { id: cycleId },
        select: {
            id: true,
            workspaceId: true,
            number: true,
            name: true,
            startDate: true,
            endDate: true,
            status: true,
        },
    })

    if (!cycle) {
        throw new Error(`Cycle ${cycleId} not found`)
    }

    const dataset = await fetchWorkspaceRhythmDataset(cycle.workspaceId)
    if (!dataset) {
        throw new Error(`Workspace ${cycle.workspaceId} not found`)
    }

    return persistCycleRhythmMetrics(cycle, dataset)
}

export async function ensureCyclesForRhythmSnapshots(workspaceId: string, snapshots: RhythmRefreshSnapshot[]): Promise<string[]> {
    const ranges = snapshots.flatMap((snapshot) => getRhythmRangesForTask({
        startTime: snapshot.startTime,
        endTime: snapshot.endTime,
        dueDate: snapshot.dueDate,
        completionDates: getCompletionDates(snapshot),
    }))

    const cycleIdByNumber = await ensureCyclesForRanges(workspaceId, ranges)
    return [...new Set(
        snapshots
            .flatMap((snapshot) => getRhythmCycleNumbersForTask({
                startTime: snapshot.startTime,
                endTime: snapshot.endTime,
                dueDate: snapshot.dueDate,
                completionDates: getCompletionDates(snapshot),
            }))
            .map((number) => cycleIdByNumber.get(number))
            .filter((cycleId): cycleId is string => Boolean(cycleId))
    )]
}

export async function backfillWorkspaceRhythmMetrics(workspaceId: string): Promise<CycleRhythmRecomputeResult[]> {
    const dataset = await fetchWorkspaceRhythmDataset(workspaceId)
    if (!dataset) {
        throw new Error(`Workspace ${workspaceId} not found`)
    }

    const ranges = dataset.tasks.flatMap((task) =>
        getHistoricalMembershipSeeds(task).flatMap((seed) => getRhythmRangesForTask(seed))
    )

    await ensureCyclesForRanges(workspaceId, ranges)

    const cycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { not: null },
        },
        select: {
            id: true,
            workspaceId: true,
            number: true,
            name: true,
            startDate: true,
            endDate: true,
            status: true,
        },
        orderBy: {
            startDate: 'asc',
        },
    })

    const results: CycleRhythmRecomputeResult[] = []
    for (const cycle of cycles) {
        results.push(await persistCycleRhythmMetrics(cycle, dataset))
    }

    return results
}

export async function backfillAllWorkspaceRhythmMetrics(): Promise<CycleRhythmRecomputeResult[]> {
    const workspaces = await prisma.workspace.findMany({
        select: {
            id: true,
        },
        orderBy: {
            createdAt: 'asc',
        },
    })

    const results: CycleRhythmRecomputeResult[] = []
    for (const workspace of workspaces) {
        results.push(...await backfillWorkspaceRhythmMetrics(workspace.id))
    }

    return results
}

export async function refreshRhythmSnapshots(workspaceId: string, snapshots: RhythmRefreshSnapshot[]) {
    const cycleIds = await ensureCyclesForRhythmSnapshots(workspaceId, snapshots)
    const uniqueCycleIds = [...new Set(cycleIds)]
    const results: CycleRhythmRecomputeResult[] = []

    for (const cycleId of uniqueCycleIds) {
        results.push(await recomputeCycleRhythmMetrics(cycleId))
    }

    const deletedCycleIds = await cleanupFutureOrphanedCycles(workspaceId, snapshots)

    return {
        results,
        cycleIds: uniqueCycleIds,
        deletedCycleIds,
    }
}
