import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    CreateAskHumanRequestSchema: { name: 'CreateAskHumanRequestSchema' },
    AskHumanRequestSummarySchema: { name: 'AskHumanRequestSummarySchema' },
    AskHumanRequestListQuerySchema: { name: 'AskHumanRequestListQuerySchema' },
    AskHumanRequestListResponseSchema: { name: 'AskHumanRequestListResponseSchema' },
    requireLocalAccessTokenClaims: vi.fn(),
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    parseSearchParams: vi.fn(),
    createAskHumanRequestForLocalToken: vi.fn(),
    createAskHumanRequestForSessionUser: vi.fn(),
    listOpenAskHumanRequestsForLocalToken: vi.fn(),
    listOpenAskHumanRequestsForSessionUser: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    CreateAskHumanRequestSchema: runtimeMocks.CreateAskHumanRequestSchema,
    AskHumanRequestSummarySchema: runtimeMocks.AskHumanRequestSummarySchema,
    AskHumanRequestListQuerySchema: runtimeMocks.AskHumanRequestListQuerySchema,
    AskHumanRequestListResponseSchema: runtimeMocks.AskHumanRequestListResponseSchema,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    parseSearchParams: runtimeMocks.parseSearchParams,
    createAskHumanRequestForLocalToken: runtimeMocks.createAskHumanRequestForLocalToken,
    createAskHumanRequestForSessionUser: runtimeMocks.createAskHumanRequestForSessionUser,
    listOpenAskHumanRequestsForLocalToken: runtimeMocks.listOpenAskHumanRequestsForLocalToken,
    listOpenAskHumanRequestsForSessionUser: runtimeMocks.listOpenAskHumanRequestsForSessionUser,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { POST } from '../route'
import { GET as openGET } from '../open/route'

describe('ask human request api routes', () => {
    const claims = {
        tokenId: 'token_1',
        workspaceId: 'workspace_1',
        userId: 'user_1',
        employeeId: 'employee_1',
        scopes: [],
        expiresAt: new Date('2026-05-01T00:00:00.000Z'),
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.jsonResponse.mockImplementation((_schema, response, status) => ({ response, status }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('creates ask human requests for a local token caller', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            type: 'BLOCKER_RESOLUTION',
            title: 'Need answer',
            question: 'Which branch should be used?',
        }
        const responsePayload = {
            id: 'ask_1',
            taskId: 'task_1',
            status: 'OPEN',
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.createAskHumanRequestForLocalToken.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/ask-human-requests', {
            method: 'POST',
            headers: {
                authorization: 'Bearer local-token',
            },
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request)
        expect(runtimeMocks.createAskHumanRequestForLocalToken).toHaveBeenCalledWith(claims, payload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.AskHumanRequestSummarySchema,
            responsePayload,
            201
        )
        expect(result).toEqual({
            response: responsePayload,
            status: 201,
        })
    })

    it('creates ask human requests for a session user when no local token is present', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            type: 'BLOCKER_RESOLUTION',
            title: 'Need answer',
            question: 'Which branch should be used?',
        }
        const responsePayload = {
            id: 'ask_1',
            taskId: 'task_1',
            status: 'OPEN',
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.createAskHumanRequestForSessionUser.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/ask-human-requests', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.createAskHumanRequestForSessionUser).toHaveBeenCalledWith('user_1', payload)
        expect(result).toEqual({
            response: responsePayload,
            status: 201,
        })
    })

    it('lists open ask human requests for local token or session callers', async () => {
        const query = {
            workspaceId: 'workspace_1',
            taskId: 'task_1',
        }
        const responsePayload = {
            items: [],
        }
        runtimeMocks.parseSearchParams.mockReturnValue(query)
        runtimeMocks.listOpenAskHumanRequestsForLocalToken.mockResolvedValue(responsePayload)
        runtimeMocks.listOpenAskHumanRequestsForSessionUser.mockResolvedValue(responsePayload)

        const localRequest = new Request('http://localhost/api/ai/ask-human-requests/open?workspaceId=workspace_1', {
            headers: {
                authorization: 'Bearer local-token',
            },
        })
        const sessionRequest = new Request('http://localhost/api/ai/ask-human-requests/open?workspaceId=workspace_1')

        const localResult = await openGET(localRequest)
        const sessionResult = await openGET(sessionRequest)

        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(localRequest, runtimeMocks.AskHumanRequestListQuerySchema)
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(sessionRequest, runtimeMocks.AskHumanRequestListQuerySchema)
        expect(runtimeMocks.listOpenAskHumanRequestsForLocalToken).toHaveBeenCalledWith(claims, query)
        expect(runtimeMocks.listOpenAskHumanRequestsForSessionUser).toHaveBeenCalledWith('user_1', query)
        expect(localResult).toEqual({ response: responsePayload, status: undefined })
        expect(sessionResult).toEqual({ response: responsePayload, status: undefined })
    })
})
