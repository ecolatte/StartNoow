import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const recordTaskActivityMock = vi.hoisted(() => vi.fn())
const logProjectActivityMock = vi.hoisted(() => vi.fn())
const checkWorkspacePermissionMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const checkTaskPermissionMock = vi.hoisted(() => vi.fn())
const emitTaskCreatedMock = vi.hoisted(() => vi.fn())
const emitTaskUpdatedMock = vi.hoisted(() => vi.fn())
const emitTaskStatusChangedMock = vi.hoisted(() => vi.fn())
const emitTaskDeletedMock = vi.hoisted(() => vi.fn())
const emitTaskAssignedMock = vi.hoisted(() => vi.fn())
const trackTaskCreatedMock = vi.hoisted(() => vi.fn())
const trackTaskCompletedMock = vi.hoisted(() => vi.fn())
const trackTaskDeletedMock = vi.hoisted(() => vi.fn())
const getDailySchedulerMock = vi.hoisted(() => vi.fn())
const createMentionNotificationsMock = vi.hoisted(() => vi.fn())
const startTaskExecutionRunMock = vi.hoisted(() => vi.fn())
const refreshRhythmsForTasksMock = vi.hoisted(() => vi.fn())
const ensureActiveExecutionReadyTaskPacketMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
    task: {
        aggregate: vi.fn(),
        create: vi.fn(),
    },
    workspace: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
}))

const prismaMock = vi.hoisted(() => ({
    task: {
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
    },
    project: {
        findUnique: vi.fn(),
    },
    workspace: {
        findUnique: vi.fn(),
    },
    workspaceMember: {
        findUnique: vi.fn(),
    },
    aiEmployee: {
        findFirst: vi.fn(),
    },
    repository: {
        findFirst: vi.fn(),
    },
    notification: {
        create: vi.fn(),
    },
    $transaction: vi.fn(),
}))

vi.mock('@/auth', () => ({
    auth: authMock,
}))

