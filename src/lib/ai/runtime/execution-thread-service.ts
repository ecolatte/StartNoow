import { ExecutionThreadRef, RunIntent } from './types'

export interface ExecutionThreadService {
    resolve(intent: RunIntent): Promise<ExecutionThreadRef>
}
