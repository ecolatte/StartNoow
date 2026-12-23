import { beforeEach, describe, expect, it, vi } from 'vitest'

const findFirstMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: {
        projectStructureChangeSet: {
            findFirst: findFirstMock,
            create: createMock,
        },
    },
}))

import {
    createProjectStructureChangeSet,
    getLatestProjectStructureChangeSet,
} from '../prisma-project-structure-change-set-store'

describe('prisma-project-structure-change-set-store', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('creates an applied project structure change set', async () => {
        createMock.mockResolvedValue({
            id: 'change_set_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: 'blueprint_1',
            status: 'APPLIED',
            summary: '新增 1 个任务',
            changePayload: {
                operations: [{ entityType: 'TASK', action: 'CREATE', title: 'QA handoff' }],
            },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:00:00.000Z'),
            createdAt: new Date('2026-04-22T12:00:00.000Z'),
            updatedAt: new Date('2026-04-22T12:00:00.000Z'),
        })

        const record = await createProjectStructureChangeSet({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: 'blueprint_1',
            status: 'APPLIED',
            summary: '新增 1 个任务',
            changePayload: {
                operations: [{ entityType: 'TASK', action: 'CREATE', title: 'QA handoff' }],
            },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:00:00.000Z'),
        })

        expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                blueprintId: 'blueprint_1',
                status: 'APPLIED',
                summary: '新增 1 个任务',
                createdById: 'user_1',
            }),
        }))
        expect(record).toEqual(expect.objectContaining({
            id: 'change_set_1',
            projectId: 'project_1',
            status: 'APPLIED',
            summary: '新增 1 个任务',
        }))
    })

    it('returns the latest change set for a project', async () => {
        findFirstMock.mockResolvedValue({
            id: 'change_set_latest',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: 'blueprint_2',
            status: 'APPLIED',
            summary: '更新 1 个阶段',
            changePayload: {
                operations: [{ entityType: 'PHASE', action: 'UPDATE', title: 'Release' }],
            },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:10:00.000Z'),
            createdAt: new Date('2026-04-22T12:10:00.000Z'),
            updatedAt: new Date('2026-04-22T12:10:00.000Z'),
        })

        const record = await getLatestProjectStructureChangeSet('project_1')

        expect(findFirstMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { projectId: 'project_1' },
        }))
        expect(record).toEqual(expect.objectContaining({
            id: 'change_set_latest',
            summary: '更新 1 个阶段',
            status: 'APPLIED',
        }))
    })
})
