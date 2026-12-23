import type { TaskPriority } from '@prisma/client'
import { stableStringify } from '@/lib/ai/runtime/runtime-json'
import {
    createProjectManagerActionLog,
    type ProjectManagerActionLogSummary,
} from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { prisma } from '@/lib/prisma'

type ProjectManagerInterventionDbClient = unknown

type ProjectDelegate = {
    findUnique: (args: unknown) => Promise<unknown>
}

type AskHumanRequestDelegate = {
    findMany: (args: unknown) => Promise<unknown>
}

type TaskDelegate = {
    findMany: (args: unknown) => Promise<unknown>
}

type ProjectManagerActionLogDelegate = {
    findMany: (args: unknown) => Promise<unknown>
}

type ProjectRecord = {
    id: string
    workspaceId: string
    status: string
    deletedAt: Date | null
}

type AskHumanRequestRecord = {
    id: string
    taskId: string
    title: string
    blockerCode: string | null
    createdAt: Date
}

type TaskOverdueRecord = {
    id: string
    title: string
    priority: TaskPriority
    dueDate: Date | null
}

type BlockedAiTaskRecord = {
    id: string
    title: string
    assignedAiEmployeeId: string | null
    executionBlockerCode: string | null
}

type ActionLogRecord = {
    id: string
    actionType: string
    createdAt: Date
    actionPayload: unknown
}

type InterventionSeverity = 'NORMAL' | 'SEVERE'

type InterventionCandidate = {
    actionType: ProjectManagerInterventionActionType
    severity: InterventionSeverity
    summary: string
    cooldownMs: number
    fingerprint: string
    actionPayload: Record<string, unknown>
}

export type ProjectManagerInterventionTriggerSource =
    | 'PROJECT_PANEL_LOAD'
    | 'RUNTIME_BLOCKER_REPORTED'
    | 'ASK_HUMAN_RESOLVED'
    | 'MANUAL'

export type EvaluateProjectManagerInterventionsInput = {
    workspaceId: string
    projectId: string
    triggerSource: ProjectManagerInterventionTriggerSource
    now?: Date
}

export type EvaluateProjectManagerInterventionsResult = {
    created: ProjectManagerActionLogSummary[]
}

export const PROJECT_PENDING_DECISIONS_TRIGGERED = 'PROJECT_PENDING_DECISIONS_TRIGGERED'
export const PROJECT_OVERDUE_RISK_TRIGGERED = 'PROJECT_OVERDUE_RISK_TRIGGERED'
export const PROJECT_BLOCKED_AI_TASK_TRIGGERED = 'PROJECT_BLOCKED_AI_TASK_TRIGGERED'

type ProjectManagerInterventionActionType =
    | typeof PROJECT_PENDING_DECISIONS_TRIGGERED
    | typeof PROJECT_OVERDUE_RISK_TRIGGERED
    | typeof PROJECT_BLOCKED_AI_TASK_TRIGGERED

const INTERVENTION_ACTION_TYPES: ProjectManagerInterventionActionType[] = [
    PROJECT_PENDING_DECISIONS_TRIGGERED,
    PROJECT_OVERDUE_RISK_TRIGGERED,
    PROJECT_BLOCKED_AI_TASK_TRIGGERED,
]

const OPEN_ROOT_TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS'] as const

const PRIORITIES_WITH_SHORT_OVERDUE_THRESHOLD = new Set<TaskPriority>(['HIGH', 'URGENT'])

const NORMAL_INTERVENTION_COOLDOWN_MS = 48 * 60 * 60 * 1000
const SEVERE_INTERVENTION_COOLDOWN_MS = 12 * 60 * 60 * 1000

const INTERVENTION_SEVERITY_RANK: Record<InterventionSeverity, number> = {
    NORMAL: 1,
    SEVERE: 2,
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function readSeverity(value: unknown): InterventionSeverity {
    return value === 'SEVERE' ? 'SEVERE' : 'NORMAL'
}

function getProjectDelegate(db: ProjectManagerInterventionDbClient): ProjectDelegate {
    const delegate = (db as { project?: ProjectDelegate }).project
    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 Project 模型，请先完成生成或迁移。')
    }

    return delegate
}

