import type { AgentRunStatus, PickupLeaseStatus, RunAttemptStatus } from '../types'

export type StaleRecoveryBlockerCode = 'LEASE_EXPIRED' | 'LEASE_RECLAIMED'

export interface StaleRecoveryFactSummary {
    attemptStatus: RunAttemptStatus
    hasPreflightFacts: boolean
    hasEventFacts: boolean
    hasArtifactFacts: boolean
    hasCompletionJudgment: boolean
}

export interface StaleRecoveryDecision {
    strategy: 'REQUEUE_SAME_ATTEMPT' | 'FOLLOW_UP_ATTEMPT_REQUIRED' | 'MANUAL_REVIEW_REQUIRED'
    nextAttemptStatus: RunAttemptStatus
    nextRunStatus: AgentRunStatus
    nextLeaseStatus: Extract<PickupLeaseStatus, 'EXPIRED' | 'RECLAIMED'>
    blockerCode: StaleRecoveryBlockerCode
    requiresFollowUpAttempt: boolean
    shouldReissueBundle: boolean
}

function toStaleRecoveryBlockerCode(
    leaseStatus: Extract<PickupLeaseStatus, 'EXPIRED' | 'RECLAIMED'>
): StaleRecoveryBlockerCode {
    return leaseStatus === 'EXPIRED' ? 'LEASE_EXPIRED' : 'LEASE_RECLAIMED'
}

export function hasExecutionFacts(summary: Omit<StaleRecoveryFactSummary, 'attemptStatus'>): boolean {
    return (
        summary.hasPreflightFacts ||
        summary.hasEventFacts ||
        summary.hasArtifactFacts ||
        summary.hasCompletionJudgment
    )
}

export function decideStaleRecovery(
    summary: StaleRecoveryFactSummary
): StaleRecoveryDecision {
    if (!hasExecutionFacts(summary)) {
        const nextLeaseStatus: StaleRecoveryDecision['nextLeaseStatus'] = 'RECLAIMED'
        return {
            strategy: 'REQUEUE_SAME_ATTEMPT',
            nextAttemptStatus: 'DISPATCHED',
            nextRunStatus: 'WAITING_LOCAL_PICKUP',
            nextLeaseStatus,
            blockerCode: toStaleRecoveryBlockerCode(nextLeaseStatus),
            requiresFollowUpAttempt: false,
            shouldReissueBundle: true,
        }
    }

    if (summary.hasCompletionJudgment || summary.hasArtifactFacts) {
        const nextLeaseStatus: StaleRecoveryDecision['nextLeaseStatus'] = 'RECLAIMED'
        return {
            strategy: 'MANUAL_REVIEW_REQUIRED',
            nextAttemptStatus: 'ABANDONED',
            nextRunStatus: 'BLOCKED',
            nextLeaseStatus,
            blockerCode: toStaleRecoveryBlockerCode(nextLeaseStatus),
            requiresFollowUpAttempt: false,
            shouldReissueBundle: false,
        }
    }

    const nextLeaseStatus: StaleRecoveryDecision['nextLeaseStatus'] = 'RECLAIMED'
    return {
        strategy: 'FOLLOW_UP_ATTEMPT_REQUIRED',
        nextAttemptStatus: 'ABANDONED',
        nextRunStatus: 'WAITING_LOCAL_PICKUP',
        nextLeaseStatus,
        blockerCode: toStaleRecoveryBlockerCode(nextLeaseStatus),
        requiresFollowUpAttempt: true,
        shouldReissueBundle: false,
    }
}
