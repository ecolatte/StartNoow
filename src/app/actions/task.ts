'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { Prisma } from '@prisma/client'
import type { Task, TaskStatus, TaskPriority } from '@prisma/client'
import { recordTaskActivity } from './task-activity'
import { logProjectActivity } from './project-activity'
import { ACTIVITY_ACTIONS, STATUS_LABELS, PRIORITY_LABELS } from '@/lib/constants/task-constants'
import { checkWorkspacePermission, checkProjectPermission, checkTaskPermission } from '@/lib/permissions/permission'
import {
    emitTaskCreated,
    emitTaskUpdated,
    emitTaskStatusChanged,
    emitTaskDeleted,
    emitTaskAssigned,
} from '@/lib/realtime/emitter'
import {
    trackTaskCreated as trackTaskCreatedEvent,
    trackTaskCompleted as trackTaskCompletedEvent,
    trackTaskDeleted as trackTaskDeletedEvent,
    getDailyScheduler,
} from '@/lib/ai/intelligence'
import { normalizeTaskTitleForSubtask } from '@/lib/ai/tools/atomic/task-input-parsers'
import { generateTaskId } from '@/lib/identifier'
import { estimateTaskFactors, calculateTaskLoad } from '@/lib/math/irs-engine'
import { parseAssignableMemberKey } from '@/lib/assignable-members'
import { getPersonalTaskOwnerIds } from '@/lib/personal-task-ownership'
import { isCompletedTaskStatus, normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import type { ExecutionReadyTaskPacketSeed } from '@/lib/ai/runtime/execution-ready-task-packet-service'
import { evaluateProjectManagerInterventions } from '@/lib/ai/project-manager/project-manager-intervention-service'
import type { WeeklyPlanMembership } from './weekly-plan'
import { createMentionNotifications } from '@/lib/mention-notifications'
import { applyTaskStatusSideEffects } from '@/lib/task-status-side-effects'

type TaskMutationResult =
    | { success: true; message: string; task: Task; executionStart?: Awaited<ReturnType<typeof maybeAutoStartAiTaskExecution>> }
    | { success: false; message: string; task?: never; executionStart?: never }

export interface CreateTaskInput {
    projectId?: string | null  // 可选：个人任务不需要项目
    workspaceId: string
    title: string
    description?: string
    parentId?: string
    phaseId?: string | null  // 所属阶段 (可选)
    assigneeId?: string
    assigneeIds?: string[] // 多指派人
    startTime?: Date | null  // 开始时间
    endTime?: Date | null    // 结束时间
    dueDate?: Date           // 截止日期
    reminderTime?: Date | null // 提醒时间
    isAllDay?: boolean // 是否全天任务
    priority?: TaskPriority
    status?: TaskStatus
    targetRepositoryId?: string | null
    sourceProposalId?: string | null
    executionReadyTaskPacketSeed?: ExecutionReadyTaskPacketSeed | null
    preserveTitle?: boolean
}

export interface TaskWithSubtasks {
    id: string
    title: string
    description: string | null
    status: TaskStatus
    priority: TaskPriority
    dueDate: Date | null
    order: number
    number: number
    createdAt: Date
    updatedAt: Date
    parentId: string | null
    parent?: { id: string; title: string } | null
    phaseId: string | null
    assigneeId: string | null
    projectId: string | null
    weeklyPlans: WeeklyPlanMembership[]
    workspaceId: string
    assignedAiEmployeeId?: string | null
    runtimeProfileOverrideId?: string | null
    permissionPreset?: string | null
    lastRunId?: string | null
    executionSummary?: string | null
    executionState?: string | null
    executionBlockerCode?: string | null
    latestOutcomeStatus?: string | null
    subtasks: TaskWithSubtasks[]
    startTime: Date | null
    endTime: Date | null
    assigneeIds: string[]
    reminderTime: Date | null
}

const VALID_TASK_PRIORITIES = new Set<TaskPriority>(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'])

function toTaskPriority(value: string | null | undefined): TaskPriority | undefined {
    if (!value || !VALID_TASK_PRIORITIES.has(value as TaskPriority)) {
        return undefined
    }

    return value as TaskPriority
}

function isRetryableTaskCreateError(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError
        && (error.code === 'P2002' || error.code === 'P2034')
}

function queueWeeklyPlanIRSRefresh(
    workspaceId: string,
    tasks: Array<{
        startTime?: Date | null
        endTime?: Date | null
        dueDate?: Date | null
        status?: TaskStatus | null
        completionDates?: Date[]
    }>
) {
    import('@/app/actions/rhythm').then(async ({ refreshRhythmsForTasks }) => {
        refreshRhythmsForTasks(workspaceId, tasks).catch((err) =>
            console.error('[Rhythm] Failed to refresh cycle rhythms:', err)
        )
    }).catch(() => { })
}

function queueDailyRhythmRefresh(
    workspaceId: string,
    userIds: Array<string | null | undefined>,
    dates: Array<Date | null | undefined>
) {
    const normalizedUserIds = normalizeUserIds(userIds)
    const normalizedDates = [...new Set(
        dates
            .filter((value): value is Date => value instanceof Date)
            .map((value) => value.toISOString())
    )].map((value) => new Date(value))

    if (normalizedUserIds.length === 0 || normalizedDates.length === 0) {
        return
    }

    import('@/app/actions/rhythm').then(async ({ refreshDailyRhythmsForTaskChanges }) => {
        refreshDailyRhythmsForTaskChanges(workspaceId, normalizedUserIds, normalizedDates).catch((err) =>
            console.error('[Rhythm] Failed to refresh daily rhythms:', err)
        )
    }).catch(() => { })
}

function extractCompletionDatesFromActivities(
    activities: Array<{ createdAt: Date; newValue: string | null }>
): Date[] {
    return activities
        .map((activity) => ({
            createdAt: activity.createdAt,
            status: normalizeTaskStatusValue(activity.newValue),
        }))
        .filter((activity) => isCompletedTaskStatus(activity.status))
        .map((activity) => activity.createdAt)
}

function collectDailyRhythmRefreshDates(tasks: Array<{
    startTime?: Date | null
    endTime?: Date | null
    dueDate?: Date | null
    completionDates?: Date[]
}>): Date[] {
    return [...new Set(
        tasks
            .flatMap((task) => [
                new Date(),
                task.startTime,
                task.endTime,
                task.dueDate,
                ...(task.completionDates ?? []),
            ])
            .filter((value): value is Date => value instanceof Date)
            .map((value) => value.toISOString())
    )].map((value) => new Date(value))
}

function serializeDateValue(value: Date | null | undefined): string | null {
    return value ? value.toISOString() : null
}

function buildCompletionTimeBackfillData(
    originalTask: {
        status: TaskStatus
        startTime: Date | null
        endTime: Date | null
        dueDate: Date | null
    },
    nextTask: {
        status: TaskStatus
        startTime: Date | null
        endTime: Date | null
        dueDate: Date | null
    },
    completedAt = new Date()
): {
    completedAt: Date | null
    data: {
        startTime?: Date
        endTime?: Date
        dueDate?: Date
    }
} {
    if (nextTask.status !== 'DONE' || originalTask.status === 'DONE') {
        return {
            completedAt: null,
            data: {},
        }
    }

    return {
        completedAt,
        data: {
            ...(!nextTask.startTime ? { startTime: completedAt } : {}),
            ...(!nextTask.endTime ? { endTime: completedAt } : {}),
            ...(!nextTask.dueDate ? { dueDate: completedAt } : {}),
        },
    }
}

function normalizeUserIds(userIds: Array<string | null | undefined> | undefined): string[] {
    return [...new Set((userIds ?? []).filter((value): value is string => Boolean(value)))].sort()
}

async function maybeEvaluateProjectManagerForProjects(
    workspaceId: string,
    projectIds: Array<string | null | undefined>
) {
    const uniqueProjectIds = [...new Set(
        projectIds.filter((value): value is string => Boolean(value))
    )]

    for (const projectId of uniqueProjectIds) {
        try {
            await evaluateProjectManagerInterventions({
                workspaceId,
                projectId,
                triggerSource: 'MANUAL',
            })
        } catch (error) {
            console.error(
                '[ProjectManager] Failed to evaluate interventions after task mutation:',
                error
            )
        }
    }
}

async function resolveTaskSingleAssignee(
    workspaceId: string,
    assigneeId: string | null | undefined
): Promise<{
    assigneeId: string | null
    assignedAiEmployeeId: string | null
    error?: string
}> {
    const parsed = parseAssignableMemberKey(assigneeId)

    if (!parsed) {
        return {
            assigneeId: null,
            assignedAiEmployeeId: null,
        }
    }

    if (parsed.memberType === 'ai') {
        const aiEmployee = await prisma.aiEmployee.findFirst({
            where: {
                id: parsed.aiEmployeeId,
                workspaceId,
                status: 'ACTIVE',
            },
            select: { id: true },
        })

        if (!aiEmployee) {
            return {
                assigneeId: null,
                assignedAiEmployeeId: null,
                error: '所选智能成员不存在或不可用',
            }
        }

        return {
            assigneeId: null,
            assignedAiEmployeeId: aiEmployee.id,
        }
    }

    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })

    if (workspace?.ownerId === parsed.userId) {
        return {
            assigneeId: parsed.userId,
            assignedAiEmployeeId: null,
        }
    }

    const membership = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId: parsed.userId,
                workspaceId,
            },
        },
        select: { userId: true },
    })

    if (!membership) {
        return {
            assigneeId: null,
            assignedAiEmployeeId: null,
            error: '所选负责人不属于当前团队',
        }
    }

    return {
        assigneeId: membership.userId,
        assignedAiEmployeeId: null,
    }
}

async function maybeAutoStartAiTaskExecution(
    taskId: string,
    assignedAiEmployeeId: string | null,
    actorUserId: string,
    actorName?: string | null
) {
    if (!assignedAiEmployeeId) {
        return null
    }

    return import('./task-runtime').then(async ({ startTaskExecutionRun }) => {
        const result = await startTaskExecutionRun(taskId, {
            actorUserId,
            actorName,
            triggerType: 'TASK_ASSIGNED',
            generationReason: 'TASK_ASSIGNED_AUTO_START',
            reason: 'TASK_ASSIGNED_AUTO_START',
        })
        if (!result.success) {
            console.warn('[Task] Failed to auto-start AI task execution:', result.message)
        }
        return result
    }).catch((error) => {
        console.error('[Task] Failed to load task runtime for auto start:', error)
        return {
            success: false as const,
            message: error instanceof Error ? error.message : '加载任务运行时失败',
        }
    })
}

