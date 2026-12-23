import { describe, expect, it, vi } from 'vitest'
import { PrismaContextEngine } from '../prisma-context-engine'

describe('PrismaContextEngine', () => {
    it('injects task execution memory into the runtime context payload', async () => {
        const taskExecutionMemoryFindUnique = vi.fn().mockResolvedValue({
            summary: 'Previously fixed auth edge cases',
            memoryPayload: {
                knownFailures: ['Codex pickup once failed because local auth was missing'],
                openQuestions: ['Re-test stale pickup flow'],
                filesTouched: ['src/lib/ai/runtime/runtime-route-service.ts'],
            },
            updatedAt: new Date('2026-04-16T13:00:00.000Z'),
        })
        const executionReadyTaskPacketFindFirst = vi.fn().mockResolvedValue({
            id: 'packet_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            generatedByEmployeeId: 'employee_1',
            version: 3,
            status: 'ACTIVE',
            packetPayload: {
                packetVersion: '1.0',
                problemStatement: '修复 runtime context 编译缺口',
                technicalGoal: '把执行任务包注入 bundle context',
                implementationSteps: ['读取 task memory', '注入 executionReadyTaskPacket'],
                acceptanceCriteria: ['bundle 中存在 packet context'],
            },
            packetSummary: '把执行任务包注入 bundle context',
            packetHash: 'hash_1',
            createdAt: new Date('2026-04-16T12:40:00.000Z'),
            updatedAt: new Date('2026-04-16T13:10:00.000Z'),
            activatedAt: new Date('2026-04-16T13:05:00.000Z'),
        })
        const taskCommentFindMany = vi.fn().mockResolvedValue([
            {
                id: 'comment_2',
                authorId: 'user_1',
                content: '请 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 继续推进',
                createdAt: new Date('2026-04-16T12:55:00.000Z'),
                updatedAt: new Date('2026-04-16T12:58:00.000Z'),
            },
        ])
        const userFindMany = vi.fn().mockResolvedValue([
            {
                id: 'user_1',
                name: 'Alan',
                email: 'alan@example.com',
            },
        ])
        const askHumanRequestFindMany = vi.fn().mockResolvedValue([
            {
                id: 'ask_1',
                taskId: 'task_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                type: 'SCOPE_CONFIRMATION',
                status: 'OPEN',
                title: '确认目标仓库',
                question: '当前任务应在哪个仓库执行？',
                contextSummary: '当前工作区有多个候选仓库。',
                impactSummary: '未确认前无法继续执行。',
                blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                optionsPayload: null,
                recommendedOptionValue: null,
                createdAt: new Date('2026-04-16T13:08:00.000Z'),
                updatedAt: new Date('2026-04-16T13:11:00.000Z'),
            },
        ])
        const projectFindUnique = vi.fn().mockResolvedValue({
            id: 'project_1',
            name: 'Runtime Kernel',
        })
        const repositoryFindUnique = vi.fn().mockResolvedValue({
            id: 'repo_1',
            name: 'startnoow-web',
            repositoryPathHint: 'apps/web',
        })
        const projectRepositoryBindingFindFirst = vi.fn().mockResolvedValue({
            workingDirectoryHint: 'apps/web/runtime-kernel',
        })

        const engine = new PrismaContextEngine({
            taskExecutionMemory: {
                findUnique: taskExecutionMemoryFindUnique,
            },
            executionReadyTaskPacket: {
                findFirst: executionReadyTaskPacketFindFirst,
            },
            taskComment: {
                findMany: taskCommentFindMany,
            },
            user: {
                findMany: userFindMany,
            },
            askHumanRequest: {
                findMany: askHumanRequestFindMany,
            },
            project: {
                findUnique: projectFindUnique,
            },
            repository: {
                findUnique: repositoryFindUnique,
            },
            projectRepositoryBinding: {
                findFirst: projectRepositoryBindingFindFirst,
            },
        } as never)

        const result = await engine.build(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue task execution',
            },
            {
                id: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                employeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
            }
        )

        expect(taskExecutionMemoryFindUnique).toHaveBeenCalledWith({
            where: {
                taskId: 'task_1',
            },
        })
        expect(result).toEqual({
            contextPayload: {
                executionThread: {
                    id: 'thread_1',
                    taskId: 'task_1',
                    employeeId: 'employee_1',
                    targetRepositoryId: 'repo_1',
                },
                localExecutionTarget: {
                    projectId: 'project_1',
                    projectName: 'Runtime Kernel',
                    repositoryId: 'repo_1',
                    repositoryName: 'startnoow-web',
                    repositoryPathHint: 'apps/web',
                    workingDirectoryHint: 'apps/web/runtime-kernel',
                },
                taskExecutionMemory: {
                    knownFailures: ['Codex pickup once failed because local auth was missing'],
                    openQuestions: ['Re-test stale pickup flow'],
                    filesTouched: ['src/lib/ai/runtime/runtime-route-service.ts'],
                },
                taskExecutionMemoryDigest: {
                    summary: 'Previously fixed auth edge cases',
                    knownFailures: ['Codex pickup once failed because local auth was missing'],
                    knownOpenQuestions: ['Re-test stale pickup flow'],
                    doNotRepeat: [],
                },
                executionReadyTaskPacket: {
                    packetVersion: '1.0',
                    problemStatement: '修复 runtime context 编译缺口',
                    technicalGoal: '把执行任务包注入 bundle context',
                    implementationSteps: ['读取 task memory', '注入 executionReadyTaskPacket'],
                    acceptanceCriteria: ['bundle 中存在 packet context'],
                    recordId: 'packet_1',
                    recordVersion: 3,
                    recordStatus: 'ACTIVE',
                    packetSummary: '把执行任务包注入 bundle context',
                    generatedAt: '2026-04-16T13:05:00.000Z',
                },
                recentTaskComments: [
                    {
                        id: 'comment_2',
                        authorName: 'Alan',
                        createdAt: '2026-04-16T12:55:00.000Z',
                        content: '请 @项目经理 继续推进',
                    },
                ],
                openAskHumanRequests: [
                    {
                        id: 'ask_1',
                        taskId: 'task_1',
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                        type: 'SCOPE_CONFIRMATION',
                        status: 'OPEN',
                        title: '确认目标仓库',
                        question: '当前任务应在哪个仓库执行？',
                        contextSummary: '当前工作区有多个候选仓库。',
                        impactSummary: '未确认前无法继续执行。',
                        blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                        options: [],
                        recommendedOptionValue: null,
                        createdAt: '2026-04-16T13:08:00.000Z',
                        updatedAt: '2026-04-16T13:11:00.000Z',
                    },
                ],
            },
            contextSummary: '把执行任务包注入 bundle context',
            contextVersion: '2026-04-16T13:11:00.000Z',
            commentIds: ['comment_2'],
        })
    })

    it('returns a minimal execution-thread context when no task memory exists', async () => {
        const taskExecutionMemoryFindUnique = vi.fn().mockResolvedValue(null)
        const executionReadyTaskPacketFindFirst = vi.fn().mockResolvedValue(null)
        const taskCommentFindMany = vi.fn().mockResolvedValue([])
        const userFindMany = vi.fn().mockResolvedValue([])
        const askHumanRequestFindMany = vi.fn().mockResolvedValue([])
        const projectFindUnique = vi.fn()
        const repositoryFindUnique = vi.fn()
        const projectRepositoryBindingFindFirst = vi.fn()
        const engine = new PrismaContextEngine({
            taskExecutionMemory: {
                findUnique: taskExecutionMemoryFindUnique,
            },
            executionReadyTaskPacket: {
                findFirst: executionReadyTaskPacketFindFirst,
            },
            taskComment: {
                findMany: taskCommentFindMany,
            },
            user: {
                findMany: userFindMany,
            },
            askHumanRequest: {
                findMany: askHumanRequestFindMany,
            },
            project: {
                findUnique: projectFindUnique,
            },
            repository: {
                findUnique: repositoryFindUnique,
            },
            projectRepositoryBinding: {
                findFirst: projectRepositoryBindingFindFirst,
            },
        } as never)

        const result = await engine.build(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue task execution',
            },
            {
                id: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
            }
        )

        expect(result).toEqual({
            contextPayload: {
                executionThread: {
                    id: 'thread_1',
                    taskId: 'task_1',
                    employeeId: 'employee_1',
                    targetRepositoryId: null,
                },
                localExecutionTarget: {
                    projectId: null,
                    projectName: null,
                    repositoryId: null,
                    repositoryName: null,
                    repositoryPathHint: null,
                    workingDirectoryHint: null,
                },
            },
            contextSummary: undefined,
            contextVersion: undefined,
            commentIds: [],
        })
    })
})
