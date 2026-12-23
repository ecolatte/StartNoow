import { z } from 'zod/v4'
import { RUNTIME_CONTRACT_VERSION } from '@/lib/ai/runtime/dispatch/constants'
import {
    AttemptActionAckResponseSchema,
    AskHumanRequestListResponseSchema,
    AskHumanRequestSummarySchema,
    ContextReadResponseSchema,
    ContextSearchResponseSchema,
    LeaseMutationResponseSchema,
    PendingLocalRunsResponseSchema,
    PickupResponseSchema,
    RunBundleResponseSchema,
    WorkerHeartbeatResponseSchema,
    WorkerPolicyResponseSchema,
    WorkerRegistrationResponseSchema,
    WorkspaceProjectListResponseSchema,
} from '@/lib/ai/runtime/payload-schemas'
import type {
    GetWorkerPolicyInput,
    HeartbeatWorkerInput,
    RegisterWorkerInput,
    StartNoowRuntimeMcpClientConfig,
} from './types'
import type {
    GetRunBundleInput,
    ReleaseLeaseInput,
    ListProjectsInput,
    ListAssignedTasksInput,
    PickTaskRunInput,
    ReportBlockerInput,
    ReportPreflightInput,
    ReportProgressInput,
    RenewLeaseInput,
    CreateAskHumanRequestInput,
    ListOpenAskHumanRequestsInput,
    ReadContextResourceInput,
    SearchContextResourcesInput,
    SubmitCompletionInput,
    UploadArtifactInput,
} from './schemas'

type JsonObject = Record<string, unknown>

function normalizeBaseUrl(baseUrl: string): string {
    return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
}

function encodePathSegment(value: string): string {
    return encodeURIComponent(value)
}

async function parseResponseBody(response: Response): Promise<unknown> {
    const text = await response.text()
    if (!text) {
        return null
    }

    try {
        return JSON.parse(text)
    } catch {
        return text
    }
}

function toErrorMessage(body: unknown, fallback: string): string {
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
        return body.error
    }

    if (typeof body === 'string' && body.trim().length > 0) {
        return body
    }

    return fallback
}

export class StartNoowRuntimeMcpApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly details?: unknown,
        readonly body?: unknown,
    ) {
        super(message)
        this.name = 'StartNoowRuntimeMcpApiError'
    }
}

export class StartNoowRuntimeMcpClient {
    private readonly baseUrl: string
    private readonly fetchFn: NonNullable<StartNoowRuntimeMcpClientConfig['fetchFn']>

    constructor(private readonly config: StartNoowRuntimeMcpClientConfig) {
        this.baseUrl = normalizeBaseUrl(config.baseUrl)
        this.fetchFn = config.fetchFn ?? fetch
    }

    private async request<ResponseT>(
        path: string,
        options: {
            method?: 'GET' | 'POST'
            query?: Record<string, string | undefined>
            body?: unknown
            responseSchema: z.ZodType<ResponseT>
        }
    ): Promise<ResponseT> {
        const url = new URL(path.replace(/^\//, ''), this.baseUrl)

        for (const [key, value] of Object.entries(options.query ?? {})) {
            if (value) {
                url.searchParams.set(key, value)
            }
        }

        const response = await this.fetchFn(url, {
            method: options.method ?? 'GET',
            headers: {
                authorization: `Bearer ${this.config.localAccessToken}`,
                ...(options.body ? { 'content-type': 'application/json' } : undefined),
            },
            body: options.body ? JSON.stringify(options.body) : undefined,
        })

        const body = await parseResponseBody(response)
        if (!response.ok) {
            const details =
                body && typeof body === 'object' && 'details' in body
                    ? (body as JsonObject).details
                    : undefined
            throw new StartNoowRuntimeMcpApiError(
                toErrorMessage(body, `StartNoow runtime request failed with status ${response.status}`),
                response.status,
                details,
                body,
            )
        }

        return options.responseSchema.parse(body)
    }

    listAssignedTasks(input: ListAssignedTasksInput): Promise<z.infer<typeof PendingLocalRunsResponseSchema>> {
        return this.request('/api/ai/local-runs/pending', {
            query: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
            },
            responseSchema: PendingLocalRunsResponseSchema,
        })
    }

    registerWorker(
        input: RegisterWorkerInput
    ): Promise<z.infer<typeof WorkerRegistrationResponseSchema>> {
        const client = input.client ?? this.config.pickupClient
        if (!client) {
            throw new Error('registerWorker requires pickup client metadata')
        }

        return this.request('/api/ai/workers/register', {
            method: 'POST',
            body: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                client,
                pickupSource: input.pickupSource ?? this.config.pickupSource ?? 'startnoow_runtime_mcp',
                status: input.status,
                summary: input.summary,
            },
            responseSchema: WorkerRegistrationResponseSchema,
        })
    }

