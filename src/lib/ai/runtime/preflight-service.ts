import { RunAttemptRef, RunPreflightPayload } from './types'
import type { RuntimeEventMapper } from './event-mapper'

export interface PreflightAcceptOptions {
    batchId?: string
    source?: string
    eventMapper: RuntimeEventMapper
}

export interface PreflightAcceptResult {
    batchRecordId: string
    created: boolean
    noop: boolean
    replayed: boolean
}

export interface PreflightService {
    accept(
        attempt: RunAttemptRef,
        payload: RunPreflightPayload,
        options: PreflightAcceptOptions
    ): Promise<PreflightAcceptResult>
}
