import { beforeEach, describe, expect, it, vi } from 'vitest'

const rdControlMocks = vi.hoisted(() => ({
    prisma: {
        aiEmployee: {
            findFirst: vi.fn(),
        },
        askHumanRequest: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            count: vi.fn(),
        },
        task: {
            findFirst: vi.fn(),
        },
    },
    assertWorkspaceMatch: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
    ensureAskHumanRequest: vi.fn(),
    resolveAskHumanRequest: vi.fn(),
    summarizeAskHumanRequest: vi.fn(),
    ensureActiveExecutionReadyTaskPacket: vi.fn(),
    toExecutionReadyTaskPacketContext: vi.fn(),
    extractExecutionReadyTaskPacketBrief: vi.fn(),
    resolveExecutionGoalFromTaskPacket: vi.fn(),
    buildExecutionReadyTaskPacketUserInstruction: vi.fn(),
    createTaskExecutionRun: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: rdControlMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: rdControlMocks.assertWorkspaceMatch,
}))

vi.mock('../runtime-route-helpers', () => ({
    assertWorkspaceMembership: rdControlMocks.assertWorkspaceMembership,
}))

vi.mock('../ask-human-request-service', () => ({
    ensureAskHumanRequest: rdControlMocks.ensureAskHumanRequest,
    resolveAskHumanRequest: rdControlMocks.resolveAskHumanRequest,
    summarizeAskHumanRequest: rdControlMocks.summarizeAskHumanRequest,
}))

vi.mock('../execution-ready-task-packet-service', () => ({
    ensureActiveExecutionReadyTaskPacket: rdControlMocks.ensureActiveExecutionReadyTaskPacket,
    toExecutionReadyTaskPacketContext: rdControlMocks.toExecutionReadyTaskPacketContext,
}))

vi.mock('../execution-ready-task-packet-brief', () => ({
    extractExecutionReadyTaskPacketBrief: rdControlMocks.extractExecutionReadyTaskPacketBrief,
    resolveExecutionGoalFromTaskPacket: rdControlMocks.resolveExecutionGoalFromTaskPacket,
    buildExecutionReadyTaskPacketUserInstruction: rdControlMocks.buildExecutionReadyTaskPacketUserInstruction,
}))

vi.mock('../runtime-route-service', () => ({
    createTaskExecutionRun: rdControlMocks.createTaskExecutionRun,
}))

import {
    createAskHumanRequestForLocalToken,
    listOpenAskHumanRequestsForSessionUser,
    resolveAskHumanRequestForSessionUser,
} from '../rd-engineer-control-service'

const claims = {
    tokenId: 'token_1',
    workspaceId: 'workspace_1',
    userId: 'user_1',
    employeeId: 'employee_1',
    scopes: [],
    expiresAt: new Date('2026-05-01T00:00:00.000Z'),
}

