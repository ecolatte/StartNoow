import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import {
    AttemptActionAckResponseSchema,
    type AttemptActionAckResponse,
    CreateTaskExecutionRunResponseSchema,
    type CreateTaskExecutionRunRequest,
    type CreateTaskExecutionRunResponse,
    LocalAccessTokenListResponseSchema,
    type LocalAccessTokenListResponse,
    LocalAccessTokenIssueResponseSchema,
    type LocalAccessTokenIssueRequest,
    type LocalAccessTokenIssueResponse,
    LocalAccessTokenRevokeResponseSchema,
    type LocalAccessTokenRevokeResponse,
    type LeaseMutationResponse,
    type PendingLocalRunsResponse,
    WorkspaceProjectListResponseSchema,
    type WorkspaceProjectListQuery,
    type WorkspaceProjectListResponse,
    type PickupRequest,
    type PickupResponse,
    type RunBundleResponse,
    type RunArtifactsRequest,
    type RunBlockerRequest,
    type RunCompletionRequest,
    type RunEventsRequest,
    type RunPreflightRequest,
    type LeaseReleaseRequest,
    type LeaseRenewRequest,
} from './payload-schemas'
import { manualMcpDispatchService } from './dispatch'
import { CanonicalRuntimeEventMapper, toRunEventBatchInputEvents } from './event-mapper'
import { PrismaPreflightService } from './prisma-preflight-service'
import { PrismaTaskExecutionOrchestrator } from './prisma-task-execution-orchestrator'
import { PrismaRunEventBatchSink } from './prisma-run-event-batch-sink'
import { RuntimeRouteError } from './runtime-errors'
import { assertClientReportableEventTypes } from './runtime-event-taxonomy'
import { stableStringify, toPrismaJsonValue } from './runtime-json'
import {
    buildAskHumanRequestInputFromBlocker,
    ensureAskHumanRequest,
} from './ask-human-request-service'
import { evaluateProjectManagerInterventions } from '@/lib/ai/project-manager/project-manager-intervention-service'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { hashLocalAccessToken } from './runtime-route-helpers'
import {
    assertWorkspaceMatch,
    assertAttemptFactWriteAllowed,
    assertAttemptWriteWindow,
    loadAuthorizedAttemptRecord,
    toAgentRunRef,
    toRunAttemptRef,
} from './runtime-access'
import type { TaskExecutionOrchestrator } from './task-execution-orchestrator'
import type { LocalAccessTokenClaims } from './types'

const DEFAULT_LOCAL_ACCESS_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const DEFAULT_LOCAL_ACCESS_SCOPES = [
    'runtime.pending.read',
    'runtime.attempt.read',
    'runtime.attempt.pickup',
    'runtime.attempt.write',
]

function hasProjectManagerActionLogDelegate(db: unknown): boolean {
    return Boolean((db as { projectManagerActionLog?: unknown }).projectManagerActionLog)
}

async function buildBlockerBatchInput(
    runId: string,
    attemptId: string,
    payload: RunBlockerRequest,
    mapper: CanonicalRuntimeEventMapper
): Promise<Pick<Parameters<PrismaRunEventBatchSink['persist']>[0], 'batchId' | 'source' | 'events'>> {
    const blockerDetails = {
        ...(payload.details ?? {}),
        needsAskHuman: payload.needsAskHuman ?? undefined,
        suggestedAskHumanType: payload.suggestedAskHumanType ?? undefined,
        fallbackRecommendation: payload.fallbackRecommendation ?? undefined,
        askHuman: payload.askHuman ?? undefined,
    }

    return {
        batchId: `client:blocker:${attemptId}:${payload.idempotencyKey}`,
        source: 'runtime-client',
        events: toRunEventBatchInputEvents(
            await mapper.fromBlocker({
                runId,
                attemptId,
                pickupLeaseVersion: payload.pickupLeaseVersion,
                bundleSequence: payload.bundleSequence,
                blockerCode: payload.code,
                summary: payload.summary,
                details: blockerDetails,
            })
        ),
    }
}

