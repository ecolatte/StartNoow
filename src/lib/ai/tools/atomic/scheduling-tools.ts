import { z } from 'zod/v4'
import { getDailyScheduler } from '@/lib/ai/intelligence'
import { formatMonthDayWithChineseWeekday } from '@/lib/chinese-weekday'
import { parseDateTimeInput } from './task-input-parsers'
import type {
    ToolDefinition,
    ToolExecutionContext,
    ToolResult,
} from '../types'
import {
    buildSuccessResult,
    buildErrorResult,
} from '../result-builder'

/**
 * 每日调度工具集
 */

// ============================================
// scheduleTask - 智能调度单个任务
// ============================================

export const scheduleTask: ToolDefinition = {
    name: 'scheduleTask',
    description: '智能调度单个任务到合适的时间槽。系统会根据任务类型、优先级、以及用户的时间偏好（如工作习惯、能量模式）自动选择最佳的开始和结束时间。',
    type: 'atomic',
    parameters: {
        taskId: {
            type: 'string',
            description: '任务 ID',
            required: true,
        },
    },
    execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
        try {
            const taskId = params.taskId as string
            if (!taskId) return buildErrorResult('缺少 taskId 参数', 'Missing taskId')

            const scheduler = getDailyScheduler()

            // 检查用户是否启用了智能规划
            const preferences = await scheduler.getSchedulingPreferences(context.userId)
            if (!preferences.autoScheduleEnabled) {
                return buildSuccessResult(
                    '智能任务规划已关闭。如需启用，请在设置 > AI 选项中开启"智能任务规划"。',
                    { skipped: true, reason: 'autoScheduleEnabled is false' }
                )
            }

            const result = await scheduler.scheduleTask(taskId, context.userId)

            if (result.success) {
                return buildSuccessResult(
                    `任务已自动调度到 ${result.scheduledStart?.toLocaleString()} - ${result.scheduledEnd?.toLocaleString()}`,
                    result
                )
            } else {
                return buildErrorResult(
                    `调度失败：${result.reasoning}`,
                    result.reasoning
                )
            }
        } catch (error) {
            return buildErrorResult(
                `调度异常：${error instanceof Error ? error.message : String(error)}`,
                String(error)
            )
        }
    },
}


// ============================================
// scheduleDayTasks - 批量规划（内部使用）
// ============================================

export const scheduleDayTasks: ToolDefinition = {
    name: 'scheduleDayTasks',
    description: '内部工具：批量规划指定日期的所有未安排任务。',
    type: 'atomic',
    parameters: {
        date: {
            type: 'string',
            description: '日期 (ISO 8601 YYYY-MM-DD 或自然语言如 "今天", "明天")',
            default: '今天',
        },
    },
    execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
        try {
            const dateStr = (params.date as string) || 'today'

            // 使用统一的日期解析函数，支持更多自然语言格式
            let date: Date
            if (dateStr === 'today' || dateStr === '今天') {
                date = new Date()
            } else if (dateStr === 'tomorrow' || dateStr === '明天') {
                date = new Date()
                date.setDate(date.getDate() + 1)
            } else {
                const parsed = parseDateTimeInput(dateStr, { defaultHour: 0, defaultMinute: 0 })
                date = parsed || new Date()
            }

            const scheduler = getDailyScheduler()
            const result = await scheduler.scheduleDayTasks(context.userId, date)

            if (result.success) {
                return buildSuccessResult(
                    `已成功规划 ${result.scheduledTasks} 个任务，${result.failedTasks} 个任务未能安排。`,
                    result
                )
            } else {
                return buildErrorResult(
                    `规划失败：${result.message}`,
                    result.message
                )
            }
        } catch (error) {
            return buildErrorResult(
                `规划异常：${error instanceof Error ? error.message : String(error)}`,
                String(error)
            )
        }
    },
}

// ============================================
// getSchedulingPreferences - 获取调度偏好
// ============================================

export const getSchedulingPreferences: ToolDefinition = {
    name: 'getSchedulingPreferences',
    description: '获取用户的日程调度偏好设置，包括工作时间、休息时间、能量模式等。',
    type: 'atomic',
    parameters: {},
    execute: async (_params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
        try {
            const scheduler = getDailyScheduler()
            const prefs = await scheduler.getSchedulingPreferences(context.userId)
            return buildSuccessResult('获取成功', prefs)
        } catch (error) {
            return buildErrorResult(
                `获取偏好失败：${error instanceof Error ? error.message : String(error)}`,
                String(error)
            )
        }
    },
}