    heartbeatWorker(
        input: HeartbeatWorkerInput
    ): Promise<z.infer<typeof WorkerHeartbeatResponseSchema>> {
        return this.request(`/api/ai/workers/${encodePathSegment(input.workerId)}/heartbeat`, {
            method: 'POST',
            body: {
                pickupSource: input.pickupSource ?? this.config.pickupSource ?? 'startnoow_runtime_mcp',
                status: input.status,
                summary: input.summary,
                runId: input.runId,
                attemptId: input.attemptId,
            },
            responseSchema: WorkerHeartbeatResponseSchema,
        })
    }

    getWorkerPolicy(
        input: GetWorkerPolicyInput
    ): Promise<z.infer<typeof WorkerPolicyResponseSchema>> {
        return this.request(`/api/ai/workers/${encodePathSegment(input.workerId)}/policy`, {
            responseSchema: WorkerPolicyResponseSchema,
        })
    }

    pickTaskRun(input: PickTaskRunInput): Promise<z.infer<typeof PickupResponseSchema>> {
        const client = input.client ?? this.config.pickupClient
        if (!client) {
            throw new Error('pick_task_run requires pickup client metadata')
        }

        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/pickup`,
            {
                method: 'POST',
                body: {
                    workspaceId: input.workspaceId ?? this.config.workspaceId,
                    contractVersion: input.contractVersion ?? this.config.contractVersion ?? RUNTIME_CONTRACT_VERSION,
                    idempotencyKey: input.idempotencyKey,
                    pickupSource: input.pickupSource ?? this.config.pickupSource ?? 'startnoow_runtime_mcp',
                    client,
                    clientCapabilities: input.clientCapabilities,
                },
                responseSchema: PickupResponseSchema,
            }
        )
    }

    getRunBundle(input: GetRunBundleInput): Promise<z.infer<typeof RunBundleResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/bundle`,
            {
                responseSchema: RunBundleResponseSchema,
            }
        )
    }

    renewLease(input: RenewLeaseInput): Promise<z.infer<typeof LeaseMutationResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/lease/renew`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                },
                responseSchema: LeaseMutationResponseSchema,
            }
        )
    }

    releaseLease(input: ReleaseLeaseInput): Promise<z.infer<typeof LeaseMutationResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/lease/release`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                },
                responseSchema: LeaseMutationResponseSchema,
            }
        )
    }

    reportPreflight(input: ReportPreflightInput): Promise<z.infer<typeof AttemptActionAckResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/preflight`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                    bundleSequence: input.bundleSequence,
                    status: input.status,
                    checks: input.checks,
                    summary: input.summary,
                },
                responseSchema: AttemptActionAckResponseSchema,
            }
        )
    }

    reportProgress(input: ReportProgressInput): Promise<z.infer<typeof AttemptActionAckResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/events`,
            {
                method: 'POST',
                body: {
                    batchId: input.batchId,
                    idempotencyKey: input.idempotencyKey,
                    contractVersion: input.contractVersion,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                    bundleSequence: input.bundleSequence,
                    events: input.events,
                },
                responseSchema: AttemptActionAckResponseSchema,
            }
        )
    }

    reportBlocker(input: ReportBlockerInput): Promise<z.infer<typeof AttemptActionAckResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/blocker`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                    bundleSequence: input.bundleSequence,
                    code: input.code,
                    summary: input.summary,
                    needsAskHuman: input.needsAskHuman,
                    suggestedAskHumanType: input.suggestedAskHumanType,
                    fallbackRecommendation: input.fallbackRecommendation,
                    askHuman: input.askHuman,
                    details: input.details,
                },
                responseSchema: AttemptActionAckResponseSchema,
            }
        )
    }

    uploadArtifact(input: UploadArtifactInput): Promise<z.infer<typeof AttemptActionAckResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/artifacts`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                    bundleSequence: input.bundleSequence,
                    artifacts: input.artifacts,
                },
                responseSchema: AttemptActionAckResponseSchema,
            }
        )
    }

    submitCompletion(input: SubmitCompletionInput): Promise<z.infer<typeof AttemptActionAckResponseSchema>> {
        return this.request(
            `/api/ai/runs/${encodePathSegment(input.runId)}/attempts/${encodePathSegment(input.attemptId)}/completion`,
            {
                method: 'POST',
                body: {
                    idempotencyKey: input.idempotencyKey,
                    pickupLeaseVersion: input.pickupLeaseVersion,
                    bundleSequence: input.bundleSequence,
                    decision: input.decision,
                    outcomeStatus: input.outcomeStatus,
                    confidence: input.confidence,
                    summary: input.summary,
                    reasonCode: input.reasonCode,
                    suggestedNextAction: input.suggestedNextAction,
                    artifactsComplete: input.artifactsComplete,
                    evidence: input.evidence,
                    remainingWork: input.remainingWork,
                    risks: input.risks,
                },
                responseSchema: AttemptActionAckResponseSchema,
            }
        )
    }

    listProjects(input: ListProjectsInput): Promise<z.infer<typeof WorkspaceProjectListResponseSchema>> {
        return this.request('/api/ai/projects', {
            query: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                search: input.search,
                status: input.status,
                limit: input.limit?.toString(),
                offset: input.offset?.toString(),
            },
            responseSchema: WorkspaceProjectListResponseSchema,
        })
    }

    createAskHumanRequest(input: CreateAskHumanRequestInput): Promise<z.infer<typeof AskHumanRequestSummarySchema>> {
        return this.request('/api/ai/ask-human-requests', {
            method: 'POST',
            body: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                projectId: input.projectId,
                taskId: input.taskId,
                runId: input.runId,
                attemptId: input.attemptId,
                executionThreadId: input.executionThreadId,
                employeeId: input.employeeId,
                type: input.type,
                title: input.title,
                question: input.question,
                contextSummary: input.contextSummary,
                impactSummary: input.impactSummary,
                blockerCode: input.blockerCode,
                options: input.options,
                recommendedOptionValue: input.recommendedOptionValue,
            },
            responseSchema: AskHumanRequestSummarySchema,
        })
    }

    listOpenAskHumanRequests(
        input: ListOpenAskHumanRequestsInput
    ): Promise<z.infer<typeof AskHumanRequestListResponseSchema>> {
        return this.request('/api/ai/ask-human-requests/open', {
            query: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                taskId: input.taskId,
                executionThreadId: input.executionThreadId,
            },
            responseSchema: AskHumanRequestListResponseSchema,
        })
    }

    readContextResource(input: ReadContextResourceInput): Promise<z.infer<typeof ContextReadResponseSchema>> {
        return this.request('/api/ai/context/read', {
            method: 'POST',
            body: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                resourceType: input.resourceType,
                resourceId: input.resourceId,
                version: input.version,
                mode: input.mode,
            },
            responseSchema: ContextReadResponseSchema,
        })
    }

    searchContextResources(input: SearchContextResourcesInput): Promise<z.infer<typeof ContextSearchResponseSchema>> {
        return this.request('/api/ai/context/search', {
            method: 'POST',
            body: {
                workspaceId: input.workspaceId ?? this.config.workspaceId,
                query: input.query,
                resourceTypes: input.resourceTypes,
                limit: input.limit,
            },
            responseSchema: ContextSearchResponseSchema,
        })
    }
}
