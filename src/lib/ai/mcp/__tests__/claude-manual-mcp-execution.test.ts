import { describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import { ClaudeManualMcpExecutionController } from '../claude-manual-mcp-execution'
import type { StartNoowRuntimeMcpClientLike } from '../types'

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_claude_exec_1',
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
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_claude_1',
            goal: 'Execute Claude Code through the MCP manual flow',
            compiledAt: '2026-04-21T16:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_claude_exec_1',
            permissionPreset: 'RECOMMENDED',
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
                code: 'claude-local',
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
        listAssignedTasks: vi.fn().mockResolvedValue({
            items: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    taskTitle: 'Claude runtime flow',
                    employeeId: 'employee_1',
                    employeeName: 'Runtime Worker',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    createdAt: '2026-04-21T16:00:00.000Z',
                },
            ],
        }),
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

describe('ClaudeManualMcpExecutionController', () => {
    it('runs the canonical pickup -> bundle -> preflight -> bridge execution flow for Claude attempts', async () => {
        const { client, calls } = createClient()
        const start = vi.fn().mockResolvedValue({
            runtimeSessionId: 'session_claude_exec_1',
            rawEvents: [
                {
                    type: 'system',
                    subtype: 'init',
                    session_id: 'session_claude_exec_1',
                },
            ],
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Claude summary',
                    content: 'Claude completed the task.',
                },
            ],
            completion: {
                pickupLeaseVersion: 9,
                bundleSequence: 7,
                decision: 'DONE' as const,
                outcomeStatus: 'COMPLETED' as const,
                summary: 'Claude completed the task.',
                artifactsComplete: true,
            },
        })
        const controller = new ClaudeManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
                idempotencyKeyFactory: operation => `${operation}_key`,
            }
        )

        const result = await controller.executeAttempt({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(result.kind).toBe('executed')
        expect(start).toHaveBeenCalledWith(expect.objectContaining({
            bundleResponse: expect.objectContaining({
                bundleId: 'bundle_claude_exec_1',
            }),
            materializedRun: expect.objectContaining({
                driver: 'CLAUDE_CODE',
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

    it('reports blockers instead of starting execution when preflight is blocked', async () => {
        const { client } = createClient()
        const start = vi.fn()
        const controller = new ClaudeManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
                preflightEvaluator: () => ({
                    status: 'BLOCKED',
                    checks: [
                        {
                            code: 'LOCAL_REPOSITORY_MISSING',
                            status: 'BLOCKED',
                            message: 'Repository is missing.',
                        },
                    ],
                    summary: 'Claude local preflight blocked.',
                    blocker: {
                        code: 'LOCAL_REPOSITORY_MISSING',
                        summary: 'Repository is missing.',
                    },
                }),
            }
        )

        const result = await controller.executeAttempt({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(result.kind).toBe('blocked_preflight')
        expect(start).not.toHaveBeenCalled()
        expect(client.reportBlocker).toHaveBeenCalledWith(expect.objectContaining({
            code: 'LOCAL_REPOSITORY_MISSING',
            summary: 'Repository is missing.',
        }))
    })

    it('blocks before executor start when the resolved local working directory is missing', async () => {
        const { client } = createClient()
        client.getRunBundle = vi.fn().mockResolvedValue(buildRoutedBundleResponse())
        const start = vi.fn()
        const controller = new ClaudeManualMcpExecutionController(
            client,
            {
                start,
            },
            {
                workspaceId: 'workspace_1',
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
})
