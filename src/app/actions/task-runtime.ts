'use server'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import {
    createTaskExecutionRun,
    drainWorker,
    isPermissionPreset,
    pauseWorker,
    resumeWorker,
    resolveEffectivePermissionPreset,
} from '@/lib/ai/runtime'
import {
    ensureActiveExecutionReadyTaskPacket,
    getActiveExecutionReadyTaskPacketSummary,
    toExecutionReadyTaskPacketContext,
} from '@/lib/ai/runtime/execution-ready-task-packet-service'
import {
    createWorkspaceAiEmployee as createWorkspaceAiEmployeeRecord,
    ensureWorkspaceDefaultAiEmployees,
    isDefaultWorkspaceAiEmployeeCode,
    isDefaultWorkspaceRdEngineerCode,
    updateWorkspaceAiEmployee as updateWorkspaceAiEmployeeRecord,
    updateWorkspaceAiEmployeeDefaultRuntimeProfileBinding,
    updateWorkspaceAiEmployeeStatus as updateWorkspaceAiEmployeeStatusRecord,
} from '@/lib/ai/runtime/workspace-ai-employee-service'
import { listWorkspaceLocalRuntimeWorkers } from '@/lib/ai/runtime/local-runtime-worker-service'
import {
    listOpenTaskAskHumanRequests,
    type OpenAskHumanRequestSummary,
    resolveAskHumanRequest,
} from '@/lib/ai/runtime/ask-human-request-service'
import {
    buildExecutionReadyTaskPacketUserInstruction,
    extractExecutionReadyTaskPacketBrief,
    resolveExecutionGoalFromTaskPacket,
} from '@/lib/ai/runtime/execution-ready-task-packet-brief'
import { resolveRuntimeBlockerDetails } from '@/lib/ai/runtime/runtime-blocker-catalog'
import {
    listRecentProjectManagerActionLogs,
    type ProjectManagerActionLogSummary,
} from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import { checkProjectPermission, checkTaskPermission, checkWorkspacePermission } from '@/lib/permissions/permission'
import { prisma } from '@/lib/prisma'
import { emitTaskCommentAdded, emitTaskUpdated } from '@/lib/realtime/emitter'
import { recordTaskActivity } from './task-activity'

function toPlainText(html: string | null | undefined): string | undefined {
    if (!html) {
        return undefined
    }

    const text = html
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    return text.length > 0 ? text : undefined
}

type TaskRuntimeContext = {
    id: string
    title: string
    description: string | null
    status: string
    deletedAt: Date | null
    workspaceId: string
    projectId: string | null
    creatorId: string | null
    assigneeId: string | null
    assignees: Array<{ userId: string }>
    assignedAiEmployeeId: string | null
    runtimeProfileOverrideId: string | null
    permissionPreset: string | null
    lastRunId: string | null
    executionSummary: string | null
    executionState: string | null
    executionBlockerCode: string | null
    latestOutcomeStatus: string | null
    targetRepositoryId: string | null
}

type TaskRuntimeContextMessages = {
    deletedTask: string
    deletedProject: string
    permissionDenied: string
    genericFailure: string
}

type TaskExecutionStartOptions = {
    generationReason: string
    triggerType: 'TASK_ASSIGNED' | 'TASK_COMMENT' | 'MANUAL_RESTART'
    skillOwnerUserId?: string | null
    reason?: string | null
    requestId?: string | null
}

export type StartTaskExecutionRunOptions = {
    actorUserId?: string
    actorName?: string | null
    generationReason?: string
    triggerType?: TaskExecutionStartOptions['triggerType']
    reason?: string | null
    requestId?: string | null
}

type RuntimeRecoveryActionType =
    | 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
    | 'TASK_RUNTIME_ASK_HUMAN_ESCALATED'

type RuntimeRecoveryKind = 'NEED_MORE_WORK' | 'BLOCKED'

type TaskRuntimeRecoveryAction = {
    actionType: RuntimeRecoveryActionType
    recoveryKind: RuntimeRecoveryKind | null
    retryCount: number | null
    maxRetryCount: number | null
    summary: string | null
    blockerCode: string | null
    askHumanRequestId: string | null
    followUpRunId: string | null
    followUpAttemptId: string | null
    createdAt: string
}

const RUNTIME_RECOVERY_ACTION_TYPES = new Set<RuntimeRecoveryActionType>([
    'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
    'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
])

function buildTaskRevalidationPaths(task: Pick<TaskRuntimeContext, 'projectId'>): string[] {
    return task.projectId ? ['/dashboard', `/projects/${task.projectId}`] : ['/dashboard']
}

async function createExecutionRunForTask(
    task: TaskRuntimeContext,
    options: TaskExecutionStartOptions
) {
    if (!task.assignedAiEmployeeId) {
        return { success: false as const, message: '任务未配置智能成员，无法启动执行' }
    }

    const aiEmployee = await prisma.aiEmployee.findFirst({
        where: {
            id: task.assignedAiEmployeeId,
            workspaceId: task.workspaceId,
            status: 'ACTIVE',
        },
        select: {
            id: true,
            defaultRuntimeProfileId: true,
        },
    })

    if (!aiEmployee) {
        return { success: false as const, message: '任务关联的智能成员不存在或不可用' }
    }

    const effectiveRuntimeProfileId = task.runtimeProfileOverrideId ?? aiEmployee.defaultRuntimeProfileId
    if (!effectiveRuntimeProfileId) {
        return { success: false as const, message: '任务未配置运行方式，且智能研发工程师没有默认运行方式' }
    }

    const activePacket = await ensureActiveExecutionReadyTaskPacket(task.id, {
        generationReason: options.generationReason,
    })
    const taskPacketBrief = extractExecutionReadyTaskPacketBrief({
        executionReadyTaskPacket: toExecutionReadyTaskPacketContext(activePacket),
    })
    const executionGoal = resolveExecutionGoalFromTaskPacket(taskPacketBrief, task.title)
    const executionUserInstruction = buildExecutionReadyTaskPacketUserInstruction(taskPacketBrief)
        ?? toPlainText(task.description)

    const runInput = {
        workspaceId: task.workspaceId,
        projectId: task.projectId ?? undefined,
        taskId: task.id,
        employeeId: task.assignedAiEmployeeId,
        runtimeProfileId: effectiveRuntimeProfileId,
        skillOwnerUserId: options.skillOwnerUserId ?? null,
        permissionPreset: isPermissionPreset(task.permissionPreset) ? task.permissionPreset : null,
        triggerType: options.triggerType,
        goal: executionGoal,
        userInstruction: executionUserInstruction ?? undefined,
        reason: options.reason ?? undefined,
    }

    const run = await createTaskExecutionRun({
        ...runInput,
        ...(options.requestId ? { requestId: options.requestId } : {}),
    })

    return {
        success: true as const,
        run,
    }
}

function serializeDateTime(value: Date | null | undefined): string | null {
    return value ? value.toISOString() : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0
        ? value.trim()
        : null
}

function readNumber(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readRuntimeRecoveryKind(value: unknown): RuntimeRecoveryKind | null {
    return value === 'NEED_MORE_WORK' || value === 'BLOCKED' ? value : null
}

function isRuntimeRecoveryActionType(value: string): value is RuntimeRecoveryActionType {
    return RUNTIME_RECOVERY_ACTION_TYPES.has(value as RuntimeRecoveryActionType)
}

function buildTaskRuntimeRecoveryActionFromLog(
    log: ProjectManagerActionLogSummary,
    taskId: string
): TaskRuntimeRecoveryAction | null {
    if (!isRuntimeRecoveryActionType(log.actionType)) {
        return null
    }

    const payload = asRecord(log.actionPayload)
    const payloadTaskId = readString(payload?.taskId)
    if (payloadTaskId !== taskId) {
        return null
    }

    return {
        actionType: log.actionType,
        recoveryKind: readRuntimeRecoveryKind(payload?.recoveryKind),
        retryCount: readNumber(payload?.retryCount),
        maxRetryCount: readNumber(payload?.maxRetryCount),
        summary: readString(payload?.summary) ?? log.summary,
        blockerCode: readString(payload?.blockerCode),
        askHumanRequestId: readString(payload?.askHumanRequestId),
        followUpRunId: readString(payload?.followUpRunId),
        followUpAttemptId: readString(payload?.followUpAttemptId),
        createdAt: log.createdAt,
    }
}

function buildTaskRuntimeRecoveryActionFromAskHuman(
    request: OpenAskHumanRequestSummary
): TaskRuntimeRecoveryAction {
    return {
        actionType: 'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
        recoveryKind: 'BLOCKED',
        retryCount: null,
        maxRetryCount: null,
        summary: request.impactSummary ?? request.contextSummary ?? request.question,
        blockerCode: request.blockerCode,
        askHumanRequestId: request.id,
        followUpRunId: null,
        followUpAttemptId: null,
        createdAt: request.createdAt,
    }
}

function buildLatestTaskRuntimeRecoveryAction(input: {
    taskId: string
    openAskHumanRequests: OpenAskHumanRequestSummary[]
    projectManagerActionLogs: ProjectManagerActionLogSummary[]
}): TaskRuntimeRecoveryAction | null {
    const latestLoggedAction = input.projectManagerActionLogs
        .map((log) => buildTaskRuntimeRecoveryActionFromLog(log, input.taskId))
        .find((action): action is TaskRuntimeRecoveryAction => action !== null)

    if (latestLoggedAction) {
        return latestLoggedAction
    }

    const latestOpenAskHumanRequest = [...input.openAskHumanRequests]
        .filter((request) => request.taskId === input.taskId)
        .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0]

    return latestOpenAskHumanRequest
        ? buildTaskRuntimeRecoveryActionFromAskHuman(latestOpenAskHumanRequest)
        : null
}

