import { beforeEach, describe, expect, it, vi } from 'vitest'

const routeIntegrationMocks = vi.hoisted(() => ({
    requireLocalAccessTokenClaims: vi.fn(),
    listWorkspaceProjects: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', async () => {
    const schemas = await import('@/lib/ai/runtime/payload-schemas')
    const { RuntimeRouteError } = await import('@/lib/ai/runtime/runtime-errors')

    function parseSearchParams<T>(
        request: Request,
        schema: { safeParse: (value: Record<string, string>) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } } }
    ): T {
        const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams.entries()))

        if (!parsed.success) {
            throw new RuntimeRouteError(
                400,
                '查询参数不合法',
                parsed.error.issues.map(issue => ({
                    path: issue.path.join('.'),
                    message: issue.message,
                }))
            )
        }

        return parsed.data
    }

    function jsonResponse<T>(schema: { parse: (value: T) => T }, payload: T, status = 200): Response {
        return Response.json(schema.parse(payload), { status })
    }

    function runtimeRouteErrorResponse(error: unknown): Response {
        if (error instanceof RuntimeRouteError) {
            return Response.json(
                {
                    error: error.message,
                    details: error.details,
                },
                { status: error.status }
            )
        }

        return Response.json(
            { error: '服务器内部错误' },
            { status: 500 }
        )
    }

    return {
        LOCAL_ACCESS_TOKEN_SCOPES: {
            PENDING_READ: 'runtime.pending.read',
        },
        WorkspaceProjectListQuerySchema: schemas.WorkspaceProjectListQuerySchema,
        WorkspaceProjectListResponseSchema: schemas.WorkspaceProjectListResponseSchema,
        jsonResponse,
        listWorkspaceProjects: routeIntegrationMocks.listWorkspaceProjects,
        parseSearchParams,
        requireLocalAccessTokenClaims: routeIntegrationMocks.requireLocalAccessTokenClaims,
        runtimeRouteErrorResponse,
    }
})

import { GET } from '../route'

describe('workspace projects route integration', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        routeIntegrationMocks.requireLocalAccessTokenClaims.mockResolvedValue({
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
        })
    })

    it('parses the real query string and serializes the real project list response', async () => {
        routeIntegrationMocks.listWorkspaceProjects.mockResolvedValue({
            items: [
                {
                    id: 'project_1',
                    name: 'Alpha Launch',
                    identifier: 'ALPHA',
                    summary: 'Ship the alpha release',
                    icon: '🚀',
                    color: '#2563eb',
                    status: 'STARTED',
                    health: 'ON_TRACK',
                    startDate: '2026-04-01T00:00:00.000Z',
                    endDate: null,
                    client: {
                        id: 'client_1',
                        name: 'Acme',
                    },
                    owner: {
                        id: 'user_1',
                        name: 'Alan',
                    },
                    _count: {
                        tasks: 12,
                        documents: 3,
                    },
                    createdAt: '2026-04-16T12:00:00.000Z',
                    updatedAt: '2026-04-17T12:00:00.000Z',
                },
            ],
        })

        const request = new Request(
            'http://localhost/api/ai/projects?workspaceId=workspace_1&status=STARTED&search=Alpha&limit=10&offset=2',
            { method: 'GET' }
        )

        const response = await GET(request)

        expect(routeIntegrationMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(
            request,
            'runtime.pending.read'
        )
        expect(routeIntegrationMocks.listWorkspaceProjects).toHaveBeenCalledWith(
            {
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
            },
            {
                workspaceId: 'workspace_1',
                status: 'STARTED',
                search: 'Alpha',
                limit: 10,
                offset: 2,
            }
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            items: [
                {
                    id: 'project_1',
                    name: 'Alpha Launch',
                    identifier: 'ALPHA',
                    summary: 'Ship the alpha release',
                    icon: '🚀',
                    color: '#2563eb',
                    status: 'STARTED',
                    health: 'ON_TRACK',
                    startDate: '2026-04-01T00:00:00.000Z',
                    endDate: null,
                    client: {
                        id: 'client_1',
                        name: 'Acme',
                    },
                    owner: {
                        id: 'user_1',
                        name: 'Alan',
                    },
                    _count: {
                        tasks: 12,
                        documents: 3,
                    },
                    createdAt: '2026-04-16T12:00:00.000Z',
                    updatedAt: '2026-04-17T12:00:00.000Z',
                },
            ],
        })
    })

    it('returns a canonical 400 error when workspaceId is missing from the query string', async () => {
        const request = new Request('http://localhost/api/ai/projects?status=STARTED', {
            method: 'GET',
        })

        const response = await GET(request)

        expect(routeIntegrationMocks.listWorkspaceProjects).not.toHaveBeenCalled()
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toEqual(
            expect.objectContaining({
                error: '查询参数不合法',
                details: expect.arrayContaining([
                    expect.objectContaining({
                        path: 'workspaceId',
                    }),
                ]),
            })
        )
    })
})
