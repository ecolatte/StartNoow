import { NormalizedEvent, ProjectedRunState } from './types'

export interface RuntimeProjector {
    project(state: ProjectedRunState | null, events: NormalizedEvent[]): Promise<ProjectedRunState>
}
