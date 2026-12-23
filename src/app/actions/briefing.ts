'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'

/**
 * 每日早报数据结构
 */
export interface DailyBriefingData {
    // 任务相关
    todayTaskCount: number      // 今日待办任务数
    overdueTaskCount: number    // 逾期任务数
    completedTodayCount: number // 今日已完成任务数

    // 项目相关
    activeProjectCount: number  // 活跃项目数

    // 用户信息
    userName: string | null     // 用户名称

    // 时间信息
    currentHour: number         // 当前小时（用于问候语）
    isWeekend: boolean          // 是否周末
}

/**
 * 获取每日早报数据
 */
export async function getDailyBriefingData(): Promise<DailyBriefingData | null> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return null
    }

    // 获取用户的工作空间
    const workspace = await prisma.workspace.findFirst({
        where: {
            OR: [
                { ownerId: userId },
                { members: { some: { userId } } },
            ],
        },
    })

    if (!workspace) {
        return null
    }

    const workspaceId = workspace.id

    // 获取当前时间信息
    const now = new Date()
    const currentHour = now.getHours()
    const dayOfWeek = now.getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

    // 今天的开始和结束时间
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)

    // 并行查询所有数据
    const [
        todayTasks,
        overdueTasks,
        completedToday,
        activeProjects,
        user,
    ] = await Promise.all([
        // 今日待办任务（结束日期是今天且未完成）
        prisma.task.count({
            where: {
                workspaceId,
                status: { not: 'DONE' },
                dueDate: {
                    gte: todayStart,
                    lt: todayEnd,
                },
            },
        }),

        // 逾期任务（结束日期已过且未完成）
        prisma.task.count({
            where: {
                workspaceId,
                status: { not: 'DONE' },
                dueDate: {
                    lt: todayStart,
                },
            },
        }),

        // 今日已完成任务
        prisma.task.count({
            where: {
                workspaceId,
                status: 'DONE',
                updatedAt: {
                    gte: todayStart,
                    lt: todayEnd,
                },
            },
        }),

        // 活跃项目数
        prisma.project.count({
            where: {
                workspaceId,
                status: 'STARTED',
            },
        }),

        // 用户信息
        prisma.user.findUnique({
            where: { id: userId },
            select: { name: true },
        }),
    ])

    return {
        todayTaskCount: todayTasks,
        overdueTaskCount: overdueTasks,
        completedTodayCount: completedToday,
        activeProjectCount: activeProjects,
        userName: user?.name || null,
        currentHour,
        isWeekend,
    }
}
