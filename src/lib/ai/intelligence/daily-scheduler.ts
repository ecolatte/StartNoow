import { prisma } from '@/lib/prisma'
import {
    SchedulingPreferences,
    TimeSlot,
    TaskType,
    EnergyLevel,
    ScheduleTaskContext,
    ScheduleResult,
    DailySchedulerConfig,
    BatchScheduleResult,
    TaskTypeTimePreference,
} from './types'
import {
    addMinutes,
    differenceInMinutes,
    format,
    isSameDay,
    parse,
    setHours,
    setMinutes,
    startOfDay,
    areIntervalsOverlapping,
} from 'date-fns'

/**
 * 每日任务调度器
 * 负责智能规划每日任务时间表
 */
export class DailyScheduler {
    private static instance: DailyScheduler

    private defaultConfig: DailySchedulerConfig = {
        enabled: true,
        minConfidenceThreshold: 0.6,
        minSlotDuration: 30, // 最小 30 分钟
        bufferBetweenTasks: 10, // 10 分钟缓冲
        considerEnergyLevel: true,
        autoSetPriority: true,
    }

    private constructor() { }

    public static getInstance(): DailyScheduler {
        if (!DailyScheduler.instance) {
            DailyScheduler.instance = new DailyScheduler()
        }
        return DailyScheduler.instance
    }

    /**
     * 获取用户调度偏好
     */
    async getSchedulingPreferences(userId: string): Promise<SchedulingPreferences> {
        const profile = await prisma.userAIProfile.findUnique({
            where: { userId },
        })

        if (!profile) {
            // 默认偏好
            return {
                workingHoursStart: '09:00',
                workingHoursEnd: '18:00',
                lunchTimeStart: '12:00',
                lunchTimeEnd: '13:00',
                sleepTimeStart: '23:00',
                wakeUpTime: '07:00',
                energyPattern: 'BALANCED',
                peakProductivityHours: [9, 10, 11, 14, 15, 16],
                autoScheduleEnabled: false,
                defaultTaskDuration: 30,
            }
        }

        // 从 profile 转换
        return {
            workingHoursStart: profile.workingHoursStart || '09:00',
            workingHoursEnd: profile.workingHoursEnd || '18:00',
            lunchTimeStart: profile.lunchTimeStart || '12:00',
            lunchTimeEnd: profile.lunchTimeEnd || '13:00',
            sleepTimeStart: profile.sleepTimeStart || '23:00',
            wakeUpTime: profile.wakeUpTime || '07:00',
            energyPattern: (profile.energyPattern as any) || 'BALANCED',
            peakProductivityHours: profile.peakProductivityHours?.length
                ? profile.peakProductivityHours
                : [9, 10, 11, 14, 15, 16],
            autoScheduleEnabled: profile.autoScheduleEnabled ?? false,
            defaultTaskDuration: profile.defaultTaskDuration || 60,
            taskTypeTimePreferences: profile.taskTypeTimePreferences
                ? (profile.taskTypeTimePreferences as unknown as Record<TaskType, TaskTypeTimePreference>)
                : undefined,
        }
    }

