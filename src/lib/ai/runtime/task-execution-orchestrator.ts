import {
    AgentRunRef,
    CompletionDecision,
    CompletionJudgmentResult,
    CompletionOutcomeStatus,
    ProjectedRunState,
    RunAttemptRef,
    RunDispatchPlan,
    RunIntent,
} from './types'

export interface TaskExecutionOrchestratorResult {
    run: AgentRunRef
    dispatchPlan: RunDispatchPlan
}

export interface RunCompletionSubmission {
    pickupLeaseVersion: number
    bundleSequence: number
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    summary: string
    reasonCode?: string | null
    suggestedNextAction?: string | null
    artifactsComplete?: boolean
    confidence?: number
    evidence?: Record<string, unknown>
    remainingWork?: unknown[]
    risks?: unknown[]
}

export interface FinalizeRunAttemptCompletionInput {
    run: AgentRunRef
    attempt: RunAttemptRef
    completion: RunCompletionSubmission
    latestProjectedState?: ProjectedRunState | null
}

export interface FinalizeRunAttemptCompletionResult {
    judgment: CompletionJudgmentResult
    attempt: RunAttemptRef
    occurredAt: Date
}

export interface TaskExecutionOrchestrator {
    createRun(intent: RunIntent): Promise<TaskExecutionOrchestratorResult>
    finalizeCompletion(input: FinalizeRunAttemptCompletionInput): Promise<FinalizeRunAttemptCompletionResult>
}
