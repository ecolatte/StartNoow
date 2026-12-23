'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'

export interface TaskActivityData {
  id: string
  taskId: string
  userId: string
  action: string
  field: string | null
  oldValue: string | null
  newValue: string | null
  createdAt: Date
  user: {
    id: string
    name: string | null
    avatarUrl: string | null
  } | null
}

/**
 * 记录任务活动
 */
export async function recordTaskActivity(
  taskId: string,
  action: string,
  field?: string,
  oldValue?: string | null,
  newValue?: string | null
) {
  try {
    const session = await auth()
    if (!session?.user?.id) return null

    const activity = await prisma.taskActivity.create({
      data: {
        taskId,
        userId: session.user.id,
        action,
        field: field || null,
        oldValue: oldValue || null,
        newValue: newValue || null,
      },
    })

    return activity
  } catch (error) {
    console.error('Record task activity error:', error)
    return null
  }
}

/**
 * 获取任务活动历史
 */
export async function getTaskActivities(taskId: string): Promise<TaskActivityData[]> {
  try {
    const activities = await prisma.taskActivity.findMany({
      where: { taskId },
      orderBy: { createdAt: 'desc' },
      include: {
        // TaskActivity 没有直接关联 User，需要手动查询
      },
    })

    // 获取所有相关用户
    const userIds = [...new Set(activities.map(a => a.userId))]
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, avatarUrl: true },
    })
    const userMap = new Map(users.map(u => [u.id, u]))

    return activities.map(activity => ({
      id: activity.id,
      taskId: activity.taskId,
      userId: activity.userId,
      action: activity.action,
      field: activity.field,
      oldValue: activity.oldValue,
      newValue: activity.newValue,
      createdAt: activity.createdAt,
      user: userMap.get(activity.userId) || null,
    }))
  } catch (error) {
    console.error('Get task activities error:', error)
    return []
  }
}
