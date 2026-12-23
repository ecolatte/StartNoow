'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import type { WeeklyPlanMembership } from './weekly-plan'
import { ensureWorkspaceProjectColors } from '@/lib/project-color-service'
import { normalizeProjectColor, PROJECT_COLOR_PALETTE } from '@/lib/project-colors'

// 默认任务时长（分钟）
const DEFAULT_DURATION_MINUTES = 30

export interface DashboardData {
    user: {
        id: string
        name: string | null
        email: string
    } | null
    workspaceId: string | null
    tasks: {
        id: string
        title: string
        status: TaskStatus
        priority: TaskPriority
        dueDate: Date | null
        project: {
            id: string
            name: string
        } | null
    }[]
    docs: {
        id: string
        title: string
        updatedAt: Date
        project: {
            id: string
            name: string
        } | null
    }[]
}

/**
 * 获取仪表盘数据
 * 使用 Promise.all 并行获取所有数据
 */
export async function getDashboardData(): Promise<DashboardData> {
    // 获取当前用户会话
    const session = await auth()
    const userId = session?.user?.id

    // 获取工作空间：仅查询本人拥有或加入的工作空间
    let workspace = null

    if (userId) {
        // 尝试获取用户拥有或作为成员的工作空间
        workspace = await prisma.workspace.findFirst({
            where: {
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
        })
    }

    const workspaceId = workspace?.id

    // 如果没有工作空间，返回空数据
    if (!workspaceId) {
        return {
            user: null,
            workspaceId: null,
            tasks: [],
            docs: [],
        }
    }

    // 并行获取所有数据
    const [user, tasks, docs] = await Promise.all([
        // 1. 获取用户信息
        prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                email: true,
            },
        }),

        // 2. 获取分配给当前用户的未完成任务 (Top 5)
        prisma.task.findMany({
            where: {
                workspaceId,
                assigneeId: userId,
                deletedAt: null,
                status: {
                    in: ['TODO', 'IN_PROGRESS'],
                },
                OR: [
                    { projectId: null },
                    { project: { deletedAt: null, status: { not: 'DELETED' } } },
                ],
            },
            orderBy: [
                { priority: 'desc' },
                { dueDate: 'asc' },
                { createdAt: 'desc' },
            ],
            take: 5,
            select: {
                id: true,
                title: true,
                status: true,
                priority: true,
                dueDate: true,
                startTime: true,
                endTime: true,
                reminderTime: true,
                isAllDay: true,
                createdAt: true,
                project: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        }),

        // 3. 获取最近更新的文档 (Top 5)
        workspaceId
            ? prisma.document.findMany({
                where: { workspaceId },
                orderBy: { updatedAt: 'desc' },
                take: 5,
                select: {
                    id: true,
                    title: true,
                    updatedAt: true,
                    project: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
            })
            : Promise.resolve([]),
    ])

    return {
        user,
        workspaceId,
        tasks: tasks as DashboardData['tasks'],
        docs: docs as DashboardData['docs'],
    }
}

// ============================================
// 个人任务中心 (Personal Task Center)
// ============================================

export interface MyTask {
    id: string
    number: number
    title: string
    description: string | null
    status: TaskStatus
    priority: TaskPriority
    dueDate: Date | null
    startTime: Date | null
    endTime: Date | null
    reminderTime: Date | null  // 提醒时间
    isAllDay: boolean
    createdAt: Date
    updatedAt: Date
    projectId: string | null
    workspaceId: string
    assigneeId: string | null
    assignedAiEmployeeId: string | null
    creatorId?: string | null
    parentId: string | null  // 父任务ID
    weeklyPlanIds: string[]
    weeklyPlans: WeeklyPlanMembership[]
    assignee: {
        id: string
        name: string | null
        email: string
        avatarUrl: string | null
    } | null
    parent: {  // 父任务信息
        id: string
        title: string
    } | null
    project: {
        id: string
        name: string
        color: string | null
    } | null
}

type FilteredTaskTab = 'assigned' | 'inbox' | 'all'

