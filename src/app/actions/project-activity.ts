'use server'

import { prisma, Prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'

// 活动类型
export type ProjectActivityAction =
    | 'CREATED'
    | 'UPDATED'
    | 'STATUS_CHANGED'
    | 'MEMBER_ADDED'
    | 'MEMBER_REMOVED'
    | 'PHASE_ADDED'
    | 'PHASE_UPDATED'
    | 'PHASE_DELETED'
    | 'PHASE_REORDERED'
    | 'LABEL_ADDED'
    | 'LABEL_REMOVED'
    | 'TASK_ADDED'
    | 'SUBTASK_ADDED'
    | 'TASK_COMPLETED'
    | 'COMMENT_ADDED'

export interface ProjectActivityData {
    id: string
    projectId: string
    userId: string
    action: string
    field: string | null
    oldValue: string | null
    newValue: string | null
    metadata: any
    createdAt: Date
    user?: {
        id: string
        name: string | null
        avatarUrl: string | null
    }
}

/**
 * 记录项目活动
 */
export async function logProjectActivity(
    projectId: string,
    action: ProjectActivityAction,
    options?: {
        field?: string
        oldValue?: string
        newValue?: string
        metadata?: Record<string, any>
    }
) {
    const session = await auth()
    if (!session?.user?.id) return

    try {
        await prisma.projectActivity.create({
            data: {
                projectId,
                userId: session.user.id,
                action,
                field: options?.field || null,
                oldValue: options?.oldValue || null,
                newValue: options?.newValue || null,
                metadata: options?.metadata ?? Prisma.JsonNull,
            },
        })
    } catch (error) {
        console.error('Failed to log project activity:', error)
    }
}

/**
 * 获取项目活动列表
 */
export async function getProjectActivities(
    projectId: string,
    options?: {
        limit?: number
        offset?: number
    }
): Promise<{ success: boolean; activities: ProjectActivityData[]; total: number }> {
    try {
        const [activities, total] = await Promise.all([
            prisma.projectActivity.findMany({
                where: { projectId },
                orderBy: { createdAt: 'desc' },
                take: options?.limit || 50,
                skip: options?.offset || 0,
                // 不需要 include，用户信息通过下面的批量查询获取
            }),
            prisma.projectActivity.count({ where: { projectId } }),
        ])

        // 获取用户信息
        const userIds = [...new Set(activities.map(a => a.userId))]
        const users = await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true, avatarUrl: true },
        })
        const userMap = new Map(users.map(u => [u.id, u]))

        return {
            success: true,
            activities: activities.map(a => ({
                id: a.id,
                projectId: a.projectId,
                userId: a.userId,
                action: a.action,
                field: a.field,
                oldValue: a.oldValue,
                newValue: a.newValue,
                metadata: a.metadata,
                createdAt: a.createdAt,
                user: userMap.get(a.userId),
            })),
            total,
        }
    } catch (error) {
        console.error('Failed to get project activities:', error)
        return { success: false, activities: [], total: 0 }
    }
}
