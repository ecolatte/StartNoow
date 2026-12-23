import { z } from 'zod/v4'
import { PERMISSION_PRESET_VALUES } from './permission-preset'

const ISODateTimeSchema = z.string().datetime()

export const AdapterTypeSchema = z.enum(['BUSINESS_TOOL', 'GENERIC_AGENT', 'LOCAL_CODING'])
export const LocalCodingDriverSchema = z.enum(['CLAUDE_CODE', 'CODEX'])
export const DispatchModeSchema = z.enum(['PLATFORM_DIRECT', 'USER_MANUAL_MCP'])
export const TriggerTypeSchema = z.enum(['TASK_ASSIGNED', 'TASK_RETRY', 'TASK_COMMENT', 'MANUAL_RESTART', 'SYSTEM_RECOVERY'])
export const AgentRunStatusSchema = z.enum([
    'QUEUED',
    'WAITING_LOCAL_PICKUP',
    'ACTIVE',
    'BLOCKED',
    'COMPLETED',
    'FAILED',
    'CANCELED',
])
export const RunAttemptStatusSchema = z.enum([
    'CREATED',
    'DISPATCHED',
    'LEASED',
    'PREFLIGHT_REPORTED',
    'RUNNING',
    'BLOCKED',
    'FAILED_RETRYABLE',
    'FAILED_FATAL',
    'COMPLETED',
    'ABANDONED',
    'CANCELED',
])
export const PickupLeaseStatusSchema = z.enum(['PENDING_PICKUP', 'LEASED', 'RENEWING', 'EXPIRED', 'RELEASED', 'RECLAIMED'])
export const RunPreflightStatusSchema = z.enum(['PENDING', 'PASSED', 'BLOCKED', 'SKIPPED'])
export const CompletionDecisionSchema = z.enum(['DONE', 'NEED_MORE_WORK', 'BLOCKED'])
export const CompletionOutcomeStatusSchema = z.enum([
    'COMPLETED',
    'PARTIAL',
    'PENDING_REVIEW',
    'BLOCKED_USER_INPUT',
    'BLOCKED_ENVIRONMENT',
    'FAILED_RETRYABLE',
    'FAILED_FATAL',
    'EXPIRED_PICKUP',
    'ABANDONED',
])
export const NormalizedEventCategorySchema = z.enum(['LIFECYCLE', 'STAGE', 'EXECUTION_ACTIVITY', 'CONTROL', 'DELIVERY'])
export const ArtifactTypeSchema = z.enum(['PATCH_ARTIFACT', 'LOCAL_BRANCH', 'TEST_RESULT', 'RUN_SUMMARY'])
export const PermissionPresetSchema = z.enum(PERMISSION_PRESET_VALUES)
export const PickupClientToolSchema = z.enum(['claude_code', 'codex', 'compatible_local_agent'])
export const GuardianDecisionModeSchema = z.enum(['ALLOW', 'BLOCK', 'ALLOW_WITH_GUARDRAILS'])
export const AskHumanTypeSchema = z.enum([
    'MISSING_INFORMATION',
    'DECISION_REQUIRED',
    'SCOPE_CONFIRMATION',
    'DELIVERY_CONFIRMATION',
    'BLOCKER_RESOLUTION',
])
export const ContextResourceTypeSchema = z.enum([
    'DOCUMENT',
    'TASK',
    'TASK_COMMENT',
    'API_SPEC',
    'PROJECT_RULE',
])
export const ContextReadModeSchema = z.enum(['SUMMARY', 'FULL', 'STRUCTURED_ONLY'])
export const FallbackRecommendationSchema = z.enum([
    'NONE',
    'RETRY_WITH_RECOMPILED_PACKET',
    'FALLBACK_TO_MANUAL',
    'ASK_HUMAN',
])

