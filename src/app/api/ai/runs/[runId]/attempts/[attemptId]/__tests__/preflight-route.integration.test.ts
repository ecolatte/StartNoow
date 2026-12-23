import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRouteError } from '@/lib/ai/runtime/runtime-errors'

const routeIntegrationMocks = vi.hoisted(() => ({
    requireLocalAccessTokenClaims: vi.fn(),
    reportRunPreflight: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', async () => {
    const schemas = await import('@/lib/ai/runtime/payload-schemas')
    const { RuntimeRouteError } = await import('@/lib/ai/runtime/runtime-errors')

    async function parseJsonBody<T>(request: Request, schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } } }): Promise<T> {
        let body: unknown

        try {
            body = await request.json()
        } catch {
            throw new RuntimeRouteError(400, '请求体必须是有效的 JSON')
        }

        const parsed = schema.safeParse(body)
        if (!parsed.success) {
            throw new RuntimeRouteError(
                400,
                '请求参数不合法',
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
        AttemptActionAckResponseSchema: schemas.AttemptActionAckResponseSchema,
        LOCAL_ACCESS_TOKEN_SCOPES: {
            ATTEMPT_WRITE: 'runtime.attempt.write',
        },
        RunPreflightRequestSchema: schemas.RunPreflightRequestSchema,
        jsonResponse,
        parseJsonBody,
        requireLocalAccessTokenClaims: routeIntegrationMocks.requireLocalAccessTokenClaims,
        reportRunPreflight: routeIntegrationMocks.reportRunPreflight,
        runtimeRouteErrorResponse,
    }
})

import { POST } from '../preflight/route'

describe('preflight api route integration', () => {
    const claims = {
        workspaceId: 'workspace_1',
        employeeId: 'employee_1',
    }

    const context = {
        params: {
            runId: 'run_1',
            attemptId: 'attempt_1',
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        routeIntegrationMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)
    })

    it('parses a valid preflight payload and returns the real json response body', async () => {
        routeIntegrationMocks.reportRunPreflight.mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'PASSED',
                checkCount: 1,
                replayed: true,
            },
        })

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/preflight', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'preflight_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'PASSED',
                checks: [
                    {
                        code: 'LOCAL_REPOSITORY_READY',
                        status: 'PASSED',
                        message: 'Repository is ready',
                    },
                ],
            }),
        })

        const response = await POST(request, context)

        expect(routeIntegrationMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request, 'runtime.attempt.write')
        expect(routeIntegrationMocks.reportRunPreflight).toHaveBeenCalledWith(
            claims,
            'run_1',
            'attempt_1',
            {
                idempotencyKey: 'preflight_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'PASSED',
                checks: [
                    {
                        code: 'LOCAL_REPOSITORY_READY',
                        status: 'PASSED',
                        message: 'Repository is ready',
                    },
                ],
            }
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'PASSED',
                checkCount: 1,
                replayed: true,
            },
        })
    })

    it('returns a canonical 400 error when the request payload fails schema validation', async () => {
        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/preflight', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'preflight_route_integration_2',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'NOT_A_REAL_STATUS',
                checks: [],
            }),
        })

        const response = await POST(request, context)

        expect(routeIntegrationMocks.reportRunPreflight).not.toHaveBeenCalled()
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toEqual(
            expect.objectContaining({
                error: '请求参数不合法',
                details: expect.arrayContaining([
                    expect.objectContaining({
                        path: 'status',
                    }),
                ]),
            })
        )
    })

    it('maps runtime service errors through the canonical route error response', async () => {
        routeIntegrationMocks.reportRunPreflight.mockRejectedValue(
            new RuntimeRouteError(409, '当前 attempt 写窗口已失效')
        )

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/preflight', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'preflight_route_integration_3',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'PASSED',
                checks: [],
            }),
        })

        const response = await POST(request, context)

        expect(response.status).toBe(409)
        await expect(response.json()).resolves.toEqual({
            error: '当前 attempt 写窗口已失效',
        })
    })
})