type CreatedDashboardTask = Pick<
    MyTask,
    | 'id'
    | 'number'
    | 'title'
    | 'description'
    | 'status'
    | 'priority'
    | 'dueDate'
    | 'startTime'
    | 'endTime'
    | 'reminderTime'
    | 'isAllDay'
    | 'createdAt'
    | 'updatedAt'
    | 'projectId'
    | 'workspaceId'
    | 'assigneeId'
    | 'assignedAiEmployeeId'
    | 'parentId'
> & {
    weeklyPlans?: WeeklyPlanMembership[]
    creatorId?: string | null
}

function buildMyTaskFromCreatedTask(
    task: CreatedDashboardTask,
    project: MyTask['project'] = null,
    assignee: MyTask['assignee'] = null,
    parent: MyTask['parent'] = null
): MyTask {
    const weeklyPlans = task.weeklyPlans ?? []

    return {
        ...task,
        creatorId: task.creatorId ?? null,
        weeklyPlans,
        weeklyPlanIds: weeklyPlans.map(plan => plan.id),
        assignee,
        parent,
        project,
    }
}

async function attachWeeklyPlansToMyTasks<T extends Pick<MyTask, 'id' | 'workspaceId' | 'startTime' | 'endTime' | 'dueDate'>>(
    tasks: T[]
): Promise<Map<string, WeeklyPlanMembership[]>> {
    if (tasks.length === 0) {
        return new Map<string, WeeklyPlanMembership[]>()
    }

    const { getWeeklyPlansForTasks } = await import('./weekly-plan')
    const groupedTasks = new Map<string, T[]>()

    for (const task of tasks) {
        const existing = groupedTasks.get(task.workspaceId) ?? []
        existing.push(task)
        groupedTasks.set(task.workspaceId, existing)
    }

    const memberships = new Map<string, WeeklyPlanMembership[]>()

    await Promise.all(
        [...groupedTasks.entries()].map(async ([workspaceId, workspaceTasks]) => {
            const workspaceMemberships = await getWeeklyPlansForTasks(workspaceId, workspaceTasks)
            workspaceMemberships.forEach((value, key) => {
                memberships.set(key, value)
            })
        })
    )

    return memberships
}

/**
 * 获取当前用户的所有任务
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 */
export async function getMyTasks(workspaceId?: string): Promise<MyTask[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return []
    }

    // 解析 workspaceId
    const { resolveWorkspaceId } = await import('./workspace')
    const resolvedWorkspaceId = await resolveWorkspaceId(workspaceId)

    if (!resolvedWorkspaceId) {
        return []
    }

    // 获取该工作空间中分配给当前用户的任务
    const tasks = await prisma.task.findMany({
        where: {
            workspaceId: resolvedWorkspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { assigneeId: userId },
                // 也获取用户创建的个人任务（无 assignee）
                { assigneeId: null },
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
        orderBy: [
            { status: 'asc' }, // TODO 在前
            { dueDate: 'asc' }, // 结束日期近的在前
            { priority: 'desc' },
            { createdAt: 'desc' },
        ],
        select: {
            id: true,
            number: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            dueDate: true,
            startTime: true,
            endTime: true,
            reminderTime: true,
            isAllDay: true,
            createdAt: true,
            updatedAt: true,
            projectId: true,
            workspaceId: true,
            project: {
                select: {
                    id: true,
                    name: true,
                    color: true,
                },
            },
        },
    })

    const weeklyPlanMap = await attachWeeklyPlansToMyTasks(tasks)

    return tasks.map((task) => {
        const weeklyPlans = weeklyPlanMap.get(task.id) ?? []
        return {
            ...task,
            weeklyPlanIds: weeklyPlans.map((item) => item.id),
            weeklyPlans,
        }
    }) as MyTask[]
}

/**
 * 创建个人任务（不属于任何项目）
 * @param title 任务标题
 * @param dueDate 结束日期
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 */
export async function createPersonalTask(
    title: string,
    dueDate?: Date,
    workspaceId?: string
): Promise<{
    success: boolean
    message: string
    task?: MyTask
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    // 解析 workspaceId
    const { resolveWorkspaceId } = await import('./workspace')
    const resolvedWorkspaceId = await resolveWorkspaceId(workspaceId)

    if (!resolvedWorkspaceId) {
        return { success: false, message: '团队不存在' }
    }

    try {
        const { createTaskWithUserId } = await import('./task')
        const result = await createTaskWithUserId({
            title: title.trim(),
            workspaceId: resolvedWorkspaceId,
            projectId: null, // 个人任务不属于任何项目
            dueDate: dueDate || undefined,
            assigneeId: userId,
        }, userId)

        if (!result.success || !result.task) {
            return { success: false, message: result.message || '创建任务失败' }
        }

        const task = result.task

        revalidatePath('/')

        return {
            success: true,
            message: '任务创建成功',
            task: buildMyTaskFromCreatedTask(task),
        }
    } catch (error) {
        console.error('Create personal task error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建任务失败',
        }
    }
}

