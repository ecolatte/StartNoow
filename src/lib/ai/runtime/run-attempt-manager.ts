import { AgentRunRef, RunAttemptRef } from './types'

export interface CreateRunAttemptInput {
    run: AgentRunRef
    reason?: string | null
}

export interface ReissueRunBundleInput {
    attempt: RunAttemptRef
    reason?: string | null
}

export interface RunAttemptManager {
    createAttempt(input: CreateRunAttemptInput): Promise<RunAttemptRef>
    reissueBundle(input: ReissueRunBundleInput): Promise<RunAttemptRef>
    markAttemptStatus(attemptId: string, status: RunAttemptRef['status']): Promise<RunAttemptRef>
}