async function maybeSeedExecutionReadyTaskPacket(input: {
    taskId: string
    sourceProposalId?: string | null
    executionReadyTaskPacketSeed?: ExecutionReadyTaskPacketSeed | null
}) {
    if (!input.sourceProposalId && !input.executionReadyTaskPacketSeed) {
        return
    }

    return import('@/lib/ai/runtime/execution-ready-task-packet-service').then(async ({
        ensureActiveExecutionReadyTaskPacket,
    }) => {
        await ensureActiveExecutionReadyTaskPacket(input.taskId, {
            generationReason: 'AI_ENGINEERING_TASK_PROPOSAL_CONFIRMED',
            sourceProposalId: input.sourceProposalId ?? undefined,
            packetSeed: input.executionReadyTaskPacketSeed ?? undefined,
        })
    }).catch((error) => {
        console.error('[Task] Failed to seed execution task packet from proposal:', error)
    })
}

async function getWeeklyPlanMembershipMap(
    workspaceId: string,
    tasks: Array<{
        id: string
        startTime?: Date | null
        endTime?: Date | null
        dueDate?: Date | null
        createdAt?: Date | null
        status?: TaskStatus | null
    }>
): Promise<Map<string, WeeklyPlanMembership[]>> {
    if (tasks.length === 0) {
        return new Map<string, WeeklyPlanMembership[]>()
    }

    const { getWeeklyPlansForTasks } = await import('./weekly-plan')
    return getWeeklyPlansForTasks(workspaceId, tasks)
}

function areIRSFactorsEqual(
    left: { complexity: number; risk: number; timeCost: number; isRecurrent: boolean },
    right: { complexity: number; risk: number; timeCost: number; isRecurrent: boolean }
): boolean {
    return left.complexity === right.complexity &&
        left.risk === right.risk &&
        left.timeCost === right.timeCost &&
        left.isRecurrent === right.isRecurrent
}

/**
 * Create a new task (root or subtask)
 * projectId 可为 null，表示任务在 Inbox 中（不属于任何项目）
 *
 * 使用原子递增和重试机制来避免任务编号的竞态条件
 */
export async function createTask(data: CreateTaskInput): Promise<TaskMutationResult> {
    const MAX_RETRIES = 3
    let lastError: Error | null = null

    // 获取当前用户ID，用于默认指派
    const session = await auth()
    const currentUserId = session?.user?.id

    if (!currentUserId) {
        return { success: false, message: '请先登录' }
    }

    // ========================================
    // 预查询：一次性获取父任务信息（避免重复查询）
    // ========================================
    let parentTaskData: {
        projectId: string | null
        workspaceId: string
        parentId: string | null
        phaseId: string | null
    } | null = null

    if (data.parentId) {
        parentTaskData = await prisma.task.findUnique({
            where: { id: data.parentId },
            select: { projectId: true, workspaceId: true, parentId: true, phaseId: true },
        })
        if (!parentTaskData) {
            return { success: false, message: '父任务不存在' }
        }
        if (parentTaskData.parentId) {
            return { success: false, message: '子任务不能再添加子任务（限制为2级）' }
        }
        if (parentTaskData.workspaceId !== data.workspaceId) {
            return { success: false, message: '父任务不属于当前团队，无法创建子任务' }
        }
    }

    // 子任务继承父任务的项目ID
    const effectiveProjectIdForPermission = data.parentId
        ? (parentTaskData?.projectId || null)
        : (data.projectId || null)

    // ========================================
    // 预查询：一次性获取项目信息（避免重复查询）
    // ========================================
    let projectData: {
        status: string
        deletedAt: Date | null
        workspaceId: string
    } | null = null

    if (effectiveProjectIdForPermission) {
        projectData = await prisma.project.findUnique({
            where: { id: effectiveProjectIdForPermission },
            select: { status: true, deletedAt: true, workspaceId: true },
        })
        if (!projectData) {
            return { success: false, message: '项目不存在' }
        }
        if (projectData.deletedAt || projectData.status === 'DELETED') {
            return { success: false, message: '项目已删除，无法创建任务' }
        }
    }

    if (data.targetRepositoryId) {
        const repository = await prisma.repository.findFirst({
            where: {
                id: data.targetRepositoryId,
                workspaceId: data.workspaceId,
                status: 'ACTIVE',
            },
            select: {
                id: true,
            },
        })

        if (!repository) {
            return { success: false, message: '目标仓库不存在或不可用' }
        }
    }

    // 检查权限：优先检查项目级别权限，如果没有项目则检查工作区级别权限
    if (effectiveProjectIdForPermission) {
        const hasPermission = await checkProjectPermission(
            currentUserId,
            effectiveProjectIdForPermission,
            'TASK',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限在该项目中创建任务' }
        }
    } else {
        const hasPermission = await checkWorkspacePermission(
            currentUserId,
            data.workspaceId,
            'TASK',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限创建任务' }
        }
    }

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
            // 使用预查询的父任务数据（已在上面验证过）
            const inheritedPhaseId = parentTaskData?.phaseId || null
            const inheritedProjectId = parentTaskData?.projectId || null

            // projectId 可以为 null（Inbox 任务）
            const projectId = data.projectId || null
            const effectiveProjectId = data.parentId ? inheritedProjectId : projectId

            // 使用预查询的项目数据验证（已在上面查询过）
            if (effectiveProjectId && projectData) {
                if (projectData.status === 'DELETED') {
                    return {
                        success: false,
                        message: '无法在已删除的项目中创建任务',
                    }
                }
                // 验证项目属于同一工作空间
                if (projectData.workspaceId !== data.workspaceId) {
                    return {
                        success: false,
                        message: '无法在其他团队的项目中创建任务',
                    }
                }
            }

            // 验证开始时间必须早于结束时间
            if (data.startTime && data.dueDate && data.startTime >= data.dueDate) {
                return {
                    success: false,
                    message: '开始时间必须早于结束时间',
                }
            }

            const normalizedTitle = data.parentId && !data.preserveTitle
                ? normalizeTaskTitleForSubtask(data.title)
                : data.title.trim()
            const resolvedAssignee = await resolveTaskSingleAssignee(
                data.workspaceId,
                data.assigneeId
            )
            if (resolvedAssignee.error) {
                return {
                    success: false,
                    message: resolvedAssignee.error,
                }
            }
            const uniqueAssigneeIds = data.assigneeIds?.length
                ? [...new Set(data.assigneeIds.filter((value): value is string => typeof value === 'string' && value.length > 0))]
                : undefined

            // 使用事务和原子递增来生成任务编号，避免竞态条件
            // 重要：所有任务的编号都在工作区级别唯一，因为唯一约束是 (workspaceId, number)
            const task: Task = await prisma.$transaction(async (tx): Promise<Task> => {
                // 获取当前工作区中最大的任务编号
                const maxTaskNumber = await tx.task.aggregate({
                    where: { workspaceId: data.workspaceId },
                    _max: { number: true },
                })

                // 获取当前工作区的 taskCounter
                const workspace = await tx.workspace.findUnique({
                    where: { id: data.workspaceId },
                    select: { taskCounter: true },
                })

                // 计算新的任务编号：取 max(taskCounter, maxTaskNumber) + 1
                const currentMax = Math.max(
                    workspace?.taskCounter || 0,
                    maxTaskNumber._max.number || 0
                )
                const taskNumber = currentMax + 1

                // 更新工作区的 taskCounter 为新的编号
                await tx.workspace.update({
                    where: { id: data.workspaceId },
                    data: { taskCounter: taskNumber },
                })

                // v2: IRS 自动估算
                const irsFactors = estimateTaskFactors(normalizedTitle, data.description)
                const irsComplexity = irsFactors.complexity ?? 3
                const irsRisk = irsFactors.risk ?? 2
                const irsTimeCost = irsFactors.timeCost ?? 3
                const irsIsRecurrent = irsFactors.isRecurrent ?? false
                const irsLoadScore = calculateTaskLoad({
                    complexity: irsComplexity,
                    risk: irsRisk,
                    timeCost: irsTimeCost,
                    isRecurrent: irsIsRecurrent,
                    estimate: undefined,
                    priority: data.priority || 'NONE',
                    dueDate: data.dueDate || null,
                })

                // 创建任务
                // 子任务使用继承的 phaseId，父任务使用传入的 phaseId
                // 使用自定义随机 ID 生成
                const newTask: Task = await tx.task.create({
                    data: {
                        id: generateTaskId(),
                        title: normalizedTitle,
                        description: data.description || null,
                        projectId: effectiveProjectId || null,
                        workspaceId: data.workspaceId,
                        parentId: data.parentId || null,
                        phaseId: data.parentId ? inheritedPhaseId : (data.phaseId || null),
                        targetRepositoryId: data.targetRepositoryId || null,
                        creatorId: currentUserId,
                        assigneeId: resolvedAssignee.assigneeId,
                        assignedAiEmployeeId: resolvedAssignee.assignedAiEmployeeId,
                        assignees: uniqueAssigneeIds?.length
                            ? { create: uniqueAssigneeIds.map((id) => ({ user: { connect: { id } } })) }
                            : undefined,
                        priority: data.priority || 'NONE',
                        status: data.status || 'TODO',
                        startTime: data.startTime || null,
                        endTime: data.endTime || null,
                        isAllDay: data.isAllDay ?? false,
                        dueDate: data.dueDate || null,
                        reminderTime: data.reminderTime || null,
                        number: taskNumber,
                        // v2: IRS 因子自动填充
                        complexity: irsComplexity,
                        risk: irsRisk,
                        timeCost: irsTimeCost,
                        isRecurrent: irsIsRecurrent,
                        loadScore: irsLoadScore,
                    },
                })

                return newTask
            }, {
                // 使用 Serializable 隔离级别确保事务的原子性
                isolationLevel: 'Serializable',
            })

            // Send notification if assigned to someone else (not to self)
            if (currentUserId && task.assigneeId && task.assigneeId !== currentUserId) {
                await prisma.notification.create({
                    data: {
                        userId: task.assigneeId,
                        type: 'TASK_ASSIGNED',
                        title: '新任务分配',
                        content: `${session?.user?.name || '有人'}给你分配了任务：${normalizedTitle}`,
                        data: { taskId: task.id, projectId: task.projectId },
                    }
                })

                // 实时推送：向被指派用户发送弹窗通知
                emitTaskAssigned(
                    task.id,
                    task.title,
                    task.assigneeId,
                    currentUserId,
                    session?.user?.name || '',
                    task.projectId
                ).catch(err => console.error('[Realtime] Failed to emit task assigned:', err))
            }

            // 记录创建活动
            await recordTaskActivity(task.id, ACTIVITY_ACTIONS.CREATED)
            await maybeSeedExecutionReadyTaskPacket({
                taskId: task.id,
                sourceProposalId: data.sourceProposalId,
                executionReadyTaskPacketSeed: data.executionReadyTaskPacketSeed,
            })

            const executionStart = await maybeAutoStartAiTaskExecution(
                task.id,
                task.assignedAiEmployeeId ?? null,
                currentUserId,
                session.user.name
            )

            if (data.description) {
                await createMentionNotifications({
                    actorId: currentUserId,
                    actorName: session.user.name,
                    nextContent: data.description,
                    target: {
                        kind: 'task',
                        workspaceId: task.workspaceId,
                        taskId: task.id,
                        taskTitle: task.title,
                        projectId: task.projectId,
                        creatorId: currentUserId,
                        assigneeId: task.assigneeId,
                        assigneeIds: uniqueAssigneeIds,
                    },
                })
            }

            // 记录项目活动（如果任务属于某个项目）
            if (task.projectId) {
                if (data.parentId) {
                    // 子任务：获取父任务信息
                    const parentTask = await prisma.task.findUnique({
                        where: { id: data.parentId },
                        select: { title: true },
                    })
                    await logProjectActivity(task.projectId, 'SUBTASK_ADDED', {
                        newValue: task.title,
                        metadata: {
                            taskId: task.id,
                            parentTaskId: data.parentId,
                            parentTaskTitle: parentTask?.title,
                        },
                    })
                } else {
                    // 根任务
                    await logProjectActivity(task.projectId, 'TASK_ADDED', {
                        newValue: task.title,
                        metadata: { taskId: task.id },
                    })
                }
            }

            // 实时更新：发射任务创建事件
            if (task.projectId) {
                emitTaskCreated(
                    task.id,
                    task.projectId,
                    task.workspaceId,
                    currentUserId,
                    session?.user?.name || ''
                ).catch(err => console.error('[Realtime] Failed to emit task created:', err))
            } else {
                emitTaskCreated(
                    task.id,
                    null,
                    task.workspaceId,
                    currentUserId,
                    session?.user?.name || ''
                ).catch(err => console.error('[Realtime] Failed to emit task created:', err))
            }

            // 行为追踪：记录任务创建
            trackTaskCreatedEvent({
                userId: currentUserId,
                workspaceId: data.workspaceId,
                taskId: task.id,
                taskTitle: task.title,
                projectId: task.projectId,
                priority: task.priority,
            })

            // 自动调度逻辑：如果没有设置时间且用户启用了自动调度
            if (!task.startTime && !task.endTime) {
                try {
                    const scheduler = getDailyScheduler()
                    // 注意：这里使用 currentUserId
                    const prefs = await scheduler.getSchedulingPreferences(currentUserId)
                    if (prefs.autoScheduleEnabled) {
                        const scheduleResult = await scheduler.scheduleTask(task.id, currentUserId)
                        if (scheduleResult.success) {
                            task.startTime = scheduleResult.scheduledStart ?? null
                            task.endTime = scheduleResult.scheduledEnd ?? null
                            const suggestedPriority = toTaskPriority(scheduleResult.suggestedPriority)
                            if (suggestedPriority) {
                                task.priority = suggestedPriority
                            }
                        }
                    }
                } catch (err) {
                    console.error('[AutoSchedule] Failed to auto schedule task:', err)
                }
            }

            // v2: 异步触发周期 IRS 更新
            queueWeeklyPlanIRSRefresh(data.workspaceId, [{
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: task.status,
                completionDates: isCompletedTaskStatus(task.status) ? [new Date()] : [],
            }])
            queueDailyRhythmRefresh(
                data.workspaceId,
                getPersonalTaskOwnerIds({
                    creatorId: currentUserId,
                    assigneeId: task.assigneeId,
                    assignees: (uniqueAssigneeIds ?? []).map((userId) => ({ userId })),
                }),
                [
                    new Date(),
                    task.startTime,
                    task.endTime,
                    task.dueDate,
                ]
            )
            await maybeEvaluateProjectManagerForProjects(data.workspaceId, [task.projectId])

            return {
                success: true,
                message: '任务创建成功',
                task,
                executionStart,
            }
        } catch (error) {
            lastError = error instanceof Error ? error : new Error(String(error))

            // 检查是否是唯一约束冲突错误 (P2002) 或序列化失败
            if (isRetryableTaskCreateError(error) && attempt < MAX_RETRIES - 1) {
                // 添加随机延迟后重试，避免多个请求同时重试
                const delay = Math.random() * 100 * (attempt + 1)
                await new Promise(resolve => setTimeout(resolve, delay))
                continue
            }

            // 非竞态条件错误或已达到最大重试次数，直接抛出
            console.error('Create task error:', error)
            return {
                success: false,
                message: lastError.message || '创建任务失败',
            }
        }
    }

    // 所有重试都失败
    console.error('Create task failed after retries:', lastError)
    return {
        success: false,
        message: lastError?.message || '创建任务失败，请稍后重试',
    }
}

