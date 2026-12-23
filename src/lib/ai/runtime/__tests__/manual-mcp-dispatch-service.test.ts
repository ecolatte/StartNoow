import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const dispatchMocks = vi.hoisted(() => ({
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
    buildPickupLeaseFromAttempt: vi.fn(),
    loadAuthorizedAttemptRecord: vi.fn(),
    toRunAttemptRef: vi.fn(),
    toAgentRunRef: vi.fn(),
    acquireLease: vi.fn(),
    reclaimLease: vi.fn(),
    publishDispatch: vi.fn(),
    publishRunPickedUp: vi.fn(),
    publishLeaseExpired: vi.fn(),
    createAttempt: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: dispatchMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: dispatchMocks.assertWorkspaceMatch,
    buildPickupLeaseFromAttempt: dispatchMocks.buildPickupLeaseFromAttempt,
    loadAuthorizedAttemptRecord: dispatchMocks.loadAuthorizedAttemptRecord,
    toRunAttemptRef: dispatchMocks.toRunAttemptRef,
    toAgentRunRef: dispatchMocks.toAgentRunRef,
}))

vi.mock('../dispatch/prisma-run-dispatch-port', () => ({
    PrismaRunDispatchPort: class PrismaRunDispatchPort {
        acquireLease = dispatchMocks.acquireLease
        reclaimLease = dispatchMocks.reclaimLease
        publish = dispatchMocks.publishDispatch
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishRunPickedUp = dispatchMocks.publishRunPickedUp
        publishLeaseExpired = dispatchMocks.publishLeaseExpired
    },
}))

vi.mock('../prisma-run-attempt-manager', () => ({
    PrismaRunAttemptManager: class PrismaRunAttemptManager {
        createAttempt = dispatchMocks.createAttempt
    },
}))

import { ManualMcpDispatchService } from '../dispatch/manual-mcp-dispatch-service'

const claims = {
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
    tokenId: 'token_1',
    userId: 'user_1',
    scopes: ['runtime.attempt.pickup'],
    expiresAt: new Date('2026-04-30T00:00:00.000Z'),
}

const attemptRecord = {
    id: 'attempt_1',
    runId: 'run_1',
    attemptNo: 1,
    status: 'DISPATCHED',
    leaseStatus: 'PENDING_PICKUP',
    pickupClientId: null,
    pickupLeaseVersion: 0,
    bundleSequence: 2,
    executionThreadId: 'thread_1',
    run: {
        id: 'run_1',
        taskId: 'task_1',
        projectId: 'project_1',
        workspaceId: 'workspace_1',
        employeeId: 'employee_1',
        executionThreadId: 'thread_1',
        runtimeProfileId: 'profile_1',
        repositoryId: 'repo_1',
        triggerType: 'MANUAL_RESTART',
        goal: 'Continue runtime execution',
        deliveryMode: 'CHAT_REPLY',
        createdAt: new Date('2026-04-16T08:45:00.000Z'),
        startedAt: new Date('2026-04-16T09:00:00.000Z'),
        status: 'WAITING_LOCAL_PICKUP',
    },
}