/**
 * 获取指定日期的任务
 * @param date 日期字符串 YYYY-MM-DD 或 Date 对象
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 */
export async function getTasksByDate(date: string | Date, workspaceId?: string): Promise<MyTask[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return []
    }

    // 解析 workspaceId
    const { resolveWorkspaceId } = await import('./workspace')
    const resolvedWorkspaceId = await resolveWorkspaceId(workspaceId)

    if (!resolvedWorkspaceId) {
        return []
    }

    // 解析日期
    const targetDate = typeof date === 'string' ? new Date(date) : date
    const startOfDay = new Date(targetDate)
    startOfDay.setHours(0, 0, 0, 0)
    const endOfDay = new Date(targetDate)
    endOfDay.setHours(23, 59, 59, 999)

    // 获取该日期的任务（结束日期在当天的任务）
    const tasks = await prisma.task.findMany({
        where: {
            workspaceId: resolvedWorkspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { assigneeId: userId },
                { assigneeId: null },
            ],
            dueDate: {
                gte: startOfDay,
                lte: endOfDay,
            },
            AND: [
                {
                    OR: [
                        { projectId: null },
                        { project: { deletedAt: null, status: { not: 'DELETED' } } },
                    ],
                },
            ],
        },
        orderBy: [
            { status: 'asc' },
            { priority: 'desc' },
            { createdAt: 'desc' },
        ],
        select: {
            id: true,
            number: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            dueDate: true,
            createdAt: true,
            updatedAt: true,
            startTime: true, // Also need start/end time
            endTime: true,
            reminderTime: true,
            workspaceId: true,
            projectId: true,
            project: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
    })

    const weeklyPlanMap = await attachWeeklyPlansToMyTasks(tasks)

    return tasks.map((task) => {
        const weeklyPlans = weeklyPlanMap.get(task.id) ?? []
        return {
            ...task,
            weeklyPlanIds: weeklyPlans.map((item) => item.id),
            weeklyPlans,
        }
    }) as MyTask[]
}

/**
 * 获取项目统计（管理员用）
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 */
export async function getProjectStats(workspaceId?: string): Promise<{
    total: number
    active: number
    completed: number
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { total: 0, active: 0, completed: 0 }
    }

    // 解析 workspaceId
    const { resolveWorkspaceId } = await import('./workspace')
    const resolvedWorkspaceId = await resolveWorkspaceId(workspaceId)

    if (!resolvedWorkspaceId) {
        return { total: 0, active: 0, completed: 0 }
    }

    const [total, active, completed] = await Promise.all([
        prisma.project.count({
            where: { workspaceId: resolvedWorkspaceId },
        }),
        prisma.project.count({
            where: { workspaceId: resolvedWorkspaceId, status: 'STARTED' },
        }),
        prisma.project.count({
            where: { workspaceId: resolvedWorkspaceId, status: 'COMPLETED' },
        }),
    ])

    return { total, active, completed }
}

/**
 * 获取用户的任务统计
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 */
export async function getTaskStats(workspaceId?: string): Promise<{
    total: number
    completed: number
    overdue: number
    completionRate: number
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { total: 0, completed: 0, overdue: 0, completionRate: 0 }
    }

    // 解析 workspaceId
    const { resolveWorkspaceId } = await import('./workspace')
    const resolvedWorkspaceId = await resolveWorkspaceId(workspaceId)

    if (!resolvedWorkspaceId) {
        return { total: 0, completed: 0, overdue: 0, completionRate: 0 }
    }

    const now = new Date()

    const [total, completed, overdue] = await Promise.all([
        prisma.task.count({
            where: {
                workspaceId: resolvedWorkspaceId,
                OR: [
                    { assigneeId: userId },
                    { assigneeId: null },
                ],
            },
        }),
        prisma.task.count({
            where: {
                workspaceId: resolvedWorkspaceId,
                OR: [
                    { assigneeId: userId },
                    { assigneeId: null },
                ],
                status: 'DONE',
            },
        }),
        prisma.task.count({
            where: {
                workspaceId: resolvedWorkspaceId,
                OR: [
                    { assigneeId: userId },
                    { assigneeId: null },
                ],
                status: { in: ['TODO', 'IN_PROGRESS'] },
                dueDate: { lt: now },
            },
        }),
    ])

    return {
        total,
        completed,
        overdue,
        completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    }
}