/**
 * Create a new task with explicit userId (for AI tools)
 * 与 createTask 相同，但接受 userId 参数而不是从 auth() 获取
 * 用于 AI 工具调用场景，避免 Server Action 中 auth() 无法获取 session 的问题
 */
export async function createTaskWithUserId(data: CreateTaskInput, userId: string, userName?: string): Promise<TaskMutationResult> {
    const MAX_RETRIES = 3
    let lastError: Error | null = null

    if (!userId) {
        return { success: false, message: '用户ID不能为空' }
    }

    // 子任务：优先从父任务继承所属项目，避免模型把 parentId 误填到 projectId 导致创建失败
    let effectiveProjectIdForPermission: string | null = data.projectId || null
    if (data.parentId) {
        const parentTask = await prisma.task.findUnique({
            where: { id: data.parentId },
            select: { projectId: true, workspaceId: true, parentId: true },
        })
        if (!parentTask) return { success: false, message: '父任务不存在' }
        if (parentTask.parentId) {
            return { success: false, message: '子任务不能再添加子任务（限制为2级）' }
        }
        if (parentTask.workspaceId !== data.workspaceId) {
            return { success: false, message: '父任务不属于当前团队，无法创建子任务' }
        }
        effectiveProjectIdForPermission = parentTask.projectId || null
    }

    // 如果是项目任务，禁止在已删除项目中创建
    if (effectiveProjectIdForPermission) {
        const project = await prisma.project.findUnique({
            where: { id: effectiveProjectIdForPermission },
            select: { status: true, deletedAt: true },
        })
        if (!project) {
            return { success: false, message: '项目不存在' }
        }
        if (project.deletedAt || project.status === 'DELETED') {
            return { success: false, message: '项目已删除，无法创建任务' }
        }
    }

    if (data.targetRepositoryId) {
        const repository = await prisma.repository.findFirst({
            where: {
                id: data.targetRepositoryId,
                workspaceId: data.workspaceId,
                status: 'ACTIVE',
            },
            select: {
                id: true,
            },
        })

        if (!repository) {
            return { success: false, message: '目标仓库不存在或不可用' }
        }
    }

    // 检查权限：优先检查项目级别权限，如果没有项目则检查工作区级别权限
    if (effectiveProjectIdForPermission) {
        const hasPermission = await checkProjectPermission(
            userId,
            effectiveProjectIdForPermission,
            'TASK',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限在该项目中创建任务' }
        }
    } else {
        const hasPermission = await checkWorkspacePermission(
            userId,
            data.workspaceId,
            'TASK',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限创建任务' }
        }
    }

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
            // If parentId is provided, verify it's a root task (no parent)
            // 子任务自动继承父任务的 phaseId
            let inheritedPhaseId: string | null = null
            let inheritedProjectId: string | null = null
            if (data.parentId) {
                const parentTask = await prisma.task.findUnique({
                    where: { id: data.parentId },
                    select: { parentId: true, phaseId: true, projectId: true, workspaceId: true },
                })
                if (parentTask?.parentId) {
                    return {
                        success: false,
                        message: '子任务不能再添加子任务（限制为2级）',
                    }
                }
                if (parentTask?.workspaceId && parentTask.workspaceId !== data.workspaceId) {
                    return { success: false, message: '父任务不属于当前团队，无法创建子任务' }
                }
                // 子任务继承父任务的里程碑
                inheritedPhaseId = parentTask?.phaseId || null
                inheritedProjectId = parentTask?.projectId || null
            }

            // projectId 可以为 null（Inbox 任务）
            const projectId = data.projectId || null
            const effectiveProjectId = data.parentId ? inheritedProjectId : projectId

            // 检查项目是否存在且未删除，并验证项目属于同一工作空间
            if (effectiveProjectId) {
                const project = await prisma.project.findUnique({
                    where: { id: effectiveProjectId },
                    select: { status: true, workspaceId: true },
                })
                if (!project) {
                    return {
                        success: false,
                        message: '项目不存在',
                    }
                }
                if (project.status === 'DELETED') {
                    return {
                        success: false,
                        message: '无法在已删除的项目中创建任务',
                    }
                }
                // 验证项目属于同一工作空间
                if (project.workspaceId !== data.workspaceId) {
                    return {
                        success: false,
                        message: '无法在其他团队的项目中创建任务',
                    }
                }
            }

            // 验证开始时间必须早于结束时间
            if (data.startTime && data.dueDate && data.startTime >= data.dueDate) {
                return {
                    success: false,
                    message: '开始时间必须早于结束时间',
                }
            }

            const normalizedTitle = data.parentId && !data.preserveTitle
                ? normalizeTaskTitleForSubtask(data.title)
                : data.title.trim()
            const resolvedAssignee = await resolveTaskSingleAssignee(
                data.workspaceId,
                data.assigneeId
            )
            if (resolvedAssignee.error) {
                return {
                    success: false,
                    message: resolvedAssignee.error,
                }
            }
            const uniqueAssigneeIds = data.assigneeIds?.length
                ? [...new Set(data.assigneeIds.filter((value): value is string => typeof value === 'string' && value.length > 0))]
                : undefined

            // 使用事务和原子递增来生成任务编号，避免竞态条件
            const task: Task = await prisma.$transaction(async (tx): Promise<Task> => {
                // 获取当前工作区中最大的任务编号
                const maxTaskNumber = await tx.task.aggregate({
                    where: { workspaceId: data.workspaceId },
                    _max: { number: true },
                })

                // 获取当前工作区的 taskCounter
                const workspace = await tx.workspace.findUnique({
                    where: { id: data.workspaceId },
                    select: { taskCounter: true },
                })

                // 计算新的任务编号：取 max(taskCounter, maxTaskNumber) + 1
                const currentMax = Math.max(
                    workspace?.taskCounter || 0,
                    maxTaskNumber._max.number || 0
                )
                const taskNumber = currentMax + 1

                // 更新工作区的 taskCounter 为新的编号
                await tx.workspace.update({
                    where: { id: data.workspaceId },
                    data: { taskCounter: taskNumber },
                })

                // v2: IRS 自动估算
                const irsFactors = estimateTaskFactors(normalizedTitle, data.description)
                const irsComplexity = irsFactors.complexity ?? 3
                const irsRisk = irsFactors.risk ?? 2
                const irsTimeCost = irsFactors.timeCost ?? 3
                const irsIsRecurrent = irsFactors.isRecurrent ?? false
                const irsLoadScore = calculateTaskLoad({
                    complexity: irsComplexity,
                    risk: irsRisk,
                    timeCost: irsTimeCost,
                    isRecurrent: irsIsRecurrent,
                    estimate: undefined,
                    priority: data.priority || 'NONE',
                    dueDate: data.dueDate || null,
                })

                // 创建任务
                // 使用自定义随机 ID 生成
                const newTask: Task = await tx.task.create({
                    data: {
                        id: generateTaskId(),
                        title: normalizedTitle,
                        description: data.description || null,
                        projectId: effectiveProjectId || null,
                        workspaceId: data.workspaceId,
                        parentId: data.parentId || null,
                        phaseId: data.parentId ? inheritedPhaseId : (data.phaseId || null),
                        targetRepositoryId: data.targetRepositoryId || null,
                        creatorId: userId,
                        assigneeId: resolvedAssignee.assigneeId,
                        assignedAiEmployeeId: resolvedAssignee.assignedAiEmployeeId,
                        assignees: uniqueAssigneeIds?.length
                            ? { create: uniqueAssigneeIds.map((id) => ({ user: { connect: { id } } })) }
                            : undefined,
                        priority: data.priority || 'NONE',
                        status: data.status || 'TODO',
                        startTime: data.startTime || null,
                        endTime: data.endTime || null,
                        isAllDay: data.isAllDay ?? false,
                        dueDate: data.dueDate || null,
                        reminderTime: data.reminderTime || null,
                        number: taskNumber,
                        // v2: IRS 因子自动填充
                        complexity: irsComplexity,
                        risk: irsRisk,
                        timeCost: irsTimeCost,
                        isRecurrent: irsIsRecurrent,
                        loadScore: irsLoadScore,
                    },
                })

                return newTask
            }, {
                isolationLevel: 'Serializable',
            })

            // Send notification if assigned to someone else (not to self)
            if (userId && task.assigneeId && task.assigneeId !== userId) {
                await prisma.notification.create({
                    data: {
                        userId: task.assigneeId,
                        type: 'TASK_ASSIGNED',
                        title: '新任务分配',
                        content: `${userName || '有人'}给你分配了任务：${normalizedTitle}`,
                        data: { taskId: task.id, projectId: task.projectId },
                    }
                })

                // 实时推送：向被指派用户发送弹窗通知
                emitTaskAssigned(
                    task.id,
                    task.title,
                    task.assigneeId,
                    userId,
                    userName || '',
                    task.projectId
                ).catch(err => console.error('[Realtime] Failed to emit task assigned:', err))
            }

            // 记录创建活动
            await recordTaskActivity(task.id, ACTIVITY_ACTIONS.CREATED)
            await maybeSeedExecutionReadyTaskPacket({
                taskId: task.id,
                sourceProposalId: data.sourceProposalId,
                executionReadyTaskPacketSeed: data.executionReadyTaskPacketSeed,
            })

            const executionStart = await maybeAutoStartAiTaskExecution(
                task.id,
                task.assignedAiEmployeeId ?? null,
                userId,
                userName
            )

            if (data.description) {
                await createMentionNotifications({
                    actorId: userId,
                    actorName: userName,
                    nextContent: data.description,
                    target: {
                        kind: 'task',
                        workspaceId: task.workspaceId,
                        taskId: task.id,
                        taskTitle: task.title,
                        projectId: task.projectId,
                        creatorId: userId,
                        assigneeId: task.assigneeId,
                        assigneeIds: uniqueAssigneeIds,
                    },
                })
            }

            // 记录项目活动（如果任务属于某个项目）
            if (task.projectId) {
                if (data.parentId) {
                    // 子任务：获取父任务信息
                    const parentTask = await prisma.task.findUnique({
                        where: { id: data.parentId },
                        select: { title: true },
                    })
                    await logProjectActivity(task.projectId, 'SUBTASK_ADDED', {
                        newValue: task.title,
                        metadata: {
                            taskId: task.id,
                            parentTaskId: data.parentId,
                            parentTaskTitle: parentTask?.title,
                        },
                    })
                } else {
                    // 根任务
                    await logProjectActivity(task.projectId, 'TASK_ADDED', {
                        newValue: task.title,
                        metadata: { taskId: task.id },
                    })
                }
            }

            // 实时更新：发射任务创建事件
            if (task.projectId) {
                emitTaskCreated(
                    task.id,
                    task.projectId,
                    task.workspaceId,
                    userId,
                    userName || ''
                ).catch(err => console.error('[Realtime] Failed to emit task created:', err))
            } else {
                emitTaskCreated(
                    task.id,
                    null,
                    task.workspaceId,
                    userId,
                    userName || ''
                ).catch(err => console.error('[Realtime] Failed to emit task created:', err))
            }

            // 行为追踪：记录任务创建
            trackTaskCreatedEvent({
                userId: userId,
                workspaceId: data.workspaceId,
                taskId: task.id,
                taskTitle: task.title,
                projectId: task.projectId,
                priority: task.priority,
            })

            // 自动调度逻辑：如果没有设置时间且用户启用了自动调度
            if (!task.startTime && !task.endTime) {
                try {
                    const scheduler = getDailyScheduler()
                    // 注意：这里使用 userId
                    const prefs = await scheduler.getSchedulingPreferences(userId)
                    if (prefs.autoScheduleEnabled) {
                        const scheduleResult = await scheduler.scheduleTask(task.id, userId)
                        if (scheduleResult.success) {
                            task.startTime = scheduleResult.scheduledStart ?? null
                            task.endTime = scheduleResult.scheduledEnd ?? null
                            const suggestedPriority = toTaskPriority(scheduleResult.suggestedPriority)
                            if (suggestedPriority) {
                                task.priority = suggestedPriority
                            }
                        }
                    }
                } catch (err) {
                    console.error('[AutoSchedule] Failed to auto schedule task:', err)
                }
            }

            // v2: 异步触发周期 IRS 更新
            queueWeeklyPlanIRSRefresh(data.workspaceId, [{
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: task.status,
                completionDates: isCompletedTaskStatus(task.status) ? [new Date()] : [],
            }])
            queueDailyRhythmRefresh(
                data.workspaceId,
                getPersonalTaskOwnerIds({
                    creatorId: userId,
                    assigneeId: task.assigneeId,
                    assignees: (uniqueAssigneeIds ?? []).map((userId) => ({ userId })),
                }),
                [
                    new Date(),
                    task.startTime,
                    task.endTime,
                    task.dueDate,
                ]
            )
            await maybeEvaluateProjectManagerForProjects(data.workspaceId, [task.projectId])

            return {
                success: true,
                message: '任务创建成功',
                task,
                executionStart,
            }
        } catch (error) {
            lastError = error instanceof Error ? error : new Error(String(error))

            // 检查是否是唯一约束冲突错误 (P2002) 或序列化失败
            if (isRetryableTaskCreateError(error) && attempt < MAX_RETRIES - 1) {
                // 添加随机延迟后重试，避免多个请求同时重试
                const delay = Math.random() * 100 * (attempt + 1)
                await new Promise(resolve => setTimeout(resolve, delay))
                continue
            }

            // 非竞态条件错误或已达到最大重试次数，直接抛出
            console.error('Create task error:', error)
            return {
                success: false,
                message: lastError.message || '创建任务失败',
            }
        }
    }

    // 所有重试都失败
    console.error('Create task failed after retries:', lastError)
    return {
        success: false,
        message: lastError?.message || '创建任务失败，请稍后重试',
    }
}

