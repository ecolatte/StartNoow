'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import { updateNavigationSettings, getNavigationSettings } from './navigation-settings'

/**
 * 星标项目信息
 */
export interface StarredProject {
    id: string
    name: string
    color: string | null
    identifier: string | null
    workspaceId: string
}

/**
 * 获取用户的星标项目ID列表
 */
async function getStarredProjectIds(userId: string, workspaceId: string): Promise<string[]> {
    const preference = await prisma.userPreference.findUnique({
        where: {
            userId_key: {
                userId,
                key: `starred_projects_${workspaceId}`,
            },
        },
    })

    if (!preference?.value) {
        return []
    }

    try {
        const ids = JSON.parse(preference.value)
        return Array.isArray(ids) ? ids : []
    } catch {
        return []
    }
}

/**
 * 保存用户的星标项目ID列表
 */
async function saveStarredProjectIds(userId: string, workspaceId: string, projectIds: string[]): Promise<void> {
    await prisma.userPreference.upsert({
        where: {
            userId_key: {
                userId,
                key: `starred_projects_${workspaceId}`,
            },
        },
        update: {
            value: JSON.stringify(projectIds),
            updatedAt: new Date(),
        },
        create: {
            userId,
            key: `starred_projects_${workspaceId}`,
            value: JSON.stringify(projectIds),
            category: 'starred',
        },
    })
}

/**
 * 检查项目是否已星标
 */
export async function isProjectStarred(projectId: string): Promise<boolean> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return false
        }

        // 获取项目的workspaceId
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })

        if (!project?.workspaceId) {
            return false
        }

        const starredIds = await getStarredProjectIds(session.user.id, project.workspaceId)
        return starredIds.includes(projectId)
    } catch (error) {
        console.error('检查星标状态失败:', error)
        return false
    }
}

/**
 * 切换项目的星标状态
 * 如果导航设置中星标项目未启用，会自动开启
 */
export async function toggleProjectStar(projectId: string): Promise<{
    success: boolean
    message: string
    isStarred?: boolean
    autoEnabled?: boolean  // 是否自动开启了导航设置
}> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id

        // 获取项目信息
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, workspaceId: true, name: true },
        })

        if (!project) {
            return { success: false, message: '项目不存在' }
        }

        if (!project.workspaceId) {
            return { success: false, message: '项目未关联团队' }
        }

        const workspaceId = project.workspaceId

        // 获取当前星标列表
        const starredIds = await getStarredProjectIds(userId, workspaceId)
        const isCurrentlyStarred = starredIds.includes(projectId)

        let autoEnabled = false

        // 如果要添加星标，检查导航设置是否开启
        if (!isCurrentlyStarred) {
            const navSettings = await getNavigationSettings(workspaceId)
            if (!navSettings.settings.starredProjects) {
                // 自动开启星标项目导航设置
                const updateResult = await updateNavigationSettings(workspaceId, { starredProjects: true })
                if (updateResult.success) {
                    autoEnabled = true
                }
            }
        }

        // 切换星标状态
        let newStarredIds: string[]
        if (isCurrentlyStarred) {
            // 移除星标
            newStarredIds = starredIds.filter(id => id !== projectId)
        } else {
            // 添加星标
            newStarredIds = [...starredIds, projectId]
        }

        await saveStarredProjectIds(userId, workspaceId, newStarredIds)

        revalidatePath('/dashboard')

        return {
            success: true,
            message: isCurrentlyStarred ? '已取消星标' : '已添加星标',
            isStarred: !isCurrentlyStarred,
            autoEnabled,
        }
    } catch (error) {
        console.error('切换星标状态失败:', error)
        return { success: false, message: '操作失败' }
    }
}

/**
 * 获取用户的星标项目列表
 */
export async function getStarredProjects(workspaceId?: string): Promise<StarredProject[]> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return []
        }

        const userId = session.user.id
        let targetWorkspaceId = workspaceId

        // 如果没有传入 workspaceId，获取用户的默认工作空间
        if (!targetWorkspaceId) {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { defaultWorkspaceId: true },
            })
            targetWorkspaceId = user?.defaultWorkspaceId || undefined

            if (!targetWorkspaceId) {
                const membership = await prisma.workspaceMember.findFirst({
                    where: { userId },
                    select: { workspaceId: true },
                })
                targetWorkspaceId = membership?.workspaceId
            }
        }

        if (!targetWorkspaceId) {
            return []
        }

        // 获取星标项目ID列表
        const starredIds = await getStarredProjectIds(userId, targetWorkspaceId)

        if (starredIds.length === 0) {
            return []
        }

        // 获取项目详情
        const projects = await prisma.project.findMany({
            where: {
                id: { in: starredIds },
                deletedAt: null,
            },
            select: {
                id: true,
                name: true,
                color: true,
                identifier: true,
                workspaceId: true,
            },
        })

        // 按照星标顺序排序
        const projectMap = new Map(projects.map(p => [p.id, p]))
        return starredIds
            .map(id => projectMap.get(id))
            .filter((p): p is StarredProject => p !== undefined)
    } catch (error) {
        console.error('获取星标项目失败:', error)
        return []
    }
}
