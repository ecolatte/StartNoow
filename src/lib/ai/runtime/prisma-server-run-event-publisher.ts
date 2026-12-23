import { prisma } from '@/lib/prisma'
import { PrismaRunEventBatchSink } from './prisma-run-event-batch-sink'
import type { RuntimeDbClient } from './runtime-access'
import type {
    CompletionDecision,
    CompletionOutcomeStatus,
    RunAttemptStatus,
    RuntimeStage,
} from './types'

interface PublishRunDispatchedInput {
    runId: string
    attemptId: string
    attemptNo: number
    requiresPickupLease: boolean
    dispatchKey?: string | number
    occurredAt?: Date
}

interface PublishRunPickedUpInput {
    runId: string
    attemptId: string
    attemptNo: number
    pickupLeaseVersion: number
    pickupSource?: string | null
    clientId: string
    clientVersion?: string | null
    occurredAt?: Date
}

interface PublishLeaseRenewedInput {
    runId: string
    attemptId: string
    attemptNo: number
    pickupLeaseVersion: number
    attemptStatus: RunAttemptStatus
    leaseExpiresAt?: Date | null
    occurredAt?: Date
}

interface PublishCompletionJudgedInput {
    runId: string
    attemptId: string
    attemptNo: number
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    attemptStatus: RunAttemptStatus
    summary: string
    occurredAt?: Date
}

interface PublishDeliveryReadyInput {
    runId: string
    attemptId: string
    attemptNo: number
    summary: string
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    occurredAt?: Date
}

interface PublishStageChangedInput {
    runId: string
    attemptId: string
    attemptNo: number
    stage: RuntimeStage
    attemptStatus: RunAttemptStatus
    stageKey?: string | number
    summary?: string | null
    startedAt?: Date | null
    payload?: Record<string, unknown>
    occurredAt?: Date
}

interface PublishRunCanceledInput {
    runId: string
    attemptId: string
    attemptNo: number
    reason?: string | null
    occurredAt?: Date
}

interface PublishLeaseExpiredInput {
    runId: string
    attemptId: string
    attemptNo: number
    expiredPickupLeaseVersion: number
    attemptStatus: RunAttemptStatus
    leaseStatus: 'EXPIRED' | 'RECLAIMED'
    summary: string
    blockerCode?: string | null
    abandonedRequiresManualReview?: boolean
    occurredAt?: Date
}

function toIsoString(value: Date): string {
    return value.toISOString()
}

function buildServerEventId(attemptId: string, type: string, suffix: string): string {
    return `srv_evt:${attemptId}:${type.toLowerCase()}:${suffix}`
}

function toCompletionStage(attemptStatus: RunAttemptStatus): string {
    switch (attemptStatus) {
        case 'COMPLETED':
            return 'COMPLETED'
        case 'FAILED_RETRYABLE':
            return 'PICKUP'
        case 'CANCELED':
            return 'BLOCKED'
        default:
            return attemptStatus === 'LEASED' || attemptStatus === 'PREFLIGHT_REPORTED' || attemptStatus === 'RUNNING'
                ? 'RUNNING'
                : 'BLOCKED'
    }
}

function toRunDispatchedKey(input: PublishRunDispatchedInput): string {
    return `${input.dispatchKey ?? input.attemptNo}`
}

function toLeaseExpiredStage(input: PublishLeaseExpiredInput): string {
    if (input.attemptStatus === 'DISPATCHED' || input.attemptStatus === 'FAILED_RETRYABLE') {
        return 'PICKUP'
    }

    if (input.attemptStatus === 'ABANDONED' && !input.abandonedRequiresManualReview) {
        return 'PICKUP'
    }

    return 'BLOCKED'
}

function toStageChangedKey(input: PublishStageChangedInput): string {
    return `${input.stageKey ?? input.attemptNo}`
}

export class PrismaServerRunEventPublisher {
    private readonly batchSink: PrismaRunEventBatchSink

