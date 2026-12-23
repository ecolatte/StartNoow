import { describe, expect, it, vi } from 'vitest'
import { GenericAgentRuntimeAdapter } from '../generic-agent-runtime-adapter'
import { PlatformDirectExecutionFactRelay } from '../platform-direct-execution-fact-relay'
import { PlatformDirectExecutionHost } from '../platform-direct-execution-host'
import { PlatformDirectExecutionRuntimeBridge } from '../platform-direct-execution-runtime-bridge'
import { PlatformDirectToolRuntime } from '../platform-direct-tool-runtime'
import { PrismaAgentLoop } from '../prisma-agent-loop'
import { PrismaTaskExecutionOrchestrator } from '../prisma-task-execution-orchestrator'
import { RUN_COMPILER_PROFILE_SELECT } from '../run-compiler'

describe('PrismaTaskExecutionOrchestrator', () => {
    it('creates an agent run, creates the first attempt, and publishes a waiting-pickup dispatch plan', async () => {
        const runtimeProfileFindFirst = vi.fn().mockResolvedValue({
            id: 'profile_1',
            code: 'claude-local',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            readinessMode: 'LOCAL_MANUAL_CHECK',
        })
        const agentRunCreate = vi.fn().mockResolvedValue({
            id: 'run_1',
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            status: 'QUEUED',
        })
        const agentRunFindUnique = vi.fn().mockResolvedValue({
            id: 'run_1',
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            status: 'WAITING_LOCAL_PICKUP',
        })
        const tx = {
            runtimeProfile: {
                findFirst: runtimeProfileFindFirst,
            },
            agentRun: {
                create: agentRunCreate,
                findUnique: agentRunFindUnique,
            },
            agentRunSkillSnapshot: {
                createMany: vi.fn(),
            },
        }
        const db = {
            $transaction: vi.fn().mockImplementation(async callback => callback(tx)),
        }

        const resolveExecutionThread = vi.fn().mockResolvedValue({
            id: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            employeeId: 'employee_1',
            targetRepositoryId: 'repo_1',
        })
        const createAttempt = vi.fn().mockResolvedValue({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'CREATED',
        })
        const publish = vi.fn().mockResolvedValue({
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            publishedAt: new Date('2026-04-16T14:00:00.000Z'),
        })
        const compiledEnvelope = {
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            employeeId: 'employee_1',
            triggerType: 'MANUAL_RESTART',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-16T13:59:00.000Z'),
            compiledAt: new Date('2026-04-16T14:00:00.000Z'),
            idempotencyKey: 'attempt_1:bundle:1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Continue runtime work',
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
            },
            skillSnapshot: {
                source: 'ai_employee_skill_bindings',
                resolvedBindings: [
                    {
                        bindingId: 'binding_1',
                        skillDefinitionId: 'skill_def_1',
                        skillVersionId: 'skill_ver_1',
                        slug: 'portable-skill',
                        resolutionMode: 'PINNED',
                        priority: 0,
                        config: {
                            mode: 'strict',
                        },
                        contentHash: 'hash_1',
                    },
                ],
            },
        }
        const compile = vi.fn().mockResolvedValue(compiledEnvelope)

        const orchestrator = new PrismaTaskExecutionOrchestrator(
            db as never,
            () => ({
                resolve: resolveExecutionThread,
            }),
            () => ({
                createAttempt,
                reissueBundle: vi.fn(),
                markAttemptStatus: vi.fn(),
            }),
            () => ({
                publish,
                cancel: vi.fn(),
                issueBundle: vi.fn(),
                acquireLease: vi.fn(),
                renewLease: vi.fn(),
                releaseLease: vi.fn(),
                reclaimLease: vi.fn(),
            })
            ,
            undefined,
            () => ({
                compile,
            })
        )

        const result = await orchestrator.createRun({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            triggerType: 'MANUAL_RESTART',
            goal: 'Continue runtime work',
            reason: 'USER_REQUEST',
        })

        expect(resolveExecutionThread).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            triggerType: 'MANUAL_RESTART',
            goal: 'Continue runtime work',
            reason: 'USER_REQUEST',
        })
        expect(runtimeProfileFindFirst).toHaveBeenCalledWith({
            where: {
                id: 'profile_1',
                workspaceId: 'workspace_1',
                status: 'ACTIVE',
            },
            select: RUN_COMPILER_PROFILE_SELECT,
        })
        expect(agentRunCreate).toHaveBeenCalledWith({
            data: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                taskId: 'task_1',
                executionThreadId: 'thread_1',
                employeeId: 'employee_1',
                repositoryId: 'repo_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue runtime work',
                status: 'QUEUED',
                currentStage: 'DISPATCHING',
            },
        })
        expect(createAttempt).toHaveBeenCalledWith({
            run: {
                id: 'run_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                status: 'QUEUED',
            },
            reason: 'USER_REQUEST',
        })
        expect(compile).toHaveBeenCalledWith({
            intent: {
                workspaceId: 'workspace_1',
                projectId: undefined,
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue runtime work',
                reason: 'USER_REQUEST',
            },
            executionThread: {
                id: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                employeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
            },
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'CREATED',
            },
            runtimeProfile: {
                id: 'profile_1',
                code: 'claude-local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            runtimeProfileRecord: {
                id: 'profile_1',
                code: 'claude-local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
        })
        expect(publish).toHaveBeenCalledWith(
            expect.objectContaining({
                run: {
                    id: 'run_1',
                    executionThreadId: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_1',
                    status: 'QUEUED',
                },
                attempt: {
                    id: 'attempt_1',
                    runId: 'run_1',
                    executionThreadId: 'thread_1',
                    attemptNo: 1,
                    status: 'CREATED',
                },
                runtimeProfile: {
                    id: 'profile_1',
                    code: 'claude-local',
                    executionPlane: 'USER_LOCAL',
                    hostType: 'USER_LOCAL_HOST',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    readinessMode: 'LOCAL_MANUAL_CHECK',
                },
                dispatchMode: 'USER_MANUAL_MCP',
                requiresPickupLease: true,
                compiledEnvelope,
            })
        )
        expect(tx.agentRunSkillSnapshot.createMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    skillDefinitionId: 'skill_def_1',
                    skillVersionId: 'skill_ver_1',
                    contentHash: 'hash_1',
                    resolvedConfig: {
                        bindingId: 'binding_1',
                        slug: 'portable-skill',
                        resolutionMode: 'PINNED',
                        priority: 0,
                        config: {
                            mode: 'strict',
                        },
                    },
                },
            ],
        })
        expect(result.run).toEqual({
            id: 'run_1',
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            status: 'WAITING_LOCAL_PICKUP',
        })
        expect(result.dispatchPlan.attempt).toEqual({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'DISPATCHED',
        })
    })

    it('disables pickup lease when the runtime profile is platform-direct', async () => {
        const tx = {
            runtimeProfile: {
                findFirst: vi.fn().mockResolvedValue({
                    id: 'profile_2',
                    code: 'cloud-agent',
                    executionPlane: 'CLOUD_WORKSPACE',
                    hostType: 'PLATFORM_HOST',
                    adapterType: 'GENERIC_AGENT',
                    localCodingDriver: null,
                    dispatchMode: 'PLATFORM_DIRECT',
                    readinessMode: 'PLATFORM_PRECHECK',
                }),
            },
            agentRun: {
                create: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
            },
            agentRunSkillSnapshot: {
                createMany: vi.fn(),
            },
        }
        const publish = vi.fn().mockResolvedValue({
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            publishedAt: new Date('2026-04-16T15:00:00.000Z'),
        })
        const orchestrator = new PrismaTaskExecutionOrchestrator(
            {
                $transaction: vi.fn().mockImplementation(async callback => callback(tx)),
            } as never,
            () => ({
                resolve: vi.fn().mockResolvedValue({
                    id: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                }),
            }),
            () => ({
                createAttempt: vi.fn().mockResolvedValue({
                    id: 'attempt_2',
                    runId: 'run_2',
                    executionThreadId: 'thread_2',
                    attemptNo: 1,
                    status: 'CREATED',
                }),
                reissueBundle: vi.fn(),
                markAttemptStatus: vi.fn(),
            }),
            () => ({
                publish,
                cancel: vi.fn(),
                issueBundle: vi.fn(),
                acquireLease: vi.fn(),
                renewLease: vi.fn(),
                releaseLease: vi.fn(),
                reclaimLease: vi.fn(),
            })
        )

        await orchestrator.createRun({
            workspaceId: 'workspace_1',
            taskId: 'task_2',
            employeeId: 'employee_2',
            runtimeProfileId: 'profile_2',
            triggerType: 'TASK_ASSIGNED',
            goal: 'Run in platform direct mode',
        })

        expect(publish).toHaveBeenCalledWith(
            expect.objectContaining({
                dispatchMode: 'PLATFORM_DIRECT',
                requiresPickupLease: false,
            })
        )
    })

    it('auto-invokes the agent loop for platform-direct runs when a loop is injected', async () => {
        const tx = {
            runtimeProfile: {
                findFirst: vi.fn().mockResolvedValue({
                    id: 'profile_2',
                    code: 'cloud-agent',
                    executionPlane: 'CLOUD_WORKSPACE',
                    hostType: 'PLATFORM_HOST',
                    adapterType: 'GENERIC_AGENT',
                    localCodingDriver: null,
                    dispatchMode: 'PLATFORM_DIRECT',
                    readinessMode: 'PLATFORM_PRECHECK',
                }),
            },
            agentRun: {
                create: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
            },
            agentRunSkillSnapshot: {
                createMany: vi.fn(),
            },
        }
        const compile = vi.fn().mockResolvedValue({
            runId: 'run_2',
            attemptId: 'attempt_2',
            attemptNo: 1,
            workspaceId: 'workspace_1',
            taskId: 'task_2',
            executionThreadId: 'thread_2',
            employeeId: 'employee_2',
            triggerType: 'TASK_ASSIGNED',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-17T14:00:00.000Z'),
            compiledAt: new Date('2026-04-17T14:00:01.000Z'),
            idempotencyKey: 'attempt_2:direct-run',
            executionPlane: 'CLOUD_WORKSPACE',
            hostType: 'PLATFORM_HOST',
            adapterType: 'GENERIC_AGENT',
            dispatchMode: 'PLATFORM_DIRECT',
            goal: 'Run directly on platform host',
            runtimeProfileId: 'profile_2',
            runtimeProfileSnapshot: {},
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_ONLY',
                allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                blockedCommandProfiles: ['build-heavy', 'git-remote-write', 'deploy', 'system-sensitive'],
                networkProfiles: ['repo-default', 'selected-registries'],
                allowLocalBranchDelivery: true,
                allowPatchArtifactDelivery: true,
                allowRemotePush: false,
                secretScopes: ['project-default'],
                installDependencies: true,
                runBuildCommands: false,
                runTestCommands: true,
            },
            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
            preflightRequirementsSnapshot: {
                platformReady: true,
            },
        })
        const execute = vi.fn().mockResolvedValue({
            runtimeSessionRef: {
                id: 'session_2',
                runAttemptId: 'attempt_2',
                executionThreadId: 'thread_2',
                runtimeEngine: 'GENERIC_AGENT',
                status: 'ACTIVE',
                resumable: false,
            },
            completion: null,
        })
        const publish = vi.fn().mockResolvedValue({
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            publishedAt: new Date('2026-04-16T15:00:00.000Z'),
        })
        const executionThread = {
            id: 'thread_2',
            taskId: 'task_2',
            workspaceId: 'workspace_1',
            employeeId: 'employee_2',
        }

        const orchestrator = new PrismaTaskExecutionOrchestrator(
            {
                $transaction: vi.fn().mockImplementation(async callback => callback(tx)),
            } as never,
            () => ({
                resolve: vi.fn().mockResolvedValue(executionThread),
            }),
            () => ({
                createAttempt: vi.fn().mockResolvedValue({
                    id: 'attempt_2',
                    runId: 'run_2',
                    executionThreadId: 'thread_2',
                    attemptNo: 1,
                    status: 'CREATED',
                }),
                reissueBundle: vi.fn(),
                markAttemptStatus: vi.fn(),
            }),
            () => ({
                publish,
                cancel: vi.fn(),
                issueBundle: vi.fn(),
                acquireLease: vi.fn(),
                renewLease: vi.fn(),
                releaseLease: vi.fn(),
                reclaimLease: vi.fn(),
            }),
            undefined,
            () => ({
                compile,
            }),
            () => ({
                execute,
            }),
            () => ({
                publishCompletionJudged: vi.fn(),
            } as never)
        )

        await orchestrator.createRun({
            workspaceId: 'workspace_1',
            taskId: 'task_2',
            employeeId: 'employee_2',
            runtimeProfileId: 'profile_2',
            triggerType: 'TASK_ASSIGNED',
            goal: 'Run directly on platform host',
        })

        expect(compile).toHaveBeenCalledWith({
            intent: {
                workspaceId: 'workspace_1',
                taskId: 'task_2',
                employeeId: 'employee_2',
                runtimeProfileId: 'profile_2',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Run directly on platform host',
            },
            executionThread,
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            runtimeProfile: {
                id: 'profile_2',
                code: 'cloud-agent',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'GENERIC_AGENT',
                localCodingDriver: null,
                dispatchMode: 'PLATFORM_DIRECT',
                readinessMode: 'PLATFORM_PRECHECK',
            },
        })
        expect(execute).toHaveBeenCalledWith({
            run: {
                id: 'run_2',
                executionThreadId: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                employeeId: 'employee_2',
                status: 'QUEUED',
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            envelope: {
                runId: 'run_2',
                attemptId: 'attempt_2',
                attemptNo: 1,
                workspaceId: 'workspace_1',
                taskId: 'task_2',
                executionThreadId: 'thread_2',
                employeeId: 'employee_2',
                triggerType: 'TASK_ASSIGNED',
                envelopeVersion: '2026-04-15',
                createdAt: new Date('2026-04-17T14:00:00.000Z'),
                compiledAt: new Date('2026-04-17T14:00:01.000Z'),
                idempotencyKey: 'attempt_2:direct-run',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'GENERIC_AGENT',
                dispatchMode: 'PLATFORM_DIRECT',
                goal: 'Run directly on platform host',
                runtimeProfileId: 'profile_2',
                runtimeProfileSnapshot: {},
                capabilityBundle: {
                    fileReadScope: 'REPO_ONLY',
                    fileWriteScope: 'REPO_ONLY',
                    allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                    blockedCommandProfiles: ['build-heavy', 'git-remote-write', 'deploy', 'system-sensitive'],
                    networkProfiles: ['repo-default', 'selected-registries'],
                    allowLocalBranchDelivery: true,
                    allowPatchArtifactDelivery: true,
                    allowRemotePush: false,
                    secretScopes: ['project-default'],
                    installDependencies: true,
                    runBuildCommands: false,
                    runTestCommands: true,
                },
                guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                preflightRequirementsSnapshot: {
                    platformReady: true,
                },
            },
        })
    })

    it('runs the real platform-direct host flow through PrismaAgentLoop after publish', async () => {
        const tx = {
            runtimeProfile: {
                findFirst: vi.fn().mockResolvedValue({
                    id: 'profile_2',
                    code: 'cloud-agent',
                    executionPlane: 'CLOUD_WORKSPACE',
                    hostType: 'PLATFORM_HOST',
                    adapterType: 'GENERIC_AGENT',
                    localCodingDriver: null,
                    dispatchMode: 'PLATFORM_DIRECT',
                    readinessMode: 'PLATFORM_PRECHECK',
                }),
            },
            agentRun: {
                create: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
                findUnique: vi.fn().mockResolvedValue({
                    id: 'run_2',
                    executionThreadId: 'thread_2',
                    taskId: 'task_2',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_2',
                    status: 'QUEUED',
                }),
            },
            agentRunSkillSnapshot: {
                createMany: vi.fn(),
            },
        }
        const compile = vi.fn().mockResolvedValue({
            runId: 'run_2',
            attemptId: 'attempt_2',
            attemptNo: 1,
            workspaceId: 'workspace_1',
            taskId: 'task_2',
            executionThreadId: 'thread_2',
            employeeId: 'employee_2',
            triggerType: 'TASK_ASSIGNED',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-17T14:10:00.000Z'),
            compiledAt: new Date('2026-04-17T14:10:01.000Z'),
            idempotencyKey: 'attempt_2:direct-run',
            executionPlane: 'CLOUD_WORKSPACE',
            hostType: 'PLATFORM_HOST',
            adapterType: 'GENERIC_AGENT',
            dispatchMode: 'PLATFORM_DIRECT',
            goal: 'Run directly on platform host',
            runtimeProfileId: 'profile_2',
            runtimeProfileSnapshot: {},
        })
        const publish = vi.fn().mockResolvedValue({
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            publishedAt: new Date('2026-04-16T15:00:00.000Z'),
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const publishStageChanged = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_running',
            noop: false,
            replayed: true,
        })
        const prepareBundle = vi.fn().mockResolvedValue(undefined)
        const materialize = vi.fn().mockResolvedValue(undefined)
        const mapPreflight = vi.fn().mockResolvedValue([
            {
                id: 'evt_direct_preflight_1',
                runId: 'run_2',
                attemptId: 'attempt_2',
                executionThreadId: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'CONTROL',
                type: 'PREFLIGHT_REPORTED',
                stage: 'PREFLIGHT',
                source: 'runtime-adapter',
                producerPolicy: 'SERVER_ONLY',
                projectionPolicy: 'AUDIT_ONLY',
                summary: 'Adapter confirmed platform-direct preflight readiness',
                payload: {
                    status: 'PASSED',
                },
                sequence: 1,
                createdAt: new Date('2026-04-17T14:10:30.000Z'),
            },
        ])
        const mapCompletion = vi.fn().mockResolvedValue([
            {
                id: 'evt_direct_completion_1',
                runId: 'run_2',
                attemptId: 'attempt_2',
                executionThreadId: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'DELIVERY',
                type: 'COMPLETION_SUBMITTED',
                stage: 'DELIVERING',
                source: 'runtime-adapter',
                producerPolicy: 'SERVER_ONLY',
                projectionPolicy: 'AUDIT_ONLY',
                summary: 'Adapter captured direct completion payload',
                payload: {
                    decision: 'DONE',
                    outcomeStatus: 'PENDING_REVIEW',
                    reasonCode: 'HUMAN_REVIEW_REQUIRED',
                },
                sequence: 2,
                createdAt: new Date('2026-04-17T14:11:40.000Z'),
            },
        ])
        const mapRawEvent = vi.fn().mockResolvedValue([
            {
                id: 'evt_direct_raw_1',
                runId: 'run_2',
                attemptId: 'attempt_2',
                executionThreadId: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'EXECUTION_ACTIVITY',
                type: 'ACTION_COMPLETED',
                stage: 'RUNNING',
                source: 'platform-direct-executor',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary: 'Direct executor completed bootstrap step',
                payload: {
                    action: 'bootstrap',
                },
                sequence: 1,
                createdAt: new Date('2026-04-17T14:11:30.000Z'),
            },
        ])
        const batchPersist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_direct_raw',
            created: true,
            noop: false,
            replayed: true,
        })
        const acceptPreflight = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_direct_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
        const executionThread = {
            id: 'thread_2',
            taskId: 'task_2',
            workspaceId: 'workspace_1',
            employeeId: 'employee_2',
        }
        const start = vi.fn().mockResolvedValue({
            hostExecutionRef: 'platform_exec_2',
            providerSessionId: 'provider_session_2',
            startedAt: new Date('2026-04-17T14:11:00.000Z'),
            rawEvents: [
                {
                    kind: 'bootstrap-finished',
                },
            ],
            completion: {
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Delivered from direct executor',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated branch before close-out',
                artifactsComplete: true,
                confidence: 0.97,
            },
        })
        const finalizeCompletion = vi.fn().mockResolvedValue({
            judgment: {
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'PENDING_REVIEW',
                summary: 'Delivered from direct executor',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'COMPLETED',
            },
            occurredAt: new Date('2026-04-17T14:12:00.000Z'),
        })

        const orchestrator = new PrismaTaskExecutionOrchestrator(
            {
                $transaction: vi.fn().mockImplementation(async callback => callback(tx)),
            } as never,
            () => ({
                resolve: vi.fn().mockResolvedValue(executionThread),
            }),
            () => ({
                createAttempt: vi.fn().mockResolvedValue({
                    id: 'attempt_2',
                    runId: 'run_2',
                    executionThreadId: 'thread_2',
                    attemptNo: 1,
                    status: 'CREATED',
                }),
                reissueBundle: vi.fn(),
                markAttemptStatus: vi.fn(),
            }),
            () => ({
                publish,
                cancel: vi.fn(),
                issueBundle: vi.fn(),
                acquireLease: vi.fn(),
                renewLease: vi.fn(),
                releaseLease: vi.fn(),
                reclaimLease: vi.fn(),
            }),
            undefined,
            () => ({
                compile,
            }),
            () => new PrismaAgentLoop(
                new PlatformDirectExecutionHost(
                    new PlatformDirectExecutionRuntimeBridge(
                        new GenericAgentRuntimeAdapter({
                            prepareBundle,
                            mapPreflight,
                            mapCompletion,
                            mapRawEvent,
                        }),
                        new PlatformDirectToolRuntime({
                            materialize,
                        }),
                        {
                            start,
                        },
                        new PlatformDirectExecutionFactRelay(
                            new GenericAgentRuntimeAdapter({
                                mapCompletion,
                                mapRawEvent,
                            }),
                            {
                                persist: batchPersist,
                            }
                        )
                    )
                ),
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
                new PlatformDirectExecutionFactRelay(
                    new GenericAgentRuntimeAdapter({
                        mapPreflight,
                    }),
                    {
                        persist: batchPersist,
                    }
                )
            ),
            () => ({
                publishCompletionJudged: vi.fn(),
            } as never)
        )

        await orchestrator.createRun({
            workspaceId: 'workspace_1',
            taskId: 'task_2',
            employeeId: 'employee_2',
            runtimeProfileId: 'profile_2',
            triggerType: 'TASK_ASSIGNED',
            goal: 'Run directly on platform host',
        })

        expect(compile).toHaveBeenCalledWith({
            intent: {
                workspaceId: 'workspace_1',
                taskId: 'task_2',
                employeeId: 'employee_2',
                runtimeProfileId: 'profile_2',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Run directly on platform host',
            },
            executionThread,
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            runtimeProfile: {
                id: 'profile_2',
                code: 'cloud-agent',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'GENERIC_AGENT',
                localCodingDriver: null,
                dispatchMode: 'PLATFORM_DIRECT',
                readinessMode: 'PLATFORM_PRECHECK',
            },
        })
        expect(start).toHaveBeenCalledWith({
            envelope: expect.objectContaining({
                runId: 'run_2',
                attemptId: 'attempt_2',
                attemptNo: 1,
                workspaceId: 'workspace_1',
                taskId: 'task_2',
                executionThreadId: 'thread_2',
                employeeId: 'employee_2',
                triggerType: 'TASK_ASSIGNED',
                envelopeVersion: '2026-04-15',
                createdAt: new Date('2026-04-17T14:10:00.000Z'),
                compiledAt: new Date('2026-04-17T14:10:01.000Z'),
                idempotencyKey: 'attempt_2:direct-run',
                executionPlane: 'CLOUD_WORKSPACE',
                hostType: 'PLATFORM_HOST',
                adapterType: 'GENERIC_AGENT',
                dispatchMode: 'PLATFORM_DIRECT',
                goal: 'Run directly on platform host',
                runtimeProfileId: 'profile_2',
            }),
            bundle: expect.objectContaining({
                bundleId: 'attempt_2:direct:0',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
            }),
        })
        expect(prepareBundle).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleId: 'attempt_2:direct:0',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
                envelope: expect.objectContaining({
                    attemptId: 'attempt_2',
                    adapterType: 'GENERIC_AGENT',
                    dispatchMode: 'PLATFORM_DIRECT',
                }),
            })
        )
        expect(materialize).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleId: 'attempt_2:direct:0',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
            })
        )
        expect(mapPreflight).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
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
            ],
        })
        expect(mapRawEvent).toHaveBeenCalledWith({
            kind: 'bootstrap-finished',
        })
        expect(mapCompletion).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
            attemptNo: 1,
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            summary: 'Delivered from direct executor',
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated branch before close-out',
            artifactsComplete: true,
            metadata: {
                confidence: 0.97,
            },
        })
        expect(batchPersist).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
            batchId: 'direct:preflight:attempt_2:attempt_2:direct-run',
            source: 'runtime-adapter',
            events: [
                expect.objectContaining({
                    eventId: 'evt_direct_preflight_1',
                    type: 'PREFLIGHT_REPORTED',
                    stage: 'PREFLIGHT',
                }),
            ],
        })
        expect(batchPersist).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
            batchId: 'direct:completion:attempt_2:attempt_2:direct-run',
            source: 'runtime-adapter',
            events: [
                expect.objectContaining({
                    eventId: 'evt_direct_completion_1',
                    type: 'COMPLETION_SUBMITTED',
                    stage: 'DELIVERING',
                }),
            ],
        })
        expect(batchPersist).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
            batchId: 'direct:raw:attempt_2:attempt_2:direct-run',
            source: 'platform-direct-executor',
            events: [
                expect.objectContaining({
                    eventId: 'evt_direct_raw_1',
                    type: 'ACTION_COMPLETED',
                    stage: 'RUNNING',
                }),
            ],
        })
        expect(acceptPreflight).toHaveBeenCalledWith(
            {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            {
                runId: 'run_2',
                attemptId: 'attempt_2',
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
                ],
            },
            expect.objectContaining({
                batchId: 'server:preflight:attempt_2:attempt_2:direct-run',
                source: 'runtime-server',
                eventMapper: expect.any(Object),
            })
        )
        expect(runAttemptUpdate).toHaveBeenCalledWith({
            where: {
                id: 'attempt_2',
            },
            data: {
                runtimeSessionRef: 'runtime_session_attempt_2',
                hostExecutionRef: 'platform_exec_2',
                startedAt: new Date('2026-04-17T14:11:00.000Z'),
            },
        })
        expect(finalizeCompletion).toHaveBeenCalledWith({
            run: {
                id: 'run_2',
                executionThreadId: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                employeeId: 'employee_2',
                status: 'QUEUED',
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'DISPATCHED',
            },
            completion: {
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Delivered from direct executor',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated branch before close-out',
                artifactsComplete: true,
                confidence: 0.97,
            },
            latestProjectedState: null,
        })
        expect(publishStageChanged).toHaveBeenCalledWith({
            runId: 'run_2',
            attemptId: 'attempt_2',
            attemptNo: 1,
            stage: 'RUNNING',
            attemptStatus: 'RUNNING',
            stageKey: 'runtime_session_attempt_2',
            summary: 'Runtime host started execution',
            startedAt: new Date('2026-04-17T14:11:00.000Z'),
            occurredAt: new Date('2026-04-17T14:11:00.000Z'),
            payload: {
                runtimeSessionRef: 'runtime_session_attempt_2',
                hostExecutionRef: 'platform_exec_2',
                providerSessionId: 'provider_session_2',
            },
        })
    })

    it('rejects missing runtime profiles before run creation proceeds', async () => {
        const agentRunCreate = vi.fn()
        const orchestrator = new PrismaTaskExecutionOrchestrator(
            {
                $transaction: vi.fn().mockImplementation(async callback => callback({
                    runtimeProfile: {
                        findFirst: vi.fn().mockResolvedValue(null),
                    },
                    agentRun: {
                        create: agentRunCreate,
                    },
                })),
            } as never,
            () => ({
                resolve: vi.fn().mockResolvedValue({
                    id: 'thread_3',
                    taskId: 'task_3',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_3',
                }),
            })
        )

        await expect(
            orchestrator.createRun({
                workspaceId: 'workspace_1',
                taskId: 'task_3',
                employeeId: 'employee_3',
                runtimeProfileId: 'missing_profile',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Should fail',
            })
        ).rejects.toMatchObject({
            status: 404,
        })
        expect(agentRunCreate).not.toHaveBeenCalled()
    })

    it('finalizes completion through the orchestrator with judge output and server replay', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-17T12:00:00.000Z'))

        const completionCreate = vi.fn().mockResolvedValue(undefined)
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const publishDeliveryReady = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_delivery_ready',
            noop: false,
            replayed: true,
        })
        const publishCompletionJudged = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_completion',
            noop: false,
            replayed: true,
        })
        const judge = vi.fn().mockResolvedValue({
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            shouldCloseTask: false,
            projectedTaskStatus: 'IN_PROGRESS',
            projectedExecutionState: 'PENDING_REVIEW',
            summary: 'Delivered and waiting for review',
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
        })

        const orchestrator = new PrismaTaskExecutionOrchestrator(
            {
                $transaction: vi.fn().mockImplementation(async callback => callback({
                    completionJudgment: {
                        create: completionCreate,
                    },
                    runAttempt: {
                        update: runAttemptUpdate,
                    },
                })),
            } as never,
            undefined,
            undefined,
            undefined,
            () => ({
                judge,
            }),
            undefined,
            undefined,
            () => ({
                publishDeliveryReady,
                publishCompletionJudged,
            } as never)
        )

        const result = await orchestrator.finalizeCompletion({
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
                status: 'RUNNING',
            },
            completion: {
                pickupLeaseVersion: 2,
                bundleSequence: 3,
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Delivered and waiting for review',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Manual review required',
                artifactsComplete: true,
                confidence: 0.93,
                evidence: {
                    files: 2,
                },
                remainingWork: ['human review'],
                risks: ['review pending'],
            },
            latestProjectedState: null,
        })

        expect(judge).toHaveBeenCalledWith({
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
                status: 'RUNNING',
            },
            completion: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 2,
                bundleSequence: 3,
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Delivered and waiting for review',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Manual review required',
                artifactsComplete: true,
            },
            artifacts: [],
            latestProjectedState: null,
        })
        expect(completionCreate).toHaveBeenCalledWith({
            data: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                taskId: 'task_1',
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                confidence: 0.93,
                reason: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Manual review required',
                artifactsComplete: true,
                summary: 'Delivered and waiting for review',
                evidence: {
                    files: 2,
                },
                remainingWork: ['human review'],
                risks: ['review pending'],
            },
        })
        expect(runAttemptUpdate).toHaveBeenCalledWith({
            where: { id: 'attempt_1' },
            data: {
                status: 'COMPLETED',
                completedAt: new Date('2026-04-17T12:00:00.000Z'),
                failedAt: undefined,
            },
        })
        expect(publishDeliveryReady).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            summary: 'Delivered and waiting for review',
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            occurredAt: new Date('2026-04-17T12:00:00.000Z'),
        })
        expect(publishCompletionJudged).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            attemptStatus: 'COMPLETED',
            summary: 'Delivered and waiting for review',
            occurredAt: new Date('2026-04-17T12:00:00.000Z'),
        })
        expect(publishDeliveryReady.mock.invocationCallOrder[0]).toBeLessThan(
            publishCompletionJudged.mock.invocationCallOrder[0]
        )
        expect(result).toEqual({
            judgment: {
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                shouldCloseTask: false,
                projectedTaskStatus: 'IN_PROGRESS',
                projectedExecutionState: 'PENDING_REVIEW',
                summary: 'Delivered and waiting for review',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
            },
            attempt: {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'COMPLETED',
            },
            occurredAt: new Date('2026-04-17T12:00:00.000Z'),
        })

        vi.useRealTimers()
    })
})
