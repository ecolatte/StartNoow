import { describe, expect, it, vi } from 'vitest'
import { LocalCodingRuntimeAdapter } from '../local-coding-runtime-adapter'
import type { RunBundle, RunCompletionPayload, RunPreflightPayload } from '../types'

function buildBundle(overrides: Partial<RunBundle> = {}): RunBundle {
    return {
        bundleId: 'bundle_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T12:00:00.000Z'),
        expiresAt: null,
        idempotencyKey: 'attempt_1:bundle_1',
        bundleSequence: 1,
        pickupLeaseVersion: 1,
        envelope: {
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            executionThreadId: 'thread_1',
            employeeId: 'employee_1',
            triggerType: 'TASK_ASSIGNED',
            envelopeVersion: '2026-04-15',
            createdAt: new Date('2026-04-21T12:00:00.000Z'),
            compiledAt: new Date('2026-04-21T12:00:01.000Z'),
            idempotencyKey: 'attempt_1:bundle_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CLAUDE_CODE',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Ship the local coding adapter',
            runtimeProfileId: 'profile_1',
            runtimeProfileSnapshot: {},
        },
        ...overrides,
    }
}

function buildPreflightPayload(overrides: Partial<RunPreflightPayload> = {}): RunPreflightPayload {
    return {
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        pickupLeaseVersion: 1,
        bundleSequence: 1,
        status: 'PASSED',
        checks: [],
        ...overrides,
    }
}

function buildCompletionPayload(overrides: Partial<RunCompletionPayload> = {}): RunCompletionPayload {
    return {
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        pickupLeaseVersion: 1,
        bundleSequence: 1,
        decision: 'DONE',
        outcomeStatus: 'COMPLETED',
        summary: 'Delivered through local coding runtime adapter',
        ...overrides,
    }
}

describe('LocalCodingRuntimeAdapter', () => {
    it('accepts matching LOCAL_CODING bundles and exposes canonical adapter type', async () => {
        const prepareBundle = vi.fn().mockResolvedValue(undefined)
        const adapter = new LocalCodingRuntimeAdapter(
            {
                driver: 'CLAUDE_CODE',
            },
            {
                prepareBundle,
            }
        )

        expect(adapter.adapterType).toBe('LOCAL_CODING')

        await adapter.prepareBundle(buildBundle())

        expect(prepareBundle).toHaveBeenCalledWith(
            expect.objectContaining({
                envelope: expect.objectContaining({
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                }),
            })
        )
    })

    it('rejects bundles that omit the canonical localCodingDriver', async () => {
        const adapter = new LocalCodingRuntimeAdapter()

        await expect(
            adapter.prepareBundle(
                buildBundle({
                    envelope: {
                        ...buildBundle().envelope,
                        localCodingDriver: null,
                    },
                })
            )
        ).rejects.toThrow('LocalCodingRuntimeAdapter requires bundle.envelope.localCodingDriver')
    })

    it('rejects driver mismatches instead of silently running with the wrong driver', async () => {
        const adapter = new LocalCodingRuntimeAdapter({
            driver: 'CODEX',
        })

        await expect(adapter.prepareBundle(buildBundle())).rejects.toThrow(
            'LocalCodingRuntimeAdapter driver mismatch: expected CODEX, got CLAUDE_CODE'
        )
    })

    it('maps preflight through the canonical event mapper using the prepared bundle scope', async () => {
        const adapter = new LocalCodingRuntimeAdapter({
            source: 'claude-code',
        })

        await adapter.prepareBundle(buildBundle())

        await expect(adapter.mapPreflight(buildPreflightPayload())).resolves.toEqual([
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                type: 'PREFLIGHT_REPORTED',
                stage: 'PREFLIGHT',
                source: 'claude-code',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
            }),
        ])
    })

    it('maps completion through the canonical event mapper using the prepared bundle scope', async () => {
        const adapter = new LocalCodingRuntimeAdapter({
            source: 'codex',
        })

        await adapter.prepareBundle(
            buildBundle({
                envelope: {
                    ...buildBundle().envelope,
                    localCodingDriver: 'CODEX',
                },
            })
        )

        await expect(adapter.mapCompletion(buildCompletionPayload())).resolves.toEqual([
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                type: 'COMPLETION_SUBMITTED',
                stage: 'DELIVERING',
                source: 'codex',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
            }),
        ])
    })

    it('normalizes raw local coding events against the prepared run scope', async () => {
        const adapter = new LocalCodingRuntimeAdapter({
            source: 'claude-code',
        })

        await adapter.prepareBundle(buildBundle())

        await expect(
            adapter.mapRawEvent({
                eventId: 'evt_local_raw_1',
                eventVersion: '1',
                type: 'ACTION_COMPLETED',
                stage: 'RUNNING',
                summary: 'Edited the target file',
                payload: {
                    filePath: 'src/lib/ai/runtime/local-coding-runtime-adapter.ts',
                },
            })
        ).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_local_raw_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                type: 'ACTION_COMPLETED',
                stage: 'RUNNING',
                source: 'claude-code',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
            }),
        ])
    })

    it('allows explicit handlers to override canonical default mapping', async () => {
        const mapPreflight = vi.fn().mockResolvedValue([
            {
                id: 'evt_override_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
                eventVersion: '1',
                category: 'CONTROL',
                type: 'PREFLIGHT_REPORTED',
                stage: 'PREFLIGHT',
                source: 'custom-adapter',
                producerPolicy: 'CLIENT_REPORTABLE',
                projectionPolicy: 'PROJECTOR_ELIGIBLE',
                summary: 'Custom mapper',
                sequence: 1,
                createdAt: new Date('2026-04-21T12:00:02.000Z'),
            },
        ])
        const adapter = new LocalCodingRuntimeAdapter({}, { mapPreflight })

        await expect(adapter.mapPreflight(buildPreflightPayload())).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_override_1',
                source: 'custom-adapter',
            }),
        ])
        expect(mapPreflight).toHaveBeenCalledWith(buildPreflightPayload())
    })
})
