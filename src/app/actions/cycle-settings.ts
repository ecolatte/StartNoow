'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import {
    LEVEL1_REQUIREMENTS,
    LEVEL2_REQUIREMENTS,
    LEVEL3_REQUIREMENTS,
    DEFAULT_CYCLE_SETTINGS,
    type UnlockLevel,
    type UnlockStatus,
    type CycleSettings,
} from '@/types/cycle-settings-types'

// Re-export types for consumers (types are allowed in "use server" files)
export type { UnlockLevel, UnlockStatus, CycleSettings, UnlockLevelInfo } from '@/types/cycle-settings-types'

/**
 * 计算解锁等级
 */
function calculateUnlockLevel(weeksUsed: number, completedTaskCount: number): UnlockLevel {
    // Level 3: 8周 + 50任务
    if (weeksUsed >= LEVEL3_REQUIREMENTS.weeks && completedTaskCount >= LEVEL3_REQUIREMENTS.tasks) {
        return 3
    }
    // Level 2: 4周 + 25任务
    if (weeksUsed >= LEVEL2_REQUIREMENTS.weeks && completedTaskCount >= LEVEL2_REQUIREMENTS.tasks) {
        return 2
    }
    // Level 1: 1周 + 10任务
    if (weeksUsed >= LEVEL1_REQUIREMENTS.weeks && completedTaskCount >= LEVEL1_REQUIREMENTS.tasks) {
        return 1
    }
    return 0
}

/**
 * 计算下一级解锁进度
 */
function calculateProgressToNextLevel(
    currentLevel: UnlockLevel,
    weeksUsed: number,
    completedTaskCount: number
): { progress: number; requirements?: { weeks: number; tasks: number } } {
    if (currentLevel >= 3) {
        return { progress: 100 }
    }

    const requirements = currentLevel === 0 ? LEVEL1_REQUIREMENTS :
        currentLevel === 1 ? LEVEL2_REQUIREMENTS :
            LEVEL3_REQUIREMENTS

    // 计算周数进度 (0-50%)
    const weeksProgress = Math.min(50, (weeksUsed / requirements.weeks) * 50)
    // 计算任务进度 (0-50%)
    const tasksProgress = Math.min(50, (completedTaskCount / requirements.tasks) * 50)

    return {
        progress: Math.round(weeksProgress + tasksProgress),
        requirements,
    }
}

/**
 * 获取用户的周计划设置
 */
export async function getCycleSettings(): Promise<CycleSettings> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return DEFAULT_CYCLE_SETTINGS
        }

        const userId = session.user.id

        // 获取用户信息
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { createdAt: true }
        })

        // 获取用户已完成的任务数量
        const completedTaskCount = await prisma.task.count({
            where: {
                OR: [
                    { assigneeId: userId },
                    { creatorId: userId }
                ],
                status: 'DONE'
            }
        })

        const joinedAt = user?.createdAt || new Date()
        const now = new Date()
        const weeksUsed = Math.floor((now.getTime() - joinedAt.getTime()) / (7 * 24 * 60 * 60 * 1000))

        // 计算解锁等级
        const currentLevel = calculateUnlockLevel(weeksUsed, completedTaskCount)
        const { progress, requirements } = calculateProgressToNextLevel(currentLevel, weeksUsed, completedTaskCount)

        // 从 UserPreference 获取已保存的设置
        const preference = await prisma.userPreference.findUnique({
            where: {
                userId_key: {
                    userId,
                    key: 'cycle_settings'
                }
            }
        })

        // 获取已保存的等级和提示卡片状态
        let savedLevel = 0
        let unlockCardDismissed = false
        let savedSettings: Partial<CycleSettings> = {}

        if (preference?.value) {
            try {
                savedSettings = JSON.parse(preference.value) as Partial<CycleSettings>
                savedLevel = savedSettings.unlockStatus?.level ?? 0
                unlockCardDismissed = savedSettings.unlockStatus?.unlockCardDismissed ?? false
            } catch (e) {
                console.warn('Failed to parse cycle_settings preference:', e);
                // 发生解析错误时，将忽略旧设置，使用默认值
            }
        }

        // 检测是否刚刚解锁了新等级
        const justUnlocked = currentLevel > savedLevel && currentLevel >= 1

        // 如果刚刚解锁，重置提示卡片状态
        if (justUnlocked) {
            unlockCardDismissed = false
        }

        const unlockStatus: UnlockStatus = {
            level: currentLevel,
            joinedAt: joinedAt.toISOString(),
            weeksUsed,
            completedTaskCount,
            progressToNextLevel: progress,
            nextLevelRequirements: requirements,
            justUnlocked,
            unlockCardDismissed,
        }

        return {
            enabled: savedSettings.enabled ?? true,
            autoAdjustTasks: savedSettings.autoAdjustTasks ?? false,
            unlockStatus,
        }
    } catch (error) {
        console.error('获取周计划设置失败:', error)
        return DEFAULT_CYCLE_SETTINGS
    }
}

