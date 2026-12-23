import type { ExecutionHost, ExecutionHostStartResult } from './execution-host'
import type { RunCompletionSubmission } from './task-execution-orchestrator'
import type { RunAttemptRef, RunEnvelope, RuntimeSessionRef } from './types'

export interface PlatformDirectHostStartResponse {
    runtimeSessionId?: string | null
    hostExecutionRef?: string | null
    providerSessionId?: string | null
    logicalSessionId?: string | null
    resumeToken?: string | null
    status?: RuntimeSessionRef['status'] | null
    resumable?: boolean | null
    startedAt?: Date | null
    lastActiveAt?: Date | null
    closedAt?: Date | null
    rawEvents?: unknown[] | null
    completion?: RunCompletionSubmission | null
}

export interface PlatformDirectExecutionHostHandlers {
    start: (envelope: RunEnvelope) => Promise<PlatformDirectHostStartResponse | void> | PlatformDirectHostStartResponse | void
    cancel?: (attempt: RunAttemptRef) => Promise<void> | void
}

function toDefaultRuntimeSessionId(envelope: RunEnvelope) {
    return `runtime_session_${envelope.attemptId}`
}

function toDefaultHostExecutionRef(envelope: RunEnvelope) {
    return `platform_direct_${envelope.attemptId}`
}

function buildRuntimeSessionRef(
    envelope: RunEnvelope,
    response: PlatformDirectHostStartResponse | void
): RuntimeSessionRef {
    const startedAt = response?.startedAt ?? new Date()
    const status = response?.status ?? (response?.closedAt ? 'CLOSED' : 'ACTIVE')
    const resumable = response?.resumable ?? status === 'RESUMABLE'
    const lastActiveAt = response?.lastActiveAt ?? response?.closedAt ?? startedAt
    const closedAt = response?.closedAt ?? (status === 'CLOSED' ? lastActiveAt : null)

    return {
        id: response?.runtimeSessionId ?? toDefaultRuntimeSessionId(envelope),
        runAttemptId: envelope.attemptId,
        executionThreadId: envelope.executionThreadId,
        runtimeEngine: envelope.adapterType,
        hostExecutionRef: response?.hostExecutionRef ?? toDefaultHostExecutionRef(envelope),
        providerSessionId: response?.providerSessionId ?? null,
        status,
        resumable,
        startedAt,
        lastActiveAt,
        closedAt,
    }
}

function assertPlatformDirectEnvelope(envelope: RunEnvelope) {
    if (envelope.hostType !== 'PLATFORM_HOST') {
        throw new Error('PlatformDirectExecutionHost only supports PLATFORM_HOST envelopes')
    }

    if (envelope.dispatchMode !== 'PLATFORM_DIRECT') {
        throw new Error('PlatformDirectExecutionHost only supports PLATFORM_DIRECT envelopes')
    }
}

export class PlatformDirectExecutionHost implements ExecutionHost {
    readonly hostType = 'PLATFORM_HOST' as const

    constructor(private readonly handlers: PlatformDirectExecutionHostHandlers) { }

    async startRun(envelope: RunEnvelope): Promise<ExecutionHostStartResult> {
        assertPlatformDirectEnvelope(envelope)

        const response = await this.handlers.start(envelope)

        return {
            runtimeSessionRef: buildRuntimeSessionRef(envelope, response),
            completion: response?.completion ?? null,
        }
    }

    async cancelRun(attempt: RunAttemptRef): Promise<void> {
        await this.handlers.cancel?.(attempt)
    }
}
