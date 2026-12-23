'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import {
    withDynamicPermission,
    withOwnerOrDynamicPermission,
    withAuth,
    type AuthContext,
} from '@/lib/permissions/with-permission'

// ============================================
// 时间追踪 API
// ============================================

export interface TimeEntryData {
  id: string
  taskId: string
  userId: string
  description: string | null
  startedAt: Date
  endedAt: Date | null
  duration: number | null
  createdAt: Date
  user?: {
    id: string
    name: string | null
    avatarUrl: string | null
  }
}

// ============================================
// 辅助函数
// ============================================

async function getTaskScope(taskId: string): Promise<{ type: 'workspace' | 'project'; id: string }> {
    const task = await prisma.task.findUnique({
        where: { id: taskId },
        select: { workspaceId: true, projectId: true },
    })
    if (!task) {
        throw new Error('任务不存在')
    }
    return task.projectId
        ? { type: 'project', id: task.projectId }
        : { type: 'workspace', id: task.workspaceId }
}

async function getTimeEntryOwnerAndScope(entryId: string) {
    const entry = await prisma.timeEntry.findUnique({
        where: { id: entryId },
        include: {
            task: {
                select: { workspaceId: true, projectId: true },
            },
        },
    })
    if (!entry) {
        return null
    }
    return {
        ownerId: entry.userId,
        scope: entry.task.projectId
            ? { type: 'project' as const, id: entry.task.projectId }
            : { type: 'workspace' as const, id: entry.task.workspaceId },
    }
}

// ============================================
// 开始计时 - TASK UPDATE
// ============================================
export const startTimeEntry = withDynamicPermission(
    'TASK',
    'UPDATE',
    (taskId: string, _description?: string) => getTaskScope(taskId),
    async (ctx: AuthContext, taskId: string, description?: string) => {
        try {
            // 检查是否有正在进行的计时
            const activeEntry = await prisma.timeEntry.findFirst({
                where: {
                    userId: ctx.userId,
                    endedAt: null,
                },
            })

            if (activeEntry) {
                return { success: false, message: '已有正在进行的计时，请先停止' }
            }

            const entry = await prisma.timeEntry.create({
                data: {
                    taskId,
                    userId: ctx.userId,
                    description,
                    startedAt: new Date(),
                },
            })

            revalidatePath('/')
            return { success: true, entry }
        } catch (error) {
            console.error('Start time entry error:', error)
            return { success: false, message: '开始计时失败' }
        }
    }
)

// ============================================
// 停止计时 - 所有者 OR TASK UPDATE
// ============================================
export const stopTimeEntry = withOwnerOrDynamicPermission(
    'TASK',
    'UPDATE',
    (entryId: string) => getTimeEntryOwnerAndScope(entryId),
    async (_ctx: AuthContext, entryId: string) => {
        try {
            const entry = await prisma.timeEntry.findUnique({
                where: { id: entryId },
            })

            if (!entry) {
                return { success: false, message: '计时记录不存在' }
            }

            const endedAt = new Date()
            const duration = Math.round((endedAt.getTime() - entry.startedAt.getTime()) / 60000)

            const updated = await prisma.timeEntry.update({
                where: { id: entryId },
                data: { endedAt, duration },
            })

            revalidatePath('/')
            return { success: true, entry: updated }
        } catch (error) {
            console.error('Stop time entry error:', error)
            return { success: false, message: '停止计时失败' }
        }
    },
    '计时记录不存在'
)

// ============================================
// 获取当前用户正在进行的计时 - 仅认证
// ============================================
export const getActiveTimeEntry = withAuth(
    async (ctx: AuthContext) => {
        try {
            const entry = await prisma.timeEntry.findFirst({
                where: {
                    userId: ctx.userId,
                    endedAt: null,
                },
                include: {
                    task: {
                        select: { id: true, title: true },
                    },
                },
            })

            return entry
        } catch (error) {
            console.error('Get active time entry error:', error)
            return null
        }
    }
)

