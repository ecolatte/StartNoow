'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { CycleStatus, TaskStatus, TaskPriority } from '@prisma/client'
import {
    calculateTaskLoad,
    calculateCycleIRS,
    calculateCyclePRS,
    checkCooldownNeeded,
    estimateTaskFactors,
    type IRSTask,
    type CooldownCheckResult,
    type HistoryIRSEntry,
} from '@/lib/math/irs-engine'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import { recordTaskActivity } from './task-activity'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import {
    WEEKLY_PLAN_MANUAL_PLACEHOLDER,
    getCycleReferenceDate,
    getWeeklyPlanNumbersForTask,
    getWeeklyPlanRange,
} from '@/lib/weekly-plan'

// ============================================
// 类型定义
// ============================================

export interface CycleData {
    id: string
    name: string
    number: number | null
    description: string | null
    startDate: Date
    endDate: Date
    status: CycleStatus
    workspaceId: string
    irsScore: number | null
    prsScore: number | null
    progressPercent: number
    _count?: { tasks: number }
}

export interface CycleTaskData {
    id: string
    title: string
    description: string | null
    status: TaskStatus
    priority: TaskPriority
    complexity: number
    risk: number
    timeCost: number
    isRecurrent: boolean
    loadScore: number | null
    estimate: number | null
    dueDate: Date | null
    createdAt: Date
    updatedAt: Date
    order: number
    parentId: string | null
    assigneeId: string | null
    projectId: string | null
    phaseId: string | null
    assignee: { id: string; name: string | null; avatarUrl: string | null } | null
    project: { id: string; name: string } | null
    subtasks?: CycleTaskData[]
}

export interface CycleIRSSummary {
    cycleId: string
    rawScore: number | null
    normalizedScore: number | null
    riskLevel: 'low' | 'moderate' | 'high' | 'critical' | null
    taskCount: number
    completedCount: number
    prsScore: number | null
}

type CycleProgressTask = {
    status: TaskStatus
}

type CycleRecord = {
    id: string
    name: string
    number: number | null
    description: string | null
    startDate: Date
    endDate: Date
    status: CycleStatus
    workspaceId: string
    irsScore: number | null
    prsScore: number | null
    _count?: { tasks: number }
    tasks?: CycleProgressTask[]
}

function deriveCycleStatus(startDate: Date, endDate: Date, referenceDate: Date = new Date()): CycleStatus {
    const now = referenceDate.getTime()
    if (startDate.getTime() <= now && endDate.getTime() >= now) {
        return 'ACTIVE'
    }
    if (startDate.getTime() > now) {
        return 'PLANNED'
    }
    return 'COMPLETED'
}

function toCycleData(cycle: CycleRecord): CycleData {
    const totalTasks = cycle._count?.tasks ?? cycle.tasks?.length ?? 0
    const completedTasks = cycle.tasks?.filter((task) =>
        task.status === 'DONE' || task.status === 'ARCHIVED'
    ).length ?? 0

    return {
        id: cycle.id,
        name: cycle.name,
        number: cycle.number,
        description: cycle.description,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        status: cycle.status,
        workspaceId: cycle.workspaceId,
        irsScore: cycle.irsScore,
        prsScore: cycle.prsScore,
        progressPercent: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
        _count: cycle._count,
    }
}

// ============================================
// 周计划基础操作
// ============================================

export async function createWeeklyPlanPlaceholder(
    workspaceId: string,
    date: Date
): Promise<{ success: boolean; cycle?: CycleData; message?: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    const hasPermission = await checkWorkspacePermission(
        session.user.id,
        workspaceId,
        'TASK',
        'CREATE'
    )
    if (!hasPermission) {
        return { success: false, message: '没有权限创建周计划' }
    }

    try {
        const range = getWeeklyPlanRange(date)
        const existing = await prisma.cycle.findFirst({
            where: {
                workspaceId,
                number: range.number,
            },
            select: {
                id: true,
                name: true,
                number: true,
                description: true,
                startDate: true,
                endDate: true,
                status: true,
                workspaceId: true,
                irsScore: true,
                prsScore: true,
            },
        })

        if (existing) {
            return { success: true, cycle: toCycleData(existing) }
        }

        const created = await prisma.cycle.create({
            data: {
                workspaceId,
                name: range.name,
                number: range.number,
                description: WEEKLY_PLAN_MANUAL_PLACEHOLDER,
                startDate: range.startDate,
                endDate: range.endDate,
                status: range.startDate.getTime() > Date.now() ? 'PLANNED' : 'ACTIVE',
            },
            select: {
                id: true,
                name: true,
                number: true,
                description: true,
                startDate: true,
                endDate: true,
                status: true,
                workspaceId: true,
                irsScore: true,
                prsScore: true,
            },
        })

        await syncCycleStatuses(workspaceId)
        revalidatePath('/')
        return { success: true, cycle: toCycleData(created) }
    } catch (error) {
        console.error('Create weekly plan placeholder error:', error)
        return { success: false, message: '创建周计划失败' }
    }
}

