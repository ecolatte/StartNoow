export interface RuntimeSessionBinding {
    logicalSessionId?: string | null
    providerSessionId?: string | null
    resumeToken?: string | null
    providerSessionMetadata?: Record<string, unknown>
}

export interface RuntimeSessionResumeInput {
    runId: string
    attemptId: string
    runtimeSessionId: string
    resumeToken?: string | null
}

export interface RuntimeSessionDeferInput {
    runId: string
    attemptId: string
    runtimeSessionId: string
    reason: string
}

export interface RuntimeSessionCompactInput {
    runId: string
    attemptId: string
    runtimeSessionId: string
    reason: string
}

export interface RuntimeSessionCompactResult {
    resumeSummary: string
    resumeToken?: string | null
}

export interface RuntimeSessionController {
    resume(input: RuntimeSessionResumeInput): Promise<void>
    defer(input: RuntimeSessionDeferInput): Promise<void>
    compact(input: RuntimeSessionCompactInput): Promise<RuntimeSessionCompactResult>
}

export class NoopRuntimeSessionController implements RuntimeSessionController {
    async resume(_input: RuntimeSessionResumeInput): Promise<void> {
        return
    }

    async defer(_input: RuntimeSessionDeferInput): Promise<void> {
        return
    }

    async compact(_input: RuntimeSessionCompactInput): Promise<RuntimeSessionCompactResult> {
        return {
            resumeSummary: 'Session compaction is not configured for this runtime yet.',
            resumeToken: null,
        }
    }
}
