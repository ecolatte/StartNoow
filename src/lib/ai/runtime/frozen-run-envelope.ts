import type { RunEnvelope } from './types'

type FrozenRunEnvelopePayload = Omit<RunEnvelope, 'createdAt' | 'compiledAt'> & {
    createdAt: string
    compiledAt: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
}

function asDate(value: unknown): Date | null {
    if (typeof value !== 'string') {
        return null
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function serializeFrozenRunEnvelope(envelope: RunEnvelope): FrozenRunEnvelopePayload {
    return {
        ...envelope,
        createdAt: envelope.createdAt.toISOString(),
        compiledAt: envelope.compiledAt.toISOString(),
    }
}

export function deserializeFrozenRunEnvelope(value: unknown): RunEnvelope | null {
    const record = asRecord(value)
    if (!record) {
        return null
    }

    const runId = asString(record.runId)
    const attemptId = asString(record.attemptId)
    const workspaceId = asString(record.workspaceId)
    const taskId = asString(record.taskId)
    const executionThreadId = asString(record.executionThreadId)
    const employeeId = asString(record.employeeId)
    const triggerType = asString(record.triggerType)
    const envelopeVersion = asString(record.envelopeVersion)
    const runtimeProfileId = asString(record.runtimeProfileId)
    const goal = asString(record.goal)
    const executionPlane = asString(record.executionPlane)
    const hostType = asString(record.hostType)
    const adapterType = asString(record.adapterType)
    const dispatchMode = asString(record.dispatchMode)
    const createdAt = asDate(record.createdAt)
    const compiledAt = asDate(record.compiledAt)
    const idempotencyKey = asString(record.idempotencyKey)
    const attemptNo = typeof record.attemptNo === 'number' ? record.attemptNo : null

    if (
        !runId
        || !attemptId
        || !workspaceId
        || !taskId
        || !executionThreadId
        || !employeeId
        || !triggerType
        || !envelopeVersion
        || !runtimeProfileId
        || !goal
        || !executionPlane
        || !hostType
        || !adapterType
        || !dispatchMode
        || !createdAt
        || !compiledAt
        || !idempotencyKey
        || typeof attemptNo !== 'number'
    ) {
        return null
    }

    return {
        ...(record as unknown as Omit<RunEnvelope, 'createdAt' | 'compiledAt'>),
        runId,
        attemptId,
        attemptNo,
        workspaceId,
        taskId,
        executionThreadId,
        employeeId,
        triggerType: triggerType as RunEnvelope['triggerType'],
        envelopeVersion,
        runtimeProfileId,
        goal,
        executionPlane: executionPlane as RunEnvelope['executionPlane'],
        hostType: hostType as RunEnvelope['hostType'],
        adapterType: adapterType as RunEnvelope['adapterType'],
        dispatchMode: dispatchMode as RunEnvelope['dispatchMode'],
        idempotencyKey,
        createdAt,
        compiledAt,
    }
}