export async function getCycles(workspaceId: string): Promise<CycleData[]> {
    const cycles = await prisma.cycle.findMany({
        where: { workspaceId },
        select: {
            id: true,
            name: true,
            number: true,
            description: true,
            startDate: true,
            endDate: true,
            status: true,
            workspaceId: true,
            irsScore: true,
            prsScore: true,
        },
        orderBy: { startDate: 'desc' },
    })
    const now = new Date()
    return cycles.map((cycle) => ({
        ...toCycleData({
            ...cycle,
            status: deriveCycleStatus(cycle.startDate, cycle.endDate, now),
        }),
        progressPercent: 0,
    }))
}

/**
 * 获取工作区的 Backlog 任务（没有时间归属的根任务）
 */
export async function getBacklogTasks(workspaceId: string): Promise<CycleTaskData[]> {
    const tasks = await prisma.task.findMany({
        where: {
            workspaceId,
            startTime: null,
            endTime: null,
            dueDate: null,
            status: { notIn: ['DONE', 'ARCHIVED'] },
            parentId: null,  // 只获取根任务
        },
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
        include: {
            assignee: { select: { id: true, name: true, avatarUrl: true } },
            project: { select: { id: true, name: true } },
        },
    })

    return tasks.map(task => ({
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        loadScore: task.loadScore,
        estimate: task.estimate,
        dueDate: task.dueDate,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        order: task.order,
        parentId: task.parentId,
        assigneeId: task.assigneeId,
        projectId: task.projectId,
        phaseId: task.phaseId,
        assignee: task.assignee,
        project: task.project,
        subtasks: [],
    }))
}

// ============================================
// IRS/PRS 计算
// ============================================

async function getCycleIRSPayload(cycleId: string): Promise<{
    cycle: {
        id: string
        workspaceId: string
        startDate: Date
        endDate: Date
        number: number | null
    }
    tasks: {
        id: string
        status: TaskStatus
        complexity: number
        risk: number
        timeCost: number
        isRecurrent: boolean
        loadScore: number | null
        estimate: number | null
        priority: TaskPriority
        dueDate: Date | null
        projectId: string | null
        startTime: Date | null
        endTime: Date | null
    }[]
} | null> {
    const cycle = await prisma.cycle.findUnique({
        where: { id: cycleId },
        select: {
            id: true,
            workspaceId: true,
            startDate: true,
            endDate: true,
            number: true,
        },
    })

    if (!cycle) return null

    const cycleNumber = cycle.number ?? getWeeklyPlanRange(cycle.startDate).number
    const tasks = await prisma.task.findMany({
        where: {
            workspaceId: cycle.workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { startTime: { not: null } },
                { endTime: { not: null } },
                { dueDate: { not: null } },
            ],
            AND: [
                {
                    OR: [
                        { projectId: null },
                        { project: { deletedAt: null, status: { not: 'DELETED' } } },
                    ],
                },
            ],
        },
        select: {
            id: true,
            status: true,
            complexity: true,
            risk: true,
            timeCost: true,
            isRecurrent: true,
            loadScore: true,
            estimate: true,
            priority: true,
            dueDate: true,
            projectId: true,
            startTime: true,
            endTime: true,
        },
    })

    return {
        cycle,
        tasks: tasks.filter((task) => getWeeklyPlanNumbersForTask(task).includes(cycleNumber)),
    }
}

/**
 * 计算并更新周期的 IRS/PRS 分数
 */
export async function updateCycleIRSScore(
    cycleId: string
): Promise<{ success: boolean; summary?: CycleIRSSummary; message?: string }> {
    try {
        const payload = await getCycleIRSPayload(cycleId)
        if (!payload) {
            return { success: false, message: '周期不存在' }
        }

        const irsTasks: IRSTask[] = payload.tasks.map(task => ({
            id: task.id,
            status: task.status,
            complexity: task.complexity,
            risk: task.risk,
            timeCost: task.timeCost,
            isRecurrent: task.isRecurrent,
            loadScore: task.loadScore ?? undefined,
            estimate: task.estimate ?? undefined,
            priority: task.priority,
            dueDate: task.dueDate,
            projectId: task.projectId,
        }))

        const referenceDate = getCycleReferenceDate(payload.cycle.startDate, payload.cycle.endDate)
        const irsResult = calculateCycleIRS({ tasks: irsTasks, referenceDate })
        const prsScore = calculateCyclePRS(irsTasks, { referenceDate })
        const hasTasks = payload.tasks.length > 0

        await prisma.cycle.update({
            where: { id: cycleId },
            data: {
                irsScore: hasTasks ? irsResult.normalizedScore : null,
                prsScore: hasTasks ? prsScore : null,
                executionScore: hasTasks ? prsScore : null,
            },
        })

        const completedCount = payload.tasks.filter(t =>
            t.status === 'DONE' || t.status === 'ARCHIVED'
        ).length

        return {
            success: true,
            summary: {
                cycleId,
                rawScore: hasTasks ? irsResult.rawScore : null,
                normalizedScore: hasTasks ? irsResult.normalizedScore : null,
                riskLevel: hasTasks ? irsResult.riskLevel : null,
                taskCount: payload.tasks.length,
                completedCount,
                prsScore: hasTasks ? prsScore : null,
            },
        }
    } catch (error) {
        console.error('Update cycle IRS score error:', error)
        return { success: false, message: '计算 IRS 分数失败' }
    }
}

