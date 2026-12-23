import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const happyPathMocks = vi.hoisted(() => ({
    prisma: {
        $transaction: vi.fn(),
        completionJudgment: {
            findUnique: vi.fn(),
        },
    },
    assertWorkspaceMatch: vi.fn(),
    loadAuthorizedAttemptRecord: vi.fn(),
    assertAttemptWriteWindow: vi.fn(),
    assertAttemptFactWriteAllowed: vi.fn(),
    toRunAttemptRef: vi.fn(),
    toAgentRunRef: vi.fn(),
    buildPickupLeaseFromAttempt: vi.fn(),
    acquireLease: vi.fn(),
    batchPersist: vi.fn(),
    publishRunPickedUp: vi.fn(),
    publishDeliveryReady: vi.fn(),
    publishCompletionJudged: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: happyPathMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: happyPathMocks.assertWorkspaceMatch,
    buildPickupLeaseFromAttempt: happyPathMocks.buildPickupLeaseFromAttempt,
    loadAuthorizedAttemptRecord: happyPathMocks.loadAuthorizedAttemptRecord,
    assertAttemptWriteWindow: happyPathMocks.assertAttemptWriteWindow,
    assertAttemptFactWriteAllowed: happyPathMocks.assertAttemptFactWriteAllowed,
    toRunAttemptRef: happyPathMocks.toRunAttemptRef,
    toAgentRunRef: happyPathMocks.toAgentRunRef,
}))

vi.mock('../dispatch/prisma-run-dispatch-port', () => ({
    PrismaRunDispatchPort: class PrismaRunDispatchPort {
        acquireLease = happyPathMocks.acquireLease
    },
}))

vi.mock('../prisma-run-event-batch-sink', () => ({
    PrismaRunEventBatchSink: class PrismaRunEventBatchSink {
        persist = happyPathMocks.batchPersist
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishRunPickedUp = happyPathMocks.publishRunPickedUp
        publishDeliveryReady = happyPathMocks.publishDeliveryReady
        publishCompletionJudged = happyPathMocks.publishCompletionJudged
    },
}))

vi.mock('../runtime-route-helpers', () => ({
    hashLocalAccessToken: vi.fn().mockReturnValue('token_hash'),
}))

vi.mock('../dispatch', () => ({
    manualMcpDispatchService: {},
}))

import { ManualMcpDispatchService } from '../dispatch/manual-mcp-dispatch-service'
import { reportRunPreflight, submitRunCompletion } from '../runtime-route-service'

const claims = {
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
    tokenId: 'token_1',
    userId: 'user_1',
    scopes: ['runtime.attempt.write'],
    expiresAt: new Date('2026-04-30T00:00:00.000Z'),
}

const dispatchedAttempt = {
    id: 'attempt_1',
    runId: 'run_1',
    attemptNo: 1,
    status: 'DISPATCHED',
    leaseStatus: 'PENDING_PICKUP',
    pickupClientId: null,
    pickupLeaseVersion: 0,
    bundleSequence: 1,
    executionThreadId: 'thread_1',
    pickupSource: null,
    pickupClientVersion: null,
    pickupClientSnapshot: null,
    run: {
        id: 'run_1',
        taskId: 'task_1',
        workspaceId: 'workspace_1',
        employeeId: 'employee_1',
        executionThreadId: 'thread_1',
        startedAt: new Date('2026-04-16T11:00:00.000Z'),
        status: 'WAITING_LOCAL_PICKUP',
    },
}

const leasedAttempt = {
    ...dispatchedAttempt,
    status: 'LEASED',
    leaseStatus: 'LEASED',
    pickupLeaseVersion: 1,
}

const preflightedAttempt = {
    ...leasedAttempt,
    status: 'PREFLIGHT_REPORTED',
}

