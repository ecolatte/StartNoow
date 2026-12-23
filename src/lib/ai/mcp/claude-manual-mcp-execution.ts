import type {
    AttemptActionAckResponse,
    LeaseMutationResponse,
    PickupResponse,
    RunArtifactsRequest,
    RunBundleResponse,
} from '@/lib/ai/runtime/payload-schemas'
import { ClaudeCodeRuntimeAdapter } from '@/lib/ai/runtime/claude-code-runtime-adapter'
import { ClaudeCodeToolRuntime } from '@/lib/ai/runtime/claude-code-tool-runtime'
import { TempDirExecutionPackageMaterializer } from '@/lib/ai/runtime/execution-package-materializer'
import type { PendingLocalRunsResponse } from '@/lib/ai/runtime/payload-schemas'
import {
    ClaudeCodeLocalExecutionBridge,
    type ClaudeCodeLocalExecutor,
    type ClaudeCodeLocalExecutorStartResult,
} from './claude-code-local-execution-bridge'
import { evaluateLocalExecutionReadiness } from './local-project-routing'
import type { StartNoowRuntimeMcpClientLike } from './types'
import type { NormalizedEvent } from '@/lib/ai/runtime/types'

export interface ClaudeManualMcpPreflightEvaluation {
    status: 'PASSED' | 'BLOCKED'
    checks: Array<{
        code: string
        status: 'PASSED' | 'BLOCKED'
        message?: string
    }>
    summary?: string
    blocker?: {
        code?: string
        summary?: string
        details?: Record<string, unknown>
    }
}

export interface ExecuteClaudeManualAttemptInput {
    runId: string
    attemptId: string
    pickupIdempotencyKey?: string
    preflightIdempotencyKey?: string
    blockerIdempotencyKey?: string
}

export interface ClaudeManualExecutionBlockedResult {
    kind: 'blocked_preflight'
    pickup: PickupResponse
    bundle: RunBundleResponse
    preflight: ClaudeManualMcpPreflightEvaluation
    preflightAck: AttemptActionAckResponse
    blockerAck: AttemptActionAckResponse
}

export interface ClaudeManualExecutionStartedResult {
    kind: 'executed'
    pickup: PickupResponse
    bundle: RunBundleResponse
    preflight: ClaudeManualMcpPreflightEvaluation
    preflightAck: AttemptActionAckResponse
    leaseRelease?: LeaseMutationResponse | null
    execution: ClaudeCodeLocalExecutorStartResult | void
}

export type ClaudeManualExecutionResult =
    | ClaudeManualExecutionBlockedResult
    | ClaudeManualExecutionStartedResult

export interface ClaudeManualMcpExecutionControllerOptions {
    workspaceId: string
    runtimeAdapter?: ClaudeCodeRuntimeAdapter
    toolRuntime?: ClaudeCodeToolRuntime
    preflightEvaluator?: (bundle: RunBundleResponse) => Promise<ClaudeManualMcpPreflightEvaluation> | ClaudeManualMcpPreflightEvaluation
    localExecutionBaseCwd?: string
    localExecutionCwdMap?: Record<string, string>
    localExecutionPathExists?: (candidatePath: string) => Promise<boolean> | boolean
    leaseHeartbeatIntervalMs?: number
    leaseRenewalMarginMs?: number
    releaseLeaseOnCancel?: boolean
    onProgressReported?: (input: {
        batchId: string
        events: NormalizedEvent[]
    }) => Promise<void> | void
    onArtifactsUploaded?: (input: {
        artifacts: RunArtifactsRequest['artifacts']
    }) => Promise<void> | void
    onCompletionSubmitted?: (input: {
        completion: NonNullable<ClaudeCodeLocalExecutorStartResult['completion']>
    }) => Promise<void> | void
    onLeaseRenewed?: (input: {
        pickupLeaseVersion: number
        leaseExpiresAt?: string
    }) => Promise<void> | void
    onLeaseReleased?: (input: {
        pickupLeaseVersion: number
        leaseStatus: string
    }) => Promise<void> | void
    idempotencyKeyFactory?: (
        operation: 'pickup' | 'preflight' | 'blocker' | 'renew' | 'release',
        target: { runId: string; attemptId: string }
    ) => string
}

