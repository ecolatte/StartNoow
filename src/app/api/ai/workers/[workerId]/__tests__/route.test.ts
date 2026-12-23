import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    WorkerHeartbeatRequestSchema: { name: 'WorkerHeartbeatRequestSchema' },
    WorkerHeartbeatResponseSchema: { name: 'WorkerHeartbeatResponseSchema' },
    WorkerPolicyResponseSchema: { name: 'WorkerPolicyResponseSchema' },
    WorkerPauseRequestSchema: { name: 'WorkerPauseRequestSchema' },
    WorkerDrainRequestSchema: { name: 'WorkerDrainRequestSchema' },
    WorkerControlActionResponseSchema: { name: 'WorkerControlActionResponseSchema' },
    WorkerStatusResponseSchema: { name: 'WorkerStatusResponseSchema' },
    requireLocalAccessTokenClaims: vi.fn(),
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    heartbeatWorker: vi.fn(),
    getWorkerPolicy: vi.fn(),
    getWorkerStatusForLocalToken: vi.fn(),
    getWorkerStatusForSessionUser: vi.fn(),
    pauseWorker: vi.fn(),
    resumeWorker: vi.fn(),
    drainWorker: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    WorkerHeartbeatRequestSchema: runtimeMocks.WorkerHeartbeatRequestSchema,
    WorkerHeartbeatResponseSchema: runtimeMocks.WorkerHeartbeatResponseSchema,
    WorkerPolicyResponseSchema: runtimeMocks.WorkerPolicyResponseSchema,
    WorkerPauseRequestSchema: runtimeMocks.WorkerPauseRequestSchema,
    WorkerDrainRequestSchema: runtimeMocks.WorkerDrainRequestSchema,
    WorkerControlActionResponseSchema: runtimeMocks.WorkerControlActionResponseSchema,
    WorkerStatusResponseSchema: runtimeMocks.WorkerStatusResponseSchema,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    heartbeatWorker: runtimeMocks.heartbeatWorker,
    getWorkerPolicy: runtimeMocks.getWorkerPolicy,
    getWorkerStatusForLocalToken: runtimeMocks.getWorkerStatusForLocalToken,
    getWorkerStatusForSessionUser: runtimeMocks.getWorkerStatusForSessionUser,
    pauseWorker: runtimeMocks.pauseWorker,
    resumeWorker: runtimeMocks.resumeWorker,
    drainWorker: runtimeMocks.drainWorker,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

import { GET as statusGET } from '../route'
import { POST as heartbeatPOST } from '../heartbeat/route'
import { GET as policyGET } from '../policy/route'
import { POST as pausePOST } from '../pause/route'
import { POST as resumePOST } from '../resume/route'
import { POST as drainPOST } from '../drain/route'

