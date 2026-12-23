import { beforeEach, describe, expect, it, vi } from 'vitest'

const createFullProjectMock = vi.hoisted(() => vi.fn())
const updateFullProjectMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  project: {
    findUnique: vi.fn(),
  },
  projectPhase: {
    count: vi.fn(),
    findFirst: vi.fn(),
  },
  task: {
    count: vi.fn(),
  },
}))

vi.mock('@/app/actions/project', () => ({
  createFullProject: createFullProjectMock,
  updateFullProject: updateFullProjectMock,
  getProjectStructure: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  createProjectPhase: vi.fn(),
  updateProjectPhase: vi.fn(),
  deleteProjectPhase: vi.fn(),
  reorderProjectPhases: vi.fn(),
}))

vi.mock('@/app/actions/project-update', () => ({
  createProjectUpdate: vi.fn(),
  deleteProjectUpdate: vi.fn(),
  createProjectUpdateComment: vi.fn(),
  deleteProjectUpdateComment: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
}))

import {
  applyProjectBlueprint,
  generateProjectPlan,
  updateBlueprintStructure,
} from '../project-tools'

const completeBlueprint = {
  name: '网站改版',
  phases: [
    {
      title: '调研',
      tasks: [
        {
          title: '访谈用户',
          subtasks: [{ title: '准备提纲' }],
        },
      ],
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.project.findUnique.mockResolvedValue({
    id: 'proj123456789012345',
    workspaceId: 'workspace_1',
    deletedAt: null,
  })
  prismaMock.projectPhase.count.mockResolvedValue(0)
  prismaMock.task.count.mockResolvedValue(0)
  updateFullProjectMock.mockResolvedValue({
    success: true,
    message: '项目更新成功',
    projectId: 'proj123456789012345',
    stats: {
      phasesCreated: 1,
      tasksCreated: 1,
      subtasksCreated: 1,
    },
  })
  createFullProjectMock.mockResolvedValue({
    success: true,
    message: '项目创建成功',
    projectId: 'projnew1234567890',
    stats: {
      phasesCreated: 1,
      tasksCreated: 1,
      subtasksCreated: 1,
    },
  })
})

describe('applyProjectBlueprint', () => {
  it('rejects an empty blueprint before updating an existing project', async () => {
    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        blueprint: {
          name: '网站改版',
          phases: [],
        },
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '把刚才的规划写入项目',
        },
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('缺少阶段结构')
    expect(updateFullProjectMock).not.toHaveBeenCalled()
  })

  it('rejects a blueprint without tasks before updating an existing project', async () => {
    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        blueprint: {
          name: '网站改版',
          phases: [{ title: '调研', tasks: [] }],
        },
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '把刚才的规划写入项目',
        },
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('没有任何任务')
    expect(updateFullProjectMock).not.toHaveBeenCalled()
  })

  it('rejects applying a blueprint when the user is still discussing the plan', async () => {
    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        blueprint: completeBlueprint,
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '这版还不完整，继续补充任务时间',
        },
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('还没有收到用户明确')
    expect(updateFullProjectMock).not.toHaveBeenCalled()
    expect(createFullProjectMock).not.toHaveBeenCalled()
  })

  it('requires explicit destructive sync when the project already has structure', async () => {
    prismaMock.projectPhase.count.mockResolvedValue(1)

    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        blueprint: completeBlueprint,
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '把刚才的规划写入项目',
        },
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('明确确认覆盖同步')
    expect(updateFullProjectMock).not.toHaveBeenCalled()
  })

  it('updates an existing project when the blueprint is complete and destructive sync is confirmed', async () => {
    prismaMock.projectPhase.count.mockResolvedValue(1)

    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        blueprint: completeBlueprint,
        allowDestructiveSync: true,
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '把刚才的规划写入项目',
        },
      }
    )

    expect(result.success).toBe(true)
    expect(updateFullProjectMock).toHaveBeenCalledWith(
      'proj123456789012345',
      expect.objectContaining({
        name: '网站改版',
        phases: expect.arrayContaining([
          expect.objectContaining({
            title: '调研',
            tasks: expect.arrayContaining([
              expect.objectContaining({
                title: '访谈用户',
                subtasks: [{ title: '准备提纲' }],
              }),
            ]),
          }),
        ]),
      }),
      'user_1'
    )
    expect((result.data as any)._projectBlueprintApplicationContext).toMatchObject({
      action: 'update',
      projectId: 'proj123456789012345',
      blueprintSummary: {
        phaseCount: 1,
        taskCount: 1,
        subtaskCount: 1,
      },
    })
  })

  it('uses the active planning session blueprint when the model passes a sparse blueprint', async () => {
    const result = await applyProjectBlueprint.execute(
      {
        projectId: 'proj123456789012345',
        mode: 'update_existing',
        sourcePlanningSessionId: 'planning_1',
        blueprint: {
          name: '网站改版',
          phases: [],
        },
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
        metadata: {
          userMessage: '把刚才的规划写入项目',
          planningSession: {
            id: 'planning_1',
            workspaceId: 'workspace_1',
            projectId: 'proj123456789012345',
            source: 'ai',
            status: 'READY_TO_APPLY',
            applyMode: 'update_existing',
            blueprint: completeBlueprint,
            title: '网站改版',
            lastEventSummary: null,
            createdAt: 1,
            updatedAt: 1,
          },
        },
      }
    )

    expect(result.success).toBe(true)
    expect(updateFullProjectMock).toHaveBeenCalledWith(
      'proj123456789012345',
      expect.objectContaining({
        phases: expect.arrayContaining([
          expect.objectContaining({ title: '调研' }),
        ]),
      }),
      'user_1'
    )
  })
})

describe('planning blueprint UI tools', () => {
  it('rejects generateProjectPlan when the blueprint has no phases', async () => {
    const result = await generateProjectPlan.execute(
      {
        workspaceId: 'workspace_1',
        blueprint: {
          name: '空蓝图',
          phases: [],
        },
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('缺少阶段结构')
  })

  it('rejects updateBlueprintStructure when phases contain no tasks', async () => {
    const result = await updateBlueprintStructure.execute(
      {
        workspaceId: 'workspace_1',
        phases: [
          {
            title: '需求分析',
            tasks: [],
          },
        ],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('没有任何任务')
  })

  it('accepts a complete generateProjectPlan blueprint', async () => {
    const result = await generateProjectPlan.execute(
      {
        workspaceId: 'workspace_1',
        blueprint: completeBlueprint,
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(result.success).toBe(true)
    expect((result.data as any).blueprint).toMatchObject({
      name: '网站改版',
      phases: expect.arrayContaining([
        expect.objectContaining({ title: '调研' }),
      ]),
    })
  })
})
