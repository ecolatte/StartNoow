import { buildCompletionJudgmentResult } from './projection-mapping'
import {
    buildCompletionOutcomePairingMismatchMessage,
    isAllowedCompletionOutcomePairing,
} from './completion-decision-pairing'
import { RuntimeRouteError } from './runtime-errors'
import type { CompletionJudge } from './completion-judge'
import type {
    CompletionJudgmentInput,
    CompletionJudgmentResult,
} from './types'

function assertDecisionOutcomePairing(
    decision: CompletionJudgmentInput['completion']['decision'],
    outcomeStatus: CompletionJudgmentInput['completion']['outcomeStatus']
) {
    if (!isAllowedCompletionOutcomePairing(decision, outcomeStatus)) {
        throw new RuntimeRouteError(
            400,
            buildCompletionOutcomePairingMismatchMessage(decision, outcomeStatus)
        )
    }
}

export class PrismaCompletionJudge implements CompletionJudge {
    async judge(input: CompletionJudgmentInput): Promise<CompletionJudgmentResult> {
        const { completion, latestProjectedState } = input

        assertDecisionOutcomePairing(completion.decision, completion.outcomeStatus)

        return buildCompletionJudgmentResult({
            decision: completion.decision,
            outcomeStatus: completion.outcomeStatus,
            summary: completion.summary,
            reasonCode: completion.reasonCode ?? latestProjectedState?.blockerCode ?? null,
        })
    }
}
