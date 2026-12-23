import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const checkUpdateCommentPermissionMock = vi.hoisted(() => vi.fn())
const emitProjectUpdatePostedMock = vi.hoisted(() => vi.fn())
const emitProjectUpdateCommentAddedMock = vi.hoisted(() => vi.fn())
const emitProjectUpdatedMock = vi.hoisted(() => vi.fn())
const createMentionNotificationsMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
    project: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    projectUpdate: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    projectUpdateComment: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    aiEmployee: {
        findFirst: vi.fn(),
    },
    projectActivity: {
        create: vi.fn(),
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

vi.mock('@/lib/permissions/permission', () => ({
    checkProjectPermission: checkProjectPermissionMock,
    checkUpdateCommentPermission: checkUpdateCommentPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitProjectUpdatePosted: emitProjectUpdatePostedMock,
    emitProjectUpdateCommentAdded: emitProjectUpdateCommentAddedMock,
    emitProjectUpdated: emitProjectUpdatedMock,
}))

vi.mock('@/lib/mention-notifications', () => ({
    createMentionNotifications: createMentionNotificationsMock,
}))

import {
    createProjectUpdate,
    createProjectUpdateComment,
    updateProjectUpdate,
    updateProjectUpdateComment,
} from '../project-update'

describe('project update ai intervention', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: {
                id: 'user_1',
                name: 'Alan',
            },
        })

        checkProjectPermissionMock.mockResolvedValue(true)
        checkUpdateCommentPermissionMock.mockResolvedValue(true)
        emitProjectUpdatePostedMock.mockResolvedValue(undefined)
        emitProjectUpdateCommentAddedMock.mockResolvedValue(undefined)
        emitProjectUpdatedMock.mockResolvedValue(undefined)
        createMentionNotificationsMock.mockResolvedValue(undefined)
        prismaMock.project.findUnique.mockResolvedValue({
            id: 'project_1',
            name: 'Apollo',
            workspaceId: 'workspace_1',
            status: 'STARTED',
            _count: {
                updates: 1,
            },
        })
        prismaMock.project.update.mockResolvedValue({
            id: 'project_1',
        })
        prismaMock.projectUpdate.create.mockResolvedValue({
            id: 'update_1',
            projectId: 'project_1',
            authorId: 'user_1',
            health: 'ON_TRACK',
            content: '<p>请 <span class="mention" data-mention="" data-id="ai_pm" data-label="项目经理" data-type="agent">项目经理</span> 输出推进建议</p>',
        })
        prismaMock.projectUpdate.findUnique.mockResolvedValue({
            id: 'update_1',
            authorId: 'user_1',
            projectId: 'project_1',
            content: '<p>旧内容</p>',
            project: {
                name: 'Apollo',
                workspaceId: 'workspace_1',
            },
        })
        prismaMock.projectUpdate.update.mockResolvedValue({
            id: 'update_1',
            projectId: 'project_1',
            authorId: 'user_1',
            health: 'AT_RISK',
            content: '<p>请 <span class="mention" data-mention="" data-id="ai_ops" data-label="运营专员" data-type="agent">运营专员</span> 补充对外说明</p>',
        })
        prismaMock.projectActivity.create.mockResolvedValue({
            id: 'activity_1',
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_pm',
            name: '项目经理',
            roleTitle: '项目经理',
            code: 'ai_pm',
        })
    })

    it('records ai intervention and returns a prompt when creating a project update', async () => {
        const result = await createProjectUpdate({
            projectId: 'project_1',
            health: 'ON_TRACK',
            content: '<p>请 <span class="mention" data-mention="" data-id="ai_pm" data-label="项目经理" data-type="agent">项目经理</span> 输出推进建议</p>',
        })

        expect(prismaMock.projectActivity.create).toHaveBeenNthCalledWith(1, {
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'UPDATED',
                field: 'update',
                newValue: 'ON_TRACK',
            },
        })
        expect(prismaMock.projectActivity.create).toHaveBeenNthCalledWith(2, {
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'AI_INTERVENTION_REQUESTED',
                field: 'projectUpdate',
                newValue: '项目经理',
                metadata: {
                    source: 'project_update',
                    updateId: 'update_1',
                    aiEmployeeId: 'ai_pm',
                    aiEmployeeName: '项目经理',
                },
            },
        })
        expect(emitProjectUpdatedMock).toHaveBeenCalledWith(
            'project_1',
            'user_1',
            'Alan',
            ['aiInterventionRequested']
        )
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toEqual({
            triggered: true,
            aiEmployeeId: 'ai_pm',
            aiEmployeeName: '项目经理',
            prompt: expect.stringContaining('请以“项目经理”的岗位职责介入当前项目。'),
        })
        expect(result.aiIntervention?.prompt).toContain('项目更新内容：请 项目经理 输出推进建议')
    })

    it('only triggers intervention for newly added ai mentions when updating a project update', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_ops',
            name: '运营专员',
            roleTitle: '运营专员',
            code: 'ai_ops',
        })

        const result = await updateProjectUpdate('update_1', {
            health: 'AT_RISK',
            content: '<p>旧内容，并请 <span class="mention" data-mention="" data-id="ai_ops" data-label="运营专员" data-type="agent">运营专员</span> 补充对外说明</p>',
        })

        expect(prismaMock.projectActivity.create).toHaveBeenCalledWith({
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'AI_INTERVENTION_REQUESTED',
                field: 'projectUpdate',
                newValue: '运营专员',
                metadata: {
                    source: 'project_update',
                    updateId: 'update_1',
                    aiEmployeeId: 'ai_ops',
                    aiEmployeeName: '运营专员',
                },
            },
        })
        expect(emitProjectUpdatedMock).toHaveBeenCalledWith(
            'project_1',
            'user_1',
            'Alan',
            ['aiInterventionRequested']
        )
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toEqual({
            triggered: true,
            aiEmployeeId: 'ai_ops',
            aiEmployeeName: '运营专员',
            prompt: expect.stringContaining('请以“运营专员”的岗位职责介入当前项目。'),
        })
    })

    it('records ai intervention and returns a prompt when adding a project update comment', async () => {
        prismaMock.projectUpdateComment.create.mockResolvedValue({
            id: 'comment_1',
            content: '<p>请 <span class="mention" data-mention="" data-id="ai_pm" data-label="项目经理" data-type="agent">项目经理</span> 跟进当前风险</p>',
            createdAt: new Date('2026-04-22T04:00:00.000Z'),
            author: {
                id: 'user_1',
                name: 'Alan',
                avatarUrl: null,
            },
            update: {
                projectId: 'project_1',
                project: {
                    name: 'Apollo',
                    workspaceId: 'workspace_1',
                },
            },
        })

        const result = await createProjectUpdateComment(
            'update_1',
            '<p>请 <span class="mention" data-mention="" data-id="ai_pm" data-label="项目经理" data-type="agent">项目经理</span> 跟进当前风险</p>'
        )

        expect(prismaMock.projectActivity.create).toHaveBeenCalledWith({
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'AI_INTERVENTION_REQUESTED',
                field: 'projectUpdateComment',
                newValue: '项目经理',
                metadata: {
                    source: 'project_update_comment',
                    updateId: 'update_1',
                    commentId: 'comment_1',
                    aiEmployeeId: 'ai_pm',
                    aiEmployeeName: '项目经理',
                },
            },
        })
        expect(emitProjectUpdatedMock).toHaveBeenCalledWith(
            'project_1',
            'user_1',
            'Alan',
            ['aiInterventionRequested']
        )
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toEqual({
            triggered: true,
            aiEmployeeId: 'ai_pm',
            aiEmployeeName: '项目经理',
            prompt: expect.stringContaining('请以“项目经理”的岗位职责介入当前项目。'),
        })
        expect(result.aiIntervention?.prompt).toContain('项目：Apollo')
        expect(result.aiIntervention?.prompt).toContain('评论内容：请 项目经理 跟进当前风险')
    })

    it('only triggers intervention for newly added ai mentions when updating a project update comment', async () => {
        prismaMock.projectUpdateComment.findUnique.mockResolvedValue({
            id: 'comment_1',
            updateId: 'update_1',
            authorId: 'user_1',
            content: '<p>已有说明</p>',
            update: {
                projectId: 'project_1',
                project: {
                    name: 'Apollo',
                    workspaceId: 'workspace_1',
                },
            },
        })
        prismaMock.projectUpdateComment.update.mockResolvedValue({
            id: 'comment_1',
            content: '<p>已有说明，并请 <span class="mention" data-mention="" data-id="ai_ops" data-label="运营专员" data-type="agent">运营专员</span> 补充</p>',
            createdAt: new Date('2026-04-22T04:00:00.000Z'),
            author: {
                id: 'user_1',
                name: 'Alan',
                avatarUrl: null,
            },
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_ops',
            name: '运营专员',
            roleTitle: '运营专员',
            code: 'ai_ops',
        })

        const result = await updateProjectUpdateComment(
            'comment_1',
            '<p>已有说明，并请 <span class="mention" data-mention="" data-id="ai_ops" data-label="运营专员" data-type="agent">运营专员</span> 补充</p>'
        )

        expect(prismaMock.projectActivity.create).toHaveBeenCalledWith({
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'AI_INTERVENTION_REQUESTED',
                field: 'projectUpdateComment',
                newValue: '运营专员',
                metadata: {
                    source: 'project_update_comment',
                    updateId: 'update_1',
                    commentId: 'comment_1',
                    aiEmployeeId: 'ai_ops',
                    aiEmployeeName: '运营专员',
                },
            },
        })
        expect(emitProjectUpdatedMock).toHaveBeenCalledWith(
            'project_1',
            'user_1',
            'Alan',
            ['aiInterventionRequested']
        )
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toEqual({
            triggered: true,
            aiEmployeeId: 'ai_ops',
            aiEmployeeName: '运营专员',
            prompt: expect.stringContaining('请以“运营专员”的岗位职责介入当前项目。'),
        })
    })
})
