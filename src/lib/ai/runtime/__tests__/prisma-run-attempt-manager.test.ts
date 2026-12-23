import { describe, expect, it, vi } from 'vitest'
import { PrismaRunAttemptManager } from '../prisma-run-attempt-manager'
import type { AgentRunRef } from '../types'

describe('PrismaRunAttemptManager', () => {
    const run: AgentRunRef = {
        id: 'run_1',
        executionThreadId: 'thread_1',
        taskId: 'task_1',
        workspaceId: 'workspace_1',
        employeeId: 'employee_1',
        status: 'ACTIVE',
    }

    it('creates a follow-up attempt with incremented attemptNo and updates execution thread pointers', async () => {
        const findFirst = vi.fn().mockResolvedValue({
            attemptNo: 2,
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            envelopeVersion: '2026-04-15',
        })
        const create = vi.fn().mockResolvedValue({
            id: 'attempt_3',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 3,
            status: 'CREATED',
        })
        const updateExecutionThread = vi.fn().mockResolvedValue(undefined)

        const manager = new PrismaRunAttemptManager(
            {
                runAttempt: {
                    findFirst,
                    create,
                },
                executionThread: {
                    update: updateExecutionThread,
                },
            } as never
        )

        const createdAttempt = await manager.createAttempt({
            run,
            reason: 'STALE_RECOVERY_RETRY',
        })

        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    runId: 'run_1',
                    executionThreadId: 'thread_1',
                    attemptNo: 3,
                    status: 'CREATED',
                    retryReason: 'STALE_RECOVERY_RETRY',
                    dispatchMode: 'USER_MANUAL_MCP',
                }),
            })
        )
        expect(updateExecutionThread).toHaveBeenCalledWith({
            where: { id: 'thread_1' },
            data: {
                lastRunId: 'run_1',
                lastAttemptId: 'attempt_3',
            },
        })
        expect(createdAttempt).toEqual({
            id: 'attempt_3',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 3,
            status: 'CREATED',
        })
    })
})
