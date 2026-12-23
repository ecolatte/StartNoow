'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import type { TaskRelationType } from '@prisma/client'
import { checkWorkspacePermission, checkProjectPermission } from '@/lib/permissions/permission'

// ============================================
// 任务关联/依赖 API
// ============================================

export interface TaskRelationData {
  id: string
  blockingTaskId: string
  blockedTaskId: string
  relationType: TaskRelationType
  createdAt: Date
  blockingTask: {
    id: string
    number: number
    title: string
    status: string
  }
  blockedTask: {
    id: string
    number: number
    title: string
    status: string
  }
}

/**
 * 获取任务的所有关联（包括阻塞和被阻塞）
 */
export async function getTaskRelations(taskId: string) {
  try {
    // 获取此任务阻塞的其他任务
    const blocks = await prisma.taskRelation.findMany({
      where: { blockingTaskId: taskId },
      include: {
        blockedTask: {
          select: { id: true, number: true, title: true, status: true },
        },
      },
    })

    // 获取阻塞此任务的其他任务
    const blockedBy = await prisma.taskRelation.findMany({
      where: { blockedTaskId: taskId },
      include: {
        blockingTask: {
          select: { id: true, number: true, title: true, status: true },
        },
      },
    })

    return {
      blocks: blocks.map(r => ({
        id: r.id,
        relationType: r.relationType,
        task: r.blockedTask,
      })),
      blockedBy: blockedBy.map(r => ({
        id: r.id,
        relationType: r.relationType,
        task: r.blockingTask,
      })),
    }
  } catch (error) {
    console.error('Get task relations error:', error)
    return { blocks: [], blockedBy: [] }
  }
}

/**
 * 添加任务关联
 * @param blockingTaskId 阻塞方（被依赖的任务）
 * @param blockedTaskId 被阻塞方（依赖其他任务的任务）
 * @param relationType 关联类型
 */
