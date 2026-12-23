import { prisma } from '@/lib/prisma'

export const LOCAL_RUNTIME_WORKER_HEARTBEAT_STALE_MS = 90_000
const DEFAULT_MAX_CONCURRENT_RUNS = 1
const DEFAULT_MAX_CONCURRENT_RUNS_PER_REPOSITORY = 1

type PersistedLocalRuntimeWorkerStatus = 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'STOPPED'
type EffectiveLocalRuntimeWorkerStatus = 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'OFFLINE'
type WorkerControlState = 'RUNNING' | 'PAUSED' | 'DRAINING'
type WorkerPolicyMode = 'MANUAL_PICKUP_ONLY' | 'PAUSED' | 'DRAINING'

type LocalRuntimeWorkerRecord = {
    id: string
    workspaceId: string
    employeeId: string | null
    localAccessTokenId: string | null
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
    drainedAt: Date | null
    drainReason: string | null
    lastSummary: string | null
    currentRunId: string | null
    currentAttemptId: string | null
    lastHeartbeatAt: Date
    lastSeenAt: Date
    lastStartedAt: Date
    lastStoppedAt: Date | null
    updatedAt: Date
}

function normalizePersistedLocalRuntimeWorkerStatus(value: string): PersistedLocalRuntimeWorkerStatus {
    if (value === 'STARTING' || value === 'IDLE' || value === 'BUSY' || value === 'ERROR' || value === 'STOPPED') {
        return value
    }

    return 'ERROR'
}

export function resolveEffectiveLocalRuntimeWorkerStatus(
    worker: Pick<LocalRuntimeWorkerRecord, 'status' | 'lastHeartbeatAt'>,
    now = new Date()
): EffectiveLocalRuntimeWorkerStatus {
    const persistedStatus = normalizePersistedLocalRuntimeWorkerStatus(worker.status)
    if (persistedStatus === 'STOPPED') {
        return 'OFFLINE'
    }

    if (now.getTime() - worker.lastHeartbeatAt.getTime() > LOCAL_RUNTIME_WORKER_HEARTBEAT_STALE_MS) {
        return 'OFFLINE'
    }

    return persistedStatus
}

function resolveWorkerControlState(
    worker: Pick<LocalRuntimeWorkerRecord, 'pausedAt' | 'drainedAt'>
): WorkerControlState {
    if (worker.drainedAt) {
        return 'DRAINING'
    }

    if (worker.pausedAt) {
        return 'PAUSED'
    }

    return 'RUNNING'
}

function resolveWorkerPolicyMode(
    worker: Pick<LocalRuntimeWorkerRecord, 'pausedAt' | 'drainedAt'>
): WorkerPolicyMode {
    if (worker.drainedAt) {
        return 'DRAINING'
    }

    if (worker.pausedAt) {
        return 'PAUSED'
    }

    return 'MANUAL_PICKUP_ONLY'
}

export async function listWorkspaceLocalRuntimeWorkers(workspaceId: string): Promise<{
    summary: {
        totalWorkerCount: number
        onlineWorkerCount: number
        busyWorkerCount: number
        errorWorkerCount: number
        offlineWorkerCount: number
    }
    items: Array<{
        workerId: string
        employeeId: string | null
        employeeName: string | null
        pickupSource: string | null
        tool: string
        clientId: string
        clientVersion: string
        skillVersion: string | null
        hostLabel: string | null
        os: string | null
        status: PersistedLocalRuntimeWorkerStatus
        effectiveStatus: EffectiveLocalRuntimeWorkerStatus
        summary: string | null
        currentRunId: string | null
        currentAttemptId: string | null
        lastHeartbeatAt: string
        lastSeenAt: string
        lastStartedAt: string
        lastStoppedAt: string | null
        policyRevision: number
        controlState: WorkerControlState
        policyMode: WorkerPolicyMode
        pauseRequested: boolean
        drainRequested: boolean
        pauseReason: string | null
        pauseMode: string | null
        drainReason: string | null
        autoPickupEnabled: boolean
        maxConcurrentRuns: number
        maxConcurrentRunsPerRepository: number
        updatedAt: string
    }>
}> {
    const workers = await prisma.localRuntimeWorker.findMany({
        where: {
            workspaceId,
        },
        orderBy: [
            { lastSeenAt: 'desc' },
            { updatedAt: 'desc' },
        ],
        select: {
            id: true,
            workspaceId: true,
            employeeId: true,
            localAccessTokenId: true,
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
            drainedAt: true,
            drainReason: true,
            lastSummary: true,
            currentRunId: true,
            currentAttemptId: true,
            lastHeartbeatAt: true,
            lastSeenAt: true,
            lastStartedAt: true,
            lastStoppedAt: true,
            updatedAt: true,
        },
    }) as LocalRuntimeWorkerRecord[]

    const employeeIds = Array.from(new Set(
        workers.map(worker => worker.employeeId).filter((value): value is string => Boolean(value))
    ))
    const employees = employeeIds.length > 0
        ? await prisma.aiEmployee.findMany({
            where: {
                id: { in: employeeIds },
            },
            select: {
                id: true,
                name: true,
            },
        })
        : []
    const employeeNameMap = new Map(
        employees.map((employee) => [employee.id, employee.name] as const)
    )
    const now = new Date()
    const items = workers.map((worker) => {
        const status = normalizePersistedLocalRuntimeWorkerStatus(worker.status)
        const effectiveStatus = resolveEffectiveLocalRuntimeWorkerStatus(worker, now)
        const controlState = resolveWorkerControlState(worker)
        const policyMode = resolveWorkerPolicyMode(worker)

        return {
            workerId: worker.id,
            employeeId: worker.employeeId,
            employeeName: worker.employeeId ? (employeeNameMap.get(worker.employeeId) ?? null) : null,
            pickupSource: worker.pickupSource,
            tool: worker.tool,
            clientId: worker.clientId,
            clientVersion: worker.clientVersion,
            skillVersion: worker.skillVersion,
            hostLabel: worker.hostLabel,
            os: worker.os,
            status,
            effectiveStatus,
            summary: worker.lastSummary,
            currentRunId: worker.currentRunId,
            currentAttemptId: worker.currentAttemptId,
            lastHeartbeatAt: worker.lastHeartbeatAt.toISOString(),
            lastSeenAt: worker.lastSeenAt.toISOString(),
            lastStartedAt: worker.lastStartedAt.toISOString(),
            lastStoppedAt: worker.lastStoppedAt?.toISOString() ?? null,
            policyRevision: worker.policyRevision,
            controlState,
            policyMode,
            pauseRequested: controlState === 'PAUSED',
            drainRequested: controlState === 'DRAINING',
            pauseReason: worker.pauseReason,
            pauseMode: worker.pauseMode,
            drainReason: worker.drainReason,
            autoPickupEnabled: false,
            maxConcurrentRuns: DEFAULT_MAX_CONCURRENT_RUNS,
            maxConcurrentRunsPerRepository: DEFAULT_MAX_CONCURRENT_RUNS_PER_REPOSITORY,
            updatedAt: worker.updatedAt.toISOString(),
        }
    })

    return {
        summary: {
            totalWorkerCount: items.length,
            onlineWorkerCount: items.filter((worker) => worker.effectiveStatus !== 'OFFLINE').length,
            busyWorkerCount: items.filter((worker) => worker.effectiveStatus === 'BUSY').length,
            errorWorkerCount: items.filter((worker) => worker.effectiveStatus === 'ERROR').length,
            offlineWorkerCount: items.filter((worker) => worker.effectiveStatus === 'OFFLINE').length,
        },
        items,
    }
}
