import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    CreateTaskExecutionRunRequestSchema: { name: 'CreateTaskExecutionRunRequestSchema' },
    CreateTaskExecutionRunResponseSchema: { name: 'CreateTaskExecutionRunResponseSchema' },
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
    createTaskExecutionRun: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    CreateTaskExecutionRunRequestSchema: runtimeMocks.CreateTaskExecutionRunRequestSchema,
    CreateTaskExecutionRunResponseSchema: runtimeMocks.CreateTaskExecutionRunResponseSchema,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    assertWorkspaceMembership: runtimeMocks.assertWorkspaceMembership,
    createTaskExecutionRun: runtimeMocks.createTaskExecutionRun,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { POST } from '../route'

describe('task execution run api route', () => {
    const payload = {
        workspaceId: 'workspace_1',
        taskId: 'task_1',
        employeeId: 'employee_1',
        runtimeProfileId: 'profile_1',
        triggerType: 'MANUAL_RESTART',
        goal: 'Continue runtime work',
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.jsonResponse.mockImplementation((_schema, response, status) => ({ response, status }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('creates a run after session and workspace membership checks', async () => {
        const responsePayload = {
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            executionThreadId: 'thread_1',
            runtimeProfileId: 'profile_1',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-17T01:00:00.000Z',
        }
        runtimeMocks.createTaskExecutionRun.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/ai/runs', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            runtimeMocks.CreateTaskExecutionRunRequestSchema
        )
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.createTaskExecutionRun).toHaveBeenCalledWith({
            ...payload,
            skillOwnerUserId: 'user_1',
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.CreateTaskExecutionRunResponseSchema,
            responsePayload,
            201
        )
        expect(result).toEqual({
            response: responsePayload,
            status: 201,
        })
    })

    it('maps create-run failures through runtime route error response', async () => {
        const error = new Error('create run failed')
        runtimeMocks.createTaskExecutionRun.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/runs', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] create task execution run failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] create task execution run failed',
        })
    })
})
