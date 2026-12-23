import type { PendingLocalRunsResponse } from '@/lib/ai/runtime/payload-schemas'
import type {
    ClaudeManualExecutionResult,
    ClaudeManualMcpExecutionController,
} from './claude-manual-mcp-execution'

export interface ClaudeManualMcpWorkerTarget {
    runId?: string
    attemptId?: string
}

export interface ClaudeManualMcpWorkerCycleResult {
    kind: 'executed' | 'idle' | 'target_not_ready' | 'ambiguous'
    target?: {
        runId: string
        attemptId: string
    }
    pending?: PendingLocalRunsResponse['items']
    execution?: ClaudeManualExecutionResult
}

export interface ClaudeManualMcpWorkerOptions {
    target?: ClaudeManualMcpWorkerTarget
    pollIntervalMs?: number
    maxBackoffMs?: number
    onExecuteTarget?: (target: {
        runId: string
        attemptId: string
    }) => Promise<void> | void
    onCycleResult?: (result: ClaudeManualMcpWorkerCycleResult) => Promise<void> | void
    onExecutionError?: (input: {
        error: unknown
        consecutiveErrors: number
    }) => Promise<void> | void
    onBackoff?: (input: {
        error: unknown
        consecutiveErrors: number
        delayMs: number
    }) => Promise<void> | void
    sleep?: (ms: number) => Promise<void>
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => {
        const timer = setTimeout(resolve, ms)
        timer.unref?.()
    })
}

function normalizePollIntervalMs(value: number | undefined): number {
    return Math.max(250, value ?? 5_000)
}

export function computeClaudeManualMcpWorkerBackoffMs(input: {
    pollIntervalMs: number
    consecutiveErrors: number
    maxBackoffMs?: number
}): number {
    const baseIntervalMs = normalizePollIntervalMs(input.pollIntervalMs)
    const maxBackoffMs = Math.max(baseIntervalMs, input.maxBackoffMs ?? 60_000)
    const exponent = Math.max(0, input.consecutiveErrors - 1)
    const delayMs = baseIntervalMs * (2 ** exponent)

    return Math.min(delayMs, maxBackoffMs)
}

export class ClaudeManualMcpWorker {
    private stopped = false

    constructor(
        private readonly controller: Pick<ClaudeManualMcpExecutionController, 'listAssignedTasks' | 'executeAttempt'>,
        private readonly options: ClaudeManualMcpWorkerOptions = {}
    ) { }

    stop(): void {
        this.stopped = true
    }

    private getPollIntervalMs(): number {
        return normalizePollIntervalMs(this.options.pollIntervalMs)
    }

    private resolveExplicitTarget(pending: PendingLocalRunsResponse['items']): {
        runId: string
        attemptId: string
    } | null {
        const runId = this.options.target?.runId
        const attemptId = this.options.target?.attemptId

        if (!runId || !attemptId) {
            return null
        }

        return pending.some(item => item.runId === runId && item.attemptId === attemptId)
            ? { runId, attemptId }
            : null
    }

    async runCycle(): Promise<ClaudeManualMcpWorkerCycleResult> {
        const pendingResponse = await this.controller.listAssignedTasks()
        const explicitTarget = this.resolveExplicitTarget(pendingResponse.items)

        if (this.options.target?.runId && this.options.target?.attemptId && !explicitTarget) {
            const result: ClaudeManualMcpWorkerCycleResult = {
                kind: 'target_not_ready',
                target: {
                    runId: this.options.target.runId,
                    attemptId: this.options.target.attemptId,
                },
                pending: pendingResponse.items,
            }
            await this.options.onCycleResult?.(result)
            return result
        }

        const target =
            explicitTarget
            ?? (
                pendingResponse.items.length === 1
                    ? {
                        runId: pendingResponse.items[0]!.runId,
                        attemptId: pendingResponse.items[0]!.attemptId,
                    }
                    : null
            )

        if (!target) {
            const result: ClaudeManualMcpWorkerCycleResult = {
                kind: pendingResponse.items.length === 0 ? 'idle' : 'ambiguous',
                pending: pendingResponse.items,
            }
            await this.options.onCycleResult?.(result)
            return result
        }

        await this.options.onExecuteTarget?.(target)
        const execution = await this.controller.executeAttempt(target)
        const result: ClaudeManualMcpWorkerCycleResult = {
            kind: 'executed',
            target,
            pending: pendingResponse.items,
            execution,
        }
        await this.options.onCycleResult?.(result)
        return result
    }

    async runLoop(options: {
        once?: boolean
    } = {}): Promise<void> {
        const intervalMs = this.getPollIntervalMs()
        const sleepFn = this.options.sleep ?? sleep
        let consecutiveErrors = 0

        do {
            try {
                await this.runCycle()
                consecutiveErrors = 0

                if (options.once || this.stopped) {
                    return
                }

                await sleepFn(intervalMs)
            } catch (error) {
                consecutiveErrors += 1
                await this.options.onExecutionError?.({
                    error,
                    consecutiveErrors,
                })

                if (options.once || this.stopped) {
                    throw error
                }

                const delayMs = computeClaudeManualMcpWorkerBackoffMs({
                    pollIntervalMs: intervalMs,
                    consecutiveErrors,
                    maxBackoffMs: this.options.maxBackoffMs,
                })
                await this.options.onBackoff?.({
                    error,
                    consecutiveErrors,
                    delayMs,
                })

                if (this.stopped) {
                    return
                }

                await sleepFn(delayMs)
            }
        } while (!this.stopped)
    }
}
