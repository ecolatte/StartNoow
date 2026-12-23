import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const checkTaskPermissionMock = vi.hoisted(() => vi.fn())
const checkProjectPermissionMock = vi.hoisted(() => vi.fn())
const checkWorkspacePermissionMock = vi.hoisted(() => vi.fn())
const createTaskExecutionRunMock = vi.hoisted(() => vi.fn())
const ensureActiveExecutionReadyTaskPacketMock = vi.hoisted(() => vi.fn())
const getActiveExecutionReadyTaskPacketSummaryMock = vi.hoisted(() => vi.fn())
const toExecutionReadyTaskPacketContextMock = vi.hoisted(() => vi.fn())
const listOpenTaskAskHumanRequestsMock = vi.hoisted(() => vi.fn())
const resolveAskHumanRequestMock = vi.hoisted(() => vi.fn())
const buildExecutionReadyTaskPacketUserInstructionMock = vi.hoisted(() => vi.fn())
const extractExecutionReadyTaskPacketBriefMock = vi.hoisted(() => vi.fn())
const resolveExecutionGoalFromTaskPacketMock = vi.hoisted(() => vi.fn())
const listWorkspaceLocalRuntimeWorkersMock = vi.hoisted(() => vi.fn())
const pauseWorkerMock = vi.hoisted(() => vi.fn())
const resumeWorkerMock = vi.hoisted(() => vi.fn())
const drainWorkerMock = vi.hoisted(() => vi.fn())
const recordTaskActivityMock = vi.hoisted(() => vi.fn())
const emitTaskCommentAddedMock = vi.hoisted(() => vi.fn())
const emitTaskUpdatedMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
    task: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
    },
    taskComment: {
        create: vi.fn(),
    },
    agentRun: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
    },
    agentRunArtifact: {
        findMany: vi.fn(),
    },
    runAttempt: {
        findFirst: vi.fn(),
    },
    runPreflightCheck: {
        findMany: vi.fn(),
    },
    runEventBatch: {
        findMany: vi.fn(),
    },
    executionThread: {
        findMany: vi.fn(),
    },
    project: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
    },
    projectRepositoryBinding: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
    },
    repositoryDocumentSyncBinding: {
        findMany: vi.fn(),
    },
    repository: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
    },
    aiEmployee: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    runtimeProfile: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
    },
    localAccessToken: {
        findMany: vi.fn(),
    },
    projectManagerActionLog: {
        findMany: vi.fn(),
    },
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

vi.mock('@/lib/permissions/permission', () => ({
    checkProjectPermission: checkProjectPermissionMock,
    checkTaskPermission: checkTaskPermissionMock,
    checkWorkspacePermission: checkWorkspacePermissionMock,
}))

vi.mock('@/lib/ai/runtime/execution-ready-task-packet-service', () => ({
    ensureActiveExecutionReadyTaskPacket: ensureActiveExecutionReadyTaskPacketMock,
    getActiveExecutionReadyTaskPacketSummary: getActiveExecutionReadyTaskPacketSummaryMock,
    toExecutionReadyTaskPacketContext: toExecutionReadyTaskPacketContextMock,
}))

vi.mock('@/lib/ai/runtime/ask-human-request-service', () => ({
    listOpenTaskAskHumanRequests: listOpenTaskAskHumanRequestsMock,
    resolveAskHumanRequest: resolveAskHumanRequestMock,
}))

vi.mock('@/lib/ai/runtime/execution-ready-task-packet-brief', () => ({
    buildExecutionReadyTaskPacketUserInstruction: buildExecutionReadyTaskPacketUserInstructionMock,
    extractExecutionReadyTaskPacketBrief: extractExecutionReadyTaskPacketBriefMock,
    resolveExecutionGoalFromTaskPacket: resolveExecutionGoalFromTaskPacketMock,
}))

vi.mock('@/lib/ai/runtime/local-runtime-worker-service', () => ({
    listWorkspaceLocalRuntimeWorkers: listWorkspaceLocalRuntimeWorkersMock,
}))

vi.mock('../task-activity', () => ({
    recordTaskActivity: recordTaskActivityMock,
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskCommentAdded: emitTaskCommentAddedMock,
    emitTaskUpdated: emitTaskUpdatedMock,
}))

vi.mock('@/lib/ai/runtime', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/ai/runtime')>()

    return {
        ...actual,
        createTaskExecutionRun: createTaskExecutionRunMock,
        pauseWorker: pauseWorkerMock,
        resumeWorker: resumeWorkerMock,
        drainWorker: drainWorkerMock,
    }
})

import {
    createWorkspaceAiEmployee,
    drainWorkspaceWorker,
    ensureWorkspaceCoreAiEmployees,
    getProjectExecutionOverview,
    getWorkspaceAiConfigurationOverview,
    getTaskExecutionRuntimeSummary,
    getWorkspaceExecutionOverview,
    getTaskExecutionConfigOptions,
    pauseWorkspaceWorker,
    resumeWorkspaceWorker,
    resolveTaskAskHumanRequest,
    startTaskExecutionRun,
    updateWorkspaceAiEmployee,
    updateWorkspaceAiEmployeeDefaultRuntimeProfile,
    updateWorkspaceAiEmployeeStatus,
    updateTaskExecutionConfig,
} from '../task-runtime'

