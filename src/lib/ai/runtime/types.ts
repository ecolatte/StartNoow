/**
 * Runtime Kernel v0.4 - frozen boundary types
 *
 * WP0 only freezes the minimal contracts and module seams.
 * It intentionally does not implement persistence, API handlers, or projector behavior yet.
 */

import type { PermissionPreset } from './permission-preset'

export type ExecutionPlane = 'CLOUD_WORKSPACE' | 'USER_LOCAL'

export type HostType = 'PLATFORM_HOST' | 'USER_LOCAL_HOST'

export type AdapterType = 'BUSINESS_TOOL' | 'GENERIC_AGENT' | 'LOCAL_CODING'

export type LocalCodingDriver = 'CLAUDE_CODE' | 'CODEX'

export type DispatchMode = 'PLATFORM_DIRECT' | 'USER_MANUAL_MCP'

export type ReadinessMode = 'PLATFORM_PRECHECK' | 'LOCAL_MANUAL_CHECK'

export type TriggerType = 'TASK_ASSIGNED' | 'TASK_RETRY' | 'TASK_COMMENT' | 'MANUAL_RESTART' | 'SYSTEM_RECOVERY'

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED' | 'FAILED' | 'CANCELED'

export type TaskExecutionState =
    | 'WAITING_LOCAL_PICKUP'
    | 'PICKED_UP'
    | 'NEED_MORE_WORK'
    | 'BLOCKED'
    | 'PENDING_REVIEW'
    | 'COMPLETED'
    | 'FAILED'

export type AgentRunStatus =
    | 'QUEUED'
    | 'WAITING_LOCAL_PICKUP'
    | 'ACTIVE'
    | 'BLOCKED'
    | 'COMPLETED'
    | 'FAILED'
    | 'CANCELED'

export type RunAttemptStatus =
    | 'CREATED'
    | 'DISPATCHED'
    | 'LEASED'
    | 'PREFLIGHT_REPORTED'
    | 'RUNNING'
    | 'BLOCKED'
    | 'FAILED_RETRYABLE'
    | 'FAILED_FATAL'
    | 'COMPLETED'
    | 'ABANDONED'
    | 'CANCELED'

export type PickupLeaseStatus = 'PENDING_PICKUP' | 'LEASED' | 'RENEWING' | 'EXPIRED' | 'RELEASED' | 'RECLAIMED'

export type RunPreflightStatus = 'PENDING' | 'PASSED' | 'BLOCKED' | 'SKIPPED'

export type CompletionDecision = 'DONE' | 'NEED_MORE_WORK' | 'BLOCKED'

export type CompletionOutcomeStatus =
    | 'COMPLETED'
    | 'PARTIAL'
    | 'PENDING_REVIEW'
    | 'BLOCKED_USER_INPUT'
    | 'BLOCKED_ENVIRONMENT'
    | 'FAILED_RETRYABLE'
    | 'FAILED_FATAL'
    | 'EXPIRED_PICKUP'
    | 'ABANDONED'

export type NormalizedEventCategory = 'LIFECYCLE' | 'STAGE' | 'EXECUTION_ACTIVITY' | 'CONTROL' | 'DELIVERY'

export type NormalizedEventProducerPolicy = 'SERVER_ONLY' | 'CLIENT_REPORTABLE'

export type NormalizedEventProjectionPolicy = 'PROJECTOR_ELIGIBLE' | 'AUDIT_ONLY'

export type RuntimeStage =
    | 'DISPATCHING'
    | 'PICKUP'
    | 'PREFLIGHT'
    | 'RUNNING'
    | 'BLOCKED'
    | 'DELIVERING'
    | 'COMPLETED'

export interface ExecutionThreadRef {
    id: string
    taskId: string
    workspaceId: string
    projectId?: string | null
    employeeId: string
    targetRepositoryId?: string | null
}

export interface AgentRunRef {
    id: string
    executionThreadId: string
    taskId: string
    workspaceId: string
    employeeId: string
    status: AgentRunStatus
}

export interface RunAttemptRef {
    id: string
    runId: string
    executionThreadId: string
    attemptNo: number
    status: RunAttemptStatus
}

