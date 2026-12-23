import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    ResolveAskHumanRequestSchema: { name: 'ResolveAskHumanRequestSchema' },
    ResolveAskHumanRequestResponseSchema: { name: 'ResolveAskHumanRequestResponseSchema' },
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    resolveAskHumanRequestForSessionUser: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    ResolveAskHumanRequestSchema: runtimeMocks.ResolveAskHumanRequestSchema,
    ResolveAskHumanRequestResponseSchema: runtimeMocks.ResolveAskHumanRequestResponseSchema,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    resolveAskHumanRequestForSessionUser: runtimeMocks.resolveAskHumanRequestForSessionUser,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { POST } from '../route'

describe('resolve ask human request api route', () => {
    const context = {
        params: {
            requestId: 'ask_1',
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue({
            taskId: 'task_1',
            response: 'Use feature branch',
        })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('resolves an ask human request through the runtime service', async () => {
        const responsePayload = {
            requestId: 'ask_1',
            status: 'RESOLVED',
            resolvedAt: '2026-04-26T04:10:00.000Z',
            remainingOpenAskHumanCount: 0,
            restartedRunId: null,
            restartedAttemptId: null,
        }
        runtimeMocks.resolveAskHumanRequestForSessionUser.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/ask-human-requests/ask_1/resolve', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request, context)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(request, runtimeMocks.ResolveAskHumanRequestSchema)
        expect(runtimeMocks.resolveAskHumanRequestForSessionUser).toHaveBeenCalledWith('user_1', 'ask_1', {
            taskId: 'task_1',
            response: 'Use feature branch',
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.ResolveAskHumanRequestResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })
})