/**
 * 更新用户的周计划设置
 */
export async function updateCycleSettings(
    settings: Partial<Omit<CycleSettings, 'unlockStatus'>> & { unlockCardDismissed?: boolean }
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id

        // 获取现有设置
        const existing = await getCycleSettings()

        // 如果用户尝试开启功能但等级不足，需要验证
        if (settings.enabled === true && existing.unlockStatus.level < 1) {
            return {
                success: false,
                message: '周计划功能尚未解锁，请继续使用以积累数据'
            }
        }

        // 合并设置
        const newSettings = {
            enabled: settings.enabled ?? existing.enabled,
            autoAdjustTasks: settings.autoAdjustTasks ?? existing.autoAdjustTasks,
            unlockStatus: {
                ...existing.unlockStatus,
                unlockCardDismissed: settings.unlockCardDismissed ?? existing.unlockStatus.unlockCardDismissed,
                justUnlocked: false, // 保存后清除刚刚解锁状态
            }
        }

        // 保存到数据库
        await prisma.userPreference.upsert({
            where: {
                userId_key: {
                    userId,
                    key: 'cycle_settings'
                }
            },
            update: {
                value: JSON.stringify(newSettings),
                updatedAt: new Date()
            },
            create: {
                userId,
                key: 'cycle_settings',
                value: JSON.stringify(newSettings),
                category: 'settings'
            }
        })

        revalidatePath('/dashboard')
        revalidatePath('/settings')

        return { success: true, message: '设置已保存' }
    } catch (error) {
        console.error('更新周计划设置失败:', error)
        return { success: false, message: '保存失败' }
    }
}

/**
 * 关闭解锁提示卡片
 */
export async function dismissUnlockCard(): Promise<{ success: boolean }> {
    try {
        const result = await updateCycleSettings({ unlockCardDismissed: true })
        return { success: result.success }
    } catch (error) {
        console.error('关闭解锁提示卡片失败:', error)
        return { success: false }
    }
}

/**
 * 检查周计划功能是否可用
 */
export async function checkCycleAvailability(): Promise<{
    enabled: boolean
    level: UnlockLevel
    canEnable: boolean
    message?: string
}> {
    const settings = await getCycleSettings()
    const { level, completedTaskCount, weeksUsed, progressToNextLevel } = settings.unlockStatus

    if (level < 1) {
        const remainingTasks = Math.max(0, LEVEL1_REQUIREMENTS.tasks - completedTaskCount)
        const remainingWeeks = Math.max(0, LEVEL1_REQUIREMENTS.weeks - weeksUsed)

        let message = '周计划功能预训练中'
        if (remainingWeeks > 0 && remainingTasks > 0) {
            message = `还需 ${remainingWeeks} 周并完成 ${remainingTasks} 个任务`
        } else if (remainingWeeks > 0) {
            message = `还需 ${remainingWeeks} 周`
        } else if (remainingTasks > 0) {
            message = `还需完成 ${remainingTasks} 个任务`
        }

        return {
            enabled: false,
            level: 0,
            canEnable: false,
            message: `${message} (进度 ${progressToNextLevel}%)`
        }
    }

    return {
        enabled: settings.enabled,
        level,
        canEnable: true,
    }
}
