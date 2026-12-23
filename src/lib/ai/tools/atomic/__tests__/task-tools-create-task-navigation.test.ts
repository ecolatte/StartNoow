import { beforeEach, describe, expect, it, vi } from 'vitest'

const createTaskWithUserIdMock = vi.hoisted(() => vi.fn())
const getSmartSchedulerMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  task: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
  },
  workspace: {
    findUnique: vi.fn(),
  },
  workspaceMember: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  project: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  projectPhase: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  aiEmployee: {
    findUnique: vi.fn(),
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

vi.mock('@/lib/ai/project-manager/prisma-ai-engineering-task-proposal-store', () => ({
  persistAiEngineeringTaskProposal: vi.fn(),
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-action-log-store', () => ({
  createProjectManagerActionLog: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/lib/ai/intelligence', () => ({
  getSmartScheduler: getSmartSchedulerMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
  checkProjectPermission: vi.fn(),
}))

import { createTask } from '../task-tools'

describe('createTask navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createTaskWithUserIdMock.mockResolvedValue({
      success: true,
      task: {
        id: 'task_1',
        title: '整理客户反馈',
        projectId: null,
      },
    })
    getSmartSchedulerMock.mockReturnValue({
      autoSetTaskAttributes: vi.fn().mockResolvedValue({ applied: false }),
    })
    prismaMock.user.findUnique.mockResolvedValue({ id: 'user_1' })
    prismaMock.workspace.findUnique.mockResolvedValue({ ownerId: 'user_1' })
    prismaMock.workspaceMember.findUnique.mockResolvedValue(null)
    prismaMock.workspaceMember.findFirst.mockResolvedValue(null)
    prismaMock.task.findUnique.mockResolvedValue(null)
    prismaMock.task.findFirst.mockResolvedValue(null)
    prismaMock.project.findUnique.mockResolvedValue(null)
    prismaMock.project.findFirst.mockResolvedValue(null)
    prismaMock.project.findMany.mockResolvedValue([])
    prismaMock.projectPhase.findFirst.mockResolvedValue(null)
    prismaMock.projectPhase.findMany.mockResolvedValue([])
    prismaMock.aiEmployee.findUnique.mockResolvedValue(null)
  })

  it('keeps the current page after AI creates a task from another surface', async () => {
    const result = await createTask.execute(
      {
        title: '整理客户反馈',
        workspaceId: 'workspace_1',
        priority: 'LOW',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          operationScope: {
            surface: 'doc',
          },
        },
      }
    )

    expect(result.success).toBe(true)
    expect(result.navigation).toMatchObject({
      action: 'stay',
      target: {
        view: 'my-tasks',
        highlightTaskId: 'task_1',
      },
    })
    expect(createTaskWithUserIdMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '整理客户反馈',
        workspaceId: 'workspace_1',
      }),
      'user_1'
    )
  })

  it('preserves an explicitly provided subtask title that ends with 子任务', async () => {
    prismaMock.task.findUnique.mockResolvedValueOnce({
      id: 'parent_1',
      workspaceId: 'workspace_1',
      deletedAt: null,
    })
    createTaskWithUserIdMock.mockResolvedValueOnce({
      success: true,
      task: {
        id: 'task_2',
        title: '测试任务2的子任务',
        projectId: null,
      },
    })

    const result = await createTask.execute(
      {
        title: '测试任务2的子任务',
        parentId: 'parent_1',
        workspaceId: 'workspace_1',
        priority: 'LOW',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '在测试测试任务下添加子任务：测试任务2的子任务',
        },
      }
    )

    expect(result.success).toBe(true)
    expect(createTaskWithUserIdMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '测试任务2的子任务',
        parentId: 'parent_1',
        preserveTitle: true,
      }),
      'user_1'
    )
  })

  it('still normalizes unbounded spoken subtask descriptions', async () => {
    prismaMock.task.findUnique.mockResolvedValueOnce({
      id: 'parent_1',
      workspaceId: 'workspace_1',
      deletedAt: null,
    })
    createTaskWithUserIdMock.mockResolvedValueOnce({
      success: true,
      task: {
        id: 'task_2',
        title: '准备工作',
        projectId: null,
      },
    })

    const result = await createTask.execute(
      {
        title: '准备工作的子任务',
        parentId: 'parent_1',
        workspaceId: 'workspace_1',
        priority: 'LOW',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '给他新建一个准备工作的子任务',
        },
      }
    )

    expect(result.success).toBe(true)
    expect(createTaskWithUserIdMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '准备工作',
        parentId: 'parent_1',
        preserveTitle: false,
      }),
      'user_1'
    )
  })

  it('resolves a spoken phase name with 阶段 suffix when creating a project task', async () => {
    prismaMock.project.findUnique.mockResolvedValueOnce({
      id: 'project_1',
      workspaceId: 'workspace_1',
      deletedAt: null,
    })
    prismaMock.projectPhase.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'phase_design',
        name: '需求分析与设计',
      })
    createTaskWithUserIdMock.mockResolvedValueOnce({
      success: true,
      task: {
        id: 'task_3',
        title: '数据分析',
        projectId: 'project_1',
      },
    })

    const result = await createTask.execute(
      {
        title: '数据分析',
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        phaseName: '需求分析与设计阶段',
        priority: 'LOW',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '在需求分析与设计阶段中添加任务：数据分析',
        },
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

  it('infers the target phase from the user message when the model omits phaseName', async () => {
    prismaMock.project.findUnique.mockResolvedValueOnce({
      id: 'project_1',
      workspaceId: 'workspace_1',
      deletedAt: null,
    })
    prismaMock.projectPhase.findFirst.mockResolvedValue(null)
    prismaMock.projectPhase.findMany.mockResolvedValueOnce([
      { id: 'phase_design', name: '需求分析与设计' },
      { id: 'phase_dev', name: '开发实现' },
    ])
    createTaskWithUserIdMock.mockResolvedValueOnce({
      success: true,
      task: {
        id: 'task_4',
        title: '数据分析',
        projectId: 'project_1',
      },
    })

    const result = await createTask.execute(
      {
        title: '数据分析',
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        priority: 'LOW',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '在需求分析与设计阶段中添加任务：数据分析',
        },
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
