import { beforeEach, describe, expect, it, vi } from 'vitest'

const contextControlMocks = vi.hoisted(() => ({
    prisma: {
        document: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        task: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        taskComment: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        permissionRule: {
            findUnique: vi.fn(),
            findMany: vi.fn(),
        },
    },
    assertWorkspaceMatch: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
    checkDocumentPermission: vi.fn(),
    checkTaskPermission: vi.fn(),
    checkTaskCommentPermission: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: contextControlMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: contextControlMocks.assertWorkspaceMatch,
}))

vi.mock('../runtime-route-helpers', () => ({
    assertWorkspaceMembership: contextControlMocks.assertWorkspaceMembership,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkDocumentPermission: contextControlMocks.checkDocumentPermission,
    checkTaskPermission: contextControlMocks.checkTaskPermission,
    checkTaskCommentPermission: contextControlMocks.checkTaskCommentPermission,
}))

import {
    readContextResourceForLocalToken,
    readContextResourceForSessionUser,
    searchWorkspaceContextForSessionUser,
} from '../runtime-context-control-service'

const claims = {
    tokenId: 'token_1',
    workspaceId: 'workspace_1',
    userId: 'user_1',
    employeeId: 'employee_1',
    scopes: [],
    expiresAt: new Date('2026-05-01T00:00:00.000Z'),
}

describe('runtime context control service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('reads a document resource for local token callers', async () => {
        contextControlMocks.prisma.document.findFirst.mockResolvedValue({
            id: 'doc_1',
            title: 'OpenAPI Spec',
            markdown: '# Users API\n\nList users endpoint.',
            content: null,
            tags: ['api'],
            docType: 'GENERAL',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            authorId: 'user_2',
            updatedAt: new Date('2026-04-26T05:00:00.000Z'),
        })

        const response = await readContextResourceForLocalToken(claims, {
            workspaceId: 'workspace_1',
            resourceType: 'DOCUMENT',
            resourceId: 'doc_1',
            mode: 'FULL',
        })

        expect(contextControlMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(response).toEqual({
            resourceType: 'DOCUMENT',
            resourceId: 'doc_1',
            title: 'OpenAPI Spec',
            summary: '# Users API List users endpoint.',
            content: '# Users API List users endpoint.',
            structuredPayload: {
                docType: 'GENERAL',
                tags: ['api'],
                projectId: 'project_1',
                authorId: 'user_2',
                source: undefined,
            },
            version: '2026-04-26T05:00:00.000Z',
        })
    })

    it('checks task permissions before reading task resources for session users', async () => {
        contextControlMocks.prisma.task.findFirst
            .mockResolvedValueOnce({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                creatorId: 'user_2',
                assigneeId: 'user_3',
                assignees: [{ userId: 'user_4' }],
            })
            .mockResolvedValueOnce({
                id: 'task_1',
                title: 'Fix runtime bug',
                description: '<p>Need to fix the runtime bug.</p>',
                status: 'TODO',
                priority: 'HIGH',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                creatorId: 'user_2',
                assigneeId: 'user_3',
                executionSummary: 'blocked on schema mismatch',
                executionState: 'BLOCKED',
                executionBlockerCode: 'SCHEMA',
                latestOutcomeStatus: 'BLOCKED_USER_INPUT',
                targetRepositoryId: 'repo_1',
                updatedAt: new Date('2026-04-26T05:10:00.000Z'),
                assignees: [{ userId: 'user_4' }],
            })
        contextControlMocks.checkTaskPermission.mockResolvedValue(true)

        const response = await readContextResourceForSessionUser('user_1', {
            workspaceId: 'workspace_1',
            resourceType: 'TASK',
            resourceId: 'task_1',
            mode: 'SUMMARY',
        })

        expect(contextControlMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(contextControlMocks.checkTaskPermission).toHaveBeenCalledWith('user_1', {
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_2',
            assigneeId: 'user_3',
            assignees: [{ userId: 'user_4' }],
        }, 'READ')
        expect(response.resourceType).toBe('TASK')
        expect(response.summary).toBe('blocked on schema mismatch')
        expect(response.content).toBeNull()
    })

    it('searches and filters context resources through session permissions', async () => {
        contextControlMocks.prisma.document.findMany.mockResolvedValue([
            {
                id: 'doc_1',
                title: 'Users API',
                markdown: 'List users endpoint',
                tags: ['api'],
                projectId: 'project_1',
                authorId: 'user_2',
                updatedAt: new Date('2026-04-26T05:20:00.000Z'),
            },
        ])
        contextControlMocks.prisma.task.findMany.mockResolvedValue([
            {
                id: 'task_1',
                title: 'Fix users api error',
                description: '<p>Update schema.</p>',
                executionSummary: null,
                updatedAt: new Date('2026-04-26T05:21:00.000Z'),
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                creatorId: 'user_2',
                assigneeId: 'user_3',
                assignees: [],
            },
        ])
        contextControlMocks.prisma.taskComment.findMany.mockResolvedValue([])
        contextControlMocks.prisma.permissionRule.findMany.mockResolvedValue([])
        contextControlMocks.checkDocumentPermission.mockResolvedValue(true)
        contextControlMocks.checkTaskPermission.mockResolvedValue(false)

        const response = await searchWorkspaceContextForSessionUser('user_1', {
            workspaceId: 'workspace_1',
            query: 'users',
            resourceTypes: ['DOCUMENT', 'TASK'],
            limit: 10,
        })

        expect(contextControlMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(contextControlMocks.checkDocumentPermission).toHaveBeenCalledTimes(1)
        expect(contextControlMocks.checkTaskPermission).toHaveBeenCalledTimes(1)
        expect(response).toEqual({
            items: [
                {
                    resourceType: 'DOCUMENT',
                    resourceId: 'doc_1',
                    title: 'Users API',
                    snippet: 'Users API List users endpoint api',
                    score: 105,
                    version: '2026-04-26T05:20:00.000Z',
                },
            ],
        })
    })
})
