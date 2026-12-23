import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRouteError } from '@/lib/ai/runtime/runtime-errors'

const blockedTransportState = vi.hoisted(() => ({
    phase: 'DISPATCHED' as 'DISPATCHED' | 'LEASED' | 'BLOCKED',
}))

const blockedTransportMocks = vi.hoisted(() => ({
    requireLocalAccessTokenClaims: vi.fn(),
    pickupRunAttempt: vi.fn(),
    getRunBundle: vi.fn(),
    reportRunPreflight: vi.fn(),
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
        LOCAL_ACCESS_TOKEN_SCOPES: {
            ATTEMPT_READ: 'runtime.attempt.read',
            ATTEMPT_PICKUP: 'runtime.attempt.pickup',
            ATTEMPT_WRITE: 'runtime.attempt.write',
        },
        PickupRequestSchema: schemas.PickupRequestSchema,
        PickupResponseSchema: schemas.PickupResponseSchema,
        RunBundleResponseSchema: schemas.RunBundleResponseSchema,
        RunPreflightRequestSchema: schemas.RunPreflightRequestSchema,
        RunBlockerRequestSchema: schemas.RunBlockerRequestSchema,
        RunCompletionRequestSchema: schemas.RunCompletionRequestSchema,
        AttemptActionAckResponseSchema: schemas.AttemptActionAckResponseSchema,
        parseJsonBody,
        jsonResponse,
        runtimeRouteErrorResponse,
        requireLocalAccessTokenClaims: blockedTransportMocks.requireLocalAccessTokenClaims,
        pickupRunAttempt: blockedTransportMocks.pickupRunAttempt,
        getRunBundle: blockedTransportMocks.getRunBundle,
        reportRunPreflight: blockedTransportMocks.reportRunPreflight,
        reportRunBlocker: blockedTransportMocks.reportRunBlocker,
        submitRunCompletion: blockedTransportMocks.submitRunCompletion,
    }
})

import { POST as pickupPOST } from '../pickup/route'
import { GET as bundleGET } from '../bundle/route'
import { POST as preflightPOST } from '../preflight/route'
import { POST as blockerPOST } from '../blocker/route'
import { POST as completionPOST } from '../completion/route'