    /**
     * 计算某天的可用时间槽
     */
    async getAvailableTimeSlots(userId: string, date: Date): Promise<TimeSlot[]> {
        const prefs = await this.getSchedulingPreferences(userId)
        const dayStart = startOfDay(date)
        const now = new Date()
        const isToday = isSameDay(date, now)

        // 1. 获取当天的所有固定事件（已有任务、会议等）
        // 这里简单地查询当天已有 startTime 和 endTime 的任务
        const existingTasks = await prisma.task.findMany({
            where: {
                workspace: { members: { some: { userId } } }, // 简化：用户所在的所有工作区的任务，且指派给该用户的
                assigneeId: userId,
                startTime: {
                    gte: dayStart,
                    lt: addMinutes(dayStart, 24 * 60),
                },
                endTime: { not: null },
            },
            select: { startTime: true, endTime: true, title: true },
        })

        // 解析时间字符串为 Date 对象 (基于当天的日期)
        const parseTime = (timeStr: string) => {
            const [hours, minutes] = timeStr.split(':').map(Number)
            return setMinutes(setHours(dayStart, hours), minutes)
        }

        let workStart = parseTime(prefs.workingHoursStart)
        const workEnd = parseTime(prefs.workingHoursEnd)
        let lunchStart = parseTime(prefs.lunchTimeStart)
        const lunchEnd = parseTime(prefs.lunchTimeEnd)

        // 如果是今天，过滤掉已经过去的时间
        if (isToday) {
            // 添加缓冲时间（从当前时间往后推 5 分钟）
            const effectiveNow = addMinutes(now, 5)

            // 如果当前时间已经超过工作结束时间，返回空数组
            if (effectiveNow >= workEnd) {
                return []
            }

            // 调整工作开始时间为当前时间（如果当前时间更晚）
            if (effectiveNow > workStart) {
                workStart = effectiveNow
            }

            // 如果当前时间已经超过午餐开始时间，调整午餐开始时间
            if (effectiveNow > lunchStart) {
                lunchStart = effectiveNow
            }
        }

        // 2. 初始化工作时间段
        let availableSlots: TimeSlot[] = []

        // 上午段（只有当工作开始时间早于午餐开始时间才添加）
        if (workStart < lunchStart && differenceInMinutes(lunchStart, workStart) > 0) {
            availableSlots.push({
                start: workStart,
                end: lunchStart,
                type: 'work',
                energyLevel: 'high', // 默认假设上午高效
                durationMinutes: differenceInMinutes(lunchStart, workStart),
            })
        }

        // 下午段（只有当午餐结束时间早于工作结束时间才添加）
        // 如果是今天且当前时间已超过午餐结束时间，从当前时间开始
        let afternoonStart = lunchEnd
        if (isToday && now > lunchEnd) {
            afternoonStart = addMinutes(now, 5)
        }

        if (afternoonStart < workEnd && differenceInMinutes(workEnd, afternoonStart) > 0) {
            availableSlots.push({
                start: afternoonStart,
                end: workEnd,
                type: 'work',
                energyLevel: 'medium', // 默认假设下午中等
                durationMinutes: differenceInMinutes(workEnd, afternoonStart),
            })
        }

        // 3. 扣除已有任务占用的时间
        const finalSlots: TimeSlot[] = []

        for (const slot of availableSlots) {
            let currentStart = slot.start
            const slotEnd = slot.end

            // 找到与当前 slot 有重叠的任务，按开始时间排序
            const overlappingTasks = existingTasks
                .filter(task => {
                    if (!task.startTime || !task.endTime) return false
                    return areIntervalsOverlapping(
                        { start: slot.start, end: slot.end },
                        { start: task.startTime, end: task.endTime }
                    )
                })
                .sort((a, b) => a.startTime!.getTime() - b.startTime!.getTime())

            for (const task of overlappingTasks) {
                if (!task.startTime || !task.endTime) continue

                // 如果任务开始时间在 currentStart 之后，说明中间有空隙
                if (task.startTime > currentStart) {
                    const duration = differenceInMinutes(task.startTime, currentStart)
                    if (duration >= this.defaultConfig.minSlotDuration) {
                        finalSlots.push({
                            ...slot,
                            start: currentStart,
                            end: task.startTime,
                            durationMinutes: duration,
                        })
                    }
                }
                // 更新 currentStart 为任务结束时间（加上缓冲）
                currentStart = addMinutes(task.endTime, this.defaultConfig.bufferBetweenTasks)
            }

            // 处理最后一个任务之后的剩余时间
            if (currentStart < slotEnd) {
                const duration = differenceInMinutes(slotEnd, currentStart)
                if (duration >= this.defaultConfig.minSlotDuration) {
                    finalSlots.push({
                        ...slot,
                        start: currentStart,
                        end: slotEnd,
                        durationMinutes: duration,
                    })
                }
            }
        }

        return finalSlots
    }