describe('ManualMcpDispatchService', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        dispatchMocks.loadAuthorizedAttemptRecord.mockResolvedValue(attemptRecord)
        dispatchMocks.toRunAttemptRef.mockReturnValue({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'DISPATCHED',
        })
        dispatchMocks.toAgentRunRef.mockReturnValue({
            id: 'run_1',
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            status: 'WAITING_LOCAL_PICKUP',
        })
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('pickups a dispatched attempt through lease acquire and server event publish', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        dispatchMocks.prisma.$transaction.mockImplementation(async callback => callback({
            runAttempt: {
                update: runAttemptUpdate,
            },
        }))
        dispatchMocks.acquireLease.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
            leaseAcquiredAt: new Date('2026-04-16T09:00:00.000Z'),
            leaseExpiresAt: new Date('2026-04-16T09:15:00.000Z'),
        })

        const service = new ManualMcpDispatchService()
        const response = await service.pickupAttempt(claims, 'run_1', 'attempt_1', {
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

        expect(dispatchMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(dispatchMocks.acquireLease).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            'client_1'
        )
        expect(runAttemptUpdate).toHaveBeenCalledWith({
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
        expect(dispatchMocks.publishRunPickedUp).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-16T09:00:00.000Z'),
        })
        expect(response).toEqual({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            runStatus: 'ACTIVE',
            attemptStatus: 'LEASED',
            lease: {
                pickupLeaseVersion: 1,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: '2026-04-16T09:00:00.000Z',
                leaseExpiresAt: '2026-04-16T09:15:00.000Z',
            },
        })
    })

    it('builds bundles from the runtime compiler instead of hand-assembling envelope fields inline', async () => {
        dispatchMocks.prisma.runtimeProfile.findUnique.mockResolvedValue({
            id: 'profile_1',
            code: 'claude-local',
            name: 'Claude Local',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            readinessMode: 'LOCAL_MANUAL_CHECK',
            updatedAt: new Date('2026-04-16T08:40:00.000Z'),
        })
        dispatchMocks.buildPickupLeaseFromAttempt.mockReturnValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            pickupLeaseVersion: 1,
            leaseStatus: 'LEASED',
        })

        const compiledEnvelope = {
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
            createdAt: new Date('2026-04-16T08:45:00.000Z'),
            compiledAt: new Date('2026-04-16T08:50:00.000Z'),
            idempotencyKey: 'attempt_1:bundle:2',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Continue runtime execution',
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
            },
            contextPayload: {
                executionThread: {
                    id: 'thread_1',
                },
            },
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_ONLY',
                allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                blockedCommandProfiles: ['build-heavy'],
                networkProfiles: ['repo-default', 'selected-registries'],
                allowLocalBranchDelivery: true,
                allowPatchArtifactDelivery: true,
                allowRemotePush: false,
                secretScopes: ['project-default'],
                installDependencies: true,
                runBuildCommands: false,
                runTestCommands: true,
            },
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
        }
        const compile = vi.fn().mockResolvedValue(compiledEnvelope)
        const assemble = vi.fn().mockResolvedValue({
            bundleId: 'attempt_1:bundle:2',
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            contractVersion: '2026-04-15',
            issuedAt: new Date('2026-04-16T08:50:30.000Z'),
            expiresAt: new Date('2026-04-16T09:05:00.000Z'),
            idempotencyKey: 'attempt_1:bundle:2',
            bundleSequence: 2,
            pickupLeaseVersion: 1,
            envelope: compiledEnvelope,
        })

        const service = new ManualMcpDispatchService(
            {
                assemble,
            } as never,
            {
                compile,
            } as never
        )

        const response = await service.getRunBundle(claims, 'run_1', 'attempt_1')

        expect(compile).toHaveBeenCalledWith(
            expect.objectContaining({
                intent: expect.objectContaining({
                    workspaceId: 'workspace_1',
                    projectId: 'project_1',
                    taskId: 'task_1',
                    employeeId: 'employee_1',
                    runtimeProfileId: 'profile_1',
                    triggerType: 'MANUAL_RESTART',
                    goal: 'Continue runtime execution',
                }),
                executionThread: {
                    id: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    projectId: 'project_1',
                    employeeId: 'employee_1',
                    targetRepositoryId: 'repo_1',
                },
                snapshot: expect.objectContaining({
                    createdAt: new Date('2026-04-16T08:45:00.000Z'),
                    bundleSequence: 2,
                    deliveryMode: 'CHAT_REPLY',
                }),
            })
        )
        expect(assemble).toHaveBeenCalledWith({
            envelope: compiledEnvelope,
            lease: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                pickupLeaseVersion: 1,
                leaseStatus: 'LEASED',
            },
            bundleSequence: 2,
        })
        expect(response).toEqual({
            bundleId: 'attempt_1:bundle:2',
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            contractVersion: '2026-04-15',
            issuedAt: '2026-04-16T08:50:30.000Z',
            expiresAt: '2026-04-16T09:05:00.000Z',
            bundleSequence: 2,
            pickupLeaseVersion: 1,
            envelope: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                taskId: 'task_1',
                employeeId: 'employee_1',
                executionThreadId: 'thread_1',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                runtimeProfileId: 'profile_1',
                goal: 'Continue runtime execution',
                compiledAt: '2026-04-16T08:50:00.000Z',
                idempotencyKey: 'attempt_1:bundle:2',
                runtimeProfileSnapshot: {
                    code: 'claude-local',
                },
                connectionSnapshot: undefined,
                modelSnapshot: undefined,
                protocolSnapshot: undefined,
                contextPayload: {
                    executionThread: {
                        id: 'thread_1',
                    },
                },
                contextSummary: undefined,
                contextVersion: undefined,
                instructionSnapshot: undefined,
                projectRulesSnapshot: undefined,
                runtimeHooksSnapshot: undefined,
                skillSnapshot: undefined,
                parallelismPolicy: undefined,
                preflightRequirementsSnapshot: undefined,
                permissionPreset: undefined,
                capabilityBundle: {
                    fileReadScope: 'REPO_ONLY',
                    fileWriteScope: 'REPO_ONLY',
                    allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                    blockedCommandProfiles: ['build-heavy'],
                    networkProfiles: ['repo-default', 'selected-registries'],
                    allowLocalBranchDelivery: true,
                    allowPatchArtifactDelivery: true,
                    allowRemotePush: false,
                    secretScopes: ['project-default'],
                    installDependencies: true,
                    runBuildCommands: false,
                    runTestCommands: true,
                },
                guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                completionPolicySnapshot: undefined,
                summaryPolicySnapshot: undefined,
                artifactPolicySnapshot: undefined,
                deliveryMode: undefined,
            },
            serverCapabilities: undefined,
            contextDelivery: undefined,
            skillMaterialization: undefined,
            eventIngestPolicy: undefined,
            artifactUploadPolicy: undefined,
            completionSubmissionPolicy: undefined,
        })
    })

    it('recovers a stale attempt by publishing lease expiry and dispatching a follow-up attempt', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-16T09:30:00.000Z'))

        dispatchMocks.prisma.runPreflightCheck.count.mockResolvedValue(1)
        dispatchMocks.prisma.runEventBatch.count.mockResolvedValue(1)
        dispatchMocks.prisma.agentRunArtifact.count.mockResolvedValue(0)
        dispatchMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)
        dispatchMocks.prisma.$transaction.mockImplementation(async callback => callback({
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
        dispatchMocks.reclaimLease.mockResolvedValue(undefined)
        dispatchMocks.createAttempt.mockResolvedValue({
            id: 'attempt_2',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 2,
            status: 'CREATED',
        })
        dispatchMocks.publishDispatch.mockResolvedValue(undefined)
        const compiledEnvelope = {
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            employeeId: 'employee_1',
            triggerType: 'MANUAL_RESTART',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-16T08:45:00.000Z'),
            compiledAt: new Date('2026-04-16T09:30:00.000Z'),
            idempotencyKey: 'attempt_2:bundle:1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Continue runtime execution',
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
            },
        }
        const compile = vi.fn().mockResolvedValue(compiledEnvelope)

        const service = new ManualMcpDispatchService(undefined as never, {
            compile,
        } as never)
        const response = await service.recoverStaleAttempt(claims, 'run_1', 'attempt_1', 1)

        expect(dispatchMocks.reclaimLease).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            1
        )
        expect(dispatchMocks.publishLeaseExpired).toHaveBeenCalledWith({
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
        expect(dispatchMocks.createAttempt).toHaveBeenCalledWith({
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
        expect(dispatchMocks.publishDispatch).toHaveBeenCalledWith(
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
                publishAt: new Date('2026-04-16T09:30:00.000Z'),
                compiledEnvelope,
            })
        )
        expect(response).toEqual({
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

    it('requeues the same attempt when stale recovery finds no execution facts', async () => {
        dispatchMocks.prisma.runPreflightCheck.count.mockResolvedValue(0)
        dispatchMocks.prisma.runEventBatch.count.mockResolvedValue(0)
        dispatchMocks.prisma.agentRunArtifact.count.mockResolvedValue(0)
        dispatchMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)
        dispatchMocks.prisma.$transaction.mockImplementation(async callback => callback({}))
        dispatchMocks.reclaimLease.mockResolvedValue(undefined)

        const service = new ManualMcpDispatchService()
        const response = await service.recoverStaleAttempt(claims, 'run_1', 'attempt_1', 1)

        expect(dispatchMocks.reclaimLease).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            1
        )
        expect(dispatchMocks.publishLeaseExpired).toHaveBeenCalledWith({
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
        expect(dispatchMocks.createAttempt).not.toHaveBeenCalled()
        expect(dispatchMocks.publishDispatch).not.toHaveBeenCalled()
        expect(response).toEqual({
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
})
