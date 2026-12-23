import { beforeEach, describe, expect, it, vi } from 'vitest'

const workerControlMocks = vi.hoisted(() => ({
    prisma: {
        localRuntimeWorker: {
            findUnique: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
        },
    },
    assertWorkspaceMatch: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: workerControlMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    assertWorkspaceMatch: workerControlMocks.assertWorkspaceMatch,
}))

vi.mock('../runtime-route-helpers', () => ({
    assertWorkspaceMembership: workerControlMocks.assertWorkspaceMembership,
}))

import {
    drainWorker,
    getWorkerPolicy,
    heartbeatWorker,
    pauseWorker,
    registerWorker,
    resumeWorker,
} from '../worker-control-service'

const claims = {
    tokenId: 'token_1',
    workspaceId: 'workspace_1',
    userId: 'user_1',
    employeeId: 'employee_1',
    scopes: ['runtime.pending.read'],
    expiresAt: new Date('2026-05-01T00:00:00.000Z'),
}

describe('worker control service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('registers a worker with manual pickup defaults', async () => {
        const now = new Date('2026-04-26T03:00:00.000Z')
        vi.useFakeTimers()
        vi.setSystemTime(now)
        workerControlMocks.prisma.localRuntimeWorker.findUnique.mockResolvedValue(null)
        workerControlMocks.prisma.localRuntimeWorker.create.mockResolvedValue({
            id: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            pickupSource: 'startnoow_runtime_mcp',
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
            skillVersion: null,
            hostLabel: 'Alan-MacBook-Pro',
            os: 'macOS',
            status: 'STARTING',
            policyRevision: 1,
            pausedAt: null,
            pauseReason: null,
            pauseMode: null,
            pauseRequestedById: null,
            drainedAt: null,
            drainReason: null,
            drainRequestedById: null,
            lastSummary: 'Worker starting.',
            currentRunId: null,
            currentAttemptId: null,
            lastHeartbeatAt: now,
            lastSeenAt: now,
            lastStartedAt: now,
            lastStoppedAt: null,
            updatedAt: now,
        })

        const response = await registerWorker(claims, {
            workspaceId: 'workspace_1',
            client: {
                tool: 'codex',
                clientId: 'codex-worker-01',
                clientVersion: '0.1.0',
                hostLabel: 'Alan-MacBook-Pro',
                os: 'macOS',
            },
            pickupSource: 'startnoow_runtime_mcp',
            status: 'STARTING',
            summary: 'Worker starting.',
        })

        expect(workerControlMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(workerControlMocks.prisma.localRuntimeWorker.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                employeeId: 'employee_1',
                localAccessTokenId: 'token_1',
                clientId: 'codex-worker-01',
                policyRevision: 1,
            }),
        }))
        expect(response).toEqual({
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
        })

        vi.useRealTimers()
    })

    it('returns pause directives in heartbeat responses when the worker is paused', async () => {
        const existingWorker = {
            id: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            pickupSource: 'startnoow_runtime_mcp',
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
            skillVersion: null,
            hostLabel: 'Alan-MacBook-Pro',
            os: 'macOS',
            status: 'IDLE',
            policyRevision: 3,
            pausedAt: new Date('2026-04-26T03:05:00.000Z'),
            pauseReason: 'Temporarily paused',
            pauseMode: 'NO_NEW_PICKUPS',
            pauseRequestedById: 'user_1',
            drainedAt: null,
            drainReason: null,
            drainRequestedById: null,
            lastSummary: 'waiting',
            currentRunId: null,
            currentAttemptId: null,
            lastHeartbeatAt: new Date('2026-04-26T03:05:00.000Z'),
            lastSeenAt: new Date('2026-04-26T03:05:00.000Z'),
            lastStartedAt: new Date('2026-04-26T03:00:00.000Z'),
            lastStoppedAt: null,
            updatedAt: new Date('2026-04-26T03:05:00.000Z'),
        }
        const now = new Date('2026-04-26T03:10:00.000Z')
        vi.useFakeTimers()
        vi.setSystemTime(now)
        workerControlMocks.prisma.localRuntimeWorker.findUnique.mockResolvedValue(existingWorker)
        workerControlMocks.prisma.localRuntimeWorker.update.mockResolvedValue({
            ...existingWorker,
            status: 'BUSY',
            lastSummary: 'Running task',
            currentRunId: 'run_1',
            currentAttemptId: 'attempt_1',
            lastHeartbeatAt: now,
            lastSeenAt: now,
            updatedAt: now,
        })

        const response = await heartbeatWorker(claims, 'worker_1', {
            status: 'BUSY',
            pickupSource: 'startnoow_runtime_mcp',
            summary: 'Running task',
            runId: 'run_1',
            attemptId: 'attempt_1',
        })

        expect(workerControlMocks.assertWorkspaceMatch).toHaveBeenCalledWith(claims, 'workspace_1')
        expect(workerControlMocks.prisma.localRuntimeWorker.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'worker_1' },
            data: expect.objectContaining({
                status: 'BUSY',
                currentRunId: 'run_1',
                currentAttemptId: 'attempt_1',
            }),
        }))
        expect(response.serverDirectives).toEqual({
            pauseRequested: true,
            drainRequested: false,
            fallbackToManualSuggested: true,
        })

        vi.useRealTimers()
    })

    it('maps worker policy and drain state into a policy snapshot', async () => {
        workerControlMocks.prisma.localRuntimeWorker.findUnique.mockResolvedValue({
            id: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            pickupSource: 'startnoow_runtime_mcp',
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
            skillVersion: null,
            hostLabel: 'Alan-MacBook-Pro',
            os: 'macOS',
            status: 'IDLE',
            policyRevision: 4,
            pausedAt: null,
            pauseReason: null,
            pauseMode: null,
            pauseRequestedById: null,
            drainedAt: new Date('2026-04-26T03:15:00.000Z'),
            drainReason: 'Upgrade worker',
            drainRequestedById: 'user_1',
            lastSummary: 'idle',
            currentRunId: null,
            currentAttemptId: null,
            lastHeartbeatAt: new Date('2026-04-26T03:16:00.000Z'),
            lastSeenAt: new Date('2026-04-26T03:16:00.000Z'),
            lastStartedAt: new Date('2026-04-26T03:00:00.000Z'),
            lastStoppedAt: null,
            updatedAt: new Date('2026-04-26T03:15:00.000Z'),
        })

        const response = await getWorkerPolicy(claims, 'worker_1')

        expect(response.mode).toBe('DRAINING')
        expect(response.pauseRequested).toBe(false)
        expect(response.drainRequested).toBe(true)
        expect(response.allowedEmployeeIds).toEqual(['employee_1'])
        expect(response.autoPickupEnabled).toBe(false)
    })

    it('updates pause, resume, and drain control state through membership-checked actions', async () => {
        const baseWorker = {
            id: 'worker_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            pickupSource: 'startnoow_runtime_mcp',
            tool: 'codex',
            clientId: 'codex-worker-01',
            clientVersion: '0.1.0',
            skillVersion: null,
            hostLabel: 'Alan-MacBook-Pro',
            os: 'macOS',
            status: 'IDLE',
            policyRevision: 5,
            pausedAt: null,
            pauseReason: null,
            pauseMode: null,
            pauseRequestedById: null,
            drainedAt: null,
            drainReason: null,
            drainRequestedById: null,
            lastSummary: 'idle',
            currentRunId: null,
            currentAttemptId: null,
            lastHeartbeatAt: new Date('2026-04-26T03:16:00.000Z'),
            lastSeenAt: new Date('2026-04-26T03:16:00.000Z'),
            lastStartedAt: new Date('2026-04-26T03:00:00.000Z'),
            lastStoppedAt: null,
            updatedAt: new Date('2026-04-26T03:16:00.000Z'),
        }
        workerControlMocks.prisma.localRuntimeWorker.findUnique
            .mockResolvedValueOnce(baseWorker)
            .mockResolvedValueOnce({
                ...baseWorker,
                pausedAt: new Date('2026-04-26T03:20:00.000Z'),
                pauseReason: 'Pause',
                pauseMode: 'NO_NEW_PICKUPS',
                pauseRequestedById: 'user_1',
                policyRevision: 6,
            })
            .mockResolvedValueOnce({
                ...baseWorker,
                pausedAt: new Date('2026-04-26T03:20:00.000Z'),
                pauseReason: 'Pause',
                pauseMode: 'NO_NEW_PICKUPS',
                pauseRequestedById: 'user_1',
                policyRevision: 6,
            })
        workerControlMocks.prisma.localRuntimeWorker.update
            .mockResolvedValueOnce({
                ...baseWorker,
                pausedAt: new Date('2026-04-26T03:20:00.000Z'),
                pauseReason: 'Pause',
                pauseMode: 'NO_NEW_PICKUPS',
                pauseRequestedById: 'user_1',
                policyRevision: 6,
            })
            .mockResolvedValueOnce({
                ...baseWorker,
                pausedAt: null,
                pauseReason: null,
                pauseMode: null,
                pauseRequestedById: null,
                drainedAt: null,
                drainReason: null,
                drainRequestedById: null,
                policyRevision: 7,
            })
            .mockResolvedValueOnce({
                ...baseWorker,
                drainedAt: new Date('2026-04-26T03:22:00.000Z'),
                drainReason: 'Drain',
                drainRequestedById: 'user_1',
                policyRevision: 6,
            })

        const paused = await pauseWorker('user_1', 'worker_1', {
            reason: 'Pause',
            effectiveMode: 'NO_NEW_PICKUPS',
        })
        const resumed = await resumeWorker('user_1', 'worker_1')
        const drained = await drainWorker('user_1', 'worker_1', {
            reason: 'Drain',
        })

        expect(workerControlMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(paused.controlState).toBe('PAUSED')
        expect(paused.policyRevision).toBe(6)
        expect(resumed.controlState).toBe('RUNNING')
        expect(resumed.policyRevision).toBe(7)
        expect(drained.controlState).toBe('DRAINING')
        expect(drained.policyRevision).toBe(6)
    })
})
