import { describe, expect, it, vi } from 'vitest'
import { CodexToolRuntime, materializeCodexRun } from '../codex-tool-runtime'
import type { RunBundle } from '../types'

function buildBundle(overrides: Partial<RunBundle> = {}): RunBundle {
    return {
        bundleId: 'bundle_codex_tool_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T13:10:00.000Z'),
        expiresAt: new Date('2026-04-21T14:10:00.000Z'),
        idempotencyKey: 'attempt_1:bundle_codex_tool_1',
        bundleSequence: 2,
        pickupLeaseVersion: 3,
        clientRequirements: {
            cli: 'codex',
        },
        serverCapabilities: {
            supportsStructuredArtifacts: true,
        },
        contextDelivery: {
            mode: 'runtime-envelope-placeholder',
        },
        skillMaterialization: {
            mode: 'deferred',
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
            createdAt: new Date('2026-04-21T13:10:00.000Z'),
            compiledAt: new Date('2026-04-21T13:10:01.000Z'),
            idempotencyKey: 'attempt_1:bundle_codex_tool_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Materialize Codex local task',
            userInstruction: 'Inspect the repo and prepare a patch.',
            reason: 'MANUAL_RESTART',
            runtimeProfileId: 'profile_codex_1',
            runtimeProfileSnapshot: {
                code: 'codex-local',
            },
            protocolSnapshot: {
                protocol: 'MCP',
            },
            contextSummary: 'Task context summary',
            contextPayload: {
                repo: 'StartNoow',
                executionReadyTaskPacket: {
                    packetSummary: 'Fix runtime packet consumption in local Codex flow',
                    technicalGoal: 'Promote the execution packet into the local Codex prompt',
                    problemStatement: 'Codex currently sees the packet only as raw context JSON.',
                    definitionOfDone: 'Codex prompt contains a dedicated execution task packet section.',
                    targetRepositoryName: 'StartNoow',
                    targetPaths: ['src/lib/ai/mcp', 'src/lib/ai/runtime'],
                    implementationSteps: ['Parse packet', 'Inject prompt section'],
                    acceptanceCriteria: ['Prompt includes primary packet section'],
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
            projectRulesSnapshot: {
                noForcePush: true,
            },
            runtimeHooksSnapshot: {
                beforePatch: 'run tests',
            },
            skillSnapshot: {
                skills: ['repo-review'],
            },
            permissionPreset: 'CONSERVATIVE',
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_LIMITED',
                allowedCommandProfiles: ['analyze', 'edit', 'test'],
                blockedCommandProfiles: ['network-full'],
                networkProfiles: ['repo-default'],
                allowLocalBranchDelivery: true,
                allowPatchArtifactDelivery: true,
                allowRemotePush: false,
                secretScopes: [],
                installDependencies: false,
                runBuildCommands: false,
                runTestCommands: true,
            },
            completionPolicySnapshot: {
                requiresArtifacts: true,
            },
            summaryPolicySnapshot: {
                format: 'markdown',
            },
            artifactPolicySnapshot: {
                allowPatchArtifact: true,
            },
            deliveryMode: 'LOCAL_ONLY',
        },
        ...overrides,
    }
}

describe('CodexToolRuntime', () => {
    it('materializes the canonical USER_MANUAL_MCP codex bundle into a local codex payload', () => {
        expect(materializeCodexRun(buildBundle())).toEqual(
            expect.objectContaining({
                driver: 'CODEX',
                bundleId: 'bundle_codex_tool_1',
                contractVersion: '2026-04-15',
                target: {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    workspaceId: 'workspace_1',
                    taskId: 'task_1',
                    executionThreadId: 'thread_1',
                    employeeId: 'employee_1',
                },
                execution: expect.objectContaining({
                    goal: 'Materialize Codex local task',
                    userInstruction: 'Inspect the repo and prepare a patch.',
                    permissionPreset: 'CONSERVATIVE',
                    guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                    guardrailSummary: 'commands=analyze, edit, test; network=repo-default; delivery=patch-artifact, local-branch',
                    taskPacketBrief: expect.objectContaining({
                        packetSummary: 'Fix runtime packet consumption in local Codex flow',
                        technicalGoal: 'Promote the execution packet into the local Codex prompt',
                        targetScope: 'src/lib/ai/mcp / src/lib/ai/runtime',
                        implementationSteps: ['Parse packet', 'Inject prompt section'],
                    }),
                }),
                runtime: expect.objectContaining({
                    runtimeProfileId: 'profile_codex_1',
                    protocolSnapshot: {
                        protocol: 'MCP',
                    },
                }),
                promptAssembly: expect.objectContaining({
                    contextSummary: 'Task context summary',
                    instructionSnapshot: {
                        system: 'Be precise.',
                    },
                    skillSnapshot: {
                        skills: ['repo-review'],
                    },
                }),
                transport: expect.objectContaining({
                    pickupLeaseVersion: 3,
                    bundleSequence: 2,
                    eventIngestPolicy: {
                        requiresPickupLeaseVersion: true,
                        requiresBundleSequence: true,
                    },
                }),
            })
        )
    })

    it('persists the latest materialized codex payload and forwards it to handlers', async () => {
        const materialize = vi.fn().mockResolvedValue(undefined)
        const toolRuntime = new CodexToolRuntime({
            materialize,
        })
        const bundle = buildBundle()

        const result = await toolRuntime.materialize(bundle)

        expect(materialize).toHaveBeenCalledWith(
            expect.objectContaining({
                driver: 'CODEX',
                target: expect.objectContaining({
                    attemptId: 'attempt_1',
                }),
            }),
            bundle
        )
        expect(toolRuntime.getLatestMaterializedRun()).toEqual(
            expect.objectContaining({
                driver: 'CODEX',
                bundleId: 'bundle_codex_tool_1',
            })
        )
        expect(result).toEqual(expect.objectContaining({
            ir: expect.objectContaining({
                targetDriver: 'CODEX',
            }),
            hostPackage: expect.objectContaining({
                driver: 'CODEX',
                files: expect.arrayContaining([
                    expect.objectContaining({
                        relativePath: 'STARTNOOW_EXECUTION.md',
                    }),
                ]),
            }),
            materializedPackage: expect.objectContaining({
                driver: 'CODEX',
                metadata: expect.objectContaining({
                    materializationMode: 'IN_MEMORY',
                }),
            }),
            revisionMetadata: expect.objectContaining({
                packageKind: 'codex_session_package',
            }),
        }))
        expect(toolRuntime.getLatestMaterializeResult()).toEqual(result)
    })

    it('rejects non-codex bundles instead of materializing the wrong local driver', async () => {
        const toolRuntime = new CodexToolRuntime()

        await expect(
            toolRuntime.materialize(
                buildBundle({
                    envelope: {
                        ...buildBundle().envelope,
                        localCodingDriver: 'CLAUDE_CODE',
                    },
                })
            )
        ).rejects.toThrow('CodexToolRuntime requires bundle.envelope.localCodingDriver = CODEX')
    })
})
