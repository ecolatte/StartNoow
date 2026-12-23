import { readFile, rm } from 'fs/promises'
import { describe, expect, it } from 'vitest'
import {
    ClaudeExecutionPackageCompiler,
    CodexExecutionPackageCompiler,
} from '../execution-package-compiler'
import { DefaultExecutionPackageIrCompiler } from '../execution-package-ir-compiler'
import {
    InMemoryExecutionPackageMaterializer,
    TempDirExecutionPackageMaterializer,
} from '../execution-package-materializer'
import type { RunBundle } from '../types'

function buildBundle(driver: 'CLAUDE_CODE' | 'CODEX' = 'CLAUDE_CODE'): RunBundle {
    return {
        bundleId: `bundle_${driver.toLowerCase()}_pipeline_1`,
        runId: 'run_pipeline_1',
        attemptId: 'attempt_pipeline_1',
        attemptNo: 2,
        contractVersion: '2026-04-22',
        issuedAt: new Date('2026-04-22T10:00:00.000Z'),
        expiresAt: new Date('2026-04-22T11:00:00.000Z'),
        idempotencyKey: `attempt_pipeline_1:${driver}:bundle_1`,
        bundleSequence: 7,
        pickupLeaseVersion: 5,
        eventIngestPolicy: {
            requiresPickupLeaseVersion: true,
        },
        artifactUploadPolicy: {
            acceptsInlineContent: true,
        },
        completionSubmissionPolicy: {
            requiresDecisionAndOutcome: true,
        },
        envelope: {
            runId: 'run_pipeline_1',
            attemptId: 'attempt_pipeline_1',
            attemptNo: 2,
            workspaceId: 'workspace_pipeline_1',
            projectId: 'project_pipeline_1',
            taskId: 'task_pipeline_1',
            executionThreadId: 'thread_pipeline_1',
            employeeId: 'employee_pipeline_1',
            triggerType: 'TASK_RETRY',
            envelopeVersion: '2026-04-22',
            createdAt: new Date('2026-04-22T09:59:58.000Z'),
            compiledAt: new Date('2026-04-22T10:00:00.000Z'),
            idempotencyKey: `attempt_pipeline_1:${driver}:bundle_1`,
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: driver,
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Inspect current runtime execution flow and patch weak spots.',
            userInstruction: 'Focus on the runtime materialization boundary.',
            reason: 'MANUAL_RESTART',
            runtimeProfileId: 'profile_pipeline_1',
            permissionPreset: 'CONSERVATIVE',
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_LIMITED',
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
                code: 'local-runtime',
            },
            contextSummary: 'Runtime packet should become the primary execution input.',
            contextVersion: 'ctx_v1',
            contextPayload: {
                runtimeMemory: {
                    priorFailures: ['prompt-only-materialization'],
                },
                runtimeSession: {
                    logicalSessionId: 'logical_session_1',
                    providerSessionId: 'provider_session_1',
                    resumeToken: 'resume_token_1',
                },
                approvalCheckpointPolicy: {
                    requireBeforeExternalWrite: true,
                },
                executionReadyTaskPacket: {
                    packetVersion: '0.5',
                    packetSummary: 'Promote task packet into the runtime execution package.',
                    technicalGoal: 'Compile execution-ready packets into a reusable host package.',
                    definitionOfDone: 'IR and host package both retain the packet as a first-class structure.',
                    targetPaths: ['src/lib/ai/runtime', 'src/lib/ai/mcp'],
                    implementationSteps: ['Compile IR', 'Compile host package', 'Materialize output'],
                    acceptanceCriteria: ['Package exposes an entry instruction file'],
                    askHumanBoundaries: ['Do not change host CLI semantics without review'],
                    requiredArtifacts: ['RUN_SUMMARY'],
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
            projectRulesSnapshot: {
                noForcePush: true,
            },
            runtimeHooksSnapshot: {
                beforePatch: 'run targeted tests',
            },
            skillSnapshot: {
                skills: ['runtime-refactor'],
            },
            preflightRequirementsSnapshot: {
                checks: ['typecheck', 'runtime-tests'],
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
        },
    }
}

describe('execution package pipeline', () => {
    it('compiles a run bundle into an IR with packet-first execution semantics', async () => {
        const irCompiler = new DefaultExecutionPackageIrCompiler()
        const ir = await irCompiler.compile({
            bundle: buildBundle('CLAUDE_CODE'),
        })

        expect(ir).toEqual(expect.objectContaining({
            targetDriver: 'CLAUDE_CODE',
            targetKind: 'LOCAL_CODING',
            execution: expect.objectContaining({
                goal: 'Compile execution-ready packets into a reusable host package.',
                executionIntent: 'recover',
                interactionMode: 'approval_before_write',
            }),
            session: {
                logicalSessionId: 'logical_session_1',
                providerSessionId: 'provider_session_1',
                resumeToken: 'resume_token_1',
                compactionPolicy: null,
            },
        }))
        expect(ir.execution.userInstruction).toContain('Focus on the runtime materialization boundary.')
        expect(ir.execution.userInstruction).toContain('Definition of Done')
        expect(ir.context.taskPacketBrief).toEqual(expect.objectContaining({
            packetVersion: '0.5',
            targetScope: 'src/lib/ai/runtime / src/lib/ai/mcp',
            requiredArtifacts: ['RUN_SUMMARY'],
        }))
    })

    it('compiles claude and codex host packages with driver-native entry files', async () => {
        const irCompiler = new DefaultExecutionPackageIrCompiler()
        const claudeIr = await irCompiler.compile({
            bundle: buildBundle('CLAUDE_CODE'),
        })
        const codexIr = await irCompiler.compile({
            bundle: buildBundle('CODEX'),
        })

        const claudePackage = await new ClaudeExecutionPackageCompiler().compile(claudeIr)
        const codexPackage = await new CodexExecutionPackageCompiler().compile(codexIr)

        expect(claudePackage).toEqual(expect.objectContaining({
            driver: 'CLAUDE_CODE',
            packageKind: 'claude_code_session_package',
            metadata: expect.objectContaining({
                entryFile: 'CLAUDE.md',
                settingsFile: '.claude/settings.json',
                format: 'claude',
            }),
        }))
        expect(claudePackage.files).toEqual(expect.arrayContaining([
            expect.objectContaining({
                relativePath: 'CLAUDE.md',
                contentType: 'markdown',
            }),
            expect.objectContaining({
                relativePath: '.claude/settings.json',
                contentType: 'json',
            }),
        ]))

        expect(codexPackage).toEqual(expect.objectContaining({
            driver: 'CODEX',
            packageKind: 'codex_session_package',
            metadata: expect.objectContaining({
                entryFile: 'STARTNOOW_EXECUTION.md',
                settingsFile: '.codex/config.json',
                format: 'codex',
            }),
        }))
        expect(codexPackage.files).toEqual(expect.arrayContaining([
            expect.objectContaining({
                relativePath: 'STARTNOOW_EXECUTION.md',
                contentType: 'markdown',
            }),
            expect.objectContaining({
                relativePath: '.codex/config.json',
                contentType: 'json',
            }),
        ]))
    })

    it('materializes an execution package in memory without touching disk', async () => {
        const irCompiler = new DefaultExecutionPackageIrCompiler()
        const ir = await irCompiler.compile({
            bundle: buildBundle('CLAUDE_CODE'),
        })
        const hostPackage = await new ClaudeExecutionPackageCompiler().compile(ir)
        const materializedPackage = await new InMemoryExecutionPackageMaterializer().materialize(hostPackage)

        expect(materializedPackage).toEqual(expect.objectContaining({
            driver: 'CLAUDE_CODE',
            rootPath: null,
            policy: expect.objectContaining({
                rootStrategy: 'IN_MEMORY',
                allowDiskWrite: false,
            }),
            metadata: expect.objectContaining({
                materializationMode: 'IN_MEMORY',
            }),
        }))
        expect(materializedPackage.fileManifest).toEqual(expect.arrayContaining([
            expect.objectContaining({
                relativePath: 'CLAUDE.md',
                absolutePath: null,
            }),
        ]))
    })

    it('can materialize a host package into a temp directory for future runner integration', async () => {
        const irCompiler = new DefaultExecutionPackageIrCompiler()
        const ir = await irCompiler.compile({
            bundle: buildBundle('CODEX'),
        })
        const hostPackage = await new CodexExecutionPackageCompiler().compile(ir)
        const materializedPackage = await new TempDirExecutionPackageMaterializer().materialize(hostPackage)

        try {
            expect(materializedPackage.rootPath).toBeTruthy()
            expect(materializedPackage.policy).toEqual(expect.objectContaining({
                rootStrategy: 'TEMP_DIR',
                allowDiskWrite: true,
            }))

            const entryFile = materializedPackage.fileManifest.find(file => file.relativePath === 'STARTNOOW_EXECUTION.md')
            expect(entryFile?.absolutePath).toBeTruthy()
            const content = await readFile(entryFile!.absolutePath!, 'utf8')
            expect(content).toContain('Execution Requirements:')
        } finally {
            if (materializedPackage.rootPath) {
                await rm(materializedPackage.rootPath, {
                    recursive: true,
                    force: true,
                })
            }
        }
    })
})
