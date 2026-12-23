import { describe, expect, it, vi } from 'vitest'
import { PrismaRunDispatchPort } from '../dispatch/prisma-run-dispatch-port'
import type { RunBundleAssembler } from '../run-bundle-assembler'
import type { LeaseManager } from '../lease-manager'
import type { PickupLease, RunAttemptRef, RunBundle, RunDispatchPlan } from '../types'

describe('PrismaRunDispatchPort', () => {
    const attempt: RunAttemptRef = {
        id: 'attempt_1',
        runId: 'run_1',
        executionThreadId: 'thread_1',
        attemptNo: 1,
        status: 'CREATED',
    }

    const lease: PickupLease = {
        runId: 'run_1',
        attemptId: 'attempt_1',
        pickupLeaseVersion: 2,
        leaseStatus: 'LEASED',
    }

    const envelope: RunBundle['envelope'] = {
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        workspaceId: 'workspace_1',
        taskId: 'task_1',
        executionThreadId: 'thread_1',
        employeeId: 'employee_1',
        triggerType: 'TASK_ASSIGNED',
        envelopeVersion: '2026-04-15',
        createdAt: new Date('2026-04-16T00:00:00.000Z'),
        compiledAt: new Date('2026-04-16T00:00:00.000Z'),
        idempotencyKey: 'bundle_key_1',
        executionPlane: 'USER_LOCAL',
        hostType: 'USER_LOCAL_HOST',
        adapterType: 'LOCAL_CODING',
        localCodingDriver: 'CLAUDE_CODE',
        dispatchMode: 'USER_MANUAL_MCP',
        goal: 'Fix the failing test',
        runtimeProfileId: 'profile_1',
        runtimeProfileSnapshot: {},
    }

    it('publishes a pending manual MCP attempt with waiting-pickup status', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchFindUnique = vi.fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                id: 'batch_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                source: 'runtime-server',
                payload: {
                    events: [
                        {
                            eventId: 'srv_evt:attempt_1:run_dispatched:1',
                            eventVersion: '1',
                            category: 'LIFECYCLE',
                            type: 'RUN_DISPATCHED',
                            stage: 'PICKUP',
                            summary: 'Run dispatched and waiting for local pickup',
                            occurredAt: '2026-04-16T00:00:00.000Z',
                            payload: {
                                attemptStatus: 'DISPATCHED',
                                requiresPickupLease: true,
                            },
                        },
                    ],
                },
                createdAt: new Date('2026-04-16T00:00:00.000Z'),
                attempt: {
                    id: 'attempt_1',
                    attemptNo: 1,
                    status: 'DISPATCHED',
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
        const runEventBatchCreate = vi.fn().mockResolvedValue({
            id: 'batch_1',
            projectedAt: null,
            projectorVersion: null,
        })
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)

        const port = new PrismaRunDispatchPort(
            {
                runAttempt: { update: runAttemptUpdate },
                runEventBatch: {
                    findUnique: runEventBatchFindUnique,
                    create: runEventBatchCreate,
                    update: runEventBatchUpdate,
                },
                agentRun: {
                    update: agentRunUpdate,
                    findUnique: agentRunFindUnique,
                },
                task: { update: taskUpdate },
            } as never
        )

        const plan: RunDispatchPlan = {
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'QUEUED',
            },
            attempt,
            runtimeProfile: {
                id: 'profile_1',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            dispatchMode: 'USER_MANUAL_MCP',
            publishAt: new Date('2026-04-16T00:00:00.000Z'),
            requiresPickupLease: true,
        }

        const result = await port.publish(plan)

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_1' },
                data: expect.objectContaining({
                    status: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    pickupLeaseVersion: 0,
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_1' },
                data: expect.objectContaining({
                    status: 'WAITING_LOCAL_PICKUP',
                    currentAttemptId: 'attempt_1',
                    currentAttemptNo: 1,
                }),
            })
        )
        expect(runEventBatchCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    batchId: 'srv:run-dispatched:attempt_1',
                    eventCount: 1,
                }),
            })
        )
        expect(runEventBatchUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'batch_1' },
            })
        )
        expect(result.attempt.status).toBe('DISPATCHED')
        expect(result.publishedAt).toEqual(plan.publishAt)
        expect(taskUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'task_1' },
                data: expect.objectContaining({
                    executionState: 'WAITING_LOCAL_PICKUP',
                }),
            })
        )
    })

    it('records project manager recovery log for follow-up retry dispatch', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchFindUnique = vi.fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                id: 'batch_retry',
                runId: 'run_1',
                attemptId: 'attempt_2',
                source: 'runtime-server',
                payload: {
                    events: [
                        {
                            eventId: 'srv_evt:attempt_2:run_dispatched:2',
                            eventVersion: '1',
                            category: 'LIFECYCLE',
                            type: 'RUN_DISPATCHED',
                            stage: 'PICKUP',
                            summary: 'Run dispatched and waiting for local pickup',
                            occurredAt: '2026-04-16T01:00:00.000Z',
                            payload: {
                                attemptStatus: 'DISPATCHED',
                                requiresPickupLease: true,
                            },
                        },
                    ],
                },
                createdAt: new Date('2026-04-16T01:00:00.000Z'),
                attempt: {
                    id: 'attempt_2',
                    attemptNo: 2,
                    status: 'DISPATCHED',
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
        const runEventBatchCreate = vi.fn().mockResolvedValue({
            id: 'batch_retry',
            projectedAt: null,
            projectorVersion: null,
        })
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)
        const projectManagerActionLogCreate = vi.fn().mockResolvedValue({
            id: 'log_retry',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: null,
            proposalId: null,
            employeeId: 'employee_1',
            actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
            actionStatus: 'TRIGGERED',
            summary: '已重新派发第 2 次 AI 执行',
            actionPayload: {},
            createdById: null,
            createdAt: new Date('2026-04-16T01:00:00.000Z'),
            updatedAt: new Date('2026-04-16T01:00:00.000Z'),
        })

        const port = new PrismaRunDispatchPort(
            {
                runAttempt: { update: runAttemptUpdate },
                runEventBatch: {
                    findUnique: runEventBatchFindUnique,
                    create: runEventBatchCreate,
                    update: runEventBatchUpdate,
                },
                agentRun: {
                    update: agentRunUpdate,
                    findUnique: agentRunFindUnique,
                },
                task: { update: taskUpdate },
                projectManagerActionLog: {
                    create: projectManagerActionLogCreate,
                },
            } as never
        )

        await port.publish({
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'BLOCKED',
            },
            attempt: {
                ...attempt,
                id: 'attempt_2',
                attemptNo: 2,
                status: 'CREATED',
            },
            runtimeProfile: {
                id: 'profile_1',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            dispatchMode: 'USER_MANUAL_MCP',
            publishAt: new Date('2026-04-16T01:00:00.000Z'),
            requiresPickupLease: true,
            compiledEnvelope: {
                ...envelope,
                attemptId: 'attempt_2',
                attemptNo: 2,
                projectId: 'project_1',
            },
        })

        expect(projectManagerActionLogCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                employeeId: 'employee_1',
                actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
                actionStatus: 'TRIGGERED',
                summary: '已重新派发第 2 次 AI 执行',
                actionPayload: expect.objectContaining({
                    taskId: 'task_1',
                    runId: 'run_1',
                    followUpAttemptId: 'attempt_2',
                    recoveryKind: 'NEED_MORE_WORK',
                    retryCount: 2,
                }),
            }),
            select: expect.any(Object),
        })
    })

    it('increments bundleSequence when reissuing a bundle on the same attempt', async () => {
        const runAttemptFindUnique = vi.fn().mockResolvedValue({
            id: 'attempt_1',
            bundleSequence: 2,
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue({
            bundleSequence: 3,
        })
        const assemble = vi.fn().mockResolvedValue({
            bundleId: 'attempt_1:bundle:3',
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            contractVersion: '2026-04-15',
            issuedAt: new Date('2026-04-16T00:00:00.000Z'),
            idempotencyKey: 'bundle_key_1',
            bundleSequence: 3,
            pickupLeaseVersion: 2,
            envelope,
        } satisfies RunBundle)

        const fakeAssembler: RunBundleAssembler = {
            assemble,
        }

        const fakeLeaseManager: LeaseManager = {
            issue: vi.fn(),
            renew: vi.fn(),
            release: vi.fn(),
            reclaim: vi.fn(),
            expire: vi.fn(),
        }

        const port = new PrismaRunDispatchPort(
            {
                runAttempt: {
                    findUnique: runAttemptFindUnique,
                    update: runAttemptUpdate,
                },
            } as never,
            fakeAssembler,
            fakeLeaseManager
        )

        const result = await port.issueBundle(attempt, lease, envelope)

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_1' },
                data: expect.objectContaining({
                    bundleSequence: 3,
                    envelopeVersion: '2026-04-15',
                    idempotencyKey: 'bundle_key_1',
                }),
            })
        )
        expect(assemble).toHaveBeenCalledWith(
            expect.objectContaining({
                envelope,
                lease,
                bundleSequence: 3,
            })
        )
        expect(result.bundleSequence).toBe(3)
    })

    it('publishes cancel through the server batch pipeline', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const runEventBatchFindUnique = vi.fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
                id: 'batch_cancel',
                runId: 'run_1',
                attemptId: 'attempt_1',
                source: 'runtime-server',
                payload: {
                    events: [
                        {
                            eventId: 'srv_evt:attempt_1:run_canceled:1',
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
                    id: 'attempt_1',
                    attemptNo: 1,
                    status: 'CANCELED',
                    startedAt: new Date('2026-04-16T06:00:00.000Z'),
                    executionThreadId: 'thread_1',
                    run: {
                        id: 'run_1',
                        taskId: 'task_1',
                        workspaceId: 'workspace_1',
                        executionThreadId: 'thread_1',
                    },
                },
            })
        const runEventBatchCreate = vi.fn().mockResolvedValue({
            id: 'batch_cancel',
            projectedAt: null,
            projectorVersion: null,
        })
        const runEventBatchUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1' })
        const taskUpdate = vi.fn().mockResolvedValue(undefined)

        const port = new PrismaRunDispatchPort(
            {
                runAttempt: { update: runAttemptUpdate },
                runEventBatch: {
                    findUnique: runEventBatchFindUnique,
                    create: runEventBatchCreate,
                    update: runEventBatchUpdate,
                },
                agentRun: {
                    update: agentRunUpdate,
                    findUnique: agentRunFindUnique,
                },
                task: { update: taskUpdate },
            } as never
        )

        await port.cancel(
            {
                ...attempt,
                status: 'RUNNING',
            },
            'Canceled by operator'
        )

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_1' },
                data: expect.objectContaining({
                    status: 'CANCELED',
                    errorMessage: 'Canceled by operator',
                }),
            })
        )
        expect(runEventBatchCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    batchId: 'srv:run-canceled:attempt_1',
                    eventCount: 1,
                }),
            })
        )
        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_1' },
                data: expect.objectContaining({
                    status: 'CANCELED',
                    currentAttemptId: 'attempt_1',
                    currentAttemptNo: 1,
                    summary: 'Canceled by operator',
                }),
            })
        )
        expect(taskUpdate).not.toHaveBeenCalled()
    })
})