type RuntimeBlockerFactSummary = {
    code: string | null
    summary: string | null
    details: Record<string, unknown> | null
}

type LocalExecutionRoutingSummary = {
    projectId: string | null
    projectName: string | null
    repositoryId: string | null
    repositoryName: string | null
    repositoryPathHint: string | null
    workingDirectoryHint: string | null
    resolvedCwd: string | null
}

function extractLatestRuntimeBlockerFact(
    batches: Array<{ payload: unknown }>
): RuntimeBlockerFactSummary | null {
    for (const batch of batches) {
        const batchPayload = asRecord(batch.payload)
        const events = Array.isArray(batchPayload?.events) ? batchPayload.events : []

        for (let index = events.length - 1; index >= 0; index -= 1) {
            const event = asRecord(events[index])
            if (readString(event?.type) !== 'BLOCKER_REPORTED') {
                continue
            }

            const payload = asRecord(event?.payload)
            return {
                code: readString(payload?.blockerCode),
                summary: readString(payload?.summary) ?? readString(event?.summary),
                details: asRecord(payload?.details),
            }
        }
    }

    return null
}

function buildLocalExecutionRoutingSummary(input: {
    task: Pick<TaskRuntimeContext, 'projectId' | 'targetRepositoryId'>
    activePacket: {
        targetRepositoryName: string | null
    } | null
    project: {
        id: string
        name: string
    } | null
    repository: {
        id: string
        name: string
        repositoryPathHint: string | null
    } | null
    repositoryBinding: {
        workingDirectoryHint: string | null
    } | null
    blockerDetails?: unknown
    preflightRequirementPayload?: unknown
}): LocalExecutionRoutingSummary | null {
    const blockerDetails = asRecord(input.blockerDetails)
    const preflightRequirementPayload = asRecord(input.preflightRequirementPayload)

    const routing: LocalExecutionRoutingSummary = {
        projectId:
            readString(blockerDetails?.projectId)
            ?? readString(preflightRequirementPayload?.projectId)
            ?? input.project?.id
            ?? input.task.projectId
            ?? null,
        projectName:
            readString(blockerDetails?.projectName)
            ?? readString(preflightRequirementPayload?.projectName)
            ?? input.project?.name
            ?? null,
        repositoryId:
            readString(blockerDetails?.repositoryId)
            ?? readString(preflightRequirementPayload?.repositoryId)
            ?? input.repository?.id
            ?? input.task.targetRepositoryId
            ?? null,
        repositoryName:
            readString(blockerDetails?.repositoryName)
            ?? readString(preflightRequirementPayload?.repositoryName)
            ?? input.repository?.name
            ?? input.activePacket?.targetRepositoryName
            ?? null,
        repositoryPathHint:
            readString(blockerDetails?.repositoryPathHint)
            ?? readString(preflightRequirementPayload?.repositoryPathHint)
            ?? input.repository?.repositoryPathHint
            ?? null,
        workingDirectoryHint:
            readString(blockerDetails?.workingDirectoryHint)
            ?? readString(preflightRequirementPayload?.workingDirectoryHint)
            ?? input.repositoryBinding?.workingDirectoryHint
            ?? null,
        resolvedCwd:
            readString(blockerDetails?.resolvedCwd)
            ?? readString(preflightRequirementPayload?.resolvedCwd)
            ?? null,
    }

    const hasMeaningfulRouting = Boolean(
        routing.projectName
        || routing.repositoryId
        || routing.repositoryName
        || routing.repositoryPathHint
        || routing.workingDirectoryHint
        || routing.resolvedCwd
    )

    return hasMeaningfulRouting ? routing : null
}

function readArtifactUri(metadata: unknown): string | null {
    const record = asRecord(metadata)
    return typeof record?.uri === 'string' && record.uri.length > 0 ? record.uri : null
}

function buildArtifactInlineSummary(type: string, content: string | null): string | null {
    if (!content) {
        return null
    }

    const normalized = content.trim()
    if (!normalized) {
        return null
    }

    switch (type) {
        case 'RUN_SUMMARY':
            return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized
        case 'LOCAL_BRANCH':
            return normalized.length > 120 ? `${normalized.slice(0, 117)}...` : normalized
        default:
            return null
    }
}

function startOfToday(): Date {
    const value = new Date()
    value.setHours(0, 0, 0, 0)
    return value
}