export const CapabilityBundleSchema = z.object({
    fileReadScope: z.literal('REPO_ONLY'),
    fileWriteScope: z.enum(['REPO_ONLY', 'REPO_LIMITED']),
    allowedCommandProfiles: z.array(z.string().min(1)),
    blockedCommandProfiles: z.array(z.string().min(1)),
    networkProfiles: z.array(z.string().min(1)),
    allowLocalBranchDelivery: z.boolean(),
    allowPatchArtifactDelivery: z.boolean(),
    allowRemotePush: z.boolean(),
    secretScopes: z.array(z.string().min(1)),
    installDependencies: z.boolean(),
    runBuildCommands: z.boolean(),
    runTestCommands: z.boolean(),
})

export const PickupLeaseSchema = z.object({
    pickupLeaseVersion: z.number().int().nonnegative(),
    leaseStatus: PickupLeaseStatusSchema,
    leaseAcquiredAt: ISODateTimeSchema.optional(),
    leaseExpiresAt: ISODateTimeSchema.optional(),
})

export const LocalAccessTokenIssueRequestSchema = z.object({
    workspaceId: z.string().min(1),
    employeeId: z.string().min(1).optional(),
    label: z.string().min(1).max(120).optional(),
    scopes: z.array(z.string().min(1)).default([]),
    pickupSource: z.string().min(1).optional(),
    expiresAt: ISODateTimeSchema.optional(),
})

export const CreateTaskExecutionRunRequestSchema = z.object({
    workspaceId: z.string().min(1),
    projectId: z.string().min(1).optional(),
    taskId: z.string().min(1),
    employeeId: z.string().min(1),
    runtimeProfileId: z.string().min(1),
    skillOwnerUserId: z.string().min(1).nullable().optional(),
    permissionPreset: PermissionPresetSchema.nullable().optional(),
    triggerType: TriggerTypeSchema,
    goal: z.string().min(1),
    userInstruction: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
    requestId: z.string().min(1).optional(),
})

export const LocalAccessTokenIssueResponseSchema = z.object({
    tokenId: z.string().min(1),
    token: z.string().min(1),
    workspaceId: z.string().min(1),
    employeeId: z.string().min(1).nullable().optional(),
    status: z.literal('ACTIVE'),
    scopes: z.array(z.string().min(1)),
    pickupSource: z.string().nullable().optional(),
    expiresAt: ISODateTimeSchema.nullable().optional(),
    createdAt: ISODateTimeSchema,
})

export const LocalAccessTokenListItemSchema = z.object({
    tokenId: z.string().min(1),
    workspaceId: z.string().min(1),
    employeeId: z.string().min(1).nullable().optional(),
    label: z.string().nullable().optional(),
    status: z.string().min(1),
    scopes: z.array(z.string().min(1)),
    pickupSource: z.string().nullable().optional(),
    lastUsedAt: ISODateTimeSchema.nullable().optional(),
    expiresAt: ISODateTimeSchema.nullable().optional(),
    revokedAt: ISODateTimeSchema.nullable().optional(),
    createdAt: ISODateTimeSchema,
})

export const LocalAccessTokenListResponseSchema = z.object({
    items: z.array(LocalAccessTokenListItemSchema),
})

export const CreateTaskExecutionRunResponseSchema = z.object({
    runId: z.string().min(1),
    attemptId: z.string().min(1),
    attemptNo: z.number().int().positive(),
    executionThreadId: z.string().min(1),
    runtimeProfileId: z.string().min(1),
    dispatchMode: DispatchModeSchema,
    requiresPickupLease: z.boolean(),
    runStatus: AgentRunStatusSchema,
    attemptStatus: RunAttemptStatusSchema,
    publishedAt: ISODateTimeSchema,
})

export const LocalAccessTokenRevokeResponseSchema = z.object({
    tokenId: z.string().min(1),
    status: z.literal('REVOKED'),
    revokedAt: ISODateTimeSchema,
})

export const ProjectStatusSchema = z.enum(['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'])
export const ProjectHealthSchema = z.enum(['ON_TRACK', 'AT_RISK', 'OFF_TRACK'])

