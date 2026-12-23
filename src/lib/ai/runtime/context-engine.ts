import { ExecutionThreadRef, RunIntent } from './types'

export interface RuntimeContextResult {
    contextPayload: Record<string, unknown>
    contextSummary?: string | null
    contextVersion?: string | null
    commentIds?: string[]
}

export interface ContextEngine {
    build(intent: RunIntent, executionThread: ExecutionThreadRef): Promise<RuntimeContextResult>
}