/**
 * 快速完成任务
 */
export async function toggleTaskComplete(taskId: string): Promise<{
    success: boolean
    newStatus: 'TODO' | 'DONE'
}> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, newStatus: 'TODO' }
    }

    try {
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: { status: true },
        })

        if (!task) {
            return { success: false, newStatus: 'TODO' }
        }

        const newStatus = task.status === 'DONE' ? 'TODO' : 'DONE'
        const { updateTaskStatus } = await import('./task')
        const result = await updateTaskStatus(taskId, newStatus)

        return {
            success: Boolean(result.success),
            newStatus: newStatus as 'TODO' | 'DONE',
        }
    } catch (error) {
        console.error('Toggle task complete error:', error)
        return { success: false, newStatus: 'TODO' }
    }
}

// ============================================
// 跨工作区项目数据 (Cross-Workspace Projects)
// ============================================

export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER'

export interface WorkspaceInfo {
    id: string
    name: string
    role: WorkspaceRole
    isOwner: boolean
    isAdmin: boolean
    memberCount: number
}

/**
 * 获取用户所有工作区及其角色
 */
export async function getWorkspacesWithRole(): Promise<WorkspaceInfo[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return []
    }

    // 获取用户拥有的工作区
    const ownedWorkspaces = await prisma.workspace.findMany({
        where: { ownerId: userId },
        select: {
            id: true,
            name: true,
            _count: {
                select: { members: true }
            }
        },
    })

    // 获取用户作为成员的工作区
    const memberships = await prisma.workspaceMember.findMany({
        where: { userId },
        select: {
            role: true,
            workspace: {
                select: {
                    id: true,
                    name: true,
                    ownerId: true,
                    _count: {
                        select: { members: true }
                    }
                },
            },
        },
    })

    const result: WorkspaceInfo[] = []

    // Owner 的工作区
    ownedWorkspaces.forEach(ws => {
        result.push({
            id: ws.id,
            name: ws.name,
            role: 'OWNER',
            isOwner: true,
            isAdmin: true, // Owner 也有 Admin 权限
            memberCount: ws._count.members,
        })
    })

    // 成员的工作区（排除已经作为 Owner 的）
    const ownedIds = new Set(ownedWorkspaces.map(ws => ws.id))
    memberships.forEach(m => {
        if (!ownedIds.has(m.workspace.id)) {
            result.push({
                id: m.workspace.id,
                name: m.workspace.name,
                role: m.role as WorkspaceRole,
                isOwner: false,
                isAdmin: m.role === 'ADMIN',
                memberCount: m.workspace._count.members,
            })
        }
    })

    return result
}

export interface CrossWorkspaceProject {
    id: string
    name: string
    status: string
    color: string
    workspaceId: string
    workspaceName: string
    taskCount: number
    isPersonal: boolean  // 是否是个人项目
}

/**
 * 获取用户所有工作区的项目
 * 用于 Dashboard 侧边栏项目筛选
 */
