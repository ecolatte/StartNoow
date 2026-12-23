import { beforeEach, describe, expect, it, vi } from 'vitest'

const findFirstMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: {
        projectBlueprint: {
            findFirst: findFirstMock,
            create: createMock,
        },
    },
}))

import { createProjectBlueprintSnapshot, getLatestProjectBlueprint } from '../prisma-project-blueprint-store'

describe('prisma-project-blueprint-store', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('creates an applied blueprint snapshot with the next project-scoped version', async () => {
        findFirstMock.mockResolvedValue({ version: 2 })
        createMock.mockResolvedValue({
            id: 'blueprint_3',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            status: 'APPLIED',
            version: 3,
            summary: 'StartNoow Runtime · 2 个阶段 · 4 个任务',
            payload: {
                name: 'StartNoow Runtime',
                phases: [],
            },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:00:00.000Z'),
            createdAt: new Date('2026-04-22T12:00:00.000Z'),
            updatedAt: new Date('2026-04-22T12:00:00.000Z'),
        })

        const snapshot = await createProjectBlueprintSnapshot({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            status: 'APPLIED',
            summary: 'StartNoow Runtime · 2 个阶段 · 4 个任务',
            payload: {
                name: 'StartNoow Runtime',
                phases: [],
            },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:00:00.000Z'),
        })

        expect(findFirstMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { projectId: 'project_1' },
        }))
        expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                status: 'APPLIED',
                version: 3,
                createdById: 'user_1',
            }),
        }))
        expect(snapshot).toEqual(expect.objectContaining({
            id: 'blueprint_3',
            projectId: 'project_1',
            status: 'APPLIED',
            version: 3,
        }))
    })

    it('returns the latest blueprint snapshot for a project', async () => {
        findFirstMock.mockResolvedValue({
            id: 'blueprint_latest',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            status: 'APPLIED',
            version: 4,
            summary: 'latest snapshot',
            payload: { name: 'Runtime' },
            createdById: 'user_1',
            appliedAt: new Date('2026-04-22T12:00:00.000Z'),
            createdAt: new Date('2026-04-22T12:00:00.000Z'),
            updatedAt: new Date('2026-04-22T12:30:00.000Z'),
        })

        const snapshot = await getLatestProjectBlueprint({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
        })

        expect(findFirstMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { projectId: 'project_1' },
        }))
        expect(snapshot).toEqual(expect.objectContaining({
            id: 'blueprint_latest',
            version: 4,
            summary: 'latest snapshot',
        }))
    })
})
