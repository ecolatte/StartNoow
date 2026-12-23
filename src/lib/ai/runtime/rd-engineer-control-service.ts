import { prisma } from '@/lib/prisma'
import {
    buildExecutionReadyTaskPacketUserInstruction,
    extractExecutionReadyTaskPacketBrief,
    resolveExecutionGoalFromTaskPacket,
} from './execution-ready-task-packet-brief'
import {
    ensureActiveExecutionReadyTaskPacket,
    toExecutionReadyTaskPacketContext,
} from './execution-ready-task-packet-service'
import {
    isPermissionPreset,
} from './permission-preset'
import {
    createTaskExecutionRun,
} from './runtime-route-service'
import {
    ensureAskHumanRequest,
    resolveAskHumanRequest,
    summarizeAskHumanRequest,
    type OpenAskHumanRequestSummary,
} from './ask-human-request-service'
import { RuntimeRouteError } from './runtime-errors'
import { assertWorkspaceMatch } from './runtime-access'
import { assertWorkspaceMembership } from './runtime-route-helpers'
import type {
    AskHumanRequestListQuery,
    AskHumanRequestListResponse,
    CreateAskHumanRequest,
    ResolveAskHumanRequestInput,
    ResolveAskHumanRequestResponse,
} from './payload-schemas'
import type { LocalAccessTokenClaims } from './types'

const ASK_HUMAN_SELECT = {
    id: true,
    taskId: true,
    runId: true,
    attemptId: true,
    type: true,
    status: true,
    title: true,
    question: true,
    contextSummary: true,
    impactSummary: true,
    blockerCode: true,
    optionsPayload: true,
    recommendedOptionValue: true,
    createdAt: true,
    updatedAt: true,
} as const

type AskHumanRecord = {
    id: string
    workspaceId: string
    taskId: string
    runId: string | null
    attemptId: string | null
    executionThreadId: string | null
    type: string
    status: string
    title: string
    question: string
    contextSummary: string | null
    impactSummary: string | null
    blockerCode: string | null
    optionsPayload: unknown
    recommendedOptionValue: string | null
    createdAt: Date
    updatedAt: Date
}

type ResolveRestartTaskRecord = {
    id: string
    title: string
    description: string | null
    workspaceId: string
    projectId: string | null
    assignedAiEmployeeId: string | null
    runtimeProfileOverrideId: string | null
    permissionPreset: string | null
}

function normalizeResponse(value: string | null | undefined): string {
    return value?.trim() ?? ''
}

function toPlainText(value: string | null | undefined): string | undefined {
    const normalized = value
        ? value
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        : ''

    return normalized ? normalized : undefined
}

async function restartTaskExecutionAfterAskHumanResolved(
    task: ResolveRestartTaskRecord,
    requestId: string,
    skillOwnerUserId: string
): Promise<{
    restartedRunId: string | null
    restartedAttemptId: string | null
}> {
    if (!task.assignedAiEmployeeId) {
        return {
            restartedRunId: null,
            restartedAttemptId: null,
        }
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
        return {
            restartedRunId: null,
            restartedAttemptId: null,
        }
    }

    const effectiveRuntimeProfileId = task.runtimeProfileOverrideId ?? aiEmployee.defaultRuntimeProfileId
    if (!effectiveRuntimeProfileId) {
        return {
            restartedRunId: null,
            restartedAttemptId: null,
        }
    }

    const activePacket = await ensureActiveExecutionReadyTaskPacket(task.id, {
        generationReason: 'ASK_HUMAN_RESOLVED',
    })
    const packetBrief = extractExecutionReadyTaskPacketBrief({
        executionReadyTaskPacket: toExecutionReadyTaskPacketContext(activePacket),
    })
    const run = await createTaskExecutionRun({
        workspaceId: task.workspaceId,
        projectId: task.projectId ?? undefined,
        taskId: task.id,
        employeeId: task.assignedAiEmployeeId,
        runtimeProfileId: effectiveRuntimeProfileId,
        skillOwnerUserId,
        permissionPreset: isPermissionPreset(task.permissionPreset) ? task.permissionPreset : null,
        triggerType: 'TASK_COMMENT',
        goal: resolveExecutionGoalFromTaskPacket(packetBrief, task.title),
        userInstruction: buildExecutionReadyTaskPacketUserInstruction(packetBrief) ?? toPlainText(task.description),
        reason: 'ASK_HUMAN_RESOLVED',
        requestId,
    })

    return {
        restartedRunId: run.runId,
        restartedAttemptId: run.attemptId,
    }
}