export async function getCrossWorkspaceProjects(): Promise<CrossWorkspaceProject[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return []
    }

    // 获取用户所有工作区
    const workspaces = await prisma.workspace.findMany({
        where: {
            OR: [
                { ownerId: userId },
                { members: { some: { userId } } },
            ],
        },
        select: {
            id: true,
            name: true,
        },
    })

    if (workspaces.length === 0) {
        return []
    }

    await Promise.all(workspaces.map(workspace => ensureWorkspaceProjectColors(workspace.id)))

    // 获取用户有权限访问的项目（使用 raw query 方式避免类型问题）
    // 只获取用户拥有或作为成员参与的项目，排除个人项目（isPersonal = true）
    const projects = await prisma.$queryRaw<Array<{
        id: string
        name: string
        status: string
        color: string | null
        workspaceId: string
        taskCount: bigint
    }>>`
        SELECT
            p.id, p.name, p.status, p.color, p."workspaceId",
            COUNT(t.id) FILTER (WHERE t.status IN ('TODO', 'IN_PROGRESS')) as "taskCount"
        FROM projects p
        LEFT JOIN tasks t ON t."projectId" = p.id
        LEFT JOIN project_members pm ON pm."projectId" = p.id AND pm."userId" = ${userId}
        WHERE p."workspaceId" = ANY(${workspaces.map(w => w.id)})
          AND p.status NOT IN ('COMPLETED', 'CANCELED', 'DELETED')
          AND p."deletedAt" IS NULL
          AND (p."isPersonal" = false OR p."isPersonal" IS NULL)
          AND (p."ownerId" = ${userId} OR pm."userId" IS NOT NULL)
        GROUP BY p.id
        ORDER BY p."updatedAt" DESC
    `

    // 组合数据
    const workspaceMap = new Map(workspaces.map(w => [w.id, w.name]))

    return projects.map(project => ({
        id: project.id,
        name: project.name,
        status: project.status,
        color: normalizeProjectColor(project.color) || PROJECT_COLOR_PALETTE[0],
        workspaceId: project.workspaceId,
        workspaceName: workspaceMap.get(project.workspaceId) || '未知团队',
        taskCount: Number(project.taskCount),
        isPersonal: false,
    }))
}

// ============================================
// 任务时间更新 (Task Time Update)
// ============================================

export interface TaskTimeUpdate {
    taskId: string
    startTime?: Date | null
    endTime?: Date | null
    isAllDay?: boolean
}

/**
 * 更新任务的时间（用于拖拽和调整大小）
 */
export async function updateTaskTime(data: TaskTimeUpdate): Promise<{
    success: boolean
    message: string
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    try {
        const { updateTask } = await import('./task')
        const result = await updateTask(data.taskId, {
            startTime: data.startTime,
            endTime: data.endTime,
            dueDate: data.endTime,
            isAllDay: data.isAllDay ?? false,
        })

        return {
            success: Boolean(result.success),
            message: result.success ? '任务时间已更新' : (result.message || '更新失败'),
        }
    } catch (error) {
        console.error('Update task time error:', error)
        return { success: false, message: '更新失败' }
    }
}

// 更新任务状态
export async function updateTaskStatus(taskId: string, status: 'TODO' | 'IN_PROGRESS' | 'DONE') {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    try {
        const { updateTaskStatus: updateTaskStatusAction } = await import('./task')
        return updateTaskStatusAction(taskId, status)
    } catch (error) {
        console.error('Update task status error:', error)
        return { success: false, message: '更新失败' }
    }
}

// 快速创建任务
export interface QuickTaskInput {
    title: string
    description?: string
    dueDate?: Date
    startTime?: Date      // 开始时间
    endTime?: Date        // 结束时间
    reminderTime?: Date   // 提醒时间
    isAllDay?: boolean    // 是否全天任务
    workspaceId?: string
    projectId?: string
    assigneeId?: string   // 指派给的用户 ID（项目任务）
}

