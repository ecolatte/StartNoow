import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    PickupRequestSchema: { name: 'PickupRequestSchema' },
    PickupResponseSchema: { name: 'PickupResponseSchema' },
    RunBundleResponseSchema: { name: 'RunBundleResponseSchema' },
    LeaseRenewRequestSchema: { name: 'LeaseRenewRequestSchema' },
    LeaseReleaseRequestSchema: { name: 'LeaseReleaseRequestSchema' },
    LeaseMutationResponseSchema: { name: 'LeaseMutationResponseSchema' },
    RunPreflightRequestSchema: { name: 'RunPreflightRequestSchema' },
    RunEventsRequestSchema: { name: 'RunEventsRequestSchema' },
    RunBlockerRequestSchema: { name: 'RunBlockerRequestSchema' },
    RunArtifactsRequestSchema: { name: 'RunArtifactsRequestSchema' },
    RunCompletionRequestSchema: { name: 'RunCompletionRequestSchema' },
    AttemptActionAckResponseSchema: { name: 'AttemptActionAckResponseSchema' },
    requireLocalAccessTokenClaims: vi.fn(),
    parseJsonBody: vi.fn(),
    pickupRunAttempt: vi.fn(),
    getRunBundle: vi.fn(),
    renewRunAttemptLease: vi.fn(),
    releaseRunAttemptLease: vi.fn(),
    reportRunPreflight: vi.fn(),
    appendRunEvents: vi.fn(),
    reportRunBlocker: vi.fn(),
    uploadRunArtifacts: vi.fn(),
    submitRunCompletion: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
    LOCAL_ACCESS_TOKEN_SCOPES: {
        ATTEMPT_READ: 'runtime.attempt.read',
        ATTEMPT_PICKUP: 'runtime.attempt.pickup',
        ATTEMPT_WRITE: 'runtime.attempt.write',
    },
}))

const {
    PickupRequestSchema,
    PickupResponseSchema,
    RunBundleResponseSchema,
    LeaseRenewRequestSchema,
    LeaseReleaseRequestSchema,
    LeaseMutationResponseSchema,
    RunPreflightRequestSchema,
    RunEventsRequestSchema,
    RunBlockerRequestSchema,
    RunArtifactsRequestSchema,
    RunCompletionRequestSchema,
    AttemptActionAckResponseSchema,
    requireLocalAccessTokenClaims,
    parseJsonBody,
    pickupRunAttempt,
    getRunBundle,
    renewRunAttemptLease,
    releaseRunAttemptLease,
    reportRunPreflight,
    appendRunEvents,
    reportRunBlocker,
    uploadRunArtifacts,
    submitRunCompletion,
    jsonResponse,
    runtimeRouteErrorResponse,
    LOCAL_ACCESS_TOKEN_SCOPES,
} = runtimeMocks

vi.mock('@/lib/ai/runtime', () => ({
    LOCAL_ACCESS_TOKEN_SCOPES: runtimeMocks.LOCAL_ACCESS_TOKEN_SCOPES,
    requireLocalAccessTokenClaims: runtimeMocks.requireLocalAccessTokenClaims,
    parseJsonBody: runtimeMocks.parseJsonBody,
    pickupRunAttempt: runtimeMocks.pickupRunAttempt,
    getRunBundle: runtimeMocks.getRunBundle,
    renewRunAttemptLease: runtimeMocks.renewRunAttemptLease,
    releaseRunAttemptLease: runtimeMocks.releaseRunAttemptLease,
    reportRunPreflight: runtimeMocks.reportRunPreflight,
    appendRunEvents: runtimeMocks.appendRunEvents,
    reportRunBlocker: runtimeMocks.reportRunBlocker,
    uploadRunArtifacts: runtimeMocks.uploadRunArtifacts,
    submitRunCompletion: runtimeMocks.submitRunCompletion,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    PickupRequestSchema: runtimeMocks.PickupRequestSchema,
    PickupResponseSchema: runtimeMocks.PickupResponseSchema,
    RunBundleResponseSchema: runtimeMocks.RunBundleResponseSchema,
    LeaseRenewRequestSchema: runtimeMocks.LeaseRenewRequestSchema,
    LeaseReleaseRequestSchema: runtimeMocks.LeaseReleaseRequestSchema,
    LeaseMutationResponseSchema: runtimeMocks.LeaseMutationResponseSchema,
    RunPreflightRequestSchema: runtimeMocks.RunPreflightRequestSchema,
    RunEventsRequestSchema: runtimeMocks.RunEventsRequestSchema,
    RunBlockerRequestSchema: runtimeMocks.RunBlockerRequestSchema,
    RunArtifactsRequestSchema: runtimeMocks.RunArtifactsRequestSchema,
    RunCompletionRequestSchema: runtimeMocks.RunCompletionRequestSchema,
    AttemptActionAckResponseSchema: runtimeMocks.AttemptActionAckResponseSchema,
}))

