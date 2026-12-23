import { describe, expect, it, vi } from 'vitest'
import { createStartNoowRuntimeMcpToolContext, getStartNoowRuntimeMcpTool, listStartNoowRuntimeMcpToolNames } from '../tool-registry'
import type {
    AttemptActionAckResponse,
    AskHumanRequestListResponse,
    AskHumanRequestSummary,
    ContextReadResponse,
    ContextSearchResponse,
    PendingLocalRunsResponse,
    PickupResponse,
    RunBundleResponse,
    WorkspaceProjectListResponse,
} from '@/lib/ai/runtime/payload-schemas'

type CapturedRequest = {
    url: string
    method: string
    authorization: string | null
    body?: unknown
}

function createHarness(options?: {
    bundleResponse?: Record<string, unknown>
}) {
    const requests: CapturedRequest[] = []

    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        const headers = new Headers(init?.headers)
        requests.push({
            url,
            method: init?.method ?? 'GET',
            authorization: headers.get('authorization'),
            body,
        })

        const pathname = new URL(url).pathname
        if (pathname === '/api/ai/projects') {
            return new Response(
                JSON.stringify({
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
                }),
                { status: 200 }
            )
        }

        if (pathname === '/api/ai/local-runs/pending') {
            return new Response(JSON.stringify({ items: [] }), { status: 200 })
        }

        if (pathname === '/api/ai/ask-human-requests') {
            return new Response(
                JSON.stringify({
                    id: 'ask_1',
                    taskId: 'task_1',
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'BLOCKER_RESOLUTION',
                    status: 'OPEN',
                    title: 'Need confirmation',
                    question: 'Need confirmation?',
                    contextSummary: 'ctx',
                    impactSummary: 'impact',
                    blockerCode: 'BLOCKER_1',
                    options: [],
                    recommendedOptionValue: null,
                    createdAt: '2026-04-16T12:00:00.000Z',
                    updatedAt: '2026-04-16T12:00:00.000Z',
                }),
                { status: 201 }
            )
        }

        if (pathname === '/api/ai/ask-human-requests/open') {
            return new Response(JSON.stringify({ items: [] }), { status: 200 })
        }

        if (pathname === '/api/ai/context/read') {
            return new Response(
                JSON.stringify({
                    resourceType: 'TASK',
                    resourceId: 'task_1',
                    title: 'Task 1',
                    summary: 'Task summary',
                    content: 'Task content',
                    structuredPayload: {
                        status: 'ACTIVE',
                    },
                    version: '2026-04-16T12:00:00.000Z',
                }),
                { status: 200 }
            )
        }

        if (pathname === '/api/ai/context/search') {
            return new Response(JSON.stringify({ items: [] }), { status: 200 })
        }

        if (pathname.endsWith('/pickup')) {
            return new Response(
                JSON.stringify({
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    runStatus: 'ACTIVE',
                    attemptStatus: 'LEASED',
                    lease: {
                        pickupLeaseVersion: 1,
                        leaseStatus: 'LEASED',
                        leaseAcquiredAt: '2026-04-16T12:00:00.000Z',
                        leaseExpiresAt: '2026-04-16T12:15:00.000Z',
                    },
                }),
                { status: 200 }
            )
        }

        if (pathname.endsWith('/bundle')) {
            return new Response(
                JSON.stringify(
                    options?.bundleResponse ?? {
                        bundleId: 'bundle_1',
                        runId: 'run_1',
                        attemptId: 'attempt_1',
                        attemptNo: 1,
                        contractVersion: '2026-04-15',
                        issuedAt: '2026-04-16T12:00:00.000Z',
                        bundleSequence: 1,
                        pickupLeaseVersion: 1,
                        envelope: {
                            runId: 'run_1',
                            attemptId: 'attempt_1',
                            attemptNo: 1,
                            taskId: 'task_1',
                            employeeId: 'employee_1',
                            executionThreadId: 'thread_1',
                            executionPlane: 'USER_LOCAL',
                            hostType: 'USER_LOCAL_HOST',
                            adapterType: 'LOCAL_CODING',
                            localCodingDriver: 'CLAUDE_CODE',
                            dispatchMode: 'USER_MANUAL_MCP',
                            runtimeProfileId: 'profile_1',
                            goal: 'Ship runtime MCP support',
                            compiledAt: '2026-04-16T12:00:00.000Z',
                            idempotencyKey: 'bundle_1',
                            permissionPreset: 'RECOMMENDED',
                            guardianDecisionMode: 'ALLOW_WITH_GUARDRAILS',
                            capabilityBundle: {
                                fileReadScope: 'REPO_ONLY',
                                fileWriteScope: 'REPO_ONLY',
                                allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                                blockedCommandProfiles: ['install', 'deploy'],
                                networkProfiles: ['repo-default', 'selected-registries'],
                                allowLocalBranchDelivery: true,
                                allowPatchArtifactDelivery: true,
                                allowRemotePush: false,
                                secretScopes: ['project:default'],
                                installDependencies: false,
                                runBuildCommands: false,
                                runTestCommands: true,
                            },
                        },
                        eventIngestPolicy: {
                            requiresPickupLeaseVersion: true,
                            requiresBundleSequence: true,
                        },
                    }
                ),
                { status: 200 }
            )
        }

        return new Response(
            JSON.stringify({
                accepted: true,
                runId: 'run_1',
                attemptId: 'attempt_1',
            }),
            { status: 200 }
        )
    })

    const context = createStartNoowRuntimeMcpToolContext({
        baseUrl: 'http://127.0.0.1:3000',
        localAccessToken: 'local_token_1',
        workspaceId: 'workspace_1',
        contractVersion: '2026-04-15',
        pickupSource: 'startnoow_runtime_mcp',
        pickupClient: {
            tool: 'claude_code',
            clientId: 'client_1',
            clientVersion: '1.0.0',
        },
        fetchFn,
    })

    return {
        context,
        requests,
    }
}

