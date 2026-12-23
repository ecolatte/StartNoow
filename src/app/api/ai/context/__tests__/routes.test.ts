import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    ContextReadRequestSchema: { name: 'ContextReadRequestSchema' },
    ContextReadResponseSchema: { name: 'ContextReadResponseSchema' },
    ContextSearchRequestSchema: { name: 'ContextSearchRequestSchema' },
    ContextSearchResponseSchema: { name: 'ContextSearchResponseSchema' },
    requireLocalAccessTokenClaims: vi.fn(),
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    readContextResourceForLocalToken: vi.fn(),
    readContextResourceForSessionUser: vi.fn(),
    searchWorkspaceContextForLocalToken: vi.fn(),
    searchWorkspaceContextForSessionUser: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    ContextReadRequestSchema: runtimeMocks.ContextReadRequestSchema,
    ContextReadResponseSchema: runtimeMocks.ContextReadResponseSchema,
    ContextSearchRequestSchema: runtimeMocks.ContextSearchRequestSchema,
    ContextSearchResponseSchema: runtimeMocks.ContextSearchResponseSchema,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    readContextResourceForLocalToken: runtimeMocks.readContextResourceForLocalToken,
    readContextResourceForSessionUser: runtimeMocks.readContextResourceForSessionUser,
    searchWorkspaceContextForLocalToken: runtimeMocks.searchWorkspaceContextForLocalToken,
    searchWorkspaceContextForSessionUser: runtimeMocks.searchWorkspaceContextForSessionUser,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { POST as readPOST } from '../read/route'
import { POST as searchPOST } from '../search/route'

describe('context api routes', () => {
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
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('reads context resources through the local token path when authorization is present', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            resourceType: 'TASK',
            resourceId: 'task_1',
            mode: 'FULL',
        }
        const responsePayload = {
            resourceType: 'TASK',
            resourceId: 'task_1',
            title: 'Fix runtime bug',
            summary: 'summary',
            content: 'content',
            structuredPayload: {},
            version: '2026-04-26T05:00:00.000Z',
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.readContextResourceForLocalToken.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/ai/context/read', {
            method: 'POST',
            headers: {
                authorization: 'Bearer local-token',
            },
            body: '{}',
        })

        const result = await readPOST(request)

        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(request, runtimeMocks.ContextReadRequestSchema)
        expect(runtimeMocks.readContextResourceForLocalToken).toHaveBeenCalledWith(claims, payload)
        expect(result).toEqual({ response: responsePayload })
    })

    it('reads context resources through the session path when no local token is present', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            resourceType: 'DOCUMENT',
            resourceId: 'doc_1',
            mode: 'SUMMARY',
        }
        const responsePayload = {
            resourceType: 'DOCUMENT',
            resourceId: 'doc_1',
            title: 'Users API',
            summary: 'summary',
            content: null,
            structuredPayload: {},
            version: '2026-04-26T05:00:00.000Z',
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.readContextResourceForSessionUser.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/ai/context/read', {
            method: 'POST',
            body: '{}',
        })

        const result = await readPOST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.readContextResourceForSessionUser).toHaveBeenCalledWith('user_1', payload)
        expect(result).toEqual({ response: responsePayload })
    })

    it('searches workspace context through local token and session branches', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            query: 'users',
            limit: 10,
        }
        const responsePayload = {
            items: [],
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.searchWorkspaceContextForLocalToken.mockResolvedValue(responsePayload)
        runtimeMocks.searchWorkspaceContextForSessionUser.mockResolvedValue(responsePayload)

        const localRequest = new Request('http://localhost/api/ai/context/search', {
            method: 'POST',
            headers: {
                authorization: 'Bearer local-token',
            },
            body: '{}',
        })
        const sessionRequest = new Request('http://localhost/api/ai/context/search', {
            method: 'POST',
            body: '{}',
        })

        const localResult = await searchPOST(localRequest)
        const sessionResult = await searchPOST(sessionRequest)

        expect(runtimeMocks.searchWorkspaceContextForLocalToken).toHaveBeenCalledWith(claims, payload)
        expect(runtimeMocks.searchWorkspaceContextForSessionUser).toHaveBeenCalledWith('user_1', payload)
        expect(localResult).toEqual({ response: responsePayload })
        expect(sessionResult).toEqual({ response: responsePayload })
    })
})