export const WorkspaceProjectListQuerySchema = z.object({
    workspaceId: z.string().min(1),
    search: z.string().trim().min(1).optional(),
    status: ProjectStatusSchema.optional(),
    limit: z.coerce.number().int().positive().max(200).default(50),
    offset: z.coerce.number().int().nonnegative().default(0),
})

export const WorkspaceProjectListItemSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    identifier: z.string().nullable().optional(),
    summary: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    status: ProjectStatusSchema,
    health: ProjectHealthSchema,
    startDate: ISODateTimeSchema.nullable().optional(),
    endDate: ISODateTimeSchema.nullable().optional(),
    client: z.object({
        id: z.string().min(1),
        name: z.string().min(1),
    }).nullable(),
    owner: z.object({
        id: z.string().min(1),
        name: z.string().nullable(),
    }).nullable(),
    _count: z.object({
        tasks: z.number().int().nonnegative(),
        documents: z.number().int().nonnegative(),
    }),
    createdAt: ISODateTimeSchema,
    updatedAt: ISODateTimeSchema,
})

export const WorkspaceProjectListResponseSchema = z.object({
    items: z.array(WorkspaceProjectListItemSchema),
})

export const PendingLocalRunsQuerySchema = z.object({
    workspaceId: z.string().min(1),
})

export const PendingLocalRunItemSchema = z.object({
    runId: z.string().min(1),
    attemptId: z.string().min(1),
    attemptNo: z.number().int().positive(),
    taskId: z.string().min(1),
    taskTitle: z.string().min(1),
    projectId: z.string().min(1).optional(),
    projectName: z.string().min(1).optional(),
    employeeId: z.string().min(1),
    employeeName: z.string().min(1),
    repositoryId: z.string().min(1).optional(),
    repositoryName: z.string().min(1).optional(),
    repositoryPathHint: z.string().min(1).optional(),
    workingDirectoryHint: z.string().min(1).optional(),
    dispatchMode: DispatchModeSchema,
    runStatus: AgentRunStatusSchema,
    attemptStatus: RunAttemptStatusSchema,
    leaseStatus: PickupLeaseStatusSchema,
    createdAt: ISODateTimeSchema,
})

export const PendingLocalRunsResponseSchema = z.object({
    items: z.array(PendingLocalRunItemSchema),
})

export const PickupClientSchema = z.object({
    tool: PickupClientToolSchema,
    clientId: z.string().min(1),
    clientVersion: z.string().min(1),
    skillVersion: z.string().optional(),
    hostLabel: z.string().optional(),
    os: z.string().optional(),
})

export const LocalRuntimeWorkerStatusSchema = z.enum([
    'STARTING',
    'IDLE',
    'BUSY',
    'ERROR',
    'STOPPED',
])

export const WorkerRegistrationRequestSchema = z.object({
    workspaceId: z.string().min(1),
    client: PickupClientSchema,
    pickupSource: z.string().min(1).nullable().optional(),
    summary: z.string().min(1).max(500).nullable().optional(),
    status: LocalRuntimeWorkerStatusSchema.optional().default('STARTING'),
})

export const WorkerRegistrationResponseSchema = z.object({
    workerId: z.string().min(1),
    workspaceId: z.string().min(1),
    employeeId: z.string().min(1).nullable().optional(),
    clientId: z.string().min(1),
    status: LocalRuntimeWorkerStatusSchema,
    effectiveStatus: z.enum(['STARTING', 'IDLE', 'BUSY', 'ERROR', 'OFFLINE']),
    heartbeatIntervalMs: z.number().int().positive(),
    policyRevision: z.number().int().positive(),
    autoPickupEnabled: z.boolean(),
    serverTime: ISODateTimeSchema,
})

export const WorkerHeartbeatRequestSchema = z.object({
    status: LocalRuntimeWorkerStatusSchema,
    pickupSource: z.string().min(1).nullable().optional(),
    summary: z.string().min(1).max(500).nullable().optional(),
    runId: z.string().min(1).nullable().optional(),
    attemptId: z.string().min(1).nullable().optional(),
})

