import { prisma } from '@/lib/prisma'
import { RuntimeRouteError } from './runtime-errors'
import { resolveEffectiveLocalRuntimeWorkerStatus } from './local-runtime-worker-service'
import { assertWorkspaceMatch } from './runtime-access'
import { assertWorkspaceMembership } from './runtime-route-helpers'
import type {
    WorkerControlActionResponse,
    WorkerDrainRequest,
    WorkerHeartbeatRequest,
    WorkerHeartbeatResponse,
    WorkerPauseRequest,
    WorkerPolicyResponse,
    WorkerRegistrationRequest,
    WorkerRegistrationResponse,
    WorkerStatusResponse,
} from './payload-schemas'
import type { LocalAccessTokenClaims } from './types'

const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000
const DEFAULT_MAX_CONCURRENT_RUNS = 1
const DEFAULT_MAX_CONCURRENT_RUNS_PER_REPOSITORY = 1
const DEFAULT_CONSECUTIVE_FAILURE_LIMIT = 3
const DEFAULT_COOLDOWN_MINUTES = 15
const DEFAULT_MAX_RETRY_COUNT = 3

type PersistedLocalRuntimeWorkerStatus = 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'STOPPED'
type WorkerControlRecord = {
    id: string
    workspaceId: string
    employeeId: string | null
    pickupSource: string | null
    tool: string
    clientId: string
    clientVersion: string
    skillVersion: string | null
    hostLabel: string | null
    os: string | null
    status: string
    policyRevision: number
    pausedAt: Date | null
    pauseReason: string | null
    pauseMode: string | null
    pauseRequestedById: string | null
    drainedAt: Date | null
    drainReason: string | null
    drainRequestedById: string | null
    lastSummary: string | null
    currentRunId: string | null
    currentAttemptId: string | null
    lastHeartbeatAt: Date
    lastSeenAt: Date
    lastStartedAt: Date
    lastStoppedAt: Date | null
    updatedAt: Date
}

function normalizeNullableString(value: string | null | undefined): string | null {
    const normalized = value?.trim()
    return normalized ? normalized : null
}

function normalizeWorkerStatus(value: string): PersistedLocalRuntimeWorkerStatus {
    if (value === 'STARTING' || value === 'IDLE' || value === 'BUSY' || value === 'ERROR' || value === 'STOPPED') {
        return value
    }

    return 'ERROR'
}

function resolveWorkerControlState(worker: Pick<WorkerControlRecord, 'pausedAt' | 'drainedAt'>): 'RUNNING' | 'PAUSED' | 'DRAINING' {
    if (worker.drainedAt) {
        return 'DRAINING'
    }

    if (worker.pausedAt) {
        return 'PAUSED'
    }

    return 'RUNNING'
}

function resolveWorkerPolicyMode(worker: Pick<WorkerControlRecord, 'pausedAt' | 'drainedAt'>): 'MANUAL_PICKUP_ONLY' | 'PAUSED' | 'DRAINING' {
    if (worker.drainedAt) {
        return 'DRAINING'
    }

    if (worker.pausedAt) {
        return 'PAUSED'
    }

    return 'MANUAL_PICKUP_ONLY'
}

function buildWorkerRegistrationResponse(
    worker: WorkerControlRecord,
    now: Date
): WorkerRegistrationResponse {
    return {
        workerId: worker.id,
        workspaceId: worker.workspaceId,
        employeeId: worker.employeeId,
        clientId: worker.clientId,
        status: normalizeWorkerStatus(worker.status),
        effectiveStatus: resolveEffectiveLocalRuntimeWorkerStatus(worker, now),
        heartbeatIntervalMs: DEFAULT_HEARTBEAT_INTERVAL_MS,
        policyRevision: worker.policyRevision,
        autoPickupEnabled: false,
        serverTime: now.toISOString(),
    }
}

function buildWorkerHeartbeatResponse(
    worker: WorkerControlRecord,
    now: Date
): WorkerHeartbeatResponse {
    const controlState = resolveWorkerControlState(worker)

    return {
        ack: true,
        workerId: worker.id,
        workerStatus: normalizeWorkerStatus(worker.status),
        effectiveStatus: resolveEffectiveLocalRuntimeWorkerStatus(worker, now),
        nextHeartbeatAfterMs: DEFAULT_HEARTBEAT_INTERVAL_MS,
        policyRevision: worker.policyRevision,
        serverTime: now.toISOString(),
        serverDirectives: {
            pauseRequested: controlState === 'PAUSED',
            drainRequested: controlState === 'DRAINING',
            fallbackToManualSuggested: controlState !== 'RUNNING',
        },
    }
}

