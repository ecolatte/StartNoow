import { describe, expect, it, vi } from 'vitest'
import { ClaudeCodeToolRuntime, materializeClaudeCodeRun } from '../claude-code-tool-runtime'
import type { RunBundle } from '../types'

function buildBundle(): RunBundle {
    return {
        bundleId: 'bundle_claude_tool_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T12:00:00.000Z'),
        expiresAt: null,
        idempotencyKey: 'attempt_1:bundle_claude_tool_1',
        bundleSequence: 1,
        pickupLeaseVersion: 1,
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
            createdAt: new Date('2026-04-21T12:00:00.000Z'),
            compiledAt: new Date('2026-04-21T12:00:01.000Z'),
            idempotencyKey: 'attempt_1:bundle_claude_tool_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Run Claude Code through the local MCP bridge',
            userInstruction: 'Inspect the repo and propose a patch.',
            runtimeProfileId: 'profile_claude_1',
            permissionPreset: 'RECOMMENDED',
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_ONLY',
                allowedCommandProfiles: ['analyze', 'edit'],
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
            contextPayload: {
                executionReadyTaskPacket: {
                    packetSummary: 'Fix runtime packet consumption in local Claude flow',
                    technicalGoal: 'Promote the execution packet into the local Claude prompt',
                    problemStatement: 'Claude currently sees the packet only as raw context JSON.',
                    definitionOfDone: 'Claude prompt contains a dedicated execution task packet section.',
                    targetRepositoryName: 'StartNoow',
                    targetModules: ['runtime', 'mcp'],
                    implementationSteps: ['Parse packet', 'Inject prompt section'],
                    acceptanceCriteria: ['Prompt includes primary packet section'],
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
        },
    }
}

describe('ClaudeCodeToolRuntime', () => {
    it('materializes the canonical USER_MANUAL_MCP claude bundle into a local claude payload', () => {
        const materialized = materializeClaudeCodeRun(buildBundle())

        expect(materialized).toEqual(expect.objectContaining({
            driver: 'CLAUDE_CODE',
            target: expect.objectContaining({
                workspaceId: 'workspace_1',
                attemptId: 'attempt_1',
            }),
            execution: expect.objectContaining({
                goal: 'Run Claude Code through the local MCP bridge',
                guardrailSummary: 'commands=analyze, edit; network=repo-default; delivery=patch-artifact, local-branch',
                taskPacketBrief: expect.objectContaining({
                    packetSummary: 'Fix runtime packet consumption in local Claude flow',
                    technicalGoal: 'Promote the execution packet into the local Claude prompt',
                    targetScope: 'runtime / mcp',
                    implementationSteps: ['Parse packet', 'Inject prompt section'],
                }),
            }),
        }))
    })

    it('persists the latest materialized claude payload and forwards it to handlers', async () => {
        const materialize = vi.fn()
        const runtime = new ClaudeCodeToolRuntime({
            materialize,
        })

        const result = await runtime.materialize(buildBundle())

        expect(materialize).toHaveBeenCalledWith(
            expect.objectContaining({
                driver: 'CLAUDE_CODE',
                bundleId: 'bundle_claude_tool_1',
            }),
            expect.objectContaining({
                bundleId: 'bundle_claude_tool_1',
            })
        )
        expect(runtime.getLatestMaterializedRun()).toEqual(expect.objectContaining({
            driver: 'CLAUDE_CODE',
        }))
        expect(result).toEqual(expect.objectContaining({
            ir: expect.objectContaining({
                targetDriver: 'CLAUDE_CODE',
            }),
            hostPackage: expect.objectContaining({
                driver: 'CLAUDE_CODE',
                files: expect.arrayContaining([
                    expect.objectContaining({
                        relativePath: 'CLAUDE.md',
                    }),
                ]),
            }),
            materializedPackage: expect.objectContaining({
                driver: 'CLAUDE_CODE',
                metadata: expect.objectContaining({
                    materializationMode: 'IN_MEMORY',
                }),
            }),
            revisionMetadata: expect.objectContaining({
                packageKind: 'claude_code_session_package',
            }),
        }))
        expect(runtime.getLatestMaterializeResult()).toEqual(result)
    })

    it('rejects non-claude bundles instead of materializing the wrong local driver', async () => {
        const runtime = new ClaudeCodeToolRuntime()

        await expect(runtime.materialize({
            ...buildBundle(),
            envelope: {
                ...buildBundle().envelope,
                localCodingDriver: 'CODEX',
            },
        })).rejects.toThrow('ClaudeCodeToolRuntime requires bundle.envelope.localCodingDriver = CLAUDE_CODE')
    })
})
