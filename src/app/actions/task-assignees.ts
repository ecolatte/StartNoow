'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { checkWorkspacePermission, checkProjectPermission } from '@/lib/permissions/permission'
import { isCompletedTaskStatus, normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import { recordTaskActivity } from './task-activity'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'

// ============================================
// 多指派人 API
// ============================================

export interface TaskAssigneeData {
  id: string
  taskId: string
  userId: string
  createdAt: Date
  user: {
    id: string
    name: string | null
    email: string
    avatarUrl: string | null
  }
}

function extractCompletionDates(
  activities: Array<{ createdAt: Date; newValue: string | null }>
): Date[] {
  return activities
    .map((activity) => ({
      createdAt: activity.createdAt,
      status: normalizeTaskStatusValue(activity.newValue),
    }))
    .filter((activity) => isCompletedTaskStatus(activity.status))
    .map((activity) => activity.createdAt)
}

function collectDailyRhythmDates(task: {
  startTime: Date | null
  endTime: Date | null
  dueDate: Date | null
  activities: Array<{ createdAt: Date; newValue: string | null }>
}) {
  return [
    new Date(),
    task.startTime,
    task.endTime,
    task.dueDate,
    ...extractCompletionDates(task.activities),
  ].filter((value): value is Date => value instanceof Date)
}

function queueTaskAssigneeRhythmRefresh(task: {
  workspaceId: string
  startTime: Date | null
  endTime: Date | null
  dueDate: Date | null
  status: string
  assigneeId: string | null
  assignees?: Array<{ userId: string }>
  activities: Array<{ createdAt: Date; newValue: string | null }>
}, nextAssigneeIds?: string[]) {
  import('@/app/actions/rhythm').then(async ({ refreshRhythmsForTasks, refreshDailyRhythmsForTaskChanges }) => {
    refreshRhythmsForTasks(task.workspaceId, [{
      startTime: task.startTime,
      endTime: task.endTime,
      dueDate: task.dueDate,
      status: normalizeTaskStatusValue(task.status) ?? task.status,
      completionDates: extractCompletionDates(task.activities),
    }]).catch((err) =>
      console.error('[Rhythm] Failed to refresh assignee rhythms:', err)
    )

    const userIds = [...new Set([
      task.assigneeId,
      ...(task.assignees ?? []).map((assignee) => assignee.userId),
      ...(nextAssigneeIds ?? []),
    ].filter((value): value is string => Boolean(value)))]

    if (userIds.length > 0) {
      refreshDailyRhythmsForTaskChanges(task.workspaceId, userIds, collectDailyRhythmDates(task)).catch((err) =>
        console.error('[Rhythm] Failed to refresh assignee daily rhythms:', err)
      )
    }
  }).catch(() => { })
}

function normalizeAssigneeIds(userIds: string[]): string[] {
  return [...new Set(userIds)].sort()
}

/**
 * 获取任务的所有指派人
 */
export async function getTaskAssignees(taskId: string): Promise<TaskAssigneeData[]> {
  try {
    const assignees = await prisma.taskAssignee.findMany({
      where: { taskId },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })

    return assignees
  } catch (error) {
    console.error('Get task assignees error:', error)
    return []
  }
}

/**
 * 添加指派人
 */
export async function addTaskAssignee(taskId: string, userId: string) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    // 获取任务信息以检查权限
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        workspaceId: true,
        projectId: true,
        startTime: true,
        endTime: true,
        dueDate: true,
        status: true,
        assigneeId: true,
        assignees: {
          select: { userId: true },
        },
        activities: {
          where: { action: 'STATUS_CHANGED' },
          select: {
            createdAt: true,
            newValue: true,
          },
        },
      },
    })
    if (!task) {
      return { success: false, message: '任务不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = task.projectId
      ? await checkProjectPermission(session.user.id, task.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, task.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    // 检查是否已存在
    const existing = await prisma.taskAssignee.findUnique({
      where: {
        taskId_userId: { taskId, userId },
      },
    })

    if (existing) {
      return { success: false, message: '该成员已被指派' }
    }

    const assignee = await prisma.taskAssignee.create({
      data: { taskId, userId },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
      },
    })

    const previousAssigneeIds = normalizeAssigneeIds(task.assignees.map((item) => item.userId))
    const nextAssigneeIds = normalizeAssigneeIds([...previousAssigneeIds, userId])
    await recordTaskActivity(
      task.id,
      ACTIVITY_ACTIONS.ASSIGNEES_CHANGED,
      'assigneeIds',
      JSON.stringify(previousAssigneeIds),
      JSON.stringify(nextAssigneeIds)
    )

    revalidatePath('/')
    queueTaskAssigneeRhythmRefresh(task, nextAssigneeIds)
    return { success: true, assignee }
  } catch (error) {
    console.error('Add task assignee error:', error)
    return { success: false, message: '添加指派人失败' }
  }
}

