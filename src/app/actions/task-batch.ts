'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { calculateTaskLoad } from '@/lib/math/irs-engine'
import { isCompletedTaskStatus, normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import { recordTaskActivity } from './task-activity'
import { ACTIVITY_ACTIONS, PRIORITY_LABELS, STATUS_LABELS } from '@/lib/constants/task-constants'
import { emitTaskStatusChanged } from '@/lib/realtime/emitter'
import { applyTaskStatusSideEffects } from '@/lib/task-status-side-effects'

// ============================================
// 批量操作 API
// ============================================

/**
 * 批量操作的权限检查辅助函数
 */
async function checkBatchPermission(
  userId: string,
  taskIds: string[],
  action: 'UPDATE' | 'DELETE'
): Promise<{ allowed: boolean; message?: string }> {
  // 获取所有任务的工作空间
  const tasks = await prisma.task.findMany({
    where: { id: { in: taskIds } },
    select: { workspaceId: true },
  })

  if (tasks.length === 0) {
    return { allowed: false, message: '没有找到任务' }
  }

  // 获取唯一的工作空间ID
  const workspaceIds = [...new Set(tasks.map(t => t.workspaceId))]

  // 检查每个工作空间的权限
  for (const workspaceId of workspaceIds) {
    const hasPermission = await checkWorkspacePermission(userId, workspaceId, 'TASK', action)
    if (!hasPermission) {
      return { allowed: false, message: '没有权限操作部分任务' }
    }
  }

  return { allowed: true }
}

type BatchRhythmTaskSnapshot = {
  id: string
  title: string
  workspaceId: string
  projectId: string | null
  parentId: string | null
  phaseId: string | null
  startTime: Date | null
  endTime: Date | null
  dueDate: Date | null
  status: TaskStatus
  priority: TaskPriority
  assigneeId: string | null
  assignees: Array<{ userId: string }>
  activities: Array<{
    createdAt: Date
    newValue: string | null
  }>
  complexity: number
  risk: number
  timeCost: number
  isRecurrent: boolean
  estimate: number | null
}

async function getBatchRhythmTaskSnapshots(
  taskIds: string[],
): Promise<BatchRhythmTaskSnapshot[]> {
  return prisma.task.findMany({
    where: { id: { in: taskIds } },
    select: {
      id: true,
      title: true,
      workspaceId: true,
      projectId: true,
      parentId: true,
      phaseId: true,
      startTime: true,
      endTime: true,
      dueDate: true,
      status: true,
      priority: true,
      assigneeId: true,
      assignees: {
        select: { userId: true },
      },
      complexity: true,
      risk: true,
      timeCost: true,
      isRecurrent: true,
      estimate: true,
      activities: {
        where: { action: 'STATUS_CHANGED' },
        select: {
          createdAt: true,
          newValue: true,
        },
      },
    },
  }) as Promise<BatchRhythmTaskSnapshot[]>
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

function collectDailyRhythmDates(tasks: Array<{
  startTime?: Date | null
  endTime?: Date | null
  dueDate?: Date | null
  completionDates?: Date[]
}>) {
  return [...new Set(
    tasks
      .flatMap((task) => [
        new Date(),
        task.startTime,
        task.endTime,
        task.dueDate,
        ...(task.completionDates ?? []),
      ])
      .filter((value): value is Date => value instanceof Date)
      .map((value) => value.toISOString())
  )].map((value) => new Date(value))
}

function queueBatchRhythmRefresh(tasks: Array<{
  workspaceId: string
  startTime?: Date | null
  endTime?: Date | null
  dueDate?: Date | null
  status?: TaskStatus | null
  assigneeId?: string | null
  assignees?: Array<{ userId: string }>
  completionDates?: Date[]
}>) {
  const grouped = new Map<string, typeof tasks>()
  for (const task of tasks) {
    const existing = grouped.get(task.workspaceId) ?? []
    existing.push(task)
    grouped.set(task.workspaceId, existing)
  }

  import('@/app/actions/rhythm').then(async ({ refreshRhythmsForTasks, refreshDailyRhythmsForTaskChanges }) => {
    for (const [workspaceId, workspaceTasks] of grouped.entries()) {
      refreshRhythmsForTasks(workspaceId, workspaceTasks).catch((err) =>
        console.error('[Rhythm] Failed to refresh batch rhythms:', err)
      )

      const userIds = [...new Set(
        workspaceTasks.flatMap((task) => [
          task.assigneeId,
          ...(task.assignees ?? []).map((assignee) => assignee.userId),
        ]).filter((value): value is string => Boolean(value))
      )]
      const dates = collectDailyRhythmDates(workspaceTasks)

      if (userIds.length > 0 && dates.length > 0) {
        refreshDailyRhythmsForTaskChanges(workspaceId, userIds, dates).catch((err) =>
          console.error('[Rhythm] Failed to refresh batch daily rhythms:', err)
        )
      }
    }
  }).catch(() => { })
}

function serializeDateValue(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

function buildCompletionTimeBackfillData(
  originalTask: {
    status: TaskStatus
    startTime: Date | null
    endTime: Date | null
    dueDate: Date | null
  },
  status: TaskStatus,
  completedAt: Date
): {
  startTime?: Date
  endTime?: Date
  dueDate?: Date
} {
  if (status !== 'DONE' || originalTask.status === 'DONE') {
    return {}
  }

  return {
    ...(!originalTask.startTime ? { startTime: completedAt } : {}),
    ...(!originalTask.endTime ? { endTime: completedAt } : {}),
    ...(!originalTask.dueDate ? { dueDate: completedAt } : {}),
  }
}

/**
 * 批量更新任务状态
 */
export async function batchUpdateTaskStatus(
  taskIds: string[],
  status: TaskStatus
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  // 检查权限
  const permCheck = await checkBatchPermission(session.user.id, taskIds, 'UPDATE')
  if (!permCheck.allowed) {
    return { success: false, message: permCheck.message }
  }

  try {
    const originalTasks = await getBatchRhythmTaskSnapshots(taskIds)
    const completedAt = new Date()
    const completionTimeBackfills = new Map(
      originalTasks.map((task) => [
        task.id,
        buildCompletionTimeBackfillData(task, status, completedAt),
      ])
    )

    await Promise.all(
      originalTasks.map((task) =>
        prisma.task.update({
          where: { id: task.id },
          data: {
            status,
            ...completionTimeBackfills.get(task.id),
          },
        })
      )
    )

    for (const task of originalTasks) {
      if (task.status === status) continue
      const completionTimeBackfill = completionTimeBackfills.get(task.id) ?? {}
      await recordTaskActivity(
        task.id,
        ACTIVITY_ACTIONS.STATUS_CHANGED,
        'status',
        STATUS_LABELS[task.status] || task.status,
        STATUS_LABELS[status] || status
      )
      if (completionTimeBackfill.startTime) {
        await recordTaskActivity(
          task.id,
          ACTIVITY_ACTIONS.START_TIME_CHANGED,
          'startTime',
          serializeDateValue(task.startTime),
          serializeDateValue(completionTimeBackfill.startTime)
        )
      }
      if (completionTimeBackfill.endTime) {
        await recordTaskActivity(
          task.id,
          ACTIVITY_ACTIONS.END_TIME_CHANGED,
          'endTime',
          serializeDateValue(task.endTime),
          serializeDateValue(completionTimeBackfill.endTime)
        )
      }
      if (completionTimeBackfill.dueDate) {
        await recordTaskActivity(
          task.id,
          ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
          'dueDate',
          serializeDateValue(task.dueDate),
          serializeDateValue(completionTimeBackfill.dueDate)
        )
      }
      emitTaskStatusChanged(
        task.id,
        task.projectId,
        task.workspaceId,
        session.user.id,
        session.user.name || '',
        task.status,
        status
      ).catch(err => console.error('[Realtime] Failed to emit batch task status changed:', err))
    }

    const changedTasks = originalTasks.filter(task => task.status !== status)
    await applyTaskStatusSideEffects({
      actorId: session.user.id,
      actorName: session.user.name || '',
      tasks: changedTasks.map(task => ({
        id: task.id,
        title: task.title,
        status,
        projectId: task.projectId,
        workspaceId: task.workspaceId,
        parentId: task.parentId,
        phaseId: task.phaseId,
      })),
    })

    queueBatchRhythmRefresh([
      ...originalTasks.map((task) => ({
        workspaceId: task.workspaceId,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        status: task.status,
        assigneeId: task.assigneeId,
        assignees: task.assignees,
        completionDates: extractCompletionDates(task.activities),
      })),
      ...originalTasks.map((task) => ({
        workspaceId: task.workspaceId,
        startTime: completionTimeBackfills.get(task.id)?.startTime ?? task.startTime,
        endTime: completionTimeBackfills.get(task.id)?.endTime ?? task.endTime,
        dueDate: completionTimeBackfills.get(task.id)?.dueDate ?? task.dueDate,
        status,
        assigneeId: task.assigneeId,
        assignees: task.assignees,
        completionDates: [
          ...extractCompletionDates(task.activities),
          ...(isCompletedTaskStatus(status) ? [new Date()] : []),
        ],
      })),
    ])

    revalidatePath('/')
    return { success: true, message: `已更新 ${taskIds.length} 个任务的状态` }
  } catch (error) {
    console.error('Batch update status error:', error)
    return { success: false, message: '批量更新状态失败' }
  }
}

/**
 * 批量更新任务优先级
 */
export async function batchUpdateTaskPriority(
  taskIds: string[],
  priority: TaskPriority
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  // 检查权限
  const permCheck = await checkBatchPermission(session.user.id, taskIds, 'UPDATE')
  if (!permCheck.allowed) {
    return { success: false, message: permCheck.message }
  }

  try {
    const tasks = await getBatchRhythmTaskSnapshots(taskIds)

    await Promise.all(
      tasks.map((task) =>
        prisma.task.update({
          where: { id: task.id },
          data: {
            priority,
            loadScore: calculateTaskLoad({
              complexity: task.complexity,
              risk: task.risk,
              timeCost: task.timeCost,
              isRecurrent: task.isRecurrent,
              estimate: task.estimate ?? undefined,
              priority,
              dueDate: task.dueDate,
            }),
          },
        })
      )
    )

    for (const task of tasks) {
      if (task.priority === priority) continue
      await recordTaskActivity(
        task.id,
        ACTIVITY_ACTIONS.PRIORITY_CHANGED,
        'priority',
        PRIORITY_LABELS[task.priority] || task.priority,
        PRIORITY_LABELS[priority] || priority
      )
    }

    queueBatchRhythmRefresh(tasks.map((task) => ({
      workspaceId: task.workspaceId,
      startTime: task.startTime,
      endTime: task.endTime,
      dueDate: task.dueDate,
      status: task.status,
      assigneeId: task.assigneeId,
      assignees: task.assignees,
      completionDates: extractCompletionDates(task.activities),
    })))

    revalidatePath('/')
    return { success: true, message: `已更新 ${taskIds.length} 个任务的优先级` }
  } catch (error) {
    console.error('Batch update priority error:', error)
    return { success: false, message: '批量更新优先级失败' }
  }
}

/**
 * 批量更新任务指派人
 */
export async function batchUpdateTaskAssignee(
  taskIds: string[],
  assigneeId: string | null
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  // 检查权限
  const permCheck = await checkBatchPermission(session.user.id, taskIds, 'UPDATE')
  if (!permCheck.allowed) {
    return { success: false, message: permCheck.message }
  }

  try {
    const tasks = await getBatchRhythmTaskSnapshots(taskIds)
    await prisma.task.updateMany({
      where: { id: { in: taskIds } },
      data: { assigneeId },
    })

    for (const task of tasks) {
      if (task.assigneeId === assigneeId) continue
      await recordTaskActivity(
        task.id,
        assigneeId ? ACTIVITY_ACTIONS.ASSIGNED : ACTIVITY_ACTIONS.UNASSIGNED,
        'assigneeId',
        task.assigneeId,
        assigneeId
      )
    }

    queueBatchRhythmRefresh(tasks.map((task) => ({
      workspaceId: task.workspaceId,
      startTime: task.startTime,
      endTime: task.endTime,
      dueDate: task.dueDate,
      status: task.status,
      assigneeId: task.assigneeId,
      assignees: task.assignees,
      completionDates: extractCompletionDates(task.activities),
    })).concat(tasks.map((task) => ({
      workspaceId: task.workspaceId,
      startTime: task.startTime,
      endTime: task.endTime,
      dueDate: task.dueDate,
      status: task.status,
      assigneeId: assigneeId,
      assignees: task.assignees,
      completionDates: extractCompletionDates(task.activities),
    }))))

    revalidatePath('/')
    return { success: true, message: `已更新 ${taskIds.length} 个任务的指派人` }
  } catch (error) {
    console.error('Batch update assignee error:', error)
    return { success: false, message: '批量更新指派人失败' }
  }
}

/**
 * 批量设置结束日期
 */
export async function batchUpdateTaskDueDate(
  taskIds: string[],
  dueDate: Date | null
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  // 检查权限
  const permCheck = await checkBatchPermission(session.user.id, taskIds, 'UPDATE')
  if (!permCheck.allowed) {
    return { success: false, message: permCheck.message }
  }

  try {
    const tasks = await getBatchRhythmTaskSnapshots(taskIds)

    await Promise.all(
      tasks.map((task) =>
        prisma.task.update({
          where: { id: task.id },
          data: {
            dueDate,
            loadScore: calculateTaskLoad({
              complexity: task.complexity,
              risk: task.risk,
              timeCost: task.timeCost,
              isRecurrent: task.isRecurrent,
              estimate: task.estimate ?? undefined,
              priority: task.priority,
              dueDate,
            }),
          },
        })
      )
    )

    for (const task of tasks) {
      if (serializeDateValue(task.dueDate) === serializeDateValue(dueDate)) continue
      await recordTaskActivity(
        task.id,
        ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
        'dueDate',
        serializeDateValue(task.dueDate),
        serializeDateValue(dueDate)
      )
    }

    queueBatchRhythmRefresh([
      ...tasks.map((task) => ({
        workspaceId: task.workspaceId,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        status: task.status,
        assigneeId: task.assigneeId,
        assignees: task.assignees,
        completionDates: extractCompletionDates(task.activities),
      })),
      ...tasks.map((task) => ({
        workspaceId: task.workspaceId,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate,
        status: task.status,
        assigneeId: task.assigneeId,
        assignees: task.assignees,
        completionDates: extractCompletionDates(task.activities),
      })),
    ])

    revalidatePath('/')
    return { success: true, message: `已更新 ${taskIds.length} 个任务的结束日期` }
  } catch (error) {
    console.error('Batch update due date error:', error)
    return { success: false, message: '批量更新结束日期失败' }
  }
}

/**
 * 批量移动到周计划（兼容旧入口，当前不支持手动归属）
 */
export async function batchMoveTasksToCycle(
  taskIds: string[],
  cycleId: string | null
) {
  void taskIds
  void cycleId
  return { success: false, message: '任务已改为按时间自动归属周计划，暂不支持手动移动到周期' }
}

/**
 * 批量删除任务
 */
export async function batchDeleteTasks(taskIds: string[]) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  // 检查权限
  const permCheck = await checkBatchPermission(session.user.id, taskIds, 'DELETE')
  if (!permCheck.allowed) {
    return { success: false, message: permCheck.message }
  }

  try {
    const childTasks = await prisma.task.findMany({
      where: {
        parentId: { in: taskIds },
        deletedAt: null,
      },
      select: { id: true },
    })
    const allTaskIds = [...new Set([...taskIds, ...childTasks.map((task) => task.id)])]
    const tasks = await getBatchRhythmTaskSnapshots(allTaskIds)
    const now = new Date()

    await prisma.task.updateMany({
      where: { id: { in: allTaskIds } },
      data: { deletedAt: now },
    })

    for (const task of tasks) {
      await recordTaskActivity(
        task.id,
        ACTIVITY_ACTIONS.DELETED,
        'deletedAt',
        null,
        now.toISOString()
      )
    }

    queueBatchRhythmRefresh(tasks.map((task) => ({
      workspaceId: task.workspaceId,
      startTime: task.startTime,
      endTime: task.endTime,
      dueDate: task.dueDate,
      status: task.status,
      assigneeId: task.assigneeId,
      assignees: task.assignees,
      completionDates: extractCompletionDates(task.activities),
    })))

    revalidatePath('/')
    return { success: true, message: `已删除 ${allTaskIds.length} 个任务` }
  } catch (error) {
    console.error('Batch delete error:', error)
    return { success: false, message: '批量删除失败' }
  }
}
