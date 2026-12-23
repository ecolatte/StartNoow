import { EventEmitter } from 'events'
import { PassThrough } from 'stream'
import { describe, expect, it, vi } from 'vitest'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import type { ClaudeCodeMaterializedRun } from '@/lib/ai/runtime/claude-code-tool-runtime'
import type { RunBundle } from '@/lib/ai/runtime/types'
import { ClaudeCliSessionRunner, buildClaudeExecPrompt } from '../claude-cli-session-runner'
import type { ClaudeCodeLocalExecutorStartInput } from '../claude-code-local-execution-bridge'

class MockChildProcess extends EventEmitter {
    readonly stdout = new PassThrough()
    readonly stderr = new PassThrough()
    readonly stdin = new PassThrough()
    readonly kill = vi.fn()
}

function buildBundleResponse(): RunBundleResponse {
    return {
        bundleId: 'bundle_claude_runner_1',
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
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_claude_1',
            goal: 'Run Claude Code through the local MCP bridge',
            compiledAt: '2026-04-21T15:00:01.000Z',
            idempotencyKey: 'attempt_1:bundle_claude_runner_1',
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
                    packetSummary: 'Fix packet-first execution in Claude',
                    technicalGoal: 'Make Claude consume the execution task packet as primary input',
                    problemStatement: 'The packet is currently buried in context JSON.',
                    definitionOfDone: 'Claude prompt starts with a dedicated packet section.',
                    targetModules: ['runtime', 'mcp'],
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

function buildStartInput(): ClaudeCodeLocalExecutorStartInput {
    const bundle: RunBundle = {
        bundleId: 'bundle_claude_runner_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T15:00:00.000Z'),
        expiresAt: null,
        idempotencyKey: 'attempt_1:bundle_claude_runner_1',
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
            idempotencyKey: 'attempt_1:bundle_claude_runner_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            runtimeProfileId: 'profile_claude_1',
            goal: 'Run Claude Code through the local MCP bridge',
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
                    packetSummary: 'Fix packet-first execution in Claude',
                },
            },
            instructionSnapshot: {
                system: 'Be precise.',
            },
        },
    }
    const materializedRun: ClaudeCodeMaterializedRun = {
        driver: 'CLAUDE_CODE',
        bundleId: 'bundle_claude_runner_1',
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
            goal: 'Run Claude Code through the local MCP bridge',
            userInstruction: 'Inspect the repo and propose a patch.',
            permissionPreset: 'RECOMMENDED',
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            guardrailSummary: 'commands=analyze, edit, test; network=repo-default; delivery=patch-artifact, local-branch',
            taskPacketBrief: {
                packetSummary: 'Fix packet-first execution in Claude',
                technicalGoal: 'Make Claude consume the execution task packet as primary input',
                problemStatement: 'The packet is currently buried in context JSON.',
                definitionOfDone: 'Claude prompt starts with a dedicated packet section.',
                targetScope: 'runtime / mcp',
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
            runtimeProfileId: 'profile_claude_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
            },
        },
        promptAssembly: {
            instructionSnapshot: {
                system: 'Be precise.',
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
                targetDriver: 'CLAUDE_CODE',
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
                    goal: 'Run Claude Code through the local MCP bridge',
                    userInstruction: 'Inspect the repo and propose a patch.',
                    executionIntent: 'implement',
                    interactionMode: 'question_first',
                },
                context: {},
                rules: {},
                governance: {},
                delivery: {},
                session: {
                    logicalSessionId: 'logical_session_claude_1',
                },
                transport: {
                    pickupLeaseVersion: 5,
                    bundleSequence: 2,
                },
            },
            hostPackage: {
                packageVersion: '2026-04-15',
                driver: 'CLAUDE_CODE',
                packageKind: 'claude_code_session_package',
                files: [
                    {
                        relativePath: 'CLAUDE.md',
                        content: 'Compiled Claude package prompt',
                        contentType: 'markdown',
                    },
                    {
                        relativePath: '.claude/settings.json',
                        content: '{"permissions":"recommended"}',
                        contentType: 'json',
                    },
                ],
                env: {
                    STARTNOOW_PACKAGE_TEST: 'claude',
                },
                cliArgs: [],
                metadata: {
                    entryFile: 'CLAUDE.md',
                    settingsFile: '.claude/settings.json',
                    packageHash: 'pkg_hash_claude_1',
                },
            },
            materializedPackage: {
                driver: 'CLAUDE_CODE',
                packageId: 'pkg_claude_1',
                rootPath: '/tmp/startnoow-claude-materialized',
                fileManifest: [
                    {
                        relativePath: 'CLAUDE.md',
                        absolutePath: '/tmp/startnoow-claude-materialized/CLAUDE.md',
                        contentHash: 'hash_claude_prompt',
                    },
                    {
                        relativePath: '.claude/settings.json',
                        absolutePath: '/tmp/startnoow-claude-materialized/.claude/settings.json',
                        contentHash: 'hash_claude_settings',
                    },
                ],
                env: {
                    STARTNOOW_PACKAGE_TEST: 'claude',
                },
                cliArgs: [],
                metadata: {
                    materializationMode: 'TEMP_DIR',
                },
            },
            revisionMetadata: {
                packageHash: 'pkg_hash_claude_1',
                packageKind: 'claude_code_session_package',
            },
        },
    } as ClaudeCodeLocalExecutorStartInput
}