/**
 * Get a single task by ID
 */
export async function getTask(taskId: string): Promise<TaskWithSubtasks | null> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return null
        }

        // 先获取任务基本信息以检查权限
        const taskBasic = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                status: true,
                deletedAt: true,
                workspaceId: true,
                projectId: true,
                creatorId: true,
                assigneeId: true,
                assignees: { select: { userId: true } },
            },
        })
        if (!taskBasic) return null

        // 软删除任务不可见/不可操作（兼容旧 status=DELETED）
        if (taskBasic.deletedAt || taskBasic.status === 'DELETED') return null

        // 已删除项目下的任务不可见/不可操作
        if (taskBasic.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: taskBasic.projectId },
                select: { status: true, deletedAt: true },
            })
            if (!project || project.deletedAt || project.status === 'DELETED') return null
        }

        // 检查任务权限
        const hasPermission = await checkTaskPermission(session.user.id, taskBasic, 'READ')
        if (!hasPermission) return null

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: {
                assignees: { select: { userId: true } },
                parent: { select: { id: true, title: true } },
                subtasks: {
                    orderBy: [
                        { status: 'asc' },
                        { createdAt: 'desc' },
                    ],
                    where: { deletedAt: null, status: { not: 'DELETED' } },
                    include: {
                        assignees: { select: { userId: true } }
                    },
                },
            },
        })

        if (!task) return null

        const membershipMap = await getWeeklyPlanMembershipMap(task.workspaceId, [
            {
                id: task.id,
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                createdAt: task.createdAt,
                status: task.status,
            },
            ...task.subtasks.map((sub) => ({
                id: sub.id,
                startTime: sub.startTime,
                endTime: sub.endTime,
                dueDate: sub.dueDate,
                createdAt: sub.createdAt,
                status: sub.status,
            })),
        ])

        return {
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            dueDate: task.dueDate,
            startTime: task.startTime,
            endTime: task.endTime,
            order: task.order,
            number: task.number,
            createdAt: task.createdAt,
            updatedAt: task.updatedAt,
            parentId: task.parentId,
            parent: task.parent,
            phaseId: task.phaseId,
            assigneeId: task.assigneeId,
            assigneeIds: task.assignees.map(a => a.userId),
            projectId: task.projectId,
            weeklyPlans: membershipMap.get(task.id) ?? [],

            workspaceId: task.workspaceId,
            assignedAiEmployeeId: task.assignedAiEmployeeId,
            runtimeProfileOverrideId: task.runtimeProfileOverrideId,
            permissionPreset: task.permissionPreset,
            lastRunId: task.lastRunId,
            executionSummary: task.executionSummary,
            executionState: task.executionState,
            executionBlockerCode: task.executionBlockerCode,
            latestOutcomeStatus: task.latestOutcomeStatus,
            reminderTime: task.reminderTime,
            subtasks: task.subtasks.map(sub => ({
                id: sub.id,
                title: sub.title,
                description: sub.description,
                status: sub.status,
                priority: sub.priority,
                dueDate: sub.dueDate,
                startTime: sub.startTime,
                endTime: sub.endTime,
                order: sub.order,
                number: sub.number,
                createdAt: sub.createdAt,
                updatedAt: sub.updatedAt,
                parentId: sub.parentId,
                phaseId: sub.phaseId,
                assigneeId: sub.assigneeId,
                assigneeIds: sub.assignees.map(a => a.userId),
                projectId: sub.projectId,
                weeklyPlans: membershipMap.get(sub.id) ?? [],
                workspaceId: sub.workspaceId,
                assignedAiEmployeeId: sub.assignedAiEmployeeId,
                reminderTime: sub.reminderTime,
                subtasks: [],
            })),
        }
    } catch (error) {
        console.error('Get task error:', error)
        return null
    }
}

