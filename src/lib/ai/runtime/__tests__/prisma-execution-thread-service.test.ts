import { describe, expect, it, vi } from 'vitest'
import { PrismaExecutionThreadService } from '../prisma-execution-thread-service'

describe('PrismaExecutionThreadService', () => {
    it('creates a new active execution thread when no reusable thread exists', async () => {
        const taskFindFirst = vi.fn().mockResolvedValue({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            targetRepositoryId: 'repo_1',
        })
        const executionThreadFindFirst = vi.fn().mockResolvedValue(null)
        const executionThreadCreate = vi.fn().mockResolvedValue({
            id: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            employeeId: 'employee_1',
            targetRepositoryId: 'repo_1',
        })

        const service = new PrismaExecutionThreadService({
            task: {
                findFirst: taskFindFirst,
            },
            executionThread: {
                findFirst: executionThreadFindFirst,
                create: executionThreadCreate,
            },
        } as never)

        const result = await service.resolve({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            triggerType: 'MANUAL_RESTART',
            goal: 'Continue task execution',
        })

        expect(taskFindFirst).toHaveBeenCalledWith({
            where: {
                id: 'task_1',
                workspaceId: 'workspace_1',
            },
            select: {
                workspaceId: true,
                projectId: true,
                targetRepositoryId: true,
            },
        })
        expect(executionThreadFindFirst).toHaveBeenCalledWith({
            where: {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                status: 'ACTIVE',
                archivedAt: null,
                targetRepositoryId: 'repo_1',
            },
            orderBy: {
                updatedAt: 'desc',
            },
        })
        expect(executionThreadCreate).toHaveBeenCalledWith({
            data: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
                status: 'ACTIVE',
                continuityStrategy: 'REBUILD_FROM_MEMORY',
                currentRuntimeProfileId: 'profile_1',
            },
        })
        expect(result).toEqual({
            id: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            employeeId: 'employee_1',
            targetRepositoryId: 'repo_1',
        })
    })

    it('reuses an existing execution thread and refreshes the active runtime profile pointer', async () => {
        const taskFindFirst = vi.fn().mockResolvedValue({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            targetRepositoryId: 'repo_1',
        })
        const executionThreadFindFirst = vi.fn().mockResolvedValue({
            id: 'thread_existing',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            employeeId: 'employee_1',
            targetRepositoryId: 'repo_1',
        })
        const executionThreadUpdate = vi.fn().mockResolvedValue({
            id: 'thread_existing',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            employeeId: 'employee_1',
            targetRepositoryId: 'repo_1',
        })

        const service = new PrismaExecutionThreadService({
            task: {
                findFirst: taskFindFirst,
            },
            executionThread: {
                findFirst: executionThreadFindFirst,
                update: executionThreadUpdate,
            },
        } as never)

        const result = await service.resolve({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_2',
            triggerType: 'MANUAL_RESTART',
            goal: 'Continue task execution',
        })

        expect(executionThreadUpdate).toHaveBeenCalledWith({
            where: { id: 'thread_existing' },
            data: {
                currentRuntimeProfileId: 'profile_2',
            },
        })
        expect(result.id).toBe('thread_existing')
    })

    it('rejects tasks that are not in the requested workspace', async () => {
        const taskFindFirst = vi.fn().mockResolvedValue(null)
        const service = new PrismaExecutionThreadService({
            task: {
                findFirst: taskFindFirst,
            },
        } as never)

        await expect(
            service.resolve({
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Continue task execution',
            })
        ).rejects.toMatchObject({
            status: 404,
            message: '未找到对应的 Task，无法解析 ExecutionThread',
        })
        expect(taskFindFirst).toHaveBeenCalledWith({
            where: {
                id: 'task_1',
                workspaceId: 'workspace_1',
            },
            select: {
                workspaceId: true,
                projectId: true,
                targetRepositoryId: true,
            },
        })
    })
})
