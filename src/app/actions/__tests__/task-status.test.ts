import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const recordTaskActivityMock = vi.hoisted(() => vi.fn())
const checkTaskPermissionMock = vi.hoisted(() => vi.fn())
const emitTaskStatusChangedMock = vi.hoisted(() => vi.fn())
const trackTaskCompletedMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  task: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  project: {
    findUnique: vi.fn(),
  },
}))

vi.mock('@/auth', () => ({
  auth: authMock,
}))

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('./../task-activity', () => ({
  recordTaskActivity: recordTaskActivityMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
  checkProjectPermission: vi.fn(),
  checkTaskPermission: checkTaskPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
  emitTaskCreated: vi.fn(),
  emitTaskUpdated: vi.fn(),
  emitTaskStatusChanged: emitTaskStatusChangedMock,
  emitTaskDeleted: vi.fn(),
  emitTaskAssigned: vi.fn(),
}))

vi.mock('@/lib/ai/intelligence', () => ({
  trackTaskCreated: vi.fn(),
  trackTaskCompleted: trackTaskCompletedMock,
  trackTaskDeleted: vi.fn(),
  getDailyScheduler: vi.fn(),
}))

import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import { updateTaskStatus } from '../task'

describe('updateTaskStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    authMock.mockResolvedValue({
      user: { id: 'user_1', name: 'Alan' },
    })

    checkTaskPermissionMock.mockResolvedValue(true)
    prismaMock.project.findUnique.mockResolvedValue(null)
    emitTaskStatusChangedMock.mockResolvedValue(undefined)
  })

  it('backfills task and completion times when manually completing an unscheduled task', async () => {
    const originalTask = {
      status: 'TODO',
      deletedAt: null,
      workspaceId: 'workspace_1',
      projectId: null,
      creatorId: 'user_1',
      assigneeId: 'user_1',
      title: '未安排任务',
      priority: 'NONE',
      createdAt: new Date('2026-04-10T08:00:00.000Z'),
      startTime: null,
      endTime: null,
      dueDate: null,
      activities: [],
      assignees: [],
    }

    prismaMock.task.findUnique.mockResolvedValue(originalTask)
    prismaMock.task.update.mockImplementation(async ({ data }: { data: { startTime?: Date; dueDate?: Date; endTime?: Date; status: string } }) => ({
      id: 'task_1',
      projectId: null,
      workspaceId: 'workspace_1',
      status: data.status,
      startTime: data.startTime ?? null,
      endTime: data.endTime ?? null,
      dueDate: data.dueDate ?? null,
    }))

    const result = await updateTaskStatus('task_1', 'DONE')

    expect(result.success).toBe(true)
    expect(prismaMock.task.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'task_1' },
      data: expect.objectContaining({
        status: 'DONE',
        startTime: expect.any(Date),
        dueDate: expect.any(Date),
        endTime: expect.any(Date),
      }),
    }))
    expect(recordTaskActivityMock).toHaveBeenCalledWith(
      'task_1',
      ACTIVITY_ACTIONS.START_TIME_CHANGED,
      'startTime',
      null,
      expect.any(String)
    )
    expect(recordTaskActivityMock).toHaveBeenCalledWith(
      'task_1',
      ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
      'dueDate',
      null,
      expect.any(String)
    )
    expect(recordTaskActivityMock).toHaveBeenCalledWith(
      'task_1',
      ACTIVITY_ACTIONS.END_TIME_CHANGED,
      'endTime',
      null,
      expect.any(String)
    )
  })

  it('only backfills missing time fields when manually completing a task', async () => {
    const existingStartTime = new Date('2026-04-11T09:00:00.000Z')
    const existingDueDate = new Date('2026-04-11T12:00:00.000Z')

    prismaMock.task.findUnique.mockResolvedValue({
      status: 'TODO',
      deletedAt: null,
      workspaceId: 'workspace_1',
      projectId: null,
      parentId: null,
      phaseId: null,
      creatorId: 'user_1',
      assigneeId: 'user_1',
      title: '缺少完成时间',
      priority: 'NONE',
      createdAt: new Date('2026-04-10T08:00:00.000Z'),
      startTime: existingStartTime,
      endTime: null,
      dueDate: existingDueDate,
      activities: [],
      assignees: [],
    })

    prismaMock.task.update.mockImplementation(async ({ data }: { data: { startTime?: Date; dueDate?: Date; endTime?: Date; status: string } }) => ({
      id: 'task_partial',
      projectId: null,
      workspaceId: 'workspace_1',
      status: data.status,
      startTime: data.startTime ?? existingStartTime,
      endTime: data.endTime ?? null,
      dueDate: data.dueDate ?? existingDueDate,
    }))

    const result = await updateTaskStatus('task_partial', 'DONE')

    expect(result.success).toBe(true)
    expect(prismaMock.task.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'task_partial' },
      data: expect.objectContaining({
        status: 'DONE',
        endTime: expect.any(Date),
      }),
    }))
    expect(prismaMock.task.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({
        startTime: expect.any(Date),
        dueDate: expect.any(Date),
      }),
    }))
    expect(recordTaskActivityMock).toHaveBeenCalledWith(
      'task_partial',
      ACTIVITY_ACTIONS.END_TIME_CHANGED,
      'endTime',
      null,
      expect.any(String)
    )
    expect(recordTaskActivityMock).not.toHaveBeenCalledWith(
      'task_partial',
      ACTIVITY_ACTIONS.START_TIME_CHANGED,
      'startTime',
      expect.anything(),
      expect.anything()
    )
    expect(recordTaskActivityMock).not.toHaveBeenCalledWith(
      'task_partial',
      ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
      'dueDate',
      expect.anything(),
      expect.anything()
    )
  })

  it('does not overwrite existing time fields when manually completing a task', async () => {
    const existingStartTime = new Date('2026-04-11T08:30:00.000Z')
    const existingDueDate = new Date('2026-04-11T09:00:00.000Z')
    const existingEndTime = new Date('2026-04-11T09:30:00.000Z')

    prismaMock.task.findUnique.mockResolvedValue({
      status: 'TODO',
      deletedAt: null,
      workspaceId: 'workspace_1',
      projectId: null,
      creatorId: 'user_1',
      assigneeId: 'user_1',
      title: '已有截止时间',
      priority: 'NONE',
      createdAt: new Date('2026-04-10T08:00:00.000Z'),
      startTime: existingStartTime,
      endTime: existingEndTime,
      dueDate: existingDueDate,
      activities: [],
      assignees: [],
    })

    prismaMock.task.update.mockResolvedValue({
      id: 'task_2',
      projectId: null,
      workspaceId: 'workspace_1',
      status: 'DONE',
      startTime: existingStartTime,
      endTime: existingEndTime,
      dueDate: existingDueDate,
    })

    const result = await updateTaskStatus('task_2', 'DONE')

    expect(result.success).toBe(true)
    expect(prismaMock.task.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'task_2' },
      data: { status: 'DONE' },
    }))
    expect(recordTaskActivityMock).not.toHaveBeenCalledWith(
      'task_2',
      ACTIVITY_ACTIONS.START_TIME_CHANGED,
      'startTime',
      expect.anything(),
      expect.anything()
    )
    expect(recordTaskActivityMock).not.toHaveBeenCalledWith(
      'task_2',
      ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
      'dueDate',
      expect.anything(),
      expect.anything()
    )
    expect(recordTaskActivityMock).not.toHaveBeenCalledWith(
      'task_2',
      ACTIVITY_ACTIONS.END_TIME_CHANGED,
      'endTime',
      expect.anything(),
      expect.anything()
    )
  })
})