/**
 * Get all tasks for a project (with nested subtasks)
 */
export async function getProjectTasks(projectId: string): Promise<TaskWithSubtasks[]> {
    const session = await auth()
    if (!session?.user?.id) {
        return []
    }

    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { status: true, deletedAt: true },
    })
    if (!project || project.deletedAt || project.status === 'DELETED') {
        return []
    }

    // 检查项目级别 TASK READ 权限
    const hasPermission = await checkProjectPermission(
        session.user.id,
        projectId,
        'TASK',
        'READ'
    )
    if (!hasPermission) {
        return []
    }

    // Get all root tasks (no parent)
    const rootTasks = await prisma.task.findMany({
        where: {
            projectId,
            parentId: null,
            deletedAt: null,
            status: { not: 'DELETED' },
        },
        orderBy: [
            { status: 'asc' },
            { createdAt: 'asc' },
        ],
        include: {
            assignees: { select: { userId: true } },
            subtasks: {
                orderBy: [
                    { status: 'asc' },
                    { createdAt: 'desc' },
                ],
                where: { deletedAt: null, status: { not: 'DELETED' } },
                include: {
                    assignees: { select: { userId: true } }
                },
            },
        },
    })

    const membershipMap = await getWeeklyPlanMembershipMap(
        rootTasks[0]?.workspaceId ?? '',
        rootTasks.flatMap((task) => ([
            {
                id: task.id,
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                createdAt: task.createdAt,
                status: task.status,
            },
            ...task.subtasks.map((sub) => ({
                id: sub.id,
                startTime: sub.startTime,
                endTime: sub.endTime,
                dueDate: sub.dueDate,
                createdAt: sub.createdAt,
                status: sub.status,
            })),
        ]))
    )

    return rootTasks.map(task => ({
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate,
        startTime: task.startTime,
        endTime: task.endTime,
        order: task.order,
        number: task.number,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        parentId: task.parentId,
        phaseId: task.phaseId,
        assigneeId: task.assigneeId,
        assigneeIds: task.assignees.map(a => a.userId),
        projectId: task.projectId,
        weeklyPlans: membershipMap.get(task.id) ?? [],
        workspaceId: task.workspaceId,
        assignedAiEmployeeId: task.assignedAiEmployeeId,
        reminderTime: task.reminderTime,
        subtasks: task.subtasks.map(sub => ({
            id: sub.id,
            title: sub.title,
            description: sub.description,
            status: sub.status,
            priority: sub.priority,
            dueDate: sub.dueDate,
            startTime: sub.startTime,
            endTime: sub.endTime,
            order: sub.order,
            number: sub.number,
            createdAt: sub.createdAt,
            updatedAt: sub.updatedAt,
            parentId: sub.parentId,
            phaseId: sub.phaseId,
            assigneeId: sub.assigneeId,
            assigneeIds: sub.assignees.map(a => a.userId),
            projectId: sub.projectId,
            weeklyPlans: membershipMap.get(sub.id) ?? [],
            workspaceId: sub.workspaceId,
            assignedAiEmployeeId: sub.assignedAiEmployeeId,
            reminderTime: sub.reminderTime,
            subtasks: [],
        })),
    }))
}

/**
 * Update task status
 */
export async function updateTaskStatus(
    taskId: string,
    status: TaskStatus
) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        // 获取原状态和权限检查信息
        const originalTask = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                status: true,
                deletedAt: true,
                workspaceId: true,
                projectId: true,
                parentId: true,
                phaseId: true,
                creatorId: true,
                assigneeId: true,
                title: true,
                priority: true,
                createdAt: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                activities: {
                    where: {
                        action: 'STATUS_CHANGED',
                    },
                    select: {
                        createdAt: true,
                        newValue: true,
                    },
                },
                assignees: { select: { userId: true } },
            },
        })

        if (!originalTask) {
            return { success: false, message: '任务不存在' }
        }

        if (originalTask.deletedAt || originalTask.status === 'DELETED') {
            return { success: false, message: '任务已删除，无法操作' }
        }

        if (originalTask.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: originalTask.projectId },
                select: { status: true, deletedAt: true },
            })
            if (!project || project.deletedAt || project.status === 'DELETED') {
                return { success: false, message: '项目已删除，无法操作任务' }
            }
        }

        // 检查任务权限
        const hasPermission = await checkTaskPermission(session.user.id, originalTask, 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该任务' }
        }

        const completionTimeBackfill = buildCompletionTimeBackfillData(originalTask, {
            status,
            startTime: originalTask.startTime,
            endTime: originalTask.endTime,
            dueDate: originalTask.dueDate,
        })

        const task = await prisma.task.update({
            where: { id: taskId },
            data: {
                status,
                ...completionTimeBackfill.data,
            },
        })

        // 记录状态变更活动
        if (originalTask && originalTask.status !== status) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.STATUS_CHANGED,
                'status',
                STATUS_LABELS[originalTask.status] || originalTask.status,
                STATUS_LABELS[status] || status
            )
        }

        if (completionTimeBackfill.data.startTime) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.START_TIME_CHANGED,
                'startTime',
                serializeDateValue(originalTask.startTime),
                serializeDateValue(task.startTime)
            )
        }

        if (completionTimeBackfill.data.dueDate) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
                'dueDate',
                serializeDateValue(originalTask.dueDate),
                serializeDateValue(task.dueDate)
            )
        }

        if (completionTimeBackfill.data.endTime) {
            await recordTaskActivity(
                taskId,
                ACTIVITY_ACTIONS.END_TIME_CHANGED,
                'endTime',
                serializeDateValue(originalTask.endTime),
                serializeDateValue(task.endTime)
            )
        }

        revalidatePath(`/projects/${task.projectId}`)

        // 实时更新：发射任务状态变更事件
        if (originalTask.status !== status) {
            emitTaskStatusChanged(
                taskId,
                task.projectId,
                originalTask.workspaceId,
                session.user.id,
                session.user.name || '',
                originalTask.status,
                status
            ).catch(err => console.error('[Realtime] Failed to emit task status changed:', err))
        }

        if (originalTask.status !== status) {
            await applyTaskStatusSideEffects({
                actorId: session.user.id,
                actorName: session.user.name || '',
                tasks: [{
                    id: task.id,
                    title: originalTask.title,
                    status: task.status,
                    projectId: task.projectId,
                    workspaceId: task.workspaceId,
                    parentId: originalTask.parentId,
                    phaseId: originalTask.phaseId,
                }],
            })
        }

        // 行为追踪：如果任务完成，记录完成事件
        if (status === 'DONE' && originalTask.status !== 'DONE') {
            // 计算任务耗时（从创建到完成的分钟数）
            const durationMinutes = Math.round(
                (Date.now() - originalTask.createdAt.getTime()) / (1000 * 60)
            )
            trackTaskCompletedEvent({
                userId: session.user.id,
                workspaceId: originalTask.workspaceId,
                taskId: taskId,
                taskTitle: originalTask.title,
                priority: originalTask.priority,
                actualDuration: durationMinutes,
            })
        }

        // v2: 异步触发周期 IRS/PRS 重新计算
        if (originalTask.status !== status) {
            queueWeeklyPlanIRSRefresh(originalTask.workspaceId, [{
                startTime: originalTask.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: status,
                completionDates: [
                    ...extractCompletionDatesFromActivities(originalTask.activities),
                    ...(isCompletedTaskStatus(status) ? [new Date()] : []),
                ],
            }])
            queueDailyRhythmRefresh(
                originalTask.workspaceId,
                getPersonalTaskOwnerIds(originalTask),
                collectDailyRhythmRefreshDates([
                    {
                        startTime: originalTask.startTime,
                        endTime: originalTask.endTime,
                        dueDate: originalTask.dueDate,
                        completionDates: extractCompletionDatesFromActivities(originalTask.activities),
                    },
                    {
                        startTime: task.startTime,
                        endTime: task.endTime,
                        dueDate: task.dueDate,
                        completionDates: [
                            ...extractCompletionDatesFromActivities(originalTask.activities),
                            ...(isCompletedTaskStatus(status) ? [new Date()] : []),
                        ],
                    },
                ])
            )
        }

        await maybeEvaluateProjectManagerForProjects(originalTask.workspaceId, [
            originalTask.projectId,
            task.projectId,
        ])

        return { success: true, task }
    } catch (error) {
        console.error('Update task status error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新失败',
        }
    }
}

