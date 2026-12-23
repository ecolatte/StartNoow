import { access } from 'fs/promises'
import { describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import { CodexRuntimeAdapter } from '@/lib/ai/runtime/codex-runtime-adapter'
import { CodexToolRuntime } from '@/lib/ai/runtime/codex-tool-runtime'
import { TempDirExecutionPackageMaterializer } from '@/lib/ai/runtime/execution-package-materializer'
import { CodexLocalExecutionBridge, toCodexRuntimeRunBundle } from '../codex-local-execution-bridge'
import type { StartNoowRuntimeMcpClientLike } from '../types'

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_codex_bridge_1',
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
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_codex_1',
            goal: 'Ship the Codex MCP bridge',
            compiledAt: '2026-04-21T14:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_codex_bridge_1',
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
            protocolSnapshot: {
                protocol: 'MCP',
            },
            contextSummary: 'Use the local Codex toolchain for MCP delivery.',
            instructionSnapshot: {
                system: 'Be precise.',
            },
            projectRulesSnapshot: {
                noForcePush: true,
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

describe('CodexLocalExecutionBridge', () => {
    it('reconstructs a runtime RunBundle from MCP bundle responses using the workspace fallback', () => {
        const bundle = toCodexRuntimeRunBundle(buildBundleResponse(), {
            workspaceId: 'workspace_1',
        })

        expect(bundle).toEqual(
            expect.objectContaining({
                bundleId: 'bundle_codex_bridge_1',
                idempotencyKey: 'attempt_1:bundle_codex_bridge_1',
                issuedAt: new Date('2026-04-21T14:00:00.000Z'),
                expiresAt: new Date('2026-04-21T14:15:00.000Z'),
                envelope: expect.objectContaining({
                    workspaceId: 'workspace_1',
                    triggerType: 'TASK_ASSIGNED',
                    envelopeVersion: '2026-04-15',
                    createdAt: new Date('2026-04-21T14:00:00.000Z'),
                    compiledAt: new Date('2026-04-21T14:00:01.000Z'),
                }),
            })
        )
    })

    it('prepares Codex runtime materialization before starting the local executor', async () => {
        const callOrder: string[] = []
        const runtimeAdapter = new CodexRuntimeAdapter(
            {},
            {
                prepareBundle: vi.fn().mockImplementation(async bundle => {
                callOrder.push(`adapter:${bundle.bundleId}`)
                }),
            }
        )
        const toolRuntime = new CodexToolRuntime({
            materialize: vi.fn().mockImplementation(async materializedRun => {
                callOrder.push(`tool:${materializedRun.bundleId}`)
            }),
        })

        const bridge = new CodexLocalExecutionBridge(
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
            'adapter:bundle_codex_bridge_1',
            'tool:bundle_codex_bridge_1',
        ])
        expect(prepared.materializedRun).toEqual(
            expect.objectContaining({
                driver: 'CODEX',
                target: expect.objectContaining({
                    workspaceId: 'workspace_1',
                    attemptId: 'attempt_1',
                }),
                transport: expect.objectContaining({
                    pickupLeaseVersion: 4,
                    bundleSequence: 3,
                }),
            })
        )
        expect(prepared.materializeResult).toEqual(expect.objectContaining({
            ir: expect.objectContaining({
                targetDriver: 'CODEX',
            }),
            hostPackage: expect.objectContaining({
                driver: 'CODEX',
            }),
            materializedPackage: expect.objectContaining({
                driver: 'CODEX',
            }),
        }))
    })

    it('writes Codex raw events, artifacts, and completion back through MCP after local execution starts', async () => {
        const client = createClient()
        const start = vi.fn().mockResolvedValue({
            runtimeSessionId: 'session_codex_1',
            logicalSessionId: 'logical_session_codex_1',
            resumeToken: 'resume_token_codex_1',
            resumable: true,
            rawEvents: [
                {
                    id: 'evt_exec_begin_1',
                    msg: {
                        type: 'exec_command_begin',
                        command: 'npm test',
                        text: 'Running npm test',
                    },
                },
                {
                    id: 'evt_reasoning_1',
                    msg: {
                        type: 'reasoning',
                        text: 'Thinking about the next patch.',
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
                summary: 'Codex finished the local task.',
                artifactsComplete: true,
                confidence: 0.92,
            },
        })

        const bridge = new CodexLocalExecutionBridge(
            buildBundleResponse(),
            client,
            {
                start,
            },
            new CodexRuntimeAdapter(),
            new CodexToolRuntime(),
            {
                workspaceId: 'workspace_1',
            }
        )

        const result = await bridge.start()

        expect(start).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleResponse: expect.objectContaining({
                    bundleId: 'bundle_codex_bridge_1',
                }),
                bundle: expect.objectContaining({
                    bundleId: 'bundle_codex_bridge_1',
                    pickupLeaseVersion: 4,
                    bundleSequence: 3,
                }),
                materializedRun: expect.objectContaining({
                    driver: 'CODEX',
                    bundleId: 'bundle_codex_bridge_1',
                }),
                materializeResult: expect.objectContaining({
                    ir: expect.objectContaining({
                        targetDriver: 'CODEX',
                    }),
                }),
            })
        )
        expect(client.reportProgress).toHaveBeenCalledTimes(3)
        expect(client.reportProgress).toHaveBeenNthCalledWith(1, expect.objectContaining({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: expect.stringMatching(/^attempt_1:codex:fact:prepared:/),
            idempotencyKey: expect.stringMatching(/^attempt_1:bundle_codex_bridge_1:codex:fact:prepared:/),
            contractVersion: '2026-04-15',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    type: 'EXECUTION_PACKAGE_PREPARED',
                    source: 'codex',
                    projectionPolicy: 'AUDIT_ONLY',
                    payload: expect.objectContaining({
                        targetDriver: 'CODEX',
                    }),
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(2, expect.objectContaining({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'attempt_1:codex:fact:session:session_codex_1',
            idempotencyKey: 'attempt_1:bundle_codex_bridge_1:codex:fact:session:session_codex_1',
            contractVersion: '2026-04-15',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    type: 'SESSION_BOUND',
                    source: 'codex',
                    projectionPolicy: 'PROJECTOR_ELIGIBLE',
                    payload: expect.objectContaining({
                        runtimeSessionRef: 'session_codex_1',
                        runtimeEngine: 'CODEX',
                        logicalSessionId: 'logical_session_codex_1',
                        resumeTokenPresent: true,
                        resumable: true,
                    }),
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(3, {
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'attempt_1:codex:progress:1',
            idempotencyKey: 'attempt_1:bundle_codex_bridge_1:codex:progress:1',
            contractVersion: '2026-04-15',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            events: [
                expect.objectContaining({
                    eventId: 'evt_exec_begin_1',
                    type: 'ACTION_REQUESTED',
                    stage: 'RUNNING',
                    source: 'codex',
                    sequence: 1,
                    payload: expect.objectContaining({
                        command: 'npm test',
                        driver: 'CODEX',
                    }),
                }),
                expect.objectContaining({
                    eventId: 'evt_reasoning_1',
                    type: 'CODEX_REASONING',
                    projectionPolicy: 'AUDIT_ONLY',
                    sequence: 2,
                }),
            ],
        })
        expect(client.uploadArtifact).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'attempt_1:bundle_codex_bridge_1:codex:artifact:1',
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
        expect(client.submitCompletion).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            idempotencyKey: 'attempt_1:bundle_codex_bridge_1:codex:completion:1',
            pickupLeaseVersion: 4,
            bundleSequence: 3,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: 0.92,
            summary: 'Codex finished the local task.',
            reasonCode: undefined,
            suggestedNextAction: undefined,
            artifactsComplete: true,
            evidence: undefined,
            remainingWork: undefined,
            risks: undefined,
        })
        expect(result).toEqual({
            runtimeSessionId: 'session_codex_1',
            logicalSessionId: 'logical_session_codex_1',
            resumeToken: 'resume_token_codex_1',
            resumable: true,
            rawEvents: expect.any(Array),
            artifacts: expect.any(Array),
            completion: expect.objectContaining({
                decision: 'DONE',
            }),
        })
    })

    it('streams raw events through progress batches without re-reporting the final raw event list', async () => {
        const client = createClient()
        const start = vi.fn().mockImplementation(async ({ onRawEvent }) => {
            const rawEvents = [
                {
                    id: 'evt_exec_begin_stream_1',
                    msg: {
                        type: 'exec_command_begin',
                        command: 'npm test',
                        text: 'Running npm test',
                    },
                },
                {
                    id: 'evt_exec_end_stream_1',
                    msg: {
                        type: 'exec_command_end',
                        command: 'npm test',
                        exit_code: 0,
                        text: 'npm test finished',
                    },
                },
            ]

            for (const rawEvent of rawEvents) {
                await onRawEvent?.(rawEvent)
            }

            return {
                runtimeSessionId: 'session_codex_stream_1',
                rawEvents,
            }
        })
        const bridge = new CodexLocalExecutionBridge(
            buildBundleResponse(),
            client,
            {
                start,
            },
            new CodexRuntimeAdapter(),
            new CodexToolRuntime(),
            {
                workspaceId: 'workspace_1',
                progressFlushBatchSize: 2,
            }
        )

        const result = await bridge.start()

        expect(client.reportProgress).toHaveBeenCalledTimes(3)
        expect(client.reportProgress).toHaveBeenNthCalledWith(1, expect.objectContaining({
            batchId: expect.stringMatching(/^attempt_1:codex:fact:prepared:/),
            events: [
                expect.objectContaining({
                    type: 'EXECUTION_PACKAGE_PREPARED',
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(2, expect.objectContaining({
            batchId: 'attempt_1:codex:progress:1',
            events: [
                expect.objectContaining({
                    eventId: 'evt_exec_begin_stream_1',
                    type: 'ACTION_REQUESTED',
                }),
                expect.objectContaining({
                    eventId: 'evt_exec_end_stream_1',
                    type: 'ACTION_COMPLETED',
                }),
            ],
        }))
        expect(client.reportProgress).toHaveBeenNthCalledWith(3, expect.objectContaining({
            batchId: 'attempt_1:codex:fact:session:session_codex_stream_1',
            events: [
                expect.objectContaining({
                    type: 'SESSION_BOUND',
                    payload: expect.objectContaining({
                        runtimeSessionRef: 'session_codex_stream_1',
                        logicalSessionId: 'thread_1',
                        resumeTokenPresent: false,
                        resumable: false,
                    }),
                }),
            ],
        }))
        expect(result).toEqual({
            runtimeSessionId: 'session_codex_stream_1',
            rawEvents: [
                {
                    id: 'evt_exec_begin_stream_1',
                    msg: {
                        type: 'exec_command_begin',
                        command: 'npm test',
                        text: 'Running npm test',
                    },
                },
                {
                    id: 'evt_exec_end_stream_1',
                    msg: {
                        type: 'exec_command_end',
                        command: 'npm test',
                        exit_code: 0,
                        text: 'npm test finished',
                    },
                },
            ],
        })
    })

    it('cleans up temp-dir execution packages after Codex local execution completes', async () => {
        let packageRootPath: string | null = null
        const toolRuntime = new CodexToolRuntime(
            {},
            {
                packageMaterializer: new TempDirExecutionPackageMaterializer(),
            }
        )

        const bridge = new CodexLocalExecutionBridge(
            buildBundleResponse(),
            createClient(),
            {
                start: vi.fn().mockImplementation(async input => {
                    packageRootPath = input.materializeResult.materializedPackage.rootPath ?? null
                    return {
                        runtimeSessionId: 'session_codex_cleanup_1',
                    }
                }),
            },
            new CodexRuntimeAdapter(),
            toolRuntime,
            {
                workspaceId: 'workspace_1',
            }
        )

        await bridge.start()

        expect(packageRootPath).toBeTruthy()
        await expect(access(packageRootPath!)).rejects.toThrow()
    })

    it('rejects bundle reconstruction when workspaceId cannot be resolved', () => {
        expect(() => toCodexRuntimeRunBundle(buildBundleResponse())).toThrow(
            'CodexLocalExecutionBridge requires workspaceId because RunBundleResponse does not carry it canonically yet'
        )
    })
})
