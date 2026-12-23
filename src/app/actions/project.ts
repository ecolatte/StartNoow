'use server'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { indexProject } from './vector'
import { generateUniqueProjectIdentifier, generateTaskId } from '@/lib/identifier'
import { emitPhaseCreated, emitPhaseUpdated, emitPhaseDeleted, emitPhaseReordered, emitProjectDeleted, emitProjectUpdated, emitNotificationCreated, emitProjectUpdatePosted } from '@/lib/realtime/emitter'
import { normalizeRichTextDescription } from '@/lib/rich-text'
import { ensureWorkspaceProjectColors, getNextWorkspaceProjectColor } from '@/lib/project-color-service'
import { createMentionNotifications } from '@/lib/mention-notifications'
import { createProjectBlueprintSnapshot } from '@/lib/ai/project-manager/prisma-project-blueprint-store'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { createProjectManagerMemory, PROJECT_MANAGER_MEMORY_TYPES } from '@/lib/ai/project-manager/prisma-project-manager-memory-store'
import { createProjectStructureChangeSet } from '@/lib/ai/project-manager/prisma-project-structure-change-set-store'
import { isCompletedTaskStatus, normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import { sortTasksByDefaultSchedule } from '@/lib/task-ordering'
import type { TaskWithSubtasks } from '@/app/actions/task'
import {
    applyProjectStructureSyncPlan,
    buildProjectStructureSyncPlan,
    type ExistingProjectStructurePhase,
    type ExistingProjectStructureSnapshot,
} from '@/lib/ai/project-manager/project-structure-change-set'


async function getRealtimeActorName(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
    }).catch(() => null)

    return user?.name || user?.email || 'StartNoow'
}

function queueProjectRhythmRefresh(projectId: string) {
    import('@/app/actions/rhythm').then(async ({ refreshRhythmsForProject }) => {
        refreshRhythmsForProject(projectId).catch((err) =>
            console.error('[Rhythm] Failed to refresh project lifecycle rhythms:', err)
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

function queueProjectDailyRhythmRefresh(
    workspaceId: string,
    tasks: Array<{
        assigneeId: string | null
        startTime: Date | null
        endTime: Date | null
        dueDate: Date | null
        assignees: Array<{ userId: string }>
        activities: Array<{ createdAt: Date; newValue: string | null }>
    }>
) {
    const userIds = [...new Set(
        tasks.flatMap((task) => [
            task.assigneeId,
            ...task.assignees.map((assignee) => assignee.userId),
        ]).filter((value): value is string => Boolean(value))
    )]

    const dates = [...new Set(
        tasks.flatMap((task) => [
            new Date(),
            task.startTime,
            task.endTime,
            task.dueDate,
            ...extractCompletionDatesFromActivities(task.activities),
        ])
            .filter((value): value is Date => value instanceof Date)
            .map((value) => value.toISOString())
    )].map((value) => new Date(value))

    if (userIds.length === 0 || dates.length === 0) {
        return
    }

    import('@/app/actions/rhythm').then(async ({ refreshDailyRhythmsForTaskChanges }) => {
        refreshDailyRhythmsForTaskChanges(workspaceId, userIds, dates).catch((err) =>
            console.error('[Rhythm] Failed to refresh project daily rhythms:', err)
        )
    }).catch(() => { })
}

export interface CreateProjectInput {
    name: string
    summary?: string
    description?: string
    workspaceId: string  // 必须绑定到工作空间
    ownerId?: string  // 可选：如果不提供则从 session 获取（创建者自动成为 OWNER）
    icon?: string  // 项目图标 (emoji)
    status?: 'PLANNED' | 'STARTED' | 'PAUSED' | 'COMPLETED' | 'CANCELED' | 'BACKLOG' | 'DELETED'
    priority?: number  // 优先级排序
    memberIds?: string[]  // 项目成员
    startDate?: Date | string
    endDate?: Date | string
    labelIds?: string[]  // 项目标签
    milestones?: string[]  // 里程碑/阶段名称
}

export interface ProjectResult {
    success: boolean
    message: string
    project?: {
        id: string
        name: string
        description: string | null
    }
}

import type { PrismaPromise, TaskPriority, ProjectStatus, ProjectHealth } from '@prisma/client'

// Blueprint Types for Full Project Creation
// (previously in @/types/blueprint, now inline)

export interface BlueprintSubtask {
    title: string
}

export interface BlueprintTask {
    title: string
    description?: string
    priority?: TaskPriority
    startTime?: string
    endTime?: string
    dueDate?: string
    subtasks: BlueprintSubtask[]
}

export interface BlueprintPhase {
    title: string
    description?: string
    startDate?: string
    endDate?: string
    tasks: BlueprintTask[]
}

export interface BlueprintInput {
    name: string
    description?: string
    summary?: string
    clientName?: string
    clientId?: string
    startDate?: string
    endDate?: string
    status?: ProjectStatus
    health?: ProjectHealth
    icon?: string
    color?: string
    phases: BlueprintPhase[]
}

export interface FullProjectResult {
    success: boolean
    message: string
    projectId?: string
    stats?: {
        phasesCreated: number
        tasksCreated: number
        subtasksCreated: number
    }
}

function buildProjectBlueprintSnapshotSummary(blueprint: BlueprintInput): string {
    const phaseCount = blueprint.phases.length
    const taskCount = blueprint.phases.reduce((sum, phase) => sum + phase.tasks.length, 0)
    const subtaskCount = blueprint.phases.reduce(
        (sum, phase) => sum + phase.tasks.reduce((taskSum, task) => taskSum + task.subtasks.length, 0),
        0
    )

    return [
        blueprint.name,
        `${phaseCount} 个阶段`,
        `${taskCount} 个任务`,
        subtaskCount > 0 ? `${subtaskCount} 个子任务` : null,
    ].filter((value): value is string => Boolean(value)).join(' · ')
}

function buildProjectBlueprintGoalMemoryContent(blueprint: BlueprintInput): string {
    const parts = [
        blueprint.summary ? `目标摘要：${blueprint.summary}` : null,
        blueprint.startDate || blueprint.endDate
            ? `时间范围：${blueprint.startDate ?? '未设置'} 至 ${blueprint.endDate ?? '未设置'}`
            : null,
        `结构：${buildProjectBlueprintSnapshotSummary(blueprint)}`,
    ].filter((value): value is string => Boolean(value))

    return parts.join('；')
}


// 项目查询上下文
export type ProjectContext =
    | { type: 'PERSONAL'; workspaceId?: string }  // 个人项目（可带 workspaceId）
    | { type: 'TEAM'; workspaceId: string }  // 团队项目

import { auth } from '@/auth'
import { checkWorkspacePermission, checkProjectPermission } from '@/lib/permissions/permission'

async function canManageProjectStatus(userId: string, projectId: string): Promise<boolean> {
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
            ownerId: true,
            members: {
                where: { userId },
                select: { role: true },
                take: 1,
            },
        },
    })

    if (!project) {
        return false
    }

    if (project.ownerId === userId) {
        return true
    }

    const memberRole = project.members[0]?.role
    return memberRole === 'OWNER' || memberRole === 'MEMBER'
}

const PROJECT_TASK_STRUCTURE_TASK_SELECT = {
    id: true,
    title: true,
    description: true,
    status: true,
    priority: true,
    dueDate: true,
    startTime: true,
    endTime: true,
    order: true,
    number: true,
    createdAt: true,
    updatedAt: true,
    parentId: true,
    phaseId: true,
    assigneeId: true,
    assignedAiEmployeeId: true,
    projectId: true,
    workspaceId: true,
    reminderTime: true,
    assignees: { select: { userId: true } },
    assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
} satisfies Prisma.TaskSelect

const PROJECT_TASK_STRUCTURE_ROOT_TASK_SELECT = {
    ...PROJECT_TASK_STRUCTURE_TASK_SELECT,
    subtasks: {
        orderBy: { order: 'asc' },
        where: {
            deletedAt: null,
            status: { not: 'DELETED' },
        },
        select: PROJECT_TASK_STRUCTURE_TASK_SELECT,
    },
} satisfies Prisma.TaskSelect

type ProjectTaskStructureFlatTaskRow = Prisma.TaskGetPayload<{
    select: typeof PROJECT_TASK_STRUCTURE_TASK_SELECT
}>

type ProjectTaskStructureMappableTask = ProjectTaskStructureFlatTaskRow & {
    subtasks?: ProjectTaskStructureMappableTask[]
}

function mapProjectTaskStructureTask(task: ProjectTaskStructureMappableTask): TaskWithSubtasks & {
    assignee?: { id: string; name: string | null; email: string; avatarUrl?: string | null } | null
} {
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
        phaseId: task.phaseId,
        assigneeId: task.assigneeId,
        assigneeIds: task.assignees.map(assignee => assignee.userId),
        projectId: task.projectId,
        weeklyPlans: [],
        workspaceId: task.workspaceId,
        assignedAiEmployeeId: task.assignedAiEmployeeId,
        reminderTime: task.reminderTime,
        subtasks: (task.subtasks ?? []).map(mapProjectTaskStructureTask),
        assignee: task.assignee,
    }
}

async function getProjectStartStats(tx: Prisma.TransactionClient, projectId: string) {
    const [phaseCount, taskCount] = await Promise.all([
        tx.projectPhase.count({
            where: { projectId },
        }),
        tx.task.count({
            where: {
                projectId,
                deletedAt: null,
                status: { not: 'DELETED' },
            },
        }),
    ])

    return {
        phaseCount,
        taskCount,
        hasContent: phaseCount > 0 || taskCount > 0,
    }
}

type ProjectStructureTaskRow = {
    id: string
    title: string
    description: string | null
    priority: TaskPriority
    startTime: Date | null
    endTime: Date | null
    dueDate: Date | null
    order: number
    phaseId: string | null
    parentId: string | null
    number: number
    subtasks: ProjectStructureTaskRow[]
}