    constructor(
        private readonly db: RuntimeDbClient = prisma,
        batchSink?: PrismaRunEventBatchSink
    ) {
        this.batchSink = batchSink ?? new PrismaRunEventBatchSink(db)
    }

    async publishRunDispatched(input: PublishRunDispatchedInput) {
        const occurredAt = input.occurredAt ?? new Date()
        const attemptStatus: RunAttemptStatus = input.requiresPickupLease ? 'DISPATCHED' : 'RUNNING'
        const stage = input.requiresPickupLease ? 'PICKUP' : 'RUNNING'
        const dispatchKey = toRunDispatchedKey(input)

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:run-dispatched:${input.attemptId}${input.dispatchKey !== undefined ? `:${dispatchKey}` : ''}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'RUN_DISPATCHED', dispatchKey),
                    eventVersion: '1',
                    category: 'LIFECYCLE',
                    type: 'RUN_DISPATCHED',
                    stage,
                    summary: input.requiresPickupLease
                        ? 'Run dispatched and waiting for local pickup'
                        : 'Run dispatched for direct execution',
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus,
                        requiresPickupLease: input.requiresPickupLease,
                    },
                },
            ],
        })
    }

    async publishRunPickedUp(input: PublishRunPickedUpInput) {
        const occurredAt = input.occurredAt ?? new Date()

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:pickup:${input.attemptId}:${input.pickupLeaseVersion}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'RUN_PICKED_UP', `${input.pickupLeaseVersion}`),
                    eventVersion: '1',
                    category: 'LIFECYCLE',
                    type: 'RUN_PICKED_UP',
                    stage: 'PICKUP',
                    summary: 'Run picked up by local client',
                    occurredAt: toIsoString(occurredAt),
                    sequence: 1,
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus: 'LEASED',
                        pickupLeaseVersion: input.pickupLeaseVersion,
                        pickupSource: input.pickupSource ?? undefined,
                        clientId: input.clientId,
                        clientVersion: input.clientVersion ?? undefined,
                        startedAt: toIsoString(occurredAt),
                    },
                },
                {
                    eventId: buildServerEventId(input.attemptId, 'LEASE_ACQUIRED', `${input.pickupLeaseVersion}`),
                    eventVersion: '1',
                    category: 'CONTROL',
                    type: 'LEASE_ACQUIRED',
                    stage: 'PICKUP',
                    summary: 'Pickup lease acquired',
                    occurredAt: toIsoString(occurredAt),
                    sequence: 2,
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus: 'LEASED',
                        pickupLeaseVersion: input.pickupLeaseVersion,
                        clientId: input.clientId,
                        clientVersion: input.clientVersion ?? undefined,
                        startedAt: toIsoString(occurredAt),
                    },
                },
            ],
        })
    }

    async publishLeaseRenewed(input: PublishLeaseRenewedInput) {
        const occurredAt = input.occurredAt ?? new Date()

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:lease-renewed:${input.attemptId}:${input.pickupLeaseVersion}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'LEASE_RENEWED', `${input.pickupLeaseVersion}`),
                    eventVersion: '1',
                    category: 'CONTROL',
                    type: 'LEASE_RENEWED',
                    stage: 'PICKUP',
                    summary: 'Pickup lease renewed',
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'AUDIT_ONLY',
                    payload: {
                        attemptStatus: input.attemptStatus,
                        pickupLeaseVersion: input.pickupLeaseVersion,
                        renewedAt: toIsoString(occurredAt),
                        leaseExpiresAt: input.leaseExpiresAt ? toIsoString(input.leaseExpiresAt) : undefined,
                    },
                },
            ],
        })
    }

    async publishCompletionJudged(input: PublishCompletionJudgedInput) {
        const occurredAt = input.occurredAt ?? new Date()

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:completion-judged:${input.attemptId}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'COMPLETION_JUDGED', `${input.attemptNo}`),
                    eventVersion: '1',
                    category: 'STAGE',
                    type: 'COMPLETION_JUDGED',
                    stage: toCompletionStage(input.attemptStatus),
                    summary: input.summary,
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        decision: input.decision,
                        outcomeStatus: input.outcomeStatus,
                        attemptStatus: input.attemptStatus,
                        judgedAt: toIsoString(occurredAt),
                        finishedAt: input.attemptStatus === 'COMPLETED' ? toIsoString(occurredAt) : undefined,
                        failedAt: input.attemptStatus === 'FAILED_FATAL' ? toIsoString(occurredAt) : undefined,
                    },
                },
            ],
        })
    }

    async publishDeliveryReady(input: PublishDeliveryReadyInput) {
        const occurredAt = input.occurredAt ?? new Date()

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:delivery-ready:${input.attemptId}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'DELIVERY_READY', `${input.attemptNo}`),
                    eventVersion: '1',
                    category: 'DELIVERY',
                    type: 'DELIVERY_READY',
                    stage: 'DELIVERING',
                    summary: input.summary,
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        decision: input.decision,
                        outcomeStatus: input.outcomeStatus,
                        deliveryAcceptedAt: toIsoString(occurredAt),
                    },
                },
            ],
        })
    }

    async publishStageChanged(input: PublishStageChangedInput) {
        const occurredAt = input.occurredAt ?? new Date()
        const stageKey = toStageChangedKey(input)

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:stage-changed:${input.attemptId}:${input.stage.toLowerCase()}:${stageKey}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'STAGE_CHANGED', `${input.stage.toLowerCase()}:${stageKey}`),
                    eventVersion: '1',
                    category: 'STAGE',
                    type: 'STAGE_CHANGED',
                    stage: input.stage,
                    summary: input.summary ?? `Runtime entered ${input.stage.toLowerCase()} stage`,
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'CLIENT_REPORTABLE',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus: input.attemptStatus,
                        startedAt: input.startedAt ? toIsoString(input.startedAt) : undefined,
                        ...input.payload,
                    },
                },
            ],
        })
    }

    async publishRunCanceled(input: PublishRunCanceledInput) {
        const occurredAt = input.occurredAt ?? new Date()

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:run-canceled:${input.attemptId}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(input.attemptId, 'RUN_CANCELED', `${input.attemptNo}`),
                    eventVersion: '1',
                    category: 'LIFECYCLE',
                    type: 'RUN_CANCELED',
                    summary: input.reason ?? 'Run canceled',
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus: 'CANCELED',
                        canceledAt: toIsoString(occurredAt),
                        reason: input.reason ?? undefined,
                    },
                },
            ],
        })
    }

    async publishLeaseExpired(input: PublishLeaseExpiredInput) {
        const occurredAt = input.occurredAt ?? new Date()
        const stage = toLeaseExpiredStage(input)

        return this.batchSink.persist({
            runId: input.runId,
            attemptId: input.attemptId,
            batchId: `srv:lease-expired:${input.attemptId}:${input.expiredPickupLeaseVersion}`,
            source: 'runtime-server',
            events: [
                {
                    eventId: buildServerEventId(
                        input.attemptId,
                        'LEASE_EXPIRED',
                        `${input.expiredPickupLeaseVersion}`
                    ),
                    eventVersion: '1',
                    category: 'CONTROL',
                    type: 'LEASE_EXPIRED',
                    stage,
                    summary: input.summary,
                    occurredAt: toIsoString(occurredAt),
                    source: 'runtime-server',
                    producerPolicy: 'SERVER_ONLY',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: {
                        attemptStatus: input.attemptStatus,
                        leaseStatus: input.leaseStatus,
                        expiredPickupLeaseVersion: input.expiredPickupLeaseVersion,
                        expiredAt: toIsoString(occurredAt),
                        abandonedAt: input.attemptStatus === 'ABANDONED' ? toIsoString(occurredAt) : undefined,
                        blockerCode: input.blockerCode ?? undefined,
                        abandonedRequiresManualReview: input.abandonedRequiresManualReview ?? undefined,
                    },
                },
            ],
        })
    }
}
