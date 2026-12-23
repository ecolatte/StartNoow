import type {
    AgentRunStatus,
    CompletionDecision,
    CompletionJudgmentResult,
    CompletionOutcomeStatus,
    RunAttemptStatus,
    RuntimeStage,
    TaskExecutionState,
    TaskStatus,
} from './types'

export interface RunProjectionOptions {
    abandonedRequiresManualReview?: boolean
}

export interface CompletionJudgmentSnapshot {
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    summary: string
    reasonCode?: string | null
}

export function normalizeRuntimeStage(stage: unknown): RuntimeStage | null {
    if (typeof stage !== 'string' || stage.length === 0) {
        return null
    }

    switch (stage.trim().toUpperCase()) {
        case 'DISPATCHING':
        case 'DISPATCH':
        case 'QUEUED':
            return 'DISPATCHING'
        case 'PICKUP':
        case 'PICKED_UP':
        case 'PICKEDUP':
            return 'PICKUP'
        case 'PREFLIGHT':
        case 'PRE_FLIGHT':
            return 'PREFLIGHT'
        case 'RUNNING':
        case 'ACTING':
        case 'EXECUTING':
            return 'RUNNING'
        case 'BLOCKED':
        case 'BLOCKER':
            return 'BLOCKED'
        case 'DELIVERING':
        case 'DELIVERY':
            return 'DELIVERING'
        case 'COMPLETED':
        case 'DONE':
            return 'COMPLETED'
        default:
            return null
    }
}

export function mapAttemptStatusToRunStatus(
    attemptStatus: RunAttemptStatus,
    options: RunProjectionOptions = {}
): AgentRunStatus {
    switch (attemptStatus) {
        case 'CREATED':
            return 'QUEUED'
        case 'DISPATCHED':
            return 'WAITING_LOCAL_PICKUP'
        case 'LEASED':
        case 'PREFLIGHT_REPORTED':
        case 'RUNNING':
            return 'ACTIVE'
        case 'BLOCKED':
            return 'BLOCKED'
        case 'FAILED_RETRYABLE':
            return 'WAITING_LOCAL_PICKUP'
        case 'FAILED_FATAL':
            return 'FAILED'
        case 'COMPLETED':
            return 'COMPLETED'
        case 'ABANDONED':
            return options.abandonedRequiresManualReview ? 'BLOCKED' : 'WAITING_LOCAL_PICKUP'
        case 'CANCELED':
            return 'CANCELED'
        default: {
            const exhaustiveCheck: never = attemptStatus
            return exhaustiveCheck
        }
    }
}

export function mapAttemptStatusToRuntimeStage(
    attemptStatus: RunAttemptStatus,
    options: RunProjectionOptions = {}
): RuntimeStage | null {
    switch (attemptStatus) {
        case 'CREATED':
            return 'DISPATCHING'
        case 'DISPATCHED':
            return 'PICKUP'
        case 'LEASED':
            return 'PICKUP'
        case 'PREFLIGHT_REPORTED':
            return 'PREFLIGHT'
        case 'RUNNING':
            return 'RUNNING'
        case 'BLOCKED':
            return 'BLOCKED'
        case 'FAILED_RETRYABLE':
            return 'PICKUP'
        case 'COMPLETED':
            return 'COMPLETED'
        case 'ABANDONED':
            return options.abandonedRequiresManualReview ? 'BLOCKED' : 'PICKUP'
        case 'FAILED_FATAL':
        case 'CANCELED':
            return null
        default: {
            const exhaustiveCheck: never = attemptStatus
            return exhaustiveCheck
        }
    }
}

export function mapRunStatusToTaskExecutionState(
    runStatus: AgentRunStatus,
    _attemptStatus?: RunAttemptStatus | null
): TaskExecutionState | null {
    switch (runStatus) {
        case 'WAITING_LOCAL_PICKUP':
            return 'WAITING_LOCAL_PICKUP'
        case 'ACTIVE':
            return 'PICKED_UP'
        case 'BLOCKED':
            return 'BLOCKED'
        case 'COMPLETED':
            return 'COMPLETED'
        case 'FAILED':
            return 'FAILED'
        case 'QUEUED':
        case 'CANCELED':
            return null
        default: {
            const exhaustiveCheck: never = runStatus
            return exhaustiveCheck
        }
    }
}

export function mapTaskExecutionStateToTaskStatus(
    executionState: TaskExecutionState
): Extract<TaskStatus, 'TODO' | 'IN_PROGRESS' | 'DONE'> {
    switch (executionState) {
        case 'WAITING_LOCAL_PICKUP':
        case 'PICKED_UP':
        case 'NEED_MORE_WORK':
        case 'PENDING_REVIEW':
        case 'COMPLETED':
        case 'BLOCKED':
        case 'FAILED':
            return 'IN_PROGRESS'
        default: {
            const exhaustiveCheck: never = executionState
            return exhaustiveCheck
        }
    }
}

export function mapCompletionToAttemptStatus(
    decision: CompletionDecision,
    outcomeStatus: CompletionOutcomeStatus
): RunAttemptStatus {
    if (decision === 'DONE') {
        return 'COMPLETED'
    }

    if (decision === 'NEED_MORE_WORK') {
        return 'FAILED_RETRYABLE'
    }

    switch (outcomeStatus) {
        case 'FAILED_FATAL':
            return 'FAILED_FATAL'
        case 'ABANDONED':
        case 'EXPIRED_PICKUP':
            return 'ABANDONED'
        default:
            return 'BLOCKED'
    }
}

export function buildCompletionJudgmentResult(
    input: CompletionJudgmentSnapshot
): CompletionJudgmentResult {
    switch (input.outcomeStatus) {
        case 'COMPLETED':
            return {
                decision: input.decision,
                outcomeStatus: input.outcomeStatus,
                // Runtime v0.4 keeps completion execution state and business closure decoupled
                // until explicit verification and auto-close gates are implemented.
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'COMPLETED',
                summary: input.summary,
                reasonCode: input.reasonCode ?? null,
            }
        case 'PENDING_REVIEW':
            return {
                decision: input.decision,
                outcomeStatus: input.outcomeStatus,
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'PENDING_REVIEW',
                summary: input.summary,
                reasonCode: input.reasonCode ?? null,
            }
        case 'PARTIAL':
        case 'FAILED_RETRYABLE':
            return {
                decision: input.decision,
                outcomeStatus: input.outcomeStatus,
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'NEED_MORE_WORK',
                summary: input.summary,
                reasonCode: input.reasonCode ?? null,
            }
        case 'FAILED_FATAL':
            return {
                decision: input.decision,
                outcomeStatus: input.outcomeStatus,
                shouldCloseTask: false,
                projectedTaskStatus: 'FAILED',
                projectedExecutionState: 'FAILED',
                summary: input.summary,
                reasonCode: input.reasonCode ?? null,
            }
        case 'BLOCKED_USER_INPUT':
        case 'BLOCKED_ENVIRONMENT':
        case 'EXPIRED_PICKUP':
        case 'ABANDONED':
            return {
                decision: input.decision,
                outcomeStatus: input.outcomeStatus,
                shouldCloseTask: false,
                projectedTaskStatus: 'BLOCKED',
                projectedExecutionState: 'BLOCKED',
                summary: input.summary,
                reasonCode: input.reasonCode ?? null,
            }
        default: {
            const exhaustiveCheck: never = input.outcomeStatus
            return exhaustiveCheck
        }
    }
}