export const WorkerHeartbeatResponseSchema = z.object({
    ack: z.literal(true),
    workerId: z.string().min(1),
    workerStatus: LocalRuntimeWorkerStatusSchema,
    effectiveStatus: z.enum(['STARTING', 'IDLE', 'BUSY', 'ERROR', 'OFFLINE']),
    nextHeartbeatAfterMs: z.number().int().positive(),
    policyRevision: z.number().int().positive(),
    serverTime: ISODateTimeSchema,
    serverDirectives: z.object({
        pauseRequested: z.boolean(),
        drainRequested: z.boolean(),
        fallbackToManualSuggested: z.boolean(),
    }),
})

export const WorkerStatusResponseSchema = z.object({
    workerId: z.string().min(1),
    workspaceId: z.string().min(1),
    employeeId: z.string().min(1).nullable().optional(),
    employeeName: z.string().min(1).nullable().optional(),
    pickupSource: z.string().min(1).nullable().optional(),
    tool: PickupClientToolSchema,
    clientId: z.string().min(1),
    clientVersion: z.string().min(1),
    skillVersion: z.string().min(1).nullable().optional(),
    hostLabel: z.string().min(1).nullable().optional(),
    os: z.string().min(1).nullable().optional(),
    status: LocalRuntimeWorkerStatusSchema,
    effectiveStatus: z.enum(['STARTING', 'IDLE', 'BUSY', 'ERROR', 'OFFLINE']),
    summary: z.string().min(1).max(500).nullable().optional(),
    currentRunId: z.string().min(1).nullable().optional(),
    currentAttemptId: z.string().min(1).nullable().optional(),
    lastHeartbeatAt: ISODateTimeSchema,
    lastSeenAt: ISODateTimeSchema,
    lastStartedAt: ISODateTimeSchema,
    lastStoppedAt: ISODateTimeSchema.nullable().optional(),
})

const AskHumanRequestOptionSchema = z.object({
    value: z.string().min(1),
    label: z.string().min(1),
    description: z.string().min(1).optional(),
})

export const CreateAskHumanRequestSchema = z.object({
    workspaceId: z.string().min(1),
    projectId: z.string().min(1).nullable().optional(),
    taskId: z.string().min(1),
    runId: z.string().min(1).nullable().optional(),
    attemptId: z.string().min(1).nullable().optional(),
    executionThreadId: z.string().min(1).nullable().optional(),
    employeeId: z.string().min(1).nullable().optional(),
    type: AskHumanTypeSchema,
    title: z.string().min(1),
    question: z.string().min(1),
    contextSummary: z.string().min(1).nullable().optional(),
    impactSummary: z.string().min(1).nullable().optional(),
    blockerCode: z.string().min(1).nullable().optional(),
    options: z.array(AskHumanRequestOptionSchema).max(8).optional(),
    recommendedOptionValue: z.string().min(1).nullable().optional(),
})

export const AskHumanRequestListQuerySchema = z.object({
    workspaceId: z.string().min(1),
    taskId: z.string().min(1).optional(),
    executionThreadId: z.string().min(1).optional(),
})

export const AskHumanRequestSummarySchema = z.object({
    id: z.string().min(1),
    taskId: z.string().min(1),
    runId: z.string().min(1).nullable().optional(),
    attemptId: z.string().min(1).nullable().optional(),
    type: AskHumanTypeSchema.or(z.string().min(1)),
    status: z.string().min(1),
    title: z.string().min(1),
    question: z.string().min(1),
    contextSummary: z.string().min(1).nullable().optional(),
    impactSummary: z.string().min(1).nullable().optional(),
    blockerCode: z.string().min(1).nullable().optional(),
    options: z.array(AskHumanRequestOptionSchema),
    recommendedOptionValue: z.string().min(1).nullable().optional(),
    createdAt: ISODateTimeSchema,
    updatedAt: ISODateTimeSchema,
})

export const AskHumanRequestListResponseSchema = z.object({
    items: z.array(AskHumanRequestSummarySchema),
})

export const ResolveAskHumanRequestSchema = z.object({
    taskId: z.string().min(1),
    response: z.string().nullable().optional(),
    selectedOptionValue: z.string().nullable().optional(),
})

