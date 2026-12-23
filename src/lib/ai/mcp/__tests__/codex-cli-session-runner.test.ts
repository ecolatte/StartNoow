import { EventEmitter } from 'events'
import { mkdir, rm, writeFile } from 'fs/promises'
import os from 'os'
import path from 'path'
import { PassThrough } from 'stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import type { CodexMaterializedRun } from '@/lib/ai/runtime/codex-tool-runtime'
import type { RunBundle } from '@/lib/ai/runtime/types'
import { CodexCliSessionRunner, buildCodexExecPrompt } from '../codex-cli-session-runner'
import type { CodexLocalExecutorStartInput } from '../codex-local-execution-bridge'

class MockChildProcess extends EventEmitter {
    readonly stdout = new PassThrough()
    readonly stderr = new PassThrough()
    readonly stdin = new PassThrough()
    readonly kill = vi.fn()
}

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_codex_runner_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: '2026-04-21T15:00:00.000Z',
        bundleSequence: 2,
        pickupLeaseVersion: 5,
        envelope: {
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            taskId: 'task_1',
            employeeId: 'employee_1',
            executionThreadId: 'thread_1',
            workspaceId: 'workspace_1',
            triggerType: 'TASK_ASSIGNED',
            envelopeVersion: '2026-04-15',
            createdAt: '2026-04-21T15:00:00.000Z',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_codex_1',
            goal: 'Run Codex through the local MCP bridge',
            compiledAt: '2026-04-21T15:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_codex_runner_1',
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
            contextPayload: {
                localExecutionTarget: {
                    projectId: 'project_1',
                    projectName: 'Runtime Kernel',
                    repositoryId: 'repo_1',
                    repositoryName: 'startnoow-web',
                    repositoryPathHint: 'apps/web',
                    workingDirectoryHint: 'apps/web/runtime-kernel',
                },
                executionReadyTaskPacket: {
                    packetSummary: 'Fix packet-first execution in Codex',
                    technicalGoal: 'Make Codex consume the execution task packet as primary input',
                    problemStatement: 'The packet is currently buried in context JSON.',
                    definitionOfDone: 'Codex prompt starts with a dedicated packet section.',
                    targetPaths: ['src/lib/ai/mcp', 'src/lib/ai/runtime'],
                    implementationSteps: ['Extract packet brief', 'Render primary packet section'],
                    acceptanceCriteria: ['Prompt contains execution task packet section'],
                    requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
        },
        eventIngestPolicy: {
            requiresPickupLeaseVersion: true,
            requiresBundleSequence: true,
        },
    } as RunBundleResponse
}

