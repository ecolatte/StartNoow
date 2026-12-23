import { loadStartNoowRuntimeMcpConfigFromEnv, runStartNoowRuntimeMcpServer } from '@/lib/ai/mcp'

function jsonResponse(status: number, payload: unknown): Response {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'content-type': 'application/json',
        },
    })
}

function parseRequestBody(init?: RequestInit): unknown {
    if (!init?.body || typeof init.body !== 'string') {
        return undefined
    }

    return JSON.parse(init.body)
}

async function main(): Promise<void> {
    const config = loadStartNoowRuntimeMcpConfigFromEnv()

    await runStartNoowRuntimeMcpServer({
        ...config,
        fetchFn: async (input, init) => {
            const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url)
            const headers = new Headers(init?.headers)
            const authorization = headers.get('authorization')
            const body = parseRequestBody(init)

            if (authorization !== `Bearer ${config.localAccessToken}`) {
                return jsonResponse(401, {
                    error: 'fixture authorization mismatch',
                })
            }

            if (init?.method === 'GET' && url.pathname === '/api/ai/projects') {
                if (
                    url.searchParams.get('workspaceId') !== config.workspaceId
                    || url.searchParams.get('search') !== 'Alpha'
                    || url.searchParams.get('status') !== 'STARTED'
                    || url.searchParams.get('limit') !== '10'
                    || url.searchParams.get('offset') !== '0'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture project list query mismatch',
                        details: Object.fromEntries(url.searchParams.entries()),
                    })
                }

                return jsonResponse(200, {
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
            }

            if (init?.method === 'GET' && url.pathname === '/api/ai/local-runs/pending') {
                if (url.searchParams.get('workspaceId') !== config.workspaceId) {
                    return jsonResponse(400, {
                        error: 'fixture workspaceId mismatch for pending runs',
                    })
                }

                return jsonResponse(200, {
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
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/pickup') {
                const pickupBody = body as Record<string, unknown> | undefined
                const pickupIdempotencyKey =
                    typeof pickupBody?.idempotencyKey === 'string' ? pickupBody.idempotencyKey : null

                if (
                    pickupBody?.workspaceId !== config.workspaceId
                    || !pickupIdempotencyKey?.startsWith('pickup_stdio_')
                    || pickupBody?.pickupSource !== 'startnoow_runtime_mcp'
                    || (pickupBody?.client as Record<string, unknown> | undefined)?.tool !== 'claude_code'
                    || (pickupBody?.client as Record<string, unknown> | undefined)?.clientId !== 'client_1'
                    || (pickupBody?.client as Record<string, unknown> | undefined)?.clientVersion !== '1.0.0'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture pickup payload mismatch',
                        details: pickupBody,
                    })
                }

                return jsonResponse(200, {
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
                })
            }

            if (init?.method === 'GET' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/bundle') {
                return jsonResponse(200, {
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
                        goal: 'Validate runtime MCP stdio transport',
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
                })
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/preflight') {
                const preflightBody = body as Record<string, unknown> | undefined
                const checks = preflightBody?.checks as Array<Record<string, unknown>> | undefined
                const preflightIdempotencyKey =
                    typeof preflightBody?.idempotencyKey === 'string' ? preflightBody.idempotencyKey : null
                const status = preflightBody?.status
                const isPassedFlow =
                    status === 'PASSED'
                    && Array.isArray(checks)
                    && checks.length === 1
                    && checks[0]?.code === 'LOCAL_REPOSITORY_READY'
                    && checks[0]?.status === 'PASSED'
                const isBlockedFlow =
                    status === 'BLOCKED'
                    && Array.isArray(checks)
                    && checks.length === 1
                    && checks[0]?.code === 'MISSING_GIT_CREDENTIAL'
                    && checks[0]?.status === 'BLOCKED'

                if (
                    !preflightIdempotencyKey?.startsWith('preflight_stdio_')
                    || preflightBody?.pickupLeaseVersion !== 1
                    || preflightBody?.bundleSequence !== 1
                    || (!isPassedFlow && !isBlockedFlow)
                ) {
                    return jsonResponse(400, {
                        error: 'fixture preflight payload mismatch',
                        details: preflightBody,
                    })
                }

                return jsonResponse(200, {
                    accepted: true,
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    details: {
                        status,
                        checkCount: 1,
                        replayed: true,
                    },
                })
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/artifacts') {
                const artifactBody = body as Record<string, unknown> | undefined
                const artifacts = artifactBody?.artifacts as Array<Record<string, unknown>> | undefined
                const artifactIdempotencyKey =
                    typeof artifactBody?.idempotencyKey === 'string' ? artifactBody.idempotencyKey : null

                if (
                    !artifactIdempotencyKey?.startsWith('artifact_stdio_')
                    || artifactBody?.pickupLeaseVersion !== 1
                    || artifactBody?.bundleSequence !== 1
                    || !Array.isArray(artifacts)
                    || artifacts.length !== 1
                    || artifacts[0]?.type !== 'RUN_SUMMARY'
                    || artifacts[0]?.title !== 'Runtime summary'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture artifact payload mismatch',
                        details: artifactBody,
                    })
                }

                return jsonResponse(200, {
                    accepted: true,
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    details: {
                        artifactCount: 1,
                        replayed: true,
                    },
                })
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/events') {
                const eventsBody = body as Record<string, unknown> | undefined
                const events = eventsBody?.events as Array<Record<string, unknown>> | undefined
                const progressIdempotencyKey =
                    typeof eventsBody?.idempotencyKey === 'string' ? eventsBody.idempotencyKey : null

                if (
                    !progressIdempotencyKey?.startsWith('progress_stdio_')
                    || typeof eventsBody?.batchId !== 'string'
                    || eventsBody?.contractVersion !== '2026-04-15'
                    || eventsBody?.pickupLeaseVersion !== 1
                    || eventsBody?.bundleSequence !== 1
                    || !Array.isArray(events)
                    || events.length !== 2
                    || events[0]?.type !== 'STAGE_CHANGED'
                    || events[1]?.type !== 'SUMMARY_UPDATED'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture events payload mismatch',
                        details: eventsBody,
                    })
                }

                return jsonResponse(200, {
                    accepted: true,
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    details: {
                        batchId: eventsBody.batchId,
                        eventCount: 2,
                        replayed: true,
                    },
                })
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/blocker') {
                const blockerBody = body as Record<string, unknown> | undefined
                const blockerIdempotencyKey =
                    typeof blockerBody?.idempotencyKey === 'string' ? blockerBody.idempotencyKey : null

                if (
                    !blockerIdempotencyKey?.startsWith('blocker_stdio_')
                    || blockerBody?.pickupLeaseVersion !== 1
                    || blockerBody?.bundleSequence !== 1
                    || blockerBody?.code !== 'MISSING_GIT_CREDENTIAL'
                    || blockerBody?.summary !== 'Git credential is missing for push'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture blocker payload mismatch',
                        details: blockerBody,
                    })
                }

                return jsonResponse(200, {
                    accepted: true,
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    details: {
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        replayed: true,
                    },
                })
            }

            if (init?.method === 'POST' && url.pathname === '/api/ai/runs/run_1/attempts/attempt_1/completion') {
                const completionBody = body as Record<string, unknown> | undefined
                const completionIdempotencyKey =
                    typeof completionBody?.idempotencyKey === 'string' ? completionBody.idempotencyKey : null

                if (
                    !completionIdempotencyKey?.startsWith('completion_stdio_')
                    || completionBody?.pickupLeaseVersion !== 1
                    || completionBody?.bundleSequence !== 1
                    || completionBody?.decision !== 'DONE'
                    || completionBody?.outcomeStatus !== 'COMPLETED'
                    || completionBody?.summary !== 'Delivered through stdio MCP flow'
                ) {
                    return jsonResponse(400, {
                        error: 'fixture completion payload mismatch',
                        details: completionBody,
                    })
                }

                return jsonResponse(200, {
                    accepted: true,
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    details: {
                        outcomeStatus: 'COMPLETED',
                    },
                })
            }

            return jsonResponse(404, {
                error: `Unhandled fixture route: ${init?.method ?? 'GET'} ${url.pathname}`,
            })
        },
    })
}

main().catch(error => {
    console.error('[StartNoow MCP stdio fixture] failed to start', error)
    process.exit(1)
})
