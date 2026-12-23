import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    PendingLocalRunsQuerySchema: { name: 'PendingLocalRunsQuerySchema' },
    PendingLocalRunsResponseSchema: { name: 'PendingLocalRunsResponseSchema' },
    parseSearchParams: vi.fn(),
    requireLocalAccessTokenClaims: vi.fn(),
    listPendingLocalRuns: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
    LOCAL_ACCESS_TOKEN_SCOPES: {
        PENDING_READ: 'runtime.pending.read',
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    PendingLocalRunsQuerySchema: runtimeMocks.PendingLocalRunsQuerySchema,
    PendingLocalRunsResponseSchema: runtimeMocks.PendingLocalRunsResponseSchema,
    parseSearchParams: runtimeMocks.parseSearchParams,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    listPendingLocalRuns: runtimeMocks.listPendingLocalRuns,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    LOCAL_ACCESS_TOKEN_SCOPES: runtimeMocks.LOCAL_ACCESS_TOKEN_SCOPES,
}))

import { GET } from '../route'

describe('pending local runs api route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireLocalAccessTokenClaims.mockResolvedValue({
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
        })
        runtimeMocks.parseSearchParams.mockReturnValue({
            workspaceId: 'workspace_1',
        })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('loads pending runs with local access token claims and query parsing', async () => {
        const responsePayload = {
            items: [],
        }
        runtimeMocks.listPendingLocalRuns.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/local-runs/pending?workspaceId=workspace_1', {
            method: 'GET',
        })

        const result = await GET(request)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(
            request,
            runtimeMocks.LOCAL_ACCESS_TOKEN_SCOPES.PENDING_READ
        )
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(
            request,
            runtimeMocks.PendingLocalRunsQuerySchema
        )
        expect(runtimeMocks.listPendingLocalRuns).toHaveBeenCalledWith(
            {
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
            },
            'workspace_1'
        )
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.PendingLocalRunsResponseSchema,
            responsePayload
        )
        expect(result).toEqual({
            response: responsePayload,
        })
    })

    it('maps pending run failures through runtime route error response', async () => {
        const error = new Error('pending failed')
        runtimeMocks.listPendingLocalRuns.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/local-runs/pending?workspaceId=workspace_1', {
            method: 'GET',
        })

        const result = await GET(request)

        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] list pending runs failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] list pending runs failed',
        })
    })
})