    /**
     * 检测任务类型
     */
    detectTaskType(title: string, description?: string): TaskType {
        const text = `${title} ${description || ''}`.toLowerCase()

        if (text.includes('会议') || text.includes('meeting') || text.includes('讨论') || text.includes('sync')) {
            return 'meeting'
        }
        if (text.includes('设计') || text.includes('design') || text.includes('ui') || text.includes('ux')) {
            return 'design'
        }
        if (text.includes('文档') || text.includes('doc') || text.includes('spec') || text.includes('wiki')) {
            return 'documentation'
        }
        if (text.includes('评审') || text.includes('review') || text.includes('pr ')) {
            return 'review'
        }
        if (
            text.includes('开发') ||
            text.includes('dev') ||
            text.includes('api') ||
            text.includes('bug') ||
            text.includes('fix') ||
            text.includes('feat')
        ) {
            return 'development'
        }
        if (text.includes('调研') || text.includes('research') || text.includes('分析')) {
            return 'research'
        }
        if (text.includes('计划') || text.includes('plan') || text.includes('roadmap')) {
            return 'planning'
        }
        if (text.includes('整理') || text.includes('报销') || text.includes('admin')) {
            return 'admin'
        }

        return 'other'
    }

    /**
     * 计算任务紧急度分数 (0-100)
     */
    async calculateUrgency(task: ScheduleTaskContext, profile: SchedulingPreferences): Promise<number> {
        let score = 0

        // 1. 截止日期分数
        if (task.dueDate) {
            const now = new Date()
            const hoursUntilDue = differenceInMinutes(task.dueDate, now) / 60
            if (hoursUntilDue <= 4) score += 40
            else if (hoursUntilDue <= 24) score += 30
            else if (hoursUntilDue <= 72) score += 20
            else score += 10
        }

        // 2. 优先级映射
        const priorityMap: Record<string, number> = {
            URGENT: 20,
            HIGH: 15,
            MEDIUM: 10,
            LOW: 5,
            NONE: 0,
        }
        if (task.priority && priorityMap[task.priority]) {
            score += priorityMap[task.priority]
        }

        // 3. 阻塞关系 (查询数据库)
        // 这里简化处理，假设如果有依赖关系，会增加分数
        const dependencyCount = await prisma.taskRelation.count({
            where: { blockingTaskId: task.taskId }, // 这个任务阻塞了多少其他任务
        })
        if (dependencyCount > 0) {
            score += 15
        }

        return Math.min(score, 100)
    }

