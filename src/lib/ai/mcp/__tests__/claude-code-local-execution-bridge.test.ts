import { access } from 'fs/promises'
import { describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import { ClaudeCodeRuntimeAdapter } from '@/lib/ai/runtime/claude-code-runtime-adapter'
import { ClaudeCodeToolRuntime } from '@/lib/ai/runtime/claude-code-tool-runtime'
import { TempDirExecutionPackageMaterializer } from '@/lib/ai/runtime/execution-package-materializer'
import { ClaudeCodeLocalExecutionBridge, toClaudeCodeRuntimeRunBundle } from '../claude-code-local-execution-bridge'
import type { StartNoowRuntimeMcpClientLike } from '../types'

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_claude_bridge_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: '2026-04-21T14:00:00.000Z',
        expiresAt: '2026-04-21T14:15:00.000Z',
        bundleSequence: 3,
        pickupLeaseVersion: 4,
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
            goal: 'Ship the Claude Code MCP bridge',
            compiledAt: '2026-04-21T14:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_claude_bridge_1',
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
            protocolSnapshot: {
                protocol: 'MCP',
            },
            contextSummary: 'Use the local Claude Code toolchain for MCP delivery.',
            instructionSnapshot: {
                system: 'Be precise.',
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

function createClient(): StartNoowRuntimeMcpClientLike {
    return {
        listProjects: vi.fn(),
        listAssignedTasks: vi.fn(),
        pickTaskRun: vi.fn(),
        getRunBundle: vi.fn(),
        renewLease: vi.fn(),
        releaseLease: vi.fn(),
        reportPreflight: vi.fn(),
        reportProgress: vi.fn().mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
        }),
        reportBlocker: vi.fn(),
        createAskHumanRequest: vi.fn(),
        listOpenAskHumanRequests: vi.fn(),
        readContextResource: vi.fn(),
        searchContextResources: vi.fn(),
        uploadArtifact: vi.fn().mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
        }),
        submitCompletion: vi.fn().mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
        }),
    }
}

