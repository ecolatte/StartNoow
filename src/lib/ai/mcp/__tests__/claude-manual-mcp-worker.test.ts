import { describe, expect, it, vi } from 'vitest'
import { ClaudeManualMcpWorker, computeClaudeManualMcpWorkerBackoffMs } from '../claude-manual-mcp-worker'

describe('ClaudeManualMcpWorker', () => {
    it('computes capped exponential backoff from the poll interval', () => {
        expect(computeClaudeManualMcpWorkerBackoffMs({
            pollIntervalMs: 500,
            consecutiveErrors: 1,
        })).toBe(500)
        expect(computeClaudeManualMcpWorkerBackoffMs({
            pollIntervalMs: 500,
            consecutiveErrors: 2,
        })).toBe(1_000)
        expect(computeClaudeManualMcpWorkerBackoffMs({
            pollIntervalMs: 500,
            consecutiveErrors: 3,
        })).toBe(2_000)
        expect(computeClaudeManualMcpWorkerBackoffMs({
            pollIntervalMs: 500,
            consecutiveErrors: 10,
            maxBackoffMs: 3_000,
        })).toBe(3_000)
    })

    it('executes the explicit target when it is present in the pending list', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                    {
                        runId: 'run_2',
                        attemptId: 'attempt_2',
                    },
                ],
            }),
            executeAttempt: vi.fn().mockResolvedValue({
                kind: 'executed',
            }),
        }
        const worker = new ClaudeManualMcpWorker(controller, {
            target: {
                runId: 'run_2',
                attemptId: 'attempt_2',
            },
        })

        const result = await worker.runCycle()

        expect(controller.executeAttempt).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
        })
        expect(result).toEqual(expect.objectContaining({
            kind: 'executed',
            target: {
                runId: 'run_2',
                attemptId: 'attempt_2',
            },
        }))
    })

    it('auto-executes the only pending attempt when there is exactly one candidate', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                ],
            }),
            executeAttempt: vi.fn().mockResolvedValue({
                kind: 'executed',
            }),
        }
        const worker = new ClaudeManualMcpWorker(controller)

        const result = await worker.runCycle()

        expect(controller.executeAttempt).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })
        expect(result.kind).toBe('executed')
    })

    it('invokes onExecuteTarget before starting execution', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                ],
            }),
            executeAttempt: vi.fn().mockResolvedValue({
                kind: 'executed',
            }),
        }
        const callOrder: string[] = []
        const worker = new ClaudeManualMcpWorker(controller, {
            onExecuteTarget: vi.fn().mockImplementation(async () => {
                callOrder.push('hook')
            }),
        })
        controller.executeAttempt.mockImplementationOnce(async () => {
            callOrder.push('execute')
            return { kind: 'executed' }
        })

        await worker.runCycle()

        expect(callOrder).toEqual(['hook', 'execute'])
    })

    it('stays idle when there are no pending attempts', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [],
            }),
            executeAttempt: vi.fn(),
        }
        const worker = new ClaudeManualMcpWorker(controller)

        const result = await worker.runCycle()

        expect(controller.executeAttempt).not.toHaveBeenCalled()
        expect(result).toEqual({
            kind: 'idle',
            pending: [],
        })
    })

    it('refuses to auto-pick when multiple pending attempts exist without an explicit target', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                    {
                        runId: 'run_2',
                        attemptId: 'attempt_2',
                    },
                ],
            }),
            executeAttempt: vi.fn(),
        }
        const worker = new ClaudeManualMcpWorker(controller)

        const result = await worker.runCycle()

        expect(controller.executeAttempt).not.toHaveBeenCalled()
        expect(result).toEqual(expect.objectContaining({
            kind: 'ambiguous',
            pending: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                },
                {
                    runId: 'run_2',
                    attemptId: 'attempt_2',
                },
            ],
        }))
    })

    it('backs off after execution errors and resets to the poll interval after a successful cycle', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                ],
            }),
            executeAttempt: vi.fn()
                .mockRejectedValueOnce(new Error('boom_1'))
                .mockRejectedValueOnce(new Error('boom_2'))
                .mockResolvedValue({
                    kind: 'executed',
                }),
        }
        const sleepCalls: number[] = []
        const onExecutionError = vi.fn()
        const onBackoff = vi.fn()
        const worker = new ClaudeManualMcpWorker(controller, {
            pollIntervalMs: 500,
            maxBackoffMs: 2_000,
            onExecutionError,
            onBackoff,
            sleep: async ms => {
                sleepCalls.push(ms)
                if (sleepCalls.length >= 3) {
                    worker.stop()
                }
            },
        })

        await worker.runLoop()

        expect(controller.executeAttempt).toHaveBeenCalledTimes(3)
        expect(onExecutionError).toHaveBeenCalledTimes(2)
        expect(onBackoff).toHaveBeenNthCalledWith(1, expect.objectContaining({
            consecutiveErrors: 1,
            delayMs: 500,
        }))
        expect(onBackoff).toHaveBeenNthCalledWith(2, expect.objectContaining({
            consecutiveErrors: 2,
            delayMs: 1_000,
        }))
        expect(sleepCalls).toEqual([500, 1_000, 500])
    })

    it('rethrows cycle errors immediately in once mode', async () => {
        const controller = {
            listAssignedTasks: vi.fn().mockResolvedValue({
                items: [
                    {
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                    },
                ],
            }),
            executeAttempt: vi.fn().mockRejectedValue(new Error('boom_once')),
        }
        const sleep = vi.fn()
        const worker = new ClaudeManualMcpWorker(controller, {
            pollIntervalMs: 500,
            sleep,
        })

        await expect(worker.runLoop({
            once: true,
        })).rejects.toThrow('boom_once')
        expect(sleep).not.toHaveBeenCalled()
    })
})
