import { describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import { CodexManualMcpExecutionController } from '../codex-manual-mcp-execution'
import type { StartNoowRuntimeMcpClientLike } from '../types'

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_codex_exec_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: '2026-04-21T16:00:00.000Z',
        bundleSequence: 7,
        pickupLeaseVersion: 9,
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
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_codex_1',
            goal: 'Execute Codex through the MCP manual flow',
            compiledAt: '2026-04-21T16:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_codex_exec_1',
            permissionPreset: 'CONSERVATIVE',
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_ONLY',
                allowedCommandProfiles: ['analyze', 'edit', 'test'],
                blockedCommandProfiles: ['deploy'],
                networkProfiles: ['repo-default'],
                allowLocalBranchDelivery: true,
                allowPatchArtifactDelivery: true,
                allowRemotePush: false,
                secretScopes: [],
                installDependencies: false,
                runBuildCommands: false,
                runTestCommands: true,
            },
            runtimeProfileSnapshot: {
                code: 'codex-local',
            },
        },
        eventIngestPolicy: {
            requiresPickupLeaseVersion: true,
            requiresBundleSequence: true,
        },
        artifactUploadPolicy: {
            acceptsInlineContent: true,
            acceptsUriReferences: true,
        },
        completionSubmissionPolicy: {
            requiresDecisionAndOutcome: true,
        },
    } as RunBundleResponse
}

function buildRoutedBundleResponse(): RunBundleResponse {
    return {
        ...buildBundleResponse(),
        envelope: {
            ...buildBundleResponse().envelope,
            contextPayload: {
                localExecutionTarget: {
                    projectId: 'project_1',
                    projectName: 'Runtime Kernel',
                    repositoryId: 'repo_1',
                    repositoryName: 'startnoow-web',
                    repositoryPathHint: 'apps/web',
                    workingDirectoryHint: 'apps/web/runtime-kernel',
                },
            },
        },
    }
}

function createClient() {
    const calls: string[] = []

    const client: StartNoowRuntimeMcpClientLike = {
        listProjects: vi.fn(),
        listAssignedTasks: vi.fn().mockImplementation(async () => ({
            items: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    taskTitle: 'Codex runtime flow',
                    employeeId: 'employee_1',
                    employeeName: 'Runtime Worker',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    createdAt: '2026-04-21T16:00:00.000Z',
                },
            ],
        })),
        pickTaskRun: vi.fn().mockImplementation(async () => {
            calls.push('pickup')
            return {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                runStatus: 'ACTIVE',
                attemptStatus: 'LEASED',
                lease: {
                    pickupLeaseVersion: 9,
                    leaseStatus: 'LEASED',
                    leaseAcquiredAt: '2026-04-21T16:00:00.000Z',
                    leaseExpiresAt: '2026-04-21T16:15:00.000Z',
                },
            }
        }),
        getRunBundle: vi.fn().mockImplementation(async () => {
            calls.push('bundle')
            return buildBundleResponse()
        }),
        renewLease: vi.fn().mockImplementation(async ({ pickupLeaseVersion }: { pickupLeaseVersion: number }) => {
            calls.push('renew')
            return {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                runStatus: 'ACTIVE',
                attemptStatus: 'RUNNING',
                lease: {
                    pickupLeaseVersion: pickupLeaseVersion + 1,
                    leaseStatus: 'LEASED',
                    leaseAcquiredAt: '2026-04-21T16:00:00.000Z',
                    leaseExpiresAt: '2026-04-21T16:30:00.000Z',
                },
            }
        }),
        releaseLease: vi.fn().mockImplementation(async () => {
            calls.push('release')
            return {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                runStatus: 'WAITING_LOCAL_PICKUP',
                attemptStatus: 'DISPATCHED',
                lease: {
                    pickupLeaseVersion: 10,
                    leaseStatus: 'RELEASED',
                    leaseAcquiredAt: '2026-04-21T16:00:00.000Z',
                    leaseExpiresAt: '2026-04-21T16:15:00.000Z',
                },
            }
        }),
        reportPreflight: vi.fn().mockImplementation(async () => {
            calls.push('preflight')
            return {
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }
        }),
        reportProgress: vi.fn().mockImplementation(async () => {
            calls.push('progress')
            return {
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }
        }),
        reportBlocker: vi.fn().mockImplementation(async () => {
            calls.push('blocker')
            return {
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }
        }),
        createAskHumanRequest: vi.fn(),
        listOpenAskHumanRequests: vi.fn(),
        readContextResource: vi.fn(),
        searchContextResources: vi.fn(),
        uploadArtifact: vi.fn().mockImplementation(async () => {
            calls.push('artifact')
            return {
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }
        }),
        submitCompletion: vi.fn().mockImplementation(async () => {
            calls.push('completion')
            return {
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }
        }),
    }

    return {
        client,
        calls,
    }
}

