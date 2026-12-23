'use server'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { UserRole } from '@prisma/client'

/**
 * 导航功能设置
 * 控制侧边栏中可选功能的显示/隐藏
 */
export interface NavigationSettings {
    weeklyPlan: boolean      // 周计划
    aiConsole: boolean       // AI 控制台
    clients: boolean         // 客户
    enterpriseLibrary: boolean // 企业资料库
    starredProjects: boolean // 星标项目
}

/**
 * 导航功能权限
 * 标识用户可以看到哪些功能入口
 */
export interface NavigationPermissions {
    canViewNavigation: boolean      // 是否可以看到导航设置入口（EXTERNAL 角色无法看到）
    canViewAiConsole: boolean       // 是否可以看到 AI 控制台入口
    canViewClients: boolean         // 是否可以看到客户入口（仅 Workspace Owner）
    canViewEnterpriseLibrary: boolean // 是否可以看到企业资料库入口（内部成员可见）
    canViewWeeklyPlan: boolean      // 是否可以看到周计划入口
    canViewStarredProjects: boolean // 是否可以看到星标项目入口
}

/**
 * 导航设置完整响应
 */
export interface NavigationSettingsResponse {
    settings: NavigationSettings
    permissions: NavigationPermissions
    role: UserRole | null
}

const DEFAULT_NAVIGATION_SETTINGS: NavigationSettings = {
    weeklyPlan: true,
    aiConsole: false,
    clients: true,
    enterpriseLibrary: false,
    starredProjects: true,
}

/**
 * 获取用户在指定工作空间的角色
 */
async function getUserWorkspaceRole(userId: string, workspaceId: string): Promise<UserRole | null> {
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })

    if (workspace?.ownerId === userId) {
        return 'OWNER'
    }

    const membership = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: { userId, workspaceId },
        },
        select: { role: true },
    })

    return membership?.role as UserRole | null
}

/**
 * 根据角色计算导航权限
 */
async function calculateNavigationPermissions(role: UserRole | null): Promise<NavigationPermissions> {
    if (!role) {
        return {
            canViewNavigation: false,
            canViewAiConsole: false,
            canViewClients: false,
            canViewEnterpriseLibrary: false,
            canViewWeeklyPlan: false,
            canViewStarredProjects: false,
        }
    }

    // EXTERNAL 角色无法看到整个导航设置入口
    if (role === 'EXTERNAL') {
        return {
            canViewNavigation: false,
            canViewAiConsole: false,
            canViewClients: false,
            canViewEnterpriseLibrary: false,
            canViewWeeklyPlan: false,
            canViewStarredProjects: false,
        }
    }

    // 只有 Workspace Owner 可以看到客户，其它内部角色只保留通用导航能力
    if (role === 'MEMBER' || role === 'ADMIN') {
        return {
            canViewNavigation: true,
            canViewAiConsole: optionalFeaturesEnabled,
            canViewClients: false,
            canViewEnterpriseLibrary: true,
            canViewWeeklyPlan: true,
            canViewStarredProjects: true,
        }
    }

    // Workspace Owner 可见全部导航，其中客户为 Owner 专属
    return {
        canViewNavigation: true,
        canViewAiConsole: optionalFeaturesEnabled,
        canViewClients: optionalFeaturesEnabled,
        canViewEnterpriseLibrary: true,
        canViewWeeklyPlan: true,
        canViewStarredProjects: true,
    }
}

/**
 * 获取用户的导航设置
 */
