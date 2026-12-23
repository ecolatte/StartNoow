import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StartNoowRuntimeMcpClient } from '../http-client'

describe('StartNoowRuntimeMcpClient worker control', () => {
    const fetchFn = vi.fn()

    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('registers worker through the formal worker control route', async () => {
        fetchFn.mockResolvedValueOnce(new Response(JSON.stringify({
            workerId: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            clientId: 'codex-worker-01',
            status: 'STARTING',
            effectiveStatus: 'STARTING',
            heartbeatIntervalMs: 15000,
            policyRevision: 2,
            autoPickupEnabled: false,
            serverTime: '2026-04-26T04:00:00.000Z',
        }), {
            status: 200,
            headers: {
                'content-type': 'application/json',
            },
        }))

        const client = new StartNoowRuntimeMcpClient({
            baseUrl: 'http://localhost:3000',
            localAccessToken: 'local-token',
            workspaceId: 'workspace_1',
            fetchFn,
            pickupSource: 'startnoow_runtime_mcp',
            pickupClient: {
                tool: 'codex',
                clientId: 'codex-worker-01',
                clientVersion: '0.1.0',
            },
        })

        const response = await client.registerWorker({
            status: 'STARTING',
            summary: 'Codex worker starting.',
        })

        const [url, init] = fetchFn.mock.calls[0] as [URL, RequestInit]
        expect(url.toString()).toBe('http://localhost:3000/api/ai/workers/register')
        expect(init.method).toBe('POST')
        expect(init.headers).toEqual({
            authorization: 'Bearer local-token',
            'content-type': 'application/json',
        })
        expect(JSON.parse(String(init.body))).toEqual({
            workspaceId: 'workspace_1',
            client: {
                tool: 'codex',
                clientId: 'codex-worker-01',
                clientVersion: '0.1.0',
            },
            pickupSource: 'startnoow_runtime_mcp',
            status: 'STARTING',
            summary: 'Codex worker starting.',
        })
        expect(response.workerId).toBe('worker_1')
        expect(response.policyRevision).toBe(2)
    })

    it('sends heartbeat and fetches worker policy through formal worker control routes', async () => {
        fetchFn
            .mockResolvedValueOnce(new Response(JSON.stringify({
                ack: true,
                workerId: 'worker_1',
                workerStatus: 'BUSY',
                effectiveStatus: 'BUSY',
                nextHeartbeatAfterMs: 15000,
                policyRevision: 3,
                serverTime: '2026-04-26T04:05:00.000Z',
                serverDirectives: {
                    pauseRequested: true,
                    drainRequested: false,
                    fallbackToManualSuggested: true,
                },
            }), {
                status: 200,
                headers: {
                    'content-type': 'application/json',
                },
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                workerId: 'worker_1',
                workspaceId: 'workspace_1',
                policyRevision: 3,
                enabled: true,
                autoPickupEnabled: false,
                mode: 'PAUSED',
                pauseRequested: true,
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
                updatedAt: '2026-04-26T04:05:00.000Z',
            }), {
                status: 200,
                headers: {
                    'content-type': 'application/json',
                },
            }))

        const client = new StartNoowRuntimeMcpClient({
            baseUrl: 'http://localhost:3000',
            localAccessToken: 'local-token',
            workspaceId: 'workspace_1',
            fetchFn,
            pickupSource: 'startnoow_runtime_mcp',
        })

        const heartbeat = await client.heartbeatWorker({
            workerId: 'worker_1',
            status: 'BUSY',
            summary: 'running',
            runId: 'run_1',
            attemptId: 'attempt_1',
        })
        const policy = await client.getWorkerPolicy({
            workerId: 'worker_1',
        })

        const [heartbeatUrl, heartbeatInit] = fetchFn.mock.calls[0] as [URL, RequestInit]
        const [policyUrl, policyInit] = fetchFn.mock.calls[1] as [URL, RequestInit]
        expect(heartbeatUrl.toString()).toBe('http://localhost:3000/api/ai/workers/worker_1/heartbeat')
        expect(JSON.parse(String(heartbeatInit.body))).toEqual({
            pickupSource: 'startnoow_runtime_mcp',
            status: 'BUSY',
            summary: 'running',
            runId: 'run_1',
            attemptId: 'attempt_1',
        })
        expect(policyUrl.toString()).toBe('http://localhost:3000/api/ai/workers/worker_1/policy')
        expect(policyInit.method).toBe('GET')
        expect(heartbeat.serverDirectives.pauseRequested).toBe(true)
        expect(policy.mode).toBe('PAUSED')
    })
})
