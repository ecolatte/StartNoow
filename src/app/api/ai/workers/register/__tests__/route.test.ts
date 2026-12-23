import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    WorkerRegistrationRequestSchema: { name: 'WorkerRegistrationRequestSchema' },
    WorkerRegistrationResponseSchema: { name: 'WorkerRegistrationResponseSchema' },
    requireLocalAccessTokenClaims: vi.fn(),
    parseJsonBody: vi.fn(),
    registerWorker: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    WorkerRegistrationRequestSchema: runtimeMocks.WorkerRegistrationRequestSchema,
    WorkerRegistrationResponseSchema: runtimeMocks.WorkerRegistrationResponseSchema,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    parseJsonBody: runtimeMocks.parseJsonBody,
    registerWorker: runtimeMocks.registerWorker,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { POST } from '../route'

describe('worker register api route', () => {
    const claims = {
        tokenId: 'token_1',
        workspaceId: 'workspace_1',
        userId: 'user_1',
        employeeId: 'employee_1',
        scopes: [],
        expiresAt: new Date('2026-05-01T00:00:00.000Z'),
    }
    const payload = {
        workspaceId: 'workspace_1',
        client: {
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
        },
        pickupSource: 'startnoow_runtime_mcp',
        status: 'STARTING',
        summary: 'Worker starting.',
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('registers the worker through the runtime service', async () => {
        const responsePayload = {
            workerId: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            clientId: 'codex-worker-01',
            status: 'STARTING',
            effectiveStatus: 'STARTING',
            heartbeatIntervalMs: 15000,
            policyRevision: 1,
            autoPickupEnabled: false,
            serverTime: '2026-04-26T03:00:00.000Z',
        }
        runtimeMocks.registerWorker.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/workers/register', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(request, runtimeMocks.WorkerRegistrationRequestSchema)
        expect(runtimeMocks.registerWorker).toHaveBeenCalledWith(claims, payload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerRegistrationResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('maps registration failures through runtime route error response', async () => {
        const error = new Error('register failed')
        runtimeMocks.registerWorker.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/workers/register', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] register worker failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] register worker failed',
        })
    })
})
