import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const recordTaskActivityMock = vi.hoisted(() => vi.fn())
const logProjectActivityMock = vi.hoisted(() => vi.fn())
const checkWorkspacePermissionMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const checkTaskPermissionMock = vi.hoisted(() => vi.fn())
const emitTaskCreatedMock = vi.hoisted(() => vi.fn())
const emitTaskUpdatedMock = vi.hoisted(() => vi.fn())
const emitTaskStatusChangedMock = vi.hoisted(() => vi.fn())
const emitTaskDeletedMock = vi.hoisted(() => vi.fn())
const emitTaskAssignedMock = vi.hoisted(() => vi.fn())
const trackTaskCreatedMock = vi.hoisted(() => vi.fn())
const trackTaskCompletedMock = vi.hoisted(() => vi.fn())
const trackTaskDeletedMock = vi.hoisted(() => vi.fn())
const getDailySchedulerMock = vi.hoisted(() => vi.fn())
const createMentionNotificationsMock = vi.hoisted(() => vi.fn())
const startTaskExecutionRunMock = vi.hoisted(() => vi.fn())
const ensureActiveExecutionReadyTaskPacketMock = vi.hoisted(() => vi.fn())
const refreshRhythmsForTasksMock = vi.hoisted(() => vi.fn())
const refreshDailyRhythmsForTaskChangesMock = vi.hoisted(() => vi.fn())
const evaluateProjectManagerInterventionsMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
    task: {
        aggregate: vi.fn(),
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
    },
    workspace: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
}))

const prismaMock = vi.hoisted(() => ({
    task: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
    },
    project: {
        findUnique: vi.fn(),
    },
    workspaceMember: {
        findUnique: vi.fn(),
    },
    aiEmployee: {
        findFirst: vi.fn(),
    },
    repository: {
        findFirst: vi.fn(),
    },
    notification: {
        create: vi.fn(),
    },
    $transaction: vi.fn(),
}))

vi.mock('@/auth', () => ({
    auth: authMock,
}))