// ============================================
// updateSchedulingPreferences - 更新调度偏好
// ============================================

export const updateSchedulingPreferences: ToolDefinition = {
    name: 'updateSchedulingPreferences',
    description: '更新用户的日程调度偏好设置。',
    type: 'atomic',
    parameters: {
        workingHoursStart: { type: 'string', description: '工作开始时间 (HH:mm)' },
        workingHoursEnd: { type: 'string', description: '工作结束时间 (HH:mm)' },
        lunchTimeStart: { type: 'string', description: '午餐开始时间 (HH:mm)' },
        lunchTimeEnd: { type: 'string', description: '午餐结束时间 (HH:mm)' },
        energyPattern: {
            type: 'string',
            description: '能量模式 (MORNING_PERSON / NIGHT_OWL / BALANCED)',
            enum: ['MORNING_PERSON', 'NIGHT_OWL', 'BALANCED']
        },
        autoScheduleEnabled: { type: 'boolean', description: '是否启用自动调度' },
    },
    execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
        try {
            // 直接使用 prisma 更新用户调度偏好
            const { prisma } = await import('@/lib/prisma')

            // 构建类型安全的更新数据
            const updateData: Partial<{
                workingHoursStart: string
                workingHoursEnd: string
                lunchTimeStart: string
                lunchTimeEnd: string
                energyPattern: string
                autoScheduleEnabled: boolean
            }> = {}

            if (params.workingHoursStart) updateData.workingHoursStart = params.workingHoursStart as string
            if (params.workingHoursEnd) updateData.workingHoursEnd = params.workingHoursEnd as string
            if (params.lunchTimeStart) updateData.lunchTimeStart = params.lunchTimeStart as string
            if (params.lunchTimeEnd) updateData.lunchTimeEnd = params.lunchTimeEnd as string
            if (params.energyPattern) updateData.energyPattern = params.energyPattern as string
            if (typeof params.autoScheduleEnabled === 'boolean') {
                updateData.autoScheduleEnabled = params.autoScheduleEnabled
            }

            await prisma.userAIProfile.upsert({
                where: { userId: context.userId },
                create: {
                    userId: context.userId,
                    ...updateData
                },
                update: updateData
            })

            return buildSuccessResult('偏好设置已更新', updateData)
        } catch (error) {
            return buildErrorResult(
                `更新偏好失败：${error instanceof Error ? error.message : String(error)}`,
                String(error)
            )
        }
    },
}

// ============================================
// 辅助函数：生成日程报告
// ============================================

interface ScheduleReportData {
    date: Date
    totalTasks: number
    scheduledTasks: number
    failedTasks: number
    results: Array<{
        success: boolean
        scheduledStart?: Date
        scheduledEnd?: Date
        suggestedPriority?: string
        reasoning?: string
    }>
    preferences: {
        workingHoursStart: string
        workingHoursEnd: string
        energyPattern: string
    }
}

