import { describe, expect, it } from 'vitest'
import { PrismaCompletionJudge } from '../prisma-completion-judge'

const judge = new PrismaCompletionJudge()

describe('PrismaCompletionJudge', () => {
    it('accepts canonical DONE -> PENDING_REVIEW completion pairings', async () => {
        const result = await judge.judge({
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'ACTIVE',
            },
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'RUNNING',
            },
            completion: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 1,
                bundleSequence: 2,
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Need human sign-off before closure',
            },
            artifacts: [],
            latestProjectedState: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                runStatus: 'ACTIVE',
                attemptStatus: 'RUNNING',
                currentStage: 'DELIVERING',
                blockerCode: null,
                latestSummary: null,
                taskExecutionState: null,
            },
        })

        expect(result).toEqual({
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            shouldCloseTask: false,
            projectedTaskStatus: 'IN_PROGRESS',
            projectedExecutionState: 'PENDING_REVIEW',
            summary: 'Need human sign-off before closure',
            reasonCode: null,
        })
    })

    it('rejects non-canonical decision and outcome pairings', async () => {
        await expect(() =>
            judge.judge({
                run: {
                    id: 'run_1',
                    executionThreadId: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_1',
                    status: 'ACTIVE',
                },
                attempt: {
                    id: 'attempt_1',
                    runId: 'run_1',
                    executionThreadId: 'thread_1',
                    attemptNo: 1,
                    status: 'RUNNING',
                },
                completion: {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    pickupLeaseVersion: 1,
                    bundleSequence: 2,
                    decision: 'DONE',
                    outcomeStatus: 'BLOCKED_ENVIRONMENT',
                    summary: 'Blocked by missing runtime dependency',
                },
                artifacts: [],
                latestProjectedState: null,
            })
        ).rejects.toMatchObject({
            status: 400,
            message: 'Completion decision DONE 与 outcomeStatus BLOCKED_ENVIRONMENT 不匹配',
        })
    })
})