export async function addTaskRelation(
  blockingTaskId: string,
  blockedTaskId: string,
  relationType: TaskRelationType = 'BLOCKS'
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    const cuidLike = /^[a-z0-9]{15,}$/i

    const parseTaskNumber = (value: string): number | null => {
      const trimmed = (value || '').trim()
      if (!trimmed) return null
      const numberStr = trimmed.replace(/^[a-zA-Z\-_]+/, '')
      const num = parseInt(numberStr, 10)
      return Number.isFinite(num) ? num : null
    }

    const resolveTaskIdInWorkspace = async (workspaceId: string, idOrCode: string): Promise<string | null> => {
      const input = (idOrCode || '').trim()
      if (!input) return null

      if (cuidLike.test(input)) {
        const task = await prisma.task.findUnique({
          where: { id: input },
          select: { id: true, workspaceId: true },
        })
        if (task && task.workspaceId === workspaceId) return task.id
      }

      const number = parseTaskNumber(input)
      if (number != null) {
        const task = await prisma.task.findUnique({
          where: { workspaceId_number: { workspaceId, number } },
          select: { id: true },
        })
        return task?.id ?? null
      }

      return null
    }

    const seedTaskId = cuidLike.test(blockingTaskId)
      ? blockingTaskId
      : cuidLike.test(blockedTaskId)
        ? blockedTaskId
        : null

    if (!seedTaskId) {
      return { success: false, message: '请输入有效的任务编号（如 t123）或任务 ID' }
    }

    const seedTask = await prisma.task.findUnique({
      where: { id: seedTaskId },
      select: { workspaceId: true },
    })
    if (!seedTask) {
      return { success: false, message: '任务不存在' }
    }

    const resolvedBlockingTaskId = await resolveTaskIdInWorkspace(seedTask.workspaceId, blockingTaskId)
    const resolvedBlockedTaskId = await resolveTaskIdInWorkspace(seedTask.workspaceId, blockedTaskId)

    if (!resolvedBlockingTaskId || !resolvedBlockedTaskId) {
      return { success: false, message: '未找到对应任务，请检查编号/ID 是否正确' }
    }

    // 获取任务信息以检查权限
    const blockingTask = await prisma.task.findUnique({
      where: { id: resolvedBlockingTaskId },
      select: { workspaceId: true, projectId: true },
    })
    if (!blockingTask) {
      return { success: false, message: '任务不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = blockingTask.projectId
      ? await checkProjectPermission(session.user.id, blockingTask.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, blockingTask.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    // 防止自引用
    if (resolvedBlockingTaskId === resolvedBlockedTaskId) {
      return { success: false, message: '任务不能关联自己' }
    }

    // 检查是否已存在
    const existing = await prisma.taskRelation.findUnique({
      where: {
        blockingTaskId_blockedTaskId: { blockingTaskId: resolvedBlockingTaskId, blockedTaskId: resolvedBlockedTaskId },
      },
    })

    if (existing) {
      return { success: false, message: '关联已存在' }
    }

    // 检查是否会形成循环依赖（简单检查：反向关联是否存在）
    const reverse = await prisma.taskRelation.findUnique({
      where: {
        blockingTaskId_blockedTaskId: {
          blockingTaskId: resolvedBlockedTaskId,
          blockedTaskId: resolvedBlockingTaskId,
        },
      },
    })

    if (reverse && relationType === 'BLOCKS') {
      return { success: false, message: '会形成循环依赖' }
    }

    const relation = await prisma.taskRelation.create({
      data: { blockingTaskId: resolvedBlockingTaskId, blockedTaskId: resolvedBlockedTaskId, relationType },
      include: {
        blockingTask: {
          select: { id: true, number: true, title: true, status: true },
        },
        blockedTask: {
          select: { id: true, number: true, title: true, status: true },
        },
      },
    })

    revalidatePath('/')
    return { success: true, relation }
  } catch (error) {
    console.error('Add task relation error:', error)
    return { success: false, message: '添加关联失败' }
  }
}

/**
 * 移除任务关联
 */
export async function removeTaskRelation(relationId: string) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    // 获取关联信息以检查权限
    const relation = await prisma.taskRelation.findUnique({
      where: { id: relationId },
      include: {
        blockingTask: {
          select: { workspaceId: true, projectId: true },
        },
      },
    })
    if (!relation) {
      return { success: false, message: '关联不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = relation.blockingTask.projectId
      ? await checkProjectPermission(session.user.id, relation.blockingTask.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, relation.blockingTask.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    await prisma.taskRelation.delete({
      where: { id: relationId },
    })

    revalidatePath('/')
    return { success: true }
  } catch (error) {
    console.error('Remove task relation error:', error)
    return { success: false, message: '移除关联失败' }
  }
}

/**
 * 更新关联类型
 */
export async function updateTaskRelationType(
  relationId: string,
  relationType: TaskRelationType
) {
  const session = await auth()
  if (!session?.user?.id) {
    return { success: false, message: '请先登录' }
  }

  try {
    // 获取关联信息以检查权限
    const existingRelation = await prisma.taskRelation.findUnique({
      where: { id: relationId },
      include: {
        blockingTask: {
          select: { workspaceId: true, projectId: true },
        },
      },
    })
    if (!existingRelation) {
      return { success: false, message: '关联不存在' }
    }

    // 检查权限：需要 TASK UPDATE 权限
    const hasPermission = existingRelation.blockingTask.projectId
      ? await checkProjectPermission(session.user.id, existingRelation.blockingTask.projectId, 'TASK', 'UPDATE')
      : await checkWorkspacePermission(session.user.id, existingRelation.blockingTask.workspaceId, 'TASK', 'UPDATE')
    if (!hasPermission) {
      return { success: false, message: '没有权限操作此任务' }
    }

    const relation = await prisma.taskRelation.update({
      where: { id: relationId },
      data: { relationType },
    })

    revalidatePath('/')
    return { success: true, relation }
  } catch (error) {
    console.error('Update task relation type error:', error)
    return { success: false, message: '更新关联类型失败' }
  }
}

/**
 * 检查任务是否被阻塞（所有阻塞它的任务是否都已完成）
 */
export async function isTaskBlocked(taskId: string): Promise<boolean> {
  try {
    const blockers = await prisma.taskRelation.findMany({
      where: {
        blockedTaskId: taskId,
        relationType: 'BLOCKS',
      },
      include: {
        blockingTask: {
          select: { status: true },
        },
      },
    })

    // 如果有任何阻塞任务未完成，则此任务被阻塞
    return blockers.some(r => r.blockingTask.status !== 'DONE')
  } catch (error) {
    console.error('Check task blocked error:', error)
    return false
  }
}

/**
 * 获取任务的阻塞状态详情
 */
export async function getTaskBlockingStatus(taskId: string) {
  try {
    const blockers = await prisma.taskRelation.findMany({
      where: {
        blockedTaskId: taskId,
        relationType: 'BLOCKS',
      },
      include: {
        blockingTask: {
          select: { id: true, title: true, status: true },
        },
      },
    })

    const pendingBlockers = blockers.filter(r => r.blockingTask.status !== 'DONE')
    const completedBlockers = blockers.filter(r => r.blockingTask.status === 'DONE')

    return {
      isBlocked: pendingBlockers.length > 0,
      pendingBlockers: pendingBlockers.map(r => r.blockingTask),
      completedBlockers: completedBlockers.map(r => r.blockingTask),
      totalBlockers: blockers.length,
    }
  } catch (error) {
    console.error('Get task blocking status error:', error)
    return {
      isBlocked: false,
      pendingBlockers: [],
      completedBlockers: [],
      totalBlockers: 0,
    }
  }
}