function mapProjectStructureTaskRow(task: ProjectStructureTaskRow) {
    return {
        id: task.id,
        title: task.title,
        description: task.description,
        priority: task.priority,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        order: task.order,
        phaseId: task.phaseId,
        parentId: task.parentId,
        number: task.number,
        subtasks: task.subtasks.map((subtask) => ({
            id: subtask.id,
            title: subtask.title,
            description: subtask.description,
            priority: subtask.priority,
            startTime: subtask.startTime,
            endTime: subtask.endTime,
            dueDate: subtask.dueDate,
            order: subtask.order,
            phaseId: subtask.phaseId,
            parentId: subtask.parentId,
            number: subtask.number,
            subtasks: [],
        })),
    }
}

async function loadExistingProjectStructureSnapshotTx(
    tx: Prisma.TransactionClient,
    projectId: string
): Promise<ExistingProjectStructureSnapshot> {
    const [phases, unphasedTasks] = await Promise.all([
        tx.projectPhase.findMany({
            where: { projectId },
            orderBy: [
                { order: 'asc' },
                { createdAt: 'asc' },
            ],
            select: {
                id: true,
                name: true,
                order: true,
                startDate: true,
                endDate: true,
                tasks: {
                    where: {
                        parentId: null,
                        deletedAt: null,
                    },
                    orderBy: [
                        { order: 'asc' },
                        { createdAt: 'asc' },
                    ],
                    select: {
                        id: true,
                        title: true,
                        description: true,
                        priority: true,
                        startTime: true,
                        endTime: true,
                        dueDate: true,
                        order: true,
                        phaseId: true,
                        parentId: true,
                        number: true,
                        subtasks: {
                            where: {
                                deletedAt: null,
                            },
                            orderBy: [
                                { order: 'asc' },
                                { createdAt: 'asc' },
                            ],
                            select: {
                                id: true,
                                title: true,
                                description: true,
                                priority: true,
                                startTime: true,
                                endTime: true,
                                dueDate: true,
                                order: true,
                                phaseId: true,
                                parentId: true,
                                number: true,
                            },
                        },
                    },
                },
            },
        }),
        tx.task.findMany({
            where: {
                projectId,
                phaseId: null,
                parentId: null,
                deletedAt: null,
            },
            orderBy: [
                { order: 'asc' },
                { createdAt: 'asc' },
            ],
            select: {
                id: true,
                title: true,
                description: true,
                priority: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                order: true,
                phaseId: true,
                parentId: true,
                number: true,
                subtasks: {
                    where: {
                        deletedAt: null,
                    },
                    orderBy: [
                        { order: 'asc' },
                        { createdAt: 'asc' },
                    ],
                    select: {
                        id: true,
                        title: true,
                        description: true,
                        priority: true,
                        startTime: true,
                        endTime: true,
                        dueDate: true,
                        order: true,
                        phaseId: true,
                        parentId: true,
                        number: true,
                    },
                },
            },
        }),
    ])

    return {
        projectId,
        phases: phases.map((phase): ExistingProjectStructurePhase => ({
            id: phase.id,
            name: phase.name,
            order: phase.order,
            startDate: phase.startDate,
            endDate: phase.endDate,
            tasks: phase.tasks.map((task) => mapProjectStructureTaskRow(task as ProjectStructureTaskRow)),
        })),
        unphasedTasks: unphasedTasks.map((task) => mapProjectStructureTaskRow(task as ProjectStructureTaskRow)),
    }
}

async function startProjectWithInitialUpdateTx(
    tx: Prisma.TransactionClient,
    projectId: string,
    userId: string,
    userName: string
) {
    const project = await tx.project.findUnique({
        where: { id: projectId },
        select: {
            id: true,
            name: true,
            status: true,
            health: true,
            workspaceId: true,
            ownerId: true,
            members: {
                select: { userId: true },
            },
        },
    })

    if (!project || project.status === 'DELETED') {
        throw new Error('项目不存在')
    }

    if (project.status === 'STARTED') {
        return {
            project,
            updateCreated: false,
            recipients: [] as string[],
            link: `/dashboard?view=project&id=${projectId}`,
        }
    }

    const readiness = await getProjectStartStats(tx, projectId)
    if (!readiness.hasContent) {
        throw new Error('项目中还没有任何内容，无法启动')
    }

    const updatedProject = await tx.project.update({
        where: { id: projectId },
        data: { status: 'STARTED' },
    })

    const startupUpdate = await tx.projectUpdate.create({
        data: {
            projectId,
            authorId: userId,
            health: project.health,
            content: '<p>项目启动</p>',
        },
    })

    await tx.projectActivity.createMany({
        data: [
            {
                projectId,
                userId,
                action: 'STATUS_CHANGED',
                oldValue: project.status,
                newValue: 'STARTED',
            },
            {
                projectId,
                userId,
                action: 'UPDATED',
                field: 'update',
                newValue: project.health,
            },
        ],
    })

    const recipients = Array.from(new Set([
        project.ownerId,
        ...project.members.map(member => member.userId),
    ]))

    const link = `/dashboard?view=project&id=${projectId}`
    const notificationContent = `${project.name}项目已启动`

    if (recipients.length > 0) {
        await tx.notification.createMany({
            data: recipients.map(targetUserId => ({
                userId: targetUserId,
                type: 'OTHER',
                title: '项目已启动',
                content: notificationContent,
                link,
                data: {
                    event: 'PROJECT_STARTED',
                    category: 'team',
                    projectId,
                    workspaceId: project.workspaceId,
                    projectName: project.name,
                    actorId: userId,
                    actorName: userName,
                },
            })),
        })
    }

    return {
        project: updatedProject,
        updateCreated: true,
        recipients,
        link,
        notificationContent,
        updateId: startupUpdate.id,
        health: project.health,
    }
}

async function emitProjectStartedNotifications(
    recipients: string[],
    projectId: string,
    actorId: string,
    actorName: string,
    link: string,
    notificationContent: string,
    updateId: string,
    health: ProjectHealth
) {
    if (recipients.length === 0) {
        return
    }

    await emitNotificationCreated(
        recipients,
        {
            id: `project-started:${projectId}:${Date.now()}`,
            title: '项目已启动',
            message: notificationContent,
            type: 'OTHER',
            link,
            actorId,
            actorName,
        },
        notificationContent
    )

    await emitProjectUpdated(
        projectId,
        actorId,
        actorName,
        ['status']
    ).catch(err => console.error('[Realtime] Failed to emit project started update:', err))

    await emitProjectUpdatePosted(
        projectId,
        updateId,
        actorId,
        actorName,
        health
    ).catch(err => console.error('[Realtime] Failed to emit project start update post:', err))
}

/**
 * Create a new project
 * 所有项目必须绑定到一个工作空间 (workspaceId)
 */
export async function createProject(data: CreateProjectInput): Promise<ProjectResult> {
    try {
        const normalizedDescription = normalizeRichTextDescription(data.description)

        // 验证 workspaceId 必须存在
        if (!data.workspaceId) {
            return {
                success: false,
                message: '创建项目必须指定团队',
            }
        }

        // 获取 ownerId：如果未提供则从 session 获取
        let ownerId = data.ownerId
        if (!ownerId) {
            const session = await auth()
            ownerId = session?.user?.id
            if (!ownerId) {
                return {
                    success: false,
                    message: '请先登录',
                }
            }
        }

        // 检查权限：需要 PROJECT CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            ownerId,
            data.workspaceId,
            'PROJECT',
            'CREATE'
        )
        if (!hasPermission) {
            return {
                success: false,
                message: '没有权限创建项目',
            }
        }



        // 检查项目名称是否已存在
        const existingProjectName = await prisma.project.findFirst({
            where: {
                workspaceId: data.workspaceId,
                name: data.name,
                deletedAt: null,
            },
        })

        if (existingProjectName) {
            return {
                success: false,
                message: '项目名称已存在',
            }
        }

        // 使用事务创建项目及关联数据
        const project = await prisma.$transaction(async (tx) => {
            // 任务/项目/文档的“人类可读编号”使用工作区内递增序号
            const maxProjectNumber = await tx.project.aggregate({
                where: { workspaceId: data.workspaceId },
                _max: { number: true },
            })
            const workspace = await tx.workspace.findUnique({
                where: { id: data.workspaceId },
                select: { projectCounter: true },
            })
            const currentMax = Math.max(
                workspace?.projectCounter || 0,
                maxProjectNumber._max.number || 0
            )
            const projectNumber = currentMax + 1

            await tx.workspace.update({
                where: { id: data.workspaceId },
                data: { projectCounter: projectNumber },
            })

            // 0. 生成项目识别码
            // 获取同一工作区内已存在的识别码
            const existingProjects = await tx.project.findMany({
                where: { workspaceId: data.workspaceId },
                select: { identifier: true },
            })
            const existingIdentifiers = existingProjects
                .map(p => p.identifier)
                .filter((id): id is string => id !== null)

            const identifier = generateUniqueProjectIdentifier(data.name, existingIdentifiers)
            const color = await getNextWorkspaceProjectColor(data.workspaceId, tx)

            // 1. 创建项目
            const newProject = await tx.project.create({
                data: {
                    number: projectNumber,
                    name: data.name,
                    identifier,
                    summary: data.summary || null,
                    description: normalizedDescription || null,
                    icon: data.icon || null,
                    status: data.status || 'PLANNED',
                    priority: data.priority || 0,
                    startDate: data.startDate ? new Date(data.startDate) : null,
                    endDate: data.endDate ? new Date(data.endDate) : null,
                    workspaceId: data.workspaceId,
                    ownerId: ownerId!,
                    color,
                },
            })

            // 2. 创建项目 Owner（负责人）- 默认为创建者
            await tx.projectMember.create({
                data: {
                    projectId: newProject.id,
                    userId: ownerId!,
                    role: 'OWNER',
                },
            })

            // 3. 创建其他项目成员关联（排除已经是 Owner 的用户）
            if (data.memberIds && data.memberIds.length > 0) {
                const otherMemberIds = data.memberIds.filter(id => id !== ownerId)
                if (otherMemberIds.length > 0) {
                    await tx.projectMember.createMany({
                        data: otherMemberIds.map(userId => ({
                            projectId: newProject.id,
                            userId,
                            role: 'MEMBER',
                        })),
                    })
                }
            }

            // 4. 创建项目标签关联
            if (data.labelIds && data.labelIds.length > 0) {
                await tx.projectLabel.createMany({
                    data: data.labelIds.map(labelId => ({
                        projectId: newProject.id,
                        labelId,
                    })),
                })
            }

            // 5. 创建里程碑/阶段
            if (data.milestones && data.milestones.length > 0) {
                await tx.projectPhase.createMany({
                    data: data.milestones.map((name, index) => ({
                        projectId: newProject.id,
                        name,
                        order: index,
                        status: 'PLANNED',
                    })),
                })
            }

            return newProject
        }, {
            isolationLevel: 'Serializable',
        })

        revalidatePath('/projects')
        revalidatePath('/')

        // 记录项目创建活动
        await prisma.projectActivity.create({
            data: {
                projectId: project.id,
                userId: ownerId!,
                action: 'CREATED',
            },
        }).catch(err => console.error('Failed to log activity:', err))

        // 异步索引项目（不阻塞返回）
        indexProject(project.id).catch(err => {
            console.error('Failed to index new project:', err)
        })

        return {
            success: true,
            message: '项目创建成功',
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
            },
        }
    } catch (error) {
        console.error('Create project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建项目失败',
        }
    }
}