function defaultIdempotencyKeyFactory(
    operation: 'pickup' | 'preflight' | 'blocker' | 'renew' | 'release',
    target: { runId: string; attemptId: string }
): string {
    return `${operation}_claude_${target.runId}_${target.attemptId}_${Date.now()}`
}

async function defaultPreflightEvaluation(
    bundle: RunBundleResponse,
    options: ClaudeManualMcpExecutionControllerOptions
): Promise<ClaudeManualMcpPreflightEvaluation> {
    const readiness = await evaluateLocalExecutionReadiness({
        bundle,
        defaultCwd: options.localExecutionBaseCwd ?? process.cwd(),
        cwdMap: options.localExecutionCwdMap,
        pathExists: options.localExecutionPathExists,
    })

    if (!readiness.exists) {
        return {
            status: 'BLOCKED',
            checks: [
                {
                    code: 'LOCAL_EXECUTION_NOT_READY',
                    status: 'BLOCKED',
                    message: `Resolved local working directory does not exist: ${readiness.resolvedCwd}`,
                },
            ],
            summary: `Claude Code local preflight blocked: missing working directory ${readiness.resolvedCwd}`,
            blocker: {
                code: 'LOCAL_EXECUTION_NOT_READY',
                summary: `Local working directory is unavailable: ${readiness.resolvedCwd}`,
                details: {
                    resolvedCwd: readiness.resolvedCwd,
                    projectId: readiness.target.projectId ?? null,
                    projectName: readiness.target.projectName ?? null,
                    repositoryId: readiness.target.repositoryId ?? null,
                    repositoryName: readiness.target.repositoryName ?? null,
                    repositoryPathHint: readiness.target.repositoryPathHint ?? null,
                    workingDirectoryHint: readiness.target.workingDirectoryHint ?? null,
                },
            },
        }
    }

    return {
        status: 'PASSED',
        checks: [
            {
                code: 'LOCAL_REPOSITORY_READY',
                status: 'PASSED',
                message: `Local repository is ready for Claude Code execution: ${readiness.resolvedCwd}`,
            },
        ],
        summary: 'Claude Code local preflight passed.',
    }
}

function getClaudeManualBundleMismatchReason(bundle: RunBundleResponse): string | null {
    if (bundle.envelope.adapterType !== 'LOCAL_CODING') {
        return 'ClaudeManualMcpExecutionController only supports LOCAL_CODING bundles'
    }

    if (bundle.envelope.localCodingDriver !== 'CLAUDE_CODE') {
        return 'ClaudeManualMcpExecutionController requires bundle.envelope.localCodingDriver = CLAUDE_CODE'
    }

    if (bundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return 'ClaudeManualMcpExecutionController only supports USER_MANUAL_MCP bundles'
    }

    return null
}

function assertClaudeManualBundle(bundle: RunBundleResponse): RunBundleResponse {
    const mismatchReason = getClaudeManualBundleMismatchReason(bundle)
    if (mismatchReason) {
        throw new Error(mismatchReason)
    }

    return bundle
}

function buildBlockedPreflightSummary(preflight: ClaudeManualMcpPreflightEvaluation): string {
    const blockedCheck = preflight.checks.find(check => check.status === 'BLOCKED')
    return (
        preflight.blocker?.summary
        ?? preflight.summary
        ?? blockedCheck?.message
        ?? 'Claude Code local preflight blocked.'
    )
}

function buildBlockedPreflightCode(preflight: ClaudeManualMcpPreflightEvaluation): string {
    const blockedCheck = preflight.checks.find(check => check.status === 'BLOCKED')
    return preflight.blocker?.code ?? blockedCheck?.code ?? 'LOCAL_EXECUTION_NOT_READY'
}