function buildStartInput(): CodexLocalExecutorStartInput {
    const bundle: RunBundle = {
        bundleId: 'bundle_codex_runner_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T15:00:00.000Z'),
        expiresAt: null,
        idempotencyKey: 'attempt_1:bundle_codex_runner_1',
        bundleSequence: 2,
        pickupLeaseVersion: 5,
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
            createdAt: new Date('2026-04-21T15:00:00.000Z'),
            compiledAt: new Date('2026-04-21T15:00:01.000Z'),
            idempotencyKey: 'attempt_1:bundle_codex_runner_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_codex_1',
            goal: 'Run Codex through the local MCP bridge',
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
            contextPayload: {
                localExecutionTarget: {
                    projectId: 'project_1',
                    projectName: 'Runtime Kernel',
                    repositoryId: 'repo_1',
                    repositoryName: 'startnoow-web',
                    repositoryPathHint: 'apps/web',
                    workingDirectoryHint: 'apps/web/runtime-kernel',
                },
                executionReadyTaskPacket: {
                    packetSummary: 'Fix packet-first execution in Codex',
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
        },
    }
    const materializedRun: CodexMaterializedRun = {
        driver: 'CODEX',
        bundleId: 'bundle_codex_runner_1',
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
        execution: {
            goal: 'Run Codex through the local MCP bridge',
            userInstruction: 'Inspect the repo and propose a patch.',
            permissionPreset: 'CONSERVATIVE',
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            guardrailSummary: 'commands=analyze, edit, test; network=repo-default; delivery=patch-artifact, local-branch',
            taskPacketBrief: {
                packetSummary: 'Fix packet-first execution in Codex',
                technicalGoal: 'Make Codex consume the execution task packet as primary input',
                problemStatement: 'The packet is currently buried in context JSON.',
                definitionOfDone: 'Codex prompt starts with a dedicated packet section.',
                targetScope: 'src/lib/ai/mcp / src/lib/ai/runtime',
                implementationSteps: ['Extract packet brief', 'Render primary packet section'],
                acceptanceCriteria: ['Prompt contains execution task packet section'],
                recentClarifications: [],
                askHumanBoundaries: [],
                knownFailures: [],
                knownOpenQuestions: [],
                disallowedActions: [],
                requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            },
        },
        runtime: {
            runtimeProfileId: 'profile_codex_1',
            runtimeProfileSnapshot: {
                code: 'codex-local',
            },
        },
        promptAssembly: {
            contextPayload: {
                executionReadyTaskPacket: {
                    packetSummary: 'Fix packet-first execution in Codex',
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
            artifactPolicySnapshot: {
                allowPatchArtifact: true,
            },
        },
        transport: {
            pickupLeaseVersion: 5,
            bundleSequence: 2,
            eventIngestPolicy: {
                requiresPickupLeaseVersion: true,
                requiresBundleSequence: true,
            },
        },
    }

    return {
        bundleResponse: buildBundleResponse(),
        bundle,
        materializedRun,
        materializeResult: {
            ir: {
                irVersion: '2026-04-15',
                targetDriver: 'CODEX',
                targetKind: 'LOCAL_CODING',
                identity: {
                    workspaceId: 'workspace_1',
                    taskId: 'task_1',
                    executionThreadId: 'thread_1',
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    employeeId: 'employee_1',
                },
                execution: {
                    goal: 'Run Codex through the local MCP bridge',
                    userInstruction: 'Inspect the repo and propose a patch.',
                    executionIntent: 'implement',
                    interactionMode: 'approval_before_write',
                },
                context: {},
                rules: {},
                governance: {},
                delivery: {},
                session: {
                    logicalSessionId: 'logical_session_codex_1',
                },
                transport: {
                    pickupLeaseVersion: 5,
                    bundleSequence: 2,
                },
            },
            hostPackage: {
                packageVersion: '2026-04-15',
                driver: 'CODEX',
                packageKind: 'codex_session_package',
                files: [
                    {
                        relativePath: 'STARTNOOW_EXECUTION.md',
                        content: 'Compiled Codex package prompt',
                        contentType: 'markdown',
                    },
                ],
                env: {
                    STARTNOOW_PACKAGE_TEST: 'codex',
                },
                cliArgs: [],
                metadata: {
                    entryFile: 'STARTNOOW_EXECUTION.md',
                    settingsFile: '.codex/config.json',
                    packageHash: 'pkg_hash_codex_1',
                },
            },
            materializedPackage: {
                driver: 'CODEX',
                packageId: 'pkg_codex_1',
                rootPath: '/tmp/startnoow-codex-materialized',
                fileManifest: [
                    {
                        relativePath: 'STARTNOOW_EXECUTION.md',
                        absolutePath: '/tmp/startnoow-codex-materialized/STARTNOOW_EXECUTION.md',
                        contentHash: 'hash_codex_prompt',
                    },
                ],
                env: {
                    STARTNOOW_PACKAGE_TEST: 'codex',
                },
                cliArgs: [],
                metadata: {
                    materializationMode: 'TEMP_DIR',
                },
            },
            revisionMetadata: {
                packageHash: 'pkg_hash_codex_1',
                packageKind: 'codex_session_package',
            },
        },
    } as CodexLocalExecutorStartInput
}

const tempDirs: string[] = []

afterEach(async () => {
    await Promise.all(tempDirs.splice(0, tempDirs.length).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('CodexCliSessionRunner', () => {
    it('launches codex exec --json, writes the prompt to stdin, and returns completion with a summary artifact', async () => {
        const child = new MockChildProcess()
        const streamedEvents: unknown[] = []
        const launcher = vi.fn().mockImplementation(({ args }: { args: string[] }) => {
            const outputIndex = args.indexOf('--output-last-message')
            const outputPath = args[outputIndex + 1]

            setImmediate(async () => {
                await mkdir(path.dirname(outputPath), { recursive: true })
                await writeFile(outputPath, 'Codex completed the task successfully.\n', 'utf8')
                child.stdout.write('{"type":"thread.started","thread_id":"thread_codex_1"}\n')
                child.stdout.write('{"type":"turn.started"}\n')
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const outputDir = path.join(os.tmpdir(), `startnoow-codex-test-${Date.now()}`)
        await mkdir(outputDir, { recursive: true })
        tempDirs.push(outputDir)

        const runner = new CodexCliSessionRunner({
            cwd: '/home/demo/code/StartNoow',
            sandbox: 'workspace-write',
            launcher,
            outputDir,
            skipGitRepoCheck: true,
            ephemeral: true,
        })

        const result = await runner.start({
            ...buildStartInput(),
            onRawEvent: rawEvent => {
                streamedEvents.push(rawEvent)
            },
        })
        const stdinText = child.stdin.read()?.toString('utf8') ?? ''

        expect(launcher).toHaveBeenCalledWith(expect.objectContaining({
            command: 'codex',
            cwd: '/home/demo/code/StartNoow/apps/web/runtime-kernel',
            env: expect.objectContaining({
                STARTNOOW_PACKAGE_TEST: 'codex',
                STARTNOOW_EXECUTION_PACKAGE_HASH: 'pkg_hash_codex_1',
                STARTNOOW_EXECUTION_PACKAGE_KIND: 'codex_session_package',
                STARTNOOW_EXECUTION_PACKAGE_ROOT: '/tmp/startnoow-codex-materialized',
                STARTNOOW_PROJECT_ID: 'project_1',
                STARTNOOW_PROJECT_NAME: 'Runtime Kernel',
                STARTNOOW_TARGET_REPOSITORY_ID: 'repo_1',
                STARTNOOW_TARGET_REPOSITORY_NAME: 'startnoow-web',
                STARTNOOW_REPOSITORY_PATH_HINT: 'apps/web',
                STARTNOOW_WORKING_DIRECTORY_HINT: 'apps/web/runtime-kernel',
            }),
            args: expect.arrayContaining([
                'exec',
                '--json',
                '--sandbox',
                'workspace-write',
                '--skip-git-repo-check',
                '--ephemeral',
                '-',
            ]),
        }))
        expect(stdinText).toBe('Compiled Codex package prompt')
        expect(result).toEqual(expect.objectContaining({
            runtimeSessionId: 'attempt_1:thread_codex_1',
            providerSessionId: 'thread_codex_1',
            logicalSessionId: 'logical_session_codex_1',
            resumable: false,
            startedAt: expect.any(Date),
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Codex final response',
                    content: 'Codex completed the task successfully.',
                },
            ],
            completion: expect.objectContaining({
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Codex completed the task successfully.',
                artifactsComplete: true,
            }),
        }))
        expect(streamedEvents).toEqual([
            { type: 'thread.started', thread_id: 'thread_codex_1' },
            { type: 'turn.started' },
            {
                type: 'session_exit',
                exit_code: 0,
                signal: null,
                text: 'Codex session exited with code 0',
            },
        ])
        expect(result.rawEvents).toEqual([
            { type: 'thread.started', thread_id: 'thread_codex_1' },
            { type: 'turn.started' },
            {
                type: 'session_exit',
                exit_code: 0,
                signal: null,
                text: 'Codex session exited with code 0',
            },
        ])
    })

    it('returns resume metadata for non-ephemeral Codex sessions', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(({ args }: { args: string[] }) => {
            const outputIndex = args.indexOf('--output-last-message')
            const outputPath = args[outputIndex + 1]

            setImmediate(async () => {
                await mkdir(path.dirname(outputPath), { recursive: true })
                await writeFile(outputPath, '', 'utf8')
                child.stdout.write('{"type":"thread.started","thread_id":"thread_codex_resume_1"}\n')
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })
        const input = buildStartInput()
        input.materializeResult.ir.session.resumeToken = 'resume_token_codex_1'

        const outputDir = path.join(os.tmpdir(), `startnoow-codex-resume-test-${Date.now()}`)
        await mkdir(outputDir, { recursive: true })
        tempDirs.push(outputDir)

        const runner = new CodexCliSessionRunner({
            launcher,
            cwd: '/home/demo/code/StartNoow',
            outputDir,
        })

        const result = await runner.start(input)

        expect(result).toEqual(expect.objectContaining({
            runtimeSessionId: 'attempt_1:thread_codex_resume_1',
            providerSessionId: 'thread_codex_resume_1',
            logicalSessionId: 'logical_session_codex_1',
            resumeToken: 'resume_token_codex_1',
            resumable: true,
            startedAt: expect.any(Date),
        }))
    })

    it('maps failed codex exits into blocked-environment completion and keeps stderr diagnostics', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.write('{"type":"thread.started","thread_id":"thread_codex_2"}\n')
                child.stdout.write('{"type":"error","message":"Reconnecting... 5/5"}\n')
                child.stdout.write('{"type":"turn.failed","error":{"message":"stream disconnected before completion"}}\n')
                child.stdout.end()
                child.stderr.write('network lookup failed\n')
                child.stderr.end()
                child.emit('close', 1, null)
            })

            return child
        })

        const runner = new CodexCliSessionRunner({
            launcher,
            cwd: '/home/demo/code/StartNoow',
            outputDir: path.join(os.tmpdir(), 'startnoow-codex-test-failure'),
        })

        const result = await runner.start(buildStartInput())

        expect(result.artifacts).toEqual([])
        expect(result.completion).toEqual({
            pickupLeaseVersion: 5,
            bundleSequence: 2,
            decision: 'BLOCKED',
            outcomeStatus: 'BLOCKED_ENVIRONMENT',
            summary: 'stream disconnected before completion',
            reasonCode: 'CODEX_EXEC_FAILED',
            evidence: {
                exitCode: 1,
                signal: null,
            },
        })
        expect(result.rawEvents).toEqual(expect.arrayContaining([
            { type: 'thread.started', thread_id: 'thread_codex_2' },
            { type: 'error', message: 'Reconnecting... 5/5' },
            { type: 'turn.failed', error: { message: 'stream disconnected before completion' } },
            { type: 'stderr_line', text: 'network lookup failed' },
            {
                type: 'session_exit',
                exit_code: 1,
                signal: null,
                text: 'Codex session exited with code 1',
            },
        ]))
    })

    it('builds a prompt that carries goal, guardrails, and completion guidance', () => {
        const prompt = buildCodexExecPrompt(buildStartInput().materializedRun)

        expect(prompt).toContain('Execution Task Packet (Primary Input):')
        expect(prompt).toContain('Technical Goal: Make Codex consume the execution task packet as primary input')
        expect(prompt).toContain('Goal:')
        expect(prompt).toContain('Guardrails:')
        expect(prompt).toContain('Execution Requirements:')
        expect(prompt).toContain('RUN_SUMMARY artifact')
    })

    it('forwards cancel requests to the active codex child process', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => child)
        const runner = new CodexCliSessionRunner({
            launcher,
            cancelSignal: 'SIGTERM',
        })

        const startPromise = runner.start(buildStartInput())
        await vi.waitFor(() => {
            expect(launcher).toHaveBeenCalledTimes(1)
        })
        await runner.cancel()

        expect(child.kill).toHaveBeenCalledWith('SIGTERM')

        child.stdout.end()
        child.stderr.end()
        child.emit('close', null, 'SIGTERM')
        await startPromise
    })

    it('routes codex execution cwd from local execution target hints and env metadata', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const runner = new CodexCliSessionRunner({
            launcher,
            cwd: '/home/demo/code',
        })

        await runner.start(buildStartInput())

        expect(launcher).toHaveBeenCalledWith(expect.objectContaining({
            cwd: '/home/demo/code/apps/web/runtime-kernel',
            env: expect.objectContaining({
                STARTNOOW_PROJECT_ID: 'project_1',
                STARTNOOW_PROJECT_NAME: 'Runtime Kernel',
                STARTNOOW_TARGET_REPOSITORY_ID: 'repo_1',
                STARTNOOW_TARGET_REPOSITORY_NAME: 'startnoow-web',
                STARTNOOW_REPOSITORY_PATH_HINT: 'apps/web',
                STARTNOOW_WORKING_DIRECTORY_HINT: 'apps/web/runtime-kernel',
            }),
        }))
    })

    it('lets codex cwd map override platform hints per repository or project', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const runner = new CodexCliSessionRunner({
            launcher,
            cwd: '/home/demo/code',
            cwdMap: {
                'repositoryId:repo_1': '../other/startnoow-runtime',
            },
        })

        await runner.start(buildStartInput())

        expect(launcher).toHaveBeenCalledWith(expect.objectContaining({
            cwd: '/home/demo/other/startnoow-runtime',
        }))
    })
})
