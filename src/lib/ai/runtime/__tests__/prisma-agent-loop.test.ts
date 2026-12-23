import { describe, expect, it, vi } from 'vitest'
import { PrismaAgentLoop } from '../prisma-agent-loop'

describe('PrismaAgentLoop', () => {
    it('records runtime session references after host start', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const acceptPreflight = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
        const relayPreflight = vi.fn().mockResolvedValue(undefined)
        const publishStageChanged = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_running',
            noop: false,
            replayed: true,
        })
        const startRun = vi.fn().mockResolvedValue({
            runtimeSessionRef: {
                id: 'session_1',
                runAttemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                runtimeEngine: 'LOCAL_CODING',
                hostExecutionRef: 'host_exec_1',
                providerSessionId: 'provider_session_1',
                status: 'ACTIVE',
                resumable: true,
                startedAt: new Date('2026-04-17T13:00:00.000Z'),
                lastActiveAt: null,
                closedAt: null,
            },
        })
        const finalizeCompletion = vi.fn()
        const loop = new PrismaAgentLoop(
            {
                hostType: 'PLATFORM_HOST',
                startRun,
                cancelRun: vi.fn(),
            },
            {
                runAttempt: {
                    update: runAttemptUpdate,
                },
            } as never,
            {
                createRun: vi.fn(),
                finalizeCompletion,
            } as never,
            {
                publishStageChanged,
            } as never,
            {
                accept: acceptPreflight,
            } as never,
            {
                relayPreflight,
            } as never
        )

        const result = await loop.execute({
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
                status: 'DISPATCHED',
            },
            envelope: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                executionThreadId: 'thread_1',
                employeeId: 'employee_1',
                triggerType: 'TASK_ASSIGNED',
                envelopeVersion: '2026-04-15',
                createdAt: new Date('2026-04-17T12:59:00.000Z'),
                compiledAt: new Date('2026-04-17T12:59:30.000Z'),
                idempotencyKey: 'attempt_1:direct-run',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'LOCAL_CODING',
                dispatchMode: 'PLATFORM_DIRECT',
                goal: 'Execute direct runtime flow',
                runtimeProfileId: 'profile_1',
                runtimeProfileSnapshot: {},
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
            },
        })

        expect(acceptPreflight).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                status: 'PASSED',
                summary: 'Platform-direct preflight passed.',
                checks: [
                    {
                        code: 'GUARDIAN_CAPABILITY_BUNDLE_READY',
                        status: 'PASSED',
                        message: 'Capability bundle compiled for runtime execution.',
                    },
                    {
                        code: 'CAPABILITY_COMMAND_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Allowed command profiles: analyze, edit, test, git-local.',
                    },
                    {
                        code: 'CAPABILITY_NETWORK_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Network profiles: repo-default, selected-registries.',
                    },
                    {
                        code: 'CAPABILITY_DELIVERY_POLICY_READY',
                        status: 'PASSED',
                        message: 'Allowed delivery modes: patch, local-branch.',
                    },
                ],
            },
            expect.objectContaining({
                batchId: 'server:preflight:attempt_1:attempt_1:direct-run',
                source: 'runtime-server',
                eventMapper: expect.any(Object),
            })
        )
        expect(relayPreflight).toHaveBeenCalledWith(
            expect.objectContaining({
                attemptId: 'attempt_1',
                idempotencyKey: 'attempt_1:direct-run',
            }),
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                status: 'PASSED',
                summary: 'Platform-direct preflight passed.',
                checks: [
                    {
                        code: 'GUARDIAN_CAPABILITY_BUNDLE_READY',
                        status: 'PASSED',
                        message: 'Capability bundle compiled for runtime execution.',
                    },
                    {
                        code: 'CAPABILITY_COMMAND_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Allowed command profiles: analyze, edit, test, git-local.',
                    },
                    {
                        code: 'CAPABILITY_NETWORK_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Network profiles: repo-default, selected-registries.',
                    },
                    {
                        code: 'CAPABILITY_DELIVERY_POLICY_READY',
                        status: 'PASSED',
                        message: 'Allowed delivery modes: patch, local-branch.',
                    },
                ],
            }
        )
        expect(startRun).toHaveBeenCalled()
        expect(runAttemptUpdate).toHaveBeenCalledWith({
            where: {
                id: 'attempt_1',
            },
            data: {
                runtimeSessionRef: 'session_1',
                hostExecutionRef: 'host_exec_1',
                startedAt: new Date('2026-04-17T13:00:00.000Z'),
            },
        })
        expect(publishStageChanged).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            stage: 'RUNNING',
            attemptStatus: 'RUNNING',
            stageKey: 'session_1',
            summary: 'Runtime host started execution',
            startedAt: new Date('2026-04-17T13:00:00.000Z'),
            occurredAt: new Date('2026-04-17T13:00:00.000Z'),
            payload: {
                runtimeSessionRef: 'session_1',
                hostExecutionRef: 'host_exec_1',
                providerSessionId: 'provider_session_1',
            },
        })
        expect(finalizeCompletion).not.toHaveBeenCalled()
        expect(result).toEqual({
            runtimeSessionRef: {
                id: 'session_1',
                runAttemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                runtimeEngine: 'LOCAL_CODING',
                hostExecutionRef: 'host_exec_1',
                providerSessionId: 'provider_session_1',
                status: 'ACTIVE',
                resumable: true,
                startedAt: new Date('2026-04-17T13:00:00.000Z'),
                lastActiveAt: null,
                closedAt: null,
            },
            completion: null,
        })
    })

    it('delegates immediate host completion back into the task execution orchestrator', async () => {
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const acceptPreflight = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
        const relayPreflight = vi.fn().mockResolvedValue(undefined)
        const publishStageChanged = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_running',
            noop: false,
            replayed: true,
        })
        const finalizeCompletion = vi.fn().mockResolvedValue({
            judgment: {
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'COMPLETED',
                summary: 'Delivered through direct host',
                reasonCode: null,
            },
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'COMPLETED',
            },
            occurredAt: new Date('2026-04-17T13:05:00.000Z'),
        })
        const loop = new PrismaAgentLoop(
            {
                hostType: 'PLATFORM_HOST',
                startRun: vi.fn().mockResolvedValue({
                    runtimeSessionRef: {
                        id: 'session_2',
                        runAttemptId: 'attempt_1',
                        executionThreadId: 'thread_1',
                        runtimeEngine: 'LOCAL_CODING',
                        hostExecutionRef: 'host_exec_2',
                        providerSessionId: null,
                        status: 'ACTIVE',
                        resumable: false,
                        startedAt: new Date('2026-04-17T13:04:00.000Z'),
                        lastActiveAt: null,
                        closedAt: null,
                    },
                    completion: {
                        pickupLeaseVersion: 0,
                        bundleSequence: 0,
                        decision: 'DONE',
                        outcomeStatus: 'COMPLETED',
                        summary: 'Delivered through direct host',
                        confidence: 0.97,
                    },
                }),
                cancelRun: vi.fn(),
            },
            {
                runAttempt: {
                    update: runAttemptUpdate,
                },
            } as never,
            {
                createRun: vi.fn(),
                finalizeCompletion,
            } as never,
            {
                publishStageChanged,
            } as never,
            {
                accept: acceptPreflight,
            } as never,
            {
                relayPreflight,
            } as never
        )

        const result = await loop.execute({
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
                status: 'DISPATCHED',
            },
            envelope: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                executionThreadId: 'thread_1',
                employeeId: 'employee_1',
                triggerType: 'TASK_ASSIGNED',
                envelopeVersion: '2026-04-15',
                createdAt: new Date('2026-04-17T13:03:00.000Z'),
                compiledAt: new Date('2026-04-17T13:03:30.000Z'),
                idempotencyKey: 'attempt_1:direct-run',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'LOCAL_CODING',
                dispatchMode: 'PLATFORM_DIRECT',
                goal: 'Execute direct runtime flow',
                runtimeProfileId: 'profile_1',
                runtimeProfileSnapshot: {},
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
            },
        })

        expect(finalizeCompletion).toHaveBeenCalledWith({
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
                status: 'DISPATCHED',
            },
            completion: {
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Delivered through direct host',
                confidence: 0.97,
            },
            latestProjectedState: null,
        })
        expect(acceptPreflight).toHaveBeenCalledWith(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                status: 'PASSED',
                summary: 'Platform-direct preflight passed.',
                checks: [
                    {
                        code: 'GUARDIAN_CAPABILITY_BUNDLE_READY',
                        status: 'PASSED',
                        message: 'Capability bundle compiled for runtime execution.',
                    },
                    {
                        code: 'CAPABILITY_COMMAND_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Allowed command profiles: analyze, edit, test, git-local.',
                    },
                    {
                        code: 'CAPABILITY_NETWORK_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Network profiles: repo-default, selected-registries.',
                    },
                    {
                        code: 'CAPABILITY_DELIVERY_POLICY_READY',
                        status: 'PASSED',
                        message: 'Allowed delivery modes: patch, local-branch.',
                    },
                ],
            },
            expect.objectContaining({
                batchId: 'server:preflight:attempt_1:attempt_1:direct-run',
                source: 'runtime-server',
                eventMapper: expect.any(Object),
            })
        )
        expect(relayPreflight).toHaveBeenCalledWith(
            expect.objectContaining({
                attemptId: 'attempt_1',
                idempotencyKey: 'attempt_1:direct-run',
            }),
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                status: 'PASSED',
                summary: 'Platform-direct preflight passed.',
                checks: [
                    {
                        code: 'GUARDIAN_CAPABILITY_BUNDLE_READY',
                        status: 'PASSED',
                        message: 'Capability bundle compiled for runtime execution.',
                    },
                    {
                        code: 'CAPABILITY_COMMAND_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Allowed command profiles: analyze, edit, test, git-local.',
                    },
                    {
                        code: 'CAPABILITY_NETWORK_PROFILES_READY',
                        status: 'PASSED',
                        message: 'Network profiles: repo-default, selected-registries.',
                    },
                    {
                        code: 'CAPABILITY_DELIVERY_POLICY_READY',
                        status: 'PASSED',
                        message: 'Allowed delivery modes: patch, local-branch.',
                    },
                ],
            }
        )
        expect(publishStageChanged).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            stage: 'RUNNING',
            attemptStatus: 'RUNNING',
            stageKey: 'session_2',
            summary: 'Runtime host started execution',
            startedAt: new Date('2026-04-17T13:04:00.000Z'),
            occurredAt: new Date('2026-04-17T13:04:00.000Z'),
            payload: {
                runtimeSessionRef: 'session_2',
                hostExecutionRef: 'host_exec_2',
                providerSessionId: undefined,
            },
        })
        expect(result.completion).toEqual({
            judgment: {
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'COMPLETED',
                summary: 'Delivered through direct host',
                reasonCode: null,
            },
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'COMPLETED',
            },
            occurredAt: new Date('2026-04-17T13:05:00.000Z'),
        })
    })
})