export async function createQuickTask(input: QuickTaskInput) {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    try {
        const workspace = input.workspaceId
            ? await prisma.workspace.findFirst({
                where: {
                    id: input.workspaceId,
                    OR: [
                        { ownerId: userId },
                        { members: { some: { userId } } },
                    ],
                },
                select: { id: true },
            })
            : await prisma.workspace.findFirst({
                where: {
                    OR: [
                        { ownerId: userId },
                        { members: { some: { userId } } },
                    ],
                },
                select: { id: true },
            })

        if (!workspace) {
            return { success: false, message: '未找到团队' }
        }

        const workspaceId = workspace.id

        // 检查权限：需要 TASK CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            userId,
            workspaceId,
            'TASK',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限创建任务' }
        }

        // 如果没有指定项目，不自动分配默认项目（保持为 null）
        const projectId = input.projectId || null

        // 计算时间：优先使用明确指定的时间，否则基于 dueDate 计算
        const startTime = input.startTime || input.dueDate || null
        const endTime = input.endTime || (
            startTime
                ? new Date(new Date(startTime).getTime() + DEFAULT_DURATION_MINUTES * 60 * 1000)
                : null
        )

        const { createTaskWithUserId } = await import('./task')
        const result = await createTaskWithUserId({
            title: input.title,
            description: input.description || undefined,
            dueDate: input.dueDate || (endTime ?? undefined),
            startTime,
            endTime,
            reminderTime: input.reminderTime || null,
            isAllDay: input.isAllDay || false,
            projectId: projectId ?? undefined,
            assigneeId: input.assigneeId || userId,
            workspaceId: workspaceId,
        }, userId)

        if (!result.success || !result.task) {
            return { success: false, message: result.message || '创建失败' }
        }

        const task = result.task

        revalidatePath('/')

        return {
            success: true,
            message: '任务已创建',
            task: buildMyTaskFromCreatedTask(task),
        }
    } catch (error) {
        console.error('Create quick task error:', error)
        return { success: false, message: '创建失败' }
    }
}

// ============================================
// 项目筛选数据获取 (Filtered Dashboard Data)
// ============================================

export interface FilteredDashboardData {
    contextLabel: string  // 当前上下文标签（所有项目/我的任务/项目名）
    taskStats: {
        total: number
        completed: number
        overdue: number
        completionRate: number
    }
}

/**
 * 获取按项目筛选的仪表盘数据
 * @param projectId - null=所有项目, 'PERSONAL'=我的任务, 具体ID=特定项目
 */
export async function getFilteredDashboardData(
    projectId?: string | null
): Promise<FilteredDashboardData> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return {
            contextLabel: '所有项目',
            taskStats: { total: 0, completed: 0, overdue: 0, completionRate: 0 },
        }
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
        return {
            contextLabel: '所有项目',
            taskStats: { total: 0, completed: 0, overdue: 0, completionRate: 0 },
        }
    }

    const now = new Date()
    let contextLabel = '所有项目'
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let taskWhere: any

    // 根据筛选条件构建查询
    if (!projectId) {
        // Case "ALL": 所有任务 - 只包括用户有权限访问的项目中的任务
        contextLabel = '所有项目'

        // 获取用户可访问的所有项目 ID
        // 包括：用户拥有的项目 + 用户作为成员参与的项目
        const accessibleProjects = await prisma.project.findMany({
            where: {
                workspaceId: workspace.id,
                OR: [
                    { ownerId: userId }, // 用户拥有的项目
                    { members: { some: { userId } } }, // 用户是项目成员
                ],
            },
            select: { id: true },
        })
        const projectIds = accessibleProjects.map(p => p.id)

        taskWhere = {
            OR: [
                // 用户有权限访问的项目中的任务
                ...(projectIds.length > 0 ? [{ projectId: { in: projectIds } }] : []),
                // 分配给用户的任务
                { assigneeId: userId, workspaceId: workspace.id },
                // 用户创建的任务
                { creatorId: userId, workspaceId: workspace.id },
                // 用户自己的收件箱任务（由用户创建或分配给用户）
                { workspaceId: workspace.id, projectId: null, OR: [{ assigneeId: userId }, { creatorId: userId }] },
            ],
        }
    } else if (projectId === 'PERSONAL') {
        // Case "PERSONAL": 个人任务
        contextLabel = '我的任务'
        // 获取个人项目ID（通过名称模式匹配）
        const personalProject = await prisma.project.findFirst({
            where: {
                workspaceId: workspace.id,
                ownerId: userId,
                name: { endsWith: '的项目' },
            },
            select: { id: true },
        })

        taskWhere = {
            OR: [
                // 个人项目中的任务
                ...(personalProject ? [{ projectId: personalProject.id }] : []),
                // 没有项目的个人任务（由用户创建或分配给用户）
                {
                    projectId: null,
                    OR: [
                        { assigneeId: userId },
                        { creatorId: userId },
                    ],
                },
            ],
        }
    } else {
        // Case Specific ID: 特定项目
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { name: true },
        })
        contextLabel = project?.name || '项目'
        taskWhere = { projectId }
    }

    // 并行获取任务统计
    const [total, completed, overdue] = await Promise.all([
        prisma.task.count({ where: taskWhere }),
        prisma.task.count({
            where: {
                ...taskWhere,
                status: 'DONE',
            },
        }),
        prisma.task.count({
            where: {
                ...taskWhere,
                status: { in: ['TODO', 'IN_PROGRESS'] },
                dueDate: { lt: now },
            },
        }),
    ])

    return {
        contextLabel,
        taskStats: {
            total,
            completed,
            overdue,
            completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
        },
    }
}