/**
 * Create a full project with phases, tasks, and subtasks (Agentic Blueprint)
 * Uses a transaction to ensure all-or-nothing creation
 */
export async function createFullProject(
    blueprint: BlueprintInput,
    workspaceId: string,
    ownerId: string
): Promise<FullProjectResult> {
    try {
        // 检查权限：需要 PROJECT CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            ownerId,
            workspaceId,
            'PROJECT',
            'CREATE'
        )
        if (!hasPermission) {
            return {
                success: false,
                message: '没有权限创建项目',
            }
        }

        // 检查项目名称是否已存在
        const existingProjectName = await prisma.project.findFirst({
            where: {
                workspaceId,
                name: blueprint.name,
                deletedAt: null,
            },
        })

        if (existingProjectName) {
            return {
                success: false,
                message: '项目名称已存在',
            }
        }

        let phasesCreated = 0
        let tasksCreated = 0
        let subtasksCreated = 0

        const result = await prisma.$transaction(async (tx) => {
            const maxProjectNumber = await tx.project.aggregate({
                where: { workspaceId },
                _max: { number: true },
            })
            const workspace = await tx.workspace.findUnique({
                where: { id: workspaceId },
                select: { projectCounter: true },
            })
            const currentMax = Math.max(
                workspace?.projectCounter || 0,
                maxProjectNumber._max.number || 0
            )
            const projectNumber = currentMax + 1

            await tx.workspace.update({
                where: { id: workspaceId },
                data: { projectCounter: projectNumber },
            })

            // 0. 生成项目识别码
            const existingProjects = await tx.project.findMany({
                where: { workspaceId },
                select: { identifier: true },
            })
            const existingIdentifiers = existingProjects
                .map(p => p.identifier)
                .filter((id): id is string => id !== null)

            const identifier = generateUniqueProjectIdentifier(blueprint.name, existingIdentifiers)
            const color = await getNextWorkspaceProjectColor(
                workspaceId,
                tx,
                blueprint.color
            )

            // 1. Create the Project (使用蓝图中的完整字段)
            const project = await tx.project.create({
                data: {
                    number: projectNumber,
                    name: blueprint.name,
                    identifier,
                    summary: blueprint.summary || null,
                    description: normalizeRichTextDescription(blueprint.description) || null,
                    clientName: blueprint.clientName || null,
                    clientId: optionalFeaturesEnabled ? blueprint.clientId || null : null,
                    startDate: blueprint.startDate ? new Date(blueprint.startDate) : null,
                    endDate: blueprint.endDate ? new Date(blueprint.endDate) : null,
                    status: blueprint.status || 'PLANNED',
                    health: blueprint.health || 'ON_TRACK',
                    icon: blueprint.icon || null,
                    color,
                    workspaceId,
                    ownerId,
                },
            })

            // 1.1 创建项目 Owner
            await tx.projectMember.create({
                data: {
                    projectId: project.id,
                    userId: ownerId,
                    role: 'OWNER',
                },
            })

            // 任务计数器
            let projectTaskCounter = 0

            // workspace 级别任务序号：确保 (workspaceId, number) 全局唯一
            const maxTaskNumber = await tx.task.aggregate({
                where: { workspaceId },
                _max: { number: true },
            })
            const ws = await tx.workspace.findUnique({
                where: { id: workspaceId },
                select: { taskCounter: true },
            })
            let workspaceTaskNumber = Math.max(ws?.taskCounter || 0, maxTaskNumber._max.number || 0)

            // 2. Create Phases and Tasks
            for (let phaseIndex = 0; phaseIndex < blueprint.phases.length; phaseIndex++) {
                const phaseData = blueprint.phases[phaseIndex]

                // Create Phase (使用蓝图中的里程碑时间)
                const phase = await tx.projectPhase.create({
                    data: {
                        name: phaseData.title,
                        order: phaseIndex,
                        projectId: project.id,
                        status: 'PLANNED',
                        startDate: phaseData.startDate ? new Date(phaseData.startDate) : null,
                        endDate: phaseData.endDate ? new Date(phaseData.endDate) : null,
                    },
                })
                phasesCreated++

                // 3. Create Tasks for this Phase
                for (let taskIndex = 0; taskIndex < phaseData.tasks.length; taskIndex++) {
                    const taskData = phaseData.tasks[taskIndex]

                    // 生成任务编号（项目内计数 + 工作区内全局序号）
                    projectTaskCounter++
                    workspaceTaskNumber++

                    // Create Task (使用蓝图中的任务字段)
                    const task = await tx.task.create({
                        data: {
                            id: generateTaskId(),
                            title: taskData.title,
                            description: taskData.description || null,
                            priority: taskData.priority || 'NONE',
                            startTime: taskData.startTime ? new Date(taskData.startTime) : null,
                            endTime: taskData.endTime ? new Date(taskData.endTime) : null,
                            dueDate: taskData.dueDate ? new Date(taskData.dueDate) : null,
                            order: taskIndex,
                            number: workspaceTaskNumber,
                            projectId: project.id,
                            phaseId: phase.id,
                            workspaceId,
                        },
                    })
                    tasksCreated++

                    // 4. Create Subtasks
                    for (let subtaskIndex = 0; subtaskIndex < taskData.subtasks.length; subtaskIndex++) {
                        const subtaskData = taskData.subtasks[subtaskIndex]

                        // 子任务也需要编号（项目内计数 + 工作区内全局序号）
                        projectTaskCounter++
                        workspaceTaskNumber++

                        await tx.task.create({
                            data: {
                                id: generateTaskId(),
                                title: subtaskData.title,
                                order: subtaskIndex,
                                number: workspaceTaskNumber,
                                projectId: project.id,
                                phaseId: phase.id,
                                parentId: task.id,
                                workspaceId,
                            },
                        })
                        subtasksCreated++
                    }
                }
            }

            // 更新工作区的 taskCounter 为新值（供后续创建使用）
            await tx.workspace.update({
                where: { id: workspaceId },
                data: { taskCounter: workspaceTaskNumber },
            })

            // 更新项目的 taskCounter
            await tx.project.update({
                where: { id: project.id },
                data: { taskCounter: projectTaskCounter },
            })

            const blueprintSnapshot = await createProjectBlueprintSnapshot({
                workspaceId,
                projectId: project.id,
                status: 'APPLIED',
                summary: buildProjectBlueprintSnapshotSummary(blueprint),
                payload: blueprint,
                createdById: ownerId,
                appliedAt: new Date(),
            }, tx)

            await createProjectManagerActionLog({
                workspaceId,
                projectId: project.id,
                blueprintId: blueprintSnapshot.id,
                actionType: 'PROJECT_BLUEPRINT_APPLIED',
                actionStatus: 'COMPLETED',
                summary: `应用项目蓝图并创建项目「${blueprint.name}」`,
                actionPayload: {
                    projectId: project.id,
                    phasesCreated,
                    tasksCreated,
                    subtasksCreated,
                },
                createdById: ownerId,
            }, tx)

            await createProjectManagerMemory({
                workspaceId,
                projectId: project.id,
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.GOAL,
                title: '已应用项目蓝图',
                content: buildProjectBlueprintGoalMemoryContent(blueprint),
                summary: `已应用项目蓝图：${buildProjectBlueprintSnapshotSummary(blueprint)}`,
                importance: 4,
                confidence: 0.9,
                sourceType: 'PROJECT_BLUEPRINT',
                sourceId: blueprintSnapshot.id,
                evidence: {
                    actionType: 'PROJECT_BLUEPRINT_APPLIED',
                    phasesCreated,
                    tasksCreated,
                    subtasksCreated,
                },
                createdById: ownerId,
            }, tx)

            return project
        }, {
            isolationLevel: 'Serializable',
        })

        revalidatePath('/projects')
        revalidatePath(`/projects/${result.id}`)

        const actorName = await getRealtimeActorName(ownerId)
        emitProjectUpdated(
            result.id,
            ownerId,
            actorName,
            ['created', 'structure']
        ).catch(err => {
            console.error('[Realtime] Failed to emit full project created update:', err)
        })

        // 异步索引项目
        indexProject(result.id).catch(err => {
            console.error('Failed to index new project:', err)
        })

        return {
            success: true,
            message: `项目「${blueprint.name}」创建成功`,
            projectId: result.id,
            stats: {
                phasesCreated,
                tasksCreated,
                subtasksCreated,
            },
        }
    } catch (error) {
        console.error('Create full project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建项目失败',
        }
    }
}

/**
 * Update an existing project with new phases, tasks, and subtasks (Agentic Blueprint)
 * Applies a structural diff instead of deleting and recreating everything.
 */
