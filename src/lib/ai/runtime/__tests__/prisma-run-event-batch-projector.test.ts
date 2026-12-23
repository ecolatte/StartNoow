import { describe, expect, it, vi } from 'vitest'
import {
    PrismaRunEventBatchProjector,
    RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
} from '../prisma-run-event-batch-projector'

describe('PrismaRunEventBatchProjector', () => {
    it('projects preflight-reported batches into active preflight state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_preflight',
            runId: 'run_preflight',
            attemptId: 'attempt_preflight',
            source: 'runtime-client',
            payload: {
                events: [
                    {
                        eventId: 'evt_preflight',
                        eventVersion: '1',
                        category: 'CONTROL',
                        type: 'PREFLIGHT_REPORTED',
                        stage: 'PREFLIGHT',
                        summary: 'Local checks passed',
                        occurredAt: '2026-04-16T07:00:00.000Z',
                        payload: {
                            attemptStatus: 'PREFLIGHT_REPORTED',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T07:00:00.000Z'),
            attempt: {
                id: 'attempt_preflight',
                attemptNo: 1,
                status: 'LEASED',
                startedAt: new Date('2026-04-16T06:59:00.000Z'),
                executionThreadId: 'thread_preflight',
                run: {
                    id: 'run_preflight',
                    taskId: 'task_preflight',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_preflight',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_preflight' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_preflight')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_preflight' },
                data: expect.objectContaining({
                    status: 'PREFLIGHT_REPORTED',
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_preflight' },
                data: expect.objectContaining({
                    status: 'ACTIVE',
                    currentStage: 'PREFLIGHT',
                    summary: 'Local checks passed',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_preflight' },
                data: expect.objectContaining({
                    executionState: 'PICKED_UP',
                    executionSummary: 'Local checks passed',
                }),
            })
        )
        expect(projectedState?.attemptStatus).toBe('PREFLIGHT_REPORTED')
    })

    it('projects session-bound batches into runtime session linkage and thread state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_session_bound',
            runId: 'run_session',
            attemptId: 'attempt_session',
            source: 'runtime-client',
            payload: {
                events: [
                    {
                        eventId: 'evt_session_bound',
                        eventVersion: '1',
                        category: 'CONTROL',
                        type: 'SESSION_BOUND',
                        stage: 'RUNNING',
                        summary: 'Runtime session bound for CLAUDE_CODE',
                        occurredAt: '2026-04-22T08:00:00.000Z',
                        payload: {
                            runtimeSessionRef: 'session_claude_1',
                            hostExecutionRef: 'host_exec_1',
                            logicalSessionId: 'logical_session_claude_1',
                            resumable: true,
                            resumeTokenPresent: true,
                            runtimeEngine: 'CLAUDE_CODE',
                            startedAt: '2026-04-22T08:00:00.000Z',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-22T08:00:00.000Z'),
            attempt: {
                id: 'attempt_session',
                attemptNo: 1,
                status: 'LEASED',
                startedAt: null,
                executionThreadId: 'thread_session',
                run: {
                    id: 'run_session',
                    taskId: 'task_session',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_session',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const executionThreadUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_session' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            executionThread: {
                update: executionThreadUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_session_bound')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_session' },
                data: expect.objectContaining({
                    status: 'RUNNING',
                    runtimeSessionRef: 'session_claude_1',
                    hostExecutionRef: 'host_exec_1',
                    runtimeLogicalSessionId: 'logical_session_claude_1',
                    runtimeSessionResumable: true,
                    runtimeResumeTokenPresent: true,
                    startedAt: new Date('2026-04-22T08:00:00.000Z'),
                }),
            })
        )
        expect(executionThreadUpdate).toHaveBeenCalledWith({
            where: { id: 'thread_session' },
            data: {
                lastRuntimeSessionRef: 'session_claude_1',
                lastRuntimeEngine: 'CLAUDE_CODE',
                lastRuntimeLogicalSessionId: 'logical_session_claude_1',
                lastRuntimeSessionResumable: true,
                lastRuntimeResumeTokenPresent: true,
            },
        })
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_session' },
                data: expect.objectContaining({
                    status: 'ACTIVE',
                    currentStage: 'RUNNING',
                    startedAt: new Date('2026-04-22T08:00:00.000Z'),
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_session' },
                data: expect.objectContaining({
                    executionState: 'PICKED_UP',
                }),
            })
        )
        expect(projectedState).toEqual({
            runId: 'run_session',
            attemptId: 'attempt_session',
            runStatus: 'ACTIVE',
            attemptStatus: 'RUNNING',
            currentStage: 'RUNNING',
            blockerCode: null,
            latestSummary: null,
            taskExecutionState: 'PICKED_UP',
        })
    })

    it('replays projector-eligible stage events into attempt, run, and task state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_1',
            runId: 'run_1',
            attemptId: 'attempt_1',
            source: 'runtime-client',
            payload: {
                events: [
                    {
                        eventId: 'evt_1',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'STAGE_CHANGED',
                        stage: 'ACTING',
                        summary: 'Applying patch',
                        occurredAt: '2026-04-16T04:00:00.000Z',
                        payload: {
                            startedAt: '2026-04-16T03:59:45.000Z',
                        },
                    },
                    {
                        eventId: 'evt_2',
                        eventVersion: '1',
                        category: 'DELIVERY',
                        type: 'SUMMARY_UPDATED',
                        summary: 'Patch applied successfully',
                        occurredAt: '2026-04-16T04:01:00.000Z',
                    },
                ],
            },
            createdAt: new Date('2026-04-16T04:00:00.000Z'),
            attempt: {
                id: 'attempt_1',
                attemptNo: 1,
                status: 'LEASED',
                startedAt: null,
                executionThreadId: 'thread_1',
                run: {
                    id: 'run_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_1',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_1')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_1' },
                data: expect.objectContaining({
                    status: 'RUNNING',
                    startedAt: new Date('2026-04-16T03:59:45.000Z'),
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_1' },
                data: expect.objectContaining({
                    status: 'ACTIVE',
                    currentStage: 'RUNNING',
                    summary: 'Patch applied successfully',
                    startedAt: new Date('2026-04-16T03:59:45.000Z'),
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_1' },
                data: expect.objectContaining({
                    executionState: 'PICKED_UP',
                    executionSummary: 'Patch applied successfully',
                }),
            })
        )
        expect(runEventBatchUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'batch_1' },
                data: expect.objectContaining({
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                }),
            })
        )
        expect(projectedState?.runStatus).toBe('ACTIVE')
    })

    it('projects delivery-ready batches into delivering runtime state before final judgment', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_delivery_ready',
            runId: 'run_delivery',
            attemptId: 'attempt_delivery',
            source: 'runtime-server',
            payload: {
                events: [
                    {
                        eventId: 'srv_evt:attempt_delivery:delivery_ready:1',
                        eventVersion: '1',
                        category: 'DELIVERY',
                        type: 'DELIVERY_READY',
                        stage: 'DELIVERING',
                        summary: 'Delivered and waiting for review',
                        occurredAt: '2026-04-16T04:05:00.000Z',
                        payload: {
                            decision: 'DONE',
                            outcomeStatus: 'PENDING_REVIEW',
                            deliveryAcceptedAt: '2026-04-16T04:05:00.000Z',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T04:05:00.000Z'),
            attempt: {
                id: 'attempt_delivery',
                attemptNo: 1,
                status: 'RUNNING',
                startedAt: new Date('2026-04-16T04:00:00.000Z'),
                executionThreadId: 'thread_delivery',
                run: {
                    id: 'run_delivery',
                    taskId: 'task_delivery',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_delivery',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_delivery' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_delivery_ready')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_delivery' },
                data: expect.objectContaining({
                    status: 'RUNNING',
                    startedAt: new Date('2026-04-16T04:00:00.000Z'),
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_delivery' },
                data: expect.objectContaining({
                    status: 'ACTIVE',
                    currentStage: 'DELIVERING',
                    summary: 'Delivered and waiting for review',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_delivery' },
                data: expect.objectContaining({
                    executionState: 'PICKED_UP',
                    executionSummary: 'Delivered and waiting for review',
                }),
            })
        )
        expect(projectedState).toEqual({
            runId: 'run_delivery',
            attemptId: 'attempt_delivery',
            runStatus: 'ACTIVE',
            attemptStatus: 'RUNNING',
            currentStage: 'DELIVERING',
            blockerCode: null,
            latestSummary: 'Delivered and waiting for review',
            taskExecutionState: 'PICKED_UP',
        })
    })

    it('projects blocker-reported batches into blocked runtime and task state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_blocker',
            runId: 'run_blocker',
            attemptId: 'attempt_blocker',
            source: 'runtime-client',
            payload: {
                events: [
                    {
                        eventId: 'evt_blocker',
                        eventVersion: '1',
                        category: 'CONTROL',
                        type: 'BLOCKER_REPORTED',
                        stage: 'BLOCKED',
                        summary: 'Missing git credential',
                        occurredAt: '2026-04-16T07:05:00.000Z',
                        payload: {
                            blockerCode: 'MISSING_GIT_CREDENTIAL',
                            summary: 'Missing git credential',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T07:05:00.000Z'),
            attempt: {
                id: 'attempt_blocker',
                attemptNo: 2,
                status: 'RUNNING',
                startedAt: new Date('2026-04-16T07:00:00.000Z'),
                executionThreadId: 'thread_blocker',
                run: {
                    id: 'run_blocker',
                    taskId: 'task_blocker',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_blocker',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_blocker' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_blocker')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_blocker' },
                data: expect.objectContaining({
                    status: 'BLOCKED',
                    errorMessage: 'Missing git credential',
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_blocker' },
                data: expect.objectContaining({
                    status: 'BLOCKED',
                    currentStage: 'BLOCKED',
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    blockerSummary: 'Missing git credential',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_blocker' },
                data: expect.objectContaining({
                    executionState: 'BLOCKED',
                    executionBlockerCode: 'MISSING_GIT_CREDENTIAL',
                }),
            })
        )
        expect(projectedState?.runStatus).toBe('BLOCKED')
    })

    it('marks audit-only lease-renewed batches as projected without mutating runtime state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_2',
            runId: 'run_2',
            attemptId: 'attempt_2',
            source: 'runtime-client',
            payload: {
                events: [
                    {
                        eventId: 'evt_3',
                        eventVersion: '1',
                        type: 'LEASE_RENEWED',
                        category: 'CONTROL',
                        summary: 'Lease renewed',
                        occurredAt: '2026-04-16T05:00:00.000Z',
                        payload: {
                            attemptStatus: 'RUNNING',
                            pickupLeaseVersion: 3,
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T05:00:00.000Z'),
            attempt: {
                id: 'attempt_2',
                attemptNo: 2,
                status: 'RUNNING',
                startedAt: new Date('2026-04-16T04:58:00.000Z'),
                executionThreadId: 'thread_2',
                run: {
                    id: 'run_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_2',
                },
            },
        })
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const taskUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: vi.fn(),
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_2')

        expect(projectedState).toBeNull()
        expect(runAttemptUpdate).not.toHaveBeenCalled()
        expect(agentRunUpdate).not.toHaveBeenCalled()
        expect(taskUpdate).not.toHaveBeenCalled()
        expect(runEventBatchUpdate).toHaveBeenCalledTimes(1)
    })

    it('projects completion judged events into run outcome and closes task when appropriate', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_3',
            runId: 'run_3',
            attemptId: 'attempt_3',
            source: 'runtime-server',
            payload: {
                events: [
                    {
                        eventId: 'evt_4',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'COMPLETION_JUDGED',
                        stage: 'COMPLETED',
                        summary: 'Delivered and verified',
                        occurredAt: '2026-04-16T06:05:00.000Z',
                        payload: {
                            decision: 'DONE',
                            outcomeStatus: 'COMPLETED',
                            attemptStatus: 'COMPLETED',
                            judgedAt: '2026-04-16T06:05:00.000Z',
                            finishedAt: '2026-04-16T06:05:00.000Z',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T06:05:00.000Z'),
            attempt: {
                id: 'attempt_3',
                attemptNo: 3,
                status: 'COMPLETED',
                startedAt: new Date('2026-04-16T06:00:00.000Z'),
                executionThreadId: 'thread_3',
                run: {
                    id: 'run_3',
                    taskId: 'task_3',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_3',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_3' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        await projector.projectBatch('batch_3')

        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_3' },
                data: expect.objectContaining({
                    status: 'COMPLETED',
                    latestCompletionDecision: 'DONE',
                    latestOutcomeStatus: 'COMPLETED',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_3' },
                data: expect.objectContaining({
                    executionState: 'COMPLETED',
                    latestOutcomeStatus: 'COMPLETED',
                }),
            })
        )
    })

    it('replays canceled server events even when attempt is already terminal', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_4',
            runId: 'run_4',
            attemptId: 'attempt_4',
            source: 'runtime-server',
            payload: {
                events: [
                    {
                        eventId: 'evt_5',
                        eventVersion: '1',
                        category: 'LIFECYCLE',
                        type: 'RUN_CANCELED',
                        summary: 'Canceled by operator',
                        occurredAt: '2026-04-16T06:06:00.000Z',
                        payload: {
                            attemptStatus: 'CANCELED',
                            canceledAt: '2026-04-16T06:06:00.000Z',
                            reason: 'Canceled by operator',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T06:06:00.000Z'),
            attempt: {
                id: 'attempt_4',
                attemptNo: 4,
                status: 'CANCELED',
                startedAt: new Date('2026-04-16T06:00:00.000Z'),
                executionThreadId: 'thread_4',
                run: {
                    id: 'run_4',
                    taskId: 'task_4',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_4',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_4' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_4')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_4' },
                data: expect.objectContaining({
                    status: 'CANCELED',
                    canceledAt: new Date('2026-04-16T06:06:00.000Z'),
                    errorMessage: 'Canceled by operator',
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_4' },
                data: expect.objectContaining({
                    status: 'CANCELED',
                    currentAttemptId: 'attempt_4',
                    currentAttemptNo: 4,
                    summary: 'Canceled by operator',
                    canceledAt: new Date('2026-04-16T06:06:00.000Z'),
                }),
            })
        )
        expect(taskUpdate).not.toHaveBeenCalled()
        expect(projectedState?.runStatus).toBe('CANCELED')
    })

    it('projects stale lease expiry back to waiting pickup on the same attempt', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_lease_requeue',
            runId: 'run_5',
            attemptId: 'attempt_5',
            source: 'runtime-server',
            payload: {
                events: [
                    {
                        eventId: 'evt_lease_requeue',
                        eventVersion: '1',
                        category: 'CONTROL',
                        type: 'LEASE_EXPIRED',
                        stage: 'PICKUP',
                        summary: 'Stale lease expired and attempt returned to pending pickup',
                        occurredAt: '2026-04-16T06:10:00.000Z',
                        payload: {
                            attemptStatus: 'DISPATCHED',
                            leaseStatus: 'RECLAIMED',
                            expiredPickupLeaseVersion: 3,
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T06:10:00.000Z'),
            attempt: {
                id: 'attempt_5',
                attemptNo: 5,
                status: 'RUNNING',
                startedAt: new Date('2026-04-16T06:00:00.000Z'),
                executionThreadId: 'thread_5',
                run: {
                    id: 'run_5',
                    taskId: 'task_5',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_5',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_5' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_lease_requeue')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_5' },
                data: expect.objectContaining({
                    status: 'DISPATCHED',
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_5' },
                data: expect.objectContaining({
                    status: 'WAITING_LOCAL_PICKUP',
                    currentStage: 'PICKUP',
                    summary: 'Stale lease expired and attempt returned to pending pickup',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_5' },
                data: expect.objectContaining({
                    executionState: 'WAITING_LOCAL_PICKUP',
                }),
            })
        )
        expect(projectedState?.attemptStatus).toBe('DISPATCHED')
        expect(projectedState?.runStatus).toBe('WAITING_LOCAL_PICKUP')
    })

    it('replays stale lease expiry into abandoned manual-review state', async () => {
        const runEventBatchFindUnique = vi.fn().mockResolvedValue({
            id: 'batch_lease_review',
            runId: 'run_6',
            attemptId: 'attempt_6',
            source: 'runtime-server',
            payload: {
                events: [
                    {
                        eventId: 'evt_lease_review',
                        eventVersion: '1',
                        category: 'CONTROL',
                        type: 'LEASE_EXPIRED',
                        stage: 'BLOCKED',
                        summary: 'Stale lease expired and requires manual review',
                        occurredAt: '2026-04-16T06:12:00.000Z',
                        payload: {
                            attemptStatus: 'ABANDONED',
                            leaseStatus: 'RECLAIMED',
                            expiredPickupLeaseVersion: 4,
                            blockerCode: 'LEASE_RECLAIMED',
                            abandonedRequiresManualReview: true,
                            abandonedAt: '2026-04-16T06:12:00.000Z',
                        },
                    },
                ],
            },
            createdAt: new Date('2026-04-16T06:12:00.000Z'),
            attempt: {
                id: 'attempt_6',
                attemptNo: 6,
                status: 'ABANDONED',
                startedAt: new Date('2026-04-16T06:00:00.000Z'),
                executionThreadId: 'thread_6',
                run: {
                    id: 'run_6',
                    taskId: 'task_6',
                    workspaceId: 'workspace_1',
                    executionThreadId: 'thread_6',
                },
            },
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_6' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)

        const projector = new PrismaRunEventBatchProjector({
            runEventBatch: {
                findUnique: runEventBatchFindUnique,
                update: runEventBatchUpdate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
            agentRun: {
                update: agentRunUpdate,
                findUnique: agentRunFindUnique,
            },
            task: {
                update: taskUpdate,
            },
        } as never)

        const projectedState = await projector.projectBatch('batch_lease_review')

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_6' },
                data: expect.objectContaining({
                    status: 'ABANDONED',
                    abandonedAt: new Date('2026-04-16T06:12:00.000Z'),
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_6' },
                data: expect.objectContaining({
                    status: 'BLOCKED',
                    currentStage: 'BLOCKED',
                    blockerCode: 'LEASE_RECLAIMED',
                    blockerSummary: 'Stale lease expired and requires manual review',
                }),
            })
        )
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_6' },
                data: expect.objectContaining({
                    executionState: 'BLOCKED',
                    executionBlockerCode: 'LEASE_RECLAIMED',
                    executionSummary: 'Stale lease expired and requires manual review',
                }),
            })
        )
        expect(projectedState?.attemptStatus).toBe('ABANDONED')
        expect(projectedState?.runStatus).toBe('BLOCKED')
    })
})
