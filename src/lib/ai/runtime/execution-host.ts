import type { RunCompletionSubmission } from './task-execution-orchestrator'
import { RunAttemptRef, RunEnvelope, RuntimeSessionRef } from './types'

export interface ExecutionHostStartResult {
    runtimeSessionRef: RuntimeSessionRef
    completion?: RunCompletionSubmission | null
}

export interface ExecutionHost {
    readonly hostType: RunEnvelope['hostType']
    startRun(envelope: RunEnvelope): Promise<ExecutionHostStartResult>
    cancelRun(attempt: RunAttemptRef): Promise<void>
}