function buildWorkerStatusResponse(
    worker: WorkerControlRecord,
    now: Date
): WorkerStatusResponse {
    return {
        workerId: worker.id,
        workspaceId: worker.workspaceId,
        employeeId: worker.employeeId,
        employeeName: null,
        pickupSource: worker.pickupSource,
        tool: worker.tool as WorkerStatusResponse['tool'],
        clientId: worker.clientId,
        clientVersion: worker.clientVersion,
        skillVersion: worker.skillVersion,
        hostLabel: worker.hostLabel,
        os: worker.os,
        status: normalizeWorkerStatus(worker.status),
        effectiveStatus: resolveEffectiveLocalRuntimeWorkerStatus(worker, now),
        summary: worker.lastSummary,
        currentRunId: worker.currentRunId,
        currentAttemptId: worker.currentAttemptId,
        lastHeartbeatAt: worker.lastHeartbeatAt.toISOString(),
        lastSeenAt: worker.lastSeenAt.toISOString(),
        lastStartedAt: worker.lastStartedAt.toISOString(),
        lastStoppedAt: worker.lastStoppedAt?.toISOString() ?? null,
    }
}

function buildWorkerPolicyResponse(worker: WorkerControlRecord): WorkerPolicyResponse {
    const controlState = resolveWorkerControlState(worker)

    return {
        workerId: worker.id,
        workspaceId: worker.workspaceId,
        policyRevision: worker.policyRevision,
        enabled: normalizeWorkerStatus(worker.status) !== 'STOPPED',
        autoPickupEnabled: false,
        mode: resolveWorkerPolicyMode(worker),
        pauseRequested: controlState === 'PAUSED',
        drainRequested: controlState === 'DRAINING',
        allowedEmployeeIds: worker.employeeId ? [worker.employeeId] : [],
        allowedRepositoryIds: [],
        allowedRuntimeProfileIds: [],
        maxConcurrentRuns: DEFAULT_MAX_CONCURRENT_RUNS,
        maxConcurrentRunsPerRepository: DEFAULT_MAX_CONCURRENT_RUNS_PER_REPOSITORY,
        cooldownPolicy: {
            consecutiveFailureLimit: DEFAULT_CONSECUTIVE_FAILURE_LIMIT,
            cooldownMinutes: DEFAULT_COOLDOWN_MINUTES,
        },
        retryPolicy: {
            maxRetryCount: DEFAULT_MAX_RETRY_COUNT,
        },
        fallbackPolicy: {
            fallbackToManualWhenPausedOrDrained: true,
            askHumanOnBlocked: true,
        },
        updatedAt: worker.updatedAt.toISOString(),
    }
}

async function loadWorkerById(workerId: string): Promise<WorkerControlRecord> {
    const worker = await prisma.localRuntimeWorker.findUnique({
        where: { id: workerId },
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            pickupSource: true,
            tool: true,
            clientId: true,
            clientVersion: true,
            skillVersion: true,
            hostLabel: true,
            os: true,
            status: true,
            policyRevision: true,
            pausedAt: true,
            pauseReason: true,
            pauseMode: true,
            pauseRequestedById: true,
            drainedAt: true,
            drainReason: true,
            drainRequestedById: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    })

    if (!worker) {
        throw new RuntimeRouteError(404, '未找到对应的 Worker')
    }

    return worker
}

function assertWorkerAccess(claims: LocalAccessTokenClaims, worker: Pick<WorkerControlRecord, 'workspaceId' | 'employeeId'>) {
    assertWorkspaceMatch(claims, worker.workspaceId)

    if (claims.employeeId && worker.employeeId && claims.employeeId !== worker.employeeId) {
        throw new RuntimeRouteError(403, '本地访问令牌无权访问该 Worker')
    }
}

