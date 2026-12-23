import { describe, expect, it, vi } from 'vitest'
import { stableStringify } from '@/lib/ai/runtime/runtime-json'
import {
    evaluateProjectManagerInterventions,
    PROJECT_BLOCKED_AI_TASK_TRIGGERED,
    PROJECT_OVERDUE_RISK_TRIGGERED,
    PROJECT_PENDING_DECISIONS_TRIGGERED,
} from '../project-manager-intervention-service'

const NOW = new Date('2026-04-22T12:00:00.000Z')

function createInterventionDb(input?: {
    project?: {
        id: string
        workspaceId: string
        status: string
        deletedAt: Date | null
    } | null
    openAskHumanRequests?: Array<{
        id: string
        taskId: string
        title: string
        blockerCode: string | null
        createdAt: Date
    }>
    overdueTasks?: Array<{
        id: string
        title: string
        priority: 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE'
        dueDate: Date | null
    }>
    blockedAiTasks?: Array<{
        id: string
        title: string
        assignedAiEmployeeId: string | null
        executionBlockerCode: string | null
    }>
    actionLogs?: Array<{
        id: string
        actionType: string
        createdAt: Date
        actionPayload: unknown
    }>
}) {
    let createdCount = 0
    const projectFindUnique = vi.fn().mockResolvedValue(input?.project ?? {
        id: 'project_1',
        workspaceId: 'workspace_1',
        status: 'STARTED',
        deletedAt: null,
    })
    const askHumanRequestFindMany = vi.fn().mockResolvedValue(input?.openAskHumanRequests ?? [])
    const taskFindMany = vi.fn().mockImplementation(async (args: unknown) => {
        const where = (args as { where?: Record<string, unknown> }).where ?? {}
        if (where.executionState === 'BLOCKED') {
            return input?.blockedAiTasks ?? []
        }

        return input?.overdueTasks ?? []
    })
    const actionLogFindMany = vi.fn().mockResolvedValue(input?.actionLogs ?? [])
    const actionLogCreate = vi.fn().mockImplementation(async (args: unknown) => {
        createdCount += 1
        const data = (args as { data: Record<string, unknown> }).data
        return {
            id: `log_${createdCount}`,
            workspaceId: data.workspaceId,
            projectId: data.projectId ?? null,
            blueprintId: null,
            proposalId: null,
            employeeId: data.employeeId ?? null,
            actionType: data.actionType,
            actionStatus: data.actionStatus ?? 'COMPLETED',
            summary: data.summary ?? null,
            actionPayload: data.actionPayload ?? null,
            createdById: data.createdById ?? null,
            createdAt: NOW,
            updatedAt: NOW,
        }
    })

    return {
        db: {
            project: {
                findUnique: projectFindUnique,
            },
            askHumanRequest: {
                findMany: askHumanRequestFindMany,
            },
            task: {
                findMany: taskFindMany,
            },
            projectManagerActionLog: {
                findMany: actionLogFindMany,
                create: actionLogCreate,
            },
        },
        mocks: {
            projectFindUnique,
            askHumanRequestFindMany,
            taskFindMany,
            actionLogFindMany,
            actionLogCreate,
        },
    }
}

