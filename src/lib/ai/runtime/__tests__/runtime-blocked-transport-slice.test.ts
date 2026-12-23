import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const blockedTransportServiceMocks = vi.hoisted(() => ({
    prisma: {
        $transaction: vi.fn(),
        runtimeProfile: {
            findUnique: vi.fn(),
        },
        completionJudgment: {
            findUnique: vi.fn(),
        },
    },
    loadAuthorizedAttemptRecord: vi.fn(),
    acquireLease: vi.fn(),
    batchPersist: vi.fn(),
    publishRunPickedUp: vi.fn(),
    publishDeliveryReady: vi.fn(),
    publishCompletionJudged: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: blockedTransportServiceMocks.prisma,
}))

vi.mock('../runtime-access', async () => {
    const actual = await vi.importActual<typeof import('../runtime-access')>('../runtime-access')

    return {
        ...actual,
        loadAuthorizedAttemptRecord: blockedTransportServiceMocks.loadAuthorizedAttemptRecord,
    }
})

vi.mock('../dispatch/prisma-run-dispatch-port', () => ({
    PrismaRunDispatchPort: class PrismaRunDispatchPort {
        acquireLease = blockedTransportServiceMocks.acquireLease
    },
}))

vi.mock('../prisma-run-event-batch-sink', () => ({
    PrismaRunEventBatchSink: class PrismaRunEventBatchSink {
        persist = blockedTransportServiceMocks.batchPersist
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishRunPickedUp = blockedTransportServiceMocks.publishRunPickedUp
        publishDeliveryReady = blockedTransportServiceMocks.publishDeliveryReady
        publishCompletionJudged = blockedTransportServiceMocks.publishCompletionJudged
    },
}))

