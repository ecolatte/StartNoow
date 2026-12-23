import { describe, expect, it, vi } from 'vitest'
import { GenericAgentRuntimeAdapter } from '../generic-agent-runtime-adapter'
import type { PlatformDirectExecutionFactRelayPort } from '../platform-direct-execution-fact-relay'
import {
    materializePlatformDirectBundle,
    PlatformDirectExecutionRuntimeBridge,
} from '../platform-direct-execution-runtime-bridge'
import { PlatformDirectToolRuntime } from '../platform-direct-tool-runtime'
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
        createdAt: new Date('2026-04-17T16:00:00.000Z'),
        compiledAt: new Date('2026-04-17T16:00:01.000Z'),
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

describe('PlatformDirectExecutionRuntimeBridge', () => {
    it('materializes an internal direct bundle through adapter and tool runtime before executor start', async () => {
        const callOrder: string[] = []
        const prepareBundle = vi.fn().mockImplementation(async bundle => {
            callOrder.push(`adapter:${bundle.bundleId}`)
        })
        const materialize = vi.fn().mockImplementation(async bundle => {
            callOrder.push(`tool:${bundle.bundleId}`)
        })
        const start = vi.fn().mockImplementation(async ({ bundle }) => {
            callOrder.push(`executor:${bundle.bundleId}`)

            return {
                runtimeSessionId: 'session_1',
                hostExecutionRef: 'platform_exec_1',
                startedAt: new Date('2026-04-17T16:01:00.000Z'),
            }
        })

        const bridge = new PlatformDirectExecutionRuntimeBridge(
            new GenericAgentRuntimeAdapter({
                prepareBundle,
            }),
            new PlatformDirectToolRuntime({
                materialize,
            }),
            {
                start,
            }
        )

        const result = await bridge.start(buildEnvelope())

        expect(prepareBundle).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleId: 'attempt_1:direct:0',
                attemptId: 'attempt_1',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
                envelope: expect.objectContaining({
                    dispatchMode: 'PLATFORM_DIRECT',
                    adapterType: 'GENERIC_AGENT',
                }),
            })
        )
        expect(materialize).toHaveBeenCalledWith(
            expect.objectContaining({
                bundleId: 'attempt_1:direct:0',
            })
        )
        expect(start).toHaveBeenCalledWith({
            envelope: buildEnvelope(),
            bundle: expect.objectContaining({
                bundleId: 'attempt_1:direct:0',
                attemptId: 'attempt_1',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
            }),
        })
        expect(callOrder).toEqual([
            'adapter:attempt_1:direct:0',
            'tool:attempt_1:direct:0',
            'executor:attempt_1:direct:0',
        ])
        expect(result).toEqual({
            runtimeSessionId: 'session_1',
            hostExecutionRef: 'platform_exec_1',
            startedAt: new Date('2026-04-17T16:01:00.000Z'),
        })
    })

    it('materializes canonical defaults for internal direct bundles', () => {
        expect(materializePlatformDirectBundle(buildEnvelope())).toEqual(
            expect.objectContaining({
                bundleId: 'attempt_1:direct:0',
                contractVersion: '2026-04-15',
                bundleSequence: 0,
                pickupLeaseVersion: 0,
                expiresAt: null,
                eventIngestPolicy: {
                    requiresPickupLeaseVersion: false,
                    requiresBundleSequence: false,
                },
            })
        )
    })

    it('rejects adapter mismatches instead of running with the wrong runtime adapter', async () => {
        const bridge = new PlatformDirectExecutionRuntimeBridge(
            {
                adapterType: 'LOCAL_CODING',
                prepareBundle: vi.fn(),
                mapPreflight: vi.fn().mockResolvedValue([]),
                mapCompletion: vi.fn().mockResolvedValue([]),
                mapRawEvent: vi.fn().mockResolvedValue([]),
            },
            new PlatformDirectToolRuntime(),
            {
                start: vi.fn(),
            }
        )

        await expect(bridge.start(buildEnvelope())).rejects.toThrow(
            'PlatformDirectExecutionRuntimeBridge adapter mismatch: expected GENERIC_AGENT, got LOCAL_CODING'
        )
    })

    it('delegates cancel to the runtime executor', async () => {
        const cancel = vi.fn().mockResolvedValue(undefined)
        const bridge = new PlatformDirectExecutionRuntimeBridge(
            new GenericAgentRuntimeAdapter(),
            new PlatformDirectToolRuntime(),
            {
                start: vi.fn(),
                cancel,
            }
        )

        await bridge.cancel({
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

    it('relays adapter-mapped raw events and completion through the fact relay', async () => {
        const relay: PlatformDirectExecutionFactRelayPort = {
            relayPreflight: vi.fn().mockResolvedValue(undefined),
            relaySessionBound: vi.fn().mockResolvedValue(undefined),
            relayRawEvents: vi.fn().mockResolvedValue(undefined),
            relayCompletion: vi.fn().mockResolvedValue(undefined),
        }
        const completion = {
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            decision: 'DONE' as const,
            outcomeStatus: 'COMPLETED' as const,
            summary: 'Delivered from direct executor',
        }
        const rawEvents = [
            {
                kind: 'tool-result',
            },
        ]
        const bridge = new PlatformDirectExecutionRuntimeBridge(
            new GenericAgentRuntimeAdapter(),
            new PlatformDirectToolRuntime(),
            {
                start: vi.fn().mockResolvedValue({
                    runtimeSessionId: 'session_2',
                    rawEvents,
                    completion,
                }),
            },
            relay
        )

        const response = await bridge.start(buildEnvelope())

        expect(relay.relaySessionBound).toHaveBeenCalledWith(buildEnvelope(), {
            runtimeSessionId: 'session_2',
            rawEvents,
            completion,
        })
        expect(relay.relayRawEvents).toHaveBeenCalledWith(buildEnvelope(), rawEvents)
        expect(relay.relayCompletion).toHaveBeenCalledWith(buildEnvelope(), completion)
        expect(response).toEqual({
            runtimeSessionId: 'session_2',
            rawEvents,
            completion,
        })
    })
})