export interface RuntimeSessionRef {
    id: string
    runAttemptId: string
    executionThreadId: string
    runtimeEngine: AdapterType
    hostExecutionRef?: string | null
    providerSessionId?: string | null
    status: 'ACTIVE' | 'RESUMABLE' | 'CLOSED'
    resumable: boolean
    startedAt?: Date | null
    lastActiveAt?: Date | null
    closedAt?: Date | null
}

export interface RunIntent {
    workspaceId: string
    projectId?: string | null
    taskId: string
    employeeId: string
    runtimeProfileId: string
    skillOwnerUserId?: string | null
    permissionPreset?: PermissionPreset | null
    triggerType: TriggerType
    goal: string
    userInstruction?: string | null
    reason?: string | null
    requestId?: string | null
}

export interface RuntimeProfileRef {
    id: string
    code?: string | null
    executionPlane: ExecutionPlane
    hostType: HostType
    adapterType: AdapterType
    localCodingDriver?: LocalCodingDriver | null
    dispatchMode: DispatchMode
    readinessMode: ReadinessMode
}

export interface RunDispatchPlan {
    run: AgentRunRef
    attempt: RunAttemptRef
    runtimeProfile: RuntimeProfileRef
    dispatchMode: DispatchMode
    publishAt: Date
    requiresPickupLease: boolean
    compiledEnvelope?: RunEnvelope | null
}

export interface PickupLease {
    runId: string
    attemptId: string
    pickupLeaseVersion: number
    leaseStatus: PickupLeaseStatus
    leaseAcquiredAt?: Date | null
    leaseExpiresAt?: Date | null
    lastHeartbeatAt?: Date | null
    pickupClientId?: string | null
    pickupClientVersion?: string | null
}

export interface CapabilityBundle {
    fileReadScope: 'REPO_ONLY'
    fileWriteScope: 'REPO_ONLY' | 'REPO_LIMITED'
    allowedCommandProfiles: string[]
    blockedCommandProfiles: string[]
    networkProfiles: string[]
    allowLocalBranchDelivery: boolean
    allowPatchArtifactDelivery: boolean
    allowRemotePush: boolean
    secretScopes: string[]
    installDependencies: boolean
    runBuildCommands: boolean
    runTestCommands: boolean
}

export interface GuardianDecision {
    allowed: boolean
    mode: 'ALLOW' | 'BLOCK' | 'ALLOW_WITH_GUARDRAILS'
    reasonCode?: string | null
    summary?: string | null
    capabilityBundle: CapabilityBundle
}

export interface RunEnvelope {
    runId: string
    attemptId: string
    attemptNo: number
    workspaceId: string
    projectId?: string | null
    taskId: string
    executionThreadId: string
    employeeId: string
    triggerType: TriggerType
    envelopeVersion: string
    createdAt: Date

    compiledFromTaskVersion?: string | null
    compiledFromThreadVersion?: string | null
    compiledFromProfileVersion?: string | null
    compiledFromCommentIds?: string[]
    compiledAt: Date
    idempotencyKey: string

    executionPlane: ExecutionPlane
    hostType: HostType
    adapterType: AdapterType
    localCodingDriver?: LocalCodingDriver | null
    dispatchMode: DispatchMode

    goal: string
    userInstruction?: string | null
    reason?: string | null

    runtimeProfileId: string
    runtimeProfileSnapshot: Record<string, unknown>
    connectionSnapshot?: Record<string, unknown> | null
    modelSnapshot?: Record<string, unknown> | null
    protocolSnapshot?: Record<string, unknown> | null

    contextPayload?: Record<string, unknown> | null
    contextSummary?: string | null
    contextVersion?: string | null
    instructionSnapshot?: Record<string, unknown> | null
    projectRulesSnapshot?: Record<string, unknown> | null
    runtimeHooksSnapshot?: Record<string, unknown> | null

