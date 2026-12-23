import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  projectPhase: {
    findMany: vi.fn(),
  },
  task: {
    findMany: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

vi.mock('../vector', () => ({
  indexProject: vi.fn(),
}))

vi.mock('@/lib/realtime/emitter', () => ({
  emitPhaseCreated: vi.fn(),
  emitPhaseUpdated: vi.fn(),
  emitPhaseDeleted: vi.fn(),
  emitPhaseReordered: vi.fn(),
  emitProjectDeleted: vi.fn(),
  emitProjectUpdated: vi.fn(),
  emitNotificationCreated: vi.fn(),
  emitProjectUpdatePosted: vi.fn(),
}))

vi.mock('@/lib/finance/unified-finance-service', () => ({
  getUnifiedProjectsFinance: vi.fn(),
}))

vi.mock('@/lib/ai/project-manager/prisma-project-blueprint-store', () => ({
  createProjectBlueprintSnapshot: vi.fn(),
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-action-log-store', () => ({
  createProjectManagerActionLog: vi.fn(),
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-memory-store', () => ({
  createProjectManagerMemory: vi.fn(),
  PROJECT_MANAGER_MEMORY_TYPES: {},
}))

vi.mock('@/lib/ai/project-manager/prisma-project-structure-change-set-store', () => ({
  createProjectStructureChangeSet: vi.fn(),
}))

import { getProjectPhases } from '../project'

describe('getProjectPhases', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the same visible task counting rules as the project task tab', async () => {
    prismaMock.projectPhase.findMany.mockResolvedValue([
      {
        id: 'phase_1',
        projectId: 'project_1',
        name: '准备',
        order: 1,
        status: 'PLANNED',
        startDate: null,
        endDate: null,
      },
      {
        id: 'phase_2',
        projectId: 'project_1',
        name: '交付',
        order: 2,
        status: 'PLANNED',
        startDate: null,
        endDate: null,
      },
    ])
    prismaMock.task.findMany
      .mockResolvedValueOnce([
        { id: 'task_1', phaseId: 'phase_1', status: 'TODO' },
        { id: 'task_2', phaseId: 'phase_1', status: 'DONE' },
        { id: 'task_3', phaseId: 'phase_2', status: 'IN_PROGRESS' },
      ])
      .mockResolvedValueOnce([
        { parentId: 'task_1', status: 'DONE' },
        { parentId: 'task_2', status: 'DONE' },
        { parentId: 'task_3', status: 'TODO' },
      ])

    const phases = await getProjectPhases('project_1')

    expect(prismaMock.projectPhase.findMany).toHaveBeenCalledWith({
      where: { projectId: 'project_1' },
      orderBy: { order: 'asc' },
    })
    expect(prismaMock.task.findMany).toHaveBeenNthCalledWith(1, {
      where: {
        phaseId: { in: ['phase_1', 'phase_2'] },
        parentId: null,
        deletedAt: null,
        status: { not: 'DELETED' },
        projectId: 'project_1',
      },
      select: {
        id: true,
        phaseId: true,
        status: true,
      },
    })
    expect(prismaMock.task.findMany).toHaveBeenNthCalledWith(2, {
      where: {
        parentId: { in: ['task_1', 'task_2', 'task_3'] },
        deletedAt: null,
        status: { not: 'DELETED' },
      },
      select: {
        parentId: true,
        status: true,
      },
    })
    expect(phases).toEqual([
      expect.objectContaining({
        id: 'phase_1',
        completedTasks: 3,
        totalTasks: 4,
      }),
      expect.objectContaining({
        id: 'phase_2',
        completedTasks: 0,
        totalTasks: 2,
      }),
    ])
  })

  it('does not query task counts when the project has no phases', async () => {
    prismaMock.projectPhase.findMany.mockResolvedValue([])

    await expect(getProjectPhases('project_1')).resolves.toEqual([])
    expect(prismaMock.task.findMany).not.toHaveBeenCalled()
  })
})
