import { CompletionJudgmentInput, CompletionJudgmentResult } from './types'

export interface CompletionJudge {
    judge(input: CompletionJudgmentInput): Promise<CompletionJudgmentResult>
}
