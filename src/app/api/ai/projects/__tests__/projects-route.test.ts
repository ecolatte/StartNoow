import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    WorkspaceProjectListQuerySchema: { name: 'WorkspaceProjectListQuerySchema' },
    WorkspaceProjectListResponseSchema: { name: 'WorkspaceProjectListResponseSchema' },
    parseSearchParams: vi.fn(),
    requireLocalAccessTokenClaims: vi.fn(),
    listWorkspaceProjects: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
    LOCAL_ACCESS_TOKEN_SCOPES: {
        PENDING_READ: 'runtime.pending.read',
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    WorkspaceProjectListQuerySchema: runtimeMocks.WorkspaceProjectListQuerySchema,
    WorkspaceProjectListResponseSchema: runtimeMocks.WorkspaceProjectListResponseSchema,
    parseSearchParams: runtimeMocks.parseSearchParams,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    listWorkspaceProjects: runtimeMocks.listWorkspaceProjects,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    LOCAL_ACCESS_TOKEN_SCOPES: runtimeMocks.LOCAL_ACCESS_TOKEN_SCOPES,
}))

import { GET } from '../route'

describe('workspace projects api route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireLocalAccessTokenClaims.mockResolvedValue({
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
        })
        runtimeMocks.parseSearchParams.mockReturnValue({
            workspaceId: 'workspace_1',
            status: 'STARTED',
            search: 'Alpha',
            limit: 20,
            offset: 5,
        })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('loads workspace projects with local token claims and parsed filters', async () => {
        const responsePayload = { items: [] }
        runtimeMocks.listWorkspaceProjects.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/projects?workspaceId=workspace_1', {
            method: 'GET',
        })

        const result = await GET(request)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(
            request,
            runtimeMocks.LOCAL_ACCESS_TOKEN_SCOPES.PENDING_READ
        )
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(
            request,
            runtimeMocks.WorkspaceProjectListQuerySchema
        )
        expect(runtimeMocks.listWorkspaceProjects).toHaveBeenCalledWith(
            {
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
            },
            {
                workspaceId: 'workspace_1',
                status: 'STARTED',
                search: 'Alpha',
                limit: 20,
                offset: 5,
            }
        )
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkspaceProjectListResponseSchema,
            responsePayload
        )
        expect(result).toEqual({
            response: responsePayload,
        })
    })

    it('maps workspace project failures through runtime route error response', async () => {
        const error = new Error('project list failed')
        runtimeMocks.listWorkspaceProjects.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/projects?workspaceId=workspace_1', {
            method: 'GET',
        })

        const result = await GET(request)

        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] list workspace projects failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] list workspace projects failed',
        })
    })
})
