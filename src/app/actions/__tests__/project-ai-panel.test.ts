import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const evaluateProjectManagerInterventionsMock = vi.hoisted(() => vi.fn())
const listRecentProjectManagerActionLogsMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
    project: {
        findUnique: vi.fn(),
    },
    task: {
        count: vi.fn(),
        groupBy: vi.fn(),
        findMany: vi.fn(),
    },
    askHumanRequest: {
        findMany: vi.fn(),
        count: vi.fn(),
    },
    projectActivity: {
        findFirst: vi.fn(),
    },
    user: {
        findUnique: vi.fn(),
    },
}))

vi.mock('@/auth', () => ({
    auth: authMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkProjectPermission: checkProjectPermissionMock,
}))

vi.mock('@/lib/ai/project-manager/project-manager-intervention-service', () => ({
    evaluateProjectManagerInterventions: evaluateProjectManagerInterventionsMock,
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-action-log-store', () => ({
    listRecentProjectManagerActionLogs: listRecentProjectManagerActionLogsMock,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { getProjectAiPanelState } from '../project-ai-panel'

describe('project ai panel action', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: {
                id: 'user_1',
            },
        })
        checkProjectPermissionMock.mockResolvedValue(true)
        prismaMock.project.findUnique.mockResolvedValue({
            id: 'project_1',
            name: 'Apollo',
            workspaceId: 'workspace_1',
            status: 'STARTED',
            health: 'ON_TRACK',
            deletedAt: null,
            phases: [
                {
                    id: 'phase_1',
                    name: '开发阶段',
                    status: 'IN_PROGRESS',
                    order: 1,
                },
            ],
        })
        prismaMock.projectActivity.findFirst.mockResolvedValue(null)
        prismaMock.user.findUnique.mockResolvedValue(null)
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.groupBy.mockResolvedValue([])
        prismaMock.task.findMany.mockResolvedValue([])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])
        prismaMock.askHumanRequest.count.mockResolvedValue(0)
        evaluateProjectManagerInterventionsMock.mockResolvedValue({
            created: [],
        })
        listRecentProjectManagerActionLogsMock.mockResolvedValue([])
    })

    it('builds a decision-first panel when open ask human requests exist', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'TODO', _count: { id: 2 } },
            { status: 'IN_PROGRESS', _count: { id: 1 } },
        ])
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.findMany
            .mockResolvedValueOnce([
                {
                    id: 'task_a',
                    title: '实现登录页',
                    status: 'IN_PROGRESS',
                    priority: 'HIGH',
                    dueDate: null,
                },
            ])
            .mockResolvedValueOnce([
                {
                    id: 'task_decision',
                    title: '确认发布任务',
                },
            ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([
            {
                id: 'ask_1',
                taskId: 'task_decision',
                title: '确认发布方案',
                question: '请选择本次发布方案',
                contextSummary: '当前版本已经完成开发，需要确认上线方式。',
                impactSummary: '若不确认，发布任务无法继续推进。',
                blockerCode: 'ASK_HUMAN',
                optionsPayload: [
                    {
                        value: 'gray',
                        label: '灰度发布',
                    },
                ],
                recommendedOptionValue: 'gray',
                createdAt: new Date('2026-04-22T03:00:00.000Z'),
            },
        ])
        prismaMock.askHumanRequest.count.mockResolvedValue(8)
        prismaMock.projectActivity.findFirst.mockResolvedValue({
            action: 'UPDATED',
            field: 'timeline',
            newValue: null,
            createdAt: new Date('2026-04-22T02:00:00.000Z'),
            userId: 'user_2',
        })
        prismaMock.user.findUnique.mockResolvedValue({
            name: 'Alan',
        })

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.header).toEqual({
            projectName: 'Apollo',
            roleLabel: '项目经理',
            statusLabel: '待你确认',
            metaLabel: '当前阶段 开发阶段',
        })
        expect(result.pulseCard.statusLabel).toBe('待你确认')
        expect(result.pulseCard.focusTask).toEqual(expect.objectContaining({
            id: 'task_decision',
            title: '确认发布任务',
            reason: '待确认事项阻塞推进',
        }))
        expect(result.decisionCard).toEqual(expect.objectContaining({
            id: 'ask_1',
            title: '确认发布方案',
            taskId: 'task_decision',
            recommendedOptionLabel: '灰度发布',
            remainingCount: 7,
        }))
        expect(result.pulseCard.metrics.pendingDecisions).toBe(8)
        expect(result.primaryAction).toEqual(expect.objectContaining({
            type: 'prompt',
            label: '解释当前卡点',
        }))
        expect(result.secondaryAction).toEqual(expect.objectContaining({
            type: 'link',
            label: '查看待确认任务',
            href: expect.stringContaining('task_decision'),
        }))
        expect(result.pulseCard.latestActivity).toEqual({
            summary: 'Alan更新了timeline',
            createdAt: '2026-04-22T02:00:00.000Z',
        })
        expect(listRecentProjectManagerActionLogsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            limit: 20,
        })
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'PROJECT_PANEL_LOAD',
        })
    })

    it('builds a risk panel with focus task when overdue work exists', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'TODO', _count: { id: 1 } },
            { status: 'IN_PROGRESS', _count: { id: 1 } },
        ])
        prismaMock.task.count.mockResolvedValue(1)
        prismaMock.task.findMany.mockResolvedValueOnce([
            {
                id: 'task_urgent',
                title: '修复登录错误提示',
                status: 'TODO',
                priority: 'URGENT',
                dueDate: new Date('2026-04-21T18:00:00.000Z'),
            },
            {
                id: 'task_progress',
                title: '整理接口文档',
                status: 'IN_PROGRESS',
                priority: 'MEDIUM',
                dueDate: null,
            },
        ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.decisionCard).toBeNull()
        expect(result.pulseCard.statusLabel).toBe('推进有风险')
        expect(result.pulseCard.topRiskSummary).toBe('1 个任务已逾期，可能影响当前阶段节奏。')
        expect(result.pulseCard.focusTask).toEqual(expect.objectContaining({
            id: 'task_urgent',
            title: '修复登录错误提示',
            reason: '已逾期，优先处理',
        }))
        expect(result.primaryAction).toEqual({
            type: 'prompt',
            label: '继续推进项目',
            prompt: '继续推进当前项目“Apollo”，并告诉我现在最关键的下一步动作。',
        })
        expect(result.secondaryAction).toEqual(expect.objectContaining({
            type: 'link',
            label: '查看重点任务',
            href: expect.stringContaining('task_urgent'),
        }))
    })

    it('does not show an open project fallback action on the project detail panel', async () => {
        prismaMock.task.groupBy.mockResolvedValue([])
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.findMany.mockResolvedValueOnce([])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.decisionCard).toBeNull()
        expect(result.pulseCard.focusTask).toBeNull()
        expect(result.primaryAction).toEqual({
            type: 'prompt',
            label: '继续推进项目',
            prompt: '继续推进当前项目“Apollo”，并告诉我现在最关键的下一步动作。',
        })
        expect(result.secondaryAction).toBeNull()
    })

    it('does not label a started project as waiting to start when no root task is in progress', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'TODO', _count: { id: 22 } },
        ])
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.findMany.mockResolvedValueOnce([
            {
                id: 'task_next',
                title: '正式上线',
                status: 'TODO',
                priority: 'HIGH',
                dueDate: null,
            },
        ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.pulseCard.statusLabel).toBe('项目进行中')
        expect(result.pulseCard.summary).toBe('项目已启动，还有 22 个待处理任务等待接续推进。')
        expect(result.pulseCard.topRiskSummary).toBe('当前没有进行中的任务，项目推进可能停滞。')
    })

    it('counts visible subtasks in project manager metrics and focus task selection', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'TODO', _count: { id: 2 } },
            { status: 'IN_PROGRESS', _count: { id: 1 } },
            { status: 'DONE', _count: { id: 4 } },
        ])
        prismaMock.task.count.mockResolvedValue(1)
        prismaMock.task.findMany.mockResolvedValueOnce([
            {
                id: 'subtask_overdue',
                title: '发布第一条运营内容',
                status: 'TODO',
                priority: 'HIGH',
                dueDate: new Date('2026-04-10T12:30:00.000Z'),
            },
            {
                id: 'task_parent',
                title: '运营内容准备',
                status: 'TODO',
                priority: 'MEDIUM',
                dueDate: null,
            },
        ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.pulseCard.metrics).toEqual({
            openTasks: 3,
            inProgressTasks: 1,
            overdueTasks: 1,
            pendingDecisions: 0,
        })
        expect(result.pulseCard.summary).toBe('有 1 个任务已逾期，建议先处理当前关键项。')
        expect(result.pulseCard.focusTask).toEqual(expect.objectContaining({
            id: 'subtask_overdue',
            title: '发布第一条运营内容',
            reason: '已逾期，优先处理',
        }))
        expect(prismaMock.task.groupBy).toHaveBeenCalledWith(expect.objectContaining({
            by: ['status'],
            where: expect.objectContaining({
                projectId: 'project_1',
                OR: [
                    { parentId: null },
                    { parent: { deletedAt: null, status: { not: 'DELETED' } } },
                ],
            }),
        }))
        expect(prismaMock.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                projectId: 'project_1',
                status: { in: ['BACKLOG', 'TODO', 'IN_PROGRESS'] },
                OR: [
                    { parentId: null },
                    { parent: { deletedAt: null, status: { not: 'DELETED' } } },
                ],
            }),
        }))
    })

    it('prefers the latest project manager action log when it is newer than project activity', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'IN_PROGRESS', _count: { id: 1 } },
        ])
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.findMany.mockResolvedValueOnce([
            {
                id: 'task_progress',
                title: '整理接口文档',
                status: 'IN_PROGRESS',
                priority: 'MEDIUM',
                dueDate: null,
            },
        ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])
        prismaMock.projectActivity.findFirst.mockResolvedValue({
            action: 'UPDATED',
            field: 'status',
            newValue: 'STARTED',
            createdAt: new Date('2026-04-22T02:00:00.000Z'),
            userId: 'user_2',
        })
        prismaMock.user.findUnique.mockResolvedValue({
            name: 'Alan',
        })
        listRecentProjectManagerActionLogsMock.mockResolvedValue([
            {
                id: 'log_1',
                summary: '已完成项目结构调整并新增 1 个任务',
                createdAt: '2026-04-22T03:00:00.000Z',
            },
        ])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.pulseCard.latestActivity).toEqual({
            summary: '智能项目经理：已完成项目结构调整并新增 1 个任务',
            createdAt: '2026-04-22T03:00:00.000Z',
        })
    })

    it('includes runtime recovery status from project manager action logs', async () => {
        prismaMock.task.groupBy.mockResolvedValue([
            { status: 'IN_PROGRESS', _count: { id: 1 } },
        ])
        prismaMock.task.count.mockResolvedValue(0)
        prismaMock.task.findMany
            .mockResolvedValueOnce([
                {
                    id: 'task_ai',
                    title: '修复执行链路',
                    status: 'IN_PROGRESS',
                    priority: 'HIGH',
                    dueDate: null,
                },
            ])
            .mockResolvedValueOnce([
                {
                    id: 'task_ai',
                    title: '修复执行链路',
                },
            ])
        prismaMock.askHumanRequest.findMany.mockResolvedValue([])
        listRecentProjectManagerActionLogsMock.mockResolvedValue([
            {
                id: 'log_retry',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
                actionStatus: 'COMPLETED',
                summary: '已补充上下文并重新派发执行',
                actionPayload: {
                    taskId: 'task_ai',
                    recoveryKind: 'NEED_MORE_WORK',
                    retryCount: 2,
                    maxRetryCount: 3,
                    summary: '补充验收标准后继续执行',
                },
                createdAt: '2026-04-22T04:00:00.000Z',
                updatedAt: '2026-04-22T04:00:00.000Z',
            },
        ])

        const result = await getProjectAiPanelState('project_1')

        expect(result.success).toBe(true)
        if (!result.success) {
            throw new Error('expected success')
        }

        expect(result.pulseCard.recovery).toEqual({
            tone: 'positive',
            summary: '项目经理已自动恢复 1 次 AI 执行任务，当前恢复链路仍在推进。',
            autoRetryCount: 1,
            escalatedCount: 0,
            latestAction: {
                taskId: 'task_ai',
                taskTitle: '修复执行链路',
                actionLabel: '已自动重试',
                recoveryKindLabel: '返工恢复',
                retryProgressLabel: '2 / 3',
                summary: '补充验收标准后继续执行',
                createdAt: '2026-04-22T04:00:00.000Z',
                href: expect.stringContaining('task_ai'),
            },
            escalatedTasks: [],
        })
    })
})