    skillSnapshot?: Record<string, unknown> | null
    parallelismPolicy?: Record<string, unknown> | null
    preflightRequirementsSnapshot?: Record<string, unknown> | null
    permissionPreset?: string | null
    capabilityBundle?: CapabilityBundle | null
    guardianDecisionMode?: GuardianDecision['mode'] | null

    completionPolicySnapshot?: Record<string, unknown> | null
    summaryPolicySnapshot?: Record<string, unknown> | null
    artifactPolicySnapshot?: Record<string, unknown> | null
    deliveryMode?: string | null
}

export interface RunBundle {
    bundleId: string
    runId: string
    attemptId: string
    attemptNo: number
    contractVersion: string
    issuedAt: Date
    expiresAt?: Date | null
    idempotencyKey: string
    bundleSequence: number
    pickupLeaseVersion: number
    envelope: RunEnvelope
    clientRequirements?: Record<string, unknown> | null
    serverCapabilities?: Record<string, unknown> | null
    contextDelivery?: Record<string, unknown> | null
    skillMaterialization?: Record<string, unknown> | null
    eventIngestPolicy?: Record<string, unknown> | null
    artifactUploadPolicy?: Record<string, unknown> | null
    completionSubmissionPolicy?: Record<string, unknown> | null
}

export interface LocalAccessTokenClaims {
    tokenId: string
    workspaceId: string
    userId: string
    employeeId?: string | null
    scopes: string[]
    expiresAt: Date
}

export interface RunPreflightPayload {
    runId: string
    attemptId: string
    attemptNo: number
    pickupLeaseVersion: number
    bundleSequence: number
    status: RunPreflightStatus
    summary?: string | null
    checks?: Array<{
        code: string
        status: RunPreflightStatus
        message?: string | null
    }>
}

export interface NormalizedEvent {
    id: string
    runId: string
    attemptId: string
    executionThreadId: string
    taskId: string
    workspaceId: string
    eventVersion: string
    category: NormalizedEventCategory
    type: string
    stage?: RuntimeStage | null
    severity?: 'INFO' | 'WARN' | 'ERROR'
    source: string
    producerPolicy: NormalizedEventProducerPolicy
    projectionPolicy: NormalizedEventProjectionPolicy
    summary?: string | null
    payload?: Record<string, unknown> | null
    sequence: number
    createdAt: Date
}

export interface RunEventBatchPayload {
    runId: string
    attemptId: string
    batchId: string
    pickupLeaseVersion: number
    bundleSequence: number
    events: NormalizedEvent[]
}

export interface RunBlockerPayload {
    runId: string
    attemptId: string
    pickupLeaseVersion: number
    bundleSequence: number
    blockerCode: string
    summary: string
    details?: Record<string, unknown> | null
}

export interface RunArtifactPayload {
    runId: string
    attemptId: string
    artifactType: 'PATCH' | 'BRANCH' | 'FILE' | 'SUMMARY' | 'TEST_RESULT'
    title: string
    uri?: string | null
    metadata?: Record<string, unknown> | null
}

export interface RunCompletionPayload {
    runId: string
    attemptId: string
    attemptNo: number
    pickupLeaseVersion: number
    bundleSequence: number
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    summary: string
    reasonCode?: string | null
    suggestedNextAction?: string | null
    artifactsComplete?: boolean
    metadata?: Record<string, unknown> | null
}

export interface ProjectedRunState {
    runId: string
    attemptId?: string | null
    runStatus: AgentRunStatus
    attemptStatus?: RunAttemptStatus | null
    currentStage?: RuntimeStage | null
    blockerCode?: string | null
    latestSummary?: string | null
    taskExecutionState?: TaskExecutionState | null
}

export interface CompletionJudgmentInput {
    run: AgentRunRef
    attempt: RunAttemptRef
    completion: RunCompletionPayload
    artifacts: RunArtifactPayload[]
    latestProjectedState?: ProjectedRunState | null
}

export interface CompletionJudgmentResult {
    decision: CompletionDecision
    outcomeStatus: CompletionOutcomeStatus
    shouldCloseTask: boolean
    projectedTaskStatus: TaskStatus
    projectedExecutionState: TaskExecutionState
    summary: string
    reasonCode?: string | null
}
