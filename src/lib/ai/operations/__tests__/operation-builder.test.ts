import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  task: {
    findMany: vi.fn(),
  },
  projectPhase: {
    findMany: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

import type { ToolExecutionContext } from '@/lib/ai/tools/types'
import { buildOperationResult, capturePreState } from '../operation-builder'

describe('operation-builder', () => {
  const context: ToolExecutionContext = {
    userId: 'user_1',
    workspaceId: 'workspace_1',
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('captures parent subtask ids for batch delete pre-state', async () => {
    prismaMock.task.findMany
      .mockResolvedValueOnce([
        {
          id: 'task_parent',
          title: 'Parent Task',
          description: null,
          status: 'TODO',
          priority: 'NONE',
          estimate: null,
          startTime: null,
          endTime: null,
          dueDate: null,
          reminderTime: null,
          projectId: 'project_1',
          phaseId: null,
          assigneeId: null,
          order: 0,
          isAllDay: false,
          complexity: 1,
          risk: 1,
          timeCost: 1,
          isRecurrent: false,
          loadScore: null,
          deletedAt: null,
          deletedByProjectId: null,
          labels: [],
          assignees: [],
        },
      ])
      .mockResolvedValueOnce([
        { id: 'subtask_1', parentId: 'task_parent' },
        { id: 'subtask_2', parentId: 'task_parent' },
      ])

    const preState = await capturePreState(
      'batchManageTasks',
      {
        operations: [
          { action: 'delete', taskId: 'task_parent' },
          { action: 'update', taskId: 'task_parent' },
        ],
      },
      context
    )

    expect(preState?.batchTaskSubtaskMap).toEqual({
      task_parent: ['subtask_1', 'subtask_2'],
    })
  })

  it('adds subtask ids to batch delete rollback payload', () => {
    const operation = buildOperationResult(
      'batchManageTasks',
      { operations: [{ action: 'delete', taskId: 'task_parent' }] },
      {
        data: {
          results: [
            {
              action: 'delete',
              success: true,
              data: { id: 'task_parent' },
            },
          ],
        },
      },
      {
        batchTaskSubtaskMap: {
          task_parent: ['subtask_1'],
        },
      },
      context
    )

    expect(operation?.undoable).toBe(true)
    expect(operation?.mutations[0]?.rollback).toEqual({
      kind: 'task_restore',
      taskId: 'task_parent',
      subtaskIds: ['subtask_1'],
    })
  })

  it('captures project task-phase bindings for phase management pre-state', async () => {
    prismaMock.projectPhase.findMany.mockResolvedValueOnce([
      {
        id: 'phase_1',
        projectId: 'project_1',
        name: 'Planning',
        order: 0,
        status: 'PLANNED',
        startDate: null,
        endDate: null,
      },
    ])
    prismaMock.task.findMany.mockResolvedValueOnce([
      { id: 'task_1', phaseId: 'phase_1' },
      { id: 'task_2', phaseId: 'phase_1' },
    ])

    const preState = await capturePreState(
      'manageProjectPhases',
      { projectId: 'project_1' },
      context
    )

    expect(preState?.phaseTaskBindings).toEqual([
      { taskId: 'task_1', phaseId: 'phase_1' },
      { taskId: 'task_2', phaseId: 'phase_1' },
    ])
  })

  it('stores task-phase bindings in project phase rollback payload', () => {
    const operation = buildOperationResult(
      'manageProjectPhases',
      { projectId: 'project_1' },
      { data: { results: [] } },
      {
        phases: [
          {
            id: 'phase_1',
            projectId: 'project_1',
            name: 'Planning',
            order: 0,
            status: 'PLANNED',
            startDate: null,
            endDate: null,
          },
        ],
        phaseTaskBindings: [{ taskId: 'task_1', phaseId: 'phase_1' }],
      },
      context
    )

    expect(operation?.undoable).toBe(true)
    expect(operation?.mutations[0]?.rollback).toEqual({
      kind: 'project_phase_restore_snapshot',
      projectId: 'project_1',
      phases: [
        {
          id: 'phase_1',
          projectId: 'project_1',
          name: 'Planning',
          order: 0,
          status: 'PLANNED',
          startDate: null,
          endDate: null,
        },
      ],
      taskPhaseBindings: [{ taskId: 'task_1', phaseId: 'phase_1' }],
    })
  })
})
