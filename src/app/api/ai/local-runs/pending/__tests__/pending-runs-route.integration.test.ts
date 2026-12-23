import { beforeEach, describe, expect, it, vi } from 'vitest'

const pendingRouteIntegrationMocks = vi.hoisted(() => ({
    requireLocalAccessTokenClaims: vi.fn(),
    listPendingLocalRuns: vi.fn(),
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
        PendingLocalRunsQuerySchema: schemas.PendingLocalRunsQuerySchema,
        PendingLocalRunsResponseSchema: schemas.PendingLocalRunsResponseSchema,
        jsonResponse,
        listPendingLocalRuns: pendingRouteIntegrationMocks.listPendingLocalRuns,
        parseSearchParams,
        requireLocalAccessTokenClaims: pendingRouteIntegrationMocks.requireLocalAccessTokenClaims,
        runtimeRouteErrorResponse,
    }
})

import { GET } from '../route'

describe('pending local runs route integration', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        pendingRouteIntegrationMocks.requireLocalAccessTokenClaims.mockResolvedValue({
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
        })
    })

    it('parses workspaceId from the real query string and serializes the real response body', async () => {
        pendingRouteIntegrationMocks.listPendingLocalRuns.mockResolvedValue({
            items: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    taskTitle: 'Validate pending route integration',
                    employeeId: 'employee_1',
                    employeeName: 'Runtime Worker',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    createdAt: '2026-04-16T12:00:00.000Z',
                },
            ],
        })

        const request = new Request('http://localhost/api/ai/local-runs/pending?workspaceId=workspace_1', {
            method: 'GET',
        })

        const response = await GET(request)

        expect(pendingRouteIntegrationMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(
            request,
            'runtime.pending.read'
        )
        expect(pendingRouteIntegrationMocks.listPendingLocalRuns).toHaveBeenCalledWith(
            {
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
            },
            'workspace_1'
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            items: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    taskTitle: 'Validate pending route integration',
                    employeeId: 'employee_1',
                    employeeName: 'Runtime Worker',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    createdAt: '2026-04-16T12:00:00.000Z',
                },
            ],
        })
    })

    it('returns a canonical 400 error when workspaceId is missing from the query string', async () => {
        const request = new Request('http://localhost/api/ai/local-runs/pending', {
            method: 'GET',
        })

        const response = await GET(request)

        expect(pendingRouteIntegrationMocks.listPendingLocalRuns).not.toHaveBeenCalled()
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