function getAskHumanRequestDelegate(db: ProjectManagerInterventionDbClient): AskHumanRequestDelegate {
    const delegate = (db as { askHumanRequest?: AskHumanRequestDelegate }).askHumanRequest
    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 AskHumanRequest 模型，请先完成生成或迁移。')
    }

    return delegate
}

function getTaskDelegate(db: ProjectManagerInterventionDbClient): TaskDelegate {
    const delegate = (db as { task?: TaskDelegate }).task
    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 Task 模型，请先完成生成或迁移。')
    }

    return delegate
}

function getProjectManagerActionLogDelegate(
    db: ProjectManagerInterventionDbClient
): ProjectManagerActionLogDelegate {
    const delegate = (db as {
        projectManagerActionLog?: ProjectManagerActionLogDelegate
    }).projectManagerActionLog

    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 ProjectManagerActionLog 模型，请先完成生成或迁移。')
    }

    return delegate
}

function uniqueStrings(values: Array<string | null | undefined>): string[] {
    return [...new Set(values.filter((value): value is string => Boolean(value)))]
        .sort((left, right) => left.localeCompare(right))
}

function calculateOverdueHours(dueDate: Date, now: Date): number {
    return Math.max(1, Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60)))
}

function isTaskOverdueBeyondThreshold(task: TaskOverdueRecord, now: Date): boolean {
    if (!task.dueDate) {
        return false
    }

    const overdueMs = now.getTime() - task.dueDate.getTime()
    if (overdueMs <= 0) {
        return false
    }

    const thresholdMs = PRIORITIES_WITH_SHORT_OVERDUE_THRESHOLD.has(task.priority)
        ? 4 * 60 * 60 * 1000
        : 24 * 60 * 60 * 1000

    return overdueMs > thresholdMs
}

function buildPendingDecisionCandidate(
    requests: AskHumanRequestRecord[],
    input: EvaluateProjectManagerInterventionsInput
): InterventionCandidate | null {
    if (requests.length === 0) {
        return null
    }

    const requestIds = uniqueStrings(requests.map((request) => request.id))
    const taskIds = uniqueStrings(requests.map((request) => request.taskId))
    const blockerCodes = uniqueStrings(requests.map((request) => request.blockerCode))
    const fingerprint = stableStringify({
        actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
        requestIds,
        taskIds,
        blockerCodes,
    })

    return {
        actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
        severity: 'SEVERE',
        summary: `发现 ${requests.length} 个待确认事项，项目推进需要人工决策。`,
        cooldownMs: SEVERE_INTERVENTION_COOLDOWN_MS,
        fingerprint,
        actionPayload: {
            triggerSource: input.triggerSource,
            severity: 'SEVERE',
            fingerprint,
            cooldownHours: 12,
            pendingDecisionCount: requests.length,
            askHumanRequestIds: requestIds,
            taskIds,
            blockerCodes,
            requests: requests.slice(0, 10).map((request) => ({
                id: request.id,
                taskId: request.taskId,
                title: request.title,
                blockerCode: request.blockerCode,
                createdAt: request.createdAt.toISOString(),
            })),
        },
    }
}