function parseLeaseExpiresAt(value: string | null | undefined): Date | null {
    if (!value) {
        return null
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

function computeLeaseHeartbeatIntervalMs(
    leaseExpiresAt: string | null | undefined,
    options: ClaudeManualMcpExecutionControllerOptions
): number | null {
    if (options.leaseHeartbeatIntervalMs !== undefined) {
        return options.leaseHeartbeatIntervalMs > 0 ? options.leaseHeartbeatIntervalMs : null
    }

    const expiresAt = parseLeaseExpiresAt(leaseExpiresAt)
    if (!expiresAt) {
        return null
    }

    const marginMs = options.leaseRenewalMarginMs ?? 30_000
    const ttlMs = expiresAt.getTime() - Date.now()
    if (ttlMs <= marginMs) {
        return 1_000
    }

    return Math.max(1_000, Math.floor((ttlMs - marginMs) / 2))
}

export class ClaudeManualMcpExecutionController {
    private readonly runtimeAdapter: ClaudeCodeRuntimeAdapter
    private readonly toolRuntime: ClaudeCodeToolRuntime
    private readonly preflightEvaluator: NonNullable<ClaudeManualMcpExecutionControllerOptions['preflightEvaluator']>
    private readonly idempotencyKeyFactory: NonNullable<ClaudeManualMcpExecutionControllerOptions['idempotencyKeyFactory']>
    private activeExecution: {
        runId: string
        attemptId: string
        getPickupLeaseVersion: () => number
        cancelRequested: boolean
    } | null = null

    constructor(
        private readonly client: StartNoowRuntimeMcpClientLike,
        private readonly executor: ClaudeCodeLocalExecutor,
        private readonly options: ClaudeManualMcpExecutionControllerOptions
    ) {
        this.runtimeAdapter = options.runtimeAdapter ?? new ClaudeCodeRuntimeAdapter()
        this.toolRuntime = options.toolRuntime ?? new ClaudeCodeToolRuntime(
            {},
            {
                packageMaterializer: new TempDirExecutionPackageMaterializer(),
            }
        )
        this.preflightEvaluator = options.preflightEvaluator ?? (bundle => defaultPreflightEvaluation(bundle, options))
        this.idempotencyKeyFactory = options.idempotencyKeyFactory ?? defaultIdempotencyKeyFactory
    }

    async listAssignedTasks(): Promise<PendingLocalRunsResponse> {
        return this.client.listAssignedTasks({
            workspaceId: this.options.workspaceId,
        })
    }

    async cancelActiveExecution(signal: NodeJS.Signals = 'SIGINT'): Promise<boolean> {
        if (!this.activeExecution) {
            return false
        }

        this.activeExecution.cancelRequested = true
        await this.executor.cancel?.({
            signal,
        })
        return true
    }

    async executeAttempt(input: ExecuteClaudeManualAttemptInput): Promise<ClaudeManualExecutionResult> {
        const pickup = await this.client.pickTaskRun({
            runId: input.runId,
            attemptId: input.attemptId,
            workspaceId: this.options.workspaceId,
            idempotencyKey:
                input.pickupIdempotencyKey
                ?? this.idempotencyKeyFactory('pickup', input),
        })

        const fetchedBundle = await this.client.getRunBundle({
            runId: input.runId,
            attemptId: input.attemptId,
        })
        const bundleMismatchReason = getClaudeManualBundleMismatchReason(fetchedBundle)
        if (bundleMismatchReason) {
            const releasedLease = await this.client.releaseLease({
                runId: input.runId,
                attemptId: input.attemptId,
                idempotencyKey: this.idempotencyKeyFactory('release', input),
                pickupLeaseVersion: pickup.lease.pickupLeaseVersion,
            })
            await this.options.onLeaseReleased?.({
                pickupLeaseVersion: releasedLease.lease.pickupLeaseVersion,
                leaseStatus: releasedLease.lease.leaseStatus,
            })
            throw new Error(bundleMismatchReason)
        }
        const bundle = assertClaudeManualBundle(fetchedBundle)
        const preflight = await this.preflightEvaluator(bundle)

        const preflightAck = await this.client.reportPreflight({
            runId: input.runId,
            attemptId: input.attemptId,
            idempotencyKey:
                input.preflightIdempotencyKey
                ?? this.idempotencyKeyFactory('preflight', input),
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
            status: preflight.status,
            checks: preflight.checks,
            summary: preflight.summary,
        })

        if (preflight.status === 'BLOCKED') {
            const blockerAck = await this.client.reportBlocker({
                runId: input.runId,
                attemptId: input.attemptId,
                idempotencyKey:
                    input.blockerIdempotencyKey
                    ?? this.idempotencyKeyFactory('blocker', input),
                pickupLeaseVersion: bundle.pickupLeaseVersion,
                bundleSequence: bundle.bundleSequence,
                code: buildBlockedPreflightCode(preflight),
                summary: buildBlockedPreflightSummary(preflight),
                details: preflight.blocker?.details,
            })

            return {
                kind: 'blocked_preflight',
                pickup,
                bundle,
                preflight,
                preflightAck,
                blockerAck,
            }
        }

        const bridge = new ClaudeCodeLocalExecutionBridge(
            bundle,
            this.client,
            this.executor,
            this.runtimeAdapter,
            this.toolRuntime,
            {
                workspaceId: this.options.workspaceId,
                onProgressReported: this.options.onProgressReported,
                onArtifactsUploaded: this.options.onArtifactsUploaded,
                onCompletionSubmitted: bridgeInput => this.options.onCompletionSubmitted?.({
                    completion: bridgeInput.completion,
                }),
            }
        )
        let currentPickupLeaseVersion = bundle.pickupLeaseVersion
        let leaseRelease: LeaseMutationResponse | null = null
        const leaseHeartbeatIntervalMs = computeLeaseHeartbeatIntervalMs(
            pickup.lease.leaseExpiresAt,
            this.options
        )
        this.activeExecution = {
            runId: input.runId,
            attemptId: input.attemptId,
            getPickupLeaseVersion: () => currentPickupLeaseVersion,
            cancelRequested: false,
        }
        const heartbeat =
            leaseHeartbeatIntervalMs
                ? setInterval(() => {
                    void this.client.renewLease({
                        runId: input.runId,
                        attemptId: input.attemptId,
                        idempotencyKey: this.idempotencyKeyFactory('renew', input),
                        pickupLeaseVersion: currentPickupLeaseVersion,
                    }).then(response => {
                        currentPickupLeaseVersion = response.lease.pickupLeaseVersion
                        bridge.setWriteWindow({
                            pickupLeaseVersion: currentPickupLeaseVersion,
                        })
                        return this.options.onLeaseRenewed?.({
                            pickupLeaseVersion: currentPickupLeaseVersion,
                            leaseExpiresAt: response.lease.leaseExpiresAt ?? undefined,
                        })
                    }).catch(() => undefined)
                }, leaseHeartbeatIntervalMs)
                : null

        heartbeat?.unref?.()
        try {
            const execution = await bridge.start()

            if (this.activeExecution?.cancelRequested && this.options.releaseLeaseOnCancel !== false) {
                leaseRelease = await this.client.releaseLease({
                    runId: input.runId,
                    attemptId: input.attemptId,
                    idempotencyKey: this.idempotencyKeyFactory('release', input),
                    pickupLeaseVersion: currentPickupLeaseVersion,
                })
                await this.options.onLeaseReleased?.({
                    pickupLeaseVersion: leaseRelease.lease.pickupLeaseVersion,
                    leaseStatus: leaseRelease.lease.leaseStatus,
                })
            }

            return {
                kind: 'executed',
                pickup,
                bundle,
                preflight,
                preflightAck,
                leaseRelease,
                execution,
            }
        } finally {
            if (heartbeat) {
                clearInterval(heartbeat)
            }
            this.activeExecution = null
        }
    }
}