export async function updateFullProject(
    projectId: string,
    blueprint: BlueprintInput,
    userId: string
): Promise<FullProjectResult> {
    try {
        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            projectId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return {
                success: false,
                message: '没有权限更新该项目',
            }
        }

        // 获取项目信息
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, workspaceId: true, name: true },
        })

        if (!project) {
            return {
                success: false,
                message: '项目不存在',
            }
        }

        // 如果修改了项目名称，检查是否与同一 workspace 中其他项目重复
        if (blueprint.name && blueprint.name !== project.name) {
            const existingProjectName = await prisma.project.findFirst({
                where: {
                    workspaceId: project.workspaceId,
                    name: blueprint.name,
                    deletedAt: null,
                    NOT: { id: projectId },
                },
            })

            if (existingProjectName) {
                return {
                    success: false,
                    message: '项目名称已存在',
                }
            }
        }

        let phasesCreated = 0
        let tasksCreated = 0
        let subtasksCreated = 0

        const result = await prisma.$transaction(async (tx) => {
            const color = blueprint.color
                ? await getNextWorkspaceProjectColor(
                    project.workspaceId,
                    tx,
                    blueprint.color,
                    projectId
                )
                : undefined

            const existingStructure = await loadExistingProjectStructureSnapshotTx(tx, projectId)
            const syncPlan = buildProjectStructureSyncPlan(existingStructure, blueprint)

            // 1. 更新项目基本信息
            await tx.project.update({
                where: { id: projectId },
                data: {
                    name: blueprint.name,
                    description: blueprint.description || null,
                    summary: blueprint.summary || null,
                    clientName: blueprint.clientName || null,
                    clientId: optionalFeaturesEnabled ? blueprint.clientId || null : null,
                    startDate: blueprint.startDate ? new Date(blueprint.startDate) : null,
                    endDate: blueprint.endDate ? new Date(blueprint.endDate) : null,
                    status: blueprint.status || undefined,
                    health: blueprint.health || undefined,
                    icon: blueprint.icon || undefined,
                    color,
                },
            })

            const syncResult = await applyProjectStructureSyncPlan(tx, {
                workspaceId: project.workspaceId,
                projectId,
                plan: syncPlan,
            })

            // 更新工作区的 taskCounter
            await tx.workspace.update({
                where: { id: project.workspaceId },
                data: { taskCounter: syncResult.workspaceTaskCounter },
            })

            // 更新项目的 taskCounter
            await tx.project.update({
                where: { id: projectId },
                data: { taskCounter: syncResult.projectTaskCounter },
            })

            const blueprintSnapshot = await createProjectBlueprintSnapshot({
                workspaceId: project.workspaceId,
                projectId,
                status: 'APPLIED',
                summary: buildProjectBlueprintSnapshotSummary(blueprint),
                payload: blueprint,
                createdById: userId,
                appliedAt: new Date(),
            }, tx)

            const structureChangeSet = await createProjectStructureChangeSet({
                workspaceId: project.workspaceId,
                projectId,
                blueprintId: blueprintSnapshot.id,
                status: 'APPLIED',
                summary: syncPlan.summary,
                changePayload: syncPlan.payload,
                createdById: userId,
                appliedAt: new Date(),
            }, tx)

            await createProjectManagerActionLog({
                workspaceId: project.workspaceId,
                projectId,
                blueprintId: blueprintSnapshot.id,
                actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
                actionStatus: 'COMPLETED',
                summary: syncPlan.summary,
                actionPayload: {
                    blueprintId: blueprintSnapshot.id,
                    structureChangeSetId: structureChangeSet.id,
                    stats: syncPlan.stats,
                },
                createdById: userId,
            }, tx)

            await createProjectManagerMemory({
                workspaceId: project.workspaceId,
                projectId,
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                title: '项目结构同步方案已应用',
                content: syncPlan.summary,
                summary: syncPlan.summary,
                importance: 4,
                confidence: 0.9,
                sourceType: 'PROJECT_STRUCTURE_CHANGE_SET',
                sourceId: structureChangeSet.id,
                evidence: {
                    actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
                    blueprintId: blueprintSnapshot.id,
                    structureChangeSetId: structureChangeSet.id,
                    stats: syncPlan.stats,
                },
                createdById: userId,
            }, tx)

            phasesCreated = syncResult.stats.phasesCreated
            tasksCreated = syncResult.stats.tasksCreated
            subtasksCreated = syncResult.stats.subtasksCreated

            return project
        }, {
            isolationLevel: 'Serializable',
        })

        revalidatePath('/projects')
        revalidatePath(`/projects/${result.id}`)

        const actorName = await getRealtimeActorName(userId)
        emitProjectUpdated(
            result.id,
            userId,
            actorName,
            ['name', 'description', 'summary', 'client', 'dateRange', 'status', 'health', 'structure']
        ).catch(err => {
            console.error('[Realtime] Failed to emit full project structure update:', err)
        })

        // 异步重新索引项目
        indexProject(result.id).catch(err => {
            console.error('Failed to reindex project:', err)
        })

        return {
            success: true,
            message: `项目「${blueprint.name}」更新成功`,
            projectId: result.id,
            stats: {
                phasesCreated,
                tasksCreated,
                subtasksCreated,
            },
        }
    } catch (error) {
        console.error('Update full project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新项目失败',
        }
    }
}

/**
 * Get projects based on context
 * - 个人模式: 如果有 workspaceId，按 workspaceId 过滤；否则查询 workspaceId 为空的项目
 * - 团队模式: 查询指定 workspaceId 的项目
 */
export async function getProjects(context: ProjectContext, userId: string) {
    // 如果没有 workspaceId，返回空数组（确保数据隔离）
    const workspaceId = context.workspaceId
    if (!workspaceId) {
        return []
    }

    await ensureWorkspaceProjectColors(workspaceId)

    const projects = await prisma.project.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' }, // legacy
            OR: [
                { ownerId: userId },
                { members: { some: { userId } } },
            ],
        },
        orderBy: { createdAt: 'desc' },
        include: {
            _count: {
                select: {
                    tasks: true,
                },
            },
        },
    })

    return projects.map(project => ({
        ...project,
    }))
}

/**
 * Get all projects for a workspace (legacy, for backward compatibility)
 * @deprecated Use getProjects with context instead
 *
 * 权限过滤：用户只能看到自己创建或加入的项目
 */
export async function getWorkspaceProjects(workspaceId: string) {
    // 获取当前用户
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return []
    }

    // 验证用户是工作空间成员
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })

    const isWorkspaceMember = workspace?.ownerId === userId || await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: { userId, workspaceId },
        },
    })

    if (!isWorkspaceMember) {
        return []
    }

    await ensureWorkspaceProjectColors(workspaceId)

    // 只返回用户创建或加入的项目
    const projects = await prisma.project.findMany({
        where: {
            workspaceId,
            isPersonal: false,  // 排除个人项目
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { ownerId: userId },
                { members: { some: { userId } } },
            ],
        },
        orderBy: { createdAt: 'desc' },
        include: {
            _count: {
                select: {
                    tasks: true,
                },
            },
        },
    })

    // 转换 Decimal 类型为 number，以便传递给客户端组件
    return projects.map(project => ({
        ...project,
    }))
}

/**
 * Get a single project by ID
 */
export async function getProject(id: string) {
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return null
    }

    const hasPermission = await checkProjectPermission(userId, id, 'PROJECT', 'READ')
    if (!hasPermission) {
        return null
    }

    const project = await prisma.project.findUnique({
        where: { id },
        include: {
            workspace: {
                select: { id: true, name: true },
            },
            _count: {
                select: {
                    tasks: true,
                },
            },
        },
    })

    if (!project) return null

    // 转换 Decimal 类型为 string，以便传递给客户端组件（保持精度）
    return {
        ...project,
    }
}

/**
 * Update project client info
 */
export async function updateProjectClient(
    id: string,
    clientName: string | null,
    clientContact?: string | null
): Promise<ProjectResult> {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            id,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目' }
        }

        const project = await prisma.project.update({
            where: { id },
            data: {
                clientName,
                clientContact: clientContact ?? undefined,
            },
        })

        // 记录活动
        if (userId) {
            await prisma.projectActivity.create({
                data: {
                    projectId: id,
                    userId,
                    action: 'UPDATED',
                    field: 'client',
                    newValue: clientName,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        revalidatePath('/projects')

        return {
            success: true,
            message: '客户信息更新成功',
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
            },
        }
    } catch (error) {
        console.error('Update project client error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新客户信息失败',
        }
    }
}

/**
 * Update a project
 */
export async function updateProject(
    id: string,
    data: {
        name?: string;
        description?: string | null;
        status?: string;
        clientId?: string | null;
        identifier?: string;
        startDate?: Date | null;
        endDate?: Date | null;
        labelIds?: string[];
    }
): Promise<ProjectResult> {
    try {
        const normalizedDescription = data.description === undefined
            ? undefined
            : normalizeRichTextDescription(data.description) ?? null

        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            id,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目' }
        }

        if (!optionalFeaturesEnabled && data.clientId !== undefined) {
            return { success: false, message: '客户功能已在 StartNoow 停用' }
        }

        // 获取旧数据用于活动记录
        const oldProject = await prisma.project.findUnique({
            where: { id },
            select: { name: true, description: true, status: true, identifier: true, workspaceId: true },
        })

        // 如果修改了项目名称，检查是否与同一 workspace 中其他项目重复
        if (data.name && oldProject && data.name !== oldProject.name) {
            const existingProjectName = await prisma.project.findFirst({
                where: {
                    workspaceId: oldProject.workspaceId,
                    name: data.name,
                    deletedAt: null,
                    NOT: { id }, // 排除当前项目
                },
            })

            if (existingProjectName) {
                return {
                    success: false,
                    message: '项目名称已存在',
                }
            }
        }

        // 验证 identifier
        if (data.identifier) {
            if (!/^[A-Z0-9]{2,6}$/.test(data.identifier)) {
                return { success: false, message: '项目简称格式无效（2-6个大写字母或数字）' }
            }
            const existing = await prisma.project.findFirst({
                where: {
                    workspaceId: oldProject?.workspaceId,
                    identifier: data.identifier,
                    NOT: { id }
                }
            })
            if (existing) {
                return { success: false, message: `项目简称 ${data.identifier} 已被使用` }
            }
        }

        const { status, identifier, labelIds } = data
        const restData = {
            name: data.name,
            clientId: data.clientId,
            startDate: data.startDate,
            endDate: data.endDate,
        }

        if (status === 'DELETED') {
            return { success: false, message: '不能将项目状态设置为已删除，请使用删除功能' }
        }

        // 使用事务来更新项目和标签
        const project = await prisma.$transaction(async (tx) => {
            // 更新项目基本信息
            const updatedProject = await tx.project.update({
                where: { id },
                data: {
                    ...restData,
                    ...(data.description !== undefined ? { description: normalizedDescription } : {}),
                    status: status as ProjectStatus,
                    identifier: identifier || undefined,
                },
            })

            // 如果提供了 labelIds，更新标签关联
            if (labelIds !== undefined) {
                // 删除现有标签关联
                await tx.projectLabel.deleteMany({
                    where: { projectId: id },
                })
                // 创建新的标签关联
                if (labelIds.length > 0) {
                    await tx.projectLabel.createMany({
                        data: labelIds.map(labelId => ({
                            projectId: id,
                            labelId,
                        })),
                    })
                }
            }

            return updatedProject
        })

        revalidatePath('/projects')
        queueProjectRhythmRefresh(id)

        // 记录活动
        if (userId && oldProject) {
            const activities: PrismaPromise<unknown>[] = []
            if (data.name && data.name !== oldProject.name) {
                activities.push(prisma.projectActivity.create({
                    data: { projectId: id, userId, action: 'UPDATED', field: 'name', oldValue: oldProject.name, newValue: data.name },
                }))
            }
            if (data.description !== undefined && normalizedDescription !== oldProject.description) {
                activities.push(prisma.projectActivity.create({
                    data: { projectId: id, userId, action: 'UPDATED', field: 'description' },
                }))
            }
            if (status && status !== oldProject.status) {
                activities.push(prisma.projectActivity.create({
                    data: { projectId: id, userId, action: 'STATUS_CHANGED', oldValue: oldProject.status, newValue: status },
                }))
            }
            await Promise.all(activities).catch(err => console.error('Failed to log activity:', err))
        }

        // 异步重新索引项目（不阻塞返回）
        indexProject(id).catch(err => {
            console.error('Failed to reindex project:', err)
        })

        // 发送实时更新事件
        const changedFields = Object.keys(data).filter(k => data[k as keyof typeof data] !== undefined)
        const userName = session.user.name || session.user.email || 'Unknown'
        emitProjectUpdated(id, userId, userName, changedFields).catch(err => {
            console.error('Failed to emit project updated event:', err)
        })

        if (data.description !== undefined) {
            await createMentionNotifications({
                actorId: userId,
                actorName: session.user.name,
                previousContent: oldProject?.description,
                nextContent: normalizedDescription,
                target: {
                    kind: 'project',
                    workspaceId: oldProject?.workspaceId || project.workspaceId,
                    projectId: project.id,
                    projectName: project.name,
                },
            })
        }

        return {
            success: true,
            message: '项目更新成功',
            project: {
                id: project.id,
                name: project.name,
                description: project.description,
            },
        }
    } catch (error) {
        console.error('Update project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新项目失败',
        }
    }
}