function isMissingLocalRuntimeSetupTableError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? '')
    return /local[_ ]access[_ ]tokens|localAccessToken|local[_ ]runtime[_ ]workers|localRuntimeWorker/i.test(message)
        && /(does not exist|不存在|invalid\s+`prisma\.(localAccessToken|localRuntimeWorker))/i.test(message)
}

function getWorkspaceAiConfigurationOverviewErrorMessage(error: unknown): string {
    if (isMissingLocalRuntimeSetupTableError(error)) {
        return '本地执行功能还没有完成初始化，请先完成系统更新后再试。'
    }

    return error instanceof Error ? error.message : '读取团队 AI 配置失败'
}

function getWorkspaceAiEmployeeMutationErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message.trim().length > 0) {
        return error.message
    }

    return '更新智能成员配置失败'
}

function getWorkspaceWorkerMutationErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message.trim().length > 0) {
        return error.message
    }

    return '更新 Worker 状态失败'
}

type WorkspaceExecutionLaneId =
    | 'WAITING_LOCAL_PICKUP'
    | 'ACTIVE'
    | 'BLOCKED'
    | 'COMPLETED'
    | 'FAILED'
    | 'CANCELED'

type WorkspaceExecutionCard = {
    id: string
    title: string
    projectId: string | null
    projectName: string
    projectColor: string | null
    repositoryId: string | null
    repositoryName: string
    repositoryProvider: string | null
    aiEmployeeId: string | null
    aiEmployeeName: string
    executionState: string | null
    executionSummary: string | null
    executionBlockerCode: string | null
    latestOutcomeStatus: string | null
    runStatus: string | null
    currentStage: string | null
    currentAttemptNo: number | null
    updatedAt: string | null
    finishedAt: string | null
    summary: string
    lastRunId: string | null
    runtimeEngine: string | null
    runtimeSessionRef: string | null
    logicalSessionId: string | null
    runtimeSessionResumable: boolean | null
    resumeTokenPresent: boolean | null
}

type ExecutionTaskRecord = {
    id: string
    title: string
    updatedAt: Date
    projectId: string | null
    project: {
        id: string
        name: string
        color: string | null
    } | null
    assignedAiEmployeeId: string | null
    targetRepositoryId: string | null
    executionState: string | null
    executionSummary: string | null
    executionBlockerCode: string | null
    latestOutcomeStatus: string | null
    lastRunId: string | null
}

type ExecutionRunRecord = {
    id: string
    status: string | null
    currentStage: string | null
    currentAttemptId?: string | null
    currentAttemptNo: number | null
    summary: string | null
    blockerSummary: string | null
    latestOutcomeStatus: string | null
    updatedAt: Date
    finishedAt: Date | null
}

type ExecutionEmployeeRecord = {
    id: string
    name: string | null
    code: string | null
}

type ExecutionRepositoryRecord = {
    id: string
    name: string
    provider: string | null
}

type ExecutionThreadRecord = {
    taskId: string
    status: string
    lastRuntimeEngine: string | null
    lastRuntimeSessionRef: string | null
    lastRuntimeLogicalSessionId: string | null
    lastRuntimeSessionResumable: boolean | null
    lastRuntimeResumeTokenPresent: boolean | null
    updatedAt: Date
}

type ExecutionEmployeeStat = {
    employeeId: string
    employeeName: string
    activeCount: number
    waitingPickupCount: number
    blockedCount: number
    completedTodayCount: number
}

type ExecutionOverviewSnapshot = {
    overview: {
        waitingPickupCount: number
        activeCount: number
        blockedCount: number
        completedTodayCount: number
        trackedTaskCount: number
    }
    employeeStats: ExecutionEmployeeStat[]
    lanes: Array<{
        id: WorkspaceExecutionLaneId
        label: string
        count: number
        items: WorkspaceExecutionCard[]
    }>
}

type WorkspaceExecutionOverviewResult =
    | { success: false; message: string }
    | ({ success: true } & ExecutionOverviewSnapshot)

type ProjectExecutionOverviewResult =
    | { success: false; message: string }
    | ({
        success: true
        project: {
            id: string
            name: string
            color: string | null
        }
        repositoryStats: ProjectExecutionRepositoryStat[]
    } & ExecutionOverviewSnapshot)

type ProjectExecutionRepositoryStat = {
    repositoryId: string | null
    repositoryName: string
    provider: string | null
    defaultBranch: string | null
    repositoryPathHint: string | null
    bindingStatus: string | null
    docSyncBindingCount: number
    syncedDocCount: number
    pendingSyncDocCount: number
    conflictedDocCount: number
    erroredDocCount: number
    taskCount: number
    waitingPickupCount: number
    activeCount: number
    blockedCount: number
    completedCount: number
    failedCount: number
    canceledCount: number
}

type RepositoryDocSyncBindingRecord = {
    repositoryId: string
    status: string
    conflictState: string | null
    lastSyncedAt: Date | null
}

type RepositoryDocSyncSummary = Pick<
    ProjectExecutionRepositoryStat,
    | 'docSyncBindingCount'
    | 'syncedDocCount'
    | 'pendingSyncDocCount'
    | 'conflictedDocCount'
    | 'erroredDocCount'
>

function getExecutionEmployeeName(employee: ExecutionEmployeeRecord): string {
    return employee.name?.trim() || employee.code || '未命名智能成员'
}

function createEmptyRepositoryDocSyncSummary(): RepositoryDocSyncSummary {
    return {
        docSyncBindingCount: 0,
        syncedDocCount: 0,
        pendingSyncDocCount: 0,
        conflictedDocCount: 0,
        erroredDocCount: 0,
    }
}

function classifyRepositoryDocSyncBinding(
    binding: Pick<RepositoryDocSyncBindingRecord, 'status' | 'conflictState' | 'lastSyncedAt'>
): keyof Omit<RepositoryDocSyncSummary, 'docSyncBindingCount'> | null {
    const conflictState = binding.conflictState?.trim()
    if (conflictState && conflictState !== 'NONE') {
        return 'conflictedDocCount'
    }

    switch (binding.status) {
        case 'SYNCED':
            return 'syncedDocCount'
        case 'LOCAL_DIRTY':
        case 'CLOUD_DIRTY':
            return 'pendingSyncDocCount'
        case 'CONFLICTED':
            return 'conflictedDocCount'
        case 'ERROR':
            return 'erroredDocCount'
        default:
            return binding.lastSyncedAt ? 'syncedDocCount' : null
    }
}

function buildRepositoryDocSyncSummaryMap(
    bindings: RepositoryDocSyncBindingRecord[]
): Map<string, RepositoryDocSyncSummary> {
    const summaries = new Map<string, RepositoryDocSyncSummary>()

    for (const binding of bindings) {
        const summary = summaries.get(binding.repositoryId) ?? createEmptyRepositoryDocSyncSummary()
        summary.docSyncBindingCount += 1

        const bucket = classifyRepositoryDocSyncBinding(binding)
        if (bucket) {
            summary[bucket] += 1
        }

        summaries.set(binding.repositoryId, summary)
    }

    return summaries
}

function buildExecutionOverviewSnapshot(
    tasks: ExecutionTaskRecord[],
    runs: ExecutionRunRecord[],
    employees: ExecutionEmployeeRecord[],
    repositories: ExecutionRepositoryRecord[],
    executionThreads: ExecutionThreadRecord[]
): ExecutionOverviewSnapshot {
    const runMap = new Map(runs.map(run => [run.id, run] as const))
    const employeeNameMap = new Map(
        employees.map(employee => [employee.id, getExecutionEmployeeName(employee)] as const)
    )
    const repositoryMap = new Map(
        repositories.map(repository => [repository.id, repository] as const)
    )
    const executionThreadMap = new Map<string, ExecutionThreadRecord>()
    for (const thread of executionThreads) {
        const existing = executionThreadMap.get(thread.taskId)
        if (!existing) {
            executionThreadMap.set(thread.taskId, thread)
            continue
        }

        const threadPriority = thread.status === 'ACTIVE' ? 1 : 0
        const existingPriority = existing.status === 'ACTIVE' ? 1 : 0
        if (
            threadPriority > existingPriority
            || (
                threadPriority === existingPriority
                && thread.updatedAt.getTime() > existing.updatedAt.getTime()
            )
        ) {
            executionThreadMap.set(thread.taskId, thread)
        }
    }
    const employeeIds = new Set(
        tasks.map(task => task.assignedAiEmployeeId).filter((value): value is string => Boolean(value))
    )

    for (const employeeId of employeeIds) {
        if (!employeeNameMap.has(employeeId)) {
            employeeNameMap.set(employeeId, '未命名智能成员')
        }
    }

    const todayStart = startOfToday()
    const lanes: Array<{
        id: WorkspaceExecutionLaneId
        label: string
        items: WorkspaceExecutionCard[]
    }> = [
        { id: 'WAITING_LOCAL_PICKUP', label: '待本地执行', items: [] as WorkspaceExecutionCard[] },
        { id: 'ACTIVE', label: '执行中', items: [] as WorkspaceExecutionCard[] },
        { id: 'BLOCKED', label: '已阻塞', items: [] as WorkspaceExecutionCard[] },
        { id: 'COMPLETED', label: '已完成', items: [] as WorkspaceExecutionCard[] },
        { id: 'FAILED', label: '已失败', items: [] as WorkspaceExecutionCard[] },
        { id: 'CANCELED', label: '已取消', items: [] as WorkspaceExecutionCard[] },
    ]
    const laneMap = new Map(lanes.map(lane => [lane.id, lane]))
    const employeeStats = new Map<string, ExecutionEmployeeStat>()

    for (const employee of employees) {
        employeeStats.set(employee.id, {
            employeeId: employee.id,
            employeeName: getExecutionEmployeeName(employee),
            activeCount: 0,
            waitingPickupCount: 0,
            blockedCount: 0,
            completedTodayCount: 0,
        })
    }

    for (const task of tasks) {
        const lastRun = task.lastRunId ? runMap.get(task.lastRunId) ?? null : null
        const executionThread = executionThreadMap.get(task.id) ?? null
        const laneId = resolveWorkspaceExecutionLane(task.executionState, lastRun?.status)
        if (!laneId) {
            continue
        }

        const aiEmployeeId = task.assignedAiEmployeeId
        const aiEmployeeName = aiEmployeeId
            ? employeeNameMap.get(aiEmployeeId) ?? '未命名智能成员'
            : '未分配智能成员'
        const runUpdatedAt = lastRun?.updatedAt ?? task.updatedAt
        const summary =
            laneId === 'WAITING_LOCAL_PICKUP'
                ? (
                    executionThread?.lastRuntimeSessionResumable
                        ? '存在可恢复会话，等待你在本地继续执行'
                        : '等待你在本地开始执行'
                )
                : laneId === 'BLOCKED'
                    ? lastRun?.blockerSummary ?? task.executionSummary ?? '当前执行存在阻塞，等待处理。'
                    : lastRun?.summary ?? task.executionSummary ?? '当前没有新的执行摘要。'

        const item = {
            id: task.id,
            title: task.title,
            projectId: task.project?.id ?? task.projectId,
            projectName: task.project?.name ?? '收件箱',
            projectColor: task.project?.color ?? null,
            repositoryId: task.targetRepositoryId ?? null,
            repositoryName: task.targetRepositoryId
                ? repositoryMap.get(task.targetRepositoryId)?.name ?? '未命名仓库'
                : '未绑定仓库',
            repositoryProvider: task.targetRepositoryId
                ? repositoryMap.get(task.targetRepositoryId)?.provider ?? null
                : null,
            aiEmployeeId,
            aiEmployeeName,
            executionState: task.executionState,
            executionSummary: task.executionSummary,
            executionBlockerCode: task.executionBlockerCode,
            latestOutcomeStatus: task.latestOutcomeStatus ?? lastRun?.latestOutcomeStatus ?? null,
            runStatus: lastRun?.status ?? null,
            currentStage: lastRun?.currentStage ?? null,
            currentAttemptNo: lastRun?.currentAttemptNo ?? null,
            updatedAt: serializeDateTime(runUpdatedAt),
            finishedAt: serializeDateTime(lastRun?.finishedAt),
            summary,
            lastRunId: task.lastRunId,
            runtimeEngine: executionThread?.lastRuntimeEngine ?? null,
            runtimeSessionRef: executionThread?.lastRuntimeSessionRef ?? null,
            logicalSessionId: executionThread?.lastRuntimeLogicalSessionId ?? null,
            runtimeSessionResumable: executionThread?.lastRuntimeSessionResumable ?? null,
            resumeTokenPresent: executionThread?.lastRuntimeResumeTokenPresent ?? null,
        }

        laneMap.get(laneId)?.items.push(item)

        if (aiEmployeeId) {
            const stats = employeeStats.get(aiEmployeeId) ?? {
                employeeId: aiEmployeeId,
                employeeName: aiEmployeeName,
                activeCount: 0,
                waitingPickupCount: 0,
                blockedCount: 0,
                completedTodayCount: 0,
            }

            if (laneId === 'ACTIVE') {
                stats.activeCount += 1
            }
            if (laneId === 'WAITING_LOCAL_PICKUP') {
                stats.waitingPickupCount += 1
            }
            if (laneId === 'BLOCKED') {
                stats.blockedCount += 1
            }
            if (
                laneId === 'COMPLETED'
                && lastRun?.finishedAt
                && lastRun.finishedAt.getTime() >= todayStart.getTime()
            ) {
                stats.completedTodayCount += 1
            }

            employeeStats.set(aiEmployeeId, stats)
        }
    }

    const laneList: ExecutionOverviewSnapshot['lanes'] = lanes.map(lane => ({
        id: lane.id,
        label: lane.label,
        count: lane.items.length,
        items: lane.items,
    }))

    return {
        overview: {
            waitingPickupCount: laneMap.get('WAITING_LOCAL_PICKUP')?.items.length ?? 0,
            activeCount: laneMap.get('ACTIVE')?.items.length ?? 0,
            blockedCount: laneMap.get('BLOCKED')?.items.length ?? 0,
            completedTodayCount: laneMap.get('COMPLETED')?.items.filter(item => {
                const finishedAt = typeof item.finishedAt === 'string' ? new Date(item.finishedAt) : null
                return finishedAt && !Number.isNaN(finishedAt.getTime()) && finishedAt.getTime() >= todayStart.getTime()
            }).length ?? 0,
            trackedTaskCount: laneList.reduce((total, lane) => total + lane.count, 0),
        },
        employeeStats: Array.from(employeeStats.values())
            .sort((left, right) =>
                right.activeCount - left.activeCount
                || right.completedTodayCount - left.completedTodayCount
                || left.employeeName.localeCompare(right.employeeName, 'zh-CN')
            ),
        lanes: laneList,
    }
}

function resolveWorkspaceExecutionLane(
    executionState: string | null | undefined,
    runStatus: string | null | undefined
): WorkspaceExecutionLaneId | null {
    if (runStatus === 'CANCELED') {
        return 'CANCELED'
    }

    switch (executionState) {
        case 'WAITING_LOCAL_PICKUP':
            return 'WAITING_LOCAL_PICKUP'
        case 'PICKED_UP':
        case 'NEED_MORE_WORK':
            return 'ACTIVE'
        case 'BLOCKED':
            return 'BLOCKED'
        case 'PENDING_REVIEW':
        case 'COMPLETED':
            return 'COMPLETED'
        case 'FAILED':
            return 'FAILED'
        default:
            return null
    }
}

async function loadTaskRuntimeContext(
    taskId: string,
    permission: 'READ' | 'UPDATE',
    messages: TaskRuntimeContextMessages,
    actor?: {
        userId?: string | null
        userName?: string | null
    }
): Promise<{ ok: true; task: TaskRuntimeContext; userId: string; userName: string } | { ok: false; message: string }> {
    try {
        const actorUserId = actor?.userId?.trim() || null
        const actorUserName = actor?.userName ?? null
        const session = actorUserId ? null : await auth()
        const effectiveUserId = actorUserId ?? session?.user?.id ?? null
        const effectiveUserName = actorUserId
            ? (actorUserName || '')
            : (session?.user?.name || '')

        if (!effectiveUserId) {
            return { ok: false, message: '请先登录' }
        }

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                id: true,
                title: true,
                description: true,
                status: true,
                deletedAt: true,
                workspaceId: true,
                projectId: true,
                creatorId: true,
                assigneeId: true,
                assignees: { select: { userId: true } },
                assignedAiEmployeeId: true,
                runtimeProfileOverrideId: true,
                permissionPreset: true,
                lastRunId: true,
                executionSummary: true,
                executionState: true,
                executionBlockerCode: true,
                latestOutcomeStatus: true,
                targetRepositoryId: true,
            },
        })

        if (!task) {
            return { ok: false, message: '任务不存在' }
        }

        if (task.deletedAt || task.status === 'DELETED') {
            return { ok: false, message: messages.deletedTask }
        }

        if (task.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: task.projectId },
                select: { status: true, deletedAt: true },
            })

            if (!project || project.deletedAt || project.status === 'DELETED') {
                return { ok: false, message: messages.deletedProject }
            }
        }

        const hasPermission = await checkTaskPermission(effectiveUserId, task, permission)
        if (!hasPermission) {
            return { ok: false, message: messages.permissionDenied }
        }

        return {
            ok: true,
            task,
            userId: effectiveUserId,
            userName: effectiveUserName,
        }
    } catch (error) {
        console.error('Load task runtime context error:', error)
        return {
            ok: false,
            message: error instanceof Error ? error.message : messages.genericFailure,
        }
    }
}

export async function getTaskExecutionConfigOptions(taskId: string) {
    const context = await loadTaskRuntimeContext(taskId, 'READ', {
        deletedTask: '任务已删除，无法读取执行配置',
        deletedProject: '项目已删除，无法读取执行配置',
        permissionDenied: '没有权限查看该任务的 AI 执行配置',
        genericFailure: '读取任务执行配置失败',
    })
    if (!context.ok) {
        return { success: false, message: context.message }
    }

    const { task } = context
    const taskPermissionPreset = isPermissionPreset(task.permissionPreset) ? task.permissionPreset : null
    const [aiEmployees, runtimeProfiles] = await Promise.all([
        prisma.aiEmployee.findMany({
            where: {
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
            },
            select: {
                id: true,
                code: true,
                name: true,
                defaultRuntimeProfileId: true,
            },
            orderBy: [
                { name: 'asc' },
                { code: 'asc' },
            ],
        }),
        prisma.runtimeProfile.findMany({
            where: {
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                id: true,
                code: true,
                name: true,
                adapterType: true,
                localCodingDriver: true,
                dispatchMode: true,
                permissionPreset: true,
            },
            orderBy: [
                { name: 'asc' },
                { code: 'asc' },
            ],
        }),
    ])

    const currentEmployee = aiEmployees.find(employee => employee.id === task.assignedAiEmployeeId)
    const effectiveRuntimeProfileId = task.runtimeProfileOverrideId ?? currentEmployee?.defaultRuntimeProfileId ?? null
    const effectiveRuntimeProfile = runtimeProfiles.find(profile => profile.id === effectiveRuntimeProfileId)
    const effectivePermissionPreset = resolveEffectivePermissionPreset(
        taskPermissionPreset,
        effectiveRuntimeProfile?.permissionPreset ?? null
    )

    return {
        success: true,
        currentConfig: {
            assignedAiEmployeeId: task.assignedAiEmployeeId,
            runtimeProfileOverrideId: task.runtimeProfileOverrideId,
            permissionPreset: taskPermissionPreset,
            effectiveRuntimeProfileId,
            effectivePermissionPreset,
        },
        aiEmployees,
        runtimeProfiles,
    }
}

export async function getWorkspaceAiConfigurationOverview(workspaceId: string) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'TASK', 'READ')
        if (!hasPermission) {
            return { success: false, message: '没有权限查看该团队的 AI 配置' }
        }

        await ensureWorkspaceDefaultAiEmployees({
            workspaceId,
            createdById: session.user.id,
        })

        const [aiEmployees, runtimeProfiles, localAccessTokens, localRuntimeWorkers] = await Promise.all([
            prisma.aiEmployee.findMany({
                where: {
                    workspaceId,
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    roleTitle: true,
                    description: true,
                    status: true,
                    defaultRuntimeProfileId: true,
                    maxConcurrency: true,
                    updatedAt: true,
                },
                orderBy: [
                    { status: 'asc' },
                    { name: 'asc' },
                    { code: 'asc' },
                ],
            }),
            prisma.runtimeProfile.findMany({
                where: {
                    workspaceId,
                    status: 'ACTIVE',
                    usageType: 'EXECUTION',
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    adapterType: true,
                    localCodingDriver: true,
                    dispatchMode: true,
                    readinessMode: true,
                    permissionPreset: true,
                    updatedAt: true,
                },
                orderBy: [
                    { name: 'asc' },
                    { code: 'asc' },
                ],
            }),
            prisma.localAccessToken.findMany({
                where: {
                    workspaceId,
                },
                select: {
                    id: true,
                    status: true,
                    expiresAt: true,
                },
                orderBy: [
                    { createdAt: 'desc' },
                ],
            }),
            listWorkspaceLocalRuntimeWorkers(workspaceId),
        ])

        const runtimeProfileMap = new Map(
            runtimeProfiles.map((profile) => [profile.id, profile])
        )
        const defaultRdEngineer = aiEmployees.find(employee => isDefaultWorkspaceRdEngineerCode(employee.code)) ?? null
        const canUpdateSettings = defaultRdEngineer
            && !defaultRdEngineer.defaultRuntimeProfileId
            && runtimeProfiles.length === 1
            ? await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
            : false
        const shouldAutoBindRdEngineerProfile = Boolean(
            defaultRdEngineer
            && defaultRdEngineer.status === 'ACTIVE'
            && !defaultRdEngineer.defaultRuntimeProfileId
            && runtimeProfiles.length === 1
            && canUpdateSettings
        )
        const autoBoundRuntimeProfileId = shouldAutoBindRdEngineerProfile ? runtimeProfiles[0]?.id ?? null : null

        if (shouldAutoBindRdEngineerProfile && autoBoundRuntimeProfileId && defaultRdEngineer) {
            await prisma.aiEmployee.update({
                where: {
                    id: defaultRdEngineer.id,
                },
                data: {
                    defaultRuntimeProfileId: autoBoundRuntimeProfileId,
                },
            })
            defaultRdEngineer.defaultRuntimeProfileId = autoBoundRuntimeProfileId
        }

        const expiringThreshold = new Date()
        expiringThreshold.setDate(expiringThreshold.getDate() + 7)

        return {
            success: true,
            summary: {
                activeEmployeeCount: aiEmployees.filter(employee => employee.status === 'ACTIVE').length,
                inactiveEmployeeCount: aiEmployees.filter(employee => employee.status !== 'ACTIVE').length,
                activeRuntimeProfileCount: runtimeProfiles.length,
                manualMcpProfileCount: runtimeProfiles.filter(profile => profile.dispatchMode === 'USER_MANUAL_MCP').length,
                employeesWithoutDefaultProfileCount: aiEmployees.filter(employee =>
                    employee.status === 'ACTIVE'
                    && isDefaultWorkspaceRdEngineerCode(employee.code)
                    && !employee.defaultRuntimeProfileId
                ).length,
                activeLocalAccessTokenCount: localAccessTokens.filter(token => token.status === 'ACTIVE').length,
                expiringLocalAccessTokenCount: localAccessTokens.filter(token =>
                    token.status === 'ACTIVE'
                    && token.expiresAt
                    && token.expiresAt.getTime() > Date.now()
                    && token.expiresAt <= expiringThreshold
                ).length,
                onlineWorkerCount: localRuntimeWorkers.summary.onlineWorkerCount,
                busyWorkerCount: localRuntimeWorkers.summary.busyWorkerCount,
                errorWorkerCount: localRuntimeWorkers.summary.errorWorkerCount,
                offlineWorkerCount: localRuntimeWorkers.summary.offlineWorkerCount,
            },
            aiEmployees: aiEmployees.map(employee => ({
                id: employee.id,
                code: employee.code,
                name: employee.name,
                roleTitle: employee.roleTitle,
                description: employee.description,
                status: employee.status,
                isCore: isDefaultWorkspaceAiEmployeeCode(employee.code),
                isDefaultRdEngineer: isDefaultWorkspaceRdEngineerCode(employee.code),
                maxConcurrency: employee.maxConcurrency,
                defaultRuntimeProfileId: employee.defaultRuntimeProfileId,
                defaultRuntimeProfileName: employee.defaultRuntimeProfileId
                    ? runtimeProfileMap.get(employee.defaultRuntimeProfileId)?.name ?? null
                    : null,
                updatedAt: serializeDateTime(employee.updatedAt),
            })),
            runtimeProfiles: runtimeProfiles.map(profile => ({
                id: profile.id,
                code: profile.code,
                name: profile.name,
                adapterType: profile.adapterType,
                localCodingDriver: profile.localCodingDriver,
                dispatchMode: profile.dispatchMode,
                readinessMode: profile.readinessMode,
                permissionPreset: profile.permissionPreset,
                updatedAt: serializeDateTime(profile.updatedAt),
            })),
            localRuntimeWorkers: localRuntimeWorkers.items,
        }
    } catch (error) {
        console.error('Get workspace ai configuration overview error:', error)
        return {
            success: false,
            message: getWorkspaceAiConfigurationOverviewErrorMessage(error),
        }
    }
}

export async function pauseWorkspaceWorker(
    workspaceId: string,
    workerId: string,
    input?: {
        reason?: string | null
        effectiveMode?: 'NO_NEW_PICKUPS' | 'IMMEDIATE_PAUSE'
    }
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 Worker 状态' }
        }

        const result = await pauseWorker(session.user.id, workerId, {
            reason: input?.reason ?? undefined,
            effectiveMode: input?.effectiveMode ?? 'NO_NEW_PICKUPS',
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            workerId: result.workerId,
            controlState: result.controlState,
            policyRevision: result.policyRevision,
            effectiveAt: result.effectiveAt,
            message: 'Worker 已暂停',
        }
    } catch (error) {
        console.error('Pause workspace worker error:', error)
        return {
            success: false,
            message: getWorkspaceWorkerMutationErrorMessage(error),
        }
    }
}

export async function resumeWorkspaceWorker(workspaceId: string, workerId: string) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 Worker 状态' }
        }

        const result = await resumeWorker(session.user.id, workerId)

        revalidatePath('/dashboard')

        return {
            success: true,
            workerId: result.workerId,
            controlState: result.controlState,
            policyRevision: result.policyRevision,
            effectiveAt: result.effectiveAt,
            message: 'Worker 已恢复运行',
        }
    } catch (error) {
        console.error('Resume workspace worker error:', error)
        return {
            success: false,
            message: getWorkspaceWorkerMutationErrorMessage(error),
        }
    }
}

export async function drainWorkspaceWorker(
    workspaceId: string,
    workerId: string,
    input?: {
        reason?: string | null
    }
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 Worker 状态' }
        }

        const result = await drainWorker(session.user.id, workerId, {
            reason: input?.reason ?? undefined,
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            workerId: result.workerId,
            controlState: result.controlState,
            policyRevision: result.policyRevision,
            effectiveAt: result.effectiveAt,
            message: 'Worker 已进入排空状态',
        }
    } catch (error) {
        console.error('Drain workspace worker error:', error)
        return {
            success: false,
            message: getWorkspaceWorkerMutationErrorMessage(error),
        }
    }
}

export async function createWorkspaceAiEmployee(
    workspaceId: string,
    input: {
        code: string
        name: string
        roleTitle: string
        description?: string | null
        maxConcurrency?: number
    }
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 AI 配置' }
        }

        const employee = await createWorkspaceAiEmployeeRecord({
            workspaceId,
            code: input.code,
            name: input.name,
            roleTitle: input.roleTitle,
            description: input.description ?? null,
            maxConcurrency: input.maxConcurrency ?? 1,
            createdById: session.user.id,
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            employee,
            message: '智能成员已创建',
        }
    } catch (error) {
        console.error('Create workspace ai employee error:', error)
        return {
            success: false,
            message: getWorkspaceAiEmployeeMutationErrorMessage(error),
        }
    }
}

export async function ensureWorkspaceCoreAiEmployees(workspaceId: string) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 AI 配置' }
        }

        const result = await ensureWorkspaceDefaultAiEmployees({
            workspaceId,
            createdById: session.user.id,
        })

        revalidatePath('/dashboard')

        const changedCount = result.createdCount + result.reactivatedCount
        return {
            success: true,
            summary: {
                createdCount: result.createdCount,
                reactivatedCount: result.reactivatedCount,
                unchangedCount: result.unchangedCount,
                updatedCount: result.updatedCount,
            },
            message: result.updatedCount > 0
                ? `已同步 ${result.updatedCount} 名默认智能成员名称`
                : changedCount > 0
                ? `已补齐 ${changedCount} 名默认智能成员`
                : '默认智能成员已经齐备',
        }
    } catch (error) {
        console.error('Ensure workspace core ai employees error:', error)
        return {
            success: false,
            message: getWorkspaceAiEmployeeMutationErrorMessage(error),
        }
    }
}

export async function updateWorkspaceAiEmployee(
    workspaceId: string,
    employeeId: string,
    input: {
        name: string
        roleTitle: string
        description?: string | null
        maxConcurrency?: number
    }
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 AI 配置' }
        }

        const employee = await updateWorkspaceAiEmployeeRecord({
            workspaceId,
            employeeId,
            name: input.name,
            roleTitle: input.roleTitle,
            description: input.description ?? null,
            maxConcurrency: input.maxConcurrency ?? 1,
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            employee,
            message: '智能成员资料已更新',
        }
    } catch (error) {
        console.error('Update workspace ai employee error:', error)
        return {
            success: false,
            message: getWorkspaceAiEmployeeMutationErrorMessage(error),
        }
    }
}

export async function updateWorkspaceAiEmployeeDefaultRuntimeProfile(
    workspaceId: string,
    employeeId: string,
    runtimeProfileId: string | null
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 AI 配置' }
        }

        const binding = await updateWorkspaceAiEmployeeDefaultRuntimeProfileBinding({
            workspaceId,
            employeeId,
            runtimeProfileId,
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            binding,
            message: binding.defaultRuntimeProfileId
                ? '已更新默认运行方式'
                : '已清除默认运行方式',
        }
    } catch (error) {
        console.error('Update workspace ai employee default runtime profile error:', error)
        return {
            success: false,
            message: getWorkspaceAiEmployeeMutationErrorMessage(error),
        }
    }
}

export async function updateWorkspaceAiEmployeeStatus(
    workspaceId: string,
    employeeId: string,
    status: 'ACTIVE' | 'INACTIVE'
) {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'SETTINGS', 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该团队的 AI 配置' }
        }

        const result = await updateWorkspaceAiEmployeeStatusRecord({
            workspaceId,
            employeeId,
            status,
        })

        revalidatePath('/dashboard')

        return {
            success: true,
            employeeId: result.employeeId,
            status: result.status,
            message: result.status === 'ACTIVE' ? '智能成员已启用' : '智能成员已停用',
        }
    } catch (error) {
        console.error('Update workspace ai employee status error:', error)
        return {
            success: false,
            message: getWorkspaceAiEmployeeMutationErrorMessage(error),
        }
    }
}

export async function updateTaskExecutionConfig(
    taskId: string,
    input: {
        assignedAiEmployeeId: string | null
        runtimeProfileOverrideId: string | null
        permissionPreset: string | null
    }
) {
    const context = await loadTaskRuntimeContext(taskId, 'UPDATE', {
        deletedTask: '任务已删除，无法操作执行配置',
        deletedProject: '项目已删除，无法操作执行配置',
        permissionDenied: '没有权限修改该任务的 AI 执行配置',
        genericFailure: '读取任务执行配置失败',
    })
    if (!context.ok) {
        return { success: false, message: context.message }
    }

    const { task } = context
    const normalizedEmployeeId = input.assignedAiEmployeeId || null
    const normalizedRuntimeProfileId = input.runtimeProfileOverrideId || null
    const normalizedPermissionPreset = input.permissionPreset || null

    let employeeDefaultRuntimeProfileId: string | null = null
    let effectiveRuntimeProfilePermissionPreset: string | null = null

    if (normalizedPermissionPreset && !isPermissionPreset(normalizedPermissionPreset)) {
        return { success: false, message: '所选权限方案不存在或不可用' }
    }

    if (normalizedEmployeeId) {
        const employee = await prisma.aiEmployee.findFirst({
            where: {
                id: normalizedEmployeeId,
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
            },
            select: {
                id: true,
                defaultRuntimeProfileId: true,
            },
        })

        if (!employee) {
            return { success: false, message: '所选智能成员不存在或不可用' }
        }

        employeeDefaultRuntimeProfileId = employee.defaultRuntimeProfileId
    }

    if (normalizedRuntimeProfileId) {
        const runtimeProfile = await prisma.runtimeProfile.findFirst({
            where: {
                id: normalizedRuntimeProfileId,
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                id: true,
                permissionPreset: true,
            },
        })

        if (!runtimeProfile) {
            return { success: false, message: '所选 RuntimeProfile 不存在或不可用' }
        }

        effectiveRuntimeProfilePermissionPreset = runtimeProfile.permissionPreset
    } else if (employeeDefaultRuntimeProfileId) {
        const effectiveRuntimeProfile = await prisma.runtimeProfile.findFirst({
            where: {
                id: employeeDefaultRuntimeProfileId,
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                id: true,
                permissionPreset: true,
            },
        })

        effectiveRuntimeProfilePermissionPreset = effectiveRuntimeProfile?.permissionPreset ?? null
    }

    await prisma.task.update({
        where: { id: taskId },
        data: {
            assignedAiEmployeeId: normalizedEmployeeId,
            runtimeProfileOverrideId: normalizedRuntimeProfileId,
            permissionPreset: normalizedPermissionPreset,
        },
    })

    for (const path of buildTaskRevalidationPaths(task)) {
        revalidatePath(path)
    }

    return {
        success: true,
        config: {
            assignedAiEmployeeId: normalizedEmployeeId,
            runtimeProfileOverrideId: normalizedRuntimeProfileId,
            permissionPreset: normalizedPermissionPreset,
            effectiveRuntimeProfileId: normalizedRuntimeProfileId ?? employeeDefaultRuntimeProfileId ?? null,
            effectivePermissionPreset: resolveEffectivePermissionPreset(
                normalizedPermissionPreset,
                effectiveRuntimeProfilePermissionPreset
            ),
        },
    }
}

export async function getTaskExecutionRuntimeSummary(taskId: string) {
    const context = await loadTaskRuntimeContext(taskId, 'READ', {
        deletedTask: '任务已删除，无法读取执行概况',
        deletedProject: '项目已删除，无法读取执行概况',
        permissionDenied: '没有权限查看该任务的 AI 执行概况',
        genericFailure: '读取任务执行概况失败',
    })
    if (!context.ok) {
        return { success: false, message: context.message }
    }

    const { task } = context
    const taskPermissionPreset = isPermissionPreset(task.permissionPreset) ? task.permissionPreset : null
    const projectedRunSelect = {
        id: true,
        status: true,
        currentStage: true,
        currentAttemptId: true,
        currentAttemptNo: true,
        blockerCode: true,
        blockerSummary: true,
        summary: true,
        latestCompletionDecision: true,
        latestOutcomeStatus: true,
        deliveryStatus: true,
        createdAt: true,
        updatedAt: true,
        startedAt: true,
        finishedAt: true,
    } as const

    const effectiveRuntimeProfileIdPromise = task.runtimeProfileOverrideId
        ? Promise.resolve(task.runtimeProfileOverrideId)
        : task.assignedAiEmployeeId
            ? prisma.aiEmployee.findFirst({
                where: {
                    id: task.assignedAiEmployeeId,
                    workspaceId: task.workspaceId,
                    status: 'ACTIVE',
                },
                select: {
                    defaultRuntimeProfileId: true,
                },
            }).then(employee => employee?.defaultRuntimeProfileId ?? null)
            : Promise.resolve(null)

    const [
        currentRunRecord,
        recentRunRecords,
        effectiveRuntimeProfileId,
        activePacket,
        openAskHumanRequests,
        projectRoutingContext,
        repositoryRoutingContext,
        repositoryBindingRoutingContext,
        executionThreadRecords,
        projectManagerActionLogs,
    ] = await Promise.all([
        task.lastRunId
            ? prisma.agentRun.findFirst({
                where: {
                    id: task.lastRunId,
                    taskId: task.id,
                    workspaceId: task.workspaceId,
                },
                select: projectedRunSelect,
            })
            : Promise.resolve(null),
        prisma.agentRun.findMany({
            where: {
                taskId: task.id,
                workspaceId: task.workspaceId,
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 5,
            select: projectedRunSelect,
        }),
        effectiveRuntimeProfileIdPromise,
        getActiveExecutionReadyTaskPacketSummary(task.id),
        listOpenTaskAskHumanRequests(task.id),
        task.projectId
            ? prisma.project.findFirst({
                where: {
                    id: task.projectId,
                    workspaceId: task.workspaceId,
                    deletedAt: null,
                    status: { not: 'DELETED' },
                },
                select: {
                    id: true,
                    name: true,
                },
            })
            : Promise.resolve(null),
        task.targetRepositoryId
            ? prisma.repository.findFirst({
                where: {
                    id: task.targetRepositoryId,
                    workspaceId: task.workspaceId,
                },
                select: {
                    id: true,
                    name: true,
                    repositoryPathHint: true,
                },
            })
            : Promise.resolve(null),
        task.projectId && task.targetRepositoryId
            ? prisma.projectRepositoryBinding.findFirst({
                where: {
                    workspaceId: task.workspaceId,
                    projectId: task.projectId,
                    repositoryId: task.targetRepositoryId,
                    status: 'ACTIVE',
                },
                select: {
                    workingDirectoryHint: true,
                },
            })
            : Promise.resolve(null),
        prisma.executionThread.findMany({
            where: {
                workspaceId: task.workspaceId,
                taskId: task.id,
            },
            orderBy: [
                { updatedAt: 'desc' },
            ],
            take: 1,
            select: {
                taskId: true,
                status: true,
                lastRuntimeEngine: true,
                lastRuntimeSessionRef: true,
                lastRuntimeLogicalSessionId: true,
                lastRuntimeSessionResumable: true,
                lastRuntimeResumeTokenPresent: true,
                updatedAt: true,
            },
        }),
        listRecentProjectManagerActionLogs({
            workspaceId: task.workspaceId,
            projectId: task.projectId,
            limit: 30,
        }),
    ])

    const mapProjectedRun = (run: NonNullable<typeof currentRunRecord>) => ({
        id: run.id,
        status: run.status,
        currentStage: run.currentStage,
        currentAttemptNo: run.currentAttemptNo,
        blockerCode: run.blockerCode,
        blockerSummary: run.blockerSummary,
        summary: run.summary,
        latestCompletionDecision: run.latestCompletionDecision,
        latestOutcomeStatus: run.latestOutcomeStatus,
        deliveryStatus: run.deliveryStatus,
        createdAt: serializeDateTime(run.createdAt),
        updatedAt: serializeDateTime(run.updatedAt),
        startedAt: serializeDateTime(run.startedAt),
        finishedAt: serializeDateTime(run.finishedAt),
    })

    const effectiveRuntimeProfile = effectiveRuntimeProfileId
        ? await prisma.runtimeProfile.findFirst({
            where: {
                id: effectiveRuntimeProfileId,
                workspaceId: task.workspaceId,
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                permissionPreset: true,
            },
        })
        : null
    const effectivePermissionPreset = resolveEffectivePermissionPreset(
        taskPermissionPreset,
        effectiveRuntimeProfile?.permissionPreset ?? null
    )

    const currentRunSource = currentRunRecord ?? recentRunRecords[0] ?? null
    const recentRuns = recentRunRecords.map(mapProjectedRun)
    const dedupedRecentRuns =
        currentRunSource && !recentRuns.some(run => run.id === currentRunSource.id)
            ? [mapProjectedRun(currentRunSource), ...recentRuns].slice(0, 5)
            : recentRuns
    const currentExecutionThread = executionThreadRecords[0] ?? null
    const currentAttempt = currentRunSource?.currentAttemptId
        ? await prisma.runAttempt.findFirst({
            where: {
                id: currentRunSource.currentAttemptId,
                runId: currentRunSource.id,
            },
            select: {
                id: true,
                runtimeSessionRef: true,
                hostExecutionRef: true,
                localCodingDriver: true,
                runtimeLogicalSessionId: true,
                runtimeSessionResumable: true,
                runtimeResumeTokenPresent: true,
            },
        })
        : null
    const currentEventBatches = currentAttempt
        ? await prisma.runEventBatch.findMany({
            where: {
                attemptId: currentAttempt.id,
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 12,
            select: {
                payload: true,
            },
        })
        : []
    const latestRuntimeBlockerFact = extractLatestRuntimeBlockerFact(currentEventBatches)
    const currentRun = currentRunSource
        ? {
            ...mapProjectedRun(currentRunSource),
            currentAttemptId: currentRunSource.currentAttemptId ?? null,
            runtimeSessionRef: currentAttempt?.runtimeSessionRef ?? currentExecutionThread?.lastRuntimeSessionRef ?? null,
            hostExecutionRef: currentAttempt?.hostExecutionRef ?? null,
            runtimeEngine: currentAttempt?.localCodingDriver ?? currentExecutionThread?.lastRuntimeEngine ?? null,
            logicalSessionId: currentAttempt?.runtimeLogicalSessionId ?? currentExecutionThread?.lastRuntimeLogicalSessionId ?? null,
            runtimeSessionResumable: currentAttempt?.runtimeSessionResumable ?? currentExecutionThread?.lastRuntimeSessionResumable ?? null,
            resumeTokenPresent: currentAttempt?.runtimeResumeTokenPresent ?? currentExecutionThread?.lastRuntimeResumeTokenPresent ?? null,
        }
        : null
    const currentPreflightCheckRecords = currentAttempt
        ? await prisma.runPreflightCheck.findMany({
            where: {
                attemptId: currentAttempt.id,
            },
            orderBy: [
                { createdAt: 'asc' },
            ],
            take: 8,
            select: {
                type: true,
                title: true,
                message: true,
                severity: true,
                status: true,
                requirementPayload: true,
            },
        })
        : []
    const currentPreflightChecks = currentPreflightCheckRecords.map(check => {
        const blocker = resolveRuntimeBlockerDetails(check.type, {
            message: check.message,
            requirementPayload: check.requirementPayload,
        })

        return {
            code: check.type,
            title: blocker?.title ?? check.title,
            message: check.message,
            status: check.status,
            severity: blocker?.severity ?? check.severity ?? null,
            description: blocker?.description ?? null,
            recommendedAction: blocker?.recommendedAction ?? null,
        }
    })
    const primaryBlockedPreflightCheckRecord = currentPreflightCheckRecords.find(check => check.status === 'BLOCKED') ?? null
    const primaryBlockedPreflightCheck = currentPreflightChecks.find(check => check.status === 'BLOCKED') ?? null
    const blockerDetails = resolveRuntimeBlockerDetails(
        currentRun?.blockerCode ?? task.executionBlockerCode ?? primaryBlockedPreflightCheck?.code ?? null,
        {
            message: latestRuntimeBlockerFact?.summary
                ?? currentRun?.blockerSummary
                ?? task.executionSummary
                ?? primaryBlockedPreflightCheck?.message
                ?? null,
            requirementPayload:
                latestRuntimeBlockerFact?.details
                ?? (primaryBlockedPreflightCheck
                    ? {
                        title: primaryBlockedPreflightCheck.title,
                        description: primaryBlockedPreflightCheck.description,
                        recommendedAction: primaryBlockedPreflightCheck.recommendedAction,
                        severity: primaryBlockedPreflightCheck.severity,
                    }
                    : null),
        }
    )
    const localExecutionRouting = buildLocalExecutionRoutingSummary({
        task,
        activePacket,
        project: projectRoutingContext,
        repository: repositoryRoutingContext,
        repositoryBinding: repositoryBindingRoutingContext,
        blockerDetails: latestRuntimeBlockerFact?.details,
        preflightRequirementPayload: primaryBlockedPreflightCheckRecord?.requirementPayload,
    })
    const currentArtifacts = currentRun
        ? await prisma.agentRunArtifact.findMany({
            where: {
                runId: currentRun.id,
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 6,
            select: {
                id: true,
                runId: true,
                attemptId: true,
                type: true,
                title: true,
                content: true,
                metadata: true,
                createdAt: true,
            },
        }).then(artifacts => artifacts.map(artifact => ({
            id: artifact.id,
            runId: artifact.runId,
            attemptId: artifact.attemptId,
            type: artifact.type,
            title: artifact.title ?? artifact.type,
            uri: readArtifactUri(artifact.metadata),
            inlineSummary: buildArtifactInlineSummary(artifact.type, artifact.content),
            createdAt: serializeDateTime(artifact.createdAt),
        })))
        : []
    const latestRecoveryAction = buildLatestTaskRuntimeRecoveryAction({
        taskId: task.id,
        openAskHumanRequests,
        projectManagerActionLogs,
    })

    return {
        success: true,
        summary: {
            taskProjection: {
                lastRunId: task.lastRunId,
                executionState: task.executionState,
                executionSummary: task.executionSummary,
                executionBlockerCode: task.executionBlockerCode,
                latestOutcomeStatus: task.latestOutcomeStatus,
            },
            activePacket,
            openAskHumanRequests,
            currentRun,
            recentRuns: dedupedRecentRuns,
            currentArtifacts,
            currentPreflightChecks,
            latestRecoveryAction,
            blockerDetails,
            localExecutionRouting,
            effectivePermissionPreset,
        },
    }
}

export async function getWorkspaceExecutionOverview(workspaceId: string): Promise<WorkspaceExecutionOverviewResult> {
    if (!optionalFeaturesEnabled) {
        return { success: false as const, message: '此功能已在 StartNoow 停用' }
    }

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkWorkspacePermission(session.user.id, workspaceId, 'TASK', 'READ')
        if (!hasPermission) {
            return { success: false, message: '没有权限查看该团队的 AI 执行概况' }
        }

        const tasks = await prisma.task.findMany({
            where: {
                workspaceId,
                deletedAt: null,
                parentId: null,
                AND: [
                    {
                        OR: [
                            { executionState: { not: null } },
                            { lastRunId: { not: null } },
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
            orderBy: [
                { updatedAt: 'desc' },
            ],
            select: {
                id: true,
                title: true,
                updatedAt: true,
                projectId: true,
                project: {
                    select: {
                        id: true,
                        name: true,
                        color: true,
                    },
                },
                assignedAiEmployeeId: true,
                targetRepositoryId: true,
                executionState: true,
                executionSummary: true,
                executionBlockerCode: true,
                latestOutcomeStatus: true,
                lastRunId: true,
            },
        })

        const runIds = [...new Set(tasks.map(task => task.lastRunId).filter((value): value is string => Boolean(value)))]
        const taskIds = tasks.map(task => task.id)
        const repositoryIds = [...new Set(tasks.map(task => task.targetRepositoryId).filter((value): value is string => Boolean(value)))]
        const [runs, workspaceEmployees, repositories, executionThreads] = await Promise.all([
            runIds.length > 0
                ? prisma.agentRun.findMany({
                    where: {
                        id: { in: runIds },
                    },
                    select: {
                        id: true,
                        status: true,
                        currentStage: true,
                        currentAttemptNo: true,
                        summary: true,
                        blockerSummary: true,
                        latestOutcomeStatus: true,
                        updatedAt: true,
                        finishedAt: true,
                    },
                })
                : Promise.resolve([]),
            prisma.aiEmployee.findMany({
                where: {
                    workspaceId,
                    status: 'ACTIVE',
                },
                select: {
                    id: true,
                    name: true,
                    code: true,
                },
                orderBy: [
                    { name: 'asc' },
                    { code: 'asc' },
                ],
            }),
            repositoryIds.length > 0
                ? prisma.repository.findMany({
                    where: {
                        workspaceId,
                        id: { in: repositoryIds },
                    },
                    select: {
                        id: true,
                        name: true,
                        provider: true,
                    },
                })
                : Promise.resolve([]),
            taskIds.length > 0
                ? prisma.executionThread.findMany({
                    where: {
                        workspaceId,
                        taskId: { in: taskIds },
                    },
                    orderBy: [
                        { updatedAt: 'desc' },
                    ],
                    select: {
                        taskId: true,
                        status: true,
                        lastRuntimeEngine: true,
                        lastRuntimeSessionRef: true,
                        lastRuntimeLogicalSessionId: true,
                        lastRuntimeSessionResumable: true,
                        lastRuntimeResumeTokenPresent: true,
                        updatedAt: true,
                    },
                })
                : Promise.resolve([]),
        ])

        return {
            success: true,
            ...buildExecutionOverviewSnapshot(tasks, runs, workspaceEmployees, repositories, executionThreads),
        }
    } catch (error) {
        console.error('Get workspace execution overview error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '读取团队 AI 执行概况失败',
        }
    }
}

export async function getProjectExecutionOverview(projectId: string): Promise<ProjectExecutionOverviewResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
                id: true,
                name: true,
                color: true,
                workspaceId: true,
                status: true,
                deletedAt: true,
            },
        })

        if (!project || project.deletedAt || project.status === 'DELETED') {
            return { success: false, message: '项目不存在或已删除，无法读取 AI 执行概况' }
        }

        const hasPermission = await checkProjectPermission(session.user.id, projectId, 'TASK', 'READ')
        if (!hasPermission) {
            return { success: false, message: '没有权限查看该项目的 AI 执行概况' }
        }

        const tasks = await prisma.task.findMany({
            where: {
                workspaceId: project.workspaceId,
                projectId,
                deletedAt: null,
                parentId: null,
                OR: [
                    { executionState: { not: null } },
                    { lastRunId: { not: null } },
                ],
            },
            orderBy: [
                { updatedAt: 'desc' },
            ],
            select: {
                id: true,
                title: true,
                updatedAt: true,
                projectId: true,
                project: {
                    select: {
                        id: true,
                        name: true,
                        color: true,
                    },
                },
                assignedAiEmployeeId: true,
                targetRepositoryId: true,
                executionState: true,
                executionSummary: true,
                executionBlockerCode: true,
                latestOutcomeStatus: true,
                lastRunId: true,
            },
        })

        const runIds = [...new Set(tasks.map(task => task.lastRunId).filter((value): value is string => Boolean(value)))]
        const taskIds = tasks.map(task => task.id)
        const repositoryIds = [...new Set(tasks.map(task => task.targetRepositoryId).filter((value): value is string => Boolean(value)))]
        const [runs, projectEmployees, repositoryBindings, executionThreads] = await Promise.all([
            runIds.length > 0
                ? prisma.agentRun.findMany({
                    where: {
                        id: { in: runIds },
                    },
                    select: {
                        id: true,
                        status: true,
                        currentStage: true,
                        currentAttemptNo: true,
                        summary: true,
                        blockerSummary: true,
                        latestOutcomeStatus: true,
                        updatedAt: true,
                        finishedAt: true,
                    },
                })
                : Promise.resolve([]),
            prisma.aiEmployee.findMany({
                where: {
                    workspaceId: project.workspaceId,
                    status: 'ACTIVE',
                },
                select: {
                    id: true,
                    name: true,
                    code: true,
                },
                orderBy: [
                    { name: 'asc' },
                    { code: 'asc' },
                ],
            }),
            prisma.projectRepositoryBinding.findMany({
                where: {
                    workspaceId: project.workspaceId,
                    projectId,
                    status: 'ACTIVE',
                },
                orderBy: [
                    { updatedAt: 'desc' },
                ],
                select: {
                    repositoryId: true,
                    defaultBranch: true,
                    status: true,
                    },
                }),
            taskIds.length > 0
                ? prisma.executionThread.findMany({
                    where: {
                        workspaceId: project.workspaceId,
                        taskId: { in: taskIds },
                    },
                    orderBy: [
                        { updatedAt: 'desc' },
                    ],
                    select: {
                        taskId: true,
                        status: true,
                        lastRuntimeEngine: true,
                        lastRuntimeSessionRef: true,
                        lastRuntimeLogicalSessionId: true,
                        lastRuntimeSessionResumable: true,
                        lastRuntimeResumeTokenPresent: true,
                        updatedAt: true,
                    },
                })
                : Promise.resolve([]),
        ])

        const boundRepositoryIds = new Set(repositoryBindings.map(binding => binding.repositoryId))
        for (const repositoryId of repositoryIds) {
            boundRepositoryIds.add(repositoryId)
        }

        const [repositories, repositoryDocumentSyncBindings] = boundRepositoryIds.size > 0
            ? await Promise.all([
                prisma.repository.findMany({
                    where: {
                        id: { in: Array.from(boundRepositoryIds) },
                        workspaceId: project.workspaceId,
                    },
                    select: {
                        id: true,
                        name: true,
                        provider: true,
                        defaultBranch: true,
                        repositoryPathHint: true,
                    },
                }),
                prisma.repositoryDocumentSyncBinding.findMany({
                    where: {
                        workspaceId: project.workspaceId,
                        repositoryId: { in: Array.from(boundRepositoryIds) },
                    },
                    select: {
                        repositoryId: true,
                        status: true,
                        conflictState: true,
                        lastSyncedAt: true,
                    },
                }),
            ])
            : [[], []]

        const runMap = new Map(runs.map(run => [run.id, run] as const))
        const repositoryMap = new Map(repositories.map(repository => [repository.id, repository] as const))
        const bindingMap = new Map(repositoryBindings.map(binding => [binding.repositoryId, binding] as const))
        const docSyncSummaryMap = buildRepositoryDocSyncSummaryMap(repositoryDocumentSyncBindings)
        const snapshot = buildExecutionOverviewSnapshot(
            tasks,
            runs,
            projectEmployees,
            repositories,
            executionThreads
        )
        const repositoryStats = new Map<string, ProjectExecutionRepositoryStat>()

        for (const binding of repositoryBindings) {
            const repository = repositoryMap.get(binding.repositoryId)
            const docSyncSummary = docSyncSummaryMap.get(binding.repositoryId) ?? createEmptyRepositoryDocSyncSummary()
            repositoryStats.set(binding.repositoryId, {
                repositoryId: binding.repositoryId,
                repositoryName: repository?.name ?? '未命名仓库',
                provider: repository?.provider ?? null,
                defaultBranch: binding.defaultBranch ?? repository?.defaultBranch ?? null,
                repositoryPathHint: repository?.repositoryPathHint ?? null,
                bindingStatus: binding.status,
                ...docSyncSummary,
                taskCount: 0,
                waitingPickupCount: 0,
                activeCount: 0,
                blockedCount: 0,
                completedCount: 0,
                failedCount: 0,
                canceledCount: 0,
            })
        }

        for (const task of tasks) {
            const laneId = resolveWorkspaceExecutionLane(
                task.executionState,
                task.lastRunId ? runMap.get(task.lastRunId)?.status : null
            )
            if (!laneId) {
                continue
            }

            const repositoryId = task.targetRepositoryId ?? '__UNBOUND__'
            let stat = repositoryStats.get(repositoryId)
            if (!stat) {
                const repository = task.targetRepositoryId ? repositoryMap.get(task.targetRepositoryId) : null
                const binding = task.targetRepositoryId ? bindingMap.get(task.targetRepositoryId) : null
                const docSyncSummary = task.targetRepositoryId
                    ? docSyncSummaryMap.get(task.targetRepositoryId) ?? createEmptyRepositoryDocSyncSummary()
                    : createEmptyRepositoryDocSyncSummary()
                stat = {
                    repositoryId: task.targetRepositoryId ?? null,
                    repositoryName: repository?.name ?? '未绑定仓库',
                    provider: repository?.provider ?? null,
                    defaultBranch: binding?.defaultBranch ?? repository?.defaultBranch ?? null,
                    repositoryPathHint: repository?.repositoryPathHint ?? null,
                    bindingStatus: binding?.status ?? null,
                    ...docSyncSummary,
                    taskCount: 0,
                    waitingPickupCount: 0,
                    activeCount: 0,
                    blockedCount: 0,
                    completedCount: 0,
                    failedCount: 0,
                    canceledCount: 0,
                }
                repositoryStats.set(repositoryId, stat)
            }

            stat.taskCount += 1

            switch (laneId) {
                case 'WAITING_LOCAL_PICKUP':
                    stat.waitingPickupCount += 1
                    break
                case 'ACTIVE':
                    stat.activeCount += 1
                    break
                case 'BLOCKED':
                    stat.blockedCount += 1
                    break
                case 'COMPLETED':
                    stat.completedCount += 1
                    break
                case 'FAILED':
                    stat.failedCount += 1
                    break
                case 'CANCELED':
                    stat.canceledCount += 1
                    break
            }
        }

        return {
            success: true,
            project: {
                id: project.id,
                name: project.name,
                color: project.color,
            },
            ...snapshot,
            repositoryStats: Array.from(repositoryStats.values())
                .filter(stat => stat.taskCount > 0 || stat.repositoryId !== null)
                .sort((left, right) =>
                    right.taskCount - left.taskCount
                    || right.blockedCount - left.blockedCount
                    || left.repositoryName.localeCompare(right.repositoryName, 'zh-CN')
                ),
        }
    } catch (error) {
        console.error('Get project execution overview error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '读取项目 AI 执行概况失败',
        }
    }
}

export async function startTaskExecutionRun(
    taskId: string,
    options: StartTaskExecutionRunOptions = {}
) {
    try {
        const context = await loadTaskRuntimeContext(taskId, 'UPDATE', {
            deletedTask: '任务已删除，无法启动 AI 执行',
            deletedProject: '项目已删除，无法启动 AI 执行',
            permissionDenied: '没有权限启动该任务的 AI 执行',
            genericFailure: '加载任务执行上下文失败',
        }, {
            userId: options.actorUserId,
            userName: options.actorName,
        })
        if (!context.ok) {
            return { success: false, message: context.message }
        }

        const { task } = context
        const launchResult = await createExecutionRunForTask(task, {
            generationReason: options.generationReason ?? 'TASK_EXECUTION_START',
            triggerType: options.triggerType ?? 'MANUAL_RESTART',
            skillOwnerUserId: context.userId,
            reason: options.reason,
            requestId: options.requestId,
        })
        if (!launchResult.success) {
            return { success: false, message: launchResult.message }
        }

        for (const path of buildTaskRevalidationPaths(task)) {
            revalidatePath(path)
        }

        return {
            success: true,
            run: launchResult.run,
        }
    } catch (error) {
        console.error('Start task execution run error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '启动 AI 执行失败',
        }
    }
}

export async function resolveTaskAskHumanRequest(
    taskId: string,
    requestId: string,
    input: {
        response?: string | null
        selectedOptionValue?: string | null
    }
) {
    const context = await loadTaskRuntimeContext(taskId, 'UPDATE', {
        deletedTask: '任务已删除，无法处理 Ask Human',
        deletedProject: '项目已删除，无法处理 Ask Human',
        permissionDenied: '没有权限处理该任务的 Ask Human',
        genericFailure: '处理 Ask Human 失败',
    })
    if (!context.ok) {
        return { success: false, message: context.message }
    }

    try {
        const response = (input.response ?? '').trim()
        const selectedOptionValue = input.selectedOptionValue?.trim() || null
        if (!response && !selectedOptionValue) {
            return { success: false, message: '请先输入答复或选择一个建议选项' }
        }

        const resolved = await resolveAskHumanRequest({
            requestId,
            taskId,
            resolvedByUserId: context.userId,
            response,
            selectedOptionValue,
        })

        const commentSegments = [
            '已回答 Ask Human 请求。',
            selectedOptionValue ? `选择：${selectedOptionValue}` : null,
            response || null,
        ].filter(Boolean)

        const comment = await prisma.taskComment.create({
            data: {
                taskId,
                authorId: context.userId,
                content: commentSegments.join('\n'),
            },
        })
        await recordTaskActivity(taskId, ACTIVITY_ACTIONS.ASK_HUMAN_RESOLVED)

        const remainingOpenAskHumanRequests = await listOpenTaskAskHumanRequests(taskId)
        let restartedRun: Awaited<ReturnType<typeof createTaskExecutionRun>> | null = null
        let notice: string | null = null
        const changedFields = ['askHumanResolved']

        if (remainingOpenAskHumanRequests.length === 0) {
            const launchResult = await createExecutionRunForTask(context.task, {
                generationReason: 'ASK_HUMAN_RESOLVED',
                triggerType: 'TASK_COMMENT',
                skillOwnerUserId: context.userId,
                reason: 'ASK_HUMAN_RESOLVED',
                requestId,
            })

            if (launchResult.success) {
                restartedRun = launchResult.run
                notice = '已提交 Ask Human 答复，任务已重新进入待执行。'
                changedFields.push('aiExecutionRestarted')
                await recordTaskActivity(taskId, ACTIVITY_ACTIONS.AI_EXECUTION_RESTARTED)
            } else {
                notice = `已提交 Ask Human 答复，但未自动重新派发：${launchResult.message}`
                changedFields.push('aiExecutionRestartFailed')
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.AI_EXECUTION_RESTART_FAILED,
                    undefined,
                    null,
                    launchResult.message
                )
            }
        } else {
            try {
                await ensureActiveExecutionReadyTaskPacket(taskId, {
                    generationReason: 'ASK_HUMAN_RESOLVED',
                })
            } catch (packetError) {
                console.error('Regenerate execution task packet after ask human resolve error:', packetError)
            }

            notice = `已提交 Ask Human 答复，仍有 ${remainingOpenAskHumanRequests.length} 个待确认项。`
        }

        if (context.task.projectId) {
            emitTaskCommentAdded(
                taskId,
                comment.id,
                context.task.projectId,
                context.userId,
                context.userName
            ).catch((error) => {
                console.error('[Realtime] Failed to emit task comment added after ask human resolve:', error)
            })
        }

        emitTaskUpdated(
            taskId,
            context.task.projectId,
            context.task.workspaceId,
            context.userId,
            context.userName,
            changedFields
        ).catch((error) => {
            console.error('[Realtime] Failed to emit task updated after ask human resolve:', error)
        })

        for (const path of buildTaskRevalidationPaths(context.task)) {
            revalidatePath(path)
        }

        return {
            success: true,
            resolved,
            restartedRun,
            remainingOpenAskHumanCount: remainingOpenAskHumanRequests.length,
            notice,
        }
    } catch (error) {
        console.error('Resolve task ask human request error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '处理 Ask Human 失败',
        }
    }
}
