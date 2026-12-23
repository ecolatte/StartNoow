import { ExecutionThreadRef, RunIntent } from './types'

export interface SkillResolution {
    skillSnapshot: Record<string, unknown>
}

export interface SkillResolver {
    resolve(intent: RunIntent, executionThread: ExecutionThreadRef): Promise<SkillResolution>
}
