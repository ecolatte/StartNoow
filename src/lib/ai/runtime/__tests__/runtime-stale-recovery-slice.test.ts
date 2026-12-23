import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const staleSliceMocks = vi.hoisted(() => ({
    prisma: {
        $transaction: vi.fn(),
        runPreflightCheck: {
            count: vi.fn(),
        },
        runEventBatch: {
            count: vi.fn(),
        },
        agentRunArtifact: {
            count: vi.fn(),
        },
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
    reclaimLease: vi.fn(),
    publishDispatch: vi.fn(),
    batchPersist: vi.fn(),
    publishRunPickedUp: vi.fn(),
    publishLeaseExpired: vi.fn(),
    createAttempt: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: staleSliceMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: staleSliceMocks.assertWorkspaceMatch,
    buildPickupLeaseFromAttempt: staleSliceMocks.buildPickupLeaseFromAttempt,
    loadAuthorizedAttemptRecord: staleSliceMocks.loadAuthorizedAttemptRecord,
    assertAttemptWriteWindow: staleSliceMocks.assertAttemptWriteWindow,
    assertAttemptFactWriteAllowed: staleSliceMocks.assertAttemptFactWriteAllowed,
    toRunAttemptRef: staleSliceMocks.toRunAttemptRef,
    toAgentRunRef: staleSliceMocks.toAgentRunRef,
}))

vi.mock('../dispatch/prisma-run-dispatch-port', () => ({
    PrismaRunDispatchPort: class PrismaRunDispatchPort {
        acquireLease = staleSliceMocks.acquireLease
        reclaimLease = staleSliceMocks.reclaimLease
        publish = staleSliceMocks.publishDispatch
    },
}))

vi.mock('../prisma-run-event-batch-sink', () => ({
    PrismaRunEventBatchSink: class PrismaRunEventBatchSink {
        persist = staleSliceMocks.batchPersist
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishRunPickedUp = staleSliceMocks.publishRunPickedUp
        publishLeaseExpired = staleSliceMocks.publishLeaseExpired
    },
}))

vi.mock('../prisma-run-attempt-manager', () => ({
    PrismaRunAttemptManager: class PrismaRunAttemptManager {
        createAttempt = staleSliceMocks.createAttempt
    },
}))

vi.mock('../runtime-route-helpers', () => ({
    hashLocalAccessToken: vi.fn().mockReturnValue('token_hash'),
}))

vi.mock('../dispatch', () => ({
    manualMcpDispatchService: {},
}))

import { ManualMcpDispatchService } from '../dispatch/manual-mcp-dispatch-service'
import { reportRunPreflight } from '../runtime-route-service'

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
        runtimeProfileId: 'profile_1',
        startedAt: new Date('2026-04-16T12:00:00.000Z'),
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

describe('runtime stale recovery slice', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        staleSliceMocks.toRunAttemptRef.mockImplementation(attempt => ({
            id: attempt.id,
            runId: attempt.runId,
            executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId,
            attemptNo: attempt.attemptNo,
            status: attempt.status,
        }))
        staleSliceMocks.toAgentRunRef.mockImplementation(run => ({
            id: run.id,
            executionThreadId: run.executionThreadId,
            taskId: run.taskId,
            workspaceId: run.workspaceId,
            employeeId: run.employeeId,
            status: run.status,
        }))
        staleSliceMocks.buildPickupLeaseFromAttempt.mockImplementation(attempt => ({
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

    it('requeues the same attempt after pickup when no client execution facts exist', async () => {
        const pickupAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        staleSliceMocks.loadAuthorizedAttemptRecord
            .mockResolvedValueOnce(dispatchedAttempt)
            .mockResolvedValueOnce(leasedAttempt)
        staleSliceMocks.prisma.$transaction
            .mockImplementationOnce(async callback => callback({
                runAttempt: {
                    update: pickupAttemptUpdate,
                },
            }))
            .mockImplementationOnce(async callback => callback({}))
        staleSliceMocks.acquireLease.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
            leaseAcquiredAt: new Date('2026-04-16T12:00:00.000Z'),
            leaseExpiresAt: new Date('2026-04-16T12:15:00.000Z'),
        })
        staleSliceMocks.prisma.runPreflightCheck.count.mockResolvedValue(0)
        staleSliceMocks.prisma.runEventBatch.count.mockResolvedValue(0)
        staleSliceMocks.prisma.agentRunArtifact.count.mockResolvedValue(0)
        staleSliceMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)
        staleSliceMocks.reclaimLease.mockResolvedValue(undefined)

        const dispatchService = new ManualMcpDispatchService()
        const pickupResponse = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_1', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_stale_same_attempt',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const recoveryResponse = await dispatchService.recoverStaleAttempt(claims, 'run_1', 'attempt_1', 1)

        expect(staleSliceMocks.publishRunPickedUp).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-16T12:00:00.000Z'),
        })
        expect(staleSliceMocks.reclaimLease).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'LEASED',
            },
            1
        )
        expect(staleSliceMocks.publishLeaseExpired).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            expiredPickupLeaseVersion: 1,
            attemptStatus: 'DISPATCHED',
            leaseStatus: 'RECLAIMED',
            summary: 'Stale lease expired and attempt returned to pending pickup',
            blockerCode: 'LEASE_RECLAIMED',
            abandonedRequiresManualReview: false,
        })
        expect(staleSliceMocks.createAttempt).not.toHaveBeenCalled()
        expect(staleSliceMocks.publishDispatch).not.toHaveBeenCalled()
        expect(pickupResponse.runStatus).toBe('ACTIVE')
        expect(recoveryResponse).toEqual({
            decision: {
                strategy: 'REQUEUE_SAME_ATTEMPT',
                nextAttemptStatus: 'DISPATCHED',
                nextRunStatus: 'WAITING_LOCAL_PICKUP',
                nextLeaseStatus: 'RECLAIMED',
                blockerCode: 'LEASE_RECLAIMED',
                requiresFollowUpAttempt: false,
                shouldReissueBundle: true,
            },
            activeAttemptId: 'attempt_1',
            activeAttemptNo: 1,
            requiresBundleReissue: true,
        })
    })

    it('switches to follow-up attempt after pickup and preflight have created execution facts', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-16T12:20:00.000Z'))

        const pickupAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const preflightDeleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const preflightCreateMany = vi.fn().mockResolvedValue({ count: 1 })

        staleSliceMocks.loadAuthorizedAttemptRecord
            .mockResolvedValueOnce(dispatchedAttempt)
            .mockResolvedValueOnce(leasedAttempt)
            .mockResolvedValueOnce(preflightedAttempt)
        staleSliceMocks.prisma.$transaction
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
                runtimeProfile: {
                    findUnique: vi.fn().mockResolvedValue({
                        id: 'profile_1',
                        code: 'claude-local',
                        executionPlane: 'USER_LOCAL',
                        hostType: 'USER_LOCAL_HOST',
                        adapterType: 'LOCAL_CODING',
                        localCodingDriver: 'CLAUDE_CODE',
                        dispatchMode: 'USER_MANUAL_MCP',
                        readinessMode: 'LOCAL_MANUAL_CHECK',
                    }),
                },
            }))
        staleSliceMocks.acquireLease.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
            leaseAcquiredAt: new Date('2026-04-16T12:00:00.000Z'),
            leaseExpiresAt: new Date('2026-04-16T12:15:00.000Z'),
        })
        staleSliceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_preflight',
            noop: false,
            replayed: true,
        })
        staleSliceMocks.prisma.runPreflightCheck.count.mockResolvedValue(1)
        staleSliceMocks.prisma.runEventBatch.count.mockResolvedValue(1)
        staleSliceMocks.prisma.agentRunArtifact.count.mockResolvedValue(0)
        staleSliceMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)
        staleSliceMocks.reclaimLease.mockResolvedValue(undefined)
        staleSliceMocks.createAttempt.mockResolvedValue({
            id: 'attempt_2',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 2,
            status: 'CREATED',
        })
        staleSliceMocks.publishDispatch.mockResolvedValue(undefined)
        const compiledEnvelope = {
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            employeeId: 'employee_1',
            triggerType: 'TASK_ASSIGNED',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-16T12:00:00.000Z'),
            compiledAt: new Date('2026-04-16T12:20:00.000Z'),
            idempotencyKey: 'attempt_2:bundle:1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: undefined,
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
            },
        }
        const compile = vi.fn().mockResolvedValue(compiledEnvelope)

        const dispatchService = new ManualMcpDispatchService(undefined as never, {
            compile,
        } as never)
        const pickupResponse = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_1', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_stale_follow_up',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const preflightResponse = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_follow_up',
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

        const recoveryResponse = await dispatchService.recoverStaleAttempt(claims, 'run_1', 'attempt_1', 1)

        expect(staleSliceMocks.batchPersist).toHaveBeenCalledWith(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:preflight:attempt_1:preflight_follow_up',
            })
        )
        expect(preflightDeleteMany).toHaveBeenCalled()
        expect(preflightCreateMany).toHaveBeenCalled()
        expect(staleSliceMocks.publishLeaseExpired).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            expiredPickupLeaseVersion: 1,
            attemptStatus: 'ABANDONED',
            leaseStatus: 'RECLAIMED',
            summary: 'Stale lease expired and follow-up attempt required',
            blockerCode: 'LEASE_RECLAIMED',
            abandonedRequiresManualReview: false,
        })
        expect(staleSliceMocks.createAttempt).toHaveBeenCalledWith({
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'WAITING_LOCAL_PICKUP',
            },
            reason: 'STALE_RECOVERY_RETRY',
        })
        expect(staleSliceMocks.publishDispatch).toHaveBeenCalledWith(
            expect.objectContaining({
                run: expect.objectContaining({
                    id: 'run_1',
                }),
                attempt: {
                    id: 'attempt_2',
                    runId: 'run_1',
                    executionThreadId: 'thread_1',
                    attemptNo: 2,
                    status: 'CREATED',
                },
                requiresPickupLease: true,
                compiledEnvelope,
            })
        )
        expect(pickupResponse.runStatus).toBe('ACTIVE')
        expect(preflightResponse.accepted).toBe(true)
        expect(recoveryResponse).toEqual({
            decision: {
                strategy: 'FOLLOW_UP_ATTEMPT_REQUIRED',
                nextAttemptStatus: 'ABANDONED',
                nextRunStatus: 'WAITING_LOCAL_PICKUP',
                nextLeaseStatus: 'RECLAIMED',
                blockerCode: 'LEASE_RECLAIMED',
                requiresFollowUpAttempt: true,
                shouldReissueBundle: false,
            },
            activeAttemptId: 'attempt_2',
            activeAttemptNo: 2,
            followUpAttemptId: 'attempt_2',
            requiresBundleReissue: false,
        })
    })
})
