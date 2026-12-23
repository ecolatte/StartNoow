import { describe, expect, it, vi } from 'vitest'
import { GenericAgentRuntimeAdapter } from '../generic-agent-runtime-adapter'
import { PlatformDirectExecutionFactRelay } from '../platform-direct-execution-fact-relay'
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
        createdAt: new Date('2026-04-18T00:10:00.000Z'),
        compiledAt: new Date('2026-04-18T00:10:01.000Z'),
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

describe('PlatformDirectExecutionFactRelay', () => {
    it('persists adapter-mapped preflight events through the batch sink', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
        const mapPreflight = vi.fn().mockResolvedValue([
            {
                id: 'evt_preflight_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'CONTROL',
                type: 'PREFLIGHT_REPORTED',
                stage: 'PREFLIGHT',
                source: 'runtime-adapter',
                producerPolicy: 'SERVER_ONLY',
                projectionPolicy: 'AUDIT_ONLY',
                summary: 'Adapter confirmed platform-direct preflight readiness',
                payload: {
                    status: 'PASSED',
                },
                sequence: 1,
                createdAt: new Date('2026-04-18T00:10:30.000Z'),
            },
        ])
        const relay = new PlatformDirectExecutionFactRelay(
            new GenericAgentRuntimeAdapter({
                mapPreflight,
            }),
            {
                persist,
            }
        )

        await relay.relayPreflight(buildEnvelope(), {
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            status: 'PASSED',
            summary: 'Platform-direct preflight passed.',
            checks: [],
        })

        expect(mapPreflight).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            status: 'PASSED',
            summary: 'Platform-direct preflight passed.',
            checks: [],
        })
        expect(persist).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'direct:preflight:attempt_1:attempt_1:direct-run',
            source: 'runtime-adapter',
            events: [
                expect.objectContaining({
                    eventId: 'evt_preflight_1',
                    type: 'PREFLIGHT_REPORTED',
                    stage: 'PREFLIGHT',
                    summary: 'Adapter confirmed platform-direct preflight readiness',
                }),
            ],
        })
    })

    it('persists adapter-mapped raw events through the batch sink', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_raw',
            created: true,
            noop: false,
            replayed: true,
        })
        const relay = new PlatformDirectExecutionFactRelay(
            new GenericAgentRuntimeAdapter({
                mapRawEvent: vi.fn().mockResolvedValue([
                    {
                        id: 'evt_raw_1',
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                        executionThreadId: 'thread_1',
                        taskId: 'task_1',
                        workspaceId: 'workspace_1',
                        eventVersion: '1',
                        category: 'EXECUTION_ACTIVITY',
                        type: 'ACTION_COMPLETED',
                        stage: 'RUNNING',
                        source: 'platform-direct-executor',
                        producerPolicy: 'CLIENT_REPORTABLE',
                        projectionPolicy: 'PROJECTOR_ELIGIBLE',
                        summary: 'Tool call completed',
                        payload: {
                            action: 'run-tests',
                        },
                        sequence: 1,
                        createdAt: new Date('2026-04-18T00:11:00.000Z'),
                    },
                ]),
            }),
            {
                persist,
            }
        )

        await relay.relayRawEvents(buildEnvelope(), [
            {
                kind: 'tool-result',
            },
        ])

        expect(persist).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'direct:raw:attempt_1:attempt_1:direct-run',
            source: 'platform-direct-executor',
            events: [
                expect.objectContaining({
                    eventId: 'evt_raw_1',
                    type: 'ACTION_COMPLETED',
                    stage: 'RUNNING',
                    summary: 'Tool call completed',
                }),
            ],
        })
    })

    it('persists session-bound runtime facts through the batch sink', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_session_bound',
            created: true,
            noop: false,
            replayed: true,
        })
        const relay = new PlatformDirectExecutionFactRelay(
            new GenericAgentRuntimeAdapter(),
            {
                persist,
            }
        )

        await relay.relaySessionBound(buildEnvelope(), {
            runtimeSessionId: 'session_1',
            hostExecutionRef: 'platform_exec_1',
            providerSessionId: 'provider_session_1',
            logicalSessionId: 'logical_session_1',
            resumeToken: 'resume_token_1',
            status: 'RESUMABLE',
            resumable: true,
            startedAt: new Date('2026-04-18T00:10:45.000Z'),
        })

        expect(persist).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'direct:session-bound:attempt_1:session_1',
            source: 'platform-direct',
            events: [
                expect.objectContaining({
                    type: 'SESSION_BOUND',
                    stage: 'RUNNING',
                    summary: 'Runtime session bound for GENERIC_AGENT',
                    payload: expect.objectContaining({
                        runtimeSessionRef: 'session_1',
                        hostExecutionRef: 'platform_exec_1',
                        providerSessionId: 'provider_session_1',
                        runtimeEngine: 'GENERIC_AGENT',
                        logicalSessionId: 'logical_session_1',
                        resumeTokenPresent: true,
                        resumable: true,
                    }),
                }),
            ],
        })
    })

    it('persists adapter-mapped completion events through the batch sink', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_completion',
            created: true,
            noop: false,
            replayed: true,
        })
        const mapCompletion = vi.fn().mockResolvedValue([
            {
                id: 'evt_completion_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'DELIVERY',
                type: 'COMPLETION_SUBMITTED',
                stage: 'DELIVERING',
                source: 'platform-direct-executor',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary: 'Delivered from direct executor',
                payload: {
                    decision: 'DONE',
                    outcomeStatus: 'COMPLETED',
                },
                sequence: 2,
                createdAt: new Date('2026-04-18T00:12:00.000Z'),
            },
        ])
        const relay = new PlatformDirectExecutionFactRelay(
            new GenericAgentRuntimeAdapter({
                mapCompletion,
            }),
            {
                persist,
            }
        )

        await relay.relayCompletion(buildEnvelope(), {
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            summary: 'Delivered from direct executor',
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            confidence: 0.98,
        })

        expect(mapCompletion).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 0,
            bundleSequence: 0,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            summary: 'Delivered from direct executor',
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            metadata: {
                confidence: 0.98,
            },
        })
        expect(persist).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'direct:completion:attempt_1:attempt_1:direct-run',
            source: 'platform-direct-executor',
            events: [
                expect.objectContaining({
                    eventId: 'evt_completion_1',
                    type: 'COMPLETION_SUBMITTED',
                    stage: 'DELIVERING',
                    summary: 'Delivered from direct executor',
                }),
            ],
        })
    })
})
