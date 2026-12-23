import type { CompletionDecision, CompletionOutcomeStatus } from './types'

export const ALLOWED_COMPLETION_OUTCOME_STATUS_BY_DECISION: Record<
    CompletionDecision,
    readonly CompletionOutcomeStatus[]
> = {
    DONE: ['COMPLETED', 'PENDING_REVIEW'],
    NEED_MORE_WORK: ['PARTIAL', 'FAILED_RETRYABLE'],
    BLOCKED: ['BLOCKED_USER_INPUT', 'BLOCKED_ENVIRONMENT', 'FAILED_FATAL', 'EXPIRED_PICKUP', 'ABANDONED'],
}

export function isAllowedCompletionOutcomePairing(
    decision: CompletionDecision,
    outcomeStatus: CompletionOutcomeStatus
): boolean {
    return ALLOWED_COMPLETION_OUTCOME_STATUS_BY_DECISION[decision].includes(outcomeStatus)
}

export function buildCompletionOutcomePairingMismatchMessage(
    decision: CompletionDecision,
    outcomeStatus: CompletionOutcomeStatus
): string {
    return `Completion decision ${decision} 与 outcomeStatus ${outcomeStatus} 不匹配`
}