/**
 * 获取按项目筛选的任务列表
 * @param projectId - null=所有项目, 'PERSONAL'=我的任务, 具体ID=特定项目
 * @param workspaceId - 可选，指定工作区ID进行筛选
 * @param tabType - 可选，任务页面 Tab 类型：'assigned'=指派给我, 'inbox'=收件箱, 'all'=全部任务
 */
export async function getFilteredTasks(
    projectId?: string | null,
    workspaceId?: string | null,
    tabType?: FilteredTaskTab,
    options: { includeWeeklyPlans?: boolean; preauthorizedWorkspaceIds?: string[] } = {}
): Promise<MyTask[]> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return []
    }

    return getFilteredTasksForUser(userId, projectId, workspaceId, tabType, options)
}

export async function getFilteredTasksForUser(
    userId: string,
    projectId?: string | null,
    workspaceId?: string | null,
    tabType?: FilteredTaskTab,
    options: { includeWeeklyPlans?: boolean; preauthorizedWorkspaceIds?: string[] } = {}
): Promise<MyTask[]> {
    const includeWeeklyPlans = options.includeWeeklyPlans ?? true
    let targetWorkspaceIds: string[]

    if (workspaceId) {
        if (options.preauthorizedWorkspaceIds?.includes(workspaceId)) {
            targetWorkspaceIds = [workspaceId]
        } else {
            const workspaceAccess = await prisma.workspace.findFirst({
                where: {
                    id: workspaceId,
                    OR: [
                        { ownerId: userId },
                        { members: { some: { userId } } },
                    ],
                },
                select: { id: true },
            })
            targetWorkspaceIds = workspaceAccess ? [workspaceAccess.id] : []
        }
    } else {
        const userWorkspaces = await prisma.workspace.findMany({
            where: {
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            select: { id: true },
        })
        targetWorkspaceIds = userWorkspaces.map(w => w.id)
    }

    if (targetWorkspaceIds.length === 0) {
        return []
    }

    const assigneeMatch = {
        OR: [
            { assigneeId: userId },
            { assignees: { some: { userId } } },
        ],
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let whereClause: any

    // 根据 tabType 构建不同的查询条件
    if (tabType === 'assigned') {
        // 指派给我：返回主负责人或多负责人中包含当前用户的任务
        whereClause = {
            workspaceId: { in: targetWorkspaceIds },
            ...assigneeMatch,
        }
    } else if (tabType === 'inbox') {
        // 收件箱：返回无项目且（我创建的，或我在负责人列表中）的任务
        whereClause = {
            projectId: null,
            workspaceId: { in: targetWorkspaceIds },
            OR: [
                assigneeMatch,
                { creatorId: userId },
            ],
        }
    } else if (projectId) {
        // Case Specific ID: 特定项目
        whereClause = { projectId }
    } else {
        // Case "ALL" 或按 workspaceId 筛选（tabType === 'all' 或未指定）
        // 只获取用户有权限访问的项目：
        // 1. 用户拥有的项目（通过 ownerId）
        // 2. 用户作为成员参与的项目（通过 ProjectMember 表）
        const accessibleProjects = await prisma.project.findMany({
            where: {
                workspaceId: { in: targetWorkspaceIds },
                deletedAt: null,
                status: { not: 'DELETED' },
                OR: [
                    { ownerId: userId }, // 用户拥有的项目
                    { members: { some: { userId } } }, // 用户是项目成员
                ],
            },
            select: { id: true },
        })
        const projectIds = accessibleProjects.map(p => p.id)

        whereClause = {
            OR: [
                // 用户有权限访问的项目中的任务
                ...(projectIds.length > 0 ? [{ projectId: { in: projectIds } }] : []),
                // 分配给用户的任务（无论是主负责人还是多负责人）
                {
                    workspaceId: { in: targetWorkspaceIds },
                    ...assigneeMatch,
                },
                // 用户创建的任务（无论在哪个项目）
                {
                    creatorId: userId,
                    workspaceId: { in: targetWorkspaceIds },
                },
                // 用户自己的收件箱任务（没有项目且由用户创建或分配给用户）
                {
                    workspaceId: { in: targetWorkspaceIds },
                    projectId: null,
                    OR: [
                        assigneeMatch,
                        { creatorId: userId },
                    ],
                },
            ],
        }
    }

    const tasks = await prisma.task.findMany({
        where: {
            AND: [
                whereClause,
                { deletedAt: null },
                { status: { not: 'DELETED' } },
                {
                    OR: [
                        { projectId: null },
                        { project: { deletedAt: null, status: { not: 'DELETED' } } },
                    ],
                },
            ],
        },
        orderBy: [
            { status: 'asc' },
            { dueDate: 'asc' },
            { priority: 'desc' },
            { createdAt: 'desc' },
        ],
        select: {
            id: true,
            number: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            dueDate: true,
            startTime: true,
            endTime: true,
            isAllDay: true,
            reminderTime: true,
            createdAt: true,
            updatedAt: true,
            projectId: true,
            workspaceId: true,
            assigneeId: true,
            assignedAiEmployeeId: true,
            creatorId: true,
            assignee: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatarUrl: true,
                },
            },
            project: {
                select: {
                    id: true,
                    name: true,
                    color: true,
                    workspaceId: true,
                },
            },
            parentId: true,
            parent: {
                select: {
                    id: true,
                    title: true,
                },
            },
        },
    })

    if (!includeWeeklyPlans) {
        return tasks.map((task) => ({
            ...task,
            weeklyPlanIds: [],
            weeklyPlans: [],
        })) as MyTask[]
    }

    const weeklyPlanMap = await attachWeeklyPlansToMyTasks(tasks)

    return tasks.map((task) => {
        const weeklyPlans = weeklyPlanMap.get(task.id) ?? []
        return {
            ...task,
            weeklyPlanIds: weeklyPlans.map((item) => item.id),
            weeklyPlans,
        }
    }) as MyTask[]
}