function buildOverdueRiskCandidate(
    overdueTasks: TaskOverdueRecord[],
    now: Date,
    input: EvaluateProjectManagerInterventionsInput
): InterventionCandidate | null {
    if (overdueTasks.length === 0) {
        return null
    }

    const severeOverdueTasks = overdueTasks.filter((task) => PRIORITIES_WITH_SHORT_OVERDUE_THRESHOLD.has(task.priority))
    const severity: InterventionSeverity = severeOverdueTasks.length > 0 ? 'SEVERE' : 'NORMAL'
    const cooldownMs = severity === 'SEVERE'
        ? SEVERE_INTERVENTION_COOLDOWN_MS
        : NORMAL_INTERVENTION_COOLDOWN_MS
    const taskIds = uniqueStrings(overdueTasks.map((task) => task.id))
    const severeTaskIds = uniqueStrings(severeOverdueTasks.map((task) => task.id))
    const fingerprint = stableStringify({
        actionType: PROJECT_OVERDUE_RISK_TRIGGERED,
        severity,
        taskIds,
        severeTaskIds,
    })

    return {
        actionType: PROJECT_OVERDUE_RISK_TRIGGERED,
        severity,
        summary: severity === 'SEVERE'
            ? `发现 ${overdueTasks.length} 个逾期任务，其中 ${severeOverdueTasks.length} 个高优任务已超过阈值。`
            : `发现 ${overdueTasks.length} 个任务已逾期超过 24 小时，当前阶段存在延期风险。`,
        cooldownMs,
        fingerprint,
        actionPayload: {
            triggerSource: input.triggerSource,
            severity,
            fingerprint,
            cooldownHours: severity === 'SEVERE' ? 12 : 48,
            overdueTaskCount: overdueTasks.length,
            severeOverdueTaskCount: severeOverdueTasks.length,
            overdueTaskIds: taskIds,
            tasks: overdueTasks.slice(0, 10).map((task) => ({
                id: task.id,
                title: task.title,
                priority: task.priority,
                dueDate: task.dueDate?.toISOString() ?? null,
                overdueHours: task.dueDate ? calculateOverdueHours(task.dueDate, now) : 0,
            })),
        },
    }
}

function buildBlockedAiTaskCandidate(
    blockedAiTasks: BlockedAiTaskRecord[],
    input: EvaluateProjectManagerInterventionsInput
): InterventionCandidate | null {
    if (blockedAiTasks.length === 0) {
        return null
    }

    const taskIds = uniqueStrings(blockedAiTasks.map((task) => task.id))
    const employeeIds = uniqueStrings(blockedAiTasks.map((task) => task.assignedAiEmployeeId))
    const blockerCodes = uniqueStrings(blockedAiTasks.map((task) => task.executionBlockerCode))
    const fingerprint = stableStringify({
        actionType: PROJECT_BLOCKED_AI_TASK_TRIGGERED,
        taskIds,
        employeeIds,
        blockerCodes,
    })

    return {
        actionType: PROJECT_BLOCKED_AI_TASK_TRIGGERED,
        severity: 'SEVERE',
        summary: `发现 ${blockedAiTasks.length} 个 AI 研发任务处于阻塞状态，需要补充上下文或人工确认。`,
        cooldownMs: SEVERE_INTERVENTION_COOLDOWN_MS,
        fingerprint,
        actionPayload: {
            triggerSource: input.triggerSource,
            severity: 'SEVERE',
            fingerprint,
            cooldownHours: 12,
            blockedAiTaskCount: blockedAiTasks.length,
            blockedTaskIds: taskIds,
            employeeIds,
            blockerCodes,
            tasks: blockedAiTasks.slice(0, 10).map((task) => ({
                id: task.id,
                title: task.title,
                assignedAiEmployeeId: task.assignedAiEmployeeId,
                blockerCode: task.executionBlockerCode,
            })),
        },
    }
}

function shouldCreateInterventionCandidate(
    candidate: InterventionCandidate,
    latestRecord: ActionLogRecord | null,
    now: Date
): boolean {
    if (!latestRecord) {
        return true
    }

    const latestPayload = asRecord(latestRecord.actionPayload)
    const latestFingerprint = readString(latestPayload?.fingerprint)
    if (latestFingerprint && latestFingerprint === candidate.fingerprint) {
        return false
    }

    const latestSeverity = readSeverity(latestPayload?.severity)
    const isWithinCooldown = now.getTime() - latestRecord.createdAt.getTime() < candidate.cooldownMs
    if (isWithinCooldown && INTERVENTION_SEVERITY_RANK[candidate.severity] <= INTERVENTION_SEVERITY_RANK[latestSeverity]) {
        return false
    }

    return true
}