describe('startTaskExecutionRun', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-18T12:00:00.000Z'))
        vi.clearAllMocks()
        prismaMock.runtimeProfile.findFirst.mockReset()

        authMock.mockResolvedValue({
            user: { id: 'user_1', name: 'Alan' },
        })

        checkTaskPermissionMock.mockResolvedValue(true)
        checkProjectPermissionMock.mockResolvedValue(true)
        checkWorkspacePermissionMock.mockResolvedValue(true)
        prismaMock.project.findUnique.mockResolvedValue(null)
        prismaMock.project.findFirst.mockResolvedValue(null)
        prismaMock.projectRepositoryBinding.findMany.mockResolvedValue([])
        prismaMock.projectRepositoryBinding.findFirst.mockResolvedValue(null)
        prismaMock.repositoryDocumentSyncBinding.findMany.mockResolvedValue([])
        prismaMock.repository.findMany.mockResolvedValue([])
        prismaMock.repository.findFirst.mockResolvedValue(null)
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'employee_1',
            defaultRuntimeProfileId: 'profile_default',
        })
        prismaMock.agentRun.findFirst.mockResolvedValue(null)
        prismaMock.agentRun.findMany.mockResolvedValue([])
        prismaMock.agentRunArtifact.findMany.mockResolvedValue([])
        prismaMock.runAttempt.findFirst.mockResolvedValue(null)
        prismaMock.runPreflightCheck.findMany.mockResolvedValue([])
        prismaMock.runEventBatch.findMany.mockResolvedValue([])
        prismaMock.executionThread.findMany.mockResolvedValue([])
        prismaMock.task.findFirst.mockResolvedValue(null)
        prismaMock.task.findMany.mockResolvedValue([])
        prismaMock.taskComment.create.mockResolvedValue({
            id: 'comment_1',
        })
        prismaMock.aiEmployee.findMany.mockResolvedValue([])
        prismaMock.aiEmployee.create.mockResolvedValue(null)
        prismaMock.aiEmployee.update.mockResolvedValue(null)
        prismaMock.runtimeProfile.findFirst.mockResolvedValue(null)
        prismaMock.localAccessToken.findMany.mockResolvedValue([])
        prismaMock.projectManagerActionLog.findMany.mockResolvedValue([])
        listWorkspaceLocalRuntimeWorkersMock.mockResolvedValue({
            summary: {
                totalWorkerCount: 0,
                onlineWorkerCount: 0,
                busyWorkerCount: 0,
                errorWorkerCount: 0,
                offlineWorkerCount: 0,
            },
            items: [],
        })
        ensureActiveExecutionReadyTaskPacketMock.mockResolvedValue({
            id: 'packet_1',
        })
        getActiveExecutionReadyTaskPacketSummaryMock.mockResolvedValue(null)
        toExecutionReadyTaskPacketContextMock.mockReturnValue({})
        listOpenTaskAskHumanRequestsMock.mockResolvedValue([])
        resolveAskHumanRequestMock.mockResolvedValue({
            id: 'ask_1',
            status: 'RESOLVED',
            resolvedAt: '2026-04-18T12:00:00.000Z',
        })
        recordTaskActivityMock.mockResolvedValue(null)
        emitTaskCommentAddedMock.mockResolvedValue(undefined)
        emitTaskUpdatedMock.mockResolvedValue(undefined)
        pauseWorkerMock.mockResolvedValue({
            workerId: 'worker_1',
            status: 'IDLE',
            controlState: 'PAUSED',
            effectiveAt: '2026-04-18T12:00:00.000Z',
            policyRevision: 2,
        })
        resumeWorkerMock.mockResolvedValue({
            workerId: 'worker_1',
            status: 'IDLE',
            controlState: 'RUNNING',
            effectiveAt: '2026-04-18T12:00:00.000Z',
            policyRevision: 3,
        })
        drainWorkerMock.mockResolvedValue({
            workerId: 'worker_1',
            status: 'BUSY',
            controlState: 'DRAINING',
            effectiveAt: '2026-04-18T12:00:00.000Z',
            policyRevision: 4,
        })
        createTaskExecutionRunMock.mockResolvedValue({
            runId: 'run_restarted',
            attemptId: 'attempt_restarted',
            attemptNo: 2,
            executionThreadId: 'thread_1',
            runtimeProfileId: 'profile_1',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-18T12:01:00.000Z',
        })
        extractExecutionReadyTaskPacketBriefMock.mockReturnValue(null)
        resolveExecutionGoalFromTaskPacketMock.mockImplementation((_, fallbackGoal: string) => fallbackGoal)
        buildExecutionReadyTaskPacketUserInstructionMock.mockReturnValue(null)
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('starts a runtime run from the configured ai employee and runtime profile', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_1',
            title: '修复 MCP pickup',
            description: '<p>先检查 lease，再补 route。</p>',
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: 'CONSERVATIVE',
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        createTaskExecutionRunMock.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            executionThreadId: 'thread_1',
            runtimeProfileId: 'profile_1',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-17T02:00:00.000Z',
        })

        const result = await startTaskExecutionRun('task_1')

        expect(checkTaskPermissionMock).toHaveBeenCalledWith(
            'user_1',
            expect.objectContaining({
                id: 'task_1',
            }),
            'UPDATE'
        )
        expect(createTaskExecutionRunMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            skillOwnerUserId: 'user_1',
            permissionPreset: 'CONSERVATIVE',
            triggerType: 'MANUAL_RESTART',
            goal: '修复 MCP pickup',
            userInstruction: '先检查 lease，再补 route。',
        })
        expect(revalidatePathMock).toHaveBeenCalledWith('/dashboard')
        expect(revalidatePathMock).toHaveBeenCalledWith('/projects/project_1')
        expect(result).toEqual({
            success: true,
            run: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                executionThreadId: 'thread_1',
                runtimeProfileId: 'profile_1',
                dispatchMode: 'USER_MANUAL_MCP',
                requiresPickupLease: true,
                runStatus: 'WAITING_LOCAL_PICKUP',
                attemptStatus: 'DISPATCHED',
                publishedAt: '2026-04-17T02:00:00.000Z',
            },
        })
    })

    it('supports explicit actor auto-start for ai-assigned tasks without relying on session auth', async () => {
        authMock.mockResolvedValue(null)
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_auto_start',
            title: '自动派发到 AI',
            description: '<p>创建后应自动进入待执行。</p>',
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: null,
            assignees: [],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: null,
            permissionPreset: 'RECOMMENDED',
        })
        createTaskExecutionRunMock.mockResolvedValue({
            runId: 'run_auto_start',
            attemptId: 'attempt_auto_start',
            attemptNo: 1,
            executionThreadId: 'thread_auto_start',
            runtimeProfileId: 'profile_default',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-18T12:02:00.000Z',
        })

        const result = await startTaskExecutionRun('task_auto_start', {
            actorUserId: 'user_system',
            actorName: '系统自动派发',
            triggerType: 'TASK_ASSIGNED',
            generationReason: 'TASK_ASSIGNED_AUTO_START',
            reason: 'TASK_ASSIGNED_AUTO_START',
        })

        expect(checkTaskPermissionMock).toHaveBeenCalledWith(
            'user_system',
            expect.objectContaining({
                id: 'task_auto_start',
            }),
            'UPDATE'
        )
        expect(createTaskExecutionRunMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_auto_start',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_default',
            skillOwnerUserId: 'user_system',
            permissionPreset: 'RECOMMENDED',
            triggerType: 'TASK_ASSIGNED',
            goal: '自动派发到 AI',
            userInstruction: '创建后应自动进入待执行。',
            reason: 'TASK_ASSIGNED_AUTO_START',
        })
        expect(result).toEqual({
            success: true,
            run: {
                runId: 'run_auto_start',
                attemptId: 'attempt_auto_start',
                attemptNo: 1,
                executionThreadId: 'thread_auto_start',
                runtimeProfileId: 'profile_default',
                dispatchMode: 'USER_MANUAL_MCP',
                requiresPickupLease: true,
                runStatus: 'WAITING_LOCAL_PICKUP',
                attemptStatus: 'DISPATCHED',
                publishedAt: '2026-04-18T12:02:00.000Z',
            },
        })
    })

    it('falls back to the ai employee default runtime profile when the task has no override', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_default',
            title: '继承员工默认配置',
            description: null,
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: null,
            permissionPreset: null,
        })
        createTaskExecutionRunMock.mockResolvedValue({
            runId: 'run_2',
            attemptId: 'attempt_2',
            attemptNo: 1,
            executionThreadId: 'thread_2',
            runtimeProfileId: 'profile_default',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-17T02:05:00.000Z',
        })

        const result = await startTaskExecutionRun('task_default')

        expect(createTaskExecutionRunMock).toHaveBeenCalledWith(
            expect.objectContaining({
                runtimeProfileId: 'profile_default',
                skillOwnerUserId: 'user_1',
                permissionPreset: null,
            })
        )
        expect(result.success).toBe(true)
    })

    it('rejects tasks without explicit ai employee or runtime profile bindings', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_2',
            title: '未配置执行器',
            description: null,
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: null,
            runtimeProfileOverrideId: null,
        })

        const result = await startTaskExecutionRun('task_2')

        expect(createTaskExecutionRunMock).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '任务未配置智能成员，无法启动执行',
        })
    })

    it('loads task execution config options with current selections and effective runtime profile', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_cfg',
            title: '配置任务',
            description: null,
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: null,
            permissionPreset: 'CONSERVATIVE',
        })
        prismaMock.aiEmployee.findMany.mockResolvedValue([
            {
                id: 'employee_1',
                code: 'dev',
                name: '开发员工',
                defaultRuntimeProfileId: 'profile_default',
            },
        ])
        prismaMock.runtimeProfile.findMany.mockResolvedValue([
            {
                id: 'profile_default',
                code: 'claude-local',
                name: 'Claude Local',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                permissionPreset: 'ALL_OPEN',
            },
        ])

        const result = await getTaskExecutionConfigOptions('task_cfg')

        expect(result).toEqual({
            success: true,
            currentConfig: {
                assignedAiEmployeeId: 'employee_1',
                runtimeProfileOverrideId: null,
                permissionPreset: 'CONSERVATIVE',
                effectiveRuntimeProfileId: 'profile_default',
                effectivePermissionPreset: 'CONSERVATIVE',
            },
            aiEmployees: [
                {
                    id: 'employee_1',
                    code: 'dev',
                    name: '开发员工',
                    defaultRuntimeProfileId: 'profile_default',
                },
            ],
            runtimeProfiles: [
                {
                    id: 'profile_default',
                    code: 'claude-local',
                    name: 'Claude Local',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    permissionPreset: 'ALL_OPEN',
                },
            ],
        })
    })

    it('loads workspace ai configuration overview with employee and runtime profile summaries', async () => {
        listWorkspaceLocalRuntimeWorkersMock.mockResolvedValue({
            summary: {
                totalWorkerCount: 2,
                onlineWorkerCount: 1,
                busyWorkerCount: 1,
                errorWorkerCount: 0,
                offlineWorkerCount: 1,
            },
            items: [
                {
                    workerId: 'worker_1',
                    employeeId: 'employee_1',
                    employeeName: '开发员工',
                    pickupSource: 'startnoow_runtime_mcp',
                    tool: 'codex',
                    clientId: 'alan-mac:1234',
                    clientVersion: 'startnoow-runtime-mcp/0.4.0',
                    skillVersion: null,
                    hostLabel: 'Alan-MacBook',
                    os: 'darwin',
                    status: 'BUSY',
                    effectiveStatus: 'BUSY',
                    summary: '正在执行研发任务',
                    currentRunId: 'run_1',
                    currentAttemptId: 'attempt_1',
                    lastHeartbeatAt: '2026-04-18T11:59:00.000Z',
                    lastSeenAt: '2026-04-18T11:59:00.000Z',
                    lastStartedAt: '2026-04-18T11:50:00.000Z',
                    lastStoppedAt: null,
                    policyRevision: 7,
                    controlState: 'RUNNING',
                    policyMode: 'MANUAL_PICKUP_ONLY',
                    pauseRequested: false,
                    drainRequested: false,
                    pauseReason: null,
                    pauseMode: null,
                    drainReason: null,
                    autoPickupEnabled: false,
                    maxConcurrentRuns: 1,
                    maxConcurrentRunsPerRepository: 1,
                    updatedAt: '2026-04-18T11:58:30.000Z',
                },
                {
                    workerId: 'worker_2',
                    employeeId: null,
                    employeeName: null,
                    pickupSource: 'startnoow_runtime_mcp',
                    tool: 'claude_code',
                    clientId: 'office-mac:5678',
                    clientVersion: 'startnoow-runtime-mcp/0.4.0',
                    skillVersion: null,
                    hostLabel: 'Office-Mac',
                    os: 'darwin',
                    status: 'STOPPED',
                    effectiveStatus: 'OFFLINE',
                    summary: 'Worker stopped.',
                    currentRunId: null,
                    currentAttemptId: null,
                    lastHeartbeatAt: '2026-04-18T09:00:00.000Z',
                    lastSeenAt: '2026-04-18T09:00:00.000Z',
                    lastStartedAt: '2026-04-18T08:30:00.000Z',
                    lastStoppedAt: '2026-04-18T09:00:00.000Z',
                    policyRevision: 9,
                    controlState: 'PAUSED',
                    policyMode: 'PAUSED',
                    pauseRequested: true,
                    drainRequested: false,
                    pauseReason: '等待人工确认',
                    pauseMode: 'NO_NEW_PICKUPS',
                    drainReason: null,
                    autoPickupEnabled: false,
                    maxConcurrentRuns: 1,
                    maxConcurrentRunsPerRepository: 1,
                    updatedAt: '2026-04-18T08:59:30.000Z',
                },
            ],
        })
        prismaMock.aiEmployee.findMany.mockResolvedValue([
            {
                id: 'employee_1',
                code: 'dev',
                name: '开发员工',
                roleTitle: '智能研发工程师',
                description: '负责研发交付',
                status: 'ACTIVE',
                defaultRuntimeProfileId: 'profile_1',
                maxConcurrency: 2,
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
            },
            {
                id: 'employee_2',
                code: 'ops',
                name: '运维员工',
                roleTitle: 'AI运维工程师',
                description: null,
                status: 'INACTIVE',
                defaultRuntimeProfileId: null,
                maxConcurrency: 1,
                updatedAt: new Date('2026-04-18T10:00:00.000Z'),
            },
        ])
        prismaMock.runtimeProfile.findMany.mockResolvedValue([
            {
                id: 'profile_1',
                code: 'local-dev',
                name: '本地开发',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CLAUDE_CODE',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
                permissionPreset: 'RECOMMENDED',
                updatedAt: new Date('2026-04-18T08:00:00.000Z'),
            },
            {
                id: 'profile_2',
                code: 'review',
                name: '代码审阅',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CODEX',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
                permissionPreset: 'CONSERVATIVE',
                updatedAt: new Date('2026-04-18T07:00:00.000Z'),
            },
        ])
        prismaMock.localAccessToken.findMany.mockResolvedValue([
            {
                id: 'token_1',
                status: 'ACTIVE',
                expiresAt: new Date('2026-04-20T12:00:00.000Z'),
            },
            {
                id: 'token_2',
                status: 'REVOKED',
                expiresAt: new Date('2026-04-30T12:00:00.000Z'),
            },
        ])

        const result = await getWorkspaceAiConfigurationOverview('workspace_1')

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'TASK', 'READ')
        expect(result).toEqual({
            success: true,
            summary: {
                activeEmployeeCount: 1,
                inactiveEmployeeCount: 1,
                activeRuntimeProfileCount: 2,
                manualMcpProfileCount: 2,
                employeesWithoutDefaultProfileCount: 0,
                activeLocalAccessTokenCount: 1,
                expiringLocalAccessTokenCount: 1,
                onlineWorkerCount: 1,
                busyWorkerCount: 1,
                errorWorkerCount: 0,
                offlineWorkerCount: 1,
            },
            aiEmployees: [
                {
                    id: 'employee_1',
                    code: 'dev',
                    name: '开发员工',
                    roleTitle: '智能研发工程师',
                    description: '负责研发交付',
                    status: 'ACTIVE',
                    isCore: false,
                    isDefaultRdEngineer: false,
                    maxConcurrency: 2,
                    defaultRuntimeProfileId: 'profile_1',
                    defaultRuntimeProfileName: '本地开发',
                    updatedAt: '2026-04-18T09:00:00.000Z',
                },
                {
                    id: 'employee_2',
                    code: 'ops',
                    name: '运维员工',
                    roleTitle: 'AI运维工程师',
                    description: null,
                    status: 'INACTIVE',
                    isCore: false,
                    isDefaultRdEngineer: false,
                    maxConcurrency: 1,
                    defaultRuntimeProfileId: null,
                    defaultRuntimeProfileName: null,
                    updatedAt: '2026-04-18T10:00:00.000Z',
                },
            ],
            runtimeProfiles: [
                {
                    id: 'profile_1',
                    code: 'local-dev',
                    name: '本地开发',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    readinessMode: 'LOCAL_MANUAL_CHECK',
                    permissionPreset: 'RECOMMENDED',
                    updatedAt: '2026-04-18T08:00:00.000Z',
                },
                {
                    id: 'profile_2',
                    code: 'review',
                    name: '代码审阅',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CODEX',
                    dispatchMode: 'USER_MANUAL_MCP',
                    readinessMode: 'LOCAL_MANUAL_CHECK',
                    permissionPreset: 'CONSERVATIVE',
                    updatedAt: '2026-04-18T07:00:00.000Z',
                },
            ],
            localRuntimeWorkers: [
                {
                    workerId: 'worker_1',
                    employeeId: 'employee_1',
                    employeeName: '开发员工',
                    pickupSource: 'startnoow_runtime_mcp',
                    tool: 'codex',
                    clientId: 'alan-mac:1234',
                    clientVersion: 'startnoow-runtime-mcp/0.4.0',
                    skillVersion: null,
                    hostLabel: 'Alan-MacBook',
                    os: 'darwin',
                    status: 'BUSY',
                    effectiveStatus: 'BUSY',
                    summary: '正在执行研发任务',
                    currentRunId: 'run_1',
                    currentAttemptId: 'attempt_1',
                    lastHeartbeatAt: '2026-04-18T11:59:00.000Z',
                    lastSeenAt: '2026-04-18T11:59:00.000Z',
                    lastStartedAt: '2026-04-18T11:50:00.000Z',
                    lastStoppedAt: null,
                    policyRevision: 7,
                    controlState: 'RUNNING',
                    policyMode: 'MANUAL_PICKUP_ONLY',
                    pauseRequested: false,
                    drainRequested: false,
                    pauseReason: null,
                    pauseMode: null,
                    drainReason: null,
                    autoPickupEnabled: false,
                    maxConcurrentRuns: 1,
                    maxConcurrentRunsPerRepository: 1,
                    updatedAt: '2026-04-18T11:58:30.000Z',
                },
                {
                    workerId: 'worker_2',
                    employeeId: null,
                    employeeName: null,
                    pickupSource: 'startnoow_runtime_mcp',
                    tool: 'claude_code',
                    clientId: 'office-mac:5678',
                    clientVersion: 'startnoow-runtime-mcp/0.4.0',
                    skillVersion: null,
                    hostLabel: 'Office-Mac',
                    os: 'darwin',
                    status: 'STOPPED',
                    effectiveStatus: 'OFFLINE',
                    summary: 'Worker stopped.',
                    currentRunId: null,
                    currentAttemptId: null,
                    lastHeartbeatAt: '2026-04-18T09:00:00.000Z',
                    lastSeenAt: '2026-04-18T09:00:00.000Z',
                    lastStartedAt: '2026-04-18T08:30:00.000Z',
                    lastStoppedAt: '2026-04-18T09:00:00.000Z',
                    policyRevision: 9,
                    controlState: 'PAUSED',
                    policyMode: 'PAUSED',
                    pauseRequested: true,
                    drainRequested: false,
                    pauseReason: '等待人工确认',
                    pauseMode: 'NO_NEW_PICKUPS',
                    drainReason: null,
                    autoPickupEnabled: false,
                    maxConcurrentRuns: 1,
                    maxConcurrentRunsPerRepository: 1,
                    updatedAt: '2026-04-18T08:59:30.000Z',
                },
            ],
        })
    })

    it('auto-binds the default rd engineer when only one execution profile exists', async () => {
        prismaMock.aiEmployee.findMany.mockResolvedValue([
            {
                id: 'employee_rd',
                code: 'ai-rd-engineer',
                name: '沈砚之',
                roleTitle: 'AI研发工程师',
                description: '负责研发交付',
                status: 'ACTIVE',
                defaultRuntimeProfileId: null,
                maxConcurrency: 1,
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
            },
        ])
        prismaMock.runtimeProfile.findMany.mockResolvedValue([
            {
                id: 'profile_1',
                code: 'local-dev',
                name: '本地开发',
                adapterType: 'LOCAL_CODING',
                localCodingDriver: 'CODEX',
                dispatchMode: 'USER_MANUAL_MCP',
                readinessMode: 'LOCAL_MANUAL_CHECK',
                permissionPreset: 'RECOMMENDED',
                updatedAt: new Date('2026-04-18T08:00:00.000Z'),
            },
        ])
        prismaMock.localAccessToken.findMany.mockResolvedValue([])

        const result = await getWorkspaceAiConfigurationOverview('workspace_1')

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(prismaMock.aiEmployee.update).toHaveBeenCalledWith({
            where: {
                id: 'employee_rd',
            },
            data: {
                defaultRuntimeProfileId: 'profile_1',
            },
        })
        expect(result.success).toBe(true)
        if (!result.success || !('summary' in result) || !('aiEmployees' in result)) {
            throw new Error('expected successful workspace ai configuration overview')
        }
        const summary = result.summary
        const aiEmployees = result.aiEmployees
        if (!summary || !aiEmployees) {
            throw new Error('expected workspace ai configuration details')
        }
        expect(summary.employeesWithoutDefaultProfileCount).toBe(0)
        expect(aiEmployees[0]).toMatchObject({
            id: 'employee_rd',
            isDefaultRdEngineer: true,
            defaultRuntimeProfileId: 'profile_1',
            defaultRuntimeProfileName: '本地开发',
        })
    })

    it('pauses a workspace worker with settings permission', async () => {
        const result = await pauseWorkspaceWorker('workspace_1', 'worker_1', {
            reason: '由 AI 设置页手动暂停',
            effectiveMode: 'NO_NEW_PICKUPS',
        })

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(pauseWorkerMock).toHaveBeenCalledWith('user_1', 'worker_1', {
            reason: '由 AI 设置页手动暂停',
            effectiveMode: 'NO_NEW_PICKUPS',
        })
        expect(result).toEqual({
            success: true,
            workerId: 'worker_1',
            controlState: 'PAUSED',
            policyRevision: 2,
            effectiveAt: '2026-04-18T12:00:00.000Z',
            message: 'Worker 已暂停',
        })
    })

    it('resumes a workspace worker with settings permission', async () => {
        const result = await resumeWorkspaceWorker('workspace_1', 'worker_1')

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(resumeWorkerMock).toHaveBeenCalledWith('user_1', 'worker_1')
        expect(result).toEqual({
            success: true,
            workerId: 'worker_1',
            controlState: 'RUNNING',
            policyRevision: 3,
            effectiveAt: '2026-04-18T12:00:00.000Z',
            message: 'Worker 已恢复运行',
        })
    })

    it('drains a workspace worker with settings permission', async () => {
        const result = await drainWorkspaceWorker('workspace_1', 'worker_1', {
            reason: '由 AI 设置页手动排空',
        })

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(drainWorkerMock).toHaveBeenCalledWith('user_1', 'worker_1', {
            reason: '由 AI 设置页手动排空',
        })
        expect(result).toEqual({
            success: true,
            workerId: 'worker_1',
            controlState: 'DRAINING',
            policyRevision: 4,
            effectiveAt: '2026-04-18T12:00:00.000Z',
            message: 'Worker 已进入排空状态',
        })
    })

    it('creates a custom workspace ai employee', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce(null)
        prismaMock.aiEmployee.create.mockResolvedValueOnce({
            id: 'employee_custom',
            workspaceId: 'workspace_1',
            code: 'qa-bot',
            name: 'Quinn - AI测试工程师',
            roleTitle: 'AI测试工程师',
            description: '负责测试设计与回归验证',
            persona: null,
            status: 'ACTIVE',
            defaultRuntimeProfileId: null,
            defaultPermissionPreset: null,
            maxConcurrency: 2,
        })

        const result = await createWorkspaceAiEmployee('workspace_1', {
            code: 'qa-bot',
            name: 'Quinn - AI测试工程师',
            roleTitle: 'AI测试工程师',
            description: '负责测试设计与回归验证',
            maxConcurrency: 2,
        })

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(prismaMock.aiEmployee.create).toHaveBeenCalledWith({
            data: {
                workspaceId: 'workspace_1',
                code: 'qa-bot',
                name: 'Quinn - AI测试工程师',
                roleTitle: 'AI测试工程师',
                description: '负责测试设计与回归验证',
                status: 'ACTIVE',
                maxConcurrency: 2,
                createdById: 'user_1',
            },
            select: expect.any(Object),
        })
        expect(result).toEqual({
            success: true,
            employee: {
                id: 'employee_custom',
                workspaceId: 'workspace_1',
                code: 'qa-bot',
                name: 'Quinn - AI测试工程师',
                roleTitle: 'AI测试工程师',
                description: '负责测试设计与回归验证',
                persona: null,
                status: 'ACTIVE',
                defaultRuntimeProfileId: null,
                defaultPermissionPreset: null,
                maxConcurrency: 2,
            },
            message: '智能成员已创建',
        })
    })

    it('creates missing default workspace ai employees for settings bootstrap', async () => {
        prismaMock.aiEmployee.findMany
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([
                {
                    id: 'employee_pm',
                    workspaceId: 'workspace_1',
                    code: 'ai-project-manager',
                    name: '陆行舟',
                    roleTitle: 'AI项目经理',
                    description: '负责项目规划、任务拆解、风险识别与研发任务交接的核心智能成员。',
                    persona: null,
                    status: 'ACTIVE',
                    defaultRuntimeProfileId: null,
                    defaultPermissionPreset: 'RECOMMENDED',
                    maxConcurrency: 1,
                },
                {
                    id: 'employee_rd',
                    workspaceId: 'workspace_1',
                    code: 'ai-rd-engineer',
                    name: '沈砚之',
                    roleTitle: 'AI研发工程师',
                    description: '负责技术方案、执行任务转译、本地执行协作与结果写回的核心智能成员。',
                    persona: null,
                    status: 'ACTIVE',
                    defaultRuntimeProfileId: null,
                    defaultPermissionPreset: 'RECOMMENDED',
                    maxConcurrency: 1,
                },
            ])

        const result = await ensureWorkspaceCoreAiEmployees('workspace_1')

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(prismaMock.aiEmployee.create).toHaveBeenCalledTimes(2)
        expect(prismaMock.aiEmployee.create).toHaveBeenNthCalledWith(1, {
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                code: 'ai-project-manager',
                name: '陆行舟',
                roleTitle: 'AI项目经理',
                maxConcurrency: 1,
                createdById: 'user_1',
            }),
        })
        expect(prismaMock.aiEmployee.create).toHaveBeenNthCalledWith(2, {
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                code: 'ai-rd-engineer',
                name: '沈砚之',
                roleTitle: 'AI研发工程师',
                maxConcurrency: 1,
                createdById: 'user_1',
            }),
        })
        expect(revalidatePathMock).toHaveBeenCalledWith('/dashboard')
        expect(result).toEqual({
            success: true,
            summary: {
                createdCount: 2,
                reactivatedCount: 0,
                unchangedCount: 0,
                updatedCount: 0,
            },
            message: '已补齐 2 名默认智能成员',
        })
    })

    it('returns unchanged bootstrap result when default workspace ai employees already exist', async () => {
        const existingEmployees = [
            {
                id: 'employee_pm',
                workspaceId: 'workspace_1',
                code: 'ai-project-manager',
                name: '陆行舟',
                roleTitle: 'AI项目经理',
                description: '负责项目规划、任务拆解、风险识别与研发任务交接的核心智能成员。',
                persona: null,
                status: 'ACTIVE',
                defaultRuntimeProfileId: null,
                defaultPermissionPreset: 'RECOMMENDED',
                maxConcurrency: 1,
            },
            {
                id: 'employee_rd',
                workspaceId: 'workspace_1',
                code: 'ai-rd-engineer',
                name: '沈砚之',
                roleTitle: 'AI研发工程师',
                description: '负责技术方案、执行任务转译、本地执行协作与结果写回的核心智能成员。',
                persona: null,
                status: 'ACTIVE',
                defaultRuntimeProfileId: null,
                defaultPermissionPreset: 'RECOMMENDED',
                maxConcurrency: 1,
            },
        ]

        prismaMock.aiEmployee.findMany.mockResolvedValue(existingEmployees)

        const result = await ensureWorkspaceCoreAiEmployees('workspace_1')

        expect(prismaMock.aiEmployee.create).not.toHaveBeenCalled()
        expect(prismaMock.aiEmployee.update).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: true,
            summary: {
                createdCount: 0,
                reactivatedCount: 0,
                unchangedCount: 2,
                updatedCount: 0,
            },
            message: '默认智能成员已经齐备',
        })
    })

    it('updates workspace ai employee profile fields', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_rd',
            code: 'ai-rd-engineer',
        })
        prismaMock.aiEmployee.update.mockResolvedValueOnce({
            id: 'employee_rd',
            workspaceId: 'workspace_1',
            code: 'ai-rd-engineer',
            name: 'David - AI全栈研发工程师',
            roleTitle: 'AI全栈研发工程师',
            description: '负责端到端研发交付',
            persona: null,
            status: 'ACTIVE',
            defaultRuntimeProfileId: 'profile_1',
            defaultPermissionPreset: 'RECOMMENDED',
            maxConcurrency: 3,
        })

        const result = await updateWorkspaceAiEmployee('workspace_1', 'employee_rd', {
            name: 'David - AI全栈研发工程师',
            roleTitle: 'AI全栈研发工程师',
            description: '负责端到端研发交付',
            maxConcurrency: 3,
        })

        expect(prismaMock.aiEmployee.update).toHaveBeenCalledWith({
            where: {
                id: 'employee_rd',
            },
            data: {
                name: 'David - AI全栈研发工程师',
                roleTitle: 'AI全栈研发工程师',
                description: '负责端到端研发交付',
                maxConcurrency: 3,
            },
            select: expect.any(Object),
        })
        expect(result).toEqual({
            success: true,
            employee: {
                id: 'employee_rd',
                workspaceId: 'workspace_1',
                code: 'ai-rd-engineer',
                name: 'David - AI全栈研发工程师',
                roleTitle: 'AI全栈研发工程师',
                description: '负责端到端研发交付',
                persona: null,
                status: 'ACTIVE',
                defaultRuntimeProfileId: 'profile_1',
                defaultPermissionPreset: 'RECOMMENDED',
                maxConcurrency: 3,
            },
            message: '智能成员资料已更新',
        })
    })

    it('blocks ai employee deactivation when open tasks are still assigned', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_rd',
            status: 'ACTIVE',
        })
        prismaMock.task.findFirst.mockResolvedValueOnce({
            id: 'task_open',
        })

        const result = await updateWorkspaceAiEmployeeStatus('workspace_1', 'employee_rd', 'INACTIVE')

        expect(prismaMock.aiEmployee.update).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '该智能成员仍有未完成任务，暂时不能停用',
        })
    })

    it('reactivates an ai employee after it was disabled', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_rd',
            status: 'INACTIVE',
        })

        const result = await updateWorkspaceAiEmployeeStatus('workspace_1', 'employee_rd', 'ACTIVE')

        expect(prismaMock.aiEmployee.update).toHaveBeenCalledWith({
            where: {
                id: 'employee_rd',
            },
            data: {
                status: 'ACTIVE',
            },
        })
        expect(result).toEqual({
            success: true,
            employeeId: 'employee_rd',
            status: 'ACTIVE',
            message: '智能成员已启用',
        })
    })

    it('updates the default runtime profile binding for a workspace ai employee', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_rd',
            code: 'ai-rd-engineer',
        })
        prismaMock.runtimeProfile.findFirst.mockResolvedValueOnce({
            id: 'profile_1',
        })

        const result = await updateWorkspaceAiEmployeeDefaultRuntimeProfile(
            'workspace_1',
            'employee_rd',
            'profile_1'
        )

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'SETTINGS', 'UPDATE')
        expect(prismaMock.runtimeProfile.findFirst).toHaveBeenCalledWith({
            where: {
                id: 'profile_1',
                workspaceId: 'workspace_1',
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                id: true,
            },
        })
        expect(prismaMock.aiEmployee.update).toHaveBeenCalledWith({
            where: {
                id: 'employee_rd',
            },
            data: {
                defaultRuntimeProfileId: 'profile_1',
            },
        })
        expect(result).toEqual({
            success: true,
            binding: {
                employeeId: 'employee_rd',
                defaultRuntimeProfileId: 'profile_1',
            },
            message: '已更新默认运行方式',
        })
    })

    it('rejects default runtime profile binding when the profile is not active', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_rd',
            code: 'ai-rd-engineer',
        })
        prismaMock.runtimeProfile.findFirst.mockResolvedValueOnce(null)

        const result = await updateWorkspaceAiEmployeeDefaultRuntimeProfile(
            'workspace_1',
            'employee_rd',
            'profile_missing'
        )

        expect(prismaMock.aiEmployee.update).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '所选默认运行方式不存在或不可用',
        })
    })

    it('rejects default runtime profile binding for non-rd employees', async () => {
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce({
            id: 'employee_pm',
            code: 'ai-project-manager',
        })

        const result = await updateWorkspaceAiEmployeeDefaultRuntimeProfile(
            'workspace_1',
            'employee_pm',
            'profile_1'
        )

        expect(prismaMock.runtimeProfile.findFirst).not.toHaveBeenCalled()
        expect(prismaMock.aiEmployee.update).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '只有智能研发工程师需要设置默认运行方式',
        })
    })

    it('returns a setup-friendly message when local access token table is missing', async () => {
        prismaMock.aiEmployee.findMany.mockResolvedValue([])
        prismaMock.runtimeProfile.findMany.mockResolvedValue([])
        prismaMock.localAccessToken.findMany.mockRejectedValue(
            new Error('The table `public.local_access_tokens` does not exist in the current database.')
        )

        const result = await getWorkspaceAiConfigurationOverview('workspace_1')

        expect(result).toEqual({
            success: false,
            message: '本地执行功能还没有完成初始化，请先完成系统更新后再试。',
        })
    })

    it('loads projected runtime summary from task and agent run projector state', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime',
            title: '实现任务详情页执行概况',
            description: null,
            status: 'IN_PROGRESS',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            lastRunId: 'run_current',
            executionSummary: '已提交交付，等待审阅',
            executionState: 'PENDING_REVIEW',
            executionBlockerCode: null,
            latestOutcomeStatus: 'PENDING_REVIEW',
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.agentRun.findFirst.mockResolvedValue({
            id: 'run_current',
            status: 'COMPLETED',
            currentStage: 'COMPLETED',
            currentAttemptId: 'attempt_2',
            currentAttemptNo: 2,
            blockerCode: null,
            blockerSummary: null,
            summary: '已提交交付，等待审阅',
            latestCompletionDecision: 'DONE',
            latestOutcomeStatus: 'PENDING_REVIEW',
            deliveryStatus: 'READY',
            createdAt: new Date('2026-04-18T08:00:00.000Z'),
            updatedAt: new Date('2026-04-18T08:30:00.000Z'),
            startedAt: new Date('2026-04-18T08:05:00.000Z'),
            finishedAt: new Date('2026-04-18T08:28:00.000Z'),
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_current',
                status: 'COMPLETED',
                currentStage: 'COMPLETED',
                currentAttemptId: 'attempt_2',
                currentAttemptNo: 2,
                blockerCode: null,
                blockerSummary: null,
                summary: '已提交交付，等待审阅',
                latestCompletionDecision: 'DONE',
                latestOutcomeStatus: 'PENDING_REVIEW',
                deliveryStatus: 'READY',
                createdAt: new Date('2026-04-18T08:00:00.000Z'),
                updatedAt: new Date('2026-04-18T08:30:00.000Z'),
                startedAt: new Date('2026-04-18T08:05:00.000Z'),
                finishedAt: new Date('2026-04-18T08:28:00.000Z'),
            },
            {
                id: 'run_previous',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_1',
                currentAttemptNo: 1,
                blockerCode: 'MISSING_REPO_ACCESS',
                blockerSummary: '仓库权限缺失',
                summary: '仓库权限缺失',
                latestCompletionDecision: 'BLOCKED',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T06:00:00.000Z'),
                updatedAt: new Date('2026-04-18T06:20:00.000Z'),
                startedAt: new Date('2026-04-18T06:05:00.000Z'),
                finishedAt: null,
            },
        ])
        prismaMock.agentRunArtifact.findMany.mockResolvedValue([
            {
                id: 'artifact_summary',
                runId: 'run_current',
                attemptId: 'attempt_2',
                type: 'RUN_SUMMARY',
                title: '交付总结',
                content: '已生成补丁并完成验证，等待人工审阅。',
                metadata: null,
                createdAt: new Date('2026-04-18T08:27:00.000Z'),
            },
            {
                id: 'artifact_branch',
                runId: 'run_current',
                attemptId: 'attempt_2',
                type: 'LOCAL_BRANCH',
                title: '本地分支',
                content: 'feature/runtime-freeze-ui',
                metadata: {
                    uri: 'https://example.com/branches/feature/runtime-freeze-ui',
                },
                createdAt: new Date('2026-04-18T08:26:00.000Z'),
            },
            {
                id: 'artifact_patch',
                runId: 'run_current',
                attemptId: 'attempt_2',
                type: 'PATCH_ARTIFACT',
                title: '补丁文件',
                content: 'diff --git a/... huge patch body omitted',
                metadata: {
                    uri: 'https://example.com/artifacts/run_current.patch',
                },
                createdAt: new Date('2026-04-18T08:25:00.000Z'),
            },
        ])
        prismaMock.runAttempt.findFirst.mockResolvedValue({
            id: 'attempt_2',
            runtimeSessionRef: 'runtime_session_attempt_2',
            hostExecutionRef: 'host_exec_2',
            localCodingDriver: 'CLAUDE_CODE',
            runtimeLogicalSessionId: 'logical_session_claude_2',
            runtimeSessionResumable: true,
            runtimeResumeTokenPresent: true,
        })
        prismaMock.runEventBatch.findMany.mockResolvedValue([
            {
                payload: {
                    events: [
                        {
                            type: 'SESSION_BOUND',
                            payload: {
                                logicalSessionId: 'logical_session_claude_2',
                                resumable: true,
                                resumeTokenPresent: true,
                            },
                        },
                    ],
                },
            },
        ])

        const result = await getTaskExecutionRuntimeSummary('task_runtime')

        expect(prismaMock.agentRun.findFirst).toHaveBeenCalledWith({
            where: {
                id: 'run_current',
                taskId: 'task_runtime',
                workspaceId: 'workspace_1',
            },
            select: expect.any(Object),
        })
        expect(prismaMock.agentRun.findMany).toHaveBeenCalledWith({
            where: {
                taskId: 'task_runtime',
                workspaceId: 'workspace_1',
            },
            orderBy: [{ createdAt: 'desc' }],
            take: 5,
            select: expect.any(Object),
        })
        expect(prismaMock.agentRunArtifact.findMany).toHaveBeenCalledWith({
            where: {
                runId: 'run_current',
            },
            orderBy: [{ createdAt: 'desc' }],
            take: 6,
            select: expect.any(Object),
        })
        expect(result).toEqual({
            success: true,
            summary: {
                taskProjection: {
                    lastRunId: 'run_current',
                    executionState: 'PENDING_REVIEW',
                    executionSummary: '已提交交付，等待审阅',
                    executionBlockerCode: null,
                    latestOutcomeStatus: 'PENDING_REVIEW',
                },
                activePacket: null,
                openAskHumanRequests: [],
                latestRecoveryAction: null,
                currentRun: {
                    id: 'run_current',
                    status: 'COMPLETED',
                    currentStage: 'COMPLETED',
                    currentAttemptId: 'attempt_2',
                    currentAttemptNo: 2,
                    blockerCode: null,
                    blockerSummary: null,
                    summary: '已提交交付，等待审阅',
                    latestCompletionDecision: 'DONE',
                    latestOutcomeStatus: 'PENDING_REVIEW',
                    runtimeSessionRef: 'runtime_session_attempt_2',
                    hostExecutionRef: 'host_exec_2',
                    runtimeEngine: 'CLAUDE_CODE',
                    logicalSessionId: 'logical_session_claude_2',
                    runtimeSessionResumable: true,
                    resumeTokenPresent: true,
                    deliveryStatus: 'READY',
                    createdAt: '2026-04-18T08:00:00.000Z',
                    updatedAt: '2026-04-18T08:30:00.000Z',
                    startedAt: '2026-04-18T08:05:00.000Z',
                    finishedAt: '2026-04-18T08:28:00.000Z',
                },
                recentRuns: [
                    {
                        id: 'run_current',
                        status: 'COMPLETED',
                        currentStage: 'COMPLETED',
                        currentAttemptNo: 2,
                        blockerCode: null,
                        blockerSummary: null,
                        summary: '已提交交付，等待审阅',
                        latestCompletionDecision: 'DONE',
                        latestOutcomeStatus: 'PENDING_REVIEW',
                        deliveryStatus: 'READY',
                        createdAt: '2026-04-18T08:00:00.000Z',
                        updatedAt: '2026-04-18T08:30:00.000Z',
                        startedAt: '2026-04-18T08:05:00.000Z',
                        finishedAt: '2026-04-18T08:28:00.000Z',
                    },
                    {
                        id: 'run_previous',
                        status: 'BLOCKED',
                        currentStage: 'BLOCKED',
                        currentAttemptNo: 1,
                        blockerCode: 'MISSING_REPO_ACCESS',
                        blockerSummary: '仓库权限缺失',
                        summary: '仓库权限缺失',
                        latestCompletionDecision: 'BLOCKED',
                        latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                        deliveryStatus: 'NONE',
                        createdAt: '2026-04-18T06:00:00.000Z',
                        updatedAt: '2026-04-18T06:20:00.000Z',
                        startedAt: '2026-04-18T06:05:00.000Z',
                        finishedAt: null,
                    },
                ],
                currentArtifacts: [
                    {
                        id: 'artifact_summary',
                        runId: 'run_current',
                        attemptId: 'attempt_2',
                        type: 'RUN_SUMMARY',
                        title: '交付总结',
                        uri: null,
                        inlineSummary: '已生成补丁并完成验证，等待人工审阅。',
                        createdAt: '2026-04-18T08:27:00.000Z',
                    },
                    {
                        id: 'artifact_branch',
                        runId: 'run_current',
                        attemptId: 'attempt_2',
                        type: 'LOCAL_BRANCH',
                        title: '本地分支',
                        uri: 'https://example.com/branches/feature/runtime-freeze-ui',
                        inlineSummary: 'feature/runtime-freeze-ui',
                        createdAt: '2026-04-18T08:26:00.000Z',
                    },
                    {
                        id: 'artifact_patch',
                        runId: 'run_current',
                        attemptId: 'attempt_2',
                        type: 'PATCH_ARTIFACT',
                        title: '补丁文件',
                        uri: 'https://example.com/artifacts/run_current.patch',
                        inlineSummary: null,
                        createdAt: '2026-04-18T08:25:00.000Z',
                    },
                ],
                blockerDetails: null,
                currentPreflightChecks: [],
                localExecutionRouting: null,
                effectivePermissionPreset: 'RECOMMENDED',
            },
        })
    })

    it('falls back to the most recent projected run when task.lastRunId is empty', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_latest',
            title: '等待本地 pickup',
            description: null,
            status: 'IN_PROGRESS',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            lastRunId: null,
            executionSummary: '等待你在本地开始执行',
            executionState: 'WAITING_LOCAL_PICKUP',
            executionBlockerCode: null,
            latestOutcomeStatus: null,
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_latest',
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptId: 'attempt_latest_1',
                currentAttemptNo: 1,
                blockerCode: null,
                blockerSummary: null,
                summary: '等待你在本地开始执行',
                latestCompletionDecision: null,
                latestOutcomeStatus: null,
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T09:00:00.000Z'),
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
                startedAt: null,
                finishedAt: null,
            },
        ])
        prismaMock.runAttempt.findFirst.mockResolvedValue({
            id: 'attempt_latest_1',
            runtimeSessionRef: null,
            hostExecutionRef: null,
            localCodingDriver: 'CODEX',
            runtimeLogicalSessionId: null,
            runtimeSessionResumable: null,
            runtimeResumeTokenPresent: null,
        })

        const result = await getTaskExecutionRuntimeSummary('task_runtime_latest')

        expect(prismaMock.agentRun.findFirst).not.toHaveBeenCalled()
        expect(prismaMock.agentRunArtifact.findMany).toHaveBeenCalledWith({
            where: {
                runId: 'run_latest',
            },
            orderBy: [{ createdAt: 'desc' }],
            take: 6,
            select: expect.any(Object),
        })
        expect(result).toEqual({
            success: true,
            summary: {
                taskProjection: {
                    lastRunId: null,
                    executionState: 'WAITING_LOCAL_PICKUP',
                    executionSummary: '等待你在本地开始执行',
                    executionBlockerCode: null,
                    latestOutcomeStatus: null,
                },
                activePacket: null,
                openAskHumanRequests: [],
                latestRecoveryAction: null,
                currentRun: {
                    id: 'run_latest',
                    status: 'WAITING_LOCAL_PICKUP',
                    currentStage: 'PICKUP',
                    currentAttemptId: 'attempt_latest_1',
                    currentAttemptNo: 1,
                    blockerCode: null,
                    blockerSummary: null,
                    summary: '等待你在本地开始执行',
                    latestCompletionDecision: null,
                    latestOutcomeStatus: null,
                    runtimeSessionRef: null,
                    hostExecutionRef: null,
                    runtimeEngine: 'CODEX',
                    logicalSessionId: null,
                    runtimeSessionResumable: null,
                    resumeTokenPresent: null,
                    deliveryStatus: 'NONE',
                    createdAt: '2026-04-18T09:00:00.000Z',
                    updatedAt: '2026-04-18T09:00:00.000Z',
                    startedAt: null,
                    finishedAt: null,
                },
                recentRuns: [
                    {
                        id: 'run_latest',
                        status: 'WAITING_LOCAL_PICKUP',
                        currentStage: 'PICKUP',
                        currentAttemptNo: 1,
                        blockerCode: null,
                        blockerSummary: null,
                        summary: '等待你在本地开始执行',
                        latestCompletionDecision: null,
                        latestOutcomeStatus: null,
                        deliveryStatus: 'NONE',
                        createdAt: '2026-04-18T09:00:00.000Z',
                        updatedAt: '2026-04-18T09:00:00.000Z',
                        startedAt: null,
                        finishedAt: null,
                    },
                ],
                currentArtifacts: [],
                blockerDetails: null,
                currentPreflightChecks: [],
                localExecutionRouting: null,
                effectivePermissionPreset: 'RECOMMENDED',
            },
        })
    })

    it('returns the latest project manager runtime recovery action for the task', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_recovery',
            title: '修复恢复动作展示',
            description: null,
            status: 'IN_PROGRESS',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: null,
            executionSummary: '项目经理已补充上下文并重试',
            executionState: 'WAITING_LOCAL_PICKUP',
            executionBlockerCode: null,
            latestOutcomeStatus: null,
            targetRepositoryId: null,
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.projectManagerActionLog.findMany.mockResolvedValue([
            {
                id: 'log_retry',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                blueprintId: null,
                proposalId: null,
                employeeId: 'employee_1',
                actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
                actionStatus: 'COMPLETED',
                summary: '已补充上下文并重新派发执行',
                actionPayload: {
                    taskId: 'task_runtime_recovery',
                    recoveryKind: 'NEED_MORE_WORK',
                    retryCount: 2,
                    maxRetryCount: 3,
                    blockerCode: 'TESTS_FAILED',
                    followUpRunId: 'run_followup',
                    followUpAttemptId: 'attempt_followup',
                },
                createdById: null,
                createdAt: new Date('2026-04-18T11:30:00.000Z'),
                updatedAt: new Date('2026-04-18T11:30:00.000Z'),
            },
        ])

        const result = await getTaskExecutionRuntimeSummary('task_runtime_recovery')

        expect(result).toEqual(
            expect.objectContaining({
                success: true,
                summary: expect.objectContaining({
                    latestRecoveryAction: {
                        actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
                        recoveryKind: 'NEED_MORE_WORK',
                        retryCount: 2,
                        maxRetryCount: 3,
                        summary: '已补充上下文并重新派发执行',
                        blockerCode: 'TESTS_FAILED',
                        askHumanRequestId: null,
                        followUpRunId: 'run_followup',
                        followUpAttemptId: 'attempt_followup',
                        createdAt: '2026-04-18T11:30:00.000Z',
                    },
                }),
            })
        )
        expect(prismaMock.projectManagerActionLog.findMany).toHaveBeenCalledWith({
            where: {
                workspaceId: 'workspace_1',
                projectId: 'project_1',
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 30,
            select: expect.any(Object),
        })
    })

    it('falls back to execution thread session summary when the current run has no current attempt', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_thread_fallback',
            title: '继续本地会话',
            description: null,
            status: 'IN_PROGRESS',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            lastRunId: 'run_thread_fallback',
            executionSummary: '存在可恢复会话，等待你在本地继续执行',
            executionState: 'WAITING_LOCAL_PICKUP',
            executionBlockerCode: null,
            latestOutcomeStatus: null,
        })
        prismaMock.agentRun.findFirst.mockResolvedValue({
            id: 'run_thread_fallback',
            status: 'WAITING_LOCAL_PICKUP',
            currentStage: 'PICKUP',
            currentAttemptId: null,
            currentAttemptNo: 2,
            blockerCode: null,
            blockerSummary: null,
            summary: '存在可恢复会话，等待你在本地继续执行',
            latestCompletionDecision: null,
            latestOutcomeStatus: null,
            deliveryStatus: 'NONE',
            createdAt: new Date('2026-04-18T09:30:00.000Z'),
            updatedAt: new Date('2026-04-18T09:32:00.000Z'),
            startedAt: new Date('2026-04-18T09:31:00.000Z'),
            finishedAt: null,
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_thread_fallback',
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptId: null,
                currentAttemptNo: 2,
                blockerCode: null,
                blockerSummary: null,
                summary: '存在可恢复会话，等待你在本地继续执行',
                latestCompletionDecision: null,
                latestOutcomeStatus: null,
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T09:30:00.000Z'),
                updatedAt: new Date('2026-04-18T09:32:00.000Z'),
                startedAt: new Date('2026-04-18T09:31:00.000Z'),
                finishedAt: null,
            },
        ])
        prismaMock.executionThread.findMany.mockResolvedValue([
            {
                taskId: 'task_runtime_thread_fallback',
                status: 'ACTIVE',
                lastRuntimeEngine: 'CODEX',
                lastRuntimeSessionRef: 'runtime_session_thread_2',
                lastRuntimeLogicalSessionId: 'logical_thread_2',
                lastRuntimeSessionResumable: true,
                lastRuntimeResumeTokenPresent: true,
                updatedAt: new Date('2026-04-18T09:33:00.000Z'),
            },
        ])

        const result = await getTaskExecutionRuntimeSummary('task_runtime_thread_fallback')

        expect(prismaMock.runAttempt.findFirst).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: true,
            summary: {
                taskProjection: {
                    lastRunId: 'run_thread_fallback',
                    executionState: 'WAITING_LOCAL_PICKUP',
                    executionSummary: '存在可恢复会话，等待你在本地继续执行',
                    executionBlockerCode: null,
                    latestOutcomeStatus: null,
                },
                activePacket: null,
                openAskHumanRequests: [],
                latestRecoveryAction: null,
                currentRun: {
                    id: 'run_thread_fallback',
                    status: 'WAITING_LOCAL_PICKUP',
                    currentStage: 'PICKUP',
                    currentAttemptId: null,
                    currentAttemptNo: 2,
                    blockerCode: null,
                    blockerSummary: null,
                    summary: '存在可恢复会话，等待你在本地继续执行',
                    latestCompletionDecision: null,
                    latestOutcomeStatus: null,
                    runtimeSessionRef: 'runtime_session_thread_2',
                    hostExecutionRef: null,
                    runtimeEngine: 'CODEX',
                    logicalSessionId: 'logical_thread_2',
                    runtimeSessionResumable: true,
                    resumeTokenPresent: true,
                    deliveryStatus: 'NONE',
                    createdAt: '2026-04-18T09:30:00.000Z',
                    updatedAt: '2026-04-18T09:32:00.000Z',
                    startedAt: '2026-04-18T09:31:00.000Z',
                    finishedAt: null,
                },
                recentRuns: [
                    {
                        id: 'run_thread_fallback',
                        status: 'WAITING_LOCAL_PICKUP',
                        currentStage: 'PICKUP',
                        currentAttemptNo: 2,
                        blockerCode: null,
                        blockerSummary: null,
                        summary: '存在可恢复会话，等待你在本地继续执行',
                        latestCompletionDecision: null,
                        latestOutcomeStatus: null,
                        deliveryStatus: 'NONE',
                        createdAt: '2026-04-18T09:30:00.000Z',
                        updatedAt: '2026-04-18T09:32:00.000Z',
                        startedAt: '2026-04-18T09:31:00.000Z',
                        finishedAt: null,
                    },
                ],
                currentArtifacts: [],
                blockerDetails: null,
                currentPreflightChecks: [],
                localExecutionRouting: null,
                effectivePermissionPreset: 'RECOMMENDED',
            },
        })
    })

    it('returns structured blocker details and current preflight failures for blocked runs', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_blocked',
            title: '修复本地凭证',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_blocked',
            permissionPreset: null,
            lastRunId: 'run_blocked_current',
            executionSummary: '当前机器缺少 Git 凭证',
            executionState: 'BLOCKED',
            executionBlockerCode: 'MISSING_GIT_CREDENTIAL',
            latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
        })
        prismaMock.agentRun.findFirst.mockResolvedValue({
            id: 'run_blocked_current',
            status: 'BLOCKED',
            currentStage: 'BLOCKED',
            currentAttemptId: 'attempt_blocked_3',
            currentAttemptNo: 3,
            blockerCode: 'MISSING_GIT_CREDENTIAL',
            blockerSummary: '当前机器缺少 Git 凭证',
            summary: '当前机器缺少 Git 凭证',
            latestCompletionDecision: 'BLOCKED',
            latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
            deliveryStatus: 'NONE',
            createdAt: new Date('2026-04-18T10:00:00.000Z'),
            updatedAt: new Date('2026-04-18T10:05:00.000Z'),
            startedAt: new Date('2026-04-18T10:01:00.000Z'),
            finishedAt: null,
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_blocked_current',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_blocked_3',
                currentAttemptNo: 3,
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                blockerSummary: '当前机器缺少 Git 凭证',
                summary: '当前机器缺少 Git 凭证',
                latestCompletionDecision: 'BLOCKED',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T10:00:00.000Z'),
                updatedAt: new Date('2026-04-18T10:05:00.000Z'),
                startedAt: new Date('2026-04-18T10:01:00.000Z'),
                finishedAt: null,
            },
        ])
        prismaMock.runAttempt.findFirst.mockResolvedValue({
            id: 'attempt_blocked_3',
            runtimeSessionRef: 'runtime_session_blocked_3',
            hostExecutionRef: 'host_exec_blocked_3',
            localCodingDriver: 'CODEX',
            runtimeLogicalSessionId: 'thread_blocked_3',
            runtimeSessionResumable: false,
            runtimeResumeTokenPresent: false,
        })
        prismaMock.runEventBatch.findMany.mockResolvedValue([
            {
                payload: {
                    events: [
                        {
                            type: 'SESSION_BOUND',
                            payload: {
                                logicalSessionId: 'thread_blocked_3',
                                resumable: false,
                                resumeTokenPresent: false,
                            },
                        },
                    ],
                },
            },
        ])
        prismaMock.runPreflightCheck.findMany.mockResolvedValue([
            {
                type: 'MISSING_GIT_CREDENTIAL',
                title: '缺少 Git 凭证',
                message: '当前机器缺少 Git 凭证',
                severity: 'ERROR',
                status: 'BLOCKED',
                requirementPayload: {
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    description: '当前机器缺少 Git 凭证',
                    recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                    severity: 'ERROR',
                },
            },
        ])
        prismaMock.runtimeProfile.findFirst.mockResolvedValue({
            permissionPreset: 'CONSERVATIVE',
        })

        const result = await getTaskExecutionRuntimeSummary('task_runtime_blocked')

        expect(result).toEqual({
            success: true,
            summary: {
                taskProjection: {
                    lastRunId: 'run_blocked_current',
                    executionState: 'BLOCKED',
                    executionSummary: '当前机器缺少 Git 凭证',
                    executionBlockerCode: 'MISSING_GIT_CREDENTIAL',
                    latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                },
                activePacket: null,
                openAskHumanRequests: [],
                latestRecoveryAction: null,
                currentRun: {
                    id: 'run_blocked_current',
                    status: 'BLOCKED',
                    currentStage: 'BLOCKED',
                    currentAttemptId: 'attempt_blocked_3',
                    currentAttemptNo: 3,
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    blockerSummary: '当前机器缺少 Git 凭证',
                    summary: '当前机器缺少 Git 凭证',
                    latestCompletionDecision: 'BLOCKED',
                    latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                    runtimeSessionRef: 'runtime_session_blocked_3',
                    hostExecutionRef: 'host_exec_blocked_3',
                    runtimeEngine: 'CODEX',
                    logicalSessionId: 'thread_blocked_3',
                    runtimeSessionResumable: false,
                    resumeTokenPresent: false,
                    deliveryStatus: 'NONE',
                    createdAt: '2026-04-18T10:00:00.000Z',
                    updatedAt: '2026-04-18T10:05:00.000Z',
                    startedAt: '2026-04-18T10:01:00.000Z',
                    finishedAt: null,
                },
                recentRuns: [
                    {
                        id: 'run_blocked_current',
                        status: 'BLOCKED',
                        currentStage: 'BLOCKED',
                        currentAttemptNo: 3,
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        blockerSummary: '当前机器缺少 Git 凭证',
                        summary: '当前机器缺少 Git 凭证',
                        latestCompletionDecision: 'BLOCKED',
                        latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                        deliveryStatus: 'NONE',
                        createdAt: '2026-04-18T10:00:00.000Z',
                        updatedAt: '2026-04-18T10:05:00.000Z',
                        startedAt: '2026-04-18T10:01:00.000Z',
                        finishedAt: null,
                    },
                ],
                currentArtifacts: [],
                blockerDetails: {
                    code: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    description: '当前机器缺少 Git 凭证',
                    recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                    severity: 'ERROR',
                },
                currentPreflightChecks: [
                    {
                        code: 'MISSING_GIT_CREDENTIAL',
                        title: '缺少 Git 凭证',
                        message: '当前机器缺少 Git 凭证',
                        status: 'BLOCKED',
                        severity: 'ERROR',
                        description: '当前机器缺少 Git 凭证',
                        recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                    },
                ],
                localExecutionRouting: null,
                effectivePermissionPreset: 'CONSERVATIVE',
            },
        })
    })

    it('includes local execution routing details from repository bindings and blocker facts', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_routing',
            title: '修复 MCP 本地路由',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_route',
            permissionPreset: null,
            lastRunId: 'run_route_current',
            executionSummary: '本地目录不存在',
            executionState: 'BLOCKED',
            executionBlockerCode: 'LOCAL_EXECUTION_NOT_READY',
            latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
            targetRepositoryId: 'repo_1',
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.project.findFirst.mockResolvedValue({
            id: 'project_1',
            name: 'Web Console',
        })
        prismaMock.repository.findFirst.mockResolvedValue({
            id: 'repo_1',
            name: 'startnoow-web',
            repositoryPathHint: 'apps/web',
        })
        prismaMock.projectRepositoryBinding.findFirst.mockResolvedValue({
            workingDirectoryHint: 'apps/web/runtime-kernel',
        })
        prismaMock.agentRun.findFirst.mockResolvedValue({
            id: 'run_route_current',
            status: 'BLOCKED',
            currentStage: 'BLOCKED',
            currentAttemptId: 'attempt_route_1',
            currentAttemptNo: 1,
            blockerCode: 'LOCAL_EXECUTION_NOT_READY',
            blockerSummary: '本地目录不存在',
            summary: '本地目录不存在',
            latestCompletionDecision: 'BLOCKED',
            latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
            deliveryStatus: 'NONE',
            createdAt: new Date('2026-04-18T12:00:00.000Z'),
            updatedAt: new Date('2026-04-18T12:05:00.000Z'),
            startedAt: new Date('2026-04-18T12:01:00.000Z'),
            finishedAt: null,
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_route_current',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_route_1',
                currentAttemptNo: 1,
                blockerCode: 'LOCAL_EXECUTION_NOT_READY',
                blockerSummary: '本地目录不存在',
                summary: '本地目录不存在',
                latestCompletionDecision: 'BLOCKED',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T12:00:00.000Z'),
                updatedAt: new Date('2026-04-18T12:05:00.000Z'),
                startedAt: new Date('2026-04-18T12:01:00.000Z'),
                finishedAt: null,
            },
        ])
        prismaMock.runAttempt.findFirst.mockResolvedValue({
            id: 'attempt_route_1',
            runtimeSessionRef: 'runtime_session_route_1',
            hostExecutionRef: 'host_exec_route_1',
            localCodingDriver: 'CODEX',
        })
        prismaMock.runEventBatch.findMany.mockResolvedValue([
            {
                payload: {
                    events: [
                        {
                            type: 'SESSION_BOUND',
                            payload: {
                                logicalSessionId: 'logical_route_1',
                                resumable: false,
                                resumeTokenPresent: false,
                            },
                        },
                        {
                            type: 'BLOCKER_REPORTED',
                            summary: 'Local working directory is unavailable: /home/demo/code/apps/web/runtime-kernel',
                            payload: {
                                blockerCode: 'LOCAL_EXECUTION_NOT_READY',
                                summary: 'Local working directory is unavailable: /home/demo/code/apps/web/runtime-kernel',
                                details: {
                                    resolvedCwd: '/home/demo/code/apps/web/runtime-kernel',
                                    projectId: 'project_1',
                                    projectName: 'Web Console',
                                    repositoryId: 'repo_1',
                                    repositoryName: 'startnoow-web',
                                    repositoryPathHint: 'apps/web',
                                    workingDirectoryHint: 'apps/web/runtime-kernel',
                                },
                            },
                        },
                    ],
                },
            },
        ])
        prismaMock.runPreflightCheck.findMany.mockResolvedValue([
            {
                type: 'LOCAL_EXECUTION_NOT_READY',
                title: '本地执行目录未就绪',
                message: 'Resolved local working directory does not exist: /home/demo/code/apps/web/runtime-kernel',
                severity: 'ERROR',
                status: 'BLOCKED',
                requirementPayload: {
                    blockerCode: 'LOCAL_EXECUTION_NOT_READY',
                    title: '本地执行目录未就绪',
                    description: '当前任务对应的本地执行目录不存在或不可访问。',
                    recommendedAction: '检查本地项目映射与工作目录提示后重试。',
                    severity: 'ERROR',
                },
            },
        ])
        prismaMock.runtimeProfile.findFirst.mockResolvedValue({
            permissionPreset: 'CONSERVATIVE',
        })

        const result = await getTaskExecutionRuntimeSummary('task_runtime_routing')

        expect(result).toEqual(
            expect.objectContaining({
                success: true,
                summary: expect.objectContaining({
                    localExecutionRouting: {
                        projectId: 'project_1',
                        projectName: 'Web Console',
                        repositoryId: 'repo_1',
                        repositoryName: 'startnoow-web',
                        repositoryPathHint: 'apps/web',
                        workingDirectoryHint: 'apps/web/runtime-kernel',
                        resolvedCwd: '/home/demo/code/apps/web/runtime-kernel',
                    },
                }),
            })
        )
    })

    it('includes open ask human requests in the runtime summary', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_runtime_ask',
            title: '等待用户确认',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: 'run_ask',
            executionSummary: '需要确认目标仓库',
            executionState: 'BLOCKED',
            executionBlockerCode: 'TARGET_REPOSITORY_UNCLEAR',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
        })
        prismaMock.agentRun.findFirst.mockResolvedValue({
            id: 'run_ask',
            status: 'BLOCKED',
            currentStage: 'BLOCKED',
            currentAttemptNo: 1,
            blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
            blockerSummary: '需要确认目标仓库',
            summary: '需要确认目标仓库',
            latestCompletionDecision: 'BLOCKED',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
            deliveryStatus: 'NONE',
            createdAt: new Date('2026-04-18T11:00:00.000Z'),
            updatedAt: new Date('2026-04-18T11:05:00.000Z'),
            startedAt: new Date('2026-04-18T11:01:00.000Z'),
            finishedAt: null,
        })
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_ask',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptNo: 1,
                blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                blockerSummary: '需要确认目标仓库',
                summary: '需要确认目标仓库',
                latestCompletionDecision: 'BLOCKED',
                latestOutcomeStatus: 'BLOCKED_USER_INPUT',
                deliveryStatus: 'NONE',
                createdAt: new Date('2026-04-18T11:00:00.000Z'),
                updatedAt: new Date('2026-04-18T11:05:00.000Z'),
                startedAt: new Date('2026-04-18T11:01:00.000Z'),
                finishedAt: null,
            },
        ])
        listOpenTaskAskHumanRequestsMock.mockResolvedValue([
            {
                id: 'ask_1',
                taskId: 'task_runtime_ask',
                runId: 'run_ask',
                attemptId: 'attempt_1',
                type: 'SCOPE_CONFIRMATION',
                status: 'OPEN',
                title: '确认目标仓库',
                question: '当前任务应在哪个仓库执行？',
                contextSummary: '当前工作区存在多个候选仓库。',
                impactSummary: '未确认仓库前无法继续执行。',
                blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                options: [],
                recommendedOptionValue: null,
                createdAt: '2026-04-18T11:06:00.000Z',
                updatedAt: '2026-04-18T11:06:00.000Z',
            },
        ])

        const result = await getTaskExecutionRuntimeSummary('task_runtime_ask')

        expect(result).toEqual(
            expect.objectContaining({
                success: true,
                summary: expect.objectContaining({
                    openAskHumanRequests: [
                        expect.objectContaining({
                            id: 'ask_1',
                            title: '确认目标仓库',
                            blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                        }),
                    ],
                }),
            })
        )
    })

    it('resolves an ask human request and writes the answer back as a task comment', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_ask_resolve',
            title: '确认部署范围',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: 'run_ask_resolve',
            executionSummary: '等待确认',
            executionState: 'BLOCKED',
            executionBlockerCode: 'SCOPE_CONFIRMATION',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })

        const result = await resolveTaskAskHumanRequest('task_ask_resolve', 'ask_1', {
            response: '请在 startnoow-web 仓库处理，并只修改登录相关模块。',
            selectedOptionValue: 'startnoow-web',
        })

        expect(resolveAskHumanRequestMock).toHaveBeenCalledWith({
            requestId: 'ask_1',
            taskId: 'task_ask_resolve',
            resolvedByUserId: 'user_1',
            response: '请在 startnoow-web 仓库处理，并只修改登录相关模块。',
            selectedOptionValue: 'startnoow-web',
        })
        expect(prismaMock.taskComment.create).toHaveBeenCalledWith({
            data: {
                taskId: 'task_ask_resolve',
                authorId: 'user_1',
                content: '已回答 Ask Human 请求。\n选择：startnoow-web\n请在 startnoow-web 仓库处理，并只修改登录相关模块。',
            },
        })
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(
            1,
            'task_ask_resolve',
            ACTIVITY_ACTIONS.ASK_HUMAN_RESOLVED
        )
        expect(ensureActiveExecutionReadyTaskPacketMock).toHaveBeenCalledWith('task_ask_resolve', {
            generationReason: 'ASK_HUMAN_RESOLVED',
        })
        expect(createTaskExecutionRunMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_ask_resolve',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            skillOwnerUserId: 'user_1',
            permissionPreset: null,
            triggerType: 'TASK_COMMENT',
            requestId: 'ask_1',
            goal: '确认部署范围',
            userInstruction: undefined,
            reason: 'ASK_HUMAN_RESOLVED',
        })
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(
            2,
            'task_ask_resolve',
            ACTIVITY_ACTIONS.AI_EXECUTION_RESTARTED
        )
        expect(emitTaskCommentAddedMock).toHaveBeenCalledWith(
            'task_ask_resolve',
            'comment_1',
            'project_1',
            'user_1',
            'Alan'
        )
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_ask_resolve',
            'project_1',
            'workspace_1',
            'user_1',
            'Alan',
            ['askHumanResolved', 'aiExecutionRestarted']
        )
        expect(result).toEqual({
            success: true,
            resolved: {
                id: 'ask_1',
                status: 'RESOLVED',
                resolvedAt: '2026-04-18T12:00:00.000Z',
            },
            restartedRun: {
                runId: 'run_restarted',
                attemptId: 'attempt_restarted',
                attemptNo: 2,
                executionThreadId: 'thread_1',
                runtimeProfileId: 'profile_1',
                dispatchMode: 'USER_MANUAL_MCP',
                requiresPickupLease: true,
                runStatus: 'WAITING_LOCAL_PICKUP',
                attemptStatus: 'DISPATCHED',
                publishedAt: '2026-04-18T12:01:00.000Z',
            },
            remainingOpenAskHumanCount: 0,
            notice: '已提交 Ask Human 答复，任务已重新进入待执行。',
        })
    })

    it('keeps waiting when other ask human requests are still open', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_ask_pending',
            title: '继续等待更多确认',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: 'run_ask_pending',
            executionSummary: '等待确认',
            executionState: 'BLOCKED',
            executionBlockerCode: 'MISSING_INFORMATION',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
        })
        listOpenTaskAskHumanRequestsMock.mockResolvedValue([
            {
                id: 'ask_2',
                taskId: 'task_ask_pending',
                runId: 'run_ask_pending',
                attemptId: 'attempt_1',
                type: 'DECISION_REQUIRED',
                status: 'OPEN',
                title: '确认另一个问题',
                question: '还需要再确认一次',
                contextSummary: null,
                impactSummary: null,
                blockerCode: 'MISSING_INFORMATION',
                options: [],
                recommendedOptionValue: null,
                createdAt: '2026-04-18T12:01:00.000Z',
                updatedAt: '2026-04-18T12:01:00.000Z',
            },
        ])

        const result = await resolveTaskAskHumanRequest('task_ask_pending', 'ask_1', {
            response: '先确认第一部分。',
            selectedOptionValue: null,
        })

        expect(createTaskExecutionRunMock).not.toHaveBeenCalled()
        expect(recordTaskActivityMock).toHaveBeenCalledTimes(1)
        expect(recordTaskActivityMock).toHaveBeenCalledWith(
            'task_ask_pending',
            ACTIVITY_ACTIONS.ASK_HUMAN_RESOLVED
        )
        expect(ensureActiveExecutionReadyTaskPacketMock).toHaveBeenCalledWith('task_ask_pending', {
            generationReason: 'ASK_HUMAN_RESOLVED',
        })
        expect(emitTaskCommentAddedMock).not.toHaveBeenCalled()
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_ask_pending',
            null,
            'workspace_1',
            'user_1',
            'Alan',
            ['askHumanResolved']
        )
        expect(result).toEqual({
            success: true,
            resolved: {
                id: 'ask_1',
                status: 'RESOLVED',
                resolvedAt: '2026-04-18T12:00:00.000Z',
            },
            restartedRun: null,
            remainingOpenAskHumanCount: 1,
            notice: '已提交 Ask Human 答复，仍有 1 个待确认项。',
        })
    })

    it('rejects empty ask human submissions without calling the resolver', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_ask_empty',
            title: '等待用户补充',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: 'run_ask_empty',
            executionSummary: '等待确认',
            executionState: 'BLOCKED',
            executionBlockerCode: 'MISSING_INFORMATION',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
        })

        const result = await resolveTaskAskHumanRequest('task_ask_empty', 'ask_empty', {
            response: '   ',
            selectedOptionValue: null,
        })

        expect(resolveAskHumanRequestMock).not.toHaveBeenCalled()
        expect(prismaMock.taskComment.create).not.toHaveBeenCalled()
        expect(ensureActiveExecutionReadyTaskPacketMock).not.toHaveBeenCalled()
        expect(createTaskExecutionRunMock).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '请先输入答复或选择一个建议选项',
        })
    })

    it('records restart failure when ask human is resolved but execution cannot be re-dispatched', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_ask_restart_failed',
            title: '重新派发失败',
            description: null,
            status: 'BLOCKED',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
            permissionPreset: null,
            lastRunId: 'run_ask_restart_failed',
            executionSummary: '等待确认',
            executionState: 'BLOCKED',
            executionBlockerCode: 'MISSING_INFORMATION',
            latestOutcomeStatus: 'BLOCKED_USER_INPUT',
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValueOnce(null)

        const result = await resolveTaskAskHumanRequest('task_ask_restart_failed', 'ask_1', {
            response: '范围已经明确，请继续。',
            selectedOptionValue: null,
        })

        expect(createTaskExecutionRunMock).not.toHaveBeenCalled()
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(
            1,
            'task_ask_restart_failed',
            ACTIVITY_ACTIONS.ASK_HUMAN_RESOLVED
        )
        expect(recordTaskActivityMock).toHaveBeenNthCalledWith(
            2,
            'task_ask_restart_failed',
            ACTIVITY_ACTIONS.AI_EXECUTION_RESTART_FAILED,
            undefined,
            null,
            '任务关联的智能成员不存在或不可用'
        )
        expect(emitTaskCommentAddedMock).toHaveBeenCalledWith(
            'task_ask_restart_failed',
            'comment_1',
            'project_1',
            'user_1',
            'Alan'
        )
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_ask_restart_failed',
            'project_1',
            'workspace_1',
            'user_1',
            'Alan',
            ['askHumanResolved', 'aiExecutionRestartFailed']
        )
        expect(result).toEqual({
            success: true,
            resolved: {
                id: 'ask_1',
                status: 'RESOLVED',
                resolvedAt: '2026-04-18T12:00:00.000Z',
            },
            restartedRun: null,
            remainingOpenAskHumanCount: 0,
            notice: '已提交 Ask Human 答复，但未自动重新派发：任务关联的智能成员不存在或不可用',
        })
    })

    it('loads workspace execution overview from task and latest run projector state', async () => {
        prismaMock.task.findMany.mockResolvedValue([
            {
                id: 'task_waiting',
                title: '等待本地执行',
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
                projectId: 'project_1',
                project: {
                    id: 'project_1',
                    name: 'Runtime',
                    color: '#111827',
                },
                assignedAiEmployeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
                executionState: 'WAITING_LOCAL_PICKUP',
                executionSummary: '等待你在本地开始执行',
                executionBlockerCode: null,
                latestOutcomeStatus: null,
                lastRunId: 'run_waiting',
            },
            {
                id: 'task_blocked',
                title: '仓库权限修复',
                updatedAt: new Date('2026-04-18T08:00:00.000Z'),
                projectId: null,
                project: null,
                assignedAiEmployeeId: 'employee_2',
                targetRepositoryId: 'repo_2',
                executionState: 'BLOCKED',
                executionSummary: '仓库权限缺失',
                executionBlockerCode: 'MISSING_REPO_ACCESS',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                lastRunId: 'run_blocked',
            },
            {
                id: 'task_review',
                title: '等待审阅',
                updatedAt: new Date('2026-04-18T07:00:00.000Z'),
                projectId: 'project_2',
                project: {
                    id: 'project_2',
                    name: 'MCP',
                    color: '#2563EB',
                },
                assignedAiEmployeeId: 'employee_1',
                targetRepositoryId: null,
                executionState: 'PENDING_REVIEW',
                executionSummary: '已提交交付，等待审阅',
                executionBlockerCode: null,
                latestOutcomeStatus: 'PENDING_REVIEW',
                lastRunId: 'run_review',
            },
            {
                id: 'task_canceled',
                title: '取消执行',
                updatedAt: new Date('2026-04-18T06:00:00.000Z'),
                projectId: null,
                project: null,
                assignedAiEmployeeId: null,
                targetRepositoryId: null,
                executionState: null,
                executionSummary: null,
                executionBlockerCode: null,
                latestOutcomeStatus: null,
                lastRunId: 'run_canceled',
            },
        ])
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_waiting',
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptNo: 1,
                summary: '等待你在本地开始执行',
                blockerSummary: null,
                latestOutcomeStatus: null,
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
                finishedAt: null,
            },
            {
                id: 'run_blocked',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptNo: 1,
                summary: '仓库权限缺失',
                blockerSummary: '仓库权限缺失',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                updatedAt: new Date('2026-04-18T08:10:00.000Z'),
                finishedAt: null,
            },
            {
                id: 'run_review',
                status: 'COMPLETED',
                currentStage: 'COMPLETED',
                currentAttemptNo: 2,
                summary: '已提交交付，等待审阅',
                blockerSummary: null,
                latestOutcomeStatus: 'PENDING_REVIEW',
                updatedAt: new Date('2026-04-18T07:15:00.000Z'),
                finishedAt: new Date('2026-04-18T07:10:00.000Z'),
            },
            {
                id: 'run_canceled',
                status: 'CANCELED',
                currentStage: null,
                currentAttemptNo: 1,
                summary: '执行已取消',
                blockerSummary: null,
                latestOutcomeStatus: null,
                updatedAt: new Date('2026-04-18T06:10:00.000Z'),
                finishedAt: null,
            },
        ])
        prismaMock.aiEmployee.findMany.mockResolvedValue([
            { id: 'employee_1', name: '开发员工', code: 'dev' },
            { id: 'employee_2', name: '运维员工', code: 'ops' },
        ])
        prismaMock.repository.findMany.mockResolvedValue([
            { id: 'repo_1', name: 'startnoow-web', provider: 'github' },
            { id: 'repo_2', name: 'infra', provider: 'gitlab' },
        ])
        prismaMock.executionThread.findMany.mockResolvedValue([
            {
                taskId: 'task_waiting',
                status: 'ACTIVE',
                lastRuntimeEngine: 'CODEX',
                lastRuntimeSessionRef: 'runtime_session_waiting_1',
                lastRuntimeLogicalSessionId: 'logical_session_waiting_1',
                lastRuntimeSessionResumable: true,
                lastRuntimeResumeTokenPresent: true,
                updatedAt: new Date('2026-04-18T09:01:00.000Z'),
            },
            {
                taskId: 'task_blocked',
                status: 'ACTIVE',
                lastRuntimeEngine: 'CLAUDE_CODE',
                lastRuntimeSessionRef: 'runtime_session_blocked_1',
                lastRuntimeLogicalSessionId: 'logical_session_blocked_1',
                lastRuntimeSessionResumable: false,
                lastRuntimeResumeTokenPresent: false,
                updatedAt: new Date('2026-04-18T08:11:00.000Z'),
            },
        ])

        const result = await getWorkspaceExecutionOverview('workspace_1')

        expect(checkWorkspacePermissionMock).toHaveBeenCalledWith('user_1', 'workspace_1', 'TASK', 'READ')
        expect(result).toEqual({
            success: true,
            overview: {
                waitingPickupCount: 1,
                activeCount: 0,
                blockedCount: 1,
                completedTodayCount: 1,
                trackedTaskCount: 4,
            },
            employeeStats: [
                {
                    employeeId: 'employee_1',
                    employeeName: '开发员工',
                    activeCount: 0,
                    waitingPickupCount: 1,
                    blockedCount: 0,
                    completedTodayCount: 1,
                },
                {
                    employeeId: 'employee_2',
                    employeeName: '运维员工',
                    activeCount: 0,
                    waitingPickupCount: 0,
                    blockedCount: 1,
                    completedTodayCount: 0,
                },
            ],
            lanes: [
                {
                    id: 'WAITING_LOCAL_PICKUP',
                    label: '待本地执行',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_waiting',
                            aiEmployeeName: '开发员工',
                            repositoryName: 'startnoow-web',
                            summary: '存在可恢复会话，等待你在本地继续执行',
                            currentStage: 'PICKUP',
                            logicalSessionId: 'logical_session_waiting_1',
                            runtimeSessionResumable: true,
                        }),
                    ],
                },
                {
                    id: 'ACTIVE',
                    label: '执行中',
                    count: 0,
                    items: [],
                },
                {
                    id: 'BLOCKED',
                    label: '已阻塞',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_blocked',
                            aiEmployeeName: '运维员工',
                            repositoryName: 'infra',
                            summary: '仓库权限缺失',
                            executionBlockerCode: 'MISSING_REPO_ACCESS',
                        }),
                    ],
                },
                {
                    id: 'COMPLETED',
                    label: '已完成',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_review',
                            latestOutcomeStatus: 'PENDING_REVIEW',
                            repositoryName: '未绑定仓库',
                            currentAttemptNo: 2,
                        }),
                    ],
                },
                {
                    id: 'FAILED',
                    label: '已失败',
                    count: 0,
                    items: [],
                },
                {
                    id: 'CANCELED',
                    label: '已取消',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_canceled',
                            aiEmployeeName: '未分配智能成员',
                            runStatus: 'CANCELED',
                        }),
                    ],
                },
            ],
        })
    })

    it('rejects workspace overview queries without task read permission', async () => {
        checkWorkspacePermissionMock.mockResolvedValue(false)

        const result = await getWorkspaceExecutionOverview('workspace_2')

        expect(prismaMock.task.findMany).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '没有权限查看该团队的 AI 执行概况',
        })
    })

    it('loads project execution overview with repository distribution from projected state', async () => {
        prismaMock.project.findUnique.mockResolvedValue({
            id: 'project_1',
            name: 'Runtime',
            color: '#111827',
            workspaceId: 'workspace_1',
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.task.findMany.mockResolvedValue([
            {
                id: 'task_waiting',
                title: '等待本地执行',
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
                projectId: 'project_1',
                project: {
                    id: 'project_1',
                    name: 'Runtime',
                    color: '#111827',
                },
                assignedAiEmployeeId: 'employee_1',
                targetRepositoryId: 'repo_1',
                executionState: 'WAITING_LOCAL_PICKUP',
                executionSummary: '等待你在本地开始执行',
                executionBlockerCode: null,
                latestOutcomeStatus: null,
                lastRunId: 'run_waiting',
            },
            {
                id: 'task_blocked',
                title: '修复仓库权限',
                updatedAt: new Date('2026-04-18T08:00:00.000Z'),
                projectId: 'project_1',
                project: {
                    id: 'project_1',
                    name: 'Runtime',
                    color: '#111827',
                },
                assignedAiEmployeeId: 'employee_2',
                targetRepositoryId: 'repo_1',
                executionState: 'BLOCKED',
                executionSummary: '仓库权限缺失',
                executionBlockerCode: 'MISSING_REPO_ACCESS',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                lastRunId: 'run_blocked',
            },
            {
                id: 'task_review',
                title: '整理交付说明',
                updatedAt: new Date('2026-04-18T07:00:00.000Z'),
                projectId: 'project_1',
                project: {
                    id: 'project_1',
                    name: 'Runtime',
                    color: '#111827',
                },
                assignedAiEmployeeId: 'employee_1',
                targetRepositoryId: null,
                executionState: 'PENDING_REVIEW',
                executionSummary: '已提交交付，等待审阅',
                executionBlockerCode: null,
                latestOutcomeStatus: 'PENDING_REVIEW',
                lastRunId: 'run_review',
            },
        ])
        prismaMock.agentRun.findMany.mockResolvedValue([
            {
                id: 'run_waiting',
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptNo: 1,
                summary: '等待你在本地开始执行',
                blockerSummary: null,
                latestOutcomeStatus: null,
                updatedAt: new Date('2026-04-18T09:00:00.000Z'),
                finishedAt: null,
            },
            {
                id: 'run_blocked',
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptNo: 1,
                summary: '仓库权限缺失',
                blockerSummary: '仓库权限缺失',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                updatedAt: new Date('2026-04-18T08:10:00.000Z'),
                finishedAt: null,
            },
            {
                id: 'run_review',
                status: 'COMPLETED',
                currentStage: 'COMPLETED',
                currentAttemptNo: 2,
                summary: '已提交交付，等待审阅',
                blockerSummary: null,
                latestOutcomeStatus: 'PENDING_REVIEW',
                updatedAt: new Date('2026-04-18T07:15:00.000Z'),
                finishedAt: new Date('2026-04-18T07:10:00.000Z'),
            },
        ])
        prismaMock.aiEmployee.findMany.mockResolvedValue([
            { id: 'employee_1', name: '开发员工', code: 'dev' },
            { id: 'employee_2', name: '运维员工', code: 'ops' },
        ])
        prismaMock.projectRepositoryBinding.findMany.mockResolvedValue([
            {
                repositoryId: 'repo_1',
                defaultBranch: 'main',
                status: 'ACTIVE',
            },
            {
                repositoryId: 'repo_2',
                defaultBranch: 'develop',
                status: 'ACTIVE',
            },
        ])
        prismaMock.repository.findMany.mockResolvedValue([
            {
                id: 'repo_1',
                name: 'startnoow-web',
                provider: 'github',
                defaultBranch: 'main',
                repositoryPathHint: 'apps/web',
            },
            {
                id: 'repo_2',
                name: 'startnoow-docs',
                provider: 'github',
                defaultBranch: 'develop',
                repositoryPathHint: 'docs',
            },
        ])
        prismaMock.executionThread.findMany.mockResolvedValue([
            {
                taskId: 'task_waiting',
                status: 'ACTIVE',
                lastRuntimeEngine: 'CODEX',
                lastRuntimeSessionRef: 'runtime_session_waiting_1',
                lastRuntimeLogicalSessionId: 'logical_session_waiting_1',
                lastRuntimeSessionResumable: true,
                lastRuntimeResumeTokenPresent: true,
                updatedAt: new Date('2026-04-18T09:01:00.000Z'),
            },
            {
                taskId: 'task_blocked',
                status: 'ACTIVE',
                lastRuntimeEngine: 'CLAUDE_CODE',
                lastRuntimeSessionRef: 'runtime_session_blocked_1',
                lastRuntimeLogicalSessionId: 'logical_session_blocked_1',
                lastRuntimeSessionResumable: false,
                lastRuntimeResumeTokenPresent: false,
                updatedAt: new Date('2026-04-18T08:11:00.000Z'),
            },
        ])
        prismaMock.repositoryDocumentSyncBinding.findMany.mockResolvedValue([
            {
                repositoryId: 'repo_1',
                status: 'SYNCED',
                conflictState: 'NONE',
                lastSyncedAt: new Date('2026-04-18T05:00:00.000Z'),
            },
            {
                repositoryId: 'repo_1',
                status: 'LOCAL_DIRTY',
                conflictState: 'NONE',
                lastSyncedAt: new Date('2026-04-18T05:05:00.000Z'),
            },
            {
                repositoryId: 'repo_1',
                status: 'CONFLICTED',
                conflictState: 'CONTENT_CONFLICT',
                lastSyncedAt: new Date('2026-04-18T05:10:00.000Z'),
            },
            {
                repositoryId: 'repo_2',
                status: 'ERROR',
                conflictState: null,
                lastSyncedAt: null,
            },
        ])

        const result = await getProjectExecutionOverview('project_1')

        expect(checkProjectPermissionMock).toHaveBeenCalledWith('user_1', 'project_1', 'TASK', 'READ')
        expect(result).toEqual({
            success: true,
            project: {
                id: 'project_1',
                name: 'Runtime',
                color: '#111827',
            },
            overview: {
                waitingPickupCount: 1,
                activeCount: 0,
                blockedCount: 1,
                completedTodayCount: 1,
                trackedTaskCount: 3,
            },
            employeeStats: [
                {
                    employeeId: 'employee_1',
                    employeeName: '开发员工',
                    activeCount: 0,
                    waitingPickupCount: 1,
                    blockedCount: 0,
                    completedTodayCount: 1,
                },
                {
                    employeeId: 'employee_2',
                    employeeName: '运维员工',
                    activeCount: 0,
                    waitingPickupCount: 0,
                    blockedCount: 1,
                    completedTodayCount: 0,
                },
            ],
            repositoryStats: [
                {
                    repositoryId: 'repo_1',
                    repositoryName: 'startnoow-web',
                    provider: 'github',
                    defaultBranch: 'main',
                    repositoryPathHint: 'apps/web',
                    bindingStatus: 'ACTIVE',
                    docSyncBindingCount: 3,
                    syncedDocCount: 1,
                    pendingSyncDocCount: 1,
                    conflictedDocCount: 1,
                    erroredDocCount: 0,
                    taskCount: 2,
                    waitingPickupCount: 1,
                    activeCount: 0,
                    blockedCount: 1,
                    completedCount: 0,
                    failedCount: 0,
                    canceledCount: 0,
                },
                {
                    repositoryId: null,
                    repositoryName: '未绑定仓库',
                    provider: null,
                    defaultBranch: null,
                    repositoryPathHint: null,
                    bindingStatus: null,
                    docSyncBindingCount: 0,
                    syncedDocCount: 0,
                    pendingSyncDocCount: 0,
                    conflictedDocCount: 0,
                    erroredDocCount: 0,
                    taskCount: 1,
                    waitingPickupCount: 0,
                    activeCount: 0,
                    blockedCount: 0,
                    completedCount: 1,
                    failedCount: 0,
                    canceledCount: 0,
                },
                {
                    repositoryId: 'repo_2',
                    repositoryName: 'startnoow-docs',
                    provider: 'github',
                    defaultBranch: 'develop',
                    repositoryPathHint: 'docs',
                    bindingStatus: 'ACTIVE',
                    docSyncBindingCount: 1,
                    syncedDocCount: 0,
                    pendingSyncDocCount: 0,
                    conflictedDocCount: 0,
                    erroredDocCount: 1,
                    taskCount: 0,
                    waitingPickupCount: 0,
                    activeCount: 0,
                    blockedCount: 0,
                    completedCount: 0,
                    failedCount: 0,
                    canceledCount: 0,
                },
            ],
            lanes: [
                {
                    id: 'WAITING_LOCAL_PICKUP',
                    label: '待本地执行',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_waiting',
                            currentStage: 'PICKUP',
                            aiEmployeeName: '开发员工',
                            summary: '存在可恢复会话，等待你在本地继续执行',
                            runtimeSessionResumable: true,
                        }),
                    ],
                },
                {
                    id: 'ACTIVE',
                    label: '执行中',
                    count: 0,
                    items: [],
                },
                {
                    id: 'BLOCKED',
                    label: '已阻塞',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_blocked',
                            executionBlockerCode: 'MISSING_REPO_ACCESS',
                            summary: '仓库权限缺失',
                        }),
                    ],
                },
                {
                    id: 'COMPLETED',
                    label: '已完成',
                    count: 1,
                    items: [
                        expect.objectContaining({
                            id: 'task_review',
                            latestOutcomeStatus: 'PENDING_REVIEW',
                            currentAttemptNo: 2,
                        }),
                    ],
                },
                {
                    id: 'FAILED',
                    label: '已失败',
                    count: 0,
                    items: [],
                },
                {
                    id: 'CANCELED',
                    label: '已取消',
                    count: 0,
                    items: [],
                },
            ],
        })
    })

    it('rejects project overview queries without task read permission', async () => {
        prismaMock.project.findUnique.mockResolvedValue({
            id: 'project_2',
            name: 'MCP',
            color: '#2563EB',
            workspaceId: 'workspace_1',
            status: 'STARTED',
            deletedAt: null,
        })
        checkProjectPermissionMock.mockResolvedValue(false)

        const result = await getProjectExecutionOverview('project_2')

        expect(prismaMock.task.findMany).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '没有权限查看该项目的 AI 执行概况',
        })
    })

    it('updates task execution config and keeps employee default runtime fallback when override is empty', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_cfg_update',
            title: '更新配置任务',
            description: null,
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            creatorId: 'user_1',
            assigneeId: 'user_1',
            assignees: [{ userId: 'user_1' }],
            assignedAiEmployeeId: null,
            runtimeProfileOverrideId: null,
            permissionPreset: null,
        })
        prismaMock.project.findUnique.mockResolvedValue({
            status: 'STARTED',
            deletedAt: null,
        })
        prismaMock.aiEmployee.findFirst.mockResolvedValue({
            id: 'employee_1',
            defaultRuntimeProfileId: 'profile_default',
        })
        prismaMock.runtimeProfile.findFirst.mockResolvedValue({
            id: 'profile_default',
            permissionPreset: 'RECOMMENDED',
        })
        prismaMock.task.update.mockResolvedValue(undefined)

        const result = await updateTaskExecutionConfig('task_cfg_update', {
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: null,
            permissionPreset: 'ALL_OPEN',
        })

        expect(prismaMock.task.update).toHaveBeenCalledWith({
            where: { id: 'task_cfg_update' },
            data: {
                assignedAiEmployeeId: 'employee_1',
                runtimeProfileOverrideId: null,
                permissionPreset: 'ALL_OPEN',
            },
        })
        expect(result).toEqual({
            success: true,
            config: {
                assignedAiEmployeeId: 'employee_1',
                runtimeProfileOverrideId: null,
                permissionPreset: 'ALL_OPEN',
                effectiveRuntimeProfileId: 'profile_default',
                effectivePermissionPreset: 'ALL_OPEN',
            },
        })
    })

    it('rejects users without task update permission', async () => {
        prismaMock.task.findUnique.mockResolvedValue({
            id: 'task_3',
            title: '受限任务',
            description: null,
            status: 'TODO',
            deletedAt: null,
            workspaceId: 'workspace_1',
            projectId: null,
            creatorId: 'user_2',
            assigneeId: 'user_2',
            assignees: [{ userId: 'user_2' }],
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: 'profile_1',
        })
        checkTaskPermissionMock.mockResolvedValue(false)

        const result = await startTaskExecutionRun('task_3')

        expect(createTaskExecutionRunMock).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '没有权限启动该任务的 AI 执行',
        })
    })
})