/**
 * 创建个人项目
 */
export async function createPersonalProject(name: string): Promise<{
    success: boolean
    message: string
    projectId?: string
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取用户的个人工作区（优先查找 slug 以 personal- 开头的）
        let personalWorkspace = await prisma.workspace.findFirst({
            where: {
                ownerId: userId,
                slug: { startsWith: 'personal-' },
            },
            select: { id: true },
        })

        // 如果没有，查找用户拥有的第一个工作区
        if (!personalWorkspace) {
            personalWorkspace = await prisma.workspace.findFirst({
                where: { ownerId: userId },
                orderBy: { createdAt: 'asc' },
                select: { id: true },
            })
        }

        if (!personalWorkspace) {
            return { success: false, message: '未找到个人团队' }
        }

        // 检查权限：需要 PROJECT CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            userId,
            personalWorkspace.id,
            'PROJECT',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限创建项目' }
        }

        const project = await prisma.$transaction(async (tx) => {
            const maxProjectNumber = await tx.project.aggregate({
                where: { workspaceId: personalWorkspace.id },
                _max: { number: true },
            })
            const ws = await tx.workspace.findUnique({
                where: { id: personalWorkspace.id },
                select: { projectCounter: true },
            })
            const currentMax = Math.max(ws?.projectCounter || 0, maxProjectNumber._max.number || 0)
            const projectNumber = currentMax + 1

            await tx.workspace.update({
                where: { id: personalWorkspace.id },
                data: { projectCounter: projectNumber },
            })

            return tx.project.create({
                data: {
                    number: projectNumber,
                    name: name.trim(),
                    ownerId: userId,
                    workspaceId: personalWorkspace.id, // 个人项目关联到用户的个人工作区
                    status: 'PLANNED',
                },
            })
        }, { isolationLevel: 'Serializable' })

        revalidatePath('/')
        revalidatePath('/projects')

        return {
            success: true,
            message: '个人项目创建成功',
            projectId: project.id,
        }
    } catch (error) {
        console.error('Create personal project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建项目失败',
        }
    }
}