describe('ClaudeCliSessionRunner', () => {
    it('launches claude in print stream-json mode and returns completion with a summary artifact', async () => {
        const child = new MockChildProcess()
        const streamedEvents: unknown[] = []
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.write('{"type":"system","subtype":"init","session_id":"session_claude_1","permissionMode":"acceptEdits"}\n')
                child.stdout.write('{"type":"assistant","message":{"content":[{"type":"text","text":"I fixed the issue."}]}}\n')
                child.stdout.write('{"type":"result","subtype":"success","is_error":false,"result":"I fixed the issue.","session_id":"session_claude_1"}\n')
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const runner = new ClaudeCliSessionRunner({
            cwd: '/home/demo/code/StartNoow',
            permissionMode: 'acceptEdits',
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
            launcher,
        })

        const result = await runner.start({
            ...buildStartInput(),
            onRawEvent: rawEvent => {
                streamedEvents.push(rawEvent)
            },
        })

        expect(launcher).toHaveBeenCalledWith(expect.objectContaining({
            command: 'claude',
            cwd: '/home/demo/code/StartNoow/apps/web/runtime-kernel',
            env: expect.objectContaining({
                CLAUDE_CONFIG_DIR: '/tmp/startnoow-claude-test-config',
                STARTNOOW_PACKAGE_TEST: 'claude',
                STARTNOOW_EXECUTION_PACKAGE_HASH: 'pkg_hash_claude_1',
                STARTNOOW_EXECUTION_PACKAGE_KIND: 'claude_code_session_package',
                STARTNOOW_EXECUTION_PACKAGE_ROOT: '/tmp/startnoow-claude-materialized',
                STARTNOOW_PROJECT_ID: 'project_1',
                STARTNOOW_PROJECT_NAME: 'Runtime Kernel',
                STARTNOOW_TARGET_REPOSITORY_ID: 'repo_1',
                STARTNOOW_TARGET_REPOSITORY_NAME: 'startnoow-web',
                STARTNOOW_REPOSITORY_PATH_HINT: 'apps/web',
                STARTNOOW_WORKING_DIRECTORY_HINT: 'apps/web/runtime-kernel',
            }),
            args: expect.arrayContaining([
                '-p',
                '--verbose',
                '--output-format',
                'stream-json',
                '--permission-mode',
                'acceptEdits',
                '--no-session-persistence',
                '--settings',
                '/tmp/startnoow-claude-materialized/.claude/settings.json',
            ]),
        }))
        expect(launcher.mock.calls[0]![0].args.at(-1)).toBe('Compiled Claude package prompt')
        expect(result).toEqual(expect.objectContaining({
            runtimeSessionId: 'attempt_1:session_claude_1',
            providerSessionId: 'session_claude_1',
            logicalSessionId: 'logical_session_claude_1',
            resumable: false,
            startedAt: expect.any(Date),
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Claude Code final response',
                    content: 'I fixed the issue.',
                },
            ],
            completion: expect.objectContaining({
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'I fixed the issue.',
            }),
        }))
        expect(streamedEvents).toEqual([
            { type: 'system', subtype: 'init', session_id: 'session_claude_1', permissionMode: 'acceptEdits' },
            { type: 'assistant', message: { content: [{ type: 'text', text: 'I fixed the issue.' }] } },
            { type: 'result', subtype: 'success', is_error: false, result: 'I fixed the issue.', session_id: 'session_claude_1' },
            expect.objectContaining({
                type: 'session_exit',
                exit_code: 0,
            }),
        ])
    })

    it('returns resume metadata when Claude session persistence is enabled', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.write('{"type":"system","subtype":"init","session_id":"session_claude_resume_1"}\n')
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })
        const input = buildStartInput()
        input.materializeResult.ir.session.resumeToken = 'resume_token_claude_1'

        const runner = new ClaudeCliSessionRunner({
            launcher,
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
            noSessionPersistence: false,
            resume: 'resume_token_claude_1',
        })

        const result = await runner.start(input)

        expect(result).toEqual(expect.objectContaining({
            runtimeSessionId: 'attempt_1:session_claude_resume_1',
            providerSessionId: 'session_claude_resume_1',
            logicalSessionId: 'logical_session_claude_1',
            resumeToken: 'resume_token_claude_1',
            resumable: true,
            startedAt: expect.any(Date),
        }))
    })

    it('maps failed claude executions into blocked-environment completion', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.write('{"type":"system","subtype":"init","session_id":"session_claude_2"}\n')
                child.stdout.write('{"type":"assistant","message":{"content":[{"type":"text","text":"Invalid API key · Please run /login"}]},"error":"authentication_failed"}\n')
                child.stdout.write('{"type":"result","subtype":"success","is_error":true,"result":"Invalid API key · Please run /login","session_id":"session_claude_2"}\n')
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 1, null)
            })

            return child
        })

        const runner = new ClaudeCliSessionRunner({
            launcher,
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
        })

        const result = await runner.start(buildStartInput())

        expect(result.completion).toEqual(expect.objectContaining({
            decision: 'BLOCKED',
            outcomeStatus: 'BLOCKED_ENVIRONMENT',
            reasonCode: 'CLAUDE_EXEC_FAILED',
            summary: 'Invalid API key · Please run /login',
        }))
    })

    it('forwards cancel requests to the active claude child process', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => child)
        const runner = new ClaudeCliSessionRunner({
            launcher,
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
        })

        const startPromise = runner.start(buildStartInput())
        await vi.waitFor(() => {
            expect(launcher).toHaveBeenCalledTimes(1)
        })
        await runner.cancel({
            signal: 'SIGTERM',
        })
        child.stdout.end()
        child.stderr.end()
        child.emit('close', null, 'SIGTERM')
        await startPromise

        expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    })

    it('builds a prompt with guardrails and structured snapshots', () => {
        const prompt = buildClaudeExecPrompt(buildStartInput().materializedRun)

        expect(prompt).toContain('Execution Task Packet (Primary Input):')
        expect(prompt).toContain('Technical Goal: Make Claude consume the execution task packet as primary input')
        expect(prompt).toContain('Goal:')
        expect(prompt).toContain('Guardrails:')
        expect(prompt).toContain('Instruction Snapshot:')
    })

    it('routes claude execution cwd from local execution target hints and env metadata', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const runner = new ClaudeCliSessionRunner({
            launcher,
            cwd: '/home/demo/code',
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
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

    it('lets claude cwd map override platform hints per repository or project', async () => {
        const child = new MockChildProcess()
        const launcher = vi.fn().mockImplementation(() => {
            setImmediate(() => {
                child.stdout.end()
                child.stderr.end()
                child.emit('close', 0, null)
            })

            return child
        })

        const runner = new ClaudeCliSessionRunner({
            launcher,
            cwd: '/home/demo/code',
            cwdMap: {
                'projectId:project_1': '../other/startnoow-claude-runtime',
            },
            claudeConfigDir: '/tmp/startnoow-claude-test-config',
        })

        await runner.start(buildStartInput())

        expect(launcher).toHaveBeenCalledWith(expect.objectContaining({
            cwd: '/home/demo/other/startnoow-claude-runtime',
        }))
    })
})
