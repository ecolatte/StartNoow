import type { RunEventBatchInputEvent } from './prisma-run-event-batch-sink'
import { normalizeRuntimeStage } from './projection-mapping'
import {
    resolveRuntimeEventCategory,
    resolveRuntimeEventProducerPolicy,
    resolveRuntimeEventProjectionPolicy,
} from './runtime-event-taxonomy'
import {
    NormalizedEvent,
    RunBlockerPayload,
    RunCompletionPayload,
    RunEventBatchPayload,
    RunPreflightPayload,
} from './types'

export interface RuntimeEventMapper {
    fromPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]>
    fromBatch(payload: RunEventBatchPayload): Promise<NormalizedEvent[]>
    fromBlocker(payload: RunBlockerPayload): Promise<NormalizedEvent[]>
    fromCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]>
}

export interface RuntimeEventScope {
    executionThreadId: string
    taskId: string
    workspaceId: string
    defaultSource?: string
}

export interface StoredBatchEventNormalizationInput {
    runId: string
    attemptId: string
    source?: string | null
    scope: RuntimeEventScope
    events: unknown[]
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
}

function asDate(value: unknown, fallback: Date): Date {
    if (typeof value !== 'string') {
        return fallback
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? fallback : parsed
}

function asSequence(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0
        ? value
        : fallback
}

function toBatchInputEvent(event: NormalizedEvent): RunEventBatchInputEvent {
    return {
        eventId: event.id,
        eventVersion: event.eventVersion,
        category: event.category,
        type: event.type,
        stage: event.stage ?? undefined,
        summary: event.summary ?? undefined,
        occurredAt: event.createdAt.toISOString(),
        sequence: event.sequence,
        severity: event.severity,
        source: event.source,
        producerPolicy: event.producerPolicy,
        projectionPolicy: event.projectionPolicy,
        payload: event.payload ?? undefined,
    }
}

export function toRunEventBatchInputEvents(events: NormalizedEvent[]): RunEventBatchInputEvent[] {
    return events.map(toBatchInputEvent)
}

export function normalizeStoredBatchEvents(
    input: StoredBatchEventNormalizationInput
): NormalizedEvent[] {
    return input.events.reduce<NormalizedEvent[]>((events, rawEvent, index) => {
        const record = asRecord(rawEvent)
        if (!record) {
            return events
        }

        const type = asString(record.type)
        const eventVersion = asString(record.eventVersion)
        const eventId = asString(record.eventId)

        if (!type || !eventVersion || !eventId) {
            return events
        }

        events.push({
            id: eventId,
            runId: input.runId,
            attemptId: input.attemptId,
            executionThreadId: input.scope.executionThreadId,
            taskId: input.scope.taskId,
            workspaceId: input.scope.workspaceId,
            eventVersion,
            category: resolveRuntimeEventCategory(type, record.category),
            type,
            stage: normalizeRuntimeStage(record.stage) ?? undefined,
            severity: record.severity === 'INFO' || record.severity === 'WARN' || record.severity === 'ERROR'
                ? record.severity
                : undefined,
            source: asString(record.source) ?? input.source ?? input.scope.defaultSource ?? 'runtime-client',
            producerPolicy: resolveRuntimeEventProducerPolicy(type, record.producerPolicy),
            projectionPolicy: resolveRuntimeEventProjectionPolicy(type, record.projectionPolicy),
            summary: asString(record.summary),
            payload: asRecord(record.payload),
            sequence: asSequence(record.sequence, index + 1),
            createdAt: asDate(record.occurredAt, new Date()),
        })

        return events
    }, [])
}

export class CanonicalRuntimeEventMapper implements RuntimeEventMapper {
    constructor(private readonly scope: RuntimeEventScope) { }

    async fromPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]> {
        const occurredAt = new Date()
        const blockedCheck = payload.checks?.find(check => check.status === 'BLOCKED')
        const summary =
            payload.summary
            ?? blockedCheck?.message
            ?? (payload.status === 'BLOCKED' ? 'Preflight blocked' : 'Preflight reported')

        const events: NormalizedEvent[] = [
            {
                id: `${payload.attemptId}:preflight:${payload.pickupLeaseVersion}:${payload.bundleSequence}`,
                runId: payload.runId,
                attemptId: payload.attemptId,
                executionThreadId: this.scope.executionThreadId,
                taskId: this.scope.taskId,
                workspaceId: this.scope.workspaceId,
                eventVersion: '1',
                category: 'CONTROL',
                type: 'PREFLIGHT_REPORTED',
                stage: 'PREFLIGHT',
                source: this.scope.defaultSource ?? 'runtime-client',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary,
                payload: {
                    status: payload.status,
                    attemptStatus: payload.status === 'BLOCKED' ? 'BLOCKED' : 'PREFLIGHT_REPORTED',
                    pickupLeaseVersion: payload.pickupLeaseVersion,
                    bundleSequence: payload.bundleSequence,
                    checks: payload.checks,
                },
                sequence: 1,
                createdAt: occurredAt,
            },
        ]

        if (blockedCheck) {
            events.push({
                id: `${payload.attemptId}:preflight-blocker:${payload.pickupLeaseVersion}:${payload.bundleSequence}`,
                runId: payload.runId,
                attemptId: payload.attemptId,
                executionThreadId: this.scope.executionThreadId,
                taskId: this.scope.taskId,
                workspaceId: this.scope.workspaceId,
                eventVersion: '1',
                category: 'CONTROL',
                type: 'BLOCKER_REPORTED',
                stage: 'BLOCKED',
                source: this.scope.defaultSource ?? 'runtime-client',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary,
                payload: {
                    blockerCode: blockedCheck.code,
                    summary,
                },
                sequence: 2,
                createdAt: occurredAt,
            })
        }

        return events
    }

    async fromBatch(payload: RunEventBatchPayload): Promise<NormalizedEvent[]> {
        return payload.events.map((event, index) => ({
            ...event,
            runId: payload.runId,
            attemptId: payload.attemptId,
            executionThreadId: event.executionThreadId ?? this.scope.executionThreadId,
            taskId: event.taskId ?? this.scope.taskId,
            workspaceId: event.workspaceId ?? this.scope.workspaceId,
            source: event.source ?? this.scope.defaultSource ?? 'runtime-client',
            sequence: event.sequence ?? index + 1,
        }))
    }

    async fromBlocker(payload: RunBlockerPayload): Promise<NormalizedEvent[]> {
        return [
            {
                id: `${payload.attemptId}:blocker:${payload.pickupLeaseVersion}:${payload.bundleSequence}`,
                runId: payload.runId,
                attemptId: payload.attemptId,
                executionThreadId: this.scope.executionThreadId,
                taskId: this.scope.taskId,
                workspaceId: this.scope.workspaceId,
                eventVersion: '1',
                category: 'CONTROL',
                type: 'BLOCKER_REPORTED',
                stage: 'BLOCKED',
                source: this.scope.defaultSource ?? 'runtime-client',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary: payload.summary,
                payload: {
                    blockerCode: payload.blockerCode,
                    summary: payload.summary,
                    details: payload.details,
                    pickupLeaseVersion: payload.pickupLeaseVersion,
                    bundleSequence: payload.bundleSequence,
                },
                sequence: 1,
                createdAt: new Date(),
            },
        ]
    }

    async fromCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]> {
        return [
            {
                id: `${payload.attemptId}:completion:${payload.pickupLeaseVersion}:${payload.bundleSequence}`,
                runId: payload.runId,
                attemptId: payload.attemptId,
                executionThreadId: this.scope.executionThreadId,
                taskId: this.scope.taskId,
                workspaceId: this.scope.workspaceId,
                eventVersion: '1',
                category: 'DELIVERY',
                type: 'COMPLETION_SUBMITTED',
                stage: 'DELIVERING',
                source: this.scope.defaultSource ?? 'runtime-client',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary: payload.summary,
                payload: {
                    decision: payload.decision,
                    outcomeStatus: payload.outcomeStatus,
                    reasonCode: payload.reasonCode,
                    suggestedNextAction: payload.suggestedNextAction,
                    artifactsComplete: payload.artifactsComplete,
                    metadata: payload.metadata,
                },
                sequence: 1,
                createdAt: new Date(),
            },
        ]
    }
}
