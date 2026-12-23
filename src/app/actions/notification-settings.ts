'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import {
    DEFAULT_NOTIFICATION_SETTINGS,
    NOTIFICATION_SETTINGS_KEY,
    type NotificationTypeSetting,
    type NotificationSettings,
    type NotificationType,
} from '@/lib/notification-config'

function normalizeNotificationTypeSetting(setting?: Partial<NotificationTypeSetting>): NotificationTypeSetting {
    const enabled = (setting?.toast ?? true) || (setting?.list ?? true)
    return {
        toast: enabled,
        list: enabled,
    }
}

/**
 * 获取用户的通知设置
 */
export async function getNotificationSettings(): Promise<{
    success: boolean
    settings: NotificationSettings
    message?: string
}> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return {
                success: true,
                settings: DEFAULT_NOTIFICATION_SETTINGS,
            }
        }

        const userId = session.user.id

        // 从 UserPreference 获取设置
        const preference = await prisma.userPreference.findUnique({
            where: {
                userId_key: {
                    userId,
                    key: NOTIFICATION_SETTINGS_KEY,
                },
            },
        })

        if (!preference?.value) {
            return {
                success: true,
                settings: DEFAULT_NOTIFICATION_SETTINGS,
            }
        }

        try {
            const savedSettings = JSON.parse(preference.value) as Partial<NotificationSettings>
            // 合并默认设置，确保所有字段都存在。旧版弹窗/列表拆分设置会收敛为单个开关。
            const settings: NotificationSettings = {
                TASK_ASSIGNED: normalizeNotificationTypeSetting(savedSettings.TASK_ASSIGNED),
                TEAM_INVITE: normalizeNotificationTypeSetting(savedSettings.TEAM_INVITE),
                SYSTEM_ANNOUNCEMENT: normalizeNotificationTypeSetting(savedSettings.SYSTEM_ANNOUNCEMENT),
                MENTION: normalizeNotificationTypeSetting(savedSettings.MENTION),
            }
            return { success: true, settings }
        } catch (e) {
            console.warn('Failed to parse notification_settings preference:', e)
            return { success: true, settings: DEFAULT_NOTIFICATION_SETTINGS }
        }
    } catch (error) {
        console.error('获取通知设置失败:', error)
        return {
            success: false,
            settings: DEFAULT_NOTIFICATION_SETTINGS,
            message: '获取设置失败',
        }
    }
}

/**
 * 更新用户的通知设置
 */
export async function updateNotificationSettings(
    settings: NotificationSettings
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id
        const normalizedSettings: NotificationSettings = {
            TASK_ASSIGNED: normalizeNotificationTypeSetting(settings.TASK_ASSIGNED),
            TEAM_INVITE: normalizeNotificationTypeSetting(settings.TEAM_INVITE),
            SYSTEM_ANNOUNCEMENT: normalizeNotificationTypeSetting(settings.SYSTEM_ANNOUNCEMENT),
            MENTION: normalizeNotificationTypeSetting(settings.MENTION),
        }

        // 保存到数据库
        await prisma.userPreference.upsert({
            where: {
                userId_key: {
                    userId,
                    key: NOTIFICATION_SETTINGS_KEY,
                },
            },
            update: {
                value: JSON.stringify(normalizedSettings),
                updatedAt: new Date(),
            },
            create: {
                userId,
                key: NOTIFICATION_SETTINGS_KEY,
                value: JSON.stringify(normalizedSettings),
                category: 'notifications',
            },
        })

        revalidatePath('/dashboard')
        revalidatePath('/settings')

        return { success: true, message: '设置已保存' }
    } catch (error) {
        console.error('更新通知设置失败:', error)
        return { success: false, message: '保存失败' }
    }
}

/**
 * 批量更新通知设置（全部开启/全部关闭）
 */
export async function bulkUpdateNotificationSettings(
    enabled: boolean,
    target: 'toast' | 'list' | 'all'
): Promise<{ success: boolean; message: string; settings?: NotificationSettings }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id

        // 获取当前设置
        const result = await getNotificationSettings()
        const currentSettings = result.settings

        // 更新设置
        const newSettings: NotificationSettings = { ...currentSettings }
        const types: NotificationType[] = ['TASK_ASSIGNED', 'TEAM_INVITE', 'SYSTEM_ANNOUNCEMENT', 'MENTION']

        for (const type of types) {
            if (target === 'all') {
                newSettings[type] = { toast: enabled, list: enabled }
            } else if (target === 'toast') {
                newSettings[type] = { ...newSettings[type], toast: enabled }
            } else if (target === 'list') {
                newSettings[type] = { ...newSettings[type], list: enabled }
            }
        }

        // 保存到数据库
        await prisma.userPreference.upsert({
            where: {
                userId_key: {
                    userId,
                    key: NOTIFICATION_SETTINGS_KEY,
                },
            },
            update: {
                value: JSON.stringify(newSettings),
                updatedAt: new Date(),
            },
            create: {
                userId,
                key: NOTIFICATION_SETTINGS_KEY,
                value: JSON.stringify(newSettings),
                category: 'notifications',
            },
        })

        revalidatePath('/dashboard')
        revalidatePath('/settings')

        return { success: true, message: '设置已保存', settings: newSettings }
    } catch (error) {
        console.error('批量更新通知设置失败:', error)
        return { success: false, message: '保存失败' }
    }
}
