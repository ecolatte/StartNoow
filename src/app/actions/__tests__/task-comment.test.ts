import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const recordTaskActivityMock = vi.hoisted(() => vi.fn())
const checkTaskCommentPermissionMock = vi.hoisted(() => vi.fn())
const emitTaskCommentAddedMock = vi.hoisted(() => vi.fn())
const emitTaskUpdatedMock = vi.hoisted(() => vi.fn())
const createMentionNotificationsMock = vi.hoisted(() => vi.fn())
const updateTaskExecutionConfigMock = vi.hoisted(() => vi.fn())
const startTaskExecutionRunMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
    task: {
        findUnique: vi.fn(),
    },
    taskComment: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        findMany: vi.fn(),
    },
    aiEmployee: {
        findFirst: vi.fn(),
    },
    user: {
        findMany: vi.fn(),
    },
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

vi.mock('../task-activity', () => ({
    recordTaskActivity: recordTaskActivityMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkTaskCommentPermission: checkTaskCommentPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskCommentAdded: emitTaskCommentAddedMock,
    emitTaskUpdated: emitTaskUpdatedMock,
}))

vi.mock('@/lib/mention-notifications', () => ({
    createMentionNotifications: createMentionNotificationsMock,
}))

vi.mock('../task-runtime', () => ({
    updateTaskExecutionConfig: updateTaskExecutionConfigMock,
    startTaskExecutionRun: startTaskExecutionRunMock,
}))

import { addTaskComment, updateTaskComment } from '../task-comment'

describe('task comment ai intervention', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: {
                id: 'user_1',
                name: 'Alan',
            },
        })

        checkTaskCommentPermissionMock.mockResolvedValue(true)
        emitTaskCommentAddedMock.mockResolvedValue(undefined)
        emitTaskUpdatedMock.mockResolvedValue(undefined)
        createMentionNotificationsMock.mockResolvedValue(undefined)
        updateTaskExecutionConfigMock.mockResolvedValue({
            success: true,
            config: {},
        })
        startTaskExecutionRunMock.mockResolvedValue({
            success: true,
            run: {
                runId: 'run_1',
            },
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_pm',
            name: '项目经理',
            roleTitle: '项目经理',
            code: 'ai_pm',
        })
    })

    it('switches task execution to the mentioned ai member and starts a run when adding a comment', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            title: '梳理项目计划',
            creatorId: 'user_1',
            assigneeId: 'user_2',
            assignedAiEmployeeId: null,
            permissionPreset: 'CONSERVATIVE',
            assignees: [{ userId: 'user_2' }],
        })
        prismaMock.taskComment.create.mockResolvedValue({
            id: 'comment_1',
            taskId: 'task_1',
            authorId: 'user_1',
            content: '请 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 介入这个任务',
        })

        const result = await addTaskComment(
            'task_1',
            '请 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 介入这个任务'
        )

        expect(updateTaskExecutionConfigMock).toHaveBeenCalledWith('task_1', {
            assignedAiEmployeeId: 'ai_pm',
            runtimeProfileOverrideId: null,
            permissionPreset: 'CONSERVATIVE',
        })
        expect(startTaskExecutionRunMock).toHaveBeenCalledWith('task_1', {
            triggerType: 'TASK_COMMENT',
            generationReason: 'TASK_COMMENT_INTERVENTION',
            reason: 'AI_INTERVENTION_REQUESTED',
        })
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(1, 'task_1', ACTIVITY_ACTIONS.COMMENT_ADDED)
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(
            2,
            'task_1',
            ACTIVITY_ACTIONS.AI_INTERVENTION_REQUESTED,
            'comment-mention',
            null,
            '项目经理'
        )
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_1',
            'project_1',
            'workspace_1',
            'user_1',
            'Alan',
            ['assignedAiEmployeeId', 'aiInterventionRequested']
        )
        expect(result).toEqual({
            success: true,
            comment: {
                id: 'comment_1',
                taskId: 'task_1',
                authorId: 'user_1',
                content: '请 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 介入这个任务',
            },
            aiIntervention: {
                triggered: true,
                aiEmployeeId: 'ai_pm',
                aiEmployeeName: '项目经理',
                switchedAiEmployee: true,
            },
        })
    })

    it('only triggers intervention for newly added ai mentions when updating a comment', async () => {
        prismaMock.taskComment.findUnique.mockResolvedValue({
            taskId: 'task_1',
            authorId: 'user_1',
            content: '已有 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%AE%E7%90%86) 关注',
            task: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                title: '梳理项目计划',
                creatorId: 'user_1',
                assigneeId: 'user_2',
                assignedAiEmployeeId: 'ai_pm',
                permissionPreset: 'CONSERVATIVE',
                assignees: [{ userId: 'user_2' }],
            },
        })
        prismaMock.taskComment.update.mockResolvedValue({
            id: 'comment_1',
            content: '已有 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 关注，并请 [运营专员](mention://agent/ai_ops/%E8%BF%90%E8%90%A5%E4%B8%93%E5%91%98) 一起补充',
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_ops',
            name: '运营专员',
            roleTitle: '运营专员',
            code: 'ai_ops',
        })

        const result = await updateTaskComment(
            'comment_1',
            '已有 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 关注，并请 [运营专员](mention://agent/ai_ops/%E8%BF%90%E8%90%A5%E4%B8%93%E5%91%98) 一起补充'
        )

        expect(updateTaskExecutionConfigMock).toHaveBeenCalledWith('task_1', {
            assignedAiEmployeeId: 'ai_ops',
            runtimeProfileOverrideId: null,
            permissionPreset: 'CONSERVATIVE',
        })
        expect(startTaskExecutionRunMock).toHaveBeenCalledWith('task_1', {
            triggerType: 'TASK_COMMENT',
            generationReason: 'TASK_COMMENT_INTERVENTION',
            reason: 'AI_INTERVENTION_REQUESTED',
        })
        expect(recordTaskActivityMock).toHaveBeenCalledWith(
            'task_1',
            ACTIVITY_ACTIONS.AI_INTERVENTION_REQUESTED,
            'comment-mention',
            null,
            '运营专员'
        )
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_1',
            'project_1',
            'workspace_1',
            'user_1',
            'Alan',
            ['assignedAiEmployeeId', 'aiInterventionRequested']
        )
        expect(result).toEqual({
            success: true,
            comment: {
                id: 'comment_1',
                content: '已有 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 关注，并请 [运营专员](mention://agent/ai_ops/%E8%BF%90%E8%90%A5%E4%B8%93%E5%91%98) 一起补充',
            },
            aiIntervention: {
                triggered: true,
                aiEmployeeId: 'ai_ops',
                aiEmployeeName: '运营专员',
                switchedAiEmployee: true,
            },
        })
    })
})
