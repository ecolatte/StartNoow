import { describe, expect, it } from 'vitest'
import {
    decideStaleRecovery,
    hasExecutionFacts,
} from '../dispatch/stale-recovery-policy'

describe('stale-recovery-policy', () => {
    it('requeues the same attempt when no execution facts exist', () => {
        const decision = decideStaleRecovery({
            attemptStatus: 'LEASED',
            hasPreflightFacts: false,
            hasEventFacts: false,
            hasArtifactFacts: false,
            hasCompletionJudgment: false,
        })

        expect(decision.strategy).toBe('REQUEUE_SAME_ATTEMPT')
        expect(decision.nextAttemptStatus).toBe('DISPATCHED')
        expect(decision.nextRunStatus).toBe('WAITING_LOCAL_PICKUP')
        expect(decision.blockerCode).toBe('LEASE_RECLAIMED')
        expect(decision.shouldReissueBundle).toBe(true)
        expect(decision.requiresFollowUpAttempt).toBe(false)
    })

    it('marks the run blocked when stale recovery happens after execution facts appeared', () => {
        const decision = decideStaleRecovery({
            attemptStatus: 'RUNNING',
            hasPreflightFacts: true,
            hasEventFacts: true,
            hasArtifactFacts: false,
            hasCompletionJudgment: false,
        })

        expect(decision.strategy).toBe('FOLLOW_UP_ATTEMPT_REQUIRED')
        expect(decision.nextAttemptStatus).toBe('ABANDONED')
        expect(decision.nextRunStatus).toBe('WAITING_LOCAL_PICKUP')
        expect(decision.blockerCode).toBe('LEASE_RECLAIMED')
        expect(decision.requiresFollowUpAttempt).toBe(true)
        expect(decision.shouldReissueBundle).toBe(false)
    })

    it('requires manual review when delivery facts already exist', () => {
        const decision = decideStaleRecovery({
            attemptStatus: 'COMPLETED',
            hasPreflightFacts: true,
            hasEventFacts: true,
            hasArtifactFacts: true,
            hasCompletionJudgment: true,
        })

        expect(decision.strategy).toBe('MANUAL_REVIEW_REQUIRED')
        expect(decision.nextAttemptStatus).toBe('ABANDONED')
        expect(decision.nextRunStatus).toBe('BLOCKED')
        expect(decision.blockerCode).toBe('LEASE_RECLAIMED')
        expect(decision.requiresFollowUpAttempt).toBe(false)
        expect(decision.shouldReissueBundle).toBe(false)
    })

    it('detects execution facts from any persisted attempt fact type', () => {
        expect(
            hasExecutionFacts({
                hasPreflightFacts: false,
                hasEventFacts: false,
                hasArtifactFacts: false,
                hasCompletionJudgment: true,
            })
        ).toBe(true)
    })
})