/**
 * Update task details
 */
export async function updateTask(
    taskId: string,
    data: {
        title?: string
        description?: string
        priority?: TaskPriority
        dueDate?: Date | null
        startTime?: Date | null
        endTime?: Date | null
        isAllDay?: boolean
        phaseId?: string | null
        reminderTime?: Date | null
        assigneeId?: string | null
        assigneeIds?: string[]
        status?: TaskStatus
        projectId?: string | null
    }
) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        // Fetch original task to check changes
        const originalTask = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                assigneeId: true,
                assignedAiEmployeeId: true,
                creatorId: true,
                title: true,
                description: true,
                status: true,
                deletedAt: true,
                priority: true,
                dueDate: true,
                startTime: true,
                endTime: true,
                projectId: true,
                workspaceId: true,
                parentId: true,
                phaseId: true,
                complexity: true,
                risk: true,
                timeCost: true,
                isRecurrent: true,
                estimate: true,
                activities: {
                    where: {
                        action: 'STATUS_CHANGED',
                    },
                    select: {
                        createdAt: true,
                        newValue: true,
                    },
                },
                assignees: { select: { userId: true } },
            }
        })

        if (!originalTask) {
            return { success: false, message: '任务不存在' }
        }

        if (originalTask.deletedAt || originalTask.status === 'DELETED') {
            return { success: false, message: '任务已删除，无法操作' }
        }

        if (originalTask.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: originalTask.projectId },
                select: { status: true, deletedAt: true },
            })
            if (!project || project.deletedAt || project.status === 'DELETED') {
                return { success: false, message: '项目已删除，无法操作任务' }
            }
        }

        // 检查任务权限
        const hasPermission = await checkTaskPermission(session.user.id, originalTask, 'UPDATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该任务' }
        }

        // 认领/更改负责人（assignee）限制：
        // - 项目成员（OWNER/ADMIN/MEMBER）可认领/更改
        // - EXTERNAL/VIEWER 保持原有行为：不允许更改负责人（避免“认领”权限扩散）
        const wantsChangeAssignee =
            data.assigneeId !== undefined ||
            data.assigneeIds !== undefined

        if (wantsChangeAssignee && originalTask.projectId) {
            const projectMembership = await prisma.projectMember.findUnique({
                where: {
                    projectId_userId: {
                        projectId: originalTask.projectId,
                        userId: session.user.id,
                    },
                },
                select: { role: true },
            })

            if (projectMembership?.role === 'EXTERNAL' || projectMembership?.role === 'VIEWER') {
                return { success: false, message: '外部成员无权更改负责人' }
            }
        }

        // 子任务不能修改项目和里程碑（继承自父任务）
        if (originalTask.parentId) {
            if (data.projectId !== undefined) {
                return { success: false, message: '子任务不能修改所属项目' }
            }
            if (data.phaseId !== undefined) {
                return { success: false, message: '子任务不能修改阶段' }
            }
        }

        // 处理 assignees 更新
        const { assigneeIds, projectId: newProjectId, ...restData } = data
        const updateData: Parameters<typeof prisma.task.update>[0]['data'] = restData
        let resolvedSingleAssignee: Awaited<ReturnType<typeof resolveTaskSingleAssignee>> | null = null

        if (data.assigneeId !== undefined) {
            resolvedSingleAssignee = await resolveTaskSingleAssignee(
                originalTask.workspaceId,
                data.assigneeId
            )

            if (resolvedSingleAssignee.error) {
                return { success: false, message: resolvedSingleAssignee.error }
            }

            updateData.assigneeId = resolvedSingleAssignee.assigneeId
            updateData.assignedAiEmployeeId = resolvedSingleAssignee.assignedAiEmployeeId
        }

        const titleOrDescriptionChanged = data.title !== undefined || data.description !== undefined
        const nextTitle = data.title ?? originalTask.title
        const nextDescription = data.description ?? originalTask.description ?? undefined
        const nextPriority = data.priority ?? originalTask.priority
        const completionTimeBackfill = buildCompletionTimeBackfillData(originalTask, {
            status: data.status ?? originalTask.status,
            startTime: data.startTime !== undefined ? data.startTime : originalTask.startTime,
            endTime: data.endTime !== undefined ? data.endTime : originalTask.endTime,
            dueDate: data.dueDate !== undefined ? data.dueDate : originalTask.dueDate,
        })
        Object.assign(updateData, completionTimeBackfill.data)
        const nextDueDate = completionTimeBackfill.data.dueDate !== undefined
            ? completionTimeBackfill.data.dueDate
            : (data.dueDate !== undefined ? data.dueDate : originalTask.dueDate)

        const previousEstimatedFactors = estimateTaskFactors(
            originalTask.title,
            originalTask.description ?? undefined
        )
        const currentFactors = {
            complexity: originalTask.complexity,
            risk: originalTask.risk,
            timeCost: originalTask.timeCost,
            isRecurrent: originalTask.isRecurrent,
        }

        const previousAutoFactors = {
            complexity: previousEstimatedFactors.complexity ?? 3,
            risk: previousEstimatedFactors.risk ?? 2,
            timeCost: previousEstimatedFactors.timeCost ?? 3,
            isRecurrent: previousEstimatedFactors.isRecurrent ?? false,
        }

        const shouldReestimateIRSFactors =
            titleOrDescriptionChanged &&
            areIRSFactorsEqual(currentFactors, previousAutoFactors)

        const nextFactors = shouldReestimateIRSFactors
            ? (() => {
                const estimated = estimateTaskFactors(nextTitle, nextDescription)
                return {
                    complexity: estimated.complexity ?? 3,
                    risk: estimated.risk ?? 2,
                    timeCost: estimated.timeCost ?? 3,
                    isRecurrent: estimated.isRecurrent ?? false,
                }
            })()
            : currentFactors

        const shouldRefreshTaskLoad =
            shouldReestimateIRSFactors ||
            data.priority !== undefined ||
            data.dueDate !== undefined ||
            completionTimeBackfill.data.dueDate !== undefined

        if (shouldReestimateIRSFactors) {
            updateData.complexity = nextFactors.complexity
            updateData.risk = nextFactors.risk
            updateData.timeCost = nextFactors.timeCost
            updateData.isRecurrent = nextFactors.isRecurrent
        }

        if (shouldRefreshTaskLoad) {
            updateData.loadScore = calculateTaskLoad({
                ...nextFactors,
                estimate: originalTask.estimate ?? undefined,
                priority: nextPriority,
                dueDate: nextDueDate,
            })
        }

        if (assigneeIds !== undefined) {
            updateData.assignees = {
                deleteMany: {},
                create: assigneeIds.map(userId => ({ userId }))
            }
        }

        // 检查 projectId 是否变化
        const projectIdChanged = newProjectId !== undefined && newProjectId !== originalTask.projectId

        // 如果要移动到新项目，检查目标项目是否存在且未删除
        if (projectIdChanged && newProjectId) {
            const targetProject = await prisma.project.findUnique({
                where: { id: newProjectId },
                select: { status: true, deletedAt: true },
            })
            if (!targetProject) {
                return { success: false, message: '目标项目不存在' }
            }
            if (targetProject.deletedAt || targetProject.status === 'DELETED') {
                return { success: false, message: '无法将任务移动到已删除的项目' }
            }
        }

        let task
        if (projectIdChanged) {
            // projectId 变化时，同时需要更新所有子任务的 projectId
            task = await prisma.$transaction(async (tx) => {
                // 先获取当前任务的子任务列表
                const currentTask = await tx.task.findUnique({
                    where: { id: taskId },
                    select: {
                        subtasks: { select: { id: true } }
                    },
                })

                // 更新主任务
                const updatedTask = await tx.task.update({
                    where: { id: taskId },
                    data: {
                        ...updateData,
                        projectId: newProjectId,
                    },
                })

                // 同步更新所有子任务的 projectId
                if (currentTask?.subtasks && currentTask.subtasks.length > 0) {
                    await tx.task.updateMany({
                        where: { parentId: taskId },
                        data: { projectId: newProjectId },
                    })
                }

                return updatedTask
            })
        } else {
            // projectId 没有变化，正常更新
            if (newProjectId !== undefined) {
                updateData.projectId = newProjectId
            }
            task = await prisma.task.update({
                where: { id: taskId },
                data: updateData,
            })
        }

        // 如果更新了 phaseId，同步更新所有子任务的 phaseId（子任务继承父任务的里程碑）
        if (data.phaseId !== undefined) {
            await prisma.task.updateMany({
                where: { parentId: taskId },
                data: { phaseId: data.phaseId },
            })
        }

        // 记录活动
        if (originalTask) {
            // 状态变更
            if (data.status && data.status !== originalTask.status) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.STATUS_CHANGED,
                    'status',
                    STATUS_LABELS[originalTask.status] || originalTask.status,
                    STATUS_LABELS[data.status] || data.status
                )
            }
            // 优先级变更
            if (data.priority && data.priority !== originalTask.priority) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.PRIORITY_CHANGED,
                    'priority',
                    PRIORITY_LABELS[originalTask.priority] || originalTask.priority,
                    PRIORITY_LABELS[data.priority] || data.priority
                )
            }
            // 指派人变更
            if (
                data.assigneeId !== undefined
                && (resolvedSingleAssignee?.assigneeId ?? null) !== originalTask.assigneeId
            ) {
                if (resolvedSingleAssignee?.assigneeId) {
                    await recordTaskActivity(
                        taskId,
                        ACTIVITY_ACTIONS.ASSIGNED,
                        'assigneeId',
                        originalTask.assigneeId,
                        resolvedSingleAssignee.assigneeId
                    )
                } else {
                    await recordTaskActivity(
                        taskId,
                        ACTIVITY_ACTIONS.UNASSIGNED,
                        'assigneeId',
                        originalTask.assigneeId,
                        null
                    )
                }
            }
            if (assigneeIds !== undefined) {
                const oldAssigneeIds = normalizeUserIds(originalTask.assignees.map((assignee) => assignee.userId))
                const newAssigneeIds = normalizeUserIds(assigneeIds)
                if (JSON.stringify(oldAssigneeIds) !== JSON.stringify(newAssigneeIds)) {
                    await recordTaskActivity(
                        taskId,
                        ACTIVITY_ACTIONS.ASSIGNEES_CHANGED,
                        'assigneeIds',
                        JSON.stringify(oldAssigneeIds),
                        JSON.stringify(newAssigneeIds)
                    )
                }
            }
            if (projectIdChanged) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.PROJECT_CHANGED,
                    'projectId',
                    originalTask.projectId,
                    newProjectId ?? null
                )
            }
            const nextActivityStartTime = completionTimeBackfill.data.startTime !== undefined
                ? completionTimeBackfill.data.startTime
                : data.startTime
            const nextActivityEndTime = completionTimeBackfill.data.endTime !== undefined
                ? completionTimeBackfill.data.endTime
                : data.endTime
            const nextActivityDueDate = completionTimeBackfill.data.dueDate !== undefined
                ? completionTimeBackfill.data.dueDate
                : data.dueDate

            if (nextActivityStartTime !== undefined && serializeDateValue(nextActivityStartTime) !== serializeDateValue(originalTask.startTime)) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.START_TIME_CHANGED,
                    'startTime',
                    serializeDateValue(originalTask.startTime),
                    serializeDateValue(nextActivityStartTime)
                )
            }
            if (nextActivityEndTime !== undefined && serializeDateValue(nextActivityEndTime) !== serializeDateValue(originalTask.endTime)) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.END_TIME_CHANGED,
                    'endTime',
                    serializeDateValue(originalTask.endTime),
                    serializeDateValue(nextActivityEndTime)
                )
            }
            if (nextActivityDueDate !== undefined && serializeDateValue(nextActivityDueDate) !== serializeDateValue(originalTask.dueDate)) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.DUE_DATE_CHANGED,
                    'dueDate',
                    serializeDateValue(originalTask.dueDate),
                    serializeDateValue(nextActivityDueDate)
                )
            }
            if (nextFactors.complexity !== originalTask.complexity) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                    'complexity',
                    String(originalTask.complexity),
                    String(nextFactors.complexity)
                )
            }
            if (nextFactors.risk !== originalTask.risk) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                    'risk',
                    String(originalTask.risk),
                    String(nextFactors.risk)
                )
            }
            if (nextFactors.timeCost !== originalTask.timeCost) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                    'timeCost',
                    String(originalTask.timeCost),
                    String(nextFactors.timeCost)
                )
            }
            if (nextFactors.isRecurrent !== originalTask.isRecurrent) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.IRS_FACTORS_CHANGED,
                    'isRecurrent',
                    String(originalTask.isRecurrent),
                    String(nextFactors.isRecurrent)
                )
            }
            // 标题变更
            if (data.title && data.title !== originalTask.title) {
                await recordTaskActivity(
                    taskId,
                    ACTIVITY_ACTIONS.TITLE_CHANGED,
                    'title',
                    originalTask.title,
                    data.title
                )
            }
        }

        // Check for reassignment notification
        if (
            session?.user?.id &&
            resolvedSingleAssignee?.assigneeId &&
            resolvedSingleAssignee.assigneeId !== originalTask?.assigneeId &&
            resolvedSingleAssignee.assigneeId !== session.user.id
        ) {
            await prisma.notification.create({
                data: {
                    userId: resolvedSingleAssignee.assigneeId,
                    type: 'TASK_ASSIGNED',
                    title: '任务分配',
                    content: `${session.user.name || '有人'}给你分配了任务：${task.title}`,
                    data: { taskId: task.id, projectId: task.projectId },
                }
            })

            // 实时推送：向被指派用户发送弹窗通知
            emitTaskAssigned(
                task.id,
                task.title,
                resolvedSingleAssignee.assigneeId,
                session.user.id,
                session.user.name || '',
                task.projectId
            ).catch(err => console.error('[Realtime] Failed to emit task assigned:', err))
        }

        if (data.description !== undefined) {
            await createMentionNotifications({
                actorId: session.user.id,
                actorName: session.user.name,
                previousContent: originalTask.description,
                nextContent: data.description,
                target: {
                    kind: 'task',
                    workspaceId: task.workspaceId,
                    taskId: task.id,
                    taskTitle: task.title,
                    projectId: task.projectId,
                    creatorId: originalTask.creatorId,
                    assigneeId: task.assigneeId,
                    assigneeIds: assigneeIds ?? originalTask.assignees.map((assignee) => assignee.userId),
                },
            })
        }

        revalidatePath(`/projects/${task.projectId}`)
        revalidatePath('/')
        revalidatePath('/')

        // 实时更新：发射任务更新事件
        if (task.projectId) {
            emitTaskUpdated(
                taskId,
                task.projectId,
                task.workspaceId,
                session.user.id,
                session.user.name || '',
                Object.keys(data)
            ).catch(err => console.error('[Realtime] Failed to emit task updated:', err))
        } else {
            emitTaskUpdated(
                taskId,
                null,
                task.workspaceId,
                session.user.id,
                session.user.name || '',
                Object.keys(data)
            ).catch(err => console.error('[Realtime] Failed to emit task updated:', err))
        }

        if (originalTask.status !== task.status) {
            await applyTaskStatusSideEffects({
                actorId: session.user.id,
                actorName: session.user.name || '',
                tasks: [{
                    id: task.id,
                    title: task.title,
                    status: task.status,
                    projectId: task.projectId,
                    workspaceId: task.workspaceId,
                    parentId: originalTask.parentId,
                    phaseId: task.phaseId,
                }],
            })
        }

        const assigneeIdChanged = data.assigneeId !== undefined && (
            resolvedSingleAssignee?.assigneeId !== originalTask.assigneeId
            || resolvedSingleAssignee?.assignedAiEmployeeId !== originalTask.assignedAiEmployeeId
        )
        const assigneeIdsChanged = assigneeIds !== undefined &&
            JSON.stringify(normalizeUserIds(originalTask.assignees.map((assignee) => assignee.userId))) !== JSON.stringify(normalizeUserIds(assigneeIds))

        const shouldRefreshWeeklyPlanIRS =
            originalTask.status !== task.status ||
            shouldRefreshTaskLoad ||
            data.startTime !== undefined ||
            data.endTime !== undefined ||
            data.dueDate !== undefined ||
            completionTimeBackfill.data.startTime !== undefined ||
            completionTimeBackfill.data.endTime !== undefined ||
            completionTimeBackfill.data.dueDate !== undefined ||
            projectIdChanged ||
            assigneeIdChanged ||
            assigneeIdsChanged

        if (shouldRefreshWeeklyPlanIRS) {
            queueWeeklyPlanIRSRefresh(originalTask.workspaceId, [
                {
                    startTime: originalTask.startTime,
                    endTime: originalTask.endTime,
                    dueDate: originalTask.dueDate,
                    status: originalTask.status,
                    completionDates: extractCompletionDatesFromActivities(originalTask.activities),
                },
                {
                    startTime: task.startTime,
                    endTime: task.endTime,
                    dueDate: task.dueDate,
                    status: task.status,
                    completionDates: [
                        ...extractCompletionDatesFromActivities(originalTask.activities),
                        ...(isCompletedTaskStatus(task.status) && !isCompletedTaskStatus(originalTask.status) ? [new Date()] : []),
                    ],
                },
            ])
            queueDailyRhythmRefresh(
                originalTask.workspaceId,
                [
                    ...getPersonalTaskOwnerIds(originalTask),
                    ...getPersonalTaskOwnerIds({
                        creatorId: originalTask.creatorId,
                        assigneeId: resolvedSingleAssignee?.assigneeId ?? null,
                        assignees: (assigneeIds ?? []).map((userId) => ({ userId })),
                    }),
                ],
                collectDailyRhythmRefreshDates([
                    {
                        startTime: originalTask.startTime,
                        endTime: originalTask.endTime,
                        dueDate: originalTask.dueDate,
                        completionDates: extractCompletionDatesFromActivities(originalTask.activities),
                    },
                    {
                        startTime: task.startTime,
                        endTime: task.endTime,
                        dueDate: task.dueDate,
                        completionDates: [
                            ...extractCompletionDatesFromActivities(originalTask.activities),
                            ...(isCompletedTaskStatus(task.status) && !isCompletedTaskStatus(originalTask.status) ? [new Date()] : []),
                        ],
                    },
                ])
            )
        }

        if (assigneeIdChanged && task.assignedAiEmployeeId) {
            await maybeAutoStartAiTaskExecution(
                task.id,
                task.assignedAiEmployeeId,
                session.user.id,
                session.user.name
            )
        }

        await maybeEvaluateProjectManagerForProjects(originalTask.workspaceId, [
            originalTask.projectId,
            task.projectId,
        ])

        return { success: true, task }
    } catch (error) {
        console.error('Update task error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新失败',
        }
    }
}