export const ResolveAskHumanRequestResponseSchema = z.object({
    requestId: z.string().min(1),
    status: z.literal('RESOLVED'),
    resolvedAt: ISODateTimeSchema,
    remainingOpenAskHumanCount: z.number().int().nonnegative(),
    restartedRunId: z.string().min(1).nullable().optional(),
    restartedAttemptId: z.string().min(1).nullable().optional(),
})

export const ContextReadRequestSchema = z.object({
    workspaceId: z.string().min(1),
    resourceType: ContextResourceTypeSchema,
    resourceId: z.string().min(1),
    version: ISODateTimeSchema.optional(),
    mode: ContextReadModeSchema.default('SUMMARY'),
})

export const ContextReadResponseSchema = z.object({
    resourceType: ContextResourceTypeSchema,
    resourceId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1).nullable().optional(),
    content: z.string().min(1).nullable().optional(),
    structuredPayload: z.record(z.string(), z.unknown()).optional(),
    version: ISODateTimeSchema,
})

export const ContextSearchRequestSchema = z.object({
    workspaceId: z.string().min(1),
    query: z.string().min(1),
    resourceTypes: z.array(ContextResourceTypeSchema).min(1).max(5).optional(),
    limit: z.coerce.number().int().positive().max(20).default(10),
})

export const ContextSearchItemSchema = z.object({
    resourceType: ContextResourceTypeSchema,
    resourceId: z.string().min(1),
    title: z.string().min(1),
    snippet: z.string().min(1),
    score: z.number().nonnegative(),
    version: ISODateTimeSchema.optional(),
})

export const ContextSearchResponseSchema = z.object({
    items: z.array(ContextSearchItemSchema),
})

export const WorkerPolicyModeSchema = z.enum(['MANUAL_PICKUP_ONLY', 'PAUSED', 'DRAINING'])
export const WorkerControlStateSchema = z.enum(['RUNNING', 'PAUSED', 'DRAINING'])

export const WorkerPolicyResponseSchema = z.object({
    workerId: z.string().min(1),
    workspaceId: z.string().min(1),
    policyRevision: z.number().int().positive(),
    enabled: z.boolean(),
    autoPickupEnabled: z.boolean(),
    mode: WorkerPolicyModeSchema,
    pauseRequested: z.boolean(),
    drainRequested: z.boolean(),
    allowedEmployeeIds: z.array(z.string().min(1)),
    allowedRepositoryIds: z.array(z.string().min(1)),
    allowedRuntimeProfileIds: z.array(z.string().min(1)),
    maxConcurrentRuns: z.number().int().positive(),
    maxConcurrentRunsPerRepository: z.number().int().positive(),
    cooldownPolicy: z.object({
        consecutiveFailureLimit: z.number().int().positive(),
        cooldownMinutes: z.number().int().positive(),
    }),
    retryPolicy: z.object({
        maxRetryCount: z.number().int().positive(),
    }),
    fallbackPolicy: z.object({
        fallbackToManualWhenPausedOrDrained: z.boolean(),
        askHumanOnBlocked: z.boolean(),
    }),
    updatedAt: ISODateTimeSchema,
})

export const WorkerPauseRequestSchema = z.object({
    reason: z.string().min(1).max(500).optional(),
    effectiveMode: z.enum(['NO_NEW_PICKUPS', 'IMMEDIATE_PAUSE']).default('NO_NEW_PICKUPS'),
})

export const WorkerDrainRequestSchema = z.object({
    reason: z.string().min(1).max(500).optional(),
})

export const WorkerControlActionResponseSchema = z.object({
    workerId: z.string().min(1),
    status: LocalRuntimeWorkerStatusSchema,
    controlState: WorkerControlStateSchema,
    effectiveAt: ISODateTimeSchema,
    policyRevision: z.number().int().positive(),
})

