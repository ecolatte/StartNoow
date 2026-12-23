import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalWorkerPresenceController } from '../local-worker-presence'

describe('LocalWorkerPresenceController', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('registers on start and heartbeats with the returned worker id', async () => {
        const client = {
            registerWorker: vi.fn().mockResolvedValue({
                workerId: 'worker_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                clientId: 'codex-worker-01',
                status: 'STARTING',
                effectiveStatus: 'STARTING',
                heartbeatIntervalMs: 15000,
                policyRevision: 2,
                autoPickupEnabled: false,
                serverTime: '2026-04-26T04:10:00.000Z',
            }),
            heartbeatWorker: vi.fn().mockResolvedValue({
                ack: true,
                workerId: 'worker_1',
                workerStatus: 'BUSY',
                effectiveStatus: 'BUSY',
                nextHeartbeatAfterMs: 15000,
                policyRevision: 2,
                serverTime: '2026-04-26T04:10:15.000Z',
                serverDirectives: {
                    pauseRequested: false,
                    drainRequested: false,
                    fallbackToManualSuggested: false,
                },
            }),
            getWorkerPolicy: vi.fn().mockResolvedValue({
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
                updatedAt: '2026-04-26T04:10:00.000Z',
            }),
        }
        const onPolicyUpdated = vi.fn()
        const controller = new LocalWorkerPresenceController(client, {
            workspaceId: 'workspace_1',
            pickupSource: 'startnoow_runtime_mcp',
            heartbeatIntervalMs: 15000,
            onPolicyUpdated,
        })

        await controller.start('worker starting')
        await controller.markBusy(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            'running'
        )

        expect(client.registerWorker).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            pickupSource: 'startnoow_runtime_mcp',
            status: 'STARTING',
            summary: 'worker starting',
        })
        expect(client.heartbeatWorker).toHaveBeenCalledWith({
            workerId: 'worker_1',
            pickupSource: 'startnoow_runtime_mcp',
            status: 'BUSY',
            summary: 'running',
            runId: 'run_1',
            attemptId: 'attempt_1',
        })
        expect(client.getWorkerPolicy).toHaveBeenCalledTimes(1)
        expect(onPolicyUpdated).toHaveBeenCalledWith(expect.objectContaining({
            workerId: 'worker_1',
            policyRevision: 2,
        }))
    })

    it('refreshes policy when heartbeat returns a newer policy revision', async () => {
        const client = {
            registerWorker: vi.fn().mockResolvedValue({
                workerId: 'worker_1',
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                clientId: 'codex-worker-01',
                status: 'STARTING',
                effectiveStatus: 'STARTING',
                heartbeatIntervalMs: 15000,
                policyRevision: 2,
                autoPickupEnabled: false,
                serverTime: '2026-04-26T04:20:00.000Z',
            }),
            heartbeatWorker: vi.fn().mockResolvedValue({
                ack: true,
                workerId: 'worker_1',
                workerStatus: 'IDLE',
                effectiveStatus: 'IDLE',
                nextHeartbeatAfterMs: 15000,
                policyRevision: 3,
                serverTime: '2026-04-26T04:20:15.000Z',
                serverDirectives: {
                    pauseRequested: true,
                    drainRequested: false,
                    fallbackToManualSuggested: true,
                },
            }),
            getWorkerPolicy: vi.fn()
                .mockResolvedValueOnce({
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
                    updatedAt: '2026-04-26T04:20:00.000Z',
                })
                .mockResolvedValueOnce({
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
                    updatedAt: '2026-04-26T04:20:15.000Z',
                }),
        }
        const onPolicyUpdated = vi.fn()
        const controller = new LocalWorkerPresenceController(client, {
            workspaceId: 'workspace_1',
            onPolicyUpdated,
        })

        await controller.start('worker starting')
        await controller.markIdle('idle')

        expect(client.getWorkerPolicy).toHaveBeenCalledTimes(2)
        expect(onPolicyUpdated).toHaveBeenNthCalledWith(2, expect.objectContaining({
            policyRevision: 3,
            mode: 'PAUSED',
        }))
    })
})
