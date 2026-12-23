import { prisma } from '@/lib/prisma'
import { toRunEventBatchInputEvents } from './event-mapper'
import { PrismaRunEventBatchSink } from './prisma-run-event-batch-sink'
import {
    buildSessionBoundEvent,
    type RuntimeFactEventScope,
} from './runtime-fact-events'
import type { RuntimeAdapter } from './runtime-adapter'
import type { RunCompletionSubmission } from './task-execution-orchestrator'
import type { PlatformDirectHostStartResponse } from './platform-direct-execution-host'
import type { RunCompletionPayload, RunEnvelope, RunPreflightPayload } from './types'

export interface PlatformDirectExecutionFactRelayPort {
    relayPreflight(envelope: RunEnvelope, payload: RunPreflightPayload): Promise<void>
    relaySessionBound(envelope: RunEnvelope, response: PlatformDirectHostStartResponse | void): Promise<void>
    relayRawEvents(envelope: RunEnvelope, rawEvents: unknown[]): Promise<void>
    relayCompletion(envelope: RunEnvelope, completion: RunCompletionSubmission): Promise<void>
}

function buildFactScope(envelope: RunEnvelope): RuntimeFactEventScope {
    return {
        runId: envelope.runId,
        attemptId: envelope.attemptId,
        executionThreadId: envelope.executionThreadId,
        taskId: envelope.taskId,
        workspaceId: envelope.workspaceId,
        source: 'platform-direct',
    }
}

function toRuntimeSessionRef(envelope: RunEnvelope, response: PlatformDirectHostStartResponse | void): string {
    return response?.runtimeSessionId ?? `runtime_session_${envelope.attemptId}`
}

function toHostExecutionRef(envelope: RunEnvelope, response: PlatformDirectHostStartResponse | void): string {
    return response?.hostExecutionRef ?? `platform_direct_${envelope.attemptId}`
}

function toCompletionPayload(
    envelope: RunEnvelope,
    completion: RunCompletionSubmission
): RunCompletionPayload {
    const metadata: Record<string, unknown> = {}

    if (completion.confidence !== undefined) {
        metadata.confidence = completion.confidence
    }

    if (completion.evidence !== undefined) {
        metadata.evidence = completion.evidence
    }

    if (completion.remainingWork !== undefined) {
        metadata.remainingWork = completion.remainingWork
    }

    if (completion.risks !== undefined) {
        metadata.risks = completion.risks
    }

    return {
        runId: envelope.runId,
        attemptId: envelope.attemptId,
        attemptNo: envelope.attemptNo,
        pickupLeaseVersion: completion.pickupLeaseVersion,
        bundleSequence: completion.bundleSequence,
        decision: completion.decision,
        outcomeStatus: completion.outcomeStatus,
        summary: completion.summary,
        reasonCode: completion.reasonCode ?? undefined,
        suggestedNextAction: completion.suggestedNextAction ?? undefined,
        artifactsComplete: completion.artifactsComplete,
        metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
    }
}

export class PlatformDirectExecutionFactRelay implements PlatformDirectExecutionFactRelayPort {
    private readonly batchSink: Pick<PrismaRunEventBatchSink, 'persist'>

    constructor(
        private readonly runtimeAdapter: RuntimeAdapter,
        batchSink: Pick<PrismaRunEventBatchSink, 'persist'> = new PrismaRunEventBatchSink(prisma)
    ) {
        this.batchSink = batchSink
    }

    async relayPreflight(envelope: RunEnvelope, payload: RunPreflightPayload): Promise<void> {
        const mappedEvents = await this.runtimeAdapter.mapPreflight(payload)

        if (mappedEvents.length === 0) {
            return
        }

        await this.batchSink.persist({
            runId: envelope.runId,
            attemptId: envelope.attemptId,
            batchId: `direct:preflight:${envelope.attemptId}:${envelope.idempotencyKey}`,
            source: mappedEvents[0]?.source ?? 'runtime-adapter',
            events: toRunEventBatchInputEvents(mappedEvents),
        })
    }

    async relaySessionBound(
        envelope: RunEnvelope,
        response: PlatformDirectHostStartResponse | void
    ): Promise<void> {
        const runtimeSessionRef = toRuntimeSessionRef(envelope, response)
        const event = buildSessionBoundEvent(buildFactScope(envelope), {
            driver: envelope.localCodingDriver ?? envelope.adapterType,
            runtimeSessionRef,
            hostExecutionRef: toHostExecutionRef(envelope, response),
            providerSessionId: response?.providerSessionId ?? null,
            logicalSessionId: response?.logicalSessionId ?? envelope.executionThreadId,
            resumeToken: response?.resumeToken ?? null,
            startedAt: response?.startedAt ?? null,
            resumable:
                response?.resumable
                ?? (response?.status === 'RESUMABLE'),
        })

        await this.batchSink.persist({
            runId: envelope.runId,
            attemptId: envelope.attemptId,
            batchId: `direct:session-bound:${envelope.attemptId}:${runtimeSessionRef}`,
            source: event.source,
            events: toRunEventBatchInputEvents([event]),
        })
    }

    async relayRawEvents(envelope: RunEnvelope, rawEvents: unknown[]): Promise<void> {
        if (rawEvents.length === 0) {
            return
        }

        const mappedEvents = (
            await Promise.all(rawEvents.map(rawEvent => this.runtimeAdapter.mapRawEvent(rawEvent)))
        ).flat()

        if (mappedEvents.length === 0) {
            return
        }

        await this.batchSink.persist({
            runId: envelope.runId,
            attemptId: envelope.attemptId,
            batchId: `direct:raw:${envelope.attemptId}:${envelope.idempotencyKey}`,
            source: mappedEvents[0]?.source ?? 'runtime-adapter',
            events: toRunEventBatchInputEvents(mappedEvents),
        })
    }

    async relayCompletion(envelope: RunEnvelope, completion: RunCompletionSubmission): Promise<void> {
        const mappedEvents = await this.runtimeAdapter.mapCompletion(
            toCompletionPayload(envelope, completion)
        )

        if (mappedEvents.length === 0) {
            return
        }

        await this.batchSink.persist({
            runId: envelope.runId,
            attemptId: envelope.attemptId,
            batchId: `direct:completion:${envelope.attemptId}:${envelope.idempotencyKey}`,
            source: mappedEvents[0]?.source ?? 'runtime-adapter',
            events: toRunEventBatchInputEvents(mappedEvents),
        })
    }
}
