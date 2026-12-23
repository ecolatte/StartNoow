import type {
    FinalizeRunAttemptCompletionResult,
} from './task-execution-orchestrator'
import { AgentRunRef, RunAttemptRef, RunEnvelope, RuntimeSessionRef } from './types'

export interface AgentLoopExecuteInput {
    run: AgentRunRef
    attempt: RunAttemptRef
    envelope: RunEnvelope
}

export interface AgentLoopExecuteResult {
    runtimeSessionRef: RuntimeSessionRef
    completion?: FinalizeRunAttemptCompletionResult | null
}

export interface AgentLoop {
    execute(input: AgentLoopExecuteInput): Promise<AgentLoopExecuteResult>
}