/**
 * Delete a task (and its subtasks via cascade)
 * @param taskId 任务 ID
 * @param options.expectedWorkspaceId 可选：期望的工作区 ID，用于安全验证（防止跨工作区删除）
 */
export async function deleteTask(taskId: string, options?: { expectedWorkspaceId?: string }) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        // 先获取任务信息以检查权限
        const taskToDelete = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                workspaceId: true,
                projectId: true,
                creatorId: true,
                assigneeId: true,
                deletedAt: true,
                title: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                activities: {
                    where: {
                        action: 'STATUS_CHANGED',
                    },
                    select: {
                        createdAt: true,
                        newValue: true,
                    },
                },
                assignees: { select: { userId: true } },
            },
        })

        if (!taskToDelete) {
            return { success: false, message: '任务不存在' }
        }

        if (taskToDelete.deletedAt) {
            return { success: false, message: '任务已删除' }
        }

        // 🔒 安全验证：如果提供了 expectedWorkspaceId，验证任务是否属于该工作区
        // 防止通过 AI 对话框意外删除其他工作区的任务
        if (options?.expectedWorkspaceId && taskToDelete.workspaceId !== options.expectedWorkspaceId) {
            console.warn(`[deleteTask] Workspace mismatch: task belongs to ${taskToDelete.workspaceId}, but expected ${options.expectedWorkspaceId}`)
            return { success: false, message: '无法删除其他团队的任务' }
        }

        if (taskToDelete.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: taskToDelete.projectId },
                select: { status: true, deletedAt: true },
            })
            if (!project || project.deletedAt || project.status === 'DELETED') {
                return { success: false, message: '项目已删除，无法操作任务' }
            }
        }

        // 检查任务权限
        const hasPermission = await checkTaskPermission(session.user.id, taskToDelete, 'DELETE')
        if (!hasPermission) {
            return { success: false, message: '没有权限删除该任务' }
        }

        const taskFamily = await prisma.task.findMany({
            where: {
                OR: [
                    { id: taskId },
                    { parentId: taskId, deletedAt: null },
                ],
            },
            select: {
                workspaceId: true,
                creatorId: true,
                assigneeId: true,
                status: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                assignees: { select: { userId: true } },
                activities: {
                    where: {
                        action: 'STATUS_CHANGED',
                    },
                    select: {
                        createdAt: true,
                        newValue: true,
                    },
                },
            },
        })

        const now = new Date()
        const task = await prisma.$transaction(async (tx) => {
            const updated = await tx.task.update({
                where: { id: taskId },
                data: { deletedAt: now },
            })
            await tx.task.updateMany({
                where: { parentId: taskId, deletedAt: null },
                data: { deletedAt: now },
            })
            return updated
        })

        await recordTaskActivity(
            taskId,
            ACTIVITY_ACTIONS.DELETED,
            'deletedAt',
            null,
            now.toISOString()
        )

        // 刷新相关页面
        if (task.projectId) {
            revalidatePath(`/projects/${task.projectId}`)
        }
        revalidatePath('/')
        revalidatePath('/')

        // 实时更新：发射任务删除事件（支持项目任务和收件箱任务）
        emitTaskDeleted(
            taskId,
            taskToDelete.projectId,
            session.user.id,
            session.user.name || '',
            taskToDelete.workspaceId  // 🆕 传递 workspaceId 以支持收件箱任务
        ).catch(err => console.error('[Realtime] Failed to emit task deleted:', err))

        // 行为追踪：记录任务删除
        trackTaskDeletedEvent({
            userId: session.user.id,
            workspaceId: taskToDelete.workspaceId,
            taskId: taskId,
            taskTitle: taskToDelete.title,
            projectId: taskToDelete.projectId,
        })

        const deletedTaskSnapshots = taskFamily.length > 0
            ? taskFamily.map((entry) => ({
                startTime: entry.startTime,
                endTime: entry.endTime,
                dueDate: entry.dueDate,
                status: entry.status as TaskStatus,
                completionDates: extractCompletionDatesFromActivities(entry.activities),
            }))
            : [{
                startTime: taskToDelete.startTime,
                endTime: taskToDelete.endTime,
                dueDate: taskToDelete.dueDate,
                status: task.status,
                completionDates: extractCompletionDatesFromActivities(taskToDelete.activities),
            }]

        queueWeeklyPlanIRSRefresh(taskToDelete.workspaceId, deletedTaskSnapshots)
        queueDailyRhythmRefresh(
            taskToDelete.workspaceId,
            [...new Set(
                (taskFamily.length > 0 ? taskFamily : [taskToDelete]).flatMap((entry) => getPersonalTaskOwnerIds(entry))
            )],
            collectDailyRhythmRefreshDates(deletedTaskSnapshots)
        )
        await maybeEvaluateProjectManagerForProjects(taskToDelete.workspaceId, [taskToDelete.projectId])

        return { success: true, message: '任务已删除' }
    } catch (error) {
        console.error('Delete task error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除失败',
        }
    }
}