// ============================================
// 获取任务的时间记录 - 无需权限检查（只读）
// ============================================
export async function getTaskTimeEntries(taskId: string): Promise<TimeEntryData[]> {
    try {
        const entries = await prisma.timeEntry.findMany({
            where: { taskId },
            include: {
                user: {
                    select: { id: true, name: true, avatarUrl: true },
                },
            },
            orderBy: { startedAt: 'desc' },
        })

        return entries
    } catch (error) {
        console.error('Get task time entries error:', error)
        return []
    }
}

// ============================================
// 获取任务的总时间 - 无需权限检查（只读）
// ============================================
export async function getTaskTotalTime(taskId: string): Promise<number> {
    try {
        const result = await prisma.timeEntry.aggregate({
            where: { taskId, duration: { not: null } },
            _sum: { duration: true },
        })

        return result._sum.duration || 0
    } catch (error) {
        console.error('Get task total time error:', error)
        return 0
    }
}

// ============================================
// 手动添加时间记录 - TASK UPDATE
// ============================================
export const addTimeEntry = withDynamicPermission(
    'TASK',
    'UPDATE',
    (taskId: string, _data: { startedAt: Date; endedAt: Date; description?: string }) => getTaskScope(taskId),
    async (ctx: AuthContext, taskId: string, data: { startedAt: Date; endedAt: Date; description?: string }) => {
        try {
            const duration = Math.round((data.endedAt.getTime() - data.startedAt.getTime()) / 60000)

            const entry = await prisma.timeEntry.create({
                data: {
                    taskId,
                    userId: ctx.userId,
                    startedAt: data.startedAt,
                    endedAt: data.endedAt,
                    duration,
                    description: data.description,
                },
            })

            revalidatePath('/')
            return { success: true, entry }
        } catch (error) {
            console.error('Add time entry error:', error)
            return { success: false, message: '添加时间记录失败' }
        }
    }
)

// ============================================
// 删除时间记录 - 所有者 OR TASK DELETE
// ============================================
export const deleteTimeEntry = withOwnerOrDynamicPermission(
    'TASK',
    'DELETE',
    (entryId: string) => getTimeEntryOwnerAndScope(entryId),
    async (_ctx: AuthContext, entryId: string) => {
        try {
            await prisma.timeEntry.delete({
                where: { id: entryId },
            })

            revalidatePath('/')
            return { success: true }
        } catch (error) {
            console.error('Delete time entry error:', error)
            return { success: false, message: '删除失败' }
        }
    },
    '记录不存在'
)

// ============================================
// 更新时间记录 - 所有者 OR TASK UPDATE
// ============================================
export const updateTimeEntry = withOwnerOrDynamicPermission(
    'TASK',
    'UPDATE',
    (entryId: string, _data: { startedAt?: Date; endedAt?: Date; description?: string }) => getTimeEntryOwnerAndScope(entryId),
    async (_ctx: AuthContext, entryId: string, data: { startedAt?: Date; endedAt?: Date; description?: string }) => {
        try {
            const entry = await prisma.timeEntry.findUnique({
                where: { id: entryId },
            })

            if (!entry) {
                return { success: false, message: '记录不存在' }
            }

            const updateData: Record<string, unknown> = { ...data }

            // 重新计算时长
            if (data.startedAt || data.endedAt) {
                const startedAt = data.startedAt || entry.startedAt
                const endedAt = data.endedAt || entry.endedAt
                if (endedAt) {
                    updateData.duration = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000)
                }
            }

            const updated = await prisma.timeEntry.update({
                where: { id: entryId },
                data: updateData,
            })

            revalidatePath('/')
            return { success: true, entry: updated }
        } catch (error) {
            console.error('Update time entry error:', error)
            return { success: false, message: '更新失败' }
        }
    },
    '记录不存在'
)