function buildArtifactsBatchInput(
    attemptId: string,
    payload: RunArtifactsRequest
): Pick<Parameters<PrismaRunEventBatchSink['persist']>[0], 'batchId' | 'source' | 'events'> {
    const occurredAt = new Date().toISOString()

    return {
        batchId: `client:artifact:${attemptId}:${payload.idempotencyKey}`,
        source: 'runtime-client',
        events: payload.artifacts.map((artifact, index) => ({
            eventId: `${payload.idempotencyKey}:artifact:${index + 1}`,
            eventVersion: '1',
            category: 'DELIVERY' as const,
            type: 'ARTIFACT_READY',
            stage: 'DELIVERING',
            summary: artifact.title ?? artifact.type,
            occurredAt,
            source: 'runtime-client',
            producerPolicy: 'CLIENT_REPORTABLE' as const,
            projectionPolicy: 'PROJECTOR_ELIGIBLE' as const,
            payload: {
                artifactType: artifact.type,
                title: artifact.title,
                uri: artifact.uri,
                metadata: artifact.metadata,
                hasInlineContent: Boolean(artifact.content),
            },
        })),
    }
}

function buildAttemptActionAckResponse(input: {
    runId: string
    attemptId: string
    noop?: boolean
    details?: Record<string, unknown>
}): AttemptActionAckResponse {
    const details = input.details
        ? Object.fromEntries(
            Object.entries(input.details).filter(([, value]) => value !== undefined)
        )
        : undefined

    return AttemptActionAckResponseSchema.parse({
        accepted: true,
        runId: input.runId,
        attemptId: input.attemptId,
        ...(input.noop ? { noop: true } : {}),
        ...(details && Object.keys(details).length > 0 ? { details } : {}),
    })
}

async function recordRuntimeAskHumanEscalation(input: {
    workspaceId: string
    projectId: string | null
    taskId: string
    runId: string
    attemptId: string
    employeeId: string | null
    blockerCode: string
    summary: string
    askHumanRequestId: string
}) {
    if (!input.projectId || !hasProjectManagerActionLogDelegate(prisma)) {
        return
    }

    try {
        await createProjectManagerActionLog({
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            employeeId: input.employeeId,
            actionType: 'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
            actionStatus: 'TRIGGERED',
            summary: `AI 执行已升级 Ask Human：${input.summary}`,
            actionPayload: {
                taskId: input.taskId,
                runId: input.runId,
                attemptId: input.attemptId,
                blockerCode: input.blockerCode,
                recoveryKind: 'BLOCKED',
                askHumanRequestId: input.askHumanRequestId,
                summary: input.summary,
            },
        })
    } catch (error) {
        console.error('Failed to create project manager action log for runtime Ask Human escalation:', error)
    }
}

export async function issueLocalAccessToken(
    userId: string,
    payload: LocalAccessTokenIssueRequest
): Promise<LocalAccessTokenIssueResponse> {
    const now = new Date()
    const expiresAt = payload.expiresAt
        ? new Date(payload.expiresAt)
        : new Date(now.getTime() + DEFAULT_LOCAL_ACCESS_TOKEN_LIFETIME_MS)

    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) {
        throw new RuntimeRouteError(400, '本地访问令牌过期时间必须晚于当前时间')
    }

    const token = `snlt_${randomBytes(24).toString('base64url')}`
    const created = await prisma.localAccessToken.create({
        data: {
            workspaceId: payload.workspaceId,
            employeeId: payload.employeeId,
            label: payload.label,
            status: 'ACTIVE',
            tokenHash: hashLocalAccessToken(token),
            scopes: payload.scopes.length > 0 ? payload.scopes : DEFAULT_LOCAL_ACCESS_SCOPES,
            pickupSource: payload.pickupSource,
            expiresAt,
            createdById: userId,
        },
    })

    return LocalAccessTokenIssueResponseSchema.parse({
        tokenId: created.id,
        token,
        workspaceId: created.workspaceId,
        employeeId: created.employeeId,
        status: 'ACTIVE',
        scopes: created.scopes,
        pickupSource: created.pickupSource,
        expiresAt: created.expiresAt?.toISOString(),
        createdAt: created.createdAt.toISOString(),
    })
}

