import { beforeEach, describe, expect, it, vi } from 'vitest'

const updateTaskMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  task: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
}))

vi.mock('@/app/actions/task', () => ({
  createTaskWithUserId: vi.fn(),
  updateTask: updateTaskMock,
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

import {
  applyTaskScheduleShift,
  previewTaskScheduleShift,
  updateTaskSchedule,
} from '../task-tools'

const context = {
  userId: 'user_1',
  workspaceId: 'workspace_1',
}

describe('task schedule tools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateTaskMock.mockResolvedValue({
      success: true,
      task: { id: 'task_1', projectId: 'project_1' },
    })
    prismaMock.task.findFirst.mockResolvedValue({
      id: 'task_1',
      title: '调研',
      projectId: 'project_1',
      phaseId: 'phase_1',
      order: 1,
      parentId: null,
      startTime: new Date('2026-05-05T01:00:00.000Z'),
      endTime: new Date('2026-05-05T02:00:00.000Z'),
      dueDate: new Date('2026-05-05T10:00:00.000Z'),
      isAllDay: false,
    })
    prismaMock.task.findMany.mockResolvedValue([
      {
        id: 'task_1',
        title: '调研',
        projectId: 'project_1',
        phaseId: 'phase_1',
        parentId: null,
        order: 1,
        startTime: new Date('2026-05-05T01:00:00.000Z'),
        endTime: new Date('2026-05-05T02:00:00.000Z'),
        dueDate: new Date('2026-05-05T10:00:00.000Z'),
        isAllDay: false,
      },
      {
        id: 'task_2',
        title: '设计',
        projectId: 'project_1',
        phaseId: 'phase_1',
        parentId: null,
        order: 2,
        startTime: new Date('2026-05-06T01:00:00.000Z'),
        endTime: new Date('2026-05-06T02:00:00.000Z'),
        dueDate: new Date('2026-05-06T10:00:00.000Z'),
        isAllDay: false,
      },
    ])
  })

  it('updates a persisted task schedule with parsed date fields', async () => {
    const result = await updateTaskSchedule.execute(
      {
        taskId: 'task_1',
        startTime: '2026-05-05T09:30:00.000Z',
        endTime: '2026-05-05T11:30:00.000Z',
      },
      context
    )

    expect(result.success).toBe(true)
    expect(updateTaskMock).toHaveBeenCalledWith('task_1', {
      startTime: new Date('2026-05-05T09:30:00.000Z'),
      endTime: new Date('2026-05-05T11:30:00.000Z'),
    })
  })

  it('previews downstream schedule shifts without persisting changes', async () => {
    const result = await previewTaskScheduleShift.execute(
      {
        anchorTaskId: 'task_1',
        shiftMinutes: 60,
      },
      context
    )

    expect(result.success).toBe(true)
    expect(updateTaskMock).not.toHaveBeenCalled()
    expect(result.data).toMatchObject({
      projectId: 'project_1',
      anchorTaskId: 'task_1',
      shiftMinutes: 60,
      changeCount: 2,
    })
  })

  it('requires explicit confirmation before applying downstream schedule shifts', async () => {
    const result = await applyTaskScheduleShift.execute(
      {
        anchorTaskId: 'task_1',
        shiftMinutes: 60,
      },
      context
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain('明确确认')
    expect(updateTaskMock).not.toHaveBeenCalled()
  })

  it('applies confirmed downstream schedule shifts', async () => {
    const result = await applyTaskScheduleShift.execute(
      {
        anchorTaskId: 'task_1',
        shiftMinutes: 60,
        confirmApply: true,
      },
      context
    )

    expect(result.success).toBe(true)
    expect(updateTaskMock).toHaveBeenCalledTimes(2)
    expect(result.data).toMatchObject({
      projectId: 'project_1',
      updatedCount: 2,
    })
  })
})