export async function registerWorker(
    claims: LocalAccessTokenClaims,
    payload: WorkerRegistrationRequest
): Promise<WorkerRegistrationResponse> {
    assertWorkspaceMatch(claims, payload.workspaceId)

    const now = new Date()
    const summary = normalizeNullableString(payload.summary)
    const pickupSource = normalizeNullableString(payload.pickupSource)
    const existingWorker = await prisma.localRuntimeWorker.findUnique({
        where: {
            workspaceId_clientId: {
                workspaceId: claims.workspaceId,
                clientId: payload.client.clientId,
            },
        },
        select: {
            id: true,
            lastStartedAt: true,
            lastStoppedAt: true,
        },
    })

    const worker = existingWorker
        ? await prisma.localRuntimeWorker.update({
            where: {
                workspaceId_clientId: {
                    workspaceId: claims.workspaceId,
                    clientId: payload.client.clientId,
                },
            },
            data: {
                employeeId: claims.employeeId ?? null,
                localAccessTokenId: claims.tokenId,
                pickupSource,
                tool: payload.client.tool,
                clientVersion: payload.client.clientVersion,
                skillVersion: normalizeNullableString(payload.client.skillVersion),
                hostLabel: normalizeNullableString(payload.client.hostLabel),
                os: normalizeNullableString(payload.client.os),
                status: payload.status,
                lastSummary: summary,
                currentRunId: null,
                currentAttemptId: null,
                lastHeartbeatAt: now,
                lastSeenAt: now,
                lastStartedAt: payload.status === 'STARTING' ? now : existingWorker.lastStartedAt,
                lastStoppedAt: payload.status === 'STOPPED' ? now : existingWorker.lastStoppedAt,
            },
            select: {
                id: true,
                workspaceId: true,
                employeeId: true,
                pickupSource: true,
                tool: true,
                clientId: true,
                clientVersion: true,
                skillVersion: true,
                hostLabel: true,
                os: true,
                status: true,
                policyRevision: true,
                pausedAt: true,
                pauseReason: true,
                pauseMode: true,
                pauseRequestedById: true,
                drainedAt: true,
                drainReason: true,
                drainRequestedById: true,
                lastSummary: true,
                currentRunId: true,
                currentAttemptId: true,
                lastHeartbeatAt: true,
                lastSeenAt: true,
                lastStartedAt: true,
                lastStoppedAt: true,
                updatedAt: true,
            },
        })
        : await prisma.localRuntimeWorker.create({
            data: {
                workspaceId: claims.workspaceId,
                employeeId: claims.employeeId ?? null,
                localAccessTokenId: claims.tokenId,
                pickupSource,
                tool: payload.client.tool,
                clientId: payload.client.clientId,
                clientVersion: payload.client.clientVersion,
                skillVersion: normalizeNullableString(payload.client.skillVersion),
                hostLabel: normalizeNullableString(payload.client.hostLabel),
                os: normalizeNullableString(payload.client.os),
                status: payload.status,
                policyRevision: 1,
                lastSummary: summary,
                currentRunId: null,
                currentAttemptId: null,
                lastHeartbeatAt: now,
                lastSeenAt: now,
                lastStartedAt: now,
                lastStoppedAt: payload.status === 'STOPPED' ? now : null,
            },
            select: {
                id: true,
                workspaceId: true,
                employeeId: true,
                pickupSource: true,
                tool: true,
                clientId: true,
                clientVersion: true,
                skillVersion: true,
                hostLabel: true,
                os: true,
                status: true,
                policyRevision: true,
                pausedAt: true,
                pauseReason: true,
                pauseMode: true,
                pauseRequestedById: true,
                drainedAt: true,
                drainReason: true,
                drainRequestedById: true,
                lastSummary: true,
                currentRunId: true,
                currentAttemptId: true,
                lastHeartbeatAt: true,
                lastSeenAt: true,
                lastStartedAt: true,
                lastStoppedAt: true,
                updatedAt: true,
            },
        })

    return buildWorkerRegistrationResponse(worker, now)
}

export async function heartbeatWorker(
    claims: LocalAccessTokenClaims,
    workerId: string,
    payload: WorkerHeartbeatRequest
): Promise<WorkerHeartbeatResponse> {
    const existingWorker = await loadWorkerById(workerId)
    assertWorkerAccess(claims, existingWorker)

    const now = new Date()
    const worker = await prisma.localRuntimeWorker.update({
        where: { id: workerId },
        data: {
            employeeId: claims.employeeId ?? existingWorker.employeeId,
            localAccessTokenId: claims.tokenId,
            pickupSource: normalizeNullableString(payload.pickupSource) ?? existingWorker.pickupSource,
            status: payload.status,
            lastSummary: normalizeNullableString(payload.summary),
            currentRunId: normalizeNullableString(payload.runId),
            currentAttemptId: normalizeNullableString(payload.attemptId),
            lastHeartbeatAt: now,
            lastSeenAt: now,
            lastStartedAt: payload.status === 'STARTING' ? now : existingWorker.lastStartedAt,
            lastStoppedAt: payload.status === 'STOPPED' ? now : existingWorker.lastStoppedAt,
        },
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            pickupSource: true,
            tool: true,
            clientId: true,
            clientVersion: true,
            skillVersion: true,
            hostLabel: true,
            os: true,
            status: true,
            policyRevision: true,
            pausedAt: true,
            pauseReason: true,
            pauseMode: true,
            pauseRequestedById: true,
            drainedAt: true,
            drainReason: true,
            drainRequestedById: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    })

    return buildWorkerHeartbeatResponse(worker, now)
}