export async function listLocalAccessTokens(
    workspaceId: string
): Promise<LocalAccessTokenListResponse> {
    const tokens = await prisma.localAccessToken.findMany({
        where: {
            workspaceId,
            status: {
                not: 'REVOKED',
            },
            revokedAt: null,
        },
        orderBy: [
            { status: 'asc' },
            { createdAt: 'desc' },
        ],
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            label: true,
            status: true,
            scopes: true,
            pickupSource: true,
            lastUsedAt: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
        },
    })

    return LocalAccessTokenListResponseSchema.parse({
        items: tokens.map((token) => ({
            tokenId: token.id,
            workspaceId: token.workspaceId,
            employeeId: token.employeeId,
            label: token.label,
            status: token.status,
            scopes: token.scopes,
            pickupSource: token.pickupSource,
            lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
            expiresAt: token.expiresAt?.toISOString() ?? null,
            revokedAt: token.revokedAt?.toISOString() ?? null,
            createdAt: token.createdAt.toISOString(),
        })),
    })
}

export async function createTaskExecutionRun(
    payload: CreateTaskExecutionRunRequest,
    orchestrator: TaskExecutionOrchestrator = new PrismaTaskExecutionOrchestrator()
): Promise<CreateTaskExecutionRunResponse> {
    const result = await orchestrator.createRun(payload)

    return CreateTaskExecutionRunResponseSchema.parse({
        runId: result.run.id,
        attemptId: result.dispatchPlan.attempt.id,
        attemptNo: result.dispatchPlan.attempt.attemptNo,
        executionThreadId: result.run.executionThreadId,
        runtimeProfileId: result.dispatchPlan.runtimeProfile.id,
        dispatchMode: result.dispatchPlan.dispatchMode,
        requiresPickupLease: result.dispatchPlan.requiresPickupLease,
        runStatus: result.run.status,
        attemptStatus: result.dispatchPlan.attempt.status,
        publishedAt: result.dispatchPlan.publishAt.toISOString(),
    })
}

export async function revokeLocalAccessToken(
    tokenId: string
): Promise<LocalAccessTokenRevokeResponse> {
    const token = await prisma.localAccessToken.findUnique({
        where: { id: tokenId },
    })

    if (!token) {
        throw new RuntimeRouteError(404, '未找到对应的本地访问令牌')
    }

    const revokedAt = new Date()
    await prisma.localAccessToken.update({
        where: { id: tokenId },
        data: {
            status: 'REVOKED',
            revokedAt,
        },
    })

    return LocalAccessTokenRevokeResponseSchema.parse({
        tokenId,
        status: 'REVOKED',
        revokedAt: revokedAt.toISOString(),
    })
}