/**
 * Get all projects (简化版，用于下拉选择)
 * @param workspaceId 工作区 ID，'personal' 表示个人空间
 *
 * 权限过滤：只返回自己创建或参与的项目
 */
export async function getAllProjects(workspaceId?: string) {
    try {
        // 获取当前用户
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return []
        }

        // 如果传入了有效的 workspaceId，直接使用它
        let resolvedWorkspaceId = workspaceId

        if (!workspaceId || workspaceId === 'personal') {
            const { resolveWorkspaceId } = await import('./workspace')
            resolvedWorkspaceId = await resolveWorkspaceId(workspaceId) || undefined
        }

        if (!resolvedWorkspaceId) {
            return []
        }

        await ensureWorkspaceProjectColors(resolvedWorkspaceId)

        // 检查用户在工作空间中的角色
        const workspace = await prisma.workspace.findUnique({
            where: { id: resolvedWorkspaceId },
            select: { ownerId: true },
        })

        let userRole: string | null = null
        if (workspace?.ownerId === userId) {
            userRole = 'OWNER'
        } else {
            const membership = await prisma.workspaceMember.findUnique({
                where: {
                    userId_workspaceId: { userId, workspaceId: resolvedWorkspaceId },
                },
                select: { role: true },
            })
            userRole = membership?.role || null
        }

        if (!userRole) {
            return []
        }

        const projectWhereClause: Prisma.ProjectWhereInput = {
            workspaceId: resolvedWorkspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
            OR: [
                { ownerId: userId },
                { members: { some: { userId } } },
            ],
        }

        const projects = await prisma.project.findMany({
            where: projectWhereClause,
            orderBy: { name: 'asc' },
            select: {
                id: true,
                name: true,
                color: true,
            },
        })

        return projects
    } catch (error) {
        console.error('Get all projects error:', error)
        return []
    }
}

/**
 * Get unique client names from all projects
 */
export async function getClientNames(workspaceId: string): Promise<string[]> {
    const projects = await prisma.project.findMany({
        where: {
            workspaceId,
            clientName: { not: null },
            deletedAt: null,
            status: { not: 'DELETED' }, // legacy
        },
        select: { clientName: true },
        distinct: ['clientName'],
    })

    return projects
        .map((p: { clientName: string | null }) => p.clientName)
        .filter((name: string | null): name is string => name !== null)
}

/**
 * Delete a project (soft delete)
 */
export async function deleteProject(id: string): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT DELETE 权限
        const hasPermission = await checkProjectPermission(
            session.user.id,
            id,
            'PROJECT',
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限删除该项目' }
        }

        // 先获取项目信息用于发射事件
        const projectInfo = await prisma.project.findUnique({
            where: { id },
            select: { workspaceId: true, name: true },
        })

        if (!projectInfo) {
            return { success: false, message: '项目不存在' }
        }

        const projectTasksForRhythm = await prisma.task.findMany({
            where: {
                projectId: id,
                deletedAt: null,
            },
            select: {
                assigneeId: true,
                startTime: true,
                endTime: true,
                dueDate: true,
                assignees: {
                    select: { userId: true },
                },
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

        // 使用事务软删除项目及其关联数据（不覆盖业务状态，支持恢复）
        await prisma.$transaction(async (tx) => {
            const now = new Date()

            // 1) 软删除项目下任务
            await tx.task.updateMany({
                where: { projectId: id, deletedAt: null },
                data: { deletedAt: now, deletedByProjectId: id },
            })

            // 2) 软删除项目下文档
            await tx.document.updateMany({
                where: { projectId: id, deletedAt: null },
                data: { deletedAt: now, deletedByProjectId: id },
            })

            // 4) 软删除项目本身
            await tx.project.update({
                where: { id },
                data: { deletedAt: now },
            })
        })

        // 实时更新：发射项目删除事件
        emitProjectDeleted(
            id,
            projectInfo.workspaceId,
            session.user.id,
            session.user.name || '',
            projectInfo.name
        ).catch(err => console.error('[Realtime] Failed to emit project deleted:', err))

        revalidatePath('/projects')
        queueProjectRhythmRefresh(id)
        queueProjectDailyRhythmRefresh(projectInfo.workspaceId, projectTasksForRhythm)

        return {
            success: true,
            message: '项目删除成功',
        }
    } catch (error) {
        console.error('Delete project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除项目失败',
        }
    }
}

export async function getProjectDeleteImpact(projectId: string): Promise<{
    success: boolean
    message?: string
    counts?: { tasks: number; documents: number }
}> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkProjectPermission(
            session.user.id,
            projectId,
            'PROJECT',
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限删除该项目' }
        }

        const [tasks, documents] = await Promise.all([
            prisma.task.count({
                where: {
                    projectId,
                    deletedAt: null,
                    status: { not: 'DELETED' }, // legacy
                },
            }),
            prisma.document.count({
                where: {
                    projectId,
                    deletedAt: null,
                },
            }),
        ])

        return { success: true, counts: { tasks, documents } }
    } catch (error) {
        console.error('Get project delete impact error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '获取删除影响失败',
        }
    }
}

// ============================================
// 项目阶段 (Project Phases) Actions
// ============================================

export interface CreatePhaseInput {
    projectId: string
    name: string
    order?: number
    startDate?: Date
    endDate?: Date
}

export interface PhaseResult {
    success: boolean
    message: string
    phase?: {
        id: string
        name: string
        order: number
        status: string
    }
}

/**
 * 创建项目阶段
 *
 * 注意：阶段(Phase)和里程碑(Milestone)在本项目中是同一个概念
 * 数据库模型：ProjectPhase
 * 用户界面：可以称为"阶段"或"里程碑"
 */
