import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

type ToolCallResult = {
    content: Array<{
        type: string
        text?: string
    }>
    structuredContent?: Record<string, unknown>
    isError?: boolean
}

describe.sequential('StartNoow runtime MCP stdio server', () => {
    let client: Client | undefined

    beforeAll(async () => {
        const transport = new StdioClientTransport({
            command: process.execPath,
            args: ['--import', 'tsx', 'scripts/test-fixtures/startnoow-runtime-mcp-stdio-fixture.ts'],
            cwd: process.cwd(),
            stderr: 'pipe',
            env: {
                ...Object.fromEntries(
                    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
                ),
                STARTNOOW_LOCAL_ACCESS_TOKEN: 'local_token_1',
                STARTNOOW_WORKSPACE_ID: 'workspace_1',
                STARTNOOW_RUNTIME_TOOL: 'claude_code',
                STARTNOOW_RUNTIME_CLIENT_ID: 'client_1',
                STARTNOOW_RUNTIME_CLIENT_VERSION: '1.0.0',
            },
        })

        client = new Client(
            {
                name: 'runtime-mcp-stdio-test-client',
                version: '1.0.0',
            },
            {
                capabilities: {},
            }
        )

        await client.connect(transport)
    }, 20000)

    beforeEach(() => {
        expect(client).toBeDefined()
    })

    afterAll(async () => {
        if (client) {
            await client.close()
        }
    })

    it('exposes the canonical runtime MCP tool list over stdio', async () => {
        const result = await client!.listTools()

        expect(client!.getInstructions()).toContain('1. list_assigned_tasks')
        expect(client!.getInstructions()).toContain('obey capabilityBundle and guardianDecisionMode')
        expect(result.tools.map(tool => tool.name)).toEqual([
            'list_projects',
            'list_assigned_tasks',
            'pick_task_run',
            'get_run_bundle',
            'read_context_resource',
            'search_context_resources',
            'create_ask_human_request',
            'list_open_ask_human_requests',
            'report_preflight',
            'report_progress',
            'report_blocker',
            'upload_artifact',
            'submit_completion',
        ])

        const pickTool = result.tools.find(tool => tool.name === 'pick_task_run')
        expect(pickTool?.inputSchema.properties).toEqual(
            expect.objectContaining({
                runId: expect.any(Object),
                attemptId: expect.any(Object),
                idempotencyKey: expect.any(Object),
            })
        )

        const artifactTool = result.tools.find(tool => tool.name === 'upload_artifact')
        expect(artifactTool?.inputSchema.properties).toEqual(
            expect.objectContaining({
                pickupLeaseVersion: expect.any(Object),
                bundleSequence: expect.any(Object),
                artifacts: expect.any(Object),
            })
        )
    })

    it('calls list_projects through stdio and returns structured workspace projects', async () => {
        const result = await client!.callTool({
            name: 'list_projects',
            arguments: {
                search: 'Alpha',
                status: 'STARTED',
                limit: 10,
                offset: 0,
            },
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual({
            items: [
                {
                    id: 'project_1',
                    name: 'Alpha Launch',
                    identifier: 'ALPHA',
                    summary: 'Ship the alpha release',
                    icon: '🚀',
                    color: '#2563eb',
                    status: 'STARTED',
                    health: 'ON_TRACK',
                    startDate: '2026-04-01T00:00:00.000Z',
                    endDate: null,
                    client: {
                        id: 'client_1',
                        name: 'Acme',
                    },
                    owner: {
                        id: 'user_1',
                        name: 'Alan',
                    },
                    _count: {
                        tasks: 12,
                        documents: 3,
                    },
                    createdAt: '2026-04-16T12:00:00.000Z',
                    updatedAt: '2026-04-17T12:00:00.000Z',
                },
            ],
        })
        expect(result.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: 'Found 1 project(s) in the current workspace.',
            })
        )
    })

    it('calls list_assigned_tasks through stdio and returns structured pending items', async () => {
        const result = await client!.callTool({
            name: 'list_assigned_tasks',
            arguments: {},
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual({
            items: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    taskTitle: 'Validate runtime MCP stdio transport',
                    employeeId: 'employee_1',
                    employeeName: 'Runtime Worker',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    leaseStatus: 'PENDING_PICKUP',
                    createdAt: '2026-04-16T12:00:00.000Z',
                },
            ],
        })
        expect(result.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: 'Found 1 assigned task run(s) waiting for local pickup.',
            })
        )
    })

    it('calls pick_task_run through stdio and preserves structured pickup defaults', async () => {
        const result = await client!.callTool({
            name: 'pick_task_run',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'pickup_stdio_1',
            },
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptStatus: 'LEASED',
                lease: expect.objectContaining({
                    pickupLeaseVersion: 1,
                }),
            })
        )
        expect(result.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Picked up run run_1 attempt 1'),
            })
        )
    })

    it('runs the canonical pending -> pickup -> bundle -> preflight -> progress -> artifact -> completion flow through stdio', async () => {
        const pending = await client!.callTool({
            name: 'list_assigned_tasks',
            arguments: {},
        }) as ToolCallResult
        const pendingItems = pending.structuredContent?.items as Array<Record<string, unknown>> | undefined

        expect(pending.isError).not.toBe(true)
        expect(Array.isArray(pendingItems)).toBe(true)
        expect(pendingItems?.[0]).toEqual(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptStatus: 'DISPATCHED',
            })
        )

        const pickup = await client!.callTool({
            name: 'pick_task_run',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'pickup_stdio_flow_1',
            },
        }) as ToolCallResult

        expect(pickup.isError).not.toBe(true)
        expect(pickup.structuredContent).toEqual(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                lease: expect.objectContaining({
                    pickupLeaseVersion: 1,
                }),
            })
        )

        const bundle = await client!.callTool({
            name: 'get_run_bundle',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
        }) as ToolCallResult

        expect(bundle.isError).not.toBe(true)
        expect(bundle.structuredContent).toEqual(
            expect.objectContaining({
                bundleId: 'bundle_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                bundleSequence: 1,
                pickupLeaseVersion: 1,
                envelope: expect.objectContaining({
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                    capabilityBundle: expect.objectContaining({
                        allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                        networkProfiles: ['repo-default', 'selected-registries'],
                    }),
                }),
                eventIngestPolicy: expect.objectContaining({
                    requiresPickupLeaseVersion: true,
                    requiresBundleSequence: true,
                }),
            })
        )
        expect(bundle.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('guardian ALLOW_WITH_GUARDRAILS'),
            })
        )
        expect(bundle.content[0]?.text).toContain('pickupLeaseVersion=1 and bundleSequence=1')

        const preflight = await client!.callTool({
            name: 'report_preflight',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'preflight_stdio_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'PASSED',
                checks: [
                    {
                        code: 'LOCAL_REPOSITORY_READY',
                        status: 'PASSED',
                        message: 'Repository is ready for local execution.',
                    },
                ],
            },
        }) as ToolCallResult

        expect(preflight.isError).not.toBe(true)
        expect(preflight.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    status: 'PASSED',
                    checkCount: 1,
                    replayed: true,
                },
            })
        )
        expect(preflight.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Recorded preflight for run run_1 attempt attempt_1.'),
            })
        )
        expect(preflight.content[0]?.text).toContain('Active guardrails:')
        expect(preflight.content[0]?.text).toContain('preset RECOMMENDED')

        const progress = await client!.callTool({
            name: 'report_progress',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'batch_stdio_flow_1',
                idempotencyKey: 'progress_stdio_flow_1',
                contractVersion: '2026-04-15',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                events: [
                    {
                        eventId: 'evt_stdio_flow_stage_1',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'STAGE_CHANGED',
                        stage: 'ACTING',
                        summary: 'Applying runtime patch',
                        occurredAt: '2026-04-16T12:03:00.000Z',
                    },
                    {
                        eventId: 'evt_stdio_flow_summary_1',
                        eventVersion: '1',
                        category: 'DELIVERY',
                        type: 'SUMMARY_UPDATED',
                        summary: 'Runtime patch applied',
                        occurredAt: '2026-04-16T12:04:00.000Z',
                    },
                ],
            },
        }) as ToolCallResult

        expect(progress.isError).not.toBe(true)
        expect(progress.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    batchId: 'batch_stdio_flow_1',
                    eventCount: 2,
                    replayed: true,
                },
            })
        )
        expect(progress.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Accepted progress batch for run run_1 attempt attempt_1.'),
            })
        )
        expect(progress.content[0]?.text).toContain('2 event(s) accepted')
        expect(progress.content[0]?.text).toContain('Active guardrails:')

        const artifact = await client!.callTool({
            name: 'upload_artifact',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'artifact_stdio_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                artifacts: [
                    {
                        type: 'RUN_SUMMARY',
                        title: 'Runtime summary',
                        content: 'Structured artifact uploaded from canonical stdio flow',
                    },
                ],
            },
        }) as ToolCallResult

        expect(artifact.isError).not.toBe(true)
        expect(artifact.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    artifactCount: 1,
                    replayed: true,
                },
            })
        )
        expect(artifact.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Uploaded artifacts for run run_1 attempt attempt_1.'),
            })
        )
        expect(artifact.content[0]?.text).toContain('Accepted artifact types: RUN_SUMMARY')
        expect(artifact.content[0]?.text).toContain('Active guardrails:')

        const completion = await client!.callTool({
            name: 'submit_completion',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'completion_stdio_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Delivered through stdio MCP flow',
                confidence: 0.98,
                evidence: {
                    artifact: 'runtime-summary',
                },
            },
        }) as ToolCallResult

        expect(completion.isError).not.toBe(true)
        expect(completion.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    outcomeStatus: 'COMPLETED',
                },
            })
        )
        expect(completion.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Submitted completion for run run_1 attempt attempt_1.'),
            })
        )
        expect(completion.content[0]?.text).toContain('Decision DONE; outcome COMPLETED.')
        expect(completion.content[0]?.text).toContain('Active guardrails:')
    })

    it('runs the blocked pickup -> bundle -> blocked preflight -> blocker flow through stdio', async () => {
        const pickup = await client!.callTool({
            name: 'pick_task_run',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'pickup_stdio_blocked_flow_1',
            },
        }) as ToolCallResult

        expect(pickup.isError).not.toBe(true)
        expect(pickup.structuredContent).toEqual(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                lease: expect.objectContaining({
                    pickupLeaseVersion: 1,
                }),
            })
        )

        const bundle = await client!.callTool({
            name: 'get_run_bundle',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
        }) as ToolCallResult

        expect(bundle.isError).not.toBe(true)
        expect(bundle.structuredContent).toEqual(
            expect.objectContaining({
                bundleId: 'bundle_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                bundleSequence: 1,
                pickupLeaseVersion: 1,
            })
        )

        const preflight = await client!.callTool({
            name: 'report_preflight',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'preflight_stdio_blocked_flow_1',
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
            },
        }) as ToolCallResult

        expect(preflight.isError).not.toBe(true)
        expect(preflight.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    status: 'BLOCKED',
                    checkCount: 1,
                    replayed: true,
                },
            })
        )
        expect(preflight.content[0]?.text).toContain('Recorded blocked preflight')
        expect(preflight.content[0]?.text).toContain('缺少 Git 凭证')
        expect(preflight.content[0]?.text).toContain('Active guardrails remain')

        const blocker = await client!.callTool({
            name: 'report_blocker',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'blocker_stdio_blocked_flow_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
                details: {
                    missingScope: 'repo',
                    nextAction: 'configure git credential',
                },
            },
        }) as ToolCallResult

        expect(blocker.isError).not.toBe(true)
        expect(blocker.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    replayed: true,
                },
            })
        )
        expect(blocker.content[0]?.text).toContain('Recorded blocker for run run_1 attempt attempt_1.')
        expect(blocker.content[0]?.text).toContain('缺少 Git 凭证')
        expect(blocker.content[0]?.text).toContain('补齐 Git 凭证或 SSH Key')
    })

    it('calls report_blocker through stdio and returns structured blocker ack content', async () => {
        const result = await client!.callTool({
            name: 'report_blocker',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'blocker_stdio_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential is missing for push',
                details: {
                    missingScope: 'repo',
                },
            },
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    replayed: true,
                },
            })
        )
        expect(result.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Recorded blocker for run run_1 attempt attempt_1.'),
            })
        )
        expect(result.content[0]?.text).toContain('缺少 Git 凭证')
        expect(result.content[0]?.text).toContain('补齐 Git 凭证或 SSH Key')
    })

    it('surfaces blocked preflight guidance after fetching the active bundle', async () => {
        const bundle = await client!.callTool({
            name: 'get_run_bundle',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
        }) as ToolCallResult

        expect(bundle.isError).not.toBe(true)

        const result = await client!.callTool({
            name: 'report_preflight',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'preflight_stdio_blocked_1',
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
            },
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    status: 'BLOCKED',
                    checkCount: 1,
                    replayed: true,
                },
            })
        )
        expect(result.content[0]?.text).toContain('Recorded blocked preflight')
        expect(result.content[0]?.text).toContain('缺少 Git 凭证')
        expect(result.content[0]?.text).toContain('补齐 Git 凭证或 SSH Key')
        expect(result.content[0]?.text).toContain('Active guardrails remain')
    })

    it('calls upload_artifact through stdio and returns structured ack content', async () => {
        const result = await client!.callTool({
            name: 'upload_artifact',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'artifact_stdio_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                artifacts: [
                    {
                        type: 'RUN_SUMMARY',
                        title: 'Runtime summary',
                        content: 'Structured artifact uploaded',
                    },
                ],
            },
        }) as ToolCallResult

        expect(result.isError).not.toBe(true)
        expect(result.structuredContent).toEqual(
            expect.objectContaining({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
                details: {
                    artifactCount: 1,
                    replayed: true,
                },
            })
        )
        expect(result.content[0]).toEqual(
            expect.objectContaining({
                type: 'text',
                text: expect.stringContaining('Uploaded artifacts for run run_1 attempt attempt_1.'),
            })
        )
        expect(result.content[0]?.text).toContain('Accepted artifact types: RUN_SUMMARY.')
    })

    it('rejects stale progress guardrails through stdio after the bundle has been fetched', async () => {
        const bundle = await client!.callTool({
            name: 'get_run_bundle',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
        }) as ToolCallResult

        expect(bundle.isError).not.toBe(true)

        const result = await client!.callTool({
            name: 'report_progress',
            arguments: {
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'batch_stdio_stale_1',
                idempotencyKey: 'progress_stdio_stale_1',
                contractVersion: '2026-04-15',
                pickupLeaseVersion: 1,
                bundleSequence: 2,
                events: [
                    {
                        eventId: 'evt_stdio_stale_1',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'STAGE_CHANGED',
                        occurredAt: '2026-04-16T12:08:00.000Z',
                    },
                ],
            },
        }) as ToolCallResult

        expect(result.isError).toBe(true)
        expect(result.content[0]?.text).toContain('report_progress is using stale local guardrails')
        expect(result.content[0]?.text).toContain('pickupLeaseVersion=1 and bundleSequence=1')
    })
})