export async function listWorkspaceProjects(
    claims: LocalAccessTokenClaims,
    query: WorkspaceProjectListQuery
): Promise<WorkspaceProjectListResponse> {
    assertWorkspaceMatch(claims, query.workspaceId)

    const projects = await prisma.project.findMany({
        where: {
            workspaceId: query.workspaceId,
            deletedAt: null,
            isPersonal: false,
            status: query.status ?? { not: 'DELETED' },
            ...(query.search
                ? {
                      name: {
                          contains: query.search,
                          mode: 'insensitive' as const,
                      },
                  }
                : {}),
        },
        take: query.limit,
        skip: query.offset,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        include: {
            client: {
                select: {
                    id: true,
                    name: true,
                },
            },
            owner: {
                select: {
                    id: true,
                    name: true,
                },
            },
            _count: {
                select: {
                    tasks: true,
                    documents: true,
                },
            },
        },
    })

    return WorkspaceProjectListResponseSchema.parse({
        items: projects.map((project) => ({
            id: project.id,
            name: project.name,
            identifier: project.identifier,
            summary: project.summary,
            icon: project.icon,
            color: project.color,
            status: project.status,
            health: project.health,
            startDate: project.startDate?.toISOString() ?? null,
            endDate: project.endDate?.toISOString() ?? null,
            client: project.client,
            owner: project.owner,
            _count: {
                tasks: project._count.tasks,
                documents: project._count.documents,
            },
            createdAt: project.createdAt.toISOString(),
            updatedAt: project.updatedAt.toISOString(),
        })),
    })
}

export async function listPendingLocalRuns(
    claims: LocalAccessTokenClaims,
    workspaceId: string
): Promise<PendingLocalRunsResponse> {
    return manualMcpDispatchService.listPendingRuns(claims, workspaceId)
}

export async function pickupRunAttempt(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: PickupRequest
): Promise<PickupResponse> {
    return manualMcpDispatchService.pickupAttempt(claims, runId, attemptId, payload)
}

export async function getRunBundle(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string
): Promise<RunBundleResponse> {
    return manualMcpDispatchService.getRunBundle(claims, runId, attemptId)
}

export async function renewRunAttemptLease(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: LeaseRenewRequest
): Promise<LeaseMutationResponse> {
    return manualMcpDispatchService.renewLease(claims, runId, attemptId, payload)
}

export async function releaseRunAttemptLease(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: LeaseReleaseRequest
): Promise<LeaseMutationResponse> {
    return manualMcpDispatchService.releaseLease(claims, runId, attemptId, payload)
}

export async function reportRunPreflight(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: RunPreflightRequest
): Promise<AttemptActionAckResponse> {
    const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
    assertAttemptWriteWindow(attempt, payload.pickupLeaseVersion, payload.bundleSequence)
    assertAttemptFactWriteAllowed(attempt, ['LEASED', 'PREFLIGHT_REPORTED'])
    const preflightService = new PrismaPreflightService(prisma)
    const eventMapper = new CanonicalRuntimeEventMapper({
        executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId ?? toRunAttemptRef(attempt).executionThreadId,
        taskId: attempt.run.taskId,
        workspaceId: attempt.run.workspaceId,
        defaultSource: 'runtime-client',
    })
    const projectionOutcome = await preflightService.accept(
        toRunAttemptRef(attempt),
        {
            runId,
            attemptId,
            attemptNo: attempt.attemptNo,
            pickupLeaseVersion: payload.pickupLeaseVersion,
            bundleSequence: payload.bundleSequence,
            status: payload.status,
            summary: payload.summary,
            checks: payload.checks,
        },
        {
            batchId: `client:preflight:${attemptId}:${payload.idempotencyKey}`,
            source: 'runtime-client',
            eventMapper,
        }
    )

    return buildAttemptActionAckResponse({
        runId,
        attemptId,
        noop: projectionOutcome.noop,
        details: {
            status: payload.status,
            checkCount: payload.checks.length,
            replayed: projectionOutcome.replayed,
        },
    })
}

