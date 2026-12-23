import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ContextEngine } from '../context-engine'
import { PrismaRunCompiler } from '../prisma-run-compiler'
import type { RunCompilerProfileRecord } from '../run-compiler'
import type { SkillResolver } from '../skill-resolver'

const projectManagerMemoryFindManyMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    Prisma: {},
    prisma: {
        projectManagerMemory: {
            findFirst: vi.fn(),
            findMany: projectManagerMemoryFindManyMock,
            create: vi.fn(),
            update: vi.fn(),
        },
    },
}))

describe('PrismaRunCompiler', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        projectManagerMemoryFindManyMock.mockResolvedValue([])
    })

    it('compiles a run envelope with task memory and skill snapshots', async () => {
        const contextEngine: ContextEngine = {
            build: vi.fn().mockResolvedValue({
                contextPayload: {
                    executionThread: {
                        id: 'thread_1',
                    },
                    taskExecutionMemory: {
                        openQuestions: ['Re-test stale lease recovery'],
                    },
                },
                contextSummary: 'Carry over distilled runtime context',
                contextVersion: '2026-04-16T13:00:00.000Z',
            }),
        }
        const skillResolver: SkillResolver = {
            resolve: vi.fn().mockResolvedValue({
                skillSnapshot: {
                    packageId: 'runtime-freeze-guard',
                    version: '0.4.0',
                },
            }),
        }
        const compiler = new PrismaRunCompiler({
            runtimeProfile: { findUnique: vi.fn() },
            projectManagerMemory: {
                findMany: projectManagerMemoryFindManyMock,
            },
        } as never, contextEngine, skillResolver)

        const runtimeProfileRecord: RunCompilerProfileRecord = {
            id: 'profile_1',
            code: 'claude-local',
            name: 'Claude Local',
            description: 'Fallback runtime profile description',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            readinessMode: 'LOCAL_MANUAL_CHECK',
            connectionId: null,
            aiModelId: null,
            externalModelId: null,
            modelProvider: null,
            protocol: 'MCP',
            permissionPreset: 'RECOMMENDED',
            parallelismPolicy: {
                mode: 'SERIAL',
            },
            preflightPolicy: {
                checks: ['git_status_clean'],
            },
            contextPolicy: {
                workspaceRules: ['obey-freeze-matrix'],
            },
            memoryPolicy: {
                projectManager: { enabled: false },
            },
            defaultSkillBindings: {
                packageId: 'runtime-freeze-guard',
            },
            instructionPolicy: {
                style: 'precise',
            },
            projectRulesPolicy: {
                mustUpdateLedger: true,
            },
            runtimeHooksPolicy: {
                beforePickup: ['freeze_guard'],
            },
            completionPolicy: {
                requiresSummary: true,
            },
            summaryPolicy: {
                format: 'concise',
            },
            artifactPolicy: {
                acceptsInlineContent: true,
            },
            updatedAt: new Date('2026-04-16T12:00:00.000Z'),
        }

        const envelope = await compiler.compile({
            intent: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue the runtime kernel implementation',
                userInstruction: 'Focus on compiler wiring',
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
                attemptNo: 2,
                status: 'DISPATCHED',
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
            runtimeProfileRecord,
            snapshot: {
                createdAt: new Date('2026-04-16T08:45:00.000Z'),
                envelopeVersion: '2026-04-15',
                compiledFromTaskVersion: 'task_v12',
                compiledFromThreadVersion: 'thread_v4',
                compiledFromProfileVersion: 'profile_v7',
                compiledFromCommentIds: ['comment_1', 'comment_2'],
                compiledAt: new Date('2026-04-16T09:00:00.000Z'),
                bundleSequence: 3,
                deliveryMode: 'CHAT_REPLY',
            },
        })

        expect(envelope).toEqual({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 2,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            employeeId: 'employee_1',
            triggerType: 'MANUAL_RESTART',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-16T08:45:00.000Z'),
            compiledFromTaskVersion: 'task_v12',
            compiledFromThreadVersion: 'thread_v4',
            compiledFromProfileVersion: 'profile_v7',
            compiledFromCommentIds: ['comment_1', 'comment_2'],
            compiledAt: new Date('2026-04-16T09:00:00.000Z'),
            idempotencyKey: 'attempt_1:bundle:3',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Continue the runtime kernel implementation',
            userInstruction: 'Focus on compiler wiring',
            reason: 'USER_REQUEST',
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {
                code: 'claude-local',
                name: 'Claude Local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            connectionSnapshot: undefined,
            modelSnapshot: undefined,
            protocolSnapshot: {
                protocol: 'MCP',
            },
            contextPayload: {
                workspaceRules: ['obey-freeze-matrix'],
                runtimeMemoryConfig: expect.objectContaining({
                    projectManager: { enabled: true },
                }),
                runtimeMemory: {
                    config: expect.objectContaining({
                        projectManager: { enabled: true },
                    }),
                },
                executionThread: {
                    id: 'thread_1',
                },
                taskExecutionMemory: {
                    openQuestions: ['Re-test stale lease recovery'],
                },
            },
            contextSummary: 'Carry over distilled runtime context',
            contextVersion: '2026-04-16T13:00:00.000Z',
            instructionSnapshot: {
                style: 'precise',
            },
            projectRulesSnapshot: {
                mustUpdateLedger: true,
            },
            runtimeHooksSnapshot: {
                beforePickup: ['freeze_guard'],
            },
            skillSnapshot: {
                packageId: 'runtime-freeze-guard',
                version: '0.4.0',
            },
            parallelismPolicy: {
                mode: 'SERIAL',
            },
            preflightRequirementsSnapshot: {
                checks: ['git_status_clean'],
            },
            permissionPreset: 'RECOMMENDED',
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
            completionPolicySnapshot: {
                requiresSummary: true,
            },
            summaryPolicySnapshot: {
                format: 'concise',
            },
            artifactPolicySnapshot: {
                acceptsInlineContent: true,
            },
            deliveryMode: 'CHAT_REPLY',
        })
    })

    it('loads runtime profile details from prisma and falls back to profile-level context metadata', async () => {
        const runtimeProfileFindUnique = vi.fn().mockResolvedValue({
            id: 'profile_2',
            code: 'codex-local',
            name: 'Codex Local',
            description: 'Profile summary fallback',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            readinessMode: 'LOCAL_MANUAL_CHECK',
            connectionId: null,
            aiModelId: null,
            externalModelId: null,
            modelProvider: null,
            protocol: null,
            permissionPreset: null,
            parallelismPolicy: null,
            preflightPolicy: null,
            contextPolicy: {
                baseline: true,
            },
            memoryPolicy: {
                projectManager: { enabled: false },
            },
            defaultSkillBindings: null,
            instructionPolicy: null,
            projectRulesPolicy: null,
            runtimeHooksPolicy: null,
            completionPolicy: null,
            summaryPolicy: null,
            artifactPolicy: null,
            updatedAt: new Date('2026-04-16T14:30:00.000Z'),
        })
        const contextEngine: ContextEngine = {
            build: vi.fn().mockResolvedValue({
                contextPayload: {
                    executionThread: {
                        id: 'thread_2',
                    },
                },
            }),
        }
        const skillResolver: SkillResolver = {
            resolve: vi.fn().mockResolvedValue({
                skillSnapshot: {},
            }),
        }
        const compiler = new PrismaRunCompiler(
            {
                runtimeProfile: {
                    findUnique: runtimeProfileFindUnique,
                },
            } as never,
            contextEngine,
            skillResolver
        )

        const envelope = await compiler.compile({
            intent: {
                workspaceId: 'workspace_1',
                taskId: 'task_2',
                employeeId: 'employee_2',
                runtimeProfileId: 'profile_2',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Open the assigned task locally',
            },
            executionThread: {
                id: 'thread_2',
                taskId: 'task_2',
                workspaceId: 'workspace_1',
                employeeId: 'employee_2',
            },
            attempt: {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 1,
                status: 'CREATED',
            },
            runtimeProfile: {
                id: 'profile_2',
                code: 'codex-local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CODEX',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            snapshot: {
                compiledAt: new Date('2026-04-16T14:35:00.000Z'),
            },
        })

        expect(runtimeProfileFindUnique).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    id: 'profile_2',
                },
            })
        )
        expect(envelope.contextPayload).toEqual({
            baseline: true,
            runtimeMemoryConfig: expect.objectContaining({
                projectManager: { enabled: true },
            }),
            runtimeMemory: {
                config: expect.objectContaining({
                    projectManager: { enabled: true },
                }),
            },
            executionThread: {
                id: 'thread_2',
            },
        })
        expect(envelope.contextSummary).toBe('Profile summary fallback')
        expect(envelope.contextVersion).toBe('2026-04-16T14:30:00.000Z')
        expect(envelope.skillSnapshot).toEqual({})
        expect(envelope.idempotencyKey).toBe('attempt_2:bundle:0')
        expect(envelope.capabilityBundle).toEqual({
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
        })
        expect(envelope.guardianDecisionMode).toBe('ALLOW_WITH_GUARDRAILS')
    })

    it('prefers task-level permission preset over runtime profile default when compiling the envelope', async () => {
        const contextEngine: ContextEngine = {
            build: vi.fn().mockResolvedValue({
                contextPayload: {},
            }),
        }
        const skillResolver: SkillResolver = {
            resolve: vi.fn().mockResolvedValue({
                skillSnapshot: {},
            }),
        }
        const compiler = new PrismaRunCompiler({
            runtimeProfile: { findUnique: vi.fn() },
            projectManagerMemory: {
                findMany: projectManagerMemoryFindManyMock,
            },
        } as never, contextEngine, skillResolver)

        const envelope = await compiler.compile({
            intent: {
                workspaceId: 'workspace_1',
                taskId: 'task_3',
                employeeId: 'employee_3',
                runtimeProfileId: 'profile_3',
                permissionPreset: 'CONSERVATIVE',
                triggerType: 'MANUAL_RESTART',
                goal: 'Compile with task override',
            },
            executionThread: {
                id: 'thread_3',
                taskId: 'task_3',
                workspaceId: 'workspace_1',
                employeeId: 'employee_3',
            },
            attempt: {
                id: 'attempt_3',
                runId: 'run_3',
                executionThreadId: 'thread_3',
                attemptNo: 1,
                status: 'CREATED',
            },
            runtimeProfile: {
                id: 'profile_3',
                code: 'claude-local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            runtimeProfileRecord: {
                id: 'profile_3',
                code: 'claude-local',
                name: 'Claude Local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
                permissionPreset: 'RECOMMENDED',
                memoryPolicy: {
                    projectManager: { enabled: false },
                },
                updatedAt: new Date('2026-04-16T15:00:00.000Z'),
            },
        })

        expect(envelope.permissionPreset).toBe('CONSERVATIVE')
        expect(envelope.capabilityBundle).toEqual({
            fileReadScope: 'REPO_ONLY',
            fileWriteScope: 'REPO_LIMITED',
            allowedCommandProfiles: ['analyze', 'edit-light', 'lint-light'],
            blockedCommandProfiles: ['install', 'build', 'test', 'git-local', 'git-remote-write', 'deploy', 'system-sensitive'],
            networkProfiles: ['none'],
            allowLocalBranchDelivery: false,
            allowPatchArtifactDelivery: true,
            allowRemotePush: false,
            secretScopes: [],
            installDependencies: false,
            runBuildCommands: false,
            runTestCommands: false,
        })
    })

    it('injects project manager memories into runtime memory when enabled', async () => {
        projectManagerMemoryFindManyMock.mockResolvedValueOnce([
            {
                id: 'memory_1',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                phaseId: null,
                taskId: null,
                scopeType: 'DECISION',
                scopeRefId: 'project_1',
                status: 'ACTIVE',
                summary: '已确认先交付 MVP',
                memoryPayload: {
                    memoryType: 'DECISION',
                    title: '两阶段交付',
                    content: '用户确认先交付 MVP，再补齐自动化验收。',
                    importance: 5,
                    confidence: 0.95,
                    sourceType: 'USER_CONFIRMED',
                    sourceId: 'session_1',
                },
                createdById: 'user_1',
                createdAt: new Date('2026-05-12T00:00:00.000Z'),
                updatedAt: new Date('2026-05-12T00:00:00.000Z'),
            },
        ])

        const contextEngine: ContextEngine = {
            build: vi.fn().mockResolvedValue({
                contextPayload: {
                    executionThread: {
                        id: 'thread_4',
                    },
                },
            }),
        }
        const skillResolver: SkillResolver = {
            resolve: vi.fn().mockResolvedValue({
                skillSnapshot: {},
            }),
        }
        const compiler = new PrismaRunCompiler({
            runtimeProfile: { findUnique: vi.fn() },
            projectManagerMemory: {
                findMany: projectManagerMemoryFindManyMock,
            },
        } as never, contextEngine, skillResolver)

        const envelope = await compiler.compile({
            intent: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                taskId: 'task_4',
                employeeId: 'employee_4',
                runtimeProfileId: 'profile_4',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue with project context',
            },
            executionThread: {
                id: 'thread_4',
                taskId: 'task_4',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                employeeId: 'employee_4',
            },
            attempt: {
                id: 'attempt_4',
                runId: 'run_4',
                executionThreadId: 'thread_4',
                attemptNo: 1,
                status: 'CREATED',
            },
            runtimeProfile: {
                id: 'profile_4',
                code: 'codex-local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CODEX',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
            },
            runtimeProfileRecord: {
                id: 'profile_4',
                code: 'codex-local',
                name: 'Codex Local',
                executionPlane: 'USER_LOCAL',
                hostType: 'USER_LOCAL_HOST',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CODEX',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
                memoryPolicy: {
                    projectManager: { enabled: true },
                },
                updatedAt: new Date('2026-05-12T00:00:00.000Z'),
            },
        })

        expect(projectManagerMemoryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                workspaceId: 'workspace_1',
                status: 'ACTIVE',
            }),
            take: 12,
        }))
        expect(envelope.contextPayload?.runtimeMemory).toEqual({
            config: expect.objectContaining({
                projectManager: { enabled: true },
            }),
            projectManagerMemories: [
                expect.objectContaining({
                    id: 'memory_1',
                    memoryType: 'DECISION',
                    title: '两阶段交付',
                }),
            ],
        })
    })
})