export const PickupRequestSchema = z.object({
    workspaceId: z.string().min(1),
    contractVersion: z.string().min(1),
    idempotencyKey: z.string().min(1),
    pickupSource: z.string().min(1),
    client: PickupClientSchema,
    clientCapabilities: z
        .object({
            supportsSkillArchive: z.boolean().optional(),
            supportsEventBatching: z.boolean().optional(),
            supportsArtifactUploadRef: z.boolean().optional(),
        })
        .passthrough()
        .optional(),
})

export const PickupResponseSchema = z.object({
    runId: z.string().min(1),
    attemptId: z.string().min(1),
    attemptNo: z.number().int().positive(),
    runStatus: AgentRunStatusSchema,
    attemptStatus: RunAttemptStatusSchema,
    lease: PickupLeaseSchema,
})

export const LeaseMutationResponseSchema = PickupResponseSchema

export const RunEnvelopeContractSchema = z
    .object({
        runId: z.string().min(1),
        attemptId: z.string().min(1),
        attemptNo: z.number().int().positive(),
        taskId: z.string().min(1),
        employeeId: z.string().min(1),
        executionThreadId: z.string().min(1),
        executionPlane: z.enum(['CLOUD_WORKSPACE', 'USER_LOCAL']),
        hostType: z.enum(['PLATFORM_HOST', 'USER_LOCAL_HOST']),
        adapterType: AdapterTypeSchema,
        localCodingDriver: LocalCodingDriverSchema.optional().nullable(),
        dispatchMode: DispatchModeSchema,
        runtimeProfileId: z.string().min(1),
        goal: z.string().min(1),
        compiledAt: ISODateTimeSchema,
        idempotencyKey: z.string().min(1),
        permissionPreset: PermissionPresetSchema.nullable().optional(),
        capabilityBundle: CapabilityBundleSchema.nullable().optional(),
        guardianDecisionMode: GuardianDecisionModeSchema.nullable().optional(),
        deliveryMode: z.string().min(1).nullable().optional(),
    })
    .passthrough()

export const RunBundleResponseSchema = z.object({
    bundleId: z.string().min(1),
    runId: z.string().min(1),
    attemptId: z.string().min(1),
    attemptNo: z.number().int().positive(),
    contractVersion: z.string().min(1),
    issuedAt: ISODateTimeSchema,
    expiresAt: ISODateTimeSchema.optional(),
    bundleSequence: z.number().int().nonnegative(),
    pickupLeaseVersion: z.number().int().nonnegative(),
    envelope: RunEnvelopeContractSchema,
    serverCapabilities: z.record(z.string(), z.unknown()).optional(),
    contextDelivery: z.record(z.string(), z.unknown()).optional(),
    skillMaterialization: z.record(z.string(), z.unknown()).optional(),
    eventIngestPolicy: z.record(z.string(), z.unknown()).optional(),
    artifactUploadPolicy: z.record(z.string(), z.unknown()).optional(),
    completionSubmissionPolicy: z.record(z.string(), z.unknown()).optional(),
})

export const LeaseRenewRequestSchema = z.object({
    idempotencyKey: z.string().min(1).optional(),
    pickupLeaseVersion: z.number().int().nonnegative(),
})

export const LeaseReleaseRequestSchema = z.object({
    idempotencyKey: z.string().min(1).optional(),
    pickupLeaseVersion: z.number().int().nonnegative(),
})

export const PreflightCheckItemSchema = z.object({
    code: z.string().min(1),
    status: RunPreflightStatusSchema,
    message: z.string().optional(),
})

export const RunPreflightRequestSchema = z.object({
    idempotencyKey: z.string().min(1),
    pickupLeaseVersion: z.number().int().nonnegative(),
    bundleSequence: z.number().int().nonnegative(),
    status: RunPreflightStatusSchema,
    checks: z.array(PreflightCheckItemSchema).default([]),
    summary: z.string().optional(),
})