export async function appendRunEvents(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: RunEventsRequest
): Promise<AttemptActionAckResponse> {
    const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
    assertAttemptWriteWindow(attempt, payload.pickupLeaseVersion, payload.bundleSequence)
    assertAttemptFactWriteAllowed(attempt, ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'])
    assertClientReportableEventTypes(payload.events as Array<Record<string, unknown>>)
    const projectionOutcome = await prisma.$transaction(async tx => {
        const batchSink = new PrismaRunEventBatchSink(tx)
        return batchSink.persist({
            runId,
            attemptId,
            batchId: payload.batchId,
            contractVersion: payload.contractVersion,
            source: payload.events[0]?.source ?? 'runtime-client',
            events: payload.events,
        })
    })

    return buildAttemptActionAckResponse({
        runId,
        attemptId,
        noop: projectionOutcome.noop,
        details: {
            batchId: payload.batchId,
            eventCount: payload.events.length,
            replayed: projectionOutcome.replayed,
        },
    })
}

export async function reportRunBlocker(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: RunBlockerRequest
): Promise<AttemptActionAckResponse> {
    const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
    assertAttemptWriteWindow(attempt, payload.pickupLeaseVersion, payload.bundleSequence)
    assertAttemptFactWriteAllowed(attempt, ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'])
    const eventMapper = new CanonicalRuntimeEventMapper({
        executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId ?? toRunAttemptRef(attempt).executionThreadId,
        taskId: attempt.run.taskId,
        workspaceId: attempt.run.workspaceId,
        defaultSource: 'runtime-client',
    })
    const batchInput = await buildBlockerBatchInput(runId, attemptId, payload, eventMapper)

    const { projectionOutcome, askHumanRequest } = await prisma.$transaction(async tx => {
        const batchSink = new PrismaRunEventBatchSink(tx)
        const projectionOutcome = await batchSink.persist({
            runId,
            attemptId,
            ...batchInput,
        })

        const askHumanInput = !projectionOutcome.noop
            ? buildAskHumanRequestInputFromBlocker(
                {
                    workspaceId: attempt.run.workspaceId,
                    projectId: attempt.run.projectId,
                    taskId: attempt.run.taskId,
                    runId,
                    attemptId,
                    executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId,
                    employeeId: attempt.run.employeeId,
                },
                {
                    code: payload.code,
                    summary: payload.summary,
                    needsAskHuman: payload.needsAskHuman,
                    suggestedAskHumanType: payload.suggestedAskHumanType,
                    fallbackRecommendation: payload.fallbackRecommendation,
                    askHuman: payload.askHuman,
                }
            )
            : null
        const askHumanRequest = askHumanInput
            ? await ensureAskHumanRequest(askHumanInput, tx)
            : null

        return {
            projectionOutcome,
            askHumanRequest,
        }
    })

    if (!projectionOutcome.noop && attempt.run.projectId) {
        if (askHumanRequest) {
            await recordRuntimeAskHumanEscalation({
                workspaceId: attempt.run.workspaceId,
                projectId: attempt.run.projectId,
                taskId: attempt.run.taskId,
                runId,
                attemptId,
                employeeId: attempt.run.employeeId,
                blockerCode: payload.code,
                summary: payload.summary,
                askHumanRequestId: askHumanRequest.id,
            })
        }

        try {
            await evaluateProjectManagerInterventions({
                workspaceId: attempt.run.workspaceId,
                projectId: attempt.run.projectId,
                triggerSource: 'RUNTIME_BLOCKER_REPORTED',
            })
        } catch (error) {
            console.error('Evaluate project manager interventions after runtime blocker error:', error)
        }
    }

    return buildAttemptActionAckResponse({
        runId,
        attemptId,
        noop: projectionOutcome.noop,
        details: {
            blockerCode: payload.code,
            replayed: projectionOutcome.replayed,
            askHumanRequestId: askHumanRequest?.id,
            needsAskHuman: askHumanRequest ? true : undefined,
        },
    })
}

export async function uploadRunArtifacts(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: RunArtifactsRequest
): Promise<AttemptActionAckResponse> {
    const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
    assertAttemptWriteWindow(attempt, payload.pickupLeaseVersion, payload.bundleSequence)
    assertAttemptFactWriteAllowed(attempt, ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'])
    const batchInput = buildArtifactsBatchInput(attemptId, payload)

    const projectionOutcome = await prisma.$transaction(async tx => {
        const batchSink = new PrismaRunEventBatchSink(tx)
        const result = await batchSink.persist({
            runId,
            attemptId,
            ...batchInput,
        })

        if (result.created) {
            await tx.agentRunArtifact.createMany({
                data: payload.artifacts.map(artifact => ({
                    runId,
                    attemptId,
                    type: artifact.type,
                    title: artifact.title,
                    content: artifact.content,
                    metadata: artifact.uri
                        ? toPrismaJsonValue({
                            ...(artifact.metadata ?? {}),
                            uri: artifact.uri,
                        })
                        : artifact.metadata
                            ? toPrismaJsonValue(artifact.metadata)
                            : undefined,
                })),
            })
        }

        return result
    })

    return buildAttemptActionAckResponse({
        runId,
        attemptId,
        noop: projectionOutcome.noop,
        details: {
            artifactCount: payload.artifacts.length,
            replayed: projectionOutcome.replayed,
        },
    })
}

export async function submitRunCompletion(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    payload: RunCompletionRequest,
    orchestrator: TaskExecutionOrchestrator = new PrismaTaskExecutionOrchestrator()
): Promise<AttemptActionAckResponse> {
    const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
    assertAttemptWriteWindow(attempt, payload.pickupLeaseVersion, payload.bundleSequence)

    const existingCompletion = await prisma.completionJudgment.findUnique({
        where: {
            attemptId,
        },
    })

    const completionPayload = {
        decision: payload.decision,
        outcomeStatus: payload.outcomeStatus,
        confidence: payload.confidence,
        summary: payload.summary,
        reasonCode: payload.reasonCode,
        suggestedNextAction: payload.suggestedNextAction,
        artifactsComplete: payload.artifactsComplete,
        evidence: payload.evidence,
        remainingWork: payload.remainingWork,
        risks: payload.risks,
    }

    if (existingCompletion) {
        const existingPayload = {
            decision: existingCompletion.decision,
            outcomeStatus: existingCompletion.outcomeStatus,
            confidence: existingCompletion.confidence ?? undefined,
            summary: existingCompletion.summary ?? undefined,
            reasonCode: existingCompletion.reason ?? undefined,
            suggestedNextAction: existingCompletion.suggestedNextAction ?? undefined,
            artifactsComplete: existingCompletion.artifactsComplete ?? undefined,
            evidence: existingCompletion.evidence ?? undefined,
            remainingWork: existingCompletion.remainingWork ?? undefined,
            risks: existingCompletion.risks ?? undefined,
        }

        if (stableStringify(existingPayload) !== stableStringify(completionPayload)) {
            throw new RuntimeRouteError(409, '当前 attempt 已存在不同的 completion judgment')
        }

        return AttemptActionAckResponseSchema.parse({
            accepted: true,
            runId,
            attemptId,
            noop: true,
            details: {
                outcomeStatus: payload.outcomeStatus,
            },
        })
    }

    assertAttemptFactWriteAllowed(attempt, ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'])
    const completionResult = await orchestrator.finalizeCompletion({
        run: toAgentRunRef(attempt.run),
        attempt: toRunAttemptRef(attempt),
        completion: {
            pickupLeaseVersion: payload.pickupLeaseVersion,
            bundleSequence: payload.bundleSequence,
            decision: payload.decision,
            outcomeStatus: payload.outcomeStatus,
            summary: payload.summary,
            reasonCode: payload.reasonCode,
            suggestedNextAction: payload.suggestedNextAction,
            artifactsComplete: payload.artifactsComplete,
            confidence: payload.confidence,
            evidence: payload.evidence,
            remainingWork: payload.remainingWork,
            risks: payload.risks,
        },
        latestProjectedState: null,
    })

    return AttemptActionAckResponseSchema.parse({
        accepted: true,
        runId,
        attemptId,
        details: {
            outcomeStatus: completionResult.judgment.outcomeStatus,
        },
    })
}
