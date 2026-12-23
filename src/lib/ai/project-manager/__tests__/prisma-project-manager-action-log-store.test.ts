import { beforeEach, describe, expect, it, vi } from 'vitest'

const findManyMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: {
        projectManagerActionLog: {
            findMany: findManyMock,
            create: createMock,
        },
    },
}))

import {
    createProjectManagerActionLog,
    listRecentProjectManagerActionLogs,
} from '../prisma-project-manager-action-log-store'

describe('prisma-project-manager-action-log-store', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('creates a structured project manager action log', async () => {
        createMock.mockResolvedValue({
            id: 'log_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: 'blueprint_1',
            proposalId: null,
            employeeId: 'employee_pm',
            actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
            actionStatus: 'COMPLETED',
            summary: '新增 1 个任务',
            actionPayload: {
                stats: {
                    tasks: {
                        created: 1,
                    },
                },
            },
            createdById: 'user_1',
            createdAt: new Date('2026-04-22T12:00:00.000Z'),
            updatedAt: new Date('2026-04-22T12:00:00.000Z'),
        })

        const record = await createProjectManagerActionLog({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: 'blueprint_1',
            employeeId: 'employee_pm',
            actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
            summary: '新增 1 个任务',
            actionPayload: {
                stats: {
                    tasks: {
                        created: 1,
                    },
                },
            },
            createdById: 'user_1',
        })

        expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                blueprintId: 'blueprint_1',
                employeeId: 'employee_pm',
                actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
                actionStatus: 'COMPLETED',
                summary: '新增 1 个任务',
                createdById: 'user_1',
            }),
        }))
        expect(record).toEqual(expect.objectContaining({
            id: 'log_1',
            actionType: 'PROJECT_STRUCTURE_SYNC_APPLIED',
            summary: '新增 1 个任务',
        }))
    })

    it('lists recent project manager action logs for a project', async () => {
        findManyMock.mockResolvedValue([
            {
                id: 'log_latest',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                blueprintId: null,
                proposalId: 'proposal_1',
                employeeId: 'employee_rd',
                actionType: 'AI_ENGINEERING_PROPOSAL_CONFIRMED',
                actionStatus: 'COMPLETED',
                summary: '确认 AI 研发提案',
                actionPayload: {
                    appliedTaskId: 'task_1',
                },
                createdById: 'user_1',
                createdAt: new Date('2026-04-22T12:05:00.000Z'),
                updatedAt: new Date('2026-04-22T12:05:00.000Z'),
            },
        ])

        const records = await listRecentProjectManagerActionLogs({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            limit: 5,
        })

        expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
            },
            take: 5,
        }))
        expect(records).toEqual([
            expect.objectContaining({
                id: 'log_latest',
                proposalId: 'proposal_1',
                actionType: 'AI_ENGINEERING_PROPOSAL_CONFIRMED',
            }),
        ])
    })
})
