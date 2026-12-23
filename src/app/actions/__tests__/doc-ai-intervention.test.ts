import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const indexDocumentMock = vi.hoisted(() => vi.fn())
const getOrCreatePersonalWorkspaceMock = vi.hoisted(() => vi.fn())
const checkWorkspacePermissionMock = vi.hoisted(() => vi.fn())
const checkDocumentPermissionMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const emitDocCreatedMock = vi.hoisted(() => vi.fn())
const emitDocUpdatedMock = vi.hoisted(() => vi.fn())
const assertDocumentEditLockOwnerMock = vi.hoisted(() => vi.fn())
const createMentionNotificationsMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
    document: {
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
    unstable_noStore: vi.fn(),
}))

vi.mock('../vector', () => ({
    indexDocument: indexDocumentMock,
}))

vi.mock('../workspace', () => ({
    getOrCreatePersonalWorkspace: getOrCreatePersonalWorkspaceMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkWorkspacePermission: checkWorkspacePermissionMock,
    checkDocumentPermission: checkDocumentPermissionMock,
    checkProjectPermission: checkProjectPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitDocCreated: emitDocCreatedMock,
    emitDocUpdated: emitDocUpdatedMock,
}))

vi.mock('@/lib/documents/edit-lock', () => ({
    assertDocumentEditLockOwner: assertDocumentEditLockOwnerMock,
}))

vi.mock('@/lib/mention-notifications', () => ({
    createMentionNotifications: createMentionNotificationsMock,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { updateDoc } from '../doc'

describe('document ai intervention', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: {
                id: 'user_1',
                name: 'Alan',
            },
        })

        indexDocumentMock.mockResolvedValue(undefined)
        getOrCreatePersonalWorkspaceMock.mockResolvedValue({ success: true, workspaceId: 'workspace_1' })
        checkWorkspacePermissionMock.mockResolvedValue(true)
        checkDocumentPermissionMock.mockResolvedValue(true)
        checkProjectPermissionMock.mockResolvedValue(true)
        emitDocCreatedMock.mockResolvedValue(undefined)
        emitDocUpdatedMock.mockResolvedValue(undefined)
        assertDocumentEditLockOwnerMock.mockResolvedValue(undefined)
        createMentionNotificationsMock.mockResolvedValue(undefined)
        prismaMock.projectActivity.create.mockResolvedValue({ id: 'activity_1' })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'ai_pm',
            name: '项目经理',
            roleTitle: '项目经理',
            code: 'ai_pm',
        })
        prismaMock.document.findUnique.mockResolvedValue({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            authorId: 'user_1',
            deletedAt: null,
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [{ type: 'text', text: '旧内容' }],
                    },
                ],
            },
            title: '产品方案',
            project: {
                name: 'Apollo',
            },
        })
        prismaMock.document.update.mockResolvedValue({
            id: 'doc_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            authorId: 'user_1',
            title: '产品方案',
        })
    })

    it('returns aiIntervention when a new ai member mention is added to document content', async () => {
        const result = await updateDoc('doc_1', {
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            { type: 'text', text: '请 ' },
                            {
                                type: 'mention',
                                attrs: {
                                    id: 'ai_pm',
                                    type: 'agent',
                                    label: '项目经理',
                                },
                            },
                            { type: 'text', text: ' 补充里程碑规划' },
                        ],
                    },
                ],
            },
        })

        expect(prismaMock.projectActivity.create).toHaveBeenCalledWith({
            data: {
                projectId: 'project_1',
                userId: 'user_1',
                action: 'AI_INTERVENTION_REQUESTED',
                field: 'document',
                newValue: '项目经理',
                metadata: {
                    source: 'document',
                    docId: 'doc_1',
                    docTitle: '产品方案',
                    aiEmployeeId: 'ai_pm',
                    aiEmployeeName: '项目经理',
                },
            },
        })
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toEqual({
            triggered: true,
            aiEmployeeId: 'ai_pm',
            aiEmployeeName: '项目经理',
            prompt: expect.stringContaining('请以“项目经理”的岗位职责介入当前文档协作。'),
        })
        expect(result.aiIntervention?.prompt).toContain('文档：产品方案')
        expect(result.aiIntervention?.prompt).toContain('所属项目：Apollo')
    })

    it('does not trigger aiIntervention when there is no newly added ai member mention', async () => {
        prismaMock.document.findUnique.mockResolvedValue({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            authorId: 'user_1',
            deletedAt: null,
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            {
                                type: 'mention',
                                attrs: {
                                    id: 'ai_pm',
                                    type: 'agent',
                                    label: '项目经理',
                                },
                            },
                            { type: 'text', text: ' 旧内容' },
                        ],
                    },
                ],
            },
            title: '产品方案',
            project: {
                name: 'Apollo',
            },
        })

        const result = await updateDoc('doc_1', {
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [
                            {
                                type: 'mention',
                                attrs: {
                                    id: 'ai_pm',
                                    type: 'agent',
                                    label: '项目经理',
                                },
                            },
                            { type: 'text', text: ' 旧内容，继续补充正文' },
                        ],
                    },
                ],
            },
        })

        expect(prismaMock.projectActivity.create).not.toHaveBeenCalled()
        expect(result.success).toBe(true)
        expect(result.aiIntervention).toBeNull()
    })
})
