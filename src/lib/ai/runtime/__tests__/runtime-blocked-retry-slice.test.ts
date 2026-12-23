import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const blockedRetryMocks = vi.hoisted(() => ({
    prisma: {
        $transaction: vi.fn(),
        runtimeProfile: {
            findUnique: vi.fn(),
        },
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
    prisma: blockedRetryMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: blockedRetryMocks.assertWorkspaceMatch,
    buildPickupLeaseFromAttempt: blockedRetryMocks.buildPickupLeaseFromAttempt,
    loadAuthorizedAttemptRecord: blockedRetryMocks.loadAuthorizedAttemptRecord,
    assertAttemptWriteWindow: blockedRetryMocks.assertAttemptWriteWindow,
    assertAttemptFactWriteAllowed: blockedRetryMocks.assertAttemptFactWriteAllowed,
    toRunAttemptRef: blockedRetryMocks.toRunAttemptRef,
    toAgentRunRef: blockedRetryMocks.toAgentRunRef,
}))

vi.mock('../dispatch/prisma-run-dispatch-port', () => ({
    PrismaRunDispatchPort: class PrismaRunDispatchPort {
        acquireLease = blockedRetryMocks.acquireLease
        reclaimLease = blockedRetryMocks.reclaimLease
        publish = blockedRetryMocks.publishDispatch
    },
}))

vi.mock('../prisma-run-event-batch-sink', () => ({
    PrismaRunEventBatchSink: class PrismaRunEventBatchSink {
        persist = blockedRetryMocks.batchPersist
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishRunPickedUp = blockedRetryMocks.publishRunPickedUp
        publishLeaseExpired = blockedRetryMocks.publishLeaseExpired
    },
}))

vi.mock('../prisma-run-attempt-manager', () => ({
    PrismaRunAttemptManager: class PrismaRunAttemptManager {
        createAttempt = blockedRetryMocks.createAttempt
    },
}))

vi.mock('../runtime-route-helpers', () => ({
    hashLocalAccessToken: vi.fn().mockReturnValue('token_hash'),
}))

vi.mock('../dispatch', () => ({
    manualMcpDispatchService: {},
}))

import { ManualMcpDispatchService } from '../dispatch/manual-mcp-dispatch-service'
import { reportRunBlocker, reportRunPreflight, submitRunCompletion } from '../runtime-route-service'

const claims = {
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
    tokenId: 'token_1',
    userId: 'user_1',
    scopes: ['runtime.attempt.write'],
    expiresAt: new Date('2026-04-30T00:00:00.000Z'),
}

const runtimeProfile = {
    id: 'profile_1',
    code: 'claude-local',
    name: 'Claude Local',
    executionPlane: 'USER_LOCAL',
    hostType: 'USER_LOCAL_HOST',
    adapterType: 'LOCAL_CODING',
    localCodingDriver: 'CLAUDE_CODE',
    dispatchMode: 'USER_MANUAL_MCP',
    readinessMode: 'LOCAL_MANUAL_CHECK',
    updatedAt: new Date('2026-04-16T09:50:00.000Z'),
}

const baseRun = {
    id: 'run_1',
    taskId: 'task_1',
    projectId: 'project_1',
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
    executionThreadId: 'thread_1',
    runtimeProfileId: 'profile_1',
    repositoryId: 'repo_1',
    triggerType: 'MANUAL_RESTART',
    goal: 'Fix local Git auth and complete runtime delivery',
    deliveryMode: 'CHAT_REPLY',
    createdAt: new Date('2026-04-16T09:45:00.000Z'),
    startedAt: new Date('2026-04-16T10:00:00.000Z'),
    status: 'WAITING_LOCAL_PICKUP',
}

const dispatchedAttempt1 = {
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
    run: baseRun,
}

const leasedAttempt1 = {
    ...dispatchedAttempt1,
    status: 'LEASED',
    leaseStatus: 'LEASED',
    pickupLeaseVersion: 1,
    leaseAcquiredAt: new Date('2026-04-16T10:00:00.000Z'),
    leaseExpiresAt: new Date('2026-04-16T10:15:00.000Z'),
}

const preflightedAttempt1 = {
    ...leasedAttempt1,
    status: 'PREFLIGHT_REPORTED',
}

const blockedAttempt1 = {
    ...leasedAttempt1,
    status: 'BLOCKED',
}

const followUpAttemptRef = {
    id: 'attempt_2',
    runId: 'run_1',
    executionThreadId: 'thread_1',
    attemptNo: 2,
    status: 'CREATED',
}

const dispatchedAttempt2 = {
    ...dispatchedAttempt1,
    id: 'attempt_2',
    attemptNo: 2,
    bundleSequence: 1,
    pickupLeaseVersion: 0,
}

const leasedAttempt2 = {
    ...dispatchedAttempt2,
    status: 'LEASED',
    leaseStatus: 'LEASED',
    pickupLeaseVersion: 2,
    leaseAcquiredAt: new Date('2026-04-16T10:20:00.000Z'),
    leaseExpiresAt: new Date('2026-04-16T10:35:00.000Z'),
}

const preflightedAttempt2 = {
    ...leasedAttempt2,
    status: 'PREFLIGHT_REPORTED',
}

function buildCompiledEnvelope(input: {
    intent: {
        workspaceId: string
        projectId?: string | null
        taskId: string
        employeeId: string
        goal: string
        runtimeProfileId: string
        triggerType: string
    }
    attempt: {
        id: string
        runId: string
        attemptNo: number
        executionThreadId: string
    }
    runtimeProfile: {
        dispatchMode: string
        executionPlane: string
        hostType: string
        adapterType: string
        localCodingDriver?: string | null
        id: string
        code?: string | null
    }
}) {
    return {
        runId: input.attempt.runId,
        attemptId: input.attempt.id,
        attemptNo: input.attempt.attemptNo,
        workspaceId: input.intent.workspaceId,
        projectId: input.intent.projectId ?? null,
        taskId: input.intent.taskId,
        executionThreadId: input.attempt.executionThreadId,
        employeeId: input.intent.employeeId,
        triggerType: input.intent.triggerType,
        envelopeVersion: '2026-04-15',
        createdAt: new Date('2026-04-16T09:45:00.000Z'),
        compiledAt:
            input.attempt.id === 'attempt_1'
                ? new Date('2026-04-16T10:01:00.000Z')
                : new Date('2026-04-16T10:21:00.000Z'),
        idempotencyKey: `${input.attempt.id}:bundle:${input.attempt.attemptNo}`,
        executionPlane: input.runtimeProfile.executionPlane,
        hostType: input.runtimeProfile.hostType,
        adapterType: input.runtimeProfile.adapterType,
        localCodingDriver: input.runtimeProfile.localCodingDriver,
        dispatchMode: input.runtimeProfile.dispatchMode,
        goal: input.intent.goal,
        runtimeProfileId: input.intent.runtimeProfileId,
        runtimeProfileSnapshot: {
            code: input.runtimeProfile.code ?? null,
        },
        capabilityBundle: {
            fileReadScope: 'REPO_ONLY',
            fileWriteScope: 'REPO_ONLY',
            allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
            blockedCommandProfiles: ['deploy'],
            networkProfiles: ['repo-default', 'selected-registries'],
            allowLocalBranchDelivery: true,
            allowPatchArtifactDelivery: true,
            allowRemotePush: false,
            secretScopes: ['project-default'],
            installDependencies: false,
            runBuildCommands: false,
            runTestCommands: true,
        },
        guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
    }
}

describe('runtime blocked retry slice', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        blockedRetryMocks.toRunAttemptRef.mockImplementation(attempt => ({
            id: attempt.id,
            runId: attempt.runId,
            executionThreadId: attempt.executionThreadId ?? attempt.run.executionThreadId,
            attemptNo: attempt.attemptNo,
            status: attempt.status,
        }))
        blockedRetryMocks.toAgentRunRef.mockImplementation(run => ({
            id: run.id,
            executionThreadId: run.executionThreadId,
            taskId: run.taskId,
            workspaceId: run.workspaceId,
            employeeId: run.employeeId,
            status: run.status,
        }))
        blockedRetryMocks.buildPickupLeaseFromAttempt.mockImplementation(attempt => ({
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
        blockedRetryMocks.prisma.runtimeProfile.findUnique.mockResolvedValue(runtimeProfile)
        blockedRetryMocks.prisma.runPreflightCheck.count.mockResolvedValue(1)
        blockedRetryMocks.prisma.runEventBatch.count.mockResolvedValue(2)
        blockedRetryMocks.prisma.agentRunArtifact.count.mockResolvedValue(0)
        blockedRetryMocks.prisma.completionJudgment.findUnique
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
        blockedRetryMocks.batchPersist
            .mockResolvedValueOnce({
                batchRecordId: 'batch_preflight_blocked',
                created: true,
                noop: false,
                replayed: true,
            })
            .mockResolvedValueOnce({
                batchRecordId: 'batch_blocker',
                created: true,
                noop: false,
                replayed: true,
            })
            .mockResolvedValueOnce({
                batchRecordId: 'batch_preflight_retry',
                created: true,
                noop: false,
                replayed: true,
            })
        blockedRetryMocks.acquireLease
            .mockResolvedValueOnce({
                runId: 'run_1',
                attemptId: 'attempt_1',
                pickupLeaseVersion: 1,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: new Date('2026-04-16T10:00:00.000Z'),
                leaseExpiresAt: new Date('2026-04-16T10:15:00.000Z'),
            })
            .mockResolvedValueOnce({
                runId: 'run_1',
                attemptId: 'attempt_2',
                pickupLeaseVersion: 2,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: new Date('2026-04-16T10:20:00.000Z'),
                leaseExpiresAt: new Date('2026-04-16T10:35:00.000Z'),
            })
        blockedRetryMocks.createAttempt.mockResolvedValue(followUpAttemptRef)
        blockedRetryMocks.loadAuthorizedAttemptRecord
            .mockResolvedValueOnce(dispatchedAttempt1)
            .mockResolvedValueOnce(leasedAttempt1)
            .mockResolvedValueOnce(leasedAttempt1)
            .mockResolvedValueOnce(preflightedAttempt1)
            .mockResolvedValueOnce(blockedAttempt1)
            .mockResolvedValueOnce(dispatchedAttempt2)
            .mockResolvedValueOnce(leasedAttempt2)
            .mockResolvedValueOnce(leasedAttempt2)
            .mockResolvedValueOnce(preflightedAttempt2)
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('runs pickup -> bundle -> blocked preflight -> blocker -> follow-up retry bundle -> completion through the current runtime seams', async () => {
        const pickupAttempt1Update = vi.fn().mockResolvedValue(undefined)
        const blockedPreflightDeleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const blockedPreflightCreateMany = vi.fn().mockResolvedValue({ count: 1 })
        const pickupAttempt2Update = vi.fn().mockResolvedValue(undefined)
        const passedPreflightDeleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const passedPreflightCreateMany = vi.fn().mockResolvedValue({ count: 1 })

        blockedRetryMocks.prisma.$transaction
            .mockImplementationOnce(async callback => callback({
                runAttempt: {
                    update: pickupAttempt1Update,
                },
            }))
            .mockImplementationOnce(async callback => callback({
                runPreflightCheck: {
                    deleteMany: blockedPreflightDeleteMany,
                    createMany: blockedPreflightCreateMany,
                },
            }))
            .mockImplementationOnce(async callback => callback({}))
            .mockImplementationOnce(async callback => callback({
                runtimeProfile: {
                    findUnique: vi.fn().mockResolvedValue(runtimeProfile),
                },
            }))
            .mockImplementationOnce(async callback => callback({
                runAttempt: {
                    update: pickupAttempt2Update,
                },
            }))
            .mockImplementationOnce(async callback => callback({
                runPreflightCheck: {
                    deleteMany: passedPreflightDeleteMany,
                    createMany: passedPreflightCreateMany,
                },
            }))

        const compile = vi.fn().mockImplementation(async input => buildCompiledEnvelope(input))
        const assemble = vi.fn().mockImplementation(async input => ({
            bundleId: `${input.envelope.attemptId}:bundle:${input.bundleSequence}`,
            runId: input.envelope.runId,
            attemptId: input.envelope.attemptId,
            attemptNo: input.envelope.attemptNo,
            contractVersion: '2026-04-15',
            issuedAt:
                input.envelope.attemptId === 'attempt_1'
                    ? new Date('2026-04-16T10:01:30.000Z')
                    : new Date('2026-04-16T10:21:30.000Z'),
            expiresAt: input.lease.leaseExpiresAt,
            idempotencyKey: input.envelope.idempotencyKey,
            bundleSequence: input.bundleSequence,
            pickupLeaseVersion: input.lease.pickupLeaseVersion,
            envelope: input.envelope,
            eventIngestPolicy: {
                requiresPickupLeaseVersion: true,
                requiresBundleSequence: true,
            },
        }))

        const dispatchService = new ManualMcpDispatchService(
            {
                assemble,
            } as never,
            {
                compile,
            } as never
        )

        const completionFinalize = vi.fn().mockResolvedValue({
            judgment: {
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'COMPLETED',
                summary: 'Retry attempt delivered successfully',
                reasonCode: null,
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 2,
                status: 'COMPLETED',
            },
            occurredAt: new Date('2026-04-16T10:30:00.000Z'),
        })

        const pickupResponse1 = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_1', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_blocked_retry_1',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const bundleResponse1 = await dispatchService.getRunBundle(claims, 'run_1', 'attempt_1')

        const blockedPreflightResponse = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_blocked_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            status: 'BLOCKED',
            checks: [
                {
                    code: 'MISSING_GIT_CREDENTIAL',
                    status: 'BLOCKED',
                    message: 'Git credential is missing for retry push',
                },
            ],
        })

        const blockerResponse = await reportRunBlocker(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'blocker_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            code: 'MISSING_GIT_CREDENTIAL',
            summary: 'Git credential is missing for retry push',
            details: {
                missingScope: 'repo',
            },
        })

        const recoveryResponse = await dispatchService.recoverStaleAttempt(claims, 'run_1', 'attempt_1', 1)

        const pickupResponse2 = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_2', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_retry_2',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const bundleResponse2 = await dispatchService.getRunBundle(claims, 'run_1', 'attempt_2')

        const passedPreflightResponse = await reportRunPreflight(claims, 'run_1', 'attempt_2', {
            idempotencyKey: 'preflight_retry_2',
            pickupLeaseVersion: 2,
            bundleSequence: 1,
            status: 'PASSED',
            checks: [
                {
                    code: 'LOCAL_REPOSITORY_READY',
                    status: 'PASSED',
                    message: 'Repository ready after credential fix',
                },
            ],
        })

        const completionResponse = await submitRunCompletion(
            claims,
            'run_1',
            'attempt_2',
            {
                idempotencyKey: 'completion_retry_2',
                pickupLeaseVersion: 2,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                confidence: 0.94,
                summary: 'Retry attempt delivered successfully',
                evidence: {
                    checks: ['git_auth_fixed', 'tests_passed'],
                },
                remainingWork: [],
                risks: [],
            },
            {
                finalizeCompletion: completionFinalize,
            } as never
        )

        expect(bundleResponse1).toEqual(
            expect.objectContaining({
                bundleId: 'attempt_1:bundle:1',
                attemptId: 'attempt_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
            })
        )
        expect(blockedPreflightResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'BLOCKED',
                checkCount: 1,
                replayed: true,
            },
        })
        expect(blockedPreflightCreateMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    message: 'Git credential is missing for retry push',
                    status: 'BLOCKED',
                    severity: 'ERROR',
                    requirementPayload: {
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        title: '缺少 Git 凭证',
                        description: 'Git credential is missing for retry push',
                        recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                        severity: 'ERROR',
                    },
                },
            ],
        })
        expect(blockerResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                replayed: true,
            },
        })
        expect(blockedRetryMocks.batchPersist).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:blocker:attempt_1:blocker_1',
            })
        )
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
        expect(blockedRetryMocks.publishLeaseExpired).toHaveBeenCalledWith({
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
        expect(blockedRetryMocks.publishDispatch).toHaveBeenCalledWith(
            expect.objectContaining({
                attempt: followUpAttemptRef,
                requiresPickupLease: true,
                compiledEnvelope: expect.objectContaining({
                    attemptId: 'attempt_2',
                }),
            })
        )
        expect(pickupResponse1.attemptStatus).toBe('LEASED')
        expect(pickupResponse2).toEqual({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            runStatus: 'ACTIVE',
            attemptStatus: 'LEASED',
            lease: {
                pickupLeaseVersion: 2,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: '2026-04-16T10:20:00.000Z',
                leaseExpiresAt: '2026-04-16T10:35:00.000Z',
            },
        })
        expect(bundleResponse2).toEqual(
            expect.objectContaining({
                bundleId: 'attempt_2:bundle:1',
                attemptId: 'attempt_2',
                pickupLeaseVersion: 2,
                bundleSequence: 1,
            })
        )
        expect(passedPreflightResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_2',
            details: {
                status: 'PASSED',
                checkCount: 1,
                replayed: true,
            },
        })
        expect(completionFinalize).toHaveBeenCalledWith({
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'WAITING_LOCAL_PICKUP',
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 2,
                status: 'PREFLIGHT_REPORTED',
            },
            completion: {
                pickupLeaseVersion: 2,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Retry attempt delivered successfully',
                confidence: 0.94,
                evidence: {
                    checks: ['git_auth_fixed', 'tests_passed'],
                },
                remainingWork: [],
                risks: [],
            },
            latestProjectedState: null,
        })
        expect(completionResponse).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_2',
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })
        expect(blockedRetryMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            1,
            leasedAttempt1,
            ['LEASED', 'PREFLIGHT_REPORTED']
        )
        expect(blockedRetryMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            2,
            preflightedAttempt1,
            ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
        )
        expect(blockedRetryMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            3,
            leasedAttempt2,
            ['LEASED', 'PREFLIGHT_REPORTED']
        )
        expect(blockedRetryMocks.assertAttemptFactWriteAllowed).toHaveBeenNthCalledWith(
            4,
            preflightedAttempt2,
            ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
        )
        expect(blockedRetryMocks.publishRunPickedUp).toHaveBeenCalledTimes(2)
        expect(compile).toHaveBeenCalledTimes(3)
        expect(assemble).toHaveBeenCalledTimes(2)
    })
})
