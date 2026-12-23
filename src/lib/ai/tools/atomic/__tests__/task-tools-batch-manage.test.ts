import { beforeEach, describe, expect, it, vi } from 'vitest'

const createTaskWithUserIdMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  project: {
    findFirst: vi.fn(),
  },
  projectPhase: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
}))

vi.mock('@/app/actions/task', () => ({
  createTaskWithUserId: createTaskWithUserIdMock,
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  getTask: vi.fn(),
}))

vi.mock('@/app/actions/ai-engineering-task-proposal', () => ({
  confirmAiEngineeringTaskProposal: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/lib/ai/intelligence', () => ({
  getSmartScheduler: vi.fn(),
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
  checkProjectPermission: vi.fn(),
}))

import { batchManageTasks } from '../task-tools'

describe('batchManageTasks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.project.findFirst.mockResolvedValue({
      startDate: new Date('2026-03-10T00:00:00.000Z'),
      endDate: new Date('2026-03-20T00:00:00.000Z'),
    })
    prismaMock.projectPhase.findFirst.mockResolvedValue(null)
    prismaMock.projectPhase.findMany.mockResolvedValue([])
    createTaskWithUserIdMock
      .mockResolvedValueOnce({
        success: true,
        task: { id: 'task_1' },
      })
      .mockResolvedValueOnce({
        success: true,
        task: { id: 'task_2' },
      })
  })

  it('auto-fills start/end time in project-manager context when missing', async () => {
    createTaskWithUserIdMock.mockReset()
    createTaskWithUserIdMock
      .mockResolvedValueOnce({
        success: true,
        task: { id: 'task_1' },
      })
      .mockResolvedValueOnce({
        success: true,
        task: { id: 'task_2' },
      })

    const result = await batchManageTasks.execute(
      {
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        operations: [
          { action: 'create', title: '任务 A' },
          { action: 'create', title: '任务 B' },
        ],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          activeRoleId: 'project-manager',
        },
      }
    )

    expect(result.success).toBe(true)

    const firstCallInput = createTaskWithUserIdMock.mock.calls[0][0]
    const secondCallInput = createTaskWithUserIdMock.mock.calls[1][0]

    expect(firstCallInput.startTime).toBeInstanceOf(Date)
    expect(firstCallInput.endTime).toBeInstanceOf(Date)
    expect(secondCallInput.startTime).toBeInstanceOf(Date)
    expect(secondCallInput.endTime).toBeInstanceOf(Date)
    expect(result).toMatchObject({
      success: true,
      data: {
        summary: {
          autoScheduled: 2,
        },
      },
    })
  })

  it('does not auto-fill start/end outside project-manager context', async () => {
    createTaskWithUserIdMock.mockReset()
    createTaskWithUserIdMock.mockResolvedValue({
      success: true,
      task: { id: 'task_1' },
    })

    const result = await batchManageTasks.execute(
      {
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        operations: [
          { action: 'create', title: '任务 A' },
        ],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {},
      }
    )

    expect(result.success).toBe(true)
    const createInput = createTaskWithUserIdMock.mock.calls[0][0]
    expect(createInput.startTime).toBeUndefined()
    expect(createInput.endTime).toBeUndefined()
    expect(result).toMatchObject({
      success: true,
      data: {
        summary: {
          autoScheduled: 0,
        },
      },
    })
  })

  it('returns validation failure when provided startTime cannot be parsed', async () => {
    createTaskWithUserIdMock.mockReset()

    const result = await batchManageTasks.execute(
      {
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        operations: [
          { action: 'create', title: '任务 A', startTime: 'not-a-valid-time' },
        ],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          activeRoleId: 'project-manager',
        },
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('部分失败')
    expect(createTaskWithUserIdMock).not.toHaveBeenCalled()
  })

  it('resolves a spoken phase name with 阶段 suffix for batch-created project tasks', async () => {
    createTaskWithUserIdMock.mockReset()
    createTaskWithUserIdMock.mockResolvedValue({
      success: true,
      task: { id: 'task_1' },
    })
    prismaMock.projectPhase.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'phase_design',
        name: '需求分析与设计',
      })

    const result = await batchManageTasks.execute(
      {
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        operations: [
          { action: 'create', title: '数据分析', phaseName: '需求分析与设计阶段' },
        ],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {},
      }
    )

    expect(result.success).toBe(true)
    expect(createTaskWithUserIdMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '数据分析',
        projectId: 'project_1',
        phaseId: 'phase_design',
      }),
      'user_1'
    )
  })
})