export async function evaluateProjectManagerInterventions(
    input: EvaluateProjectManagerInterventionsInput,
    db: ProjectManagerInterventionDbClient = prisma
): Promise<EvaluateProjectManagerInterventionsResult> {
    const now = input.now ?? new Date()
    const projectDelegate = getProjectDelegate(db)
    const askHumanRequestDelegate = getAskHumanRequestDelegate(db)
    const taskDelegate = getTaskDelegate(db)
    const actionLogDelegate = getProjectManagerActionLogDelegate(db)

    const [
        project,
        openAskHumanRequests,
        overdueTaskCandidates,
        blockedAiTasks,
        recentActionLogs,
    ] = await Promise.all([
        projectDelegate.findUnique({
            where: {
                id: input.projectId,
            },
            select: {
                id: true,
                workspaceId: true,
                status: true,
                deletedAt: true,
            },
        }) as Promise<ProjectRecord | null>,
        askHumanRequestDelegate.findMany({
            where: {
                workspaceId: input.workspaceId,
                projectId: input.projectId,
                status: 'OPEN',
            },
            orderBy: [
                { createdAt: 'asc' },
            ],
            select: {
                id: true,
                taskId: true,
                title: true,
                blockerCode: true,
                createdAt: true,
            },
        }) as Promise<AskHumanRequestRecord[]>,
        taskDelegate.findMany({
            where: {
                workspaceId: input.workspaceId,
                projectId: input.projectId,
                deletedAt: null,
                parentId: null,
                status: { in: OPEN_ROOT_TASK_STATUSES },
                dueDate: { lt: now },
            },
            orderBy: [
                { dueDate: 'asc' },
            ],
            select: {
                id: true,
                title: true,
                priority: true,
                dueDate: true,
            },
        }) as Promise<TaskOverdueRecord[]>,
        taskDelegate.findMany({
            where: {
                workspaceId: input.workspaceId,
                projectId: input.projectId,
                deletedAt: null,
                status: { in: OPEN_ROOT_TASK_STATUSES },
                assignedAiEmployeeId: { not: null },
                executionState: 'BLOCKED',
            },
            orderBy: [
                { updatedAt: 'desc' },
            ],
            select: {
                id: true,
                title: true,
                assignedAiEmployeeId: true,
                executionBlockerCode: true,
            },
        }) as Promise<BlockedAiTaskRecord[]>,
        actionLogDelegate.findMany({
            where: {
                workspaceId: input.workspaceId,
                projectId: input.projectId,
                actionType: {
                    in: INTERVENTION_ACTION_TYPES,
                },
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 30,
            select: {
                id: true,
                actionType: true,
                createdAt: true,
                actionPayload: true,
            },
        }) as Promise<ActionLogRecord[]>,
    ])

    if (!project || project.deletedAt || project.status === 'DELETED' || project.workspaceId !== input.workspaceId) {
        return {
            created: [],
        }
    }

    const overdueTasks = overdueTaskCandidates.filter((task) => isTaskOverdueBeyondThreshold(task, now))
    const latestActionLogByType = new Map<ProjectManagerInterventionActionType, ActionLogRecord>()
    for (const record of recentActionLogs) {
        if (!INTERVENTION_ACTION_TYPES.includes(record.actionType as ProjectManagerInterventionActionType)) {
            continue
        }

        const actionType = record.actionType as ProjectManagerInterventionActionType
        if (!latestActionLogByType.has(actionType)) {
            latestActionLogByType.set(actionType, record)
        }
    }

    const candidates = [
        buildPendingDecisionCandidate(openAskHumanRequests, input),
        buildOverdueRiskCandidate(overdueTasks, now, input),
        buildBlockedAiTaskCandidate(blockedAiTasks, input),
    ].filter((candidate): candidate is InterventionCandidate => candidate !== null)

    const created: ProjectManagerActionLogSummary[] = []
    for (const candidate of candidates) {
        const latestRecord = latestActionLogByType.get(candidate.actionType) ?? null
        if (!shouldCreateInterventionCandidate(candidate, latestRecord, now)) {
            continue
        }

        const createdLog = await createProjectManagerActionLog({
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            actionType: candidate.actionType,
            actionStatus: 'TRIGGERED',
            summary: candidate.summary,
            actionPayload: candidate.actionPayload,
        }, db)

        created.push(createdLog)
        latestActionLogByType.set(candidate.actionType, {
            id: createdLog.id,
            actionType: createdLog.actionType,
            createdAt: new Date(createdLog.createdAt),
            actionPayload: createdLog.actionPayload,
        })
    }

    return {
        created,
    }
}