/**
 * Get task statistics for a project
 * 统计所有任务（包括子任务），但排除：
 * 1. 状态为 DELETED 的任务
 * 2. 父任务状态为 DELETED 的子任务
 */
export async function getProjectTaskStats(projectId: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { total: 0, done: 0, inProgress: 0, todo: 0, completionRate: 0 }
    }

    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { status: true, deletedAt: true },
    })
    if (!project || project.deletedAt || project.status === 'DELETED') {
        return { total: 0, done: 0, inProgress: 0, todo: 0, completionRate: 0 }
    }

    // 检查项目级别 TASK READ 权限
    const hasPermission = await checkProjectPermission(
        session.user.id,
        projectId,
        'TASK',
        'READ'
    )
    if (!hasPermission) {
        return { total: 0, done: 0, inProgress: 0, todo: 0, completionRate: 0 }
    }

    const taskStatusGroups = await prisma.task.groupBy({
        by: ['status'],
        where: {
            projectId,
            deletedAt: null,
            status: { not: 'DELETED' },
            // 排除父任务已删除的子任务
            OR: [
                { parentId: null },  // 根任务
                { parent: { deletedAt: null, status: { not: 'DELETED' } } },  // 父任务未删除的子任务
            ],
        },
        _count: { id: true },
    })

    const counts = taskStatusGroups.reduce((acc, group) => {
        acc.total += group._count.id
        if (group.status === 'DONE') acc.done += group._count.id
        if (group.status === 'IN_PROGRESS') acc.inProgress += group._count.id
        if (group.status === 'TODO') acc.todo += group._count.id
        return acc
    }, { total: 0, done: 0, inProgress: 0, todo: 0 })

    return {
        total: counts.total,
        done: counts.done,
        inProgress: counts.inProgress,
        todo: counts.todo,
        completionRate: counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0,
    }
}

/**
 * Complete all today's tasks for a project
 * "Today's tasks" = tasks with startTime or dueDate on today, and status != DONE
 */
export async function completeTodayProjectTasks(projectId: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录', count: 0 }
        }

        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { status: true, deletedAt: true },
        })
        if (!project) {
            return { success: false, message: '项目不存在', count: 0 }
        }
        if (project.deletedAt || project.status === 'DELETED') {
            return { success: false, message: '项目已删除，无法操作任务', count: 0 }
        }

        // 检查项目级别 TASK UPDATE 权限
        const hasPermission = await checkProjectPermission(
            session.user.id,
            projectId,
            'TASK',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目的任务', count: 0 }
        }

        // 获取今天的开始和结束时间
        const today = new Date()
        const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0)
        const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999)

        // 查找今日该项目的所有未完成任务
        const todayTasks = await prisma.task.findMany({
            where: {
                projectId,
                deletedAt: null,
                status: { notIn: ['DONE', 'DELETED'] },
                OR: [
                    // startTime 在今天
                    {
                        startTime: {
                            gte: startOfDay,
                            lte: endOfDay,
                        },
                    },
                    // dueDate 在今天
                    {
                        dueDate: {
                            gte: startOfDay,
                            lte: endOfDay,
                        },
                    },
                ],
            },
                select: {
                    id: true,
                    title: true,
                    workspaceId: true,
                    projectId: true,
                    parentId: true,
                    phaseId: true,
                    assigneeId: true,
                    creatorId: true,
                    startTime: true,
                    endTime: true,
                    dueDate: true,
                    status: true,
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

        if (todayTasks.length === 0) {
            return {
                success: true,
                message: '今日没有待完成的任务',
                count: 0,
            }
        }

        // 批量更新为完成状态
        const result = await prisma.task.updateMany({
            where: {
                id: { in: todayTasks.map(t => t.id) },
            },
            data: { status: 'DONE' },
        })

        for (const task of todayTasks) {
            await recordTaskActivity(
                task.id,
                ACTIVITY_ACTIONS.STATUS_CHANGED,
                'status',
                STATUS_LABELS[task.status] || task.status,
                STATUS_LABELS.DONE
            )
            emitTaskStatusChanged(
                task.id,
                projectId,
                task.workspaceId,
                session.user.id,
                session.user.name || '',
                task.status,
                'DONE'
            ).catch(err => console.error('[Realtime] Failed to emit today task status changed:', err))
        }

        await applyTaskStatusSideEffects({
            actorId: session.user.id,
            actorName: session.user.name || '',
            tasks: todayTasks.map(task => ({
                id: task.id,
                title: task.title,
                status: 'DONE' as TaskStatus,
                projectId: task.projectId,
                workspaceId: task.workspaceId,
                parentId: task.parentId,
                phaseId: task.phaseId,
            })),
        })

        queueWeeklyPlanIRSRefresh(todayTasks[0].workspaceId, [
            ...todayTasks.map((task) => ({
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: task.status as TaskStatus,
                completionDates: extractCompletionDatesFromActivities(task.activities),
            })),
            ...todayTasks.map((task) => ({
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                status: 'DONE' as TaskStatus,
                completionDates: [
                    ...extractCompletionDatesFromActivities(task.activities),
                    new Date(),
                ],
            })),
        ])
        queueDailyRhythmRefresh(
            todayTasks[0].workspaceId,
            todayTasks.flatMap((task) => getPersonalTaskOwnerIds(task)),
            [
                new Date(),
                ...todayTasks.flatMap((task) => [task.startTime, task.endTime, task.dueDate]),
            ]
        )

        revalidatePath(`/projects/${projectId}`)
        revalidatePath('/')
        revalidatePath('/')
        await maybeEvaluateProjectManagerForProjects(todayTasks[0].workspaceId, [projectId])

        return {
            success: true,
            message: `已完成 ${result.count} 个任务`,
            count: result.count,
        }
    } catch (error) {
        console.error('Complete today tasks error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '操作失败',
            count: 0,
        }
    }
}
