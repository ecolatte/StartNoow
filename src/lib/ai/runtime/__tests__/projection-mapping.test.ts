import { describe, expect, it } from 'vitest'
import {
    buildCompletionJudgmentResult,
    mapAttemptStatusToRunStatus,
    mapCompletionToAttemptStatus,
    normalizeRuntimeStage,
} from '../projection-mapping'

describe('projection-mapping', () => {
    it('maps retryable attempt states back to waiting pickup', () => {
        expect(mapAttemptStatusToRunStatus('FAILED_RETRYABLE')).toBe('WAITING_LOCAL_PICKUP')
        expect(mapCompletionToAttemptStatus('NEED_MORE_WORK', 'FAILED_RETRYABLE')).toBe('FAILED_RETRYABLE')
    })

    it('blocks abandoned attempts when manual review is required', () => {
        expect(
            mapAttemptStatusToRunStatus('ABANDONED', {
                abandonedRequiresManualReview: true,
            })
        ).toBe('BLOCKED')
    })

    it('keeps pending review tasks open by default', () => {
        const result = buildCompletionJudgmentResult({
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            summary: 'Need a human sign-off before closing',
        })

        expect(result.projectedExecutionState).toBe('PENDING_REVIEW')
        expect(result.shouldCloseTask).toBe(false)
        expect(result.projectedTaskStatus).toBe('IN_PROGRESS')
    })

    it('keeps completed outcomes open until auto-close gates are satisfied', () => {
        const result = buildCompletionJudgmentResult({
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            summary: 'Delivered and awaiting closure gate evaluation',
        })

        expect(result.projectedExecutionState).toBe('COMPLETED')
        expect(result.shouldCloseTask).toBe(false)
        expect(result.projectedTaskStatus).toBe('IN_PROGRESS')
    })

    it('normalizes client stage aliases into canonical runtime stages', () => {
        expect(normalizeRuntimeStage('ACTING')).toBe('RUNNING')
        expect(normalizeRuntimeStage('delivery')).toBe('DELIVERING')
    })
})
