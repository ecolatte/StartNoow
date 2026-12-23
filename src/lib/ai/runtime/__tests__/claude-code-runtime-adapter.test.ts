import { describe, expect, it } from 'vitest'
import { ClaudeCodeRuntimeAdapter } from '../claude-code-runtime-adapter'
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
            goal: 'Ship the Claude Code adapter',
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
        summary: 'Delivered through Claude Code runtime adapter',
        ...overrides,
    }
}

describe('ClaudeCodeRuntimeAdapter', () => {
    it('maps preflight and completion through the canonical local-coding defaults', async () => {
        const adapter = new ClaudeCodeRuntimeAdapter({
            source: 'claude-code',
        })

        await adapter.prepareBundle(buildBundle())

        await expect(adapter.mapPreflight(buildPreflightPayload())).resolves.toEqual([
            expect.objectContaining({
                type: 'PREFLIGHT_REPORTED',
                source: 'claude-code',
            }),
        ])
        await expect(adapter.mapCompletion(buildCompletionPayload())).resolves.toEqual([
            expect.objectContaining({
                type: 'COMPLETION_SUBMITTED',
                source: 'claude-code',
            }),
        ])
    })

    it('rejects bundles that target the wrong local driver', async () => {
        const adapter = new ClaudeCodeRuntimeAdapter()

        await expect(adapter.prepareBundle(
            buildBundle({
                envelope: {
                    ...buildBundle().envelope,
                    localCodingDriver: 'CODEX',
                },
            })
        )).rejects.toThrow('ClaudeCodeRuntimeAdapter requires bundle.envelope.localCodingDriver = CLAUDE_CODE')
    })

    it('maps stream-json init, tool use, and result events into normalized runtime events', async () => {
        const adapter = new ClaudeCodeRuntimeAdapter({
            source: 'claude-code',
        })

        await adapter.prepareBundle(buildBundle())

        await expect(adapter.mapRawEvent({
            type: 'system',
            subtype: 'init',
            session_id: 'session_1',
            permissionMode: 'bypassPermissions',
        })).resolves.toEqual([
            expect.objectContaining({
                type: 'ACTION_REQUESTED',
                source: 'claude-code',
                summary: 'Claude Code session initialized.',
            }),
        ])

        await expect(adapter.mapRawEvent({
            type: 'assistant',
            uuid: 'evt_assistant_1',
            message: {
                content: [
                    {
                        type: 'tool_use',
                        name: 'Bash',
                        input: {
                            command: 'npm test',
                        },
                    },
                    {
                        type: 'text',
                        text: 'Running the local tests now.',
                    },
                ],
            },
        })).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_assistant_1',
                type: 'ACTION_REQUESTED',
                summary: 'Claude Code requested Bash.',
            }),
            expect.objectContaining({
                type: 'CLAUDE_ASSISTANT_MESSAGE',
                projectionPolicy: 'AUDIT_ONLY',
                summary: 'Running the local tests now.',
            }),
        ])

        await expect(adapter.mapRawEvent({
            type: 'result',
            uuid: 'evt_result_1',
            is_error: true,
            result: 'Invalid API key · Please run /login',
            duration_ms: 2500,
        })).resolves.toEqual([
            expect.objectContaining({
                id: 'evt_result_1',
                type: 'ACTION_FAILED',
                stage: 'DELIVERING',
                summary: 'Invalid API key · Please run /login',
            }),
        ])
    })
})
