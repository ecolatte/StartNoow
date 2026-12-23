import { describe, expect, it } from 'vitest'
import { CodexRuntimeAdapter } from '../codex-runtime-adapter'
import type { RunBundle, RunPreflightPayload } from '../types'

function buildBundle(overrides: Partial<RunBundle> = {}): RunBundle {
    return {
        bundleId: 'bundle_codex_1',
        runId: 'run_1',
        attemptId: 'attempt_1',
        attemptNo: 1,
        contractVersion: '2026-04-15',
        issuedAt: new Date('2026-04-21T13:00:00.000Z'),
        expiresAt: null,
        idempotencyKey: 'attempt_1:bundle_codex_1',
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
            createdAt: new Date('2026-04-21T13:00:00.000Z'),
            compiledAt: new Date('2026-04-21T13:00:01.000Z'),
            idempotencyKey: 'attempt_1:bundle_codex_1',
            executionPlane: 'USER_LOCAL',
            hostType: 'USER_LOCAL_HOST',
            adapterType: 'LOCAL_CODING',
            localCodingDriver: 'CODEX',
            dispatchMode: 'USER_MANUAL_MCP',
            goal: 'Ship Codex adapter',
            runtimeProfileId: 'profile_codex_1',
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

describe('CodexRuntimeAdapter', () => {
    it('maps canonical preflight events with the Codex default source', async () => {
        const adapter = new CodexRuntimeAdapter()

        await adapter.prepareBundle(buildBundle())

        await expect(adapter.mapPreflight(buildPreflightPayload())).resolves.toEqual([
            expect.objectContaining({
                type: 'PREFLIGHT_REPORTED',
                source: 'codex',
                executionThreadId: 'thread_1',
                taskId: 'task_1',
                workspaceId: 'workspace_1',
            }),
        ])
    })

    it('maps Codex command lifecycle events into canonical action events', async () => {
        const adapter = new CodexRuntimeAdapter()
        await adapter.prepareBundle(buildBundle())

        await expect(
            adapter.mapRawEvent({
                id: 'evt_codex_exec_begin_1',
                msg: {
                    type: 'exec_command_begin',
                    command: 'npm test',
                    text: 'Running npm test',
                },
            })
        ).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_codex_exec_begin_1',
                type: 'ACTION_REQUESTED',
                stage: 'RUNNING',
                source: 'codex',
                payload: expect.objectContaining({
                    command: 'npm test',
                    driver: 'CODEX',
                }),
            }),
        ])

        await expect(
            adapter.mapRawEvent({
                id: 'evt_codex_exec_end_1',
                msg: {
                    type: 'exec_command_end',
                    command: 'npm test',
                    exit_code: 1,
                    text: 'npm test failed',
                },
            })
        ).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_codex_exec_end_1',
                type: 'ACTION_FAILED',
                stage: 'RUNNING',
                source: 'codex',
                payload: expect.objectContaining({
                    command: 'npm test',
                    exitCode: 1,
                    driver: 'CODEX',
                }),
            }),
        ])
    })

    it('maps Codex artifact notifications into canonical delivery events', async () => {
        const adapter = new CodexRuntimeAdapter()
        await adapter.prepareBundle(buildBundle())

        await expect(
            adapter.mapRawEvent({
                id: 'evt_codex_artifact_1',
                msg: {
                    type: 'artifact_ready',
                    title: 'Patch artifact ready',
                    artifact_type: 'PATCH_ARTIFACT',
                    uri: 'file:///tmp/codex.patch',
                },
            })
        ).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_codex_artifact_1',
                type: 'ARTIFACT_READY',
                stage: 'DELIVERING',
                source: 'codex',
                payload: expect.objectContaining({
                    artifactType: 'PATCH_ARTIFACT',
                    title: 'Patch artifact ready',
                    uri: 'file:///tmp/codex.patch',
                    driver: 'CODEX',
                }),
            }),
        ])
    })

    it('keeps Codex reasoning updates audit-only by default', async () => {
        const adapter = new CodexRuntimeAdapter()
        await adapter.prepareBundle(buildBundle())

        await expect(
            adapter.mapRawEvent({
                id: 'evt_codex_reasoning_1',
                msg: {
                    type: 'reasoning',
                    text: 'Codex is planning the next file edits.',
                },
            })
        ).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_codex_reasoning_1',
                type: 'CODEX_REASONING',
                source: 'codex',
                projectionPolicy: 'AUDIT_ONLY',
            }),
        ])
    })

    it('rejects non-CODEX bundles before raw event mapping can drift', async () => {
        const adapter = new CodexRuntimeAdapter()

        await expect(
            adapter.prepareBundle(
                buildBundle({
                    envelope: {
                        ...buildBundle().envelope,
                        localCodingDriver: 'CLAUDE_CODE',
                    },
                })
            )
        ).rejects.toThrow('CodexRuntimeAdapter requires bundle.envelope.localCodingDriver = CODEX')
    })
})