describe('StartNoow runtime MCP tool registry', () => {
    it('exposes the canonical runtime MCP tool set', () => {
        expect(listStartNoowRuntimeMcpToolNames()).toEqual([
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
    })

    it('maps list_projects to workspace project listing with context defaults', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('list_projects')

        const result = await tool!.execute(
            {
                search: 'Alpha',
                status: 'STARTED',
                limit: 10,
                offset: 2,
            },
            context
        ) as WorkspaceProjectListResponse

        expect(result.items).toHaveLength(1)
        expect(result.items[0]?.name).toBe('Alpha Launch')
        expect(requests[0]).toMatchObject({
            method: 'GET',
            authorization: 'Bearer local_token_1',
        })
        expect(requests[0]?.url).toContain('/api/ai/projects?workspaceId=workspace_1')
        expect(requests[0]?.url).toContain('search=Alpha')
        expect(requests[0]?.url).toContain('status=STARTED')
        expect(requests[0]?.url).toContain('limit=10')
        expect(requests[0]?.url).toContain('offset=2')
    })

    it('maps list_assigned_tasks to pending runs', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('list_assigned_tasks')

        const result = await tool!.execute({}, context) as PendingLocalRunsResponse

        expect(result.items).toEqual([])
        expect(requests[0]).toMatchObject({
            method: 'GET',
            authorization: 'Bearer local_token_1',
        })
        expect(requests[0]?.url).toContain('/api/ai/local-runs/pending?workspaceId=workspace_1')
    })

    it('maps pick_task_run to pickup with context defaults', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('pick_task_run')

        const result = await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'pickup_1',
            },
            context
        ) as PickupResponse

        expect(result.lease.pickupLeaseVersion).toBe(1)
        expect(requests[0]).toMatchObject({
            method: 'POST',
        })
        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/pickup')
        expect(requests[0]?.body).toEqual({
            workspaceId: 'workspace_1',
            contractVersion: '2026-04-15',
            idempotencyKey: 'pickup_1',
            pickupSource: 'startnoow_runtime_mcp',
            client: {
                tool: 'claude_code',
                clientId: 'client_1',
                clientVersion: '1.0.0',
            },
            clientCapabilities: undefined,
        })
    })

    it('maps get_run_bundle to the bundle endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('get_run_bundle')

        const result = await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            context
        ) as RunBundleResponse

        expect(result.bundleId).toBe('bundle_1')
        expect(result.envelope.capabilityBundle).toEqual({
            fileReadScope: 'REPO_ONLY',
            fileWriteScope: 'REPO_ONLY',
            allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
            blockedCommandProfiles: ['install', 'deploy'],
            networkProfiles: ['repo-default', 'selected-registries'],
            allowLocalBranchDelivery: true,
            allowPatchArtifactDelivery: true,
            allowRemotePush: false,
            secretScopes: ['project:default'],
            installDependencies: false,
            runBuildCommands: false,
            runTestCommands: true,
        })
        expect(result.envelope.guardianDecisionMode).toBe('ALLOW_WITH_GUARDRAILS')
        expect(context.state.activeBundles.get('run_1:attempt_1')?.bundleId).toBe('bundle_1')
        expect(requests[0]?.method).toBe('GET')
        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/bundle')
    })

    it('maps read_context_resource to the context read endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('read_context_resource')

        const result = await tool!.execute(
            {
                resourceType: 'TASK',
                resourceId: 'task_1',
                mode: 'FULL',
            },
            context
        ) as ContextReadResponse

        expect(result.title).toBe('Task 1')
        expect(requests[0]?.url).toBe('http://127.0.0.1:3000/api/ai/context/read')
        expect(requests[0]?.body).toEqual({
            workspaceId: 'workspace_1',
            resourceType: 'TASK',
            resourceId: 'task_1',
            version: undefined,
            mode: 'FULL',
        })
    })

    it('maps search_context_resources to the context search endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('search_context_resources')

        const result = await tool!.execute(
            {
                query: 'runtime',
                resourceTypes: ['TASK'],
                limit: 5,
            },
            context
        ) as ContextSearchResponse

        expect(result.items).toEqual([])
        expect(requests[0]?.url).toBe('http://127.0.0.1:3000/api/ai/context/search')
        expect(requests[0]?.body).toEqual({
            workspaceId: 'workspace_1',
            query: 'runtime',
            resourceTypes: ['TASK'],
            limit: 5,
        })
    })

    it('maps create_ask_human_request to the ask human creation endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('create_ask_human_request')

        const result = await tool!.execute(
            {
                taskId: 'task_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                type: 'BLOCKER_RESOLUTION',
                title: 'Need confirmation',
                question: 'Need confirmation?',
            },
            context
        ) as AskHumanRequestSummary

        expect(result.id).toBe('ask_1')
        expect(requests[0]?.url).toBe('http://127.0.0.1:3000/api/ai/ask-human-requests')
        expect(requests[0]?.body).toEqual({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_1',
            runId: 'run_1',
            attemptId: 'attempt_1',
            executionThreadId: undefined,
            employeeId: undefined,
            type: 'BLOCKER_RESOLUTION',
            title: 'Need confirmation',
            question: 'Need confirmation?',
            contextSummary: undefined,
            impactSummary: undefined,
            blockerCode: undefined,
            options: undefined,
            recommendedOptionValue: undefined,
        })
    })

    it('maps list_open_ask_human_requests to the open request listing endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('list_open_ask_human_requests')

        const result = await tool!.execute(
            {
                taskId: 'task_1',
            },
            context
        ) as AskHumanRequestListResponse

        expect(result.items).toEqual([])
        expect(requests[0]?.url).toContain('/api/ai/ask-human-requests/open?workspaceId=workspace_1&taskId=task_1')
    })

    it('rejects manual MCP bundles that omit canonical capability guardrails', async () => {
        const { context } = createHarness({
            bundleResponse: {
                bundleId: 'bundle_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                contractVersion: '2026-04-15',
                issuedAt: '2026-04-16T12:00:00.000Z',
                bundleSequence: 1,
                pickupLeaseVersion: 1,
                envelope: {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    taskId: 'task_1',
                    employeeId: 'employee_1',
                    executionThreadId: 'thread_1',
                    executionPlane: 'USER_LOCAL',
                    hostType: 'USER_LOCAL_HOST',
                    adapterType: 'LOCAL_CODING',
                    localCodingDriver: 'CLAUDE_CODE',
                    dispatchMode: 'USER_MANUAL_MCP',
                    runtimeProfileId: 'profile_1',
                    goal: 'Ship runtime MCP support',
                    compiledAt: '2026-04-16T12:00:00.000Z',
                    idempotencyKey: 'bundle_1',
                },
                eventIngestPolicy: {
                    requiresPickupLeaseVersion: true,
                    requiresBundleSequence: true,
                },
            },
        })
        const tool = getStartNoowRuntimeMcpTool('get_run_bundle')

        await expect(
            tool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                },
                context
            )
        ).rejects.toThrow('Manual MCP run bundle is missing canonical capabilityBundle.')
    })

    it('maps report_preflight to the preflight endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('report_preflight')

        const result = await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'preflight_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'PASSED',
                checks: [],
            },
            context
        ) as AttemptActionAckResponse

        expect(result.accepted).toBe(true)
        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/preflight')
        expect(requests[0]?.body).toEqual({
            idempotencyKey: 'preflight_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            status: 'PASSED',
            checks: [],
            summary: undefined,
        })
    })

    it('rejects blocked preflight payloads that omit blocked checks', () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('report_preflight')

        expect(() =>
            tool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    idempotencyKey: 'preflight_2',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    status: 'BLOCKED',
                    checks: [],
                },
                context
            )
        ).toThrow('Blocked preflight must include at least one BLOCKED check.')
        expect(requests).toHaveLength(0)
    })

    it('uses the cached bundle to reject stale preflight writeback guardrails', async () => {
        const { context, requests } = createHarness()
        const bundleTool = getStartNoowRuntimeMcpTool('get_run_bundle')
        const preflightTool = getStartNoowRuntimeMcpTool('report_preflight')

        await bundleTool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            context
        )

        expect(() =>
            preflightTool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    idempotencyKey: 'preflight_3',
                    pickupLeaseVersion: 1,
                    bundleSequence: 2,
                    status: 'PASSED',
                    checks: [],
                },
                context
            )
        ).toThrow(
            'report_preflight is using stale local guardrails. Refetch get_run_bundle first. Expected pickupLeaseVersion=1 and bundleSequence=1.'
        )
        expect(requests).toHaveLength(1)
    })

    it('maps report_progress to the events endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('report_progress')

        await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'batch_1',
                idempotencyKey: 'progress_1',
                contractVersion: '2026-04-15',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                events: [
                    {
                        eventId: 'evt_1',
                        eventVersion: '1',
                        category: 'STAGE',
                        type: 'STAGE_CHANGED',
                        occurredAt: '2026-04-16T12:00:00.000Z',
                    },
                ],
            },
            context
        )

        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/events')
        expect(requests[0]?.body).toEqual({
            batchId: 'batch_1',
            idempotencyKey: 'progress_1',
            contractVersion: '2026-04-15',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            events: [
                {
                    eventId: 'evt_1',
                    eventVersion: '1',
                    category: 'STAGE',
                    type: 'STAGE_CHANGED',
                    occurredAt: '2026-04-16T12:00:00.000Z',
                },
            ],
        })
    })

    it('uses the cached bundle to reject stale progress writeback guardrails', async () => {
        const { context, requests } = createHarness()
        const bundleTool = getStartNoowRuntimeMcpTool('get_run_bundle')
        const progressTool = getStartNoowRuntimeMcpTool('report_progress')

        await bundleTool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            context
        )

        expect(() =>
            progressTool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    batchId: 'batch_2',
                    idempotencyKey: 'progress_2',
                    contractVersion: '2026-04-15',
                    pickupLeaseVersion: 1,
                    bundleSequence: 2,
                    events: [
                        {
                            eventId: 'evt_2',
                            eventVersion: '1',
                            category: 'STAGE',
                            type: 'STAGE_CHANGED',
                            occurredAt: '2026-04-16T12:01:00.000Z',
                        },
                    ],
                },
                context
            )
        ).toThrow(
            'report_progress is using stale local guardrails. Refetch get_run_bundle first. Expected pickupLeaseVersion=1 and bundleSequence=1.'
        )
        expect(requests).toHaveLength(1)
    })

    it('maps report_blocker to the blocker endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('report_blocker')

        await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'blocker_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'MISSING_ENV',
                summary: 'env missing',
            },
            context
        )

        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/blocker')
        expect(requests[0]?.body).toEqual({
            idempotencyKey: 'blocker_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            code: 'MISSING_ENV',
            summary: 'env missing',
            needsAskHuman: undefined,
            suggestedAskHumanType: undefined,
            fallbackRecommendation: undefined,
            askHuman: undefined,
            details: undefined,
        })
    })

    it('passes Ask Human escalation fields through report_blocker', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('report_blocker')

        await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'blocker_ask_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                code: 'SCOPE_UNCLEAR',
                summary: 'scope unclear',
                needsAskHuman: true,
                suggestedAskHumanType: 'SCOPE_CONFIRMATION',
                fallbackRecommendation: 'ASK_HUMAN',
                askHuman: {
                    title: 'Confirm scope',
                    question: 'Should this include billing?',
                },
            },
            context
        )

        expect(requests[0]?.body).toEqual({
            idempotencyKey: 'blocker_ask_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            code: 'SCOPE_UNCLEAR',
            summary: 'scope unclear',
            needsAskHuman: true,
            suggestedAskHumanType: 'SCOPE_CONFIRMATION',
            fallbackRecommendation: 'ASK_HUMAN',
            askHuman: {
                title: 'Confirm scope',
                question: 'Should this include billing?',
            },
            details: undefined,
        })
    })

    it('uses the cached bundle to reject stale blocker writeback guardrails', async () => {
        const { context, requests } = createHarness()
        const bundleTool = getStartNoowRuntimeMcpTool('get_run_bundle')
        const blockerTool = getStartNoowRuntimeMcpTool('report_blocker')

        await bundleTool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            context
        )

        expect(() =>
            blockerTool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    idempotencyKey: 'blocker_2',
                    pickupLeaseVersion: 2,
                    bundleSequence: 1,
                    code: 'LEASE_EXPIRED',
                    summary: 'stale local lease',
                },
                context
            )
        ).toThrow(
            'report_blocker is using stale local guardrails. Refetch get_run_bundle first. Expected pickupLeaseVersion=1 and bundleSequence=1.'
        )
        expect(requests).toHaveLength(1)
    })

    it('maps upload_artifact to the artifacts endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('upload_artifact')

        await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'artifact_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                artifacts: [
                    {
                        type: 'RUN_SUMMARY',
                        title: 'Summary',
                        content: 'done',
                    },
                ],
            },
            context
        )

        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/artifacts')
        expect(requests[0]?.body).toEqual({
            idempotencyKey: 'artifact_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Summary',
                    content: 'done',
                },
            ],
        })
    })

    it('rejects artifact delivery modes blocked by the cached capability bundle', async () => {
        const { context, requests } = createHarness()
        const bundleTool = getStartNoowRuntimeMcpTool('get_run_bundle')
        const artifactTool = getStartNoowRuntimeMcpTool('upload_artifact')

        await bundleTool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
            },
            context
        )

        const cachedBundle = context.state.activeBundles.get('run_1:attempt_1')
        if (!cachedBundle?.envelope.capabilityBundle) {
            throw new Error('expected cached bundle')
        }
        cachedBundle.envelope.capabilityBundle.allowLocalBranchDelivery = false

        expect(() =>
            artifactTool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    idempotencyKey: 'artifact_2',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    artifacts: [
                        {
                            type: 'LOCAL_BRANCH',
                            title: 'feature/runtime-v04',
                            uri: 'git://local/feature/runtime-v04',
                        },
                    ],
                },
                context
            )
        ).toThrow('权限方案禁止当前交付方式')
        expect(requests).toHaveLength(1)
    })

    it('maps submit_completion to the completion endpoint', async () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('submit_completion')

        await tool!.execute(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                idempotencyKey: 'completion_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'done',
                reasonCode: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated patch before merge',
                artifactsComplete: true,
            },
            context
        )

        expect(requests[0]?.url).toContain('/api/ai/runs/run_1/attempts/attempt_1/completion')
        expect(requests[0]?.body).toEqual({
            idempotencyKey: 'completion_1',
            pickupLeaseVersion: 1,
            bundleSequence: 1,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: undefined,
            summary: 'done',
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            evidence: undefined,
            remainingWork: undefined,
            risks: undefined,
        })
    })

    it('rejects non-canonical completion decision and outcome pairings locally', () => {
        const { context, requests } = createHarness()
        const tool = getStartNoowRuntimeMcpTool('submit_completion')

        expect(() =>
            tool!.execute(
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    idempotencyKey: 'completion_2',
                    pickupLeaseVersion: 1,
                    bundleSequence: 1,
                    decision: 'DONE',
                    outcomeStatus: 'BLOCKED_ENVIRONMENT',
                    summary: 'blocked by missing toolchain',
                },
                context
            )
        ).toThrow('Completion decision DONE 与 outcomeStatus BLOCKED_ENVIRONMENT 不匹配')
        expect(requests).toHaveLength(0)
    })
})