export const NormalizedEventInputSchema = z
    .object({
        eventId: z.string().min(1),
        eventVersion: z.string().min(1),
        category: NormalizedEventCategorySchema,
        type: z.string().min(1),
        stage: z.string().optional(),
        summary: z.string().optional(),
        occurredAt: ISODateTimeSchema,
        sequence: z.number().int().nonnegative().optional(),
        severity: z.enum(['INFO', 'WARN', 'ERROR']).optional(),
        source: z.string().optional(),
        producerPolicy: z.enum(['SERVER_ONLY', 'CLIENT_REPORTABLE']).optional(),
        projectionPolicy: z.enum(['PROJECTOR_ELIGIBLE', 'AUDIT_ONLY']).optional(),
        payload: z.record(z.string(), z.unknown()).optional(),
    })
    .passthrough()

export const RunEventsRequestSchema = z.object({
    batchId: z.string().min(1),
    idempotencyKey: z.string().min(1),
    contractVersion: z.string().min(1),
    pickupLeaseVersion: z.number().int().nonnegative(),
    bundleSequence: z.number().int().nonnegative(),
    events: z.array(NormalizedEventInputSchema).min(1),
})

export const RunBlockerRequestSchema = z.object({
    idempotencyKey: z.string().min(1),
    pickupLeaseVersion: z.number().int().nonnegative(),
    bundleSequence: z.number().int().nonnegative(),
    code: z.string().min(1),
    summary: z.string().min(1),
    needsAskHuman: z.boolean().optional(),
    suggestedAskHumanType: AskHumanTypeSchema.optional(),
    fallbackRecommendation: FallbackRecommendationSchema.optional(),
    askHuman: z.object({
        type: AskHumanTypeSchema.optional(),
        title: z.string().min(1).optional(),
        question: z.string().min(1).optional(),
        contextSummary: z.string().min(1).optional(),
        impactSummary: z.string().min(1).optional(),
        options: z.array(z.object({
            value: z.string().min(1),
            label: z.string().min(1),
            description: z.string().min(1).optional(),
        })).max(8).optional(),
        recommendedOptionValue: z.string().min(1).optional(),
    }).optional(),
    details: z.record(z.string(), z.unknown()).optional(),
})

export const ArtifactInputSchema = z.object({
    type: ArtifactTypeSchema,
    title: z.string().min(1),
    content: z.string().optional(),
    uri: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
})

export const RunArtifactsRequestSchema = z.object({
    idempotencyKey: z.string().min(1),
    pickupLeaseVersion: z.number().int().nonnegative(),
    bundleSequence: z.number().int().nonnegative(),
    artifacts: z.array(ArtifactInputSchema).min(1),
})

export const RunCompletionRequestSchema = z.object({
    idempotencyKey: z.string().min(1),
    pickupLeaseVersion: z.number().int().nonnegative(),
    bundleSequence: z.number().int().nonnegative(),
    decision: CompletionDecisionSchema,
    outcomeStatus: CompletionOutcomeStatusSchema,
    confidence: z.number().min(0).max(1).optional(),
    summary: z.string().min(1),
    reasonCode: z.string().min(1).optional(),
    suggestedNextAction: z.string().min(1).optional(),
    artifactsComplete: z.boolean().optional(),
    evidence: z.record(z.string(), z.unknown()).optional(),
    remainingWork: z.array(z.unknown()).optional(),
    risks: z.array(z.unknown()).optional(),
})

export const AttemptActionAckResponseSchema = z.object({
    accepted: z.boolean(),
    runId: z.string().min(1),
    attemptId: z.string().min(1),
    noop: z.boolean().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
})