export async function getNavigationSettings(workspaceId?: string): Promise<NavigationSettingsResponse> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return {
                settings: DEFAULT_NAVIGATION_SETTINGS,
                permissions: {
                    canViewNavigation: false,
                    canViewAiConsole: false,
                    canViewClients: false,
                    canViewEnterpriseLibrary: false,
                    canViewWeeklyPlan: false,
                    canViewStarredProjects: false,
                },
                role: null,
            }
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

            // 如果还没有默认工作空间，获取第一个工作空间
            if (!targetWorkspaceId) {
                const membership = await prisma.workspaceMember.findFirst({
                    where: { userId },
                    select: { workspaceId: true },
                })
                targetWorkspaceId = membership?.workspaceId
            }
        }

        if (!targetWorkspaceId) {
            return {
                settings: DEFAULT_NAVIGATION_SETTINGS,
                permissions: {
                    canViewNavigation: false,
                    canViewAiConsole: false,
                    canViewClients: false,
                    canViewEnterpriseLibrary: false,
                    canViewWeeklyPlan: false,
                    canViewStarredProjects: false,
                },
                role: null,
            }
        }

        // 获取用户角色
        const role = await getUserWorkspaceRole(userId, targetWorkspaceId)

        // 计算权限
        const permissions = await calculateNavigationPermissions(role)

        // 获取用户的导航设置（存储在 UserPreference 中）
        const preference = await prisma.userPreference.findUnique({
            where: {
                userId_key: {
                    userId,
                    key: `navigation_settings_${targetWorkspaceId}`,
                },
            },
        })

        let settings = DEFAULT_NAVIGATION_SETTINGS
        if (preference?.value) {
            try {
                const savedSettings = JSON.parse(preference.value) as Partial<NavigationSettings>
                settings = {
                    weeklyPlan: savedSettings.weeklyPlan ?? true,
                    aiConsole: savedSettings.aiConsole ?? false,
                    clients: savedSettings.clients ?? true,
                    enterpriseLibrary: savedSettings.enterpriseLibrary ?? false,
                    starredProjects: savedSettings.starredProjects ?? true,
                }
            } catch (e) {
                console.warn('Failed to parse navigation_settings preference:', e)
            }
        }

        return {
            settings,
            permissions,
            role,
        }
    } catch (error) {
        console.error('获取导航设置失败:', error)
        return {
            settings: DEFAULT_NAVIGATION_SETTINGS,
            permissions: {
                canViewNavigation: false,
                canViewAiConsole: false,
                canViewClients: false,
                canViewEnterpriseLibrary: false,
                canViewWeeklyPlan: false,
                canViewStarredProjects: false,
            },
            role: null,
        }
    }
}

/**
 * 更新用户的导航设置
 */
export async function updateNavigationSettings(
    workspaceId: string,
    settings: Partial<NavigationSettings>
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id

        // 获取用户角色
        const role = await getUserWorkspaceRole(userId, workspaceId)
        if (!role) {
            return { success: false, message: '无权限访问该团队' }
        }

        // EXTERNAL 角色无法修改导航设置
        if (role === 'EXTERNAL') {
            return { success: false, message: '无权限修改导航设置' }
        }

        // 获取现有设置
        const existing = await getNavigationSettings(workspaceId)

        // 合并设置
        const newSettings: NavigationSettings = {
            weeklyPlan: settings.weeklyPlan ?? existing.settings.weeklyPlan,
            aiConsole: (optionalFeaturesEnabled ? settings.aiConsole : undefined) ?? existing.settings.aiConsole,
            clients: (optionalFeaturesEnabled ? settings.clients : undefined) ?? existing.settings.clients,
            enterpriseLibrary: settings.enterpriseLibrary ?? existing.settings.enterpriseLibrary,
            starredProjects: settings.starredProjects ?? existing.settings.starredProjects,
        }

        // 保存到数据库
        await prisma.userPreference.upsert({
            where: {
                userId_key: {
                    userId,
                    key: `navigation_settings_${workspaceId}`,
                },
            },
            update: {
                value: JSON.stringify(newSettings),
                updatedAt: new Date(),
            },
            create: {
                userId,
                key: `navigation_settings_${workspaceId}`,
                value: JSON.stringify(newSettings),
                category: 'settings',
            },
        })

        revalidatePath('/dashboard')
        revalidatePath('/settings')

        return { success: true, message: '设置已保存' }
    } catch (error) {
        console.error('更新导航设置失败:', error)
        return { success: false, message: '保存失败' }
    }
}
