import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  workspace: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  project: {
    findMany: vi.fn(),
  },
  task: {
    findMany: vi.fn(),
  },
}))

vi.mock('@/auth', () => ({
  auth: authMock,
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

import { getDashboardData, getFilteredTasks } from '../dashboard'

describe('getFilteredTasks', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    authMock.mockResolvedValue({
      user: { id: 'user_1' },
    })

    prismaMock.workspace.findMany.mockResolvedValue([
      { id: 'workspace_1' },
    ])
    prismaMock.workspace.findFirst.mockResolvedValue({ id: 'workspace_1' })

    prismaMock.project.findMany.mockResolvedValue([])
    prismaMock.task.findMany.mockResolvedValue([])
  })

  it('includes multi-assignee tasks in assigned tab query', async () => {
    await getFilteredTasks(undefined, 'workspace_1', 'assigned')

    expect(prismaMock.task.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              workspaceId: { in: ['workspace_1'] },
              OR: [
                { assigneeId: 'user_1' },
                { assignees: { some: { userId: 'user_1' } } },
              ],
            }),
          ]),
        }),
      })
    )
  })

  it('includes multi-assignee inbox tasks in inbox tab query', async () => {
    await getFilteredTasks(undefined, 'workspace_1', 'inbox')

    expect(prismaMock.task.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              projectId: null,
              workspaceId: { in: ['workspace_1'] },
              OR: [
                {
                  OR: [
                    { assigneeId: 'user_1' },
                    { assignees: { some: { userId: 'user_1' } } },
                  ],
                },
                { creatorId: 'user_1' },
              ],
            }),
          ]),
        }),
      })
    )
  })
})

describe('工作台数据隔离', () => {
  it.each([null, { user: { id: 'new-user' } }])('没有可访问空间时返回空工作台 %j', async (session) => {
    vi.clearAllMocks()
    authMock.mockResolvedValue(session)
    prismaMock.workspace.findFirst.mockResolvedValue(null)
    expect(await getDashboardData()).toEqual({ user: null, workspaceId: null, tasks: [], docs: [] })
    expect(prismaMock.workspace.findFirst).toHaveBeenCalledTimes(session ? 1 : 0)
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })
})