/**
 * 获取周期的 IRS 汇总
 */
export async function getCycleIRSSummary(cycleId: string): Promise<CycleIRSSummary | null> {
    const payload = await getCycleIRSPayload(cycleId)
    if (!payload) return null

    const irsTasks: IRSTask[] = payload.tasks.map(task => ({
        id: task.id,
        status: task.status,
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        loadScore: task.loadScore ?? undefined,
        estimate: task.estimate ?? undefined,
        priority: task.priority,
        dueDate: task.dueDate,
        projectId: task.projectId,
    }))

    const referenceDate = getCycleReferenceDate(payload.cycle.startDate, payload.cycle.endDate)
    const irsResult = calculateCycleIRS({ tasks: irsTasks, referenceDate })
    const prsScore = calculateCyclePRS(irsTasks, { referenceDate })
    const hasTasks = payload.tasks.length > 0

    const completedCount = payload.tasks.filter(t =>
        t.status === 'DONE' || t.status === 'ARCHIVED'
    ).length

    return {
        cycleId,
        rawScore: hasTasks ? irsResult.rawScore : null,
        normalizedScore: hasTasks ? irsResult.normalizedScore : null,
        riskLevel: hasTasks ? irsResult.riskLevel : null,
        taskCount: payload.tasks.length,
        completedCount,
        prsScore: hasTasks ? prsScore : null,
    }
}

/**
 * 获取历史 IRS 记录
 */
export async function getCycleIRSHistory(
    workspaceId: string,
    limit: number = 12
): Promise<HistoryIRSEntry[]> {
    const cycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            status: 'COMPLETED',
            irsScore: { not: null },
        },
        orderBy: { endDate: 'desc' },
        take: limit,
        select: {
            id: true,
            number: true,
            irsScore: true,
            prsScore: true,
            endDate: true,
        },
    })

    return cycles.map(cycle => ({
        cycleId: cycle.id,
        cycleNumber: cycle.number ?? 0,
        irsScore: cycle.irsScore ?? 0,
        prsScore: cycle.prsScore ?? undefined,
        date: cycle.endDate,
    }))
}

/**
 * 检查是否需要冷却期
 */
export async function checkWorkspaceCooldown(
    workspaceId: string
): Promise<CooldownCheckResult> {
    const history = await getCycleIRSHistory(workspaceId, 8)
    return checkCooldownNeeded(history)
}

// ============================================
// v2: 周期状态自动同步
// ============================================

/**
 * 自动同步周期状态：
 * 1. 将已过期的 ACTIVE/PLANNED 周期标记为 COMPLETED
 * 2. 为完成的周期计算并存储 IRS/PRS
 * 3. 激活当前周的周期
 */
export async function syncCycleStatuses(workspaceId: string): Promise<void> {
    try {
        const now = new Date()

        // 1. 找出所有已过期但状态不是 COMPLETED 的周期
        const expiredCycles = await prisma.cycle.findMany({
            where: {
                workspaceId,
                endDate: { lt: now },
                status: { in: ['ACTIVE', 'PLANNED'] },
            },
            select: { id: true, name: true },
        })

        // 2. 逐个处理过期周期：计算 IRS/PRS 并标记 COMPLETED
        for (const cycle of expiredCycles) {
            // 先计算 IRS/PRS
            await updateCycleIRSScore(cycle.id)
            // 再标记为 COMPLETED
            await prisma.cycle.update({
                where: { id: cycle.id },
                data: { status: 'COMPLETED' },
            })
            console.log(`[IRS] Cycle "${cycle.name}" auto-completed with IRS/PRS calculated`)
        }

        // 3. 检查是否有当前周的周期需要激活
        const activeCycleExists = await prisma.cycle.findFirst({
            where: { workspaceId, status: 'ACTIVE' },
            select: { id: true },
        })

        if (!activeCycleExists) {
            // 找到日期范围包含当前时间的 PLANNED 周期，激活它
            const currentCycle = await prisma.cycle.findFirst({
                where: {
                    workspaceId,
                    status: 'PLANNED',
                    startDate: { lte: now },
                    endDate: { gte: now },
                },
                orderBy: { startDate: 'asc' },
                select: { id: true, name: true },
            })

            if (currentCycle) {
                await prisma.cycle.update({
                    where: { id: currentCycle.id },
                    data: { status: 'ACTIVE' },
                })
                console.log(`[IRS] Cycle "${currentCycle.name}" auto-activated`)
            }
        }

        const activeCycle = await prisma.cycle.findFirst({
            where: { workspaceId, status: 'ACTIVE' },
            select: { id: true },
        })

        if (activeCycle) {
            await updateCycleIRSScore(activeCycle.id)
        }
    } catch (error) {
        console.error('[IRS] syncCycleStatuses error:', error)
    }
}