export async function getWorkerStatusForLocalToken(
    claims: LocalAccessTokenClaims,
    workerId: string
): Promise<WorkerStatusResponse> {
    const worker = await loadWorkerById(workerId)
    assertWorkerAccess(claims, worker)

    return buildWorkerStatusResponse(worker, new Date())
}

export async function getWorkerStatusForSessionUser(
    userId: string,
    workerId: string
): Promise<WorkerStatusResponse> {
    const worker = await loadWorkerById(workerId)
    await assertWorkspaceMembership(userId, worker.workspaceId)

    return buildWorkerStatusResponse(worker, new Date())
}

export async function getWorkerPolicy(
    claims: LocalAccessTokenClaims,
    workerId: string
): Promise<WorkerPolicyResponse> {
    const worker = await loadWorkerById(workerId)
    assertWorkerAccess(claims, worker)

    return buildWorkerPolicyResponse(worker)
}

export async function pauseWorker(
    userId: string,
    workerId: string,
    payload: WorkerPauseRequest
): Promise<WorkerControlActionResponse> {
    const existingWorker = await loadWorkerById(workerId)
    await assertWorkspaceMembership(userId, existingWorker.workspaceId)

    const effectiveAt = new Date()
    const worker = await prisma.localRuntimeWorker.update({
        where: { id: workerId },
        data: {
            pausedAt: effectiveAt,
            pauseReason: normalizeNullableString(payload.reason),
            pauseMode: payload.effectiveMode,
            pauseRequestedById: userId,
            policyRevision: existingWorker.policyRevision + 1,
        },
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            pickupSource: true,
            tool: true,
            clientId: true,
            clientVersion: true,
            skillVersion: true,
            hostLabel: true,
            os: true,
            status: true,
            policyRevision: true,
            pausedAt: true,
            pauseReason: true,
            pauseMode: true,
            pauseRequestedById: true,
            drainedAt: true,
            drainReason: true,
            drainRequestedById: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    })

    return {
        workerId: worker.id,
        status: normalizeWorkerStatus(worker.status),
        controlState: resolveWorkerControlState(worker),
        effectiveAt: effectiveAt.toISOString(),
        policyRevision: worker.policyRevision,
    }
}

export async function resumeWorker(
    userId: string,
    workerId: string
): Promise<WorkerControlActionResponse> {
    const existingWorker = await loadWorkerById(workerId)
    await assertWorkspaceMembership(userId, existingWorker.workspaceId)

    const effectiveAt = new Date()
    const worker = await prisma.localRuntimeWorker.update({
        where: { id: workerId },
        data: {
            pausedAt: null,
            pauseReason: null,
            pauseMode: null,
            pauseRequestedById: null,
            drainedAt: null,
            drainReason: null,
            drainRequestedById: null,
            policyRevision: existingWorker.policyRevision + 1,
        },
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            pickupSource: true,
            tool: true,
            clientId: true,
            clientVersion: true,
            skillVersion: true,
            hostLabel: true,
            os: true,
            status: true,
            policyRevision: true,
            pausedAt: true,
            pauseReason: true,
            pauseMode: true,
            pauseRequestedById: true,
            drainedAt: true,
            drainReason: true,
            drainRequestedById: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    })

    return {
        workerId: worker.id,
        status: normalizeWorkerStatus(worker.status),
        controlState: resolveWorkerControlState(worker),
        effectiveAt: effectiveAt.toISOString(),
        policyRevision: worker.policyRevision,
    }
}

export async function drainWorker(
    userId: string,
    workerId: string,
    payload: WorkerDrainRequest
): Promise<WorkerControlActionResponse> {
    const existingWorker = await loadWorkerById(workerId)
    await assertWorkspaceMembership(userId, existingWorker.workspaceId)

    const effectiveAt = new Date()
    const worker = await prisma.localRuntimeWorker.update({
        where: { id: workerId },
        data: {
            drainedAt: effectiveAt,
            drainReason: normalizeNullableString(payload.reason),
            drainRequestedById: userId,
            policyRevision: existingWorker.policyRevision + 1,
        },
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            pickupSource: true,
            tool: true,
            clientId: true,
            clientVersion: true,
            skillVersion: true,
            hostLabel: true,
            os: true,
            status: true,
            policyRevision: true,
            pausedAt: true,
            pauseReason: true,
            pauseMode: true,
            pauseRequestedById: true,
            drainedAt: true,
            drainReason: true,
            drainRequestedById: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    })

    return {
        workerId: worker.id,
        status: normalizeWorkerStatus(worker.status),
        controlState: resolveWorkerControlState(worker),
        effectiveAt: effectiveAt.toISOString(),
        policyRevision: worker.policyRevision,
    }
}
