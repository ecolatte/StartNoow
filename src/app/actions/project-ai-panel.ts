'use server'

import type { Prisma, ProjectStatus, TaskPriority, TaskStatus } from '@prisma/client'
import { auth } from '@/auth'
import { evaluateProjectManagerInterventions } from '@/lib/ai/project-manager/project-manager-intervention-service'
import { listRecentProjectManagerActionLogs } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { prisma } from '@/lib/prisma'
import { buildProjectTaskReturnTrail, buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { checkProjectPermission } from '@/lib/permissions/permission'

type PanelTone = 'neutral' | 'info' | 'warning' | 'positive'

type RuntimeRecoveryActionType =
    | 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
    | 'TASK_RUNTIME_ASK_HUMAN_ESCALATED'

type RuntimeRecoveryKind = 'NEED_MORE_WORK' | 'BLOCKED'

type PanelAction =
    | {
        type: 'prompt'
        label: string
        prompt: string
    }
    | {
        type: 'link'
        label: string
        href: string
    }

export interface ProjectAiPanelState {
    success: true
    header: {
        projectName: string
        roleLabel: string
        statusLabel: string
        metaLabel: string
    }
    pulseCard: {
        kind: 'PULSE'
        tone: PanelTone
        statusLabel: string
        summary: string
        phaseLabel: string | null
        topRiskSummary: string | null
        metrics: {
            openTasks: number
            inProgressTasks: number
            overdueTasks: number
            pendingDecisions: number
        }
        focusTask: {
            id: string
            title: string
            status: TaskStatus
            priority: TaskPriority
            dueDate: string | null
            reason: string
            href: string
        } | null
        latestActivity: {
            summary: string
            createdAt: string
        } | null
        recovery: {
            tone: Extract<PanelTone, 'positive' | 'warning'>
            summary: string
            autoRetryCount: number
            escalatedCount: number
            latestAction: {
                taskId: string
                taskTitle: string
                actionLabel: string
                recoveryKindLabel: string
                retryProgressLabel: string | null
                summary: string | null
                createdAt: string
                href: string
            } | null
            escalatedTasks: Array<{
                taskId: string
                taskTitle: string
                requestTitle: string
                blockerCode: string | null
                createdAt: string
                href: string
            }>
        } | null
    }
    decisionCard: {
        kind: 'DECISION'
        id: string
        taskId: string
        taskTitle: string
        title: string
        question: string
        contextSummary: string | null
        impactSummary: string | null
        blockerCode: string | null
        recommendedOptionLabel: string | null
        remainingCount: number
        createdAt: string
        href: string
    } | null
    primaryAction: PanelAction | null
    secondaryAction: PanelAction | null
}

export type ProjectAiPanelResult =
    | ProjectAiPanelState
    | {
        success: false
        message: string
    }

type AskHumanOption = {
    value: string
    label: string
    description?: string | null
}

type OpenAskHumanRequestRecord = {
    id: string
    taskId: string
    title: string
    question: string
    contextSummary: string | null
    impactSummary: string | null
    blockerCode: string | null
    optionsPayload: unknown
    recommendedOptionValue: string | null
    createdAt: Date
}

const OPEN_TASK_STATUSES: TaskStatus[] = ['BACKLOG', 'TODO', 'IN_PROGRESS']

type ProjectPanelTaskMetrics = {
    openTasks: number
    inProgressTasks: number
    overdueTasks: number
}

const PRIORITY_SCORE: Record<TaskPriority, number> = {
    URGENT: 40,
    HIGH: 30,
    MEDIUM: 20,
    LOW: 10,
    NONE: 0,
}

const STATUS_SCORE: Record<TaskStatus, number> = {
    IN_PROGRESS: 18,
    TODO: 10,
    BACKLOG: 4,
    DONE: 0,
    ARCHIVED: 0,
    DELETED: 0,
}

const RUNTIME_RECOVERY_ACTION_TYPES = new Set<RuntimeRecoveryActionType>([
    'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
    'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
])

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function readNumber(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readRuntimeRecoveryKind(value: unknown): RuntimeRecoveryKind | null {
    return value === 'NEED_MORE_WORK' || value === 'BLOCKED' ? value : null
}

function isRuntimeRecoveryActionType(value: string): value is RuntimeRecoveryActionType {
    return RUNTIME_RECOVERY_ACTION_TYPES.has(value as RuntimeRecoveryActionType)
}

function getRecoveryKindLabel(kind: RuntimeRecoveryKind | null): string {
    switch (kind) {
        case 'BLOCKED':
            return '阻塞恢复'
        case 'NEED_MORE_WORK':
            return '返工恢复'
        default:
            return '自动恢复'
    }
}

function getRecoveryActionLabel(actionType: RuntimeRecoveryActionType): string {
    return actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
        ? '已自动重试'
        : '已升级 Ask Human'
}

function buildRetryProgressLabel(payload: Record<string, unknown> | null): string | null {
    const retryCount = readNumber(payload?.retryCount)
    const maxRetryCount = readNumber(payload?.maxRetryCount)

    if (retryCount === null) {
        return null
    }

    return maxRetryCount === null ? String(retryCount) : `${retryCount} / ${maxRetryCount}`
}

function readAskHumanOptions(value: unknown): AskHumanOption[] {
    if (!Array.isArray(value)) {
        return []
    }

    const options: AskHumanOption[] = []
    for (const item of value) {
        const record = asRecord(item)
        const optionValue = readString(record?.value)
        const optionLabel = readString(record?.label)

        if (!optionValue || !optionLabel) {
            continue
        }

        options.push({
            value: optionValue,
            label: optionLabel,
            description: readString(record?.description),
        })
    }

    return options
}

function readRecoveryActionTaskId(actionPayload: unknown): string | null {
    const payload = asRecord(actionPayload)
    return readString(payload?.taskId)
}

function buildProjectHref(projectId: string): string {
    return `/dashboard?view=project&id=${projectId}`
}

function buildProjectTaskHref(projectId: string, projectName: string, taskId: string): string {
    return buildTaskDetailUrl({
        taskId,
        returnTrail: buildProjectTaskReturnTrail({
            projectName,
            projectHref: buildProjectHref(projectId),
        }),
        source: 'project',
        sourceProjectId: projectId,
        sourceProjectName: projectName,
    })
}

function getCurrentPhase(
    phases: Array<{
        id: string
        name: string
        status: string
        order: number
    }>
) {
    const sorted = [...phases].sort((a, b) => a.order - b.order)
    return sorted.find((phase) => phase.status === 'IN_PROGRESS')
        ?? sorted.find((phase) => phase.status !== 'COMPLETED')
        ?? sorted[0]
        ?? null
}

function describeProjectActivity(input: {
    action: string
    field: string | null
    newValue: string | null
    userName: string | null
}) {
    const actor = input.userName?.trim() || '团队成员'

    switch (input.action) {
        case 'STATUS_CHANGED':
            return `${actor}更新了项目状态${input.newValue ? `为 ${input.newValue}` : ''}`
        case 'PHASE_ADDED':
            return `${actor}新增了一个阶段`
        case 'PHASE_UPDATED':
            return `${actor}调整了阶段内容`
        case 'PHASE_DELETED':
            return `${actor}删除了一个阶段`
        case 'PHASE_REORDERED':
            return `${actor}调整了阶段顺序`
        case 'TASK_ADDED':
            return `${actor}补充了新的项目任务`
        case 'TASK_COMPLETED':
            return `${actor}完成了一个任务`
        case 'UPDATED':
            return `${actor}更新了${input.field || '项目信息'}`
        case 'COMMENT_ADDED':
            return `${actor}补充了新的项目说明`
        default:
            return `${actor}最近更新了项目`
    }
}

function getTaskDueDateScore(dueDate: Date | null, now: Date): number {
    if (!dueDate) {
        return 0
    }

    const diffHours = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60)
    if (diffHours <= 0) {
        return 30
    }
    if (diffHours <= 24) {
        return 18
    }
    if (diffHours <= 72) {
        return 10
    }
    return 4
}

function buildVisibleProjectTaskWhere(projectId: string): Prisma.TaskWhereInput {
    return {
        projectId,
        deletedAt: null,
        status: { not: 'DELETED' },
        OR: [
            { parentId: null },
            { parent: { deletedAt: null, status: { not: 'DELETED' } } },
        ],
    }
}

async function loadProjectPanelTaskMetrics(projectId: string, now: Date): Promise<ProjectPanelTaskMetrics> {
    const visibleTaskWhere = buildVisibleProjectTaskWhere(projectId)

    const [statusGroups, overdueTasks] = await Promise.all([
        prisma.task.groupBy({
            by: ['status'],
            where: visibleTaskWhere,
            _count: { id: true },
        }),
        prisma.task.count({
            where: {
                ...visibleTaskWhere,
                status: { in: ['TODO', 'IN_PROGRESS'] },
                dueDate: { lt: now },
            },
        }),
    ])

    return statusGroups.reduce<ProjectPanelTaskMetrics>((metrics, group) => {
        if (OPEN_TASK_STATUSES.includes(group.status)) {
            metrics.openTasks += group._count.id
        }
        if (group.status === 'IN_PROGRESS') {
            metrics.inProgressTasks += group._count.id
        }
        return metrics
    }, {
        openTasks: 0,
        inProgressTasks: 0,
        overdueTasks,
    })
}

function pickFocusTask(
    tasks: Array<{
        id: string
        title: string
        status: TaskStatus
        priority: TaskPriority
        dueDate: Date | null
    }>,
    projectId: string,
    projectName: string
) {
    const now = new Date()

    const ranked = [...tasks].sort((left, right) => {
        const leftScore =
            STATUS_SCORE[left.status] +
            PRIORITY_SCORE[left.priority] +
            getTaskDueDateScore(left.dueDate, now)
        const rightScore =
            STATUS_SCORE[right.status] +
            PRIORITY_SCORE[right.priority] +
            getTaskDueDateScore(right.dueDate, now)

        if (rightScore !== leftScore) {
            return rightScore - leftScore
        }

        const leftDue = left.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER
        const rightDue = right.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER
        return leftDue - rightDue
    })

    const focusTask = ranked[0]
    if (!focusTask) {
        return null
    }

    let reason = '建议优先推进'
    if (focusTask.dueDate && focusTask.dueDate.getTime() < now.getTime()) {
        reason = '已逾期，优先处理'
    } else if (focusTask.status === 'IN_PROGRESS') {
        reason = '当前推进重点'
    } else if (focusTask.priority === 'URGENT' || focusTask.priority === 'HIGH') {
        reason = '高优先级任务'
    }

    return {
        id: focusTask.id,
        title: focusTask.title,
        status: focusTask.status,
        priority: focusTask.priority,
        dueDate: focusTask.dueDate?.toISOString() ?? null,
        reason,
        href: buildProjectTaskHref(projectId, projectName, focusTask.id),
    }
}

function buildPulseSummary(input: {
    projectStatus: ProjectStatus
    projectHealth: string
    pendingDecisions: number
    overdueTasks: number
    inProgressTasks: number
    openTasks: number
}) {
    if (input.pendingDecisions > 0) {
        return {
            tone: 'warning' as const,
            statusLabel: '待你确认',
            summary: `有 ${input.pendingDecisions} 个待确认事项正在阻塞项目推进。`,
        }
    }

    if (input.overdueTasks > 0) {
        return {
            tone: 'warning' as const,
            statusLabel: '推进有风险',
            summary: `有 ${input.overdueTasks} 个任务已逾期，建议先处理当前关键项。`,
        }
    }

    if (input.inProgressTasks > 0) {
        return {
            tone: input.projectHealth === 'AT_RISK' ? 'warning' as const : 'info' as const,
            statusLabel: '项目推进中',
            summary: `当前有 ${input.inProgressTasks} 个任务在推进，项目保持运行。`,
        }
    }

    if (input.projectStatus === 'STARTED') {
        return {
            tone: input.openTasks > 0 ? 'warning' as const : 'info' as const,
            statusLabel: '项目进行中',
            summary: input.openTasks > 0
                ? `项目已启动，还有 ${input.openTasks} 个待处理任务等待接续推进。`
                : '项目已启动，当前结构状态稳定。',
        }
    }

    if (input.openTasks > 0) {
        return {
            tone: 'neutral' as const,
            statusLabel: '待启动',
            summary: `还有 ${input.openTasks} 个待处理任务等待启动。`,
        }
    }

    if (input.projectStatus === 'COMPLETED') {
        return {
            tone: 'positive' as const,
            statusLabel: '项目已完成',
            summary: '当前项目已完成，结构状态稳定。',
        }
    }

    return {
        tone: 'neutral' as const,
        statusLabel: '状态稳定',
        summary: '当前没有未完成的根任务，项目结构保持稳定。',
    }
}

function selectLatestProjectPanelActivity(input: {
    projectActivity: {
        action: string
        field: string | null
        newValue: string | null
        createdAt: Date
        userId: string | null
    } | null
    activityUserName: string | null
    latestProjectManagerAction: {
        summary: string | null
        createdAt: string
    } | null
}) {
    const projectActivitySummary = input.projectActivity
        ? {
            summary: describeProjectActivity({
                action: input.projectActivity.action,
                field: input.projectActivity.field,
                newValue: input.projectActivity.newValue,
                userName: input.activityUserName,
            }),
            createdAt: input.projectActivity.createdAt.toISOString(),
            timestamp: input.projectActivity.createdAt.getTime(),
        }
        : null

    const projectManagerSummary = input.latestProjectManagerAction?.summary
        ? {
            summary: `智能项目经理：${input.latestProjectManagerAction.summary}`,
            createdAt: input.latestProjectManagerAction.createdAt,
            timestamp: new Date(input.latestProjectManagerAction.createdAt).getTime(),
        }
        : null

    if (projectActivitySummary && projectManagerSummary) {
        return projectManagerSummary.timestamp > projectActivitySummary.timestamp
            ? {
                summary: projectManagerSummary.summary,
                createdAt: projectManagerSummary.createdAt,
            }
            : {
                summary: projectActivitySummary.summary,
                createdAt: projectActivitySummary.createdAt,
            }
    }

    if (projectManagerSummary) {
        return {
            summary: projectManagerSummary.summary,
            createdAt: projectManagerSummary.createdAt,
        }
    }

    if (projectActivitySummary) {
        return {
            summary: projectActivitySummary.summary,
            createdAt: projectActivitySummary.createdAt,
        }
    }

    return null
}

function buildProjectManagerRecovery(input: {
    projectId: string
    projectName: string
    openAskHumanRequests: OpenAskHumanRequestRecord[]
    openAskHumanRequestCount: number
    taskTitleMap: Map<string, string>
    recentProjectManagerActions: Array<{
        actionType: string
        summary: string | null
        actionPayload: unknown
        createdAt: string
    }>
}): ProjectAiPanelState['pulseCard']['recovery'] {
    const recoveryLogs = input.recentProjectManagerActions.filter((log) =>
        isRuntimeRecoveryActionType(log.actionType)
    )
    const autoRetryCount = recoveryLogs.filter((log) =>
        log.actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
    ).length
    const loggedEscalatedCount = recoveryLogs.filter((log) =>
        log.actionType === 'TASK_RUNTIME_ASK_HUMAN_ESCALATED'
    ).length
    const escalatedTasks = input.openAskHumanRequests.map((request) => ({
        taskId: request.taskId,
        taskTitle: input.taskTitleMap.get(request.taskId) || '相关任务',
        requestTitle: request.title,
        blockerCode: request.blockerCode,
        createdAt: request.createdAt.toISOString(),
        href: buildProjectTaskHref(input.projectId, input.projectName, request.taskId),
    }))
    const escalatedCount = Math.max(loggedEscalatedCount, input.openAskHumanRequestCount)

    if (autoRetryCount === 0 && escalatedCount === 0) {
        return null
    }

    const latestRecoveryLog = recoveryLogs[0] ?? null
    const latestRecoveryPayload = latestRecoveryLog ? asRecord(latestRecoveryLog.actionPayload) : null
    const latestRecoveryTaskId = latestRecoveryLog
        ? readRecoveryActionTaskId(latestRecoveryLog.actionPayload)
        : null
    const latestAction = latestRecoveryLog && latestRecoveryTaskId
        ? {
            taskId: latestRecoveryTaskId,
            taskTitle: input.taskTitleMap.get(latestRecoveryTaskId) || '相关任务',
            actionLabel: getRecoveryActionLabel(latestRecoveryLog.actionType as RuntimeRecoveryActionType),
            recoveryKindLabel: getRecoveryKindLabel(readRuntimeRecoveryKind(latestRecoveryPayload?.recoveryKind)),
            retryProgressLabel: buildRetryProgressLabel(latestRecoveryPayload),
            summary: readString(latestRecoveryPayload?.summary) ?? latestRecoveryLog.summary,
            createdAt: latestRecoveryLog.createdAt,
            href: buildProjectTaskHref(input.projectId, input.projectName, latestRecoveryTaskId),
        }
        : null

    return {
        tone: escalatedCount > 0 ? 'warning' : 'positive',
        summary: escalatedCount > 0
            ? `有 ${escalatedCount} 个 AI 研发任务已升级为人工确认，项目经理会等待关键信息后继续推进。`
            : `项目经理已自动恢复 ${autoRetryCount} 次 AI 执行任务，当前恢复链路仍在推进。`,
        autoRetryCount,
        escalatedCount,
        latestAction,
        escalatedTasks,
    }
}

export async function getProjectAiPanelState(projectId: string): Promise<ProjectAiPanelResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return {
            success: false,
            message: '请先登录',
        }
    }

    const hasPermission = await checkProjectPermission(session.user.id, projectId, 'PROJECT', 'READ')
    if (!hasPermission) {
        return {
            success: false,
            message: '没有权限查看该项目',
        }
    }

    const now = new Date()

    const [
        project,
        taskMetrics,
        taskCandidates,
        openAskHumanRequests,
        openAskHumanRequestCount,
        latestActivity,
    ] = await Promise.all([
        prisma.project.findUnique({
            where: { id: projectId },
            select: {
                id: true,
                name: true,
                workspaceId: true,
                status: true,
                health: true,
                deletedAt: true,
                phases: {
                    select: {
                        id: true,
                        name: true,
                        status: true,
                        order: true,
                    },
                    orderBy: {
                        order: 'asc',
                    },
                },
            },
        }),
        loadProjectPanelTaskMetrics(projectId, now),
        prisma.task.findMany({
            where: {
                ...buildVisibleProjectTaskWhere(projectId),
                status: { in: OPEN_TASK_STATUSES },
            },
            select: {
                id: true,
                title: true,
                status: true,
                priority: true,
                dueDate: true,
            },
            orderBy: [
                { updatedAt: 'desc' },
            ],
            take: 18,
        }),
        prisma.askHumanRequest.findMany({
            where: {
                projectId,
                status: 'OPEN',
            },
            select: {
                id: true,
                taskId: true,
                title: true,
                question: true,
                contextSummary: true,
                impactSummary: true,
                blockerCode: true,
                optionsPayload: true,
                recommendedOptionValue: true,
                createdAt: true,
            },
            orderBy: [
                { createdAt: 'asc' },
            ],
            take: 6,
        }) as Promise<OpenAskHumanRequestRecord[]>,
        prisma.askHumanRequest.count({
            where: {
                projectId,
                status: 'OPEN',
            },
        }),
        prisma.projectActivity.findFirst({
            where: {
                projectId,
            },
            select: {
                action: true,
                field: true,
                newValue: true,
                createdAt: true,
                userId: true,
            },
            orderBy: {
                createdAt: 'desc',
            },
        }),
    ])

    if (!project || project.deletedAt || project.status === 'DELETED') {
        return {
            success: false,
            message: '项目不存在或已删除',
        }
    }

    try {
        await evaluateProjectManagerInterventions({
            workspaceId: project.workspaceId,
            projectId: project.id,
            triggerSource: 'PROJECT_PANEL_LOAD',
        })
    } catch (error) {
        console.error('Evaluate project manager interventions on project panel load error:', error)
    }

    const currentPhase = getCurrentPhase(project.phases)
    const pulseSummary = buildPulseSummary({
        projectStatus: project.status,
        projectHealth: project.health,
        pendingDecisions: openAskHumanRequestCount,
        overdueTasks: taskMetrics.overdueTasks,
        inProgressTasks: taskMetrics.inProgressTasks,
        openTasks: taskMetrics.openTasks,
    })

    const recentProjectManagerActions = await listRecentProjectManagerActionLogs({
        workspaceId: project.workspaceId,
        projectId: project.id,
        limit: 20,
    })
    const recoveryActionTaskIds = recentProjectManagerActions
        .map((action) => isRuntimeRecoveryActionType(action.actionType)
            ? readRecoveryActionTaskId(action.actionPayload)
            : null)
        .filter((taskId): taskId is string => Boolean(taskId))
    const taskIds = [...new Set([
        ...openAskHumanRequests.map((request) => request.taskId),
        ...recoveryActionTaskIds,
    ])]
    const [taskTitles, activityUser] = await Promise.all([
        taskIds.length > 0
            ? prisma.task.findMany({
                where: {
                    id: { in: taskIds },
                },
                select: {
                    id: true,
                    title: true,
                },
            })
            : Promise.resolve([]),
        latestActivity?.userId
            ? prisma.user.findUnique({
                where: { id: latestActivity.userId },
                select: { name: true },
            })
            : Promise.resolve(null),
    ])
    const latestProjectManagerAction = recentProjectManagerActions[0] ?? null

    const taskTitleMap = new Map(taskTitles.map((task) => [task.id, task.title]))
    const firstDecision = openAskHumanRequests[0] ?? null
    const decisionOptions = firstDecision ? readAskHumanOptions(firstDecision.optionsPayload) : []
    const focusTaskFromDecision = firstDecision
        ? {
            id: firstDecision.taskId,
            title: taskTitleMap.get(firstDecision.taskId) || '相关任务',
            status: 'IN_PROGRESS' as TaskStatus,
            priority: 'HIGH' as TaskPriority,
            dueDate: null,
            reason: '待确认事项阻塞推进',
            href: buildProjectTaskHref(projectId, project.name, firstDecision.taskId),
        }
        : null
    const focusTask = focusTaskFromDecision ?? pickFocusTask(taskCandidates, projectId, project.name)

    const topRiskSummary = firstDecision
        ? '待确认事项未处理前，相关任务无法继续推进。'
        : taskMetrics.overdueTasks > 0
            ? `${taskMetrics.overdueTasks} 个任务已逾期，可能影响当前阶段节奏。`
            : taskMetrics.openTasks > 0 && taskMetrics.inProgressTasks === 0
                ? '当前没有进行中的任务，项目推进可能停滞。'
                : null

    const latestActivitySummary = selectLatestProjectPanelActivity({
        projectActivity: latestActivity,
        activityUserName: activityUser?.name ?? null,
        latestProjectManagerAction: latestProjectManagerAction
            ? {
                summary: latestProjectManagerAction.summary,
                createdAt: latestProjectManagerAction.createdAt,
            }
            : null,
    })
    const recovery = buildProjectManagerRecovery({
        projectId: project.id,
        projectName: project.name,
        openAskHumanRequests,
        openAskHumanRequestCount,
        taskTitleMap,
        recentProjectManagerActions,
    })

    const decisionCard = firstDecision
        ? {
            kind: 'DECISION' as const,
            id: firstDecision.id,
            taskId: firstDecision.taskId,
            taskTitle: taskTitleMap.get(firstDecision.taskId) || '相关任务',
            title: firstDecision.title,
            question: firstDecision.question,
            contextSummary: firstDecision.contextSummary,
            impactSummary: firstDecision.impactSummary,
            blockerCode: firstDecision.blockerCode,
            recommendedOptionLabel: decisionOptions.find(
                (option) => option.value === firstDecision.recommendedOptionValue
            )?.label ?? null,
            remainingCount: Math.max(0, openAskHumanRequestCount - 1),
            createdAt: firstDecision.createdAt.toISOString(),
            href: buildProjectTaskHref(projectId, project.name, firstDecision.taskId),
        }
        : null

    const primaryAction: PanelAction = decisionCard
        ? {
            type: 'prompt',
            label: '解释当前卡点',
            prompt: `请基于当前项目状态，先解释待确认事项“${decisionCard.title}”为什么关键，再告诉我你建议我怎么确认。`,
        }
        : {
            type: 'prompt',
            label: '继续推进项目',
            prompt: `继续推进当前项目“${project.name}”，并告诉我现在最关键的下一步动作。`,
        }

    const secondaryAction: PanelAction | null = decisionCard
        ? {
            type: 'link',
            label: '查看待确认任务',
            href: decisionCard.href,
        }
        : focusTask
            ? {
                type: 'link',
                label: '查看重点任务',
                href: focusTask.href,
            }
            : null

    return {
        success: true,
        header: {
            projectName: project.name,
            roleLabel: '项目经理',
            statusLabel: pulseSummary.statusLabel,
            metaLabel: currentPhase
                ? `当前阶段 ${currentPhase.name}`
                : `${project.phases.length} 个阶段`,
        },
        pulseCard: {
            kind: 'PULSE',
            tone: pulseSummary.tone,
            statusLabel: pulseSummary.statusLabel,
            summary: pulseSummary.summary,
            phaseLabel: currentPhase?.name ?? null,
            topRiskSummary,
            metrics: {
                openTasks: taskMetrics.openTasks,
                inProgressTasks: taskMetrics.inProgressTasks,
                overdueTasks: taskMetrics.overdueTasks,
                pendingDecisions: openAskHumanRequestCount,
            },
            focusTask,
            latestActivity: latestActivitySummary,
            recovery,
        },
        decisionCard,
        primaryAction,
        secondaryAction,
    }
}