describe('rd engineer control service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('creates ask human requests after workspace validation', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            type: 'BLOCKER_RESOLUTION' as const,
            title: 'Need answer',
            question: 'Which branch should be used?',
        }
        const response = {
            id: 'ask_1',
            taskId: 'task_1',
            runId: null,
            attemptId: null,
            type: 'BLOCKER_RESOLUTION',
            status: 'OPEN',
            title: 'Need answer',
            question: 'Which branch should be used?',
            contextSummary: null,
            impactSummary: null,
            blockerCode: null,
            options: [],
            recommendedOptionValue: null,
            createdAt: '2026-04-26T04:00:00.000Z',
            updatedAt: '2026-04-26T04:00:00.000Z',
        }
        rdControlMocks.ensureAskHumanRequest.mockResolvedValue(response)

        const result = await createAskHumanRequestForLocalToken(claims, payload)

        expect(rdControlMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(rdControlMocks.ensureAskHumanRequest).toHaveBeenCalledWith(payload)
        expect(result).toEqual(response)
    })

    it('lists open ask human requests for a workspace member', async () => {
        const record = {
            id: 'ask_1',
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            runId: null,
            attemptId: null,
            executionThreadId: 'thread_1',
            type: 'BLOCKER_RESOLUTION',
            status: 'OPEN',
            title: 'Need answer',
            question: 'Which branch should be used?',
            contextSummary: null,
            impactSummary: null,
            blockerCode: null,
            optionsPayload: [],
            recommendedOptionValue: null,
            createdAt: new Date('2026-04-26T04:00:00.000Z'),
            updatedAt: new Date('2026-04-26T04:00:00.000Z'),
        }
        const summary = {
            id: 'ask_1',
            taskId: 'task_1',
            runId: null,
            attemptId: null,
            type: 'BLOCKER_RESOLUTION',
            status: 'OPEN',
            title: 'Need answer',
            question: 'Which branch should be used?',
            contextSummary: null,
            impactSummary: null,
            blockerCode: null,
            options: [],
            recommendedOptionValue: null,
            createdAt: '2026-04-26T04:00:00.000Z',
            updatedAt: '2026-04-26T04:00:00.000Z',
        }
        rdControlMocks.prisma.askHumanRequest.findMany.mockResolvedValue([record])
        rdControlMocks.summarizeAskHumanRequest.mockReturnValue(summary)

        const result = await listOpenAskHumanRequestsForSessionUser('user_1', {
            workspaceId: 'workspace_1',
            executionThreadId: 'thread_1',
        })

        expect(rdControlMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(result).toEqual({
            items: [summary],
        })
    })

    it('resolves ask human requests and returns remaining open count', async () => {
        rdControlMocks.prisma.askHumanRequest.findUnique.mockResolvedValue({
            id: 'ask_1',
            workspaceId: 'workspace_1',
            taskId: 'task_1',
        })
        rdControlMocks.resolveAskHumanRequest.mockResolvedValue({
            id: 'ask_1',
            status: 'RESOLVED',
            resolvedAt: '2026-04-26T04:10:00.000Z',
        })
        rdControlMocks.prisma.askHumanRequest.count.mockResolvedValue(1)

        const result = await resolveAskHumanRequestForSessionUser('user_1', 'ask_1', {
            taskId: 'task_1',
            response: 'Use feature branch',
        })

        expect(rdControlMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(rdControlMocks.resolveAskHumanRequest).toHaveBeenCalledWith({
            requestId: 'ask_1',
            taskId: 'task_1',
            resolvedByUserId: 'user_1',
            response: 'Use feature branch',
            selectedOptionValue: null,
        })
        expect(result).toEqual({
            requestId: 'ask_1',
            status: 'RESOLVED',
            resolvedAt: '2026-04-26T04:10:00.000Z',
            remainingOpenAskHumanCount: 1,
            restartedRunId: null,
            restartedAttemptId: null,
        })
    })

    it('restarts execution when the last open ask human request is resolved', async () => {
        rdControlMocks.prisma.askHumanRequest.findUnique.mockResolvedValue({
            id: 'ask_1',
            workspaceId: 'workspace_1',
            taskId: 'task_1',
        })
        rdControlMocks.resolveAskHumanRequest.mockResolvedValue({
            id: 'ask_1',
            status: 'RESOLVED',
            resolvedAt: '2026-04-26T04:10:00.000Z',
        })
        rdControlMocks.prisma.askHumanRequest.count.mockResolvedValue(0)
        rdControlMocks.prisma.task.findFirst.mockResolvedValue({
            id: 'task_1',
            title: 'Fix runtime bug',
            description: '<p>Fix runtime bug</p>',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            assignedAiEmployeeId: 'employee_1',
            runtimeProfileOverrideId: null,
            permissionPreset: 'RECOMMENDED',
        })
        rdControlMocks.prisma.aiEmployee.findFirst.mockResolvedValue({
            id: 'employee_1',
            defaultRuntimeProfileId: 'profile_1',
        })
        rdControlMocks.ensureActiveExecutionReadyTaskPacket.mockResolvedValue({
            id: 'packet_1',
        })
        rdControlMocks.toExecutionReadyTaskPacketContext.mockReturnValue({
            packet: true,
        })
        rdControlMocks.extractExecutionReadyTaskPacketBrief.mockReturnValue({
            technicalGoal: 'Fix runtime bug',
        })
        rdControlMocks.resolveExecutionGoalFromTaskPacket.mockReturnValue('Fix runtime bug')
        rdControlMocks.buildExecutionReadyTaskPacketUserInstruction.mockReturnValue('Implement the fix')
        rdControlMocks.createTaskExecutionRun.mockResolvedValue({
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        const result = await resolveAskHumanRequestForSessionUser('user_1', 'ask_1', {
            taskId: 'task_1',
            response: 'Use feature branch',
        })

        expect(rdControlMocks.ensureActiveExecutionReadyTaskPacket).toHaveBeenCalledWith('task_1', {
            generationReason: 'ASK_HUMAN_RESOLVED',
        })
        expect(rdControlMocks.createTaskExecutionRun).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            skillOwnerUserId: 'user_1',
            permissionPreset: 'RECOMMENDED',
            triggerType: 'TASK_COMMENT',
            goal: 'Fix runtime bug',
            userInstruction: 'Implement the fix',
            reason: 'ASK_HUMAN_RESOLVED',
            requestId: 'ask_1',
        })
        expect(result.restartedRunId).toBe('run_1')
        expect(result.restartedAttemptId).toBe('attempt_1')
    })
})
