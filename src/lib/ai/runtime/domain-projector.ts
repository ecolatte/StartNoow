import { CompletionJudgmentResult, ProjectedRunState } from './types'

export interface DomainProjector {
    project(projectedState: ProjectedRunState, completion?: CompletionJudgmentResult | null): Promise<void>
}