describe('runtime happy path slice', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        happyPathMocks.loadAuthorizedAttemptRecord
            .mockResolvedValueOnce(dispatchedAttempt)
            .mockResolvedValueOnce(leasedAttempt)
            .mockResolvedValueOnce(preflightedAttempt)
        happyPathMocks.toRunAttemptRef.mockImplementation(attempt => ({
            id: attempt.id,
            runId: attempt.runId,
            executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId,
            attemptNo: attempt.attemptNo,
            status: attempt.status,
        }))
        happyPathMocks.toAgentRunRef.mockImplementation(run => ({
            id: run.id,
            executionThreadId: run.executionThreadId,
            taskId: run.taskId,
            workspaceId: run.workspaceId,
            employeeId: run.employeeId,
            status: run.status,
        }))
        happyPathMocks.buildPickupLeaseFromAttempt.mockImplementation(attempt => ({
            runId: attempt.runId,
            attemptId: attempt.id,
            pickupLeaseVersion: attempt.pickupLeaseVersion ?? 0,
            leaseStatus: attempt.leaseStatus ?? 'PENDING_PICKUP',
            leaseAcquiredAt: attempt.leaseAcquiredAt,
            leaseExpiresAt: attempt.leaseExpiresAt,
            lastHeartbeatAt: attempt.lastHeartbeatAt,
            pickupClientId: attempt.pickupClientId,
            pickupClientVersion: attempt.pickupClientVersion,
        }))
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('runs pickup -> preflight -> completion through the current runtime main chain', async () => {
        const pickupAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const preflightDeleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const preflightCreateMany = vi.fn().mockResolvedValue({ count: 1 })
        const completionCreate = vi.fn().mockResolvedValue(undefined)
        const completionAttemptUpdate = vi.fn().mockResolvedValue(undefined)

        happyPathMocks.prisma.$transaction
            .mockImplementationOnce(async callback => callback({
                runAttempt: {
                    update: pickupAttemptUpdate,
                },
            }))
            .mockImplementationOnce(async callback => callback({
                runPreflightCheck: {
                    deleteMany: preflightDeleteMany,
                    createMany: preflightCreateMany,
                },
            }))
            .mockImplementationOnce(async callback => callback({
                completionJudgment: {
                    create: completionCreate,
                },
                runAttempt: {
                    update: completionAttemptUpdate,
                },
            }))

        happyPathMocks.acquireLease.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
            leaseAcquiredAt: new Date('2026-04-16T11:00:00.000Z'),
            leaseExpiresAt: new Date('2026-04-16T11:15:00.000Z'),
        })
        happyPathMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_preflight',
            noop: false,
            replayed: true,
        })
        happyPathMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)

        const dispatchService = new ManualMcpDispatchService()
        const pickupResponse = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_1', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_1',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const preflightResponse = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            status: 'PASSED',
            checks: [
                {
                    code: 'LOCAL_REPOSITORY_READY',
                    status: 'PASSED',
                    message: 'Repository is ready',
                },
            ],
        })

        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-16T11:10:00.000Z'))

        const completionResponse = await submitRunCompletion(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'completion_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: 0.96,
            summary: 'Delivered and verified',
            evidence: {
                checks: ['tests_passed'],
            },
            remainingWork: [],
            risks: [],
        })

        expect(happyPathMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(happyPathMocks.acquireLease).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            'client_1'
        )
        expect(pickupAttemptUpdate).toHaveBeenCalledWith({
            where: { id: 'attempt_1' },
            data: {
                status: 'LEASED',
                pickupSource: 'claude_code_skill',
                pickupClientVersion: '1.0.0',
                pickupClientSnapshot: {
                    tool: 'claude_code',
                    clientId: 'client_1',
                    clientVersion: '1.0.0',
                },
            },
        })
        expect(happyPathMocks.publishRunPickedUp).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-16T11:00:00.000Z'),
        })

        expect(happyPathMocks.assertAttemptWriteWindow).toHaveBeenNthCalledWith(1, leasedAttempt, 1, 1)
        expect(happyPathMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            1,
            leasedAttempt,
            ['LEASED', 'PREFLIGHT_REPORTED']
        )
        expect(happyPathMocks.batchPersist).toHaveBeenCalledWith(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:preflight:attempt_1:preflight_1',
                events: [
                    expect.objectContaining({
                        type: 'PREFLIGHT_REPORTED',
                        payload: expect.objectContaining({
                            attemptStatus: 'PREFLIGHT_REPORTED',
                            pickupLeaseVersion: 1,
                            bundleSequence: 1,
                        }),
                    }),
                ],
            })
        )
        expect(preflightDeleteMany).toHaveBeenCalledWith({
            where: {
                attemptId: 'attempt_1',
            },
        })
        expect(preflightCreateMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'LOCAL_REPOSITORY_READY',
                    title: 'LOCAL_REPOSITORY_READY',
                    message: 'Repository is ready',
                    status: 'PASSED',
                    severity: 'INFO',
                },
            ],
        })

        expect(happyPathMocks.assertAttemptWriteWindow).toHaveBeenNthCalledWith(2, preflightedAttempt, 1, 1)
        expect(happyPathMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            2,
            preflightedAttempt,
            ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
        )
        expect(completionCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                taskId: 'task_1',
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                confidence: 0.96,
                summary: 'Delivered and verified',
                evidence: {
                    checks: ['tests_passed'],
                },
                remainingWork: [],
                risks: [],
            }),
        })
        expect(completionAttemptUpdate).toHaveBeenCalledWith({
            where: { id: 'attempt_1' },
            data: {
                status: 'COMPLETED',
                completedAt: new Date('2026-04-16T11:10:00.000Z'),
                failedAt: undefined,
            },
        })
        expect(happyPathMocks.publishDeliveryReady).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            summary: 'Delivered and verified',
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            occurredAt: new Date('2026-04-16T11:10:00.000Z'),
        })
        expect(happyPathMocks.publishCompletionJudged).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            attemptStatus: 'COMPLETED',
            summary: 'Delivered and verified',
            occurredAt: new Date('2026-04-16T11:10:00.000Z'),
        })

        expect(pickupResponse).toEqual({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            runStatus: 'ACTIVE',
            attemptStatus: 'LEASED',
            lease: {
                pickupLeaseVersion: 1,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: '2026-04-16T11:00:00.000Z',
                leaseExpiresAt: '2026-04-16T11:15:00.000Z',
            },
        })
        expect(preflightResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'PASSED',
                checkCount: 1,
                replayed: true,
            },
        })
        expect(completionResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })
    })
})