vi.mock('next/cache', () => ({
    revalidatePath: revalidatePathMock,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

vi.mock('./../task-activity', () => ({
    recordTaskActivity: recordTaskActivityMock,
}))

vi.mock('./../project-activity', () => ({
    logProjectActivity: logProjectActivityMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
    checkWorkspacePermission: checkWorkspacePermissionMock,
    checkProjectPermission: checkProjectPermissionMock,
    checkTaskPermission: checkTaskPermissionMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskCreated: emitTaskCreatedMock,
    emitTaskUpdated: emitTaskUpdatedMock,
    emitTaskStatusChanged: emitTaskStatusChangedMock,
    emitTaskDeleted: emitTaskDeletedMock,
    emitTaskAssigned: emitTaskAssignedMock,
}))

vi.mock('@/lib/ai/intelligence', () => ({
    trackTaskCreated: trackTaskCreatedMock,
    trackTaskCompleted: trackTaskCompletedMock,
    trackTaskDeleted: trackTaskDeletedMock,
    getDailyScheduler: getDailySchedulerMock,
}))

vi.mock('@/lib/mention-notifications', () => ({
    createMentionNotifications: createMentionNotificationsMock,
}))

vi.mock('../task-runtime', () => ({
    startTaskExecutionRun: startTaskExecutionRunMock,
}))

vi.mock('@/lib/ai/runtime/execution-ready-task-packet-service', () => ({
    ensureActiveExecutionReadyTaskPacket: ensureActiveExecutionReadyTaskPacketMock,
}))

vi.mock('@/app/actions/rhythm', () => ({
    refreshRhythmsForTasks: refreshRhythmsForTasksMock,
}))

import { createTaskWithUserId } from '../task'

describe('task ai auto start', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        checkWorkspacePermissionMock.mockResolvedValue(true)
        checkProjectPermissionMock.mockResolvedValue(true)
        checkTaskPermissionMock.mockResolvedValue(true)
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'employee_1',
        })
        prismaMock.repository.findFirst.mockResolvedValue({
            id: 'repo_1',
        })
        prismaMock.$transaction.mockImplementation(async (callback: (tx: typeof txMock) => Promise<unknown>) => callback(txMock))
        txMock.task.aggregate.mockResolvedValue({
            _max: { number: 0 },
        })
        txMock.workspace.findUnique.mockResolvedValue({
            taskCounter: 0,
        })
        txMock.workspace.update.mockResolvedValue(undefined)
        txMock.task.create.mockImplementation(async ({ data }: {
            data: {
                title: string
                workspaceId: string
                projectId: string | null
                assigneeId: string | null
                assignedAiEmployeeId: string | null
                priority: string
                status: string
                startTime: Date | null
                endTime: Date | null
                dueDate: Date | null
            }
        }) => ({
            id: 'task_1',
            title: data.title,
            workspaceId: data.workspaceId,
            projectId: data.projectId,
            assigneeId: data.assigneeId,
            assignedAiEmployeeId: data.assignedAiEmployeeId,
            priority: data.priority,
            status: data.status,
            startTime: data.startTime,
            endTime: data.endTime,
            dueDate: data.dueDate,
            labels: [],
        }))
        recordTaskActivityMock.mockResolvedValue(undefined)
        emitTaskCreatedMock.mockResolvedValue(undefined)
        emitTaskUpdatedMock.mockResolvedValue(undefined)
        emitTaskStatusChangedMock.mockResolvedValue(undefined)
        emitTaskDeletedMock.mockResolvedValue(undefined)
        emitTaskAssignedMock.mockResolvedValue(undefined)
        getDailySchedulerMock.mockReturnValue({
            getSchedulingPreferences: vi.fn().mockResolvedValue({
                autoScheduleEnabled: false,
            }),
            scheduleTask: vi.fn(),
        })
        createMentionNotificationsMock.mockResolvedValue(undefined)
        startTaskExecutionRunMock.mockResolvedValue({
            success: true,
            run: {
                runId: 'run_1',
            },
        })
        ensureActiveExecutionReadyTaskPacketMock.mockResolvedValue({
            id: 'packet_1',
        })
        refreshRhythmsForTasksMock.mockResolvedValue(undefined)
    })

    it('seeds the execution packet and auto-starts ai execution when creating an ai-owned task by user id', async () => {
        const result = await createTaskWithUserId({
            workspaceId: 'workspace_1',
            title: '让 智能研发工程师接手实现',
            assigneeId: 'ai:employee_1',
            targetRepositoryId: 'repo_1',
            sourceProposalId: 'proposal_1',
            executionReadyTaskPacketSeed: {
                sourceProposalId: 'proposal_1',
                technicalGoal: '修复登录错误提示',
                acceptanceCriteria: ['登录错误提示清晰'],
                targetPaths: ['src/app/auth'],
            },
        }, 'user_1', 'Alan')

        expect(result).toEqual(
            expect.objectContaining({
                success: true,
                task: expect.objectContaining({
                    id: 'task_1',
                    assignedAiEmployeeId: 'employee_1',
                }),
                executionStart: expect.objectContaining({
                    success: true,
                    run: expect.objectContaining({
                        runId: 'run_1',
                    }),
                }),
            })
        )
        expect(txMock.task.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                assigneeId: null,
                assignedAiEmployeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
            }),
        }))
        expect(ensureActiveExecutionReadyTaskPacketMock).toHaveBeenCalledWith('task_1', {
            generationReason: 'AI_ENGINEERING_TASK_PROPOSAL_CONFIRMED',
            sourceProposalId: 'proposal_1',
            packetSeed: {
                sourceProposalId: 'proposal_1',
                technicalGoal: '修复登录错误提示',
                acceptanceCriteria: ['登录错误提示清晰'],
                targetPaths: ['src/app/auth'],
            },
        })
        expect(startTaskExecutionRunMock).toHaveBeenCalledWith('task_1', {
            actorUserId: 'user_1',
            actorName: 'Alan',
            triggerType: 'TASK_ASSIGNED',
            generationReason: 'TASK_ASSIGNED_AUTO_START',
            reason: 'TASK_ASSIGNED_AUTO_START',
        })
    })
})
