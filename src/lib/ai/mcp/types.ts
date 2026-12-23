import type { z } from 'zod/v4'
import type {
    AttemptActionAckResponse,
    AskHumanRequestListResponse,
    AskHumanRequestSummary,
    ContextReadResponse,
    ContextSearchResponse,
    LeaseMutationResponse,
    LocalRuntimeWorkerStatus,
    PendingLocalRunsResponse,
    PickupRequest,
    PickupResponse,
    RunBundleResponse,
    WorkerHeartbeatResponse,
    WorkerPolicyResponse,
    WorkerRegistrationResponse,
    WorkspaceProjectListResponse,
} from '@/lib/ai/runtime/payload-schemas'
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

export type RuntimeMcpFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export interface StartNoowRuntimeMcpClientConfig {
    baseUrl: string
    localAccessToken: string
    workspaceId: string
    fetchFn?: RuntimeMcpFetch
    contractVersion?: string
    pickupSource?: string
    pickupClient?: PickupRequest['client']
}

export interface RegisterWorkerInput {
    workspaceId?: string
    client?: PickupRequest['client']
    pickupSource?: string | null
    status: LocalRuntimeWorkerStatus
    summary?: string | null
}

export interface HeartbeatWorkerInput {
    workerId: string
    pickupSource?: string | null
    status: LocalRuntimeWorkerStatus
    summary?: string | null
    runId?: string | null
    attemptId?: string | null
}

export interface GetWorkerPolicyInput {
    workerId: string
}

export interface StartNoowRuntimeWorkerControlClientLike {
    registerWorker(input: RegisterWorkerInput): Promise<WorkerRegistrationResponse>
    heartbeatWorker(input: HeartbeatWorkerInput): Promise<WorkerHeartbeatResponse>
    getWorkerPolicy(input: GetWorkerPolicyInput): Promise<WorkerPolicyResponse>
}

export interface StartNoowRuntimeMcpClientLike {
    listProjects(input: ListProjectsInput): Promise<WorkspaceProjectListResponse>
    listAssignedTasks(input: ListAssignedTasksInput): Promise<PendingLocalRunsResponse>
    pickTaskRun(input: PickTaskRunInput): Promise<PickupResponse>
    getRunBundle(input: GetRunBundleInput): Promise<RunBundleResponse>
    renewLease(input: RenewLeaseInput): Promise<LeaseMutationResponse>
    releaseLease(input: ReleaseLeaseInput): Promise<LeaseMutationResponse>
    reportPreflight(input: ReportPreflightInput): Promise<AttemptActionAckResponse>
    reportProgress(input: ReportProgressInput): Promise<AttemptActionAckResponse>
    reportBlocker(input: ReportBlockerInput): Promise<AttemptActionAckResponse>
    uploadArtifact(input: UploadArtifactInput): Promise<AttemptActionAckResponse>
    submitCompletion(input: SubmitCompletionInput): Promise<AttemptActionAckResponse>
    createAskHumanRequest(input: CreateAskHumanRequestInput): Promise<AskHumanRequestSummary>
    listOpenAskHumanRequests(input: ListOpenAskHumanRequestsInput): Promise<AskHumanRequestListResponse>
    readContextResource(input: ReadContextResourceInput): Promise<ContextReadResponse>
    searchContextResources(input: SearchContextResourcesInput): Promise<ContextSearchResponse>
}

export interface StartNoowRuntimeMcpToolContext {
    client: StartNoowRuntimeMcpClientLike
    workspaceId: string
    contractVersion: string
    pickupSource?: string
    pickupClient?: PickupRequest['client']
    state: {
        activeBundles: Map<string, RunBundleResponse>
    }
}

export interface StartNoowRuntimeMcpToolDefinition<
    InputSchema extends z.ZodTypeAny,
    OutputSchema extends z.ZodTypeAny,
> {
    name: string
    description: string
    inputSchema: InputSchema
    outputSchema: OutputSchema
    execute: (
        input: z.infer<InputSchema>,
        context: StartNoowRuntimeMcpToolContext
    ) => Promise<z.infer<OutputSchema>>
    summarize?: (
        output: z.infer<OutputSchema>,
        input: z.infer<InputSchema>,
        context: StartNoowRuntimeMcpToolContext
    ) => string
}

export type StartNoowRuntimeMcpAnyToolDefinition = StartNoowRuntimeMcpToolDefinition<
    z.ZodTypeAny,
    z.ZodTypeAny
>