describe('worker scoped api routes', () => {
    const claims = {
        tokenId: 'token_1',
        workspaceId: 'workspace_1',
        userId: 'user_1',
        employeeId: 'employee_1',
        scopes: [],
        expiresAt: new Date('2026-05-01T00:00:00.000Z'),
    }
    const context = {
        params: {
            workerId: 'worker_1',
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue({
            status: 'BUSY',
            summary: 'running',
        })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('returns worker status for a local token caller when authorization is present', async () => {
        const responsePayload = {
            workerId: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            employeeName: null,
            pickupSource: 'startnoow_runtime_mcp',
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
            skillVersion: null,
            hostLabel: 'Alan-MacBook-Pro',
            os: 'macOS',
            status: 'IDLE',
            effectiveStatus: 'IDLE',
            summary: 'idle',
            currentRunId: null,
            currentAttemptId: null,
            lastHeartbeatAt: '2026-04-26T03:00:00.000Z',
            lastSeenAt: '2026-04-26T03:00:00.000Z',
            lastStartedAt: '2026-04-26T03:00:00.000Z',
            lastStoppedAt: null,
        }
        runtimeMocks.getWorkerStatusForLocalToken.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/workers/worker_1', {
            headers: {
                authorization: 'Bearer local-token',
            },
        })

        const result = await statusGET(request, context)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request)
        expect(runtimeMocks.getWorkerStatusForLocalToken).toHaveBeenCalledWith(claims, 'worker_1')
        expect(runtimeMocks.requireSessionUserId).not.toHaveBeenCalled()
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerStatusResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('falls back to session auth for worker status when no local token is provided', async () => {
        const responsePayload = {
            workerId: 'worker_1',
        }
        runtimeMocks.getWorkerStatusForSessionUser.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/workers/worker_1')

        const result = await statusGET(request, context)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.getWorkerStatusForSessionUser).toHaveBeenCalledWith('user_1', 'worker_1')
        expect(runtimeMocks.requireLocalAccessTokenClaims).not.toHaveBeenCalled()
        expect(result).toEqual({ response: responsePayload })
    })

    it('wires heartbeat to the runtime service', async () => {
        const payload = {
            status: 'BUSY',
            summary: 'running',
            runId: 'run_1',
            attemptId: 'attempt_1',
        }
        const responsePayload = {
            ack: true,
            workerId: 'worker_1',
            workerStatus: 'BUSY',
            effectiveStatus: 'BUSY',
            nextHeartbeatAfterMs: 15000,
            policyRevision: 2,
            serverTime: '2026-04-26T03:00:00.000Z',
            serverDirectives: {
                pauseRequested: false,
                drainRequested: false,
                fallbackToManualSuggested: false,
            },
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.heartbeatWorker.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/workers/worker_1/heartbeat', {
            method: 'POST',
            body: '{}',
        })

        const result = await heartbeatPOST(request, context)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(request, runtimeMocks.WorkerHeartbeatRequestSchema)
        expect(runtimeMocks.heartbeatWorker).toHaveBeenCalledWith(claims, 'worker_1', payload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerHeartbeatResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('returns the current worker policy for the local token caller', async () => {
        const responsePayload = {
            workerId: 'worker_1',
            workspaceId: 'workspace_1',
            policyRevision: 2,
            enabled: true,
            autoPickupEnabled: false,
            mode: 'MANUAL_PICKUP_ONLY',
            pauseRequested: false,
            drainRequested: false,
            allowedEmployeeIds: ['employee_1'],
            allowedRepositoryIds: [],
            allowedRuntimeProfileIds: [],
            maxConcurrentRuns: 1,
            maxConcurrentRunsPerRepository: 1,
            cooldownPolicy: {
                consecutiveFailureLimit: 3,
                cooldownMinutes: 15,
            },
            retryPolicy: {
                maxRetryCount: 3,
            },
            fallbackPolicy: {
                fallbackToManualWhenPausedOrDrained: true,
                askHumanOnBlocked: true,
            },
            updatedAt: '2026-04-26T03:00:00.000Z',
        }
        runtimeMocks.getWorkerPolicy.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/workers/worker_1/policy', {
            headers: {
                authorization: 'Bearer local-token',
            },
        })

        const result = await policyGET(request, context)

        expect(runtimeMocks.requireLocalAccessTokenClaims).toHaveBeenCalledWith(request)
        expect(runtimeMocks.getWorkerPolicy).toHaveBeenCalledWith(claims, 'worker_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerPolicyResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('wires pause, resume, and drain control actions through session auth', async () => {
        const pausePayload = {
            reason: 'Pause worker',
            effectiveMode: 'NO_NEW_PICKUPS',
        }
        const drainPayload = {
            reason: 'Drain worker',
        }
        const pauseResponse = {
            workerId: 'worker_1',
            status: 'IDLE',
            controlState: 'PAUSED',
            effectiveAt: '2026-04-26T03:10:00.000Z',
            policyRevision: 2,
        }
        const resumeResponse = {
            workerId: 'worker_1',
            status: 'IDLE',
            controlState: 'RUNNING',
            effectiveAt: '2026-04-26T03:12:00.000Z',
            policyRevision: 3,
        }
        const drainResponse = {
            workerId: 'worker_1',
            status: 'IDLE',
            controlState: 'DRAINING',
            effectiveAt: '2026-04-26T03:15:00.000Z',
            policyRevision: 4,
        }
        runtimeMocks.pauseWorker.mockResolvedValue(pauseResponse)
        runtimeMocks.resumeWorker.mockResolvedValue(resumeResponse)
        runtimeMocks.drainWorker.mockResolvedValue(drainResponse)

        const pauseRequest = new Request('http://localhost/api/ai/workers/worker_1/pause', {
            method: 'POST',
            body: '{}',
        })
        const drainRequest = new Request('http://localhost/api/ai/workers/worker_1/drain', {
            method: 'POST',
            body: '{}',
        })
        const resumeRequest = new Request('http://localhost/api/ai/workers/worker_1/resume', {
            method: 'POST',
        })

        runtimeMocks.parseJsonBody
            .mockResolvedValueOnce(pausePayload)
            .mockResolvedValueOnce(drainPayload)

        const pauseResult = await pausePOST(pauseRequest, context)
        const resumeResult = await resumePOST(resumeRequest, context)
        const drainResult = await drainPOST(drainRequest, context)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(3)
        expect(runtimeMocks.pauseWorker).toHaveBeenCalledWith('user_1', 'worker_1', pausePayload)
        expect(runtimeMocks.resumeWorker).toHaveBeenCalledWith('user_1', 'worker_1')
        expect(runtimeMocks.drainWorker).toHaveBeenCalledWith('user_1', 'worker_1', drainPayload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerControlActionResponseSchema,
            pauseResponse
        )
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerControlActionResponseSchema,
            resumeResponse
        )
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.WorkerControlActionResponseSchema,
            drainResponse
        )
        expect(pauseResult).toEqual({ response: pauseResponse })
        expect(resumeResult).toEqual({ response: resumeResponse })
        expect(drainResult).toEqual({ response: drainResponse })
    })
})
