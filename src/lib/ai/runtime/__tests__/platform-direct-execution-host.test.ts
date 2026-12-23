import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlatformDirectExecutionHost } from '../platform-direct-execution-host'
import type { RunEnvelope } from '../types'

function buildEnvelope(overrides: Partial<RunEnvelope> = {}): RunEnvelope {
    return {
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        workspaceId: 'workspace_1',
        taskId: 'task_1',
        executionThreadId: 'thread_1',
        employeeId: 'employee_1',
        triggerType: 'TASK_ASSIGNED',
        envelopeVersion: '2026-04-15',
        createdAt: new Date('2026-04-17T14:00:00.000Z'),
        compiledAt: new Date('2026-04-17T14:00:01.000Z'),
        idempotencyKey: 'attempt_1:direct-run',
        executionPlane: 'CLOUD_WORKSPACE',
        hostType: 'PLATFORM_HOST',
        adapterType: 'GENERIC_AGENT',
        dispatchMode: 'PLATFORM_DIRECT',
        goal: 'Run directly on platform host',
        runtimeProfileId: 'profile_1',
        runtimeProfileSnapshot: {},
        ...overrides,
    }
}

describe('PlatformDirectExecutionHost', () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it('materializes a concrete runtime session ref for platform-direct execution', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-17T15:00:00.000Z'))

        const start = vi.fn().mockResolvedValue({
            providerSessionId: 'provider_session_1',
            resumable: true,
        })
        const host = new PlatformDirectExecutionHost({
            start,
        })

        const result = await host.startRun(buildEnvelope())

        expect(start).toHaveBeenCalledWith(buildEnvelope())
        expect(result).toEqual({
            runtimeSessionRef: {
                id: 'runtime_session_attempt_1',
                runAttemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                runtimeEngine: 'GENERIC_AGENT',
                hostExecutionRef: 'platform_direct_attempt_1',
                providerSessionId: 'provider_session_1',
                status: 'ACTIVE',
                resumable: true,
                startedAt: new Date('2026-04-17T15:00:00.000Z'),
                lastActiveAt: new Date('2026-04-17T15:00:00.000Z'),
                closedAt: null,
            },
            completion: null,
        })
    })

    it('passes through host-provided identifiers and immediate completion', async () => {
        const host = new PlatformDirectExecutionHost({
            start: vi.fn().mockResolvedValue({
                runtimeSessionId: 'session_direct_1',
                hostExecutionRef: 'platform_exec_1',
                providerSessionId: 'provider_session_2',
                status: 'CLOSED',
                resumable: false,
                startedAt: new Date('2026-04-17T15:10:00.000Z'),
                lastActiveAt: new Date('2026-04-17T15:12:00.000Z'),
                closedAt: new Date('2026-04-17T15:12:00.000Z'),
                completion: {
                    pickupLeaseVersion: 0,
                    bundleSequence: 0,
                    decision: 'DONE',
                    outcomeStatus: 'COMPLETED',
                    summary: 'Completed on platform host',
                    confidence: 0.98,
                },
            }),
        })

        const result = await host.startRun(buildEnvelope())

        expect(result).toEqual({
            runtimeSessionRef: {
                id: 'session_direct_1',
                runAttemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                runtimeEngine: 'GENERIC_AGENT',
                hostExecutionRef: 'platform_exec_1',
                providerSessionId: 'provider_session_2',
                status: 'CLOSED',
                resumable: false,
                startedAt: new Date('2026-04-17T15:10:00.000Z'),
                lastActiveAt: new Date('2026-04-17T15:12:00.000Z'),
                closedAt: new Date('2026-04-17T15:12:00.000Z'),
            },
            completion: {
                pickupLeaseVersion: 0,
                bundleSequence: 0,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Completed on platform host',
                confidence: 0.98,
            },
        })
    })

    it('rejects envelopes outside the platform-direct host boundary', async () => {
        const host = new PlatformDirectExecutionHost({
            start: vi.fn(),
        })

        await expect(host.startRun(buildEnvelope({
            hostType: 'USER_LOCAL_HOST',
        }))).rejects.toThrow('PlatformDirectExecutionHost only supports PLATFORM_HOST envelopes')

        await expect(host.startRun(buildEnvelope({
            dispatchMode: 'USER_MANUAL_MCP',
        }))).rejects.toThrow('PlatformDirectExecutionHost only supports PLATFORM_DIRECT envelopes')
    })

    it('delegates cancel to the injected handler', async () => {
        const cancel = vi.fn().mockResolvedValue(undefined)
        const host = new PlatformDirectExecutionHost({
            start: vi.fn(),
            cancel,
        })

        await host.cancelRun({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'RUNNING',
        })

        expect(cancel).toHaveBeenCalledWith({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'RUNNING',
        })
    })
})