async function listOpenAskHumanRequestsInternal(query: AskHumanRequestListQuery): Promise<AskHumanRequestListResponse> {
    const items = await prisma.askHumanRequest.findMany({
        where: {
            workspaceId: query.workspaceId,
            status: 'OPEN',
            ...(query.taskId ? { taskId: query.taskId } : {}),
            ...(query.executionThreadId ? { executionThreadId: query.executionThreadId } : {}),
        },
        orderBy: [
            { createdAt: 'asc' },
        ],
        select: {
            workspaceId: true,
            executionThreadId: true,
            ...ASK_HUMAN_SELECT,
        },
    }) as AskHumanRecord[]

    return {
        items: items.map(summarizeAskHumanRequest),
    }
}

export async function createAskHumanRequestForLocalToken(
    claims: LocalAccessTokenClaims,
    payload: CreateAskHumanRequest
): Promise<OpenAskHumanRequestSummary> {
    assertWorkspaceMatch(claims, payload.workspaceId)
    return ensureAskHumanRequest(payload)
}

export async function createAskHumanRequestForSessionUser(
    userId: string,
    payload: CreateAskHumanRequest
): Promise<OpenAskHumanRequestSummary> {
    await assertWorkspaceMembership(userId, payload.workspaceId)
    return ensureAskHumanRequest(payload)
}

export async function listOpenAskHumanRequestsForLocalToken(
    claims: LocalAccessTokenClaims,
    query: AskHumanRequestListQuery
): Promise<AskHumanRequestListResponse> {
    assertWorkspaceMatch(claims, query.workspaceId)
    return listOpenAskHumanRequestsInternal(query)
}

export async function listOpenAskHumanRequestsForSessionUser(
    userId: string,
    query: AskHumanRequestListQuery
): Promise<AskHumanRequestListResponse> {
    await assertWorkspaceMembership(userId, query.workspaceId)
    return listOpenAskHumanRequestsInternal(query)
}

export async function resolveAskHumanRequestForSessionUser(
    userId: string,
    requestId: string,
    payload: ResolveAskHumanRequestInput
): Promise<ResolveAskHumanRequestResponse> {
    const response = normalizeResponse(payload.response)
    const selectedOptionValue = payload.selectedOptionValue?.trim() || null

    if (!response && !selectedOptionValue) {
        throw new RuntimeRouteError(400, '请先输入答复或选择一个建议选项')
    }

    const request = await prisma.askHumanRequest.findUnique({
        where: { id: requestId },
        select: {
            id: true,
            workspaceId: true,
            taskId: true,
        },
    })

    if (!request) {
        throw new RuntimeRouteError(404, '未找到待处理的 Ask Human 请求')
    }

    await assertWorkspaceMembership(userId, request.workspaceId)

    const resolved = await resolveAskHumanRequest({
        requestId,
        taskId: payload.taskId,
        resolvedByUserId: userId,
        response,
        selectedOptionValue,
    })

    const remainingOpenAskHumanCount = await prisma.askHumanRequest.count({
        where: {
            taskId: payload.taskId,
            status: 'OPEN',
        },
    })

    let restartedRunId: string | null = null
    let restartedAttemptId: string | null = null

    if (remainingOpenAskHumanCount === 0) {
        const task = await prisma.task.findFirst({
            where: {
                id: payload.taskId,
                workspaceId: request.workspaceId,
                deletedAt: null,
            },
            select: {
                id: true,
                title: true,
                description: true,
                workspaceId: true,
                projectId: true,
                assignedAiEmployeeId: true,
                runtimeProfileOverrideId: true,
                permissionPreset: true,
            },
        })

        if (task) {
            try {
                const restarted = await restartTaskExecutionAfterAskHumanResolved(task, requestId, userId)
                restartedRunId = restarted.restartedRunId
                restartedAttemptId = restarted.restartedAttemptId
            } catch (error) {
                console.error('[AI Runtime] restart execution after ask human resolved failed', error)
            }
        }
    }

    return {
        requestId: resolved.id,
        status: 'RESOLVED',
        resolvedAt: resolved.resolvedAt,
        remainingOpenAskHumanCount,
        restartedRunId,
        restartedAttemptId,
    }
}