export type LocalAccessTokenIssueRequest = z.infer<typeof LocalAccessTokenIssueRequestSchema>
export type CreateTaskExecutionRunRequest = z.infer<typeof CreateTaskExecutionRunRequestSchema>
export type LocalAccessTokenIssueResponse = z.infer<typeof LocalAccessTokenIssueResponseSchema>
export type LocalAccessTokenListItem = z.infer<typeof LocalAccessTokenListItemSchema>
export type LocalAccessTokenListResponse = z.infer<typeof LocalAccessTokenListResponseSchema>
export type CreateTaskExecutionRunResponse = z.infer<typeof CreateTaskExecutionRunResponseSchema>
export type LocalAccessTokenRevokeResponse = z.infer<typeof LocalAccessTokenRevokeResponseSchema>
export type WorkspaceProjectListQuery = z.infer<typeof WorkspaceProjectListQuerySchema>
export type WorkspaceProjectListItem = z.infer<typeof WorkspaceProjectListItemSchema>
export type WorkspaceProjectListResponse = z.infer<typeof WorkspaceProjectListResponseSchema>
export type PendingLocalRunsQuery = z.infer<typeof PendingLocalRunsQuerySchema>
export type PendingLocalRunsResponse = z.infer<typeof PendingLocalRunsResponseSchema>
export type LocalRuntimeWorkerStatus = z.infer<typeof LocalRuntimeWorkerStatusSchema>
export type WorkerRegistrationRequest = z.infer<typeof WorkerRegistrationRequestSchema>
export type WorkerRegistrationResponse = z.infer<typeof WorkerRegistrationResponseSchema>
export type WorkerHeartbeatRequest = z.infer<typeof WorkerHeartbeatRequestSchema>
export type WorkerHeartbeatResponse = z.infer<typeof WorkerHeartbeatResponseSchema>
export type WorkerStatusResponse = z.infer<typeof WorkerStatusResponseSchema>
export type PickupRequest = z.infer<typeof PickupRequestSchema>
export type PickupResponse = z.infer<typeof PickupResponseSchema>
export type LeaseMutationResponse = z.infer<typeof LeaseMutationResponseSchema>
export type RunBundleResponse = z.infer<typeof RunBundleResponseSchema>
export type LeaseRenewRequest = z.infer<typeof LeaseRenewRequestSchema>
export type LeaseReleaseRequest = z.infer<typeof LeaseReleaseRequestSchema>
export type RunPreflightRequest = z.infer<typeof RunPreflightRequestSchema>
export type RunEventsRequest = z.infer<typeof RunEventsRequestSchema>
export type RunBlockerRequest = z.infer<typeof RunBlockerRequestSchema>
export type RunArtifactsRequest = z.infer<typeof RunArtifactsRequestSchema>
export type RunCompletionRequest = z.infer<typeof RunCompletionRequestSchema>
export type AttemptActionAckResponse = z.infer<typeof AttemptActionAckResponseSchema>
export type CreateAskHumanRequest = z.infer<typeof CreateAskHumanRequestSchema>
export type AskHumanRequestListQuery = z.infer<typeof AskHumanRequestListQuerySchema>
export type AskHumanRequestSummary = z.infer<typeof AskHumanRequestSummarySchema>
export type AskHumanRequestListResponse = z.infer<typeof AskHumanRequestListResponseSchema>
export type ResolveAskHumanRequestInput = z.infer<typeof ResolveAskHumanRequestSchema>
export type ResolveAskHumanRequestResponse = z.infer<typeof ResolveAskHumanRequestResponseSchema>
export type ContextResourceType = z.infer<typeof ContextResourceTypeSchema>
export type ContextReadMode = z.infer<typeof ContextReadModeSchema>
export type ContextReadRequest = z.infer<typeof ContextReadRequestSchema>
export type ContextReadResponse = z.infer<typeof ContextReadResponseSchema>
export type ContextSearchRequest = z.infer<typeof ContextSearchRequestSchema>
export type ContextSearchItem = z.infer<typeof ContextSearchItemSchema>
export type ContextSearchResponse = z.infer<typeof ContextSearchResponseSchema>
export type WorkerPolicyMode = z.infer<typeof WorkerPolicyModeSchema>
export type WorkerControlState = z.infer<typeof WorkerControlStateSchema>
export type WorkerPolicyResponse = z.infer<typeof WorkerPolicyResponseSchema>
export type WorkerPauseRequest = z.infer<typeof WorkerPauseRequestSchema>
export type WorkerDrainRequest = z.infer<typeof WorkerDrainRequestSchema>
export type WorkerControlActionResponse = z.infer<typeof WorkerControlActionResponseSchema>