describe('CodexManualMcpExecutionController', () => {
    it('runs the canonical pickup -> bundle -> preflight -> bridge execution flow for Codex attempts', async () => {
        const { client, calls } = createClient()
        const onProgressReported = vi.fn()
        const onArtifactsUploaded = vi.fn()
        const onCompletionSubmitted = vi.fn()
        const start = vi.fn().mockResolvedValue({
            runtimeSessionId: 'session_codex_exec_1',
            rawEvents: [
                {
                    id: 'evt_exec_begin_1',
                    msg: {
                        type: 'exec_command_begin',
                        command: 'npm test',
                        text: 'Running npm test',
                    },
                },
            ],
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Codex summary',
                    content: 'Codex completed the task.',
                },
            ],
            completion: {
                pickupLeaseVersion: 9,
                bundleSequence: 7,
                decision: 'DONE' as const,
                outcomeStatus: 'COMPLETED' as const,
                summary: 'Codex completed the task.',
                artifactsComplete: true,
            },
        })
        const controller = new CodexManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
                idempotencyKeyFactory: operation => `${operation}_key`,
                onProgressReported,
                onArtifactsUploaded,
                onCompletionSubmitted,
            }
        )

        const result = await controller.executeAttempt({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(result.kind).toBe('executed')
        expect(start).toHaveBeenCalledWith(expect.objectContaining({
            bundleResponse: expect.objectContaining({
                bundleId: 'bundle_codex_exec_1',
            }),
            materializedRun: expect.objectContaining({
                driver: 'CODEX',
                target: expect.objectContaining({
                    workspaceId: 'workspace_1',
                }),
            }),
        }))
        expect(client.pickTaskRun).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            workspaceId: 'workspace_1',
            idempotencyKey: 'pickup_key',
        })
        expect(client.reportPreflight).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'preflight_key',
            pickupLeaseVersion: 9,
            bundleSequence: 7,
            status: 'PASSED',
            checks: [
                {
                    code: 'LOCAL_REPOSITORY_READY',
                    status: 'PASSED',
                    message: `Local repository is ready for Codex execution: ${process.cwd()}`,
                },
            ],
            summary: 'Codex local preflight passed.',
        })
        expect(onProgressReported).toHaveBeenCalledTimes(3)
        expect(onProgressReported).toHaveBeenNthCalledWith(1, {
            batchId: expect.stringMatching(/^attempt_1:codex:fact:prepared:/),
            events: [
                expect.objectContaining({
                    type: 'EXECUTION_PACKAGE_PREPARED',
                }),
            ],
        })
        expect(onProgressReported).toHaveBeenNthCalledWith(2, {
            batchId: 'attempt_1:codex:fact:session:session_codex_exec_1',
            events: [
                expect.objectContaining({
                    type: 'SESSION_BOUND',
                }),
            ],
        })
        expect(onProgressReported).toHaveBeenNthCalledWith(3, {
            batchId: 'attempt_1:codex:progress:1',
            events: [
                expect.objectContaining({
                    type: 'ACTION_REQUESTED',
                }),
            ],
        })
        expect(onArtifactsUploaded).toHaveBeenCalledWith({
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Codex summary',
                    content: 'Codex completed the task.',
                },
            ],
        })
        expect(onCompletionSubmitted).toHaveBeenCalledWith({
            completion: {
                pickupLeaseVersion: 9,
                bundleSequence: 7,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Codex completed the task.',
                artifactsComplete: true,
            },
        })
        expect(calls).toEqual([
            'pickup',
            'bundle',
            'preflight',
            'progress',
            'progress',
            'progress',
            'artifact',
            'completion',
        ])
    })

    it('reports blocker facts and stops before executor start when preflight is blocked', async () => {
        const { client, calls } = createClient()
        const start = vi.fn()
        const controller = new CodexManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
                idempotencyKeyFactory: operation => `${operation}_key`,
                preflightEvaluator: () => ({
                    status: 'BLOCKED',
                    checks: [
                        {
                            code: 'MISSING_GIT_CREDENTIAL',
                            status: 'BLOCKED',
                            message: 'Git credentials are missing locally.',
                        },
                    ],
                    summary: 'Codex local preflight blocked.',
                }),
            }
        )

        const result = await controller.executeAttempt({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(result).toEqual(
            expect.objectContaining({
                kind: 'blocked_preflight',
                blockerAck: expect.objectContaining({
                    accepted: true,
                }),
            })
        )
        expect(client.reportBlocker).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'blocker_key',
            pickupLeaseVersion: 9,
            bundleSequence: 7,
            code: 'MISSING_GIT_CREDENTIAL',
            summary: 'Codex local preflight blocked.',
            details: undefined,
        })
        expect(start).not.toHaveBeenCalled()
        expect(calls).toEqual([
            'pickup',
            'bundle',
            'preflight',
            'blocker',
        ])
    })

    it('lists assigned tasks against the configured workspace', async () => {
        const { client } = createClient()
        const controller = new CodexManualMcpExecutionController(
            client,
            {
                start: vi.fn(),
            },
            {
                workspaceId: 'workspace_1',
            }
        )

        const pending = await controller.listAssignedTasks()

        expect(client.listAssignedTasks).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
        })
        expect(pending.items[0]).toEqual(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
            })
        )
    })

    it('blocks before executor start when the resolved local working directory is missing', async () => {
        const { client } = createClient()
        client.getRunBundle = vi.fn().mockResolvedValue(buildRoutedBundleResponse())
        const start = vi.fn()
        const controller = new CodexManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
                idempotencyKeyFactory: operation => `${operation}_key`,
                localExecutionBaseCwd: '/home/demo/code',
                localExecutionPathExists: vi.fn().mockResolvedValue(false),
            }
        )

        const result = await controller.executeAttempt({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(result.kind).toBe('blocked_preflight')
        expect(client.reportPreflight).toHaveBeenCalledWith(expect.objectContaining({
            status: 'BLOCKED',
            checks: [
                {
                    code: 'LOCAL_EXECUTION_NOT_READY',
                    status: 'BLOCKED',
                    message: 'Resolved local working directory does not exist: /home/demo/code/apps/web/runtime-kernel',
                },
            ],
        }))
        expect(client.reportBlocker).toHaveBeenCalledWith(expect.objectContaining({
            code: 'LOCAL_EXECUTION_NOT_READY',
            summary: 'Local working directory is unavailable: /home/demo/code/apps/web/runtime-kernel',
            details: expect.objectContaining({
                resolvedCwd: '/home/demo/code/apps/web/runtime-kernel',
                projectId: 'project_1',
                repositoryId: 'repo_1',
            }),
        }))
        expect(start).not.toHaveBeenCalled()
    })

    it('releases the pickup lease before failing when the fetched bundle is not a CODEX manual bundle', async () => {
        const { client, calls } = createClient()
        const onLeaseReleased = vi.fn()
        client.getRunBundle = vi.fn().mockImplementation(async () => {
            calls.push('bundle')
            return {
                ...buildBundleResponse(),
                envelope: {
                    ...buildBundleResponse().envelope,
                    localCodingDriver: 'CLAUDE_CODE',
                },
            }
        })
        const controller = new CodexManualMcpExecutionController(
            client,
            {
                start: vi.fn(),
            },
            {
                workspaceId: 'workspace_1',
                idempotencyKeyFactory: operation => `${operation}_key`,
                onLeaseReleased,
            }
        )

        await expect(
            controller.executeAttempt({
                runId: 'run_1',
                attemptId: 'attempt_1',
            })
        ).rejects.toThrow('CodexManualMcpExecutionController requires bundle.envelope.localCodingDriver = CODEX')

        expect(client.releaseLease).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'release_key',
            pickupLeaseVersion: 9,
        })
        expect(onLeaseReleased).toHaveBeenCalledWith({
            pickupLeaseVersion: 10,
            leaseStatus: 'RELEASED',
        })
        expect(calls).toEqual([
            'pickup',
            'bundle',
            'release',
        ])
    })

    it('renews the pickup lease during long-running execution and uses the latest lease version for completion writes', async () => {
        vi.useFakeTimers()
        try {
            const { client, calls } = createClient()
            const onLeaseRenewed = vi.fn()
            const start = vi.fn().mockImplementation(async () => {
                await new Promise(resolve => setTimeout(resolve, 25))
                return {
                    completion: {
                        pickupLeaseVersion: 9,
                        bundleSequence: 7,
                        decision: 'DONE' as const,
                        outcomeStatus: 'COMPLETED' as const,
                        summary: 'Codex completed after renewing the lease.',
                    },
                }
            })
            const controller = new CodexManualMcpExecutionController(
                client,
                {
                    start,
                },
                {
                    workspaceId: 'workspace_1',
                    idempotencyKeyFactory: operation => `${operation}_key`,
                    leaseHeartbeatIntervalMs: 10,
                    onLeaseRenewed,
                }
            )

            const executionPromise = controller.executeAttempt({
                runId: 'run_1',
                attemptId: 'attempt_1',
            })
            await vi.waitFor(() => {
                expect(start).toHaveBeenCalledTimes(1)
            })
            await vi.advanceTimersByTimeAsync(30)
            const result = await executionPromise

            expect(result.kind).toBe('executed')
            expect(client.renewLease).toHaveBeenCalled()
            const submitCompletionCall = vi.mocked(client.submitCompletion).mock.calls[0]?.[0]
            expect(submitCompletionCall).toEqual(expect.objectContaining({
                bundleSequence: 7,
                summary: 'Codex completed after renewing the lease.',
            }))
            expect(submitCompletionCall?.pickupLeaseVersion).toBeGreaterThan(9)
            expect(onLeaseRenewed).toHaveBeenCalledWith({
                pickupLeaseVersion: 10,
                leaseExpiresAt: '2026-04-21T16:30:00.000Z',
            })
            expect(calls).toContain('renew')
        } finally {
            vi.useRealTimers()
        }
    })

    it('releases the latest pickup lease after explicit cancellation requests', async () => {
        vi.useFakeTimers()
        try {
            const { client, calls } = createClient()
            const onLeaseReleased = vi.fn()
            let resolveExecution: ((value: {
                completion: {
                    pickupLeaseVersion: number
                    bundleSequence: number
                    decision: 'BLOCKED'
                    outcomeStatus: 'ABANDONED'
                    summary: string
                }
            }) => void) | null = null
            const start = vi.fn().mockImplementation(() => new Promise(resolve => {
                resolveExecution = resolve
            }))
            const cancel = vi.fn().mockImplementation(async () => {
                resolveExecution?.({
                    completion: {
                        pickupLeaseVersion: 9,
                        bundleSequence: 7,
                        decision: 'BLOCKED',
                        outcomeStatus: 'ABANDONED',
                        summary: 'Codex execution was canceled by signal.',
                    },
                })
            })
            const controller = new CodexManualMcpExecutionController(
                client,
                {
                    start,
                    cancel,
                },
                {
                    workspaceId: 'workspace_1',
                    idempotencyKeyFactory: operation => `${operation}_key`,
                    leaseHeartbeatIntervalMs: 10,
                    onLeaseReleased,
                }
            )

            const executionPromise = controller.executeAttempt({
                runId: 'run_1',
                attemptId: 'attempt_1',
            })
            await vi.waitFor(() => {
                expect(start).toHaveBeenCalledTimes(1)
            })
            await vi.advanceTimersByTimeAsync(20)
            const canceled = await controller.cancelActiveExecution('SIGTERM')
            const result = await executionPromise

            expect(canceled).toBe(true)
            expect(cancel).toHaveBeenCalledWith({
                signal: 'SIGTERM',
            })
            expect(result).toEqual(expect.objectContaining({
                kind: 'executed',
                leaseRelease: expect.objectContaining({
                    lease: expect.objectContaining({
                        leaseStatus: 'RELEASED',
                    }),
                }),
            }))
            const releaseLeaseCall = vi.mocked(client.releaseLease).mock.calls[0]?.[0]
            expect(releaseLeaseCall).toEqual(expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'release_key',
            }))
            expect(releaseLeaseCall?.pickupLeaseVersion).toBeGreaterThan(9)
            expect(onLeaseReleased).toHaveBeenCalledWith({
                pickupLeaseVersion: 10,
                leaseStatus: 'RELEASED',
            })
            expect(calls).toContain('release')
        } finally {
            vi.useRealTimers()
        }
    })
})