vi.mock('../runtime-route-helpers', () => ({
    hashLocalAccessToken: vi.fn().mockReturnValue('token_hash'),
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
    updatedAt: new Date('2026-04-20T10:00:00.000Z'),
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
    goal: 'Fix local Git auth before retry',
    deliveryMode: 'CHAT_REPLY',
    createdAt: new Date('2026-04-20T09:55:00.000Z'),
    startedAt: new Date('2026-04-20T10:00:00.000Z'),
    status: 'WAITING_LOCAL_PICKUP',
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
    compiledEnvelopePayload: null,
    envelopeVersion: '2026-04-15',
    compiledFromTaskVersion: 1,
    compiledFromThreadVersion: 1,
    compiledFromProfileVersion: 1,
    compiledFromCommentIds: [],
    compiledAt: new Date('2026-04-20T09:59:00.000Z'),
    idempotencyKey: 'attempt_1:bundle:1',
    localCodingDriver: 'CLAUDE_CODE',
    dispatchMode: 'USER_MANUAL_MCP',
    run: baseRun,
}

const leasedAttempt = {
    ...dispatchedAttempt,
    status: 'LEASED',
    leaseStatus: 'LEASED',
    pickupLeaseVersion: 1,
    leaseAcquiredAt: new Date('2026-04-20T10:00:00.000Z'),
    leaseExpiresAt: new Date('2026-04-20T10:15:00.000Z'),
    pickupSource: 'claude_code_skill',
    pickupClientId: 'client_1',
    pickupClientVersion: '1.0.0',
    pickupClientSnapshot: {
        tool: 'claude_code',
        clientId: 'client_1',
        clientVersion: '1.0.0',
    },
}

const preflightedAttempt = {
    ...leasedAttempt,
    status: 'PREFLIGHT_REPORTED',
}

const blockedAttempt = {
    ...leasedAttempt,
    status: 'BLOCKED',
}

function buildCompiledEnvelope() {
    return {
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        taskId: 'task_1',
        executionThreadId: 'thread_1',
        employeeId: 'employee_1',
        triggerType: 'MANUAL_RESTART',
        envelopeVersion: '2026-04-15',
        createdAt: new Date('2026-04-20T09:55:00.000Z'),
        compiledAt: new Date('2026-04-20T10:00:10.000Z'),
        idempotencyKey: 'attempt_1:bundle:1',
        executionPlane: 'USER_LOCAL',
        hostType: 'USER_LOCAL_HOST',
        adapterType: 'LOCAL_CODING',
        localCodingDriver: 'CLAUDE_CODE',
        dispatchMode: 'USER_MANUAL_MCP',
        goal: 'Fix local Git auth before retry',
        runtimeProfileId: 'profile_1',
        runtimeProfileSnapshot: {
            code: 'claude-local',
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

describe('runtime blocked transport slice', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        blockedTransportServiceMocks.loadAuthorizedAttemptRecord
            .mockResolvedValueOnce(dispatchedAttempt)
            .mockResolvedValueOnce(leasedAttempt)
            .mockResolvedValueOnce(leasedAttempt)
            .mockResolvedValueOnce(preflightedAttempt)
            .mockResolvedValueOnce(blockedAttempt)

        blockedTransportServiceMocks.prisma.runtimeProfile.findUnique.mockResolvedValue(runtimeProfile)
        blockedTransportServiceMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)

        blockedTransportServiceMocks.acquireLease.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
            leaseAcquiredAt: new Date('2026-04-20T10:00:00.000Z'),
            leaseExpiresAt: new Date('2026-04-20T10:15:00.000Z'),
        })

        blockedTransportServiceMocks.batchPersist
            .mockResolvedValueOnce({
                batchRecordId: 'batch_preflight_blocked_transport',
                created: true,
                noop: false,
                replayed: true,
            })
            .mockResolvedValueOnce({
                batchRecordId: 'batch_blocker_transport',
                created: true,
                noop: false,
                replayed: true,
            })
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('runs pickup -> bundle -> blocked preflight -> blocker and rejects direct completion on the blocked attempt', async () => {
        const pickupAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const blockedPreflightDeleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const blockedPreflightCreateMany = vi.fn().mockResolvedValue({ count: 1 })

        blockedTransportServiceMocks.prisma.$transaction
            .mockImplementationOnce(async callback => callback({
                runAttempt: {
                    update: pickupAttemptUpdate,
                },
            }))
            .mockImplementationOnce(async callback => callback({
                runPreflightCheck: {
                    deleteMany: blockedPreflightDeleteMany,
                    createMany: blockedPreflightCreateMany,
                },
            }))
            .mockImplementationOnce(async callback => callback({}))

        const compile = vi.fn().mockImplementation(async input => {
            expect(input.attempt).toEqual(
                expect.objectContaining({
                    id: 'attempt_1',
                    runId: 'run_1',
                    attemptNo: 1,
                    status: 'LEASED',
                })
            )

            return buildCompiledEnvelope()
        })
        const assemble = vi.fn().mockImplementation(async input => ({
            bundleId: 'attempt_1:bundle:1',
            runId: input.envelope.runId,
            attemptId: input.envelope.attemptId,
            attemptNo: input.envelope.attemptNo,
            contractVersion: '2026-04-15',
            issuedAt: new Date('2026-04-20T10:00:20.000Z'),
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

        const pickupResponse = await dispatchService.pickupAttempt(claims, 'run_1', 'attempt_1', {
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_blocked_transport_1',
            pickupSource: 'claude_code_skill',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
        })

        const bundleResponse = await dispatchService.getRunBundle(claims, 'run_1', 'attempt_1')

        const blockedPreflightResponse = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_blocked_transport_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            status: 'BLOCKED',
            checks: [
                {
                    code: 'MISSING_GIT_CREDENTIAL',
                    status: 'BLOCKED',
                    message: 'Git credential is missing for push',
                },
            ],
        })

        const blockerResponse = await reportRunBlocker(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'blocker_transport_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            code: 'MISSING_GIT_CREDENTIAL',
            summary: 'Git credential is missing for push',
            details: {
                missingScope: 'repo',
            },
        })

        await expect(
            submitRunCompletion(claims, 'run_1', 'attempt_1', {
                idempotencyKey: 'completion_blocked_transport_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Should not complete while blocked',
            })
        ).rejects.toMatchObject({
            status: 409,
            message: '当前 attempt 不处于可写入状态',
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
                leaseAcquiredAt: '2026-04-20T10:00:00.000Z',
                leaseExpiresAt: '2026-04-20T10:15:00.000Z',
            },
        })
        expect(bundleResponse).toEqual(
            expect.objectContaining({
                bundleId: 'attempt_1:bundle:1',
                attemptId: 'attempt_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                envelope: expect.objectContaining({
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                }),
                eventIngestPolicy: {
                    requiresPickupLeaseVersion: true,
                    requiresBundleSequence: true,
                },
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
                    message: 'Git credential is missing for push',
                    status: 'BLOCKED',
                    severity: 'ERROR',
                    requirementPayload: {
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        title: '缺少 Git 凭证',
                        description: 'Git credential is missing for push',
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
        expect(blockedTransportServiceMocks.batchPersist).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:preflight:attempt_1:preflight_blocked_transport_1',
                events: expect.arrayContaining([
                    expect.objectContaining({
                        type: 'PREFLIGHT_REPORTED',
                    }),
                    expect.objectContaining({
                        type: 'BLOCKER_REPORTED',
                    }),
                ]),
            })
        )
        expect(blockedTransportServiceMocks.batchPersist).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:blocker:attempt_1:blocker_transport_1',
                events: expect.arrayContaining([
                    expect.objectContaining({
                        type: 'BLOCKER_REPORTED',
                    }),
                ]),
            })
        )
        expect(blockedTransportServiceMocks.prisma.completionJudgment.findUnique).toHaveBeenCalledWith({
            where: {
                attemptId: 'attempt_1',
            },
        })
        expect(blockedTransportServiceMocks.publishRunPickedUp).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-20T10:00:00.000Z'),
        })
        expect(blockedTransportServiceMocks.publishDeliveryReady).not.toHaveBeenCalled()
        expect(blockedTransportServiceMocks.publishCompletionJudged).not.toHaveBeenCalled()
        expect(blockedTransportServiceMocks.prisma.$transaction).toHaveBeenCalledTimes(3)
        expect(compile).toHaveBeenCalledTimes(1)
        expect(assemble).toHaveBeenCalledTimes(1)
    })
})