describe('ClaudeCodeLocalExecutionBridge', () => {
    it('reconstructs a runtime RunBundle from MCP bundle responses using the workspace fallback', () => {
        const bundle = toClaudeCodeRuntimeRunBundle(buildBundleResponse(), {
            workspaceId: 'workspace_1',
        })

        expect(bundle).toEqual(
            expect.objectContaining({
                bundleId: 'bundle_claude_bridge_1',
                idempotencyKey: 'attempt_1:bundle_claude_bridge_1',
                envelope: expect.objectContaining({
                    workspaceId: 'workspace_1',
                    localCodingDriver: 'CLAUDE_CODE',
                }),
            })
        )
    })

    it('prepares Claude runtime materialization before starting the local executor', async () => {
        const callOrder: string[] = []
        const runtimeAdapter = new ClaudeCodeRuntimeAdapter(
            {},
            {
                prepareBundle: vi.fn().mockImplementation(async bundle => {
                    callOrder.push(`adapter:${bundle.bundleId}`)
                }),
            }
        )
        const toolRuntime = new ClaudeCodeToolRuntime({
            materialize: vi.fn().mockImplementation(async materializedRun => {
                callOrder.push(`tool:${materializedRun.bundleId}`)
            }),
        })

        const bridge = new ClaudeCodeLocalExecutionBridge(
            buildBundleResponse(),
            createClient(),
            {
                start: vi.fn(),
            },
            runtimeAdapter,
            toolRuntime,
            {
                workspaceId: 'workspace_1',
            }
        )

        const prepared = await bridge.prepare()

        expect(callOrder).toEqual([
            'adapter:bundle_claude_bridge_1',
            'tool:bundle_claude_bridge_1',
        ])
        expect(prepared.materializedRun).toEqual(
            expect.objectContaining({
                driver: 'CLAUDE_CODE',
                target: expect.objectContaining({
                    workspaceId: 'workspace_1',
                    attemptId: 'attempt_1',
                }),
            })
        )
        expect(prepared.materializeResult).toEqual(expect.objectContaining({
            ir: expect.objectContaining({
                targetDriver: 'CLAUDE_CODE',
            }),
            hostPackage: expect.objectContaining({
                driver: 'CLAUDE_CODE',
            }),
            materializedPackage: expect.objectContaining({
                driver: 'CLAUDE_CODE',
            }),
        }))
    })

    it('writes Claude raw events, artifacts, and completion back through MCP after local execution starts', async () => {
        const client = createClient()
        const start = vi.fn().mockResolvedValue({
            runtimeSessionId: 'session_claude_1',
            logicalSessionId: 'logical_session_claude_1',
            resumeToken: 'resume_token_claude_1',
            resumable: true,
            rawEvents: [
                {
                    type: 'system',
                    subtype: 'init',
                    session_id: 'session_claude_1',
                },
                {
                    type: 'assistant',
                    message: {
                        content: [
                            {
                                type: 'tool_use',
                                name: 'Bash',
                                input: {
                                    command: 'npm test',
                                },
                            },
                        ],
                    },
                },
            ],
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Execution summary',
                    content: 'Tests were run locally.',
                },
            ],
            completion: {
                pickupLeaseVersion: 4,
                bundleSequence: 3,
                decision: 'DONE' as const,
                outcomeStatus: 'COMPLETED' as const,
                summary: 'Claude completed the local task.',
                artifactsComplete: true,
                confidence: 0.92,
            },
        })

        const bridge = new ClaudeCodeLocalExecutionBridge(
            buildBundleResponse(),
            client,
            {
                start,
            },
            new ClaudeCodeRuntimeAdapter(),
            new ClaudeCodeToolRuntime(),
            {
                workspaceId: 'workspace_1',
            }
        )

        const result = await bridge.start()

        expect(start).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleResponse: expect.objectContaining({
                    bundleId: 'bundle_claude_bridge_1',
                }),
                bundle: expect.objectContaining({
                    bundleId: 'bundle_claude_bridge_1',
                    pickupLeaseVersion: 4,
                    bundleSequence: 3,
                }),
                materializedRun: expect.objectContaining({
                    driver: 'CLAUDE_CODE',
                    bundleId: 'bundle_claude_bridge_1',
                }),
                materializeResult: expect.objectContaining({
                    ir: expect.objectContaining({
                        targetDriver: 'CLAUDE_CODE',
                    }),
                }),
            })
        )
        expect(client.reportProgress).toHaveBeenCalledTimes(3)
        expect(client.reportProgress).toHaveBeenNthCalledWith(1, expect.objectContaining({
            batchId: expect.stringMatching(/^attempt_1:claude:fact:prepared:/),
            idempotencyKey: expect.stringMatching(/^attempt_1:bundle_claude_bridge_1:claude:fact:prepared:/),
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    type: 'EXECUTION_PACKAGE_PREPARED',
                    source: 'claude-code',
                    projectionPolicy: 'AUDIT_ONLY',
                    payload: expect.objectContaining({
                        targetDriver: 'CLAUDE_CODE',
                    }),
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(2, expect.objectContaining({
            batchId: 'attempt_1:claude:fact:session:session_claude_1',
            idempotencyKey: 'attempt_1:bundle_claude_bridge_1:claude:fact:session:session_claude_1',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    type: 'SESSION_BOUND',
                    source: 'claude-code',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: expect.objectContaining({
                        runtimeSessionRef: 'session_claude_1',
                        runtimeEngine: 'CLAUDE_CODE',
                        logicalSessionId: 'logical_session_claude_1',
                        resumeTokenPresent: true,
                        resumable: true,
                    }),
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(3, expect.objectContaining({
            batchId: 'attempt_1:claude:progress:1',
            idempotencyKey: 'attempt_1:bundle_claude_bridge_1:claude:progress:1',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    type: 'ACTION_REQUESTED',
                    summary: 'Claude Code session initialized.',
                }),
                expect.objectContaining({
                    type: 'ACTION_REQUESTED',
                    summary: 'Claude Code requested Bash.',
                }),
            ],
        }))
        expect(client.uploadArtifact).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'attempt_1:bundle_claude_bridge_1:claude:artifact:1',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Execution summary',
                    content: 'Tests were run locally.',
                },
            ],
        })
        expect(client.submitCompletion).toHaveBeenCalledWith(expect.objectContaining({
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            summary: 'Claude completed the local task.',
        }))
        expect(result).toEqual(expect.objectContaining({
            runtimeSessionId: 'session_claude_1',
            logicalSessionId: 'logical_session_claude_1',
            resumeToken: 'resume_token_claude_1',
            resumable: true,
        }))
    })

    it('cleans up temp-dir execution packages after Claude local execution completes', async () => {
        let packageRootPath: string | null = null
        const toolRuntime = new ClaudeCodeToolRuntime(
            {},
            {
                packageMaterializer: new TempDirExecutionPackageMaterializer(),
            }
        )

        const bridge = new ClaudeCodeLocalExecutionBridge(
            buildBundleResponse(),
            createClient(),
            {
                start: vi.fn().mockImplementation(async input => {
                    packageRootPath = input.materializeResult.materializedPackage.rootPath ?? null
                    return {
                        runtimeSessionId: 'session_claude_cleanup_1',
                    }
                }),
            },
            new ClaudeCodeRuntimeAdapter(),
            toolRuntime,
            {
                workspaceId: 'workspace_1',
            }
        )

        await bridge.start()

        expect(packageRootPath).toBeTruthy()
        await expect(access(packageRootPath!)).rejects.toThrow()
    })
})