export async function createProjectPhase(data: CreatePhaseInput): Promise<PhaseResult> {
    try {
        const session = await auth()
        const userId = session?.user?.id

        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkProjectPermission(userId, data.projectId, 'PROJECT', 'MANAGE')
        if (!hasPermission) {
            return { success: false, message: '没有权限创建阶段' }
        }

        // 如果没有指定 order，获取当前最大 order + 1
        let order = data.order
        if (order === undefined) {
            const maxOrderPhase = await prisma.projectPhase.findFirst({
                where: { projectId: data.projectId },
                orderBy: { order: 'desc' },
                select: { order: true },
            })
            order = (maxOrderPhase?.order ?? -1) + 1
        }

        const phase = await prisma.projectPhase.create({
            data: {
                projectId: data.projectId,
                name: data.name,
                order,
                startDate: data.startDate,
                endDate: data.endDate,
            },
        })

        // 记录活动
        if (userId) {
            await prisma.projectActivity.create({
                data: {
                    projectId: data.projectId,
                    userId,
                    action: 'PHASE_ADDED',
                    newValue: phase.name,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        // 实时更新：发射里程碑创建事件
        console.log('[createProjectPhase] Emitting PHASE_CREATED event:', {
            phaseId: phase.id,
            projectId: data.projectId,
            userId,
            userName: session?.user?.name,
            phaseName: phase.name,
        })
        emitPhaseCreated(
            phase.id,
            data.projectId,
            userId,
            session?.user?.name || '',
            phase.name
        ).catch(err => console.error('[Realtime] Failed to emit phase created:', err))

        revalidatePath(`/projects/${data.projectId}`)
        console.log('[createProjectPhase] Revalidated path:', `/projects/${data.projectId}`)

        return {
            success: true,
            message: `阶段 "${phase.name}" 创建成功`,
            phase: {
                id: phase.id,
                name: phase.name,
                order: phase.order,
                status: phase.status,
            },
        }
    } catch (error) {
        console.error('Create phase error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建阶段失败',
        }
    }
}

/**
 * 更新项目阶段
 */
export async function updateProjectPhase(
    phaseId: string,
    data: { name?: string; order?: number; status?: string; startDate?: Date; endDate?: Date }
): Promise<PhaseResult> {
    try {
        const session = await auth()
        const userId = session?.user?.id

        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        const phaseInfo = await prisma.projectPhase.findUnique({
            where: { id: phaseId },
            select: { projectId: true, name: true },
        })

        if (!phaseInfo) {
            return { success: false, message: '阶段不存在' }
        }

        const hasPermission = await checkProjectPermission(userId, phaseInfo.projectId, 'PROJECT', 'MANAGE')
        if (!hasPermission) {
            return { success: false, message: '没有权限更新阶段' }
        }

        const phase = await prisma.projectPhase.update({
            where: { id: phaseId },
            data,
        })

        // 记录活动
        if (userId) {
            await prisma.projectActivity.create({
                data: {
                    projectId: phase.projectId,
                    userId,
                    action: 'PHASE_UPDATED',
                    newValue: phase.name,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        // 实时更新：发射里程碑更新事件
        emitPhaseUpdated(
            phaseId,
            phase.projectId,
            userId,
            session?.user?.name || '',
            phase.name
        ).catch(err => console.error('[Realtime] Failed to emit phase updated:', err))

        revalidatePath(`/projects/${phase.projectId}`)

        return {
            success: true,
            message: '阶段更新成功',
            phase: {
                id: phase.id,
                name: phase.name,
                order: phase.order,
                status: phase.status,
            },
        }
    } catch (error) {
        console.error('Update phase error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新阶段失败',
        }
    }
}

/**
 * 批量更新项目阶段排序
 */
export async function reorderProjectPhases(
    projectId: string,
    phaseIds: string[]
): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await checkProjectPermission(session.user.id, projectId, 'PROJECT', 'MANAGE')
        if (!hasPermission) {
            return { success: false, message: '没有权限更新阶段' }
        }

        // 获取阶段名称用于活动记录
        const phases = await prisma.projectPhase.findMany({
            where: { id: { in: phaseIds } },
            select: { id: true, name: true },
        })
        const phaseMap = new Map(phases.map(p => [p.id, p.name]))
        const orderedPhaseNames = phaseIds.map(id => phaseMap.get(id) || '未知').join(' → ')

        // 批量更新每个阶段的 order
        await prisma.$transaction(
            phaseIds.map((id, index) =>
                prisma.projectPhase.update({
                    where: { id },
                    data: { order: index },
                })
            )
        )

        // 记录活动
        await prisma.projectActivity.create({
            data: {
                projectId,
                userId: session.user.id,
                action: 'PHASE_REORDERED',
                newValue: orderedPhaseNames,
            },
        }).catch(err => console.error('Failed to log activity:', err))

        // 发射实时事件
        emitPhaseReordered(
            projectId,
            session.user.id,
            session.user.name || ''
        ).catch(err => console.error('Failed to emit phase reordered event:', err))

        revalidatePath(`/projects/${projectId}`)

        return {
            success: true,
            message: '排序更新成功',
        }
    } catch (error) {
        console.error('Reorder phases error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '排序更新失败',
        }
    }
}

/**
 * 删除项目阶段
 * 注意：阶段下的任务会自动将 phaseId 设为 null (归入 Backlog)
 */
export async function deleteProjectPhase(phaseId: string): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        const userId = session?.user?.id

        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        // 先获取阶段信息用于活动记录
        const phaseInfo = await prisma.projectPhase.findUnique({
            where: { id: phaseId },
            select: { name: true, projectId: true },
        })

        if (!phaseInfo) {
            return { success: false, message: '阶段不存在' }
        }

        const hasPermission = await checkProjectPermission(userId, phaseInfo.projectId, 'PROJECT', 'MANAGE')
        if (!hasPermission) {
            return { success: false, message: '没有权限删除阶段' }
        }

        const phase = await prisma.projectPhase.delete({
            where: { id: phaseId },
        })

        // 记录活动
        if (userId && phaseInfo) {
            await prisma.projectActivity.create({
                data: {
                    projectId: phaseInfo.projectId,
                    userId,
                    action: 'PHASE_DELETED',
                    oldValue: phaseInfo.name,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        // 实时更新：发射里程碑删除事件
        emitPhaseDeleted(
            phaseId,
            phaseInfo.projectId,
            userId,
            session?.user?.name || '',
            phaseInfo.name
        ).catch(err => console.error('[Realtime] Failed to emit phase deleted:', err))

        revalidatePath(`/projects/${phase.projectId}`)

        return { success: true, message: `阶段 "${phase.name}" 已删除` }
    } catch (error) {
        console.error('Delete phase error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除阶段失败',
        }
    }
}

/**
 * 获取项目阶段列表
 */
export async function getProjectPhases(projectId: string) {
    const phases = await prisma.projectPhase.findMany({
        where: { projectId },
        orderBy: { order: 'asc' },
    })

    if (phases.length === 0) {
        return []
    }

    const phaseIds = phases.map(p => p.id)
    const visiblePhaseRootTaskWhere: Prisma.TaskWhereInput = {
        phaseId: { in: phaseIds },
        parentId: null,
        deletedAt: null,
        status: { not: 'DELETED' },
    }

    // 与任务页签保持同一统计口径：按阶段下的根任务及其可见子任务计数。
    const rootTasks = await prisma.task.findMany({
        where: {
            ...visiblePhaseRootTaskWhere,
            projectId,
        },
        select: {
            id: true,
            phaseId: true,
            status: true,
        },
    })

    const taskCountMap = new Map<string, { totalTasks: number; completedTasks: number }>()

    const addTaskCount = (phaseId: string | null, status: string) => {
        if (!phaseId) return

        const current = taskCountMap.get(phaseId) ?? { totalTasks: 0, completedTasks: 0 }
        current.totalTasks += 1
        if (status === 'DONE') current.completedTasks += 1
        taskCountMap.set(phaseId, current)
    }

    for (const task of rootTasks) {
        addTaskCount(task.phaseId, task.status)
    }

    if (rootTasks.length > 0) {
        const phaseIdByRootTaskId = new Map(
            rootTasks.map(task => [task.id, task.phaseId])
        )
        const subtasks = await prisma.task.findMany({
            where: {
                parentId: { in: rootTasks.map(task => task.id) },
                deletedAt: null,
                status: { not: 'DELETED' },
            },
            select: {
                parentId: true,
                status: true,
            },
        })

        for (const subtask of subtasks) {
            addTaskCount(
                subtask.parentId ? phaseIdByRootTaskId.get(subtask.parentId) ?? null : null,
                subtask.status
            )
        }
    }

    const phasesWithCompletedCount = phases.map(phase => ({
        ...phase,
        completedTasks: taskCountMap.get(phase.id)?.completedTasks ?? 0,
        totalTasks: taskCountMap.get(phase.id)?.totalTasks ?? 0,
    }))

    return phasesWithCompletedCount
}

/**
 * 获取项目完整结构 (WBS)
 * Project -> Phases -> Root Tasks -> Subtasks
 */
export async function getProjectStructure(projectId: string) {
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return null
    }

    const hasPermission = await checkProjectPermission(userId, projectId, 'PROJECT', 'READ')
    if (!hasPermission) {
        return null
    }

    const project = await prisma.project.findFirst({
        where: {
            id: projectId,
            deletedAt: null,
            status: { not: 'DELETED' }, // legacy
        },
        include: {
            workspace: {
                select: {
                    id: true,
                    name: true,
                },
            },
            phases: {
                orderBy: { order: 'asc' },
                include: {
                    tasks: {
                        where: {
                            parentId: null, // 只获取根任务
                            deletedAt: null,
                            status: { not: 'DELETED' }, // legacy
                        },
                        orderBy: { order: 'asc' },
                        include: {
                            subtasks: {
                                orderBy: { order: 'asc' },
                                where: {
                                    deletedAt: null,
                                    status: { not: 'DELETED' }, // legacy
                                },
                                include: {
                                    assignee: { select: { id: true, name: true } },
                                },
                            },
                            assignee: { select: { id: true, name: true } },
                        },
                    },
                },
            },
            // 获取未分配阶段的任务 (Backlog)
            tasks: {
                where: {
                    phaseId: null,
                    parentId: null, // 只获取根任务
                    deletedAt: null,
                    status: { not: 'DELETED' }, // legacy
                },
                orderBy: { order: 'asc' },
                include: {
                    subtasks: {
                        orderBy: { order: 'asc' },
                        where: {
                            deletedAt: null,
                            status: { not: 'DELETED' }, // legacy
                        },
                        include: {
                            assignee: { select: { id: true, name: true } },
                        },
                    },
                    assignee: { select: { id: true, name: true } },
                },
            },
            owner: { select: { id: true, name: true } },
            members: {
                include: {
                    user: { select: { id: true, name: true, avatarUrl: true } },
                },
            },
            client: { select: { id: true, name: true } },
            labels: {
                select: {
                    labelId: true,
                },
            },
            _count: {
                select: {
                    documents: { where: { deletedAt: null } },
                },
            },
        },
    })

    if (!project) {
        return null
    }

    // 从 members 中获取项目负责人（OWNER）- 必须按角色过滤
    const ownerMember = project.members.find(m => m.role === 'OWNER')
    const projectOwner = ownerMember?.user || null

    // 构建结构化响应
    return {
        id: project.id,
        name: project.name,
        identifier: project.identifier,
        description: project.description,
        status: project.status,
        health: project.health,
        startDate: project.startDate,
        endDate: project.endDate,
        owner: project.owner,
        lead: projectOwner,  // 兼容旧字段名
        leadId: projectOwner?.id || null,  // 兼容旧字段名
        members: project.members.map(m => ({
            id: m.user.id,
            name: m.user.name,
            avatarUrl: m.user.avatarUrl,
            role: m.role
        })),
        client: project.client,
        clientId: project.clientId,
        workspace: project.workspace,
        labelIds: project.labels.map(l => l.labelId),
        color: project.color,
        _count: project._count,
        phases: project.phases.map(phase => ({
            id: phase.id,
            name: phase.name,
            order: phase.order,
            status: phase.status,
            startDate: phase.startDate,
            endDate: phase.endDate,
            tasks: sortTasksByDefaultSchedule(phase.tasks),
        })),
        // Backlog: 未分配阶段的任务
        backlog: sortTasksByDefaultSchedule(project.tasks),
    }
}

/**
 * 获取项目任务页签结构
 *
 * 只返回任务视图需要的阶段、根任务、子任务和工作区 ID。
 * 项目元数据由 getProjectOverview 提供，避免任务页签查询重复读取项目详情。
 */
export async function getProjectTaskStructure(projectId: string) {
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return null
    }

    const hasPermission = await checkProjectPermission(userId, projectId, 'TASK', 'READ')
    if (!hasPermission) {
        return null
    }

    const project = await prisma.project.findFirst({
        where: {
            id: projectId,
            deletedAt: null,
            status: { not: 'DELETED' },
        },
        select: {
            workspaceId: true,
            phases: {
                orderBy: { order: 'asc' },
                select: {
                    id: true,
                    name: true,
                    order: true,
                    status: true,
                    startDate: true,
                    endDate: true,
                    tasks: {
                        where: {
                            parentId: null,
                            deletedAt: null,
                            status: { not: 'DELETED' },
                        },
                        orderBy: { order: 'asc' },
                        select: PROJECT_TASK_STRUCTURE_ROOT_TASK_SELECT,
                    },
                },
            },
            tasks: {
                where: {
                    phaseId: null,
                    parentId: null,
                    deletedAt: null,
                    status: { not: 'DELETED' },
                },
                orderBy: { order: 'asc' },
                select: PROJECT_TASK_STRUCTURE_ROOT_TASK_SELECT,
            },
        },
    })

    if (!project) {
        return null
    }

    return {
        phases: project.phases.map(phase => ({
            id: phase.id,
            name: phase.name,
            order: phase.order,
            status: phase.status,
            startDate: phase.startDate,
            endDate: phase.endDate,
            tasks: sortTasksByDefaultSchedule(phase.tasks.map(mapProjectTaskStructureTask)),
        })),
        backlog: sortTasksByDefaultSchedule(project.tasks.map(mapProjectTaskStructureTask)),
        workspaceId: project.workspaceId,
    }
}

/**
 * 获取项目详情首屏摘要
 *
 * 这个接口服务项目详情页首屏，不返回完整阶段任务树。
 * 完整 WBS 结构由任务页签按需加载，避免大项目进入总览时被任务数量拖慢。
 */
export async function getProjectOverview(projectId: string) {
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return null
    }

    const hasProjectPermission = await checkProjectPermission(userId, projectId, 'PROJECT', 'READ')
    if (!hasProjectPermission) {
        return null
    }

    const [project, canReadTasks] = await Promise.all([
        prisma.project.findFirst({
            where: {
                id: projectId,
                deletedAt: null,
                status: { not: 'DELETED' },
            },
            select: {
                id: true,
                name: true,
                identifier: true,
                description: true,
                status: true,
                health: true,
                startDate: true,
                endDate: true,
                ownerId: true,
                workspace: {
                    select: {
                        id: true,
                        name: true,
                        ownerId: true,
                    },
                },
                owner: { select: { id: true, name: true } },
                members: {
                    include: {
                        user: { select: { id: true, name: true, avatarUrl: true } },
                    },
                },
                client: { select: { id: true, name: true } },
                clientId: true,
                labels: {
                    select: {
                        labelId: true,
                    },
                },
                color: true,
                _count: {
                    select: {
                        phases: true,
                        documents: { where: { deletedAt: null } },
                    },
                },
            },
        }),
        checkProjectPermission(userId, projectId, 'TASK', 'READ'),
    ])

    if (!project) {
        return null
    }

    const visibleTaskWhere: Prisma.TaskWhereInput = {
        projectId,
        deletedAt: null,
        status: { not: 'DELETED' },
        OR: [
            { parentId: null },
            { parent: { deletedAt: null, status: { not: 'DELETED' } } },
        ],
    }

    const [taskStatusGroups, backlogTaskCount] = canReadTasks
        ? await Promise.all([
            prisma.task.groupBy({
                by: ['status'],
                where: visibleTaskWhere,
                _count: { id: true },
            }),
            prisma.task.count({
                where: {
                    projectId,
                    phaseId: null,
                    parentId: null,
                    deletedAt: null,
                    status: { not: 'DELETED' },
                },
            }),
        ])
        : [[], 0] as const

    const taskCounts = taskStatusGroups.reduce((acc, group) => {
        acc.total += group._count.id
        if (group.status === 'DONE') acc.done += group._count.id
        if (group.status === 'IN_PROGRESS') acc.inProgress += group._count.id
        if (group.status === 'TODO') acc.todo += group._count.id
        return acc
    }, { total: 0, done: 0, inProgress: 0, todo: 0 })

    const ownerMember = project.members.find(m => m.role === 'OWNER')
    const projectOwner = ownerMember?.user || null
    const currentMember = project.members.find(m => m.userId === userId)
    const currentUserProjectRole = currentMember?.role ?? (project.ownerId === userId ? 'OWNER' : null)

    return {
        project: {
            id: project.id,
            name: project.name,
            identifier: project.identifier,
            description: project.description,
            status: project.status,
            health: project.health,
            startDate: project.startDate,
            endDate: project.endDate,
            owner: project.owner,
            lead: projectOwner,
            leadId: projectOwner?.id || null,
            members: project.members.map(m => ({
                id: m.user.id,
                name: m.user.name,
                avatarUrl: m.user.avatarUrl,
                role: m.role,
            })),
            client: project.client,
            clientId: project.clientId,
            workspace: {
                id: project.workspace.id,
                name: project.workspace.name,
            },
            labelIds: project.labels.map(l => l.labelId),
            color: project.color,
            _count: {
                phases: project._count.phases,
                documents: project._count.documents,
            },
        },
        workspaceId: project.workspace.id,
        currentUserId: userId,
        currentUserProjectRole,
        taskStats: {
            total: taskCounts.total,
            done: taskCounts.done,
            inProgress: taskCounts.inProgress,
            todo: taskCounts.todo,
            completionRate: taskCounts.total > 0 ? Math.round((taskCounts.done / taskCounts.total) * 100) : 0,
        },
        phaseCount: project._count.phases,
        backlogTaskCount,
        canStartProject: project._count.phases > 0 || taskCounts.total > 0,
        permissions: {
            canReadProject: true,
            canReadTasks,
        },
    }
}

/**
 * 获取项目列表（带进度计算）- Linear 风格
 * 统计所有任务（包括子任务），但排除：
 * 1. 状态为 DELETED 的任务
 * 2. 父任务状态为 DELETED 的子任务
 *
 * 权限过滤：只返回自己创建或参与的项目
 */
export async function getProjectsWithProgress(workspaceId: string) {
    // 获取当前用户
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return []
    }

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

    if (!workspaceAccess) {
        return []
    }

    await ensureWorkspaceProjectColors(workspaceId)

    const projectWhereClause: Prisma.ProjectWhereInput = {
        workspaceId,
        isPersonal: false,  // 排除个人项目
        deletedAt: null,
        status: { not: 'DELETED' }, // legacy
        OR: [
            { ownerId: userId },
            { members: { some: { userId } } },
        ],
    }

    const projects = await prisma.project.findMany({
        where: projectWhereClause,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        include: {
            members: {
                where: { role: 'OWNER' },
                take: 1,
                include: {
                    user: { select: { id: true, name: true, avatarUrl: true } },
                },
            },
            tasks: {
                where: {
                    deletedAt: null,
                    status: { not: 'DELETED' }, // legacy
                    // 排除父任务已删除的子任务
                    OR: [
                        { parentId: null },  // 根任务
                        { parent: { deletedAt: null, status: { not: 'DELETED' } } },  // 父任务未删除的子任务
                    ],
                },
                select: { status: true },
            },
            _count: {
                select: {
                    tasks: {
                        where: {
                            deletedAt: null,
                            status: { not: 'DELETED' }, // legacy
                            OR: [
                                { parentId: null },
                                { parent: { deletedAt: null, status: { not: 'DELETED' } } },
                            ],
                        },
                    },
                },
            },
        },
    })

    return projects.map(project => {
        const totalTasks = project.tasks.length
        const doneTasks = project.tasks.filter(t => t.status === 'DONE').length
        const progress = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0
        const projectOwner = project.members[0]?.user || null

        return {
            id: project.id,
            number: project.number,
            name: project.name,
            icon: project.icon,
            color: project.color,
            status: project.status,
            startDate: project.startDate,
            endDate: project.endDate,
            lead: projectOwner,  // 兼容旧字段名
            _count: { tasks: project._count.tasks },
            progress,
        }
    })
}

/**
 * 获取已删除的项目列表
 *
 * 权限过滤：只返回自己创建或参与的已删除项目
 */
export async function getDeletedProjects(workspaceId: string) {
    // 获取当前用户
    const session = await auth()
    const userId = session?.user?.id
    if (!userId) {
        return []
    }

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

    if (!workspaceAccess) {
        return []
    }

    const deletedFilter: Prisma.ProjectWhereInput = {
        OR: [
            { deletedAt: { not: null } },
            { status: 'DELETED' }, // legacy
        ],
    }

    const projectWhereClause: Prisma.ProjectWhereInput = {
        workspaceId,
        AND: [
            deletedFilter,
            {
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
        ],
    }

    const projects = await prisma.project.findMany({
        where: projectWhereClause,
        orderBy: { updatedAt: 'desc' },
        select: {
            id: true,
            name: true,
            icon: true,
            color: true,
            updatedAt: true,
        },
    })

    return projects
}

/**
 * 恢复已删除的项目
 */
export async function restoreProject(id: string): Promise<{ success: boolean; message: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT MANAGE 权限（恢复操作属于管理权限）
        const hasPermission = await checkProjectPermission(
            session.user.id,
            id,
            'PROJECT',
            'MANAGE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限恢复该项目' }
        }

        await prisma.$transaction(async (tx) => {
            const project = await tx.project.findUnique({
                where: { id },
                select: { status: true },
            })
            if (!project) {
                throw new Error('项目不存在')
            }

            await tx.project.update({
                where: { id },
                data: {
                    deletedAt: null,
                    ...(project.status === 'DELETED' ? { status: 'PLANNED' } : {}), // legacy
                },
            })

            await tx.task.updateMany({
                where: { projectId: id, deletedByProjectId: id, deletedAt: { not: null } },
                data: { deletedAt: null, deletedByProjectId: null },
            })
            await tx.document.updateMany({
                where: { projectId: id, deletedByProjectId: id, deletedAt: { not: null } },
                data: { deletedAt: null, deletedByProjectId: null },

            })

            // legacy：旧数据中用 status=DELETED 标记删除的任务，恢复为 TODO（不保证原始状态）
            await tx.task.updateMany({
                where: { projectId: id, status: 'DELETED' },
                data: { status: 'TODO' },
            })
        })

        revalidatePath('/projects')
        queueProjectRhythmRefresh(id)

        return {
            success: true,
            message: '项目恢复成功',
        }
    } catch (error) {
        console.error('Restore project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '恢复项目失败',
        }
    }
}

/**
 * 更新项目状态
 */
export async function updateProjectStatus(projectId: string, status: string) {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        if (status === 'DELETED') {
            return { success: false, message: '不能将项目状态设置为已删除，请使用删除功能' }
        }

        const hasPermission = await canManageProjectStatus(userId, projectId)
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目状态' }
        }

        const actorName = session.user.name || ''
        const oldProject = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
                status: true,
                _count: {
                    select: { updates: true },
                },
            },
        })

        if (!oldProject) {
            return { success: false, message: '项目不存在' }
        }

        const hasStartedBefore = oldProject.status !== 'PLANNED' || oldProject._count.updates > 0

        if (!hasStartedBefore && status !== 'STARTED') {
            return { success: false, message: '项目尚未启动，请先启动项目' }
        }

        if (oldProject.status !== 'STARTED' && status === 'STARTED') {
            const result = await prisma.$transaction(tx =>
                startProjectWithInitialUpdateTx(tx, projectId, userId, actorName)
            )

            revalidatePath('/projects')
            revalidatePath('/dashboard')

            if (result.updateCreated) {
                await emitProjectStartedNotifications(
                    result.recipients,
                    projectId,
                    userId,
                    actorName,
                    result.link,
                    result.notificationContent!,
                    result.updateId!,
                    result.health!
                )
            }

            return {
                success: true,
                project: {
                    ...result.project,
                },
            }
        }

        const project = await prisma.project.update({
            where: { id: projectId },
            data: { status: status as ProjectStatus },
        })

        // 记录活动
        if (userId && oldProject && oldProject.status !== status) {
            await prisma.projectActivity.create({
                data: {
                    projectId,
                    userId,
                    action: 'STATUS_CHANGED',
                    oldValue: oldProject.status,
                    newValue: status,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        revalidatePath('/projects')
        revalidatePath('/dashboard')

        if (oldProject.status !== status) {
            emitProjectUpdated(
                projectId,
                userId,
                actorName,
                ['status']
            ).catch(err => console.error('[Realtime] Failed to emit project status update:', err))
        }

        // 转换 Decimal 类型为 string，以便传递给客户端组件（保持精度）
        return {
            success: true,
            project: {
                ...project,
            }
        }
    } catch (error) {
        console.error('Update project status error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新状态失败',
        }
    }
}

/**
 * 更新项目健康状态
 */
export async function updateProjectHealth(projectId: string, health: string) {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            projectId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目健康状态' }
        }

        const existingProject = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
                status: true,
                _count: {
                    select: { updates: true },
                },
            },
        })

        if (!existingProject) {
            return { success: false, message: '项目不存在' }
        }

        const hasStartedBefore = existingProject.status !== 'PLANNED' || existingProject._count.updates > 0
        if (!hasStartedBefore) {
            return { success: false, message: '项目未启动时不显示风险状态' }
        }

        const project = await prisma.project.update({
            where: { id: projectId },
            data: { health: health as ProjectHealth },
        })

        // 记录活动
        if (userId) {
            await prisma.projectActivity.create({
                data: {
                    projectId,
                    userId,
                    action: 'STATUS_CHANGED',
                    field: 'health',
                    newValue: health,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        revalidatePath('/projects')
        revalidatePath('/dashboard')

        // 转换 Decimal 类型为 string，以便传递给客户端组件（保持精度）
        return {
            success: true,
            project: {
                ...project,
            }
        }
    } catch (error) {
        console.error('Update project health error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新健康状态失败',
        }
    }
}

/**
 * 启动项目
 */
export async function startProject(projectId: string) {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        const hasPermission = await canManageProjectStatus(userId, projectId)
        if (!hasPermission) {
            return { success: false, message: '没有权限启动该项目' }
        }

        const actorName = session.user.name || ''
        const result = await prisma.$transaction(tx =>
            startProjectWithInitialUpdateTx(tx, projectId, userId, actorName)
        )

        revalidatePath('/projects')
        revalidatePath('/dashboard')

        if (result.updateCreated) {
            await emitProjectStartedNotifications(
                result.recipients,
                projectId,
                userId,
                actorName,
                result.link,
                result.notificationContent!,
                result.updateId!,
                result.health!
            )
        }

        return {
            success: true,
            project: {
                ...result.project,
            },
        }
    } catch (error) {
        console.error('Start project error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '启动项目失败',
        }
    }
}

/**
 * 更新项目负责人（Owner）
 * 通过 ProjectMember 表来管理项目 Owner
 */
export async function updateProjectOwner(projectId: string, newOwnerId: string | null) {
    try {
        const session = await auth()
        const userId = session?.user?.id

        if (!userId) {
            return { success: false, message: '未登录' }
        }

        // 项目必须有负责人
        if (!newOwnerId) {
            return {
                success: false,
                message: '项目必须有负责人',
            }
        }

        // 使用事务更新 Owner
        const result = await prisma.$transaction(async (tx) => {
            // 1. 找到当前的 Owner
            const currentOwner = await tx.projectMember.findFirst({
                where: { projectId, role: 'OWNER' },
            })

            // 2. 权限检查：只有当前 Owner 才能转让
            if (currentOwner?.userId !== userId) {
                throw new Error('只有项目负责人才能转让负责人')
            }

            // 3. 如果新 Owner 和当前 Owner 相同，无需更新
            if (currentOwner?.userId === newOwnerId) {
                return { changed: false }
            }

            // 4. 检查新 Owner 是否已经是项目成员（必须先是成员才能成为负责人）
            const existingMember = await tx.projectMember.findUnique({
                where: { projectId_userId: { projectId, userId: newOwnerId } },
            })

            // 5. 将当前 Owner 改为 MEMBER
            if (currentOwner) {
                await tx.projectMember.update({
                    where: { id: currentOwner.id },
                    data: { role: 'MEMBER' },
                })
            }

            // 6. 将目标成员升级为 OWNER，如果不存在则创建
            if (existingMember) {
                await tx.projectMember.update({
                    where: { id: existingMember.id },
                    data: { role: 'OWNER' },
                })
            } else {
                await tx.projectMember.create({
                    data: {
                        projectId,
                        userId: newOwnerId,
                        role: 'OWNER',
                    },
                })
            }

            // 7. 获取新 Owner 的信息
            const newOwner = await tx.user.findUnique({
                where: { id: newOwnerId },
                select: { id: true, name: true, avatarUrl: true },
            })

            return { changed: true, newOwner }
        })

        // 记录活动
        if (userId && result.changed) {
            await prisma.projectActivity.create({
                data: {
                    projectId,
                    userId,
                    action: 'UPDATED',
                    field: 'owner',
                    newValue: result.newOwner?.name || null,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        revalidatePath('/projects')
        revalidatePath('/dashboard')
        if (result.changed) {
            queueProjectRhythmRefresh(projectId)
        }

        return { success: true, owner: result.newOwner }
    } catch (error) {
        console.error('Update project owner error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新负责人失败',
        }
    }
}

/**
 * 更新项目结束日期
 */
export async function updateProjectEndDate(projectId: string, endDate: Date | null) {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            projectId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目日期' }
        }

        const project = await prisma.project.update({
            where: { id: projectId },
            data: { endDate },
        })

        // 记录活动
        if (userId) {
            await prisma.projectActivity.create({
                data: {
                    projectId,
                    userId,
                    action: 'UPDATED',
                    field: 'endDate',
                    newValue: endDate?.toISOString() || null,
                },
            }).catch(err => console.error('Failed to log activity:', err))
        }

        revalidatePath('/projects')
        revalidatePath('/dashboard')

        // 转换 Decimal 类型为 string，以便传递给客户端组件（保持精度）
        return {
            success: true,
            project: {
                ...project,
            }
        }
    } catch (error) {
        console.error('Update project target date error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新结束日期失败',
        }
    }
}

/**
 * 更新项目开始/结束日期（范围）
 */
export async function updateProjectDateRange(
    projectId: string,
    startDate: Date | null,
    endDate: Date | null
) {
    try {
        const session = await auth()
        const userId = session?.user?.id
        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        if (startDate && endDate && endDate < startDate) {
            return { success: false, message: '结束日期不能早于开始日期' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkProjectPermission(
            userId,
            projectId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改该项目日期' }
        }

        const project = await prisma.project.update({
            where: { id: projectId },
            data: { startDate, endDate },
        })

        // 记录活动
        await prisma.projectActivity.createMany({
            data: [
                {
                    projectId,
                    userId,
                    action: 'UPDATED',
                    field: 'startDate',
                    newValue: startDate?.toISOString() || null,
                },
                {
                    projectId,
                    userId,
                    action: 'UPDATED',
                    field: 'endDate',
                    newValue: endDate?.toISOString() || null,
                },
            ],
        }).catch(err => console.error('Failed to log activity:', err))

        revalidatePath('/projects')
        revalidatePath('/dashboard')

        // 转换 Decimal 类型为 string，以便传递给客户端组件（保持精度）
        return {
            success: true,
            project: {
                ...project,
            }
        }
    } catch (error) {
        console.error('Update project date range error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新日期失败',
        }
    }
}