    /**
     * 自动调度单个任务
     * @param taskId 任务ID
     * @param userId 用户ID  
     * @param targetDate 可选：目标日期，如果指定则在该日期及之后查找时间槽
     */
    async scheduleTask(taskId: string, userId: string, targetDate?: Date): Promise<ScheduleResult> {
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { project: true },
        })

        if (!task) {
            throw new Error(`Task ${taskId} not found`)
        }

        // 如果任务已经有时间，跳过
        if (task.startTime && task.endTime) {
            return {
                success: false,
                taskId,
                reasoning: 'Task is already scheduled',
                confidence: 1,
                appliedAutoSchedule: false,
            }
        }

        // 准备上下文
        const context: ScheduleTaskContext = {
            taskId: task.id,
            title: task.title,
            description: task.description || undefined,
            priority: task.priority,
            estimate: task.estimate || undefined,
            dueDate: task.dueDate || undefined,
            projectId: task.projectId || undefined,
            projectName: task.project?.name,
            userId,
            workspaceId: task.workspaceId,
        }

        const prefs = await this.getSchedulingPreferences(userId)
        const taskType = this.detectTaskType(context.title, context.description)
        const durationMinutes = (context.estimate ? context.estimate * 60 : prefs.defaultTaskDuration) || 30

        // 计算紧急度和优先级
        const urgencyScore = await this.calculateUrgency(context, prefs)
        let suggestedPriority = task.priority
        if (this.defaultConfig.autoSetPriority && urgencyScore >= 45 && task.priority === 'NONE') {
            if (urgencyScore >= 60) suggestedPriority = 'URGENT'
            else if (urgencyScore >= 45) suggestedPriority = 'HIGH'
        }

        // 确定开始查找的日期
        const startDate = targetDate ? startOfDay(targetDate) : new Date()

        // 在指定日期及之后的2天内查找时间槽
        let slots = await this.getAvailableTimeSlots(userId, startDate)
        let currentDate = startDate

        let bestSlot = this.findBestTimeSlot(taskType, slots, durationMinutes)

        // 如果第一天没有足够的时间槽，尝试第二天
        if (!bestSlot) {
            const nextDay = addMinutes(currentDate, 24 * 60)
            slots = await this.getAvailableTimeSlots(userId, nextDay)
            bestSlot = this.findBestTimeSlot(taskType, slots, durationMinutes)
            currentDate = nextDay
        }

        if (bestSlot) {
            // 找到时间槽，更新任务
            const startTime = bestSlot.start
            const endTime = addMinutes(startTime, durationMinutes)

            await prisma.task.update({
                where: { id: taskId },
                data: {
                    startTime,
                    endTime,
                    priority: suggestedPriority,
                },
            })

            return {
                success: true,
                taskId,
                scheduledStart: startTime,
                scheduledEnd: endTime,
                suggestedPriority: suggestedPriority !== task.priority ? suggestedPriority : undefined,
                confidence: 0.85,
                reasoning: `Scheduled based on task type '${taskType}' and available slots on ${format(
                    currentDate,
                    'yyyy-MM-dd'
                )}`,
                appliedAutoSchedule: true,
            }
        }

        const dateRange = targetDate
            ? `starting from ${format(startDate, 'yyyy-MM-dd')}`
            : 'in next 2 days'

        return {
            success: false,
            taskId,
            reasoning: `No suitable time slot found ${dateRange}`,
            confidence: 0.5,
            appliedAutoSchedule: true,
        }
    }

    /**
     * 寻找最佳时间槽
     * 优先匹配足够长的时间槽，如果没有则降级到最长的可用时间槽
     */
    private findBestTimeSlot(
        _taskType: TaskType,
        slots: TimeSlot[],
        durationMinutes: number
    ): TimeSlot | null {
        if (slots.length === 0) return null

        // 按时长降序排序，优先选择更长的时间槽
        const sortedSlots = [...slots].sort((a, b) => b.durationMinutes - a.durationMinutes)

        // 优先：找到时长足够的时间槽
        const validSlots = sortedSlots.filter(s => s.durationMinutes >= durationMinutes)
        if (validSlots.length > 0) {
            // 返回第一个足够长的时间槽（按开始时间排序，优先较早的）
            return validSlots.sort((a, b) => a.start.getTime() - b.start.getTime())[0]
        }

        // 降级：如果没有足够长的时间槽，选择最长的可用时间槽（至少要满足最小时长要求）
        const minSlotDuration = this.defaultConfig.minSlotDuration
        const fallbackSlots = sortedSlots.filter(s => s.durationMinutes >= minSlotDuration)
        if (fallbackSlots.length > 0) {
            // 返回最长的时间槽
            return fallbackSlots[0]
        }

        return null
    }

    /**
     * 批量调度一天的任务
     */
    async scheduleDayTasks(userId: string, date: Date): Promise<BatchScheduleResult> {
        const dayStart = startOfDay(date)
        const nextDayStart = addMinutes(dayStart, 24 * 60)

        // 1. 获取该用户所有未安排时间的任务
        // 优先规划：
        // - 截止日期在指定日期或之前的任务
        // - 高优先级任务（URGENT, HIGH）
        // - 其他未安排的任务
        const tasksToSchedule = await prisma.task.findMany({
            where: {
                workspace: { members: { some: { userId } } },
                assigneeId: userId,
                status: { in: ['TODO', 'IN_PROGRESS'] },
                startTime: null, // 未安排开始时间
                deletedAt: null, // 未删除
            },
            orderBy: { createdAt: 'desc' }, // 先按创建时间排序，后面会重新排序
            take: 50, // 限制数量，避免一次处理太多
        })

        // 2. 手动排序：优先级 > 截止日期 > 创建时间
        const priorityOrder: Record<string, number> = {
            URGENT: 0,
            HIGH: 1,
            MEDIUM: 2,
            LOW: 3,
            NONE: 4,
        }

        tasksToSchedule.sort((a, b) => {
            // 首先按优先级排序
            const priorityDiff = (priorityOrder[a.priority] ?? 4) - (priorityOrder[b.priority] ?? 4)
            if (priorityDiff !== 0) return priorityDiff

            // 然后按截止日期排序（有截止日期的在前）
            if (a.dueDate && !b.dueDate) return -1
            if (!a.dueDate && b.dueDate) return 1
            if (a.dueDate && b.dueDate) {
                return a.dueDate.getTime() - b.dueDate.getTime()
            }

            // 最后按创建时间排序（新创建的在前）
            return b.createdAt.getTime() - a.createdAt.getTime()
        })

        // 调试日志
        console.log(`[DailyScheduler] Found ${tasksToSchedule.length} tasks to schedule for user ${userId}`)
        if (tasksToSchedule.length === 0) {
            console.log('[DailyScheduler] No tasks found. Query criteria:')
            console.log('  - assigneeId:', userId)
            console.log('  - status: TODO or IN_PROGRESS')
            console.log('  - startTime: null')
            console.log('  - deletedAt: null')
        }

        const results: ScheduleResult[] = []
        const unscheduledTaskIds: string[] = []
        let successCount = 0

        // 2. 逐个调度
        for (const task of tasksToSchedule) {
            console.log(`[DailyScheduler] Scheduling task: ${task.id} (${task.title})`)
            // 每次调度前重新获取最新的 slots，因为前一个任务可能占用了时间
            // 注意：这里可能会有性能问题，优化方案是在内存中维护 slot 状态
            // 为简化实现，暂时每次重新调度单个任务 (scheduleTask 内部会检查冲突，但 scheduleTask 是基于 DB 的，
            // 如果我们不通过 DB 而是内存模拟，会更复杂。
            // 这里我们复用 scheduleTask，它会写库。

            // 强制 scheduleTask 只考虑指定日期 (目前 scheduleTask 会自动找明天，我们需要限制它只在当天吗？
            // 暂时让它自由发挥，但是 scheduleDayTasks 本意是规划"这一天"。
            // 鉴于 scheduleTask 的实现是"找最近的两天"，这符合"尽早安排"的原则。
            // 如果严格只排今天，需要修改 scheduleTask 参数或逻辑。
            // 这里为了简单，直接调用，接受它可能排到明天的结果。

            // 但是要在循环中生效，前一个任务必须写入 DB (scheduleTask 已做)
            const result = await this.scheduleTask(task.id, userId, date)

            if (result.success) {
                console.log(`[DailyScheduler] ✓ Task ${task.id} scheduled successfully`)
                console.log(`  - Start: ${result.scheduledStart}`)
                console.log(`  - End: ${result.scheduledEnd}`)
                successCount++
                results.push(result)
            } else {
                console.log(`[DailyScheduler] ✗ Task ${task.id} scheduling failed`)
                console.log(`  - Reason: ${result.reasoning || 'Unknown'}`)
                unscheduledTaskIds.push(task.id)
            }
        }

        return {
            success: true,
            date,
            totalTasks: tasksToSchedule.length,
            scheduledTasks: successCount,
            failedTasks: unscheduledTaskIds.length,
            results,
            unscheduledTaskIds,
            message: `Successfully scheduled ${successCount} tasks out of ${tasksToSchedule.length}`,
        }
    }
}

/**
 * 获取单例
 */
export const getDailyScheduler = () => DailyScheduler.getInstance()