/**
 * 更新任务的 IRS 因子 (供 AI 调用)
 */
export async function updateTaskIRSFactors(
    taskId: string,
    factors: { complexity?: number; risk?: number; timeCost?: number; isRecurrent?: boolean }
): Promise<{ success: boolean; loadScore?: number; message?: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                complexity: true,
                risk: true,
                timeCost: true,
                isRecurrent: true,
                estimate: true,
                workspaceId: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                status: true,
                assigneeId: true,
                assignees: {
                    select: { userId: true },
                },
                activities: {
                    where: { action: 'STATUS_CHANGED' },
                    select: {
                        createdAt: true,
                        newValue: true,
                    },
                },
            },
        })

        if (!task) {
            return { success: false, message: '任务不存在' }
        }

        // 检查权限：需要 TASK UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            task.workspaceId,
            'TASK',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改任务' }
        }

        const updatedFactors = {
            complexity: factors.complexity ?? task.complexity,
            risk: factors.risk ?? task.risk,
            timeCost: factors.timeCost ?? task.timeCost,
            isRecurrent: factors.isRecurrent ?? task.isRecurrent,
            estimate: task.estimate,
        }

        const loadScore = calculateTaskLoad({
            ...updatedFactors,
            estimate: updatedFactors.estimate ?? undefined,
        })

        await prisma.task.update({
            where: { id: taskId },
            data: {
                ...factors,
                loadScore,
            },
        })

        if (factors.complexity !== undefined && factors.complexity !== task.complexity) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                'complexity',
                String(task.complexity),
                String(factors.complexity)
            )
        }
        if (factors.risk !== undefined && factors.risk !== task.risk) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                'risk',
                String(task.risk),
                String(factors.risk)
            )
        }
        if (factors.timeCost !== undefined && factors.timeCost !== task.timeCost) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                'timeCost',
                String(task.timeCost),
                String(factors.timeCost)
            )
        }
        if (factors.isRecurrent !== undefined && factors.isRecurrent !== task.isRecurrent) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                'isRecurrent',
                String(task.isRecurrent),
                String(factors.isRecurrent)
            )
        }

        const completionDates = task.activities
            .map((activity) => ({
                createdAt: activity.createdAt,
                status: normalizeTaskStatusValue(activity.newValue),
            }))
            .filter((activity) => activity.status === 'DONE' || activity.status === 'ARCHIVED')
            .map((activity) => activity.createdAt)

        import('@/app/actions/rhythm').then(async ({ refreshRhythmsForTasks, refreshDailyRhythmsForTaskChanges }) => {
            refreshRhythmsForTasks(task.workspaceId, [{
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: task.status,
                completionDates,
            }]).catch((err) =>
                console.error('[Rhythm] Failed to refresh IRS factor update rhythms:', err)
            )

            const userIds = [...new Set([
                task.assigneeId,
                ...task.assignees.map((assignee) => assignee.userId),
            ].filter((value): value is string => Boolean(value)))]

            if (userIds.length > 0) {
                refreshDailyRhythmsForTaskChanges(task.workspaceId, userIds, [
                    new Date(),
                    task.startTime,
                    task.endTime,
                    task.dueDate,
                ].filter((value): value is Date => value instanceof Date)).catch((err) =>
                    console.error('[Rhythm] Failed to refresh IRS factor daily rhythms:', err)
                )
            }
        }).catch(() => { })

        revalidatePath('/cycles')
        return { success: true, loadScore }
    } catch (error) {
        console.error('Update task IRS factors error:', error)
        return { success: false, message: '更新任务因子失败' }
    }
}

/**
 * AI 估算任务 IRS 因子
 */
export async function aiEstimateTaskFactors(
    title: string,
    description?: string
): Promise<{ complexity: number; risk: number; timeCost: number; isRecurrent: boolean }> {
    const factors = estimateTaskFactors(title, description)
    return {
        complexity: factors.complexity ?? 3,
        risk: factors.risk ?? 2,
        timeCost: factors.timeCost ?? 3,
        isRecurrent: factors.isRecurrent ?? false,
    }
}