describe('blocked transport route integration', () => {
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
        blockedTransportState.phase = 'DISPATCHED'
        blockedTransportMocks.requireLocalAccessTokenClaims.mockResolvedValue(claims)

        blockedTransportMocks.pickupRunAttempt.mockImplementation(async (_claims, runId, attemptId, payload) => {
            expect(payload).toEqual({
                workspaceId: 'workspace_1',
                contractVersion: '2026-04-15',
                idempotencyKey: 'pickup_route_blocked_flow_1',
                pickupSource: 'startnoow_runtime_mcp',
                client: {
                    tool: 'claude_code',
                    clientId: 'client_1',
                    clientVersion: '1.0.0',
                },
            })

            blockedTransportState.phase = 'LEASED'

            return {
                runId,
                attemptId,
                attemptNo: 1,
                runStatus: 'ACTIVE',
                attemptStatus: 'LEASED',
                lease: {
                    pickupLeaseVersion: 1,
                    leaseStatus: 'LEASED',
                    leaseAcquiredAt: '2026-04-20T10:00:00.000Z',
                    leaseExpiresAt: '2026-04-20T10:15:00.000Z',
                },
            }
        })

        blockedTransportMocks.getRunBundle.mockImplementation(async (_claims, runId, attemptId) => {
            if (blockedTransportState.phase === 'DISPATCHED') {
                throw new RuntimeRouteError(409, '当前 attempt 尚未 pickup，不能获取 bundle')
            }

            return {
                bundleId: 'bundle_route_blocked_1',
                runId,
                attemptId,
                attemptNo: 1,
                contractVersion: '2026-04-15',
                issuedAt: '2026-04-20T10:00:10.000Z',
                bundleSequence: 1,
                pickupLeaseVersion: 1,
                envelope: {
                    runId,
                    attemptId,
                    attemptNo: 1,
                    taskId: 'task_1',
                    employeeId: 'employee_1',
                    executionThreadId: 'thread_1',
                    executionPlane: 'USER_LOCAL',
                    hostType: 'USER_LOCAL_HOST',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runtimeProfileId: 'profile_1',
                    goal: 'Validate blocked transport route integration',
                    compiledAt: '2026-04-20T10:00:10.000Z',
                    idempotencyKey: 'bundle_route_blocked_1',
                    permissionPreset: 'RECOMMENDED',
                    guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                    capabilityBundle: {
                        fileReadScope: 'REPO_ONLY',
                        fileWriteScope: 'REPO_ONLY',
                        allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                        blockedCommandProfiles: ['install', 'deploy'],
                        networkProfiles: ['repo-default', 'selected-registries'],
                        allowLocalBranchDelivery: true,
                        allowPatchArtifactDelivery: true,
                        allowRemotePush: false,
                        secretScopes: ['project:default'],
                        installDependencies: false,
                        runBuildCommands: false,
                        runTestCommands: true,
                    },
                },
                eventIngestPolicy: {
                    requiresPickupLeaseVersion: true,
                    requiresBundleSequence: true,
                },
            }
        })

        blockedTransportMocks.reportRunPreflight.mockImplementation(async (_claims, runId, attemptId, payload) => {
            if (blockedTransportState.phase !== 'LEASED') {
                throw new RuntimeRouteError(409, '当前 attempt 不处于可写 preflight 状态')
            }

            expect(payload).toEqual({
                idempotencyKey: 'preflight_route_blocked_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'BLOCKED',
                checks: [
                    {
                        code: 'MISSING_GIT_CREDENTIAL',
                        status: 'BLOCKED',
                        message: 'Git credential is missing for push',
                    },
                ],
            })

            blockedTransportState.phase = 'BLOCKED'

            return {
                accepted: true,
                runId,
                attemptId,
                details: {
                    status: 'BLOCKED',
                    checkCount: 1,
                    replayed: true,
                },
            }
        })

        blockedTransportMocks.reportRunBlocker.mockImplementation(async (_claims, runId, attemptId, payload) => {
            if (blockedTransportState.phase !== 'BLOCKED') {
                throw new RuntimeRouteError(409, '请先上报 BLOCKED preflight')
            }

            expect(payload).toEqual({
                idempotencyKey: 'blocker_route_blocked_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
                details: {
                    missingScope: 'repo',
                    nextAction: 'configure git credential',
                },
            })

            return {
                accepted: true,
                runId,
                attemptId,
                details: {
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    replayed: true,
                },
            }
        })

        blockedTransportMocks.submitRunCompletion.mockImplementation(async () => {
            throw new RuntimeRouteError(409, 'BLOCKED preflight 的 attempt 不能直接提交 completion')
        })
    })

    it('runs the pickup -> bundle -> blocked preflight -> blocker route chain and rejects direct completion', async () => {
        const pickupResponse = await pickupPOST(
            new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/pickup', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    workspaceId: 'workspace_1',
                    contractVersion: '2026-04-15',
                    idempotencyKey: 'pickup_route_blocked_flow_1',
                    pickupSource: 'startnoow_runtime_mcp',
                    client: {
                        tool: 'claude_code',
                        clientId: 'client_1',
                        clientVersion: '1.0.0',
                    },
                }),
            }),
            context
        )

        expect(pickupResponse.status).toBe(200)
        await expect(pickupResponse.json()).resolves.toEqual({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            runStatus: 'ACTIVE',
            attemptStatus: 'LEASED',
            lease: {
                pickupLeaseVersion: 1,
                leaseStatus: 'LEASED',
                leaseAcquiredAt: '2026-04-20T10:00:00.000Z',
                leaseExpiresAt: '2026-04-20T10:15:00.000Z',
            },
        })

        const bundleResponse = await bundleGET(
            new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/bundle'),
            context
        )

        expect(bundleResponse.status).toBe(200)
        await expect(bundleResponse.json()).resolves.toEqual(
            expect.objectContaining({
                bundleId: 'bundle_route_blocked_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                bundleSequence: 1,
                pickupLeaseVersion: 1,
                envelope: expect.objectContaining({
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                }),
                eventIngestPolicy: {
                    requiresPickupLeaseVersion: true,
                    requiresBundleSequence: true,
                },
            })
        )

        const preflightResponse = await preflightPOST(
            new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/preflight', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    idempotencyKey: 'preflight_route_blocked_flow_1',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    status: 'BLOCKED',
                    checks: [
                        {
                            code: 'MISSING_GIT_CREDENTIAL',
                            status: 'BLOCKED',
                            message: 'Git credential is missing for push',
                        },
                    ],
                }),
            }),
            context
        )

        expect(preflightResponse.status).toBe(200)
        await expect(preflightResponse.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'BLOCKED',
                checkCount: 1,
                replayed: true,
            },
        })

        const blockerResponse = await blockerPOST(
            new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/blocker', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    idempotencyKey: 'blocker_route_blocked_flow_1',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    code: 'MISSING_GIT_CREDENTIAL',
                    summary: 'Git credential is missing for push',
                    details: {
                        missingScope: 'repo',
                        nextAction: 'configure git credential',
                    },
                }),
            }),
            context
        )

        expect(blockerResponse.status).toBe(200)
        await expect(blockerResponse.json()).resolves.toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                replayed: true,
            },
        })

        const completionResponse = await completionPOST(
            new Request('http://localhost/api/ai/runs/run_1/attempts/attempt_1/completion', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    idempotencyKey: 'completion_route_blocked_flow_1',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    decision: 'DONE',
                    outcomeStatus: 'COMPLETED',
                    summary: 'This should be rejected after a blocked preflight',
                }),
            }),
            context
        )

        expect(completionResponse.status).toBe(409)
        await expect(completionResponse.json()).resolves.toEqual({
            error: 'BLOCKED preflight 的 attempt 不能直接提交 completion',
        })

        expect(blockedTransportState.phase).toBe('BLOCKED')
        expect(blockedTransportMocks.requireLocalAccessTokenClaims.mock.calls.map(call => call[1])).toEqual([
            'runtime.attempt.pickup',
            'runtime.attempt.read',
            'runtime.attempt.write',
            'runtime.attempt.write',
            'runtime.attempt.write',
        ])
    })
})