describe('project-manager-intervention-service', () => {
    it('creates a pending decision trigger when open ask human requests exist', async () => {
        const { db, mocks } = createInterventionDb({
            openAskHumanRequests: [
                {
                    id: 'ask_1',
                    taskId: 'task_1',
                    title: '确认接口契约',
                    blockerCode: 'API_SCHEMA_UNCLEAR',
                    createdAt: new Date('2026-04-22T08:00:00.000Z'),
                },
            ],
        })

        const result = await evaluateProjectManagerInterventions({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'MANUAL',
            now: NOW,
        }, db)

        expect(result.created).toHaveLength(1)
        expect(result.created[0]).toEqual(expect.objectContaining({
            actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
            actionStatus: 'TRIGGERED',
        }))
        expect(mocks.actionLogCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
                actionStatus: 'TRIGGERED',
                summary: '发现 1 个待确认事项，项目推进需要人工决策。',
                actionPayload: expect.objectContaining({
                    triggerSource: 'MANUAL',
                    severity: 'SEVERE',
                    pendingDecisionCount: 1,
                    askHumanRequestIds: ['ask_1'],
                }),
            }),
        }))
    })

    it('skips duplicate pending decision triggers when the fingerprint is unchanged within cooldown', async () => {
        const fingerprint = stableStringify({
            actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
            requestIds: ['ask_1'],
            taskIds: ['task_1'],
            blockerCodes: ['API_SCHEMA_UNCLEAR'],
        })
        const { db, mocks } = createInterventionDb({
            openAskHumanRequests: [
                {
                    id: 'ask_1',
                    taskId: 'task_1',
                    title: '确认接口契约',
                    blockerCode: 'API_SCHEMA_UNCLEAR',
                    createdAt: new Date('2026-04-22T08:00:00.000Z'),
                },
            ],
            actionLogs: [
                {
                    id: 'log_previous',
                    actionType: PROJECT_PENDING_DECISIONS_TRIGGERED,
                    createdAt: new Date('2026-04-22T09:00:00.000Z'),
                    actionPayload: {
                        fingerprint,
                        severity: 'SEVERE',
                    },
                },
            ],
        })

        const result = await evaluateProjectManagerInterventions({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'PROJECT_PANEL_LOAD',
            now: NOW,
        }, db)

        expect(result.created).toEqual([])
        expect(mocks.actionLogCreate).not.toHaveBeenCalled()
    })

    it('creates an overdue risk trigger only for tasks that exceed the configured threshold', async () => {
        const { db, mocks } = createInterventionDb({
            overdueTasks: [
                {
                    id: 'task_overdue',
                    title: '补齐验收用例',
                    priority: 'MEDIUM',
                    dueDate: new Date('2026-04-21T10:00:00.000Z'),
                },
                {
                    id: 'task_recent',
                    title: '同步接口字段',
                    priority: 'MEDIUM',
                    dueDate: new Date('2026-04-22T04:00:00.000Z'),
                },
                {
                    id: 'task_high_recent',
                    title: '修复支付重试异常',
                    priority: 'HIGH',
                    dueDate: new Date('2026-04-22T10:30:00.000Z'),
                },
            ],
        })

        const result = await evaluateProjectManagerInterventions({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'PROJECT_PANEL_LOAD',
            now: NOW,
        }, db)

        expect(result.created).toHaveLength(1)
        expect(result.created[0]).toEqual(expect.objectContaining({
            actionType: PROJECT_OVERDUE_RISK_TRIGGERED,
        }))
        expect(mocks.actionLogCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                actionType: PROJECT_OVERDUE_RISK_TRIGGERED,
                actionPayload: expect.objectContaining({
                    severity: 'NORMAL',
                    overdueTaskCount: 1,
                    overdueTaskIds: ['task_overdue'],
                }),
            }),
        }))
    })

    it('creates a blocked ai task trigger when ai-owned work is blocked', async () => {
        const { db, mocks } = createInterventionDb({
            blockedAiTasks: [
                {
                    id: 'task_ai_blocked',
                    title: '实现运行时重试',
                    assignedAiEmployeeId: 'employee_rd',
                    executionBlockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                },
            ],
        })

        const result = await evaluateProjectManagerInterventions({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'RUNTIME_BLOCKER_REPORTED',
            now: NOW,
        }, db)

        expect(result.created).toHaveLength(1)
        expect(result.created[0]).toEqual(expect.objectContaining({
            actionType: PROJECT_BLOCKED_AI_TASK_TRIGGERED,
        }))
        expect(mocks.actionLogCreate).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                actionType: PROJECT_BLOCKED_AI_TASK_TRIGGERED,
                actionPayload: expect.objectContaining({
                    triggerSource: 'RUNTIME_BLOCKER_REPORTED',
                    blockedAiTaskCount: 1,
                    blockedTaskIds: ['task_ai_blocked'],
                    employeeIds: ['employee_rd'],
                }),
            }),
        }))
    })
})