vi.mock('next/cache', () => ({
    revalidatePath: revalidatePathMock,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

vi.mock('./../task-activity', () => ({
    recordTaskActivity: recordTaskActivityMock,
}))

vi.mock('./../project-activity', () => ({
    logProjectActivity: logProjectActivityMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkWorkspacePermission: checkWorkspacePermissionMock,
    checkProjectPermission: checkProjectPermissionMock,
    checkTaskPermission: checkTaskPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskCreated: emitTaskCreatedMock,
    emitTaskUpdated: emitTaskUpdatedMock,
    emitTaskStatusChanged: emitTaskStatusChangedMock,
    emitTaskDeleted: emitTaskDeletedMock,
    emitTaskAssigned: emitTaskAssignedMock,
}))

vi.mock('@/lib/ai/intelligence', () => ({
    trackTaskCreated: trackTaskCreatedMock,
    trackTaskCompleted: trackTaskCompletedMock,
    trackTaskDeleted: trackTaskDeletedMock,
    getDailyScheduler: getDailySchedulerMock,
}))

vi.mock('@/lib/mention-notifications', () => ({
    createMentionNotifications: createMentionNotificationsMock,
}))

vi.mock('../task-runtime', () => ({
    startTaskExecutionRun: startTaskExecutionRunMock,
}))

vi.mock('@/lib/ai/runtime/execution-ready-task-packet-service', () => ({
    ensureActiveExecutionReadyTaskPacket: ensureActiveExecutionReadyTaskPacketMock,
}))

vi.mock('@/app/actions/rhythm', () => ({
    refreshRhythmsForTasks: refreshRhythmsForTasksMock,
    refreshDailyRhythmsForTaskChanges: refreshDailyRhythmsForTaskChangesMock,
}))

vi.mock('@/lib/ai/project-manager/project-manager-intervention-service', () => ({
    evaluateProjectManagerInterventions: evaluateProjectManagerInterventionsMock,
}))

import { createTask, deleteTask, updateTask, updateTaskStatus } from '../task'

describe('task project manager triggers', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: { id: 'user_1', name: 'Alan' },
        })
        checkWorkspacePermissionMock.mockResolvedValue(true)
        checkProjectPermissionMock.mockResolvedValue(true)
        checkTaskPermissionMock.mockResolvedValue(true)
        prismaMock.aiEmployee.findFirst.mockResolvedValue(null)
        prismaMock.repository.findFirst.mockResolvedValue(null)
        prismaMock.notification.create.mockResolvedValue(undefined)
        prismaMock.$transaction.mockImplementation(async (callback: (tx: typeof txMock) => Promise<unknown>) => callback(txMock))

        txMock.task.aggregate.mockResolvedValue({
            _max: { number: 0 },
        })
        txMock.workspace.findUnique.mockResolvedValue({
            taskCounter: 0,
        })
        txMock.workspace.update.mockResolvedValue(undefined)
        txMock.task.create.mockImplementation(async ({ data }: {
            data: {
                title: string
                workspaceId: string
                projectId: string | null
                assigneeId: string | null
                assignedAiEmployeeId: string | null
                priority: string
                status: string
                startTime: Date | null
                endTime: Date | null
                dueDate: Date | null
            }
        }) => ({
            id: 'task_created',
            title: data.title,
            workspaceId: data.workspaceId,
            projectId: data.projectId,
            assigneeId: data.assigneeId,
            assignedAiEmployeeId: data.assignedAiEmployeeId,
            priority: data.priority,
            status: data.status,
            startTime: data.startTime,
            endTime: data.endTime,
            dueDate: data.dueDate,
            labels: [],
        }))
        txMock.task.findUnique.mockResolvedValue({
            subtasks: [],
        })
        txMock.task.update.mockImplementation(async ({ data }: {
            data: {
                projectId?: string | null
                status?: string
                startTime?: Date | null
                endTime?: Date | null
                dueDate?: Date | null
            }
        }) => ({
            id: 'task_1',
            title: 'Task 1',
            workspaceId: 'workspace_1',
            projectId: data.projectId ?? 'project_2',
            status: data.status ?? 'TODO',
            startTime: data.startTime ?? null,
            endTime: data.endTime ?? null,
            dueDate: data.dueDate ?? null,
            assigneeId: null,
            assignedAiEmployeeId: null,
        }))
        txMock.task.updateMany.mockResolvedValue({ count: 0 })

        recordTaskActivityMock.mockResolvedValue(undefined)
        logProjectActivityMock.mockResolvedValue(undefined)
        emitTaskCreatedMock.mockResolvedValue(undefined)
        emitTaskUpdatedMock.mockResolvedValue(undefined)
        emitTaskStatusChangedMock.mockResolvedValue(undefined)
        emitTaskDeletedMock.mockResolvedValue(undefined)
        emitTaskAssignedMock.mockResolvedValue(undefined)
        trackTaskCreatedMock.mockResolvedValue(undefined)
        trackTaskCompletedMock.mockResolvedValue(undefined)
        trackTaskDeletedMock.mockResolvedValue(undefined)
        getDailySchedulerMock.mockReturnValue({
            getSchedulingPreferences: vi.fn().mockResolvedValue({
                autoScheduleEnabled: false,
            }),
            scheduleTask: vi.fn(),
        })
        createMentionNotificationsMock.mockResolvedValue(undefined)
        startTaskExecutionRunMock.mockResolvedValue({
            success: true,
            run: {
                runId: 'run_1',
            },
        })
        ensureActiveExecutionReadyTaskPacketMock.mockResolvedValue({
            id: 'packet_1',
        })
        refreshRhythmsForTasksMock.mockResolvedValue(undefined)
        refreshDailyRhythmsForTaskChangesMock.mockResolvedValue(undefined)
        evaluateProjectManagerInterventionsMock.mockResolvedValue({
            created: [],
        })
    })

    it('triggers project manager evaluation after creating an overdue high-priority project task', async () => {
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
            workspaceId: 'workspace_1',
        })

        const result = await createTask({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            title: '修复线上阻塞问题',
            priority: 'HIGH',
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
        })

        expect(result).toEqual(expect.objectContaining({
            success: true,
        }))
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledTimes(1)
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'MANUAL',
        })
    })

    it('does not trigger project manager evaluation for inbox task creation', async () => {
        const result = await createTask({
            workspaceId: 'workspace_1',
            title: '个人待办',
            priority: 'HIGH',
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
        })

        expect(result).toEqual(expect.objectContaining({
            success: true,
        }))
        expect(evaluateProjectManagerInterventionsMock).not.toHaveBeenCalled()
    })

    it('re-evaluates the current project after priority and due date changes', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            assigneeId: null,
            assignedAiEmployeeId: null,
            creatorId: 'user_1',
            title: '修复支付回调',
            description: null,
            status: 'TODO',
            deletedAt: null,
            priority: 'MEDIUM',
            dueDate: new Date('2026-04-28T08:00:00.000Z'),
            startTime: null,
            endTime: null,
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            complexity: 3,
            risk: 2,
            timeCost: 3,
            isRecurrent: false,
            estimate: null,
            activities: [],
            assignees: [],
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.task.update.mockImplementation(async ({ data }: {
            data: {
                priority?: string
                dueDate?: Date | null
            }
        }) => ({
            id: 'task_1',
            title: '修复支付回调',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            status: 'TODO',
            startTime: null,
            endTime: null,
            dueDate: data.dueDate ?? new Date('2026-04-28T08:00:00.000Z'),
            assigneeId: null,
            assignedAiEmployeeId: null,
        }))

        const result = await updateTask('task_1', {
            priority: 'HIGH',
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
        })

        expect(result).toEqual(expect.objectContaining({
            success: true,
        }))
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledTimes(1)
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'MANUAL',
        })
    })

    it('re-evaluates the current project after a status change', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: null,
            title: '联调 API',
            priority: 'HIGH',
            createdAt: new Date('2026-04-18T08:00:00.000Z'),
            startTime: null,
            endTime: null,
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
            activities: [],
            assignees: [],
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.task.update.mockResolvedValue({
            id: 'task_1',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            status: 'DONE',
            startTime: null,
            endTime: null,
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
        })

        const result = await updateTaskStatus('task_1', 'DONE')

        expect(result).toEqual(expect.objectContaining({
            success: true,
        }))
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledTimes(1)
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'MANUAL',
        })
    })

    it('re-evaluates both original and target projects when moving a task across projects', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            assigneeId: null,
            assignedAiEmployeeId: null,
            creatorId: 'user_1',
            title: '重构部署脚本',
            description: null,
            status: 'TODO',
            deletedAt: null,
            priority: 'MEDIUM',
            dueDate: null,
            startTime: null,
            endTime: null,
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            complexity: 3,
            risk: 2,
            timeCost: 3,
            isRecurrent: false,
            estimate: null,
            activities: [],
            assignees: [],
        })
        prismaMock.project.findUnique
            .mockResolvedValueOnce({
                status: 'STARTED',
                deletedAt: null,
            })
            .mockResolvedValueOnce({
                status: 'STARTED',
                deletedAt: null,
            })
        txMock.task.update.mockResolvedValue({
            id: 'task_1',
            title: '重构部署脚本',
            workspaceId: 'workspace_1',
            projectId: 'project_2',
            status: 'TODO',
            startTime: null,
            endTime: null,
            dueDate: null,
            assigneeId: null,
            assignedAiEmployeeId: null,
        })

        const result = await updateTask('task_1', {
            projectId: 'project_2',
        })

        expect(result).toEqual(expect.objectContaining({
            success: true,
        }))
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledTimes(2)
        expect(evaluateProjectManagerInterventionsMock.mock.calls).toEqual([
            [{
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                triggerSource: 'MANUAL',
            }],
            [{
                workspaceId: 'workspace_1',
                projectId: 'project_2',
                triggerSource: 'MANUAL',
            }],
        ])
    })

    it('re-evaluates the original project after deleting a project task', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: null,
            deletedAt: null,
            title: '移除旧部署链路',
            startTime: null,
            endTime: null,
            dueDate: new Date('2026-04-20T08:00:00.000Z'),
            activities: [],
            assignees: [],
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.task.findMany.mockResolvedValue([
            {
                workspaceId: 'workspace_1',
                creatorId: 'user_1',
                assigneeId: null,
                status: 'TODO',
                startTime: null,
                endTime: null,
                dueDate: new Date('2026-04-20T08:00:00.000Z'),
                assignees: [],
                activities: [],
            },
        ])
        txMock.task.update.mockResolvedValue({
            id: 'task_1',
            projectId: 'project_1',
            status: 'TODO',
        })

        const result = await deleteTask('task_1')

        expect(result).toEqual({
            success: true,
            message: '任务已删除',
        })
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledTimes(1)
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'MANUAL',
        })
    })
})