/**
 * 移除指派人
 */
export async function removeTaskAssignee(taskId: string, userId: string) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    // 获取任务信息以检查权限
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        workspaceId: true,
        projectId: true,
        startTime: true,
        endTime: true,
        dueDate: true,
        status: true,
        assigneeId: true,
        assignees: {
          select: { userId: true },
        },
        activities: {
          where: { action: 'STATUS_CHANGED' },
          select: {
            createdAt: true,
            newValue: true,
          },
        },
      },
    })
    if (!task) {
      return { success: false, message: '任务不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = task.projectId
      ? await checkProjectPermission(session.user.id, task.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, task.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    await prisma.taskAssignee.delete({
      where: {
        taskId_userId: { taskId, userId },
      },
    })

    const previousAssigneeIds = normalizeAssigneeIds(task.assignees.map((item) => item.userId))
    const nextAssigneeIds = normalizeAssigneeIds(previousAssigneeIds.filter((id) => id !== userId))
    await recordTaskActivity(
      task.id,
      ACTIVITY_ACTIONS.ASSIGNEES_CHANGED,
      'assigneeIds',
      JSON.stringify(previousAssigneeIds),
      JSON.stringify(nextAssigneeIds)
    )

    revalidatePath('/')
    queueTaskAssigneeRhythmRefresh(task, nextAssigneeIds)
    return { success: true }
  } catch (error) {
    console.error('Remove task assignee error:', error)
    return { success: false, message: '移除指派人失败' }
  }
}

/**
 * 设置任务的指派人列表（替换所有）
 */
export async function setTaskAssignees(taskId: string, userIds: string[]) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    // 获取任务信息以检查权限
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        workspaceId: true,
        projectId: true,
        startTime: true,
        endTime: true,
        dueDate: true,
        status: true,
        assigneeId: true,
        assignees: {
          select: { userId: true },
        },
        activities: {
          where: { action: 'STATUS_CHANGED' },
          select: {
            createdAt: true,
            newValue: true,
          },
        },
      },
    })
    if (!task) {
      return { success: false, message: '任务不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = task.projectId
      ? await checkProjectPermission(session.user.id, task.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, task.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    // 删除现有的所有指派人
    await prisma.taskAssignee.deleteMany({
      where: { taskId },
    })

    // 添加新的指派人
    if (userIds.length > 0) {
      await prisma.taskAssignee.createMany({
        data: userIds.map(userId => ({ taskId, userId })),
      })
    }

    await recordTaskActivity(
      task.id,
      ACTIVITY_ACTIONS.ASSIGNEES_CHANGED,
      'assigneeIds',
      JSON.stringify(normalizeAssigneeIds(task.assignees.map((item) => item.userId))),
      JSON.stringify(normalizeAssigneeIds(userIds))
    )

    revalidatePath('/')
    queueTaskAssigneeRhythmRefresh(task, normalizeAssigneeIds(userIds))
    return { success: true }
  } catch (error) {
    console.error('Set task assignees error:', error)
    return { success: false, message: '设置指派人失败' }
  }
}

/**
 * 获取用户被指派的所有任务
 */
export async function getUserAssignedTasks(userId: string, workspaceId: string) {
  try {
    const assignments = await prisma.taskAssignee.findMany({
      where: {
        userId,
        task: { workspaceId },
      },
      include: {
        task: {
          include: {
            project: { select: { id: true, name: true, color: true } },
          },
        },
      },
    })

    return assignments
      .filter(a => a.task !== null)
      .map(a => a.task)
  } catch (error) {
    console.error('Get user assigned tasks error:', error)
    return []
  }
}
