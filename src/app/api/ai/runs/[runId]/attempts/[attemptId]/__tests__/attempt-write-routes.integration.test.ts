import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRouteError } from '@/lib/ai/runtime/runtime-errors'

const attemptWriteRouteMocks = vi.hoisted(() => ({
    requireLocalAccessTokenClaims: vi.fn(),
    appendRunEvents: vi.fn(),
    reportRunBlocker: vi.fn(),
    submitRunCompletion: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', async () => {
    const schemas = await import('@/lib/ai/runtime/payload-schemas')

    async function parseJsonBody<T>(
        request: Request,
        schema: {
            safeParse: (value: unknown) =>
                | { success: true; data: T }
                | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } }
        }
    ): Promise<T> {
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
        RunEventsRequestSchema: schemas.RunEventsRequestSchema,
        RunBlockerRequestSchema: schemas.RunBlockerRequestSchema,
        RunCompletionRequestSchema: schemas.RunCompletionRequestSchema,
        jsonResponse,
        parseJsonBody,
        requireLocalAccessTokenClaims: attemptWriteRouteMocks.requireLocalAccessTokenClaims,
        appendRunEvents: attemptWriteRouteMocks.appendRunEvents,
        reportRunBlocker: attemptWriteRouteMocks.reportRunBlocker,
        submitRunCompletion: attemptWriteRouteMocks.submitRunCompletion,
        runtimeRouteErrorResponse,
    }
})

import { POST as eventsPOST } from '../events/route'
import { POST as blockerPOST } from '../blocker/route'
import { POST as completionPOST } from '../completion/route'

describe('attempt write routes integration', () => {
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
        attemptWriteRouteMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)
    })

    it('parses a valid events payload and returns the real serialized ack body', async () => {
        attemptWriteRouteMocks.appendRunEvents.mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                batchId: 'batch_route_integration_1',
                eventCount: 2,
                replayed: true,
            },
        })

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/events', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                batchId: 'batch_route_integration_1',
                idempotencyKey: 'events_route_integration_1',
                contractVersion: '2026-04-15',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                events: [
                    {
                        eventId: 'evt_route_integration_1',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'STAGE_CHANGED',
                        stage: 'ACTING',
                        occurredAt: '2026-04-16T12:00:00.000Z',
                    },
                    {
                        eventId: 'evt_route_integration_2',
                        eventVersion: '1',
                        category: 'DELIVERY',
                        type: 'SUMMARY_UPDATED',
                        occurredAt: '2026-04-16T12:01:00.000Z',
                    },
                ],
            }),
        })

        const response = await eventsPOST(request, context)

        expect(attemptWriteRouteMocks.appendRunEvents).toHaveBeenCalledWith(
            claims,
            'run_1',
            'attempt_1',
            expect.objectContaining({
                batchId: 'batch_route_integration_1',
                idempotencyKey: 'events_route_integration_1',
                contractVersion: '2026-04-15',
            })
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                batchId: 'batch_route_integration_1',
                eventCount: 2,
                replayed: true,
            },
        })
    })

    it('returns a canonical 400 error when the events payload fails schema validation', async () => {
        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/events', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                batchId: 'batch_route_integration_2',
                idempotencyKey: 'events_route_integration_2',
                contractVersion: '2026-04-15',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                events: [],
            }),
        })

        const response = await eventsPOST(request, context)

        expect(attemptWriteRouteMocks.appendRunEvents).not.toHaveBeenCalled()
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toEqual(
            expect.objectContaining({
                error: '请求参数不合法',
                details: expect.arrayContaining([
                    expect.objectContaining({
                        path: 'events',
                    }),
                ]),
            })
        )
    })

    it('parses a valid blocker payload and returns the real serialized ack body', async () => {
        attemptWriteRouteMocks.reportRunBlocker.mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                replayed: true,
            },
        })

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/blocker', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'blocker_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
                details: {
                    missingScope: 'repo',
                },
            }),
        })

        const response = await blockerPOST(request, context)

        expect(attemptWriteRouteMocks.reportRunBlocker).toHaveBeenCalledWith(
            claims,
            'run_1',
            'attempt_1',
            {
                idempotencyKey: 'blocker_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
                details: {
                    missingScope: 'repo',
                },
            }
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                replayed: true,
            },
        })
    })

    it('maps blocker runtime errors through the canonical route error response', async () => {
        attemptWriteRouteMocks.reportRunBlocker.mockRejectedValue(
            new RuntimeRouteError(409, '当前 attempt 不处于可写 blocker 状态')
        )

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/blocker', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'blocker_route_integration_2',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
            }),
        })

        const response = await blockerPOST(request, context)

        expect(response.status).toBe(409)
        await expect(response.json()).resolves.toEqual({
            error: '当前 attempt 不处于可写 blocker 状态',
        })
    })

    it('parses a valid completion payload and returns the real serialized ack body', async () => {
        attemptWriteRouteMocks.submitRunCompletion.mockResolvedValue({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })

        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/completion', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'completion_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Delivered through route integration',
                confidence: 0.97,
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated patch before merge',
                artifactsComplete: true,
            }),
        })

        const response = await completionPOST(request, context)

        expect(attemptWriteRouteMocks.submitRunCompletion).toHaveBeenCalledWith(
            claims,
            'run_1',
            'attempt_1',
            {
                idempotencyKey: 'completion_route_integration_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                confidence: 0.97,
                summary: 'Delivered through route integration',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated patch before merge',
                artifactsComplete: true,
            }
        )
        expect(response.status).toBe(200)
        await expect(response.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })
    })

    it('returns a canonical 400 error when the completion payload fails schema validation', async () => {
        const request = new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/completion', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                idempotencyKey: 'completion_route_integration_2',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'NOT_A_REAL_OUTCOME',
                summary: 'Delivered through route integration',
            }),
        })

        const response = await completionPOST(request, context)

        expect(attemptWriteRouteMocks.submitRunCompletion).not.toHaveBeenCalled()
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toEqual(
            expect.objectContaining({
                error: '请求参数不合法',
                details: expect.arrayContaining([
                    expect.objectContaining({
                        path: 'outcomeStatus',
                    }),
                ]),
            })
        )
    })
})