function generateScheduleReport(data: ScheduleReportData): string {
    const { date, totalTasks, scheduledTasks, failedTasks, results, preferences } = data

    const dateStr = formatMonthDayWithChineseWeekday(date)

    // 计算时间利用率
    const utilizationRate = totalTasks > 0 ? Math.round((scheduledTasks / totalTasks) * 100) : 0

    // 按时间段分组
    const morningTasks: typeof results = []
    const afternoonTasks: typeof results = []
    const eveningTasks: typeof results = []

    results.filter(r => r.success && r.scheduledStart).forEach(result => {
        const hour = result.scheduledStart!.getHours()
        if (hour >= 6 && hour < 12) {
            morningTasks.push(result)
        } else if (hour >= 12 && hour < 18) {
            afternoonTasks.push(result)
        } else {
            eveningTasks.push(result)
        }
    })

    // 生成报告
    let report = `# 📅 ${dateStr}的日程规划\n\n`

    report += `## 📊 规划概览\n\n`
    report += `- **总任务数**: ${totalTasks} 个\n`
    report += `- **成功规划**: ${scheduledTasks} 个 ✓\n`
    report += `- **未能安排**: ${failedTasks} 个 ${failedTasks > 0 ? '⚠️' : ''}\n`
    report += `- **时间利用率**: ${utilizationRate}%\n`
    report += `- **工作时间**: ${preferences.workingHoursStart} - ${preferences.workingHoursEnd}\n`
    report += `- **能量模式**: ${preferences.energyPattern === 'MORNING_PERSON' ? '早起型 🌅' : preferences.energyPattern === 'NIGHT_OWL' ? '夜猫子型 🌙' : '平衡型 ⚖️'}\n\n`

    // 详细日程
    report += `## ⏰ 详细日程\n\n`

    if (morningTasks.length > 0) {
        report += `### 上午 (06:00 - 12:00)\n\n`
        morningTasks.forEach(task => {
            const start = task.scheduledStart!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const end = task.scheduledEnd!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const priority = task.suggestedPriority || 'MEDIUM'
            const emoji = priority === 'URGENT' ? '🔴' : priority === 'HIGH' ? '🟠' : priority === 'MEDIUM' ? '🟡' : '🟢'
            report += `- **${start} - ${end}** ${emoji} [${priority}]\n`
        })
        report += `\n`
    }

    if (afternoonTasks.length > 0) {
        report += `### 下午 (12:00 - 18:00)\n\n`
        afternoonTasks.forEach(task => {
            const start = task.scheduledStart!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const end = task.scheduledEnd!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const priority = task.suggestedPriority || 'MEDIUM'
            const emoji = priority === 'URGENT' ? '🔴' : priority === 'HIGH' ? '🟠' : priority === 'MEDIUM' ? '🟡' : '🟢'
            report += `- **${start} - ${end}** ${emoji} [${priority}]\n`
        })
        report += `\n`
    }

    if (eveningTasks.length > 0) {
        report += `### 晚上 (18:00 - 23:00)\n\n`
        eveningTasks.forEach(task => {
            const start = task.scheduledStart!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const end = task.scheduledEnd!.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
            const priority = task.suggestedPriority || 'MEDIUM'
            const emoji = priority === 'URGENT' ? '🔴' : priority === 'HIGH' ? '🟠' : priority === 'MEDIUM' ? '🟡' : '🟢'
            report += `- **${start} - ${end}** ${emoji} [${priority}]\n`
        })
        report += `\n`
    }

    // 未安排的任务
    if (failedTasks > 0) {
        report += `## ⚠️ 未能安排的任务\n\n`
        const failedResults = results.filter(r => !r.success)
        failedResults.forEach((result, index) => {
            report += `${index + 1}. **未安排** - ${result.reasoning || '时间槽不足'}\n`
        })
        report += `\n`
    }

    // 优化建议
    report += `## 💡 优化建议\n\n`
    if (utilizationRate >= 90) {
        report += `- 日程已接近满载，建议预留一些缓冲时间应对突发情况\n`
    } else if (utilizationRate < 50) {
        report += `- 还有较多空闲时间，可以考虑安排一些低优先级的任务\n`
    }

    if (failedTasks > 0) {
        report += `- 有 ${failedTasks} 个任务未能安排，建议调整优先级或推迟到其他日期\n`
    }

    if (preferences.energyPattern === 'MORNING_PERSON') {
        report += `- 您是早起型，建议将重要任务安排在上午\n`
    } else if (preferences.energyPattern === 'NIGHT_OWL') {
        report += `- 您是夜猫子型，建议将创造性工作安排在下午和晚上\n`
    }

    return report
}

// ============================================
// ⚠️ DEPRECATED: skill_daily_scheduler
// ============================================
// 
// 此工具已废弃！Skill 现在使用 Prompt 扩展模式：
// - Router 识别 Skill → SkillContextBuilder 扩展 System Prompt → 主 Agent 直接执行
// - 不再需要通过 skill_xxx 工具调用
// 
// 保留此注释用于迁移参考，实际工具定义已移除
// 如需恢复旧模式，请参考 git 历史
//

export const schedulingTools = [
    scheduleTask,
    getSchedulingPreferences,
    updateSchedulingPreferences,
    // skillDailyScheduler - DEPRECATED: 使用 Prompt 扩展模式
]