import { GET as bundleGET } from '../bundle/route'
import { POST as pickupPOST } from '../pickup/route'
import { POST as renewPOST } from '../lease/renew/route'
import { POST as releasePOST } from '../lease/release/route'
import { POST as preflightPOST } from '../preflight/route'
import { POST as eventsPOST } from '../events/route'
import { POST as blockerPOST } from '../blocker/route'
import { POST as artifactsPOST } from '../artifacts/route'
import { POST as completionPOST } from '../completion/route'

type MockFn = ReturnType<typeof vi.fn>

interface RouteCase {
    name: string
    method: 'GET' | 'POST'
    handler: (request: Request, context: { params: { runId: string; attemptId: string } }) => Promise<unknown>
    scope: string
    requestSchema?: Record<string, string>
    responseSchema: Record<string, string>
    serviceFn: MockFn
}

const claims = {
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
}

const payload = {
    idempotencyKey: 'payload_1',
}

const context = {
    params: {
        runId: 'run_1',
        attemptId: 'attempt_1',
    },
}

const routeCases: RouteCase[] = [
    {
        name: 'pickup',
        method: 'POST',
        handler: pickupPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_PICKUP,
        requestSchema: PickupRequestSchema,
        responseSchema: PickupResponseSchema,
        serviceFn: pickupRunAttempt,
    },
    {
        name: 'bundle',
        method: 'GET',
        handler: bundleGET,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_READ,
        responseSchema: RunBundleResponseSchema,
        serviceFn: getRunBundle,
    },
    {
        name: 'lease renew',
        method: 'POST',
        handler: renewPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: LeaseRenewRequestSchema,
        responseSchema: LeaseMutationResponseSchema,
        serviceFn: renewRunAttemptLease,
    },
    {
        name: 'lease release',
        method: 'POST',
        handler: releasePOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: LeaseReleaseRequestSchema,
        responseSchema: LeaseMutationResponseSchema,
        serviceFn: releaseRunAttemptLease,
    },
    {
        name: 'preflight',
        method: 'POST',
        handler: preflightPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: RunPreflightRequestSchema,
        responseSchema: AttemptActionAckResponseSchema,
        serviceFn: reportRunPreflight,
    },
    {
        name: 'events',
        method: 'POST',
        handler: eventsPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: RunEventsRequestSchema,
        responseSchema: AttemptActionAckResponseSchema,
        serviceFn: appendRunEvents,
    },
    {
        name: 'blocker',
        method: 'POST',
        handler: blockerPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: RunBlockerRequestSchema,
        responseSchema: AttemptActionAckResponseSchema,
        serviceFn: reportRunBlocker,
    },
    {
        name: 'artifacts',
        method: 'POST',
        handler: artifactsPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: RunArtifactsRequestSchema,
        responseSchema: AttemptActionAckResponseSchema,
        serviceFn: uploadRunArtifacts,
    },
    {
        name: 'completion',
        method: 'POST',
        handler: completionPOST,
        scope: LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE,
        requestSchema: RunCompletionRequestSchema,
        responseSchema: AttemptActionAckResponseSchema,
        serviceFn: submitRunCompletion,
    },
]

describe('attempt api routes', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        requireLocalAccessTokenClaims.mockResolvedValue(claims)
        parseJsonBody.mockResolvedValue(payload)
        jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it.each(routeCases)('wires %s route claims, payload, and runtime service correctly', async routeCase => {
        const responsePayload = {
            route: routeCase.name,
        }
        routeCase.serviceFn.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/runtime', {
            method: routeCase.method,
            body: routeCase.method === 'POST' ? '{}' : undefined,
        })

        const result = await routeCase.handler(request, context)

        expect(requireLocalAccessTokenClaims).toHaveBeenCalledWith(request, routeCase.scope)

        if (routeCase.requestSchema) {
            expect(parseJsonBody).toHaveBeenCalledWith(request, routeCase.requestSchema)
            expect(routeCase.serviceFn).toHaveBeenCalledWith(
                claims,
                context.params.runId,
                context.params.attemptId,
                payload
            )
        } else {
            expect(parseJsonBody).not.toHaveBeenCalled()
            expect(routeCase.serviceFn).toHaveBeenCalledWith(
                claims,
                context.params.runId,
                context.params.attemptId
            )
        }

        expect(jsonResponse).toHaveBeenCalledWith(routeCase.responseSchema, responsePayload)
        expect(result).toEqual({ response: responsePayload })
    })

    it('returns runtime error responses for pickup failures', async () => {
        const error = new Error('pickup failed')
        pickupRunAttempt.mockRejectedValue(error)
        const request = new Request('http://localhost/api/runtime', {
            method: 'POST',
            body: '{}',
        })

        const result = await pickupPOST(request, context)

        expect(runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] pickup run attempt failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] pickup run attempt failed',
        })
    })

    it('returns runtime error responses for bundle lookup failures', async () => {
        const error = new Error('bundle failed')
        getRunBundle.mockRejectedValue(error)
        const request = new Request('http://localhost/api/runtime', {
            method: 'GET',
        })

        const result = await bundleGET(request, context)

        expect(runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] get run bundle failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] get run bundle failed',
        })
    })
})
