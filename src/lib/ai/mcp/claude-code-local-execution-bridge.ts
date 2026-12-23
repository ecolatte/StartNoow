import { rm } from 'fs/promises'
import type {
    AttemptActionAckResponse,
    RunArtifactsRequest,
    RunBundleResponse,
} from '@/lib/ai/runtime/payload-schemas'
import {
    ClaudeCodeRuntimeAdapter,
} from '@/lib/ai/runtime/claude-code-runtime-adapter'
import {
    ClaudeCodeToolRuntime,
    type ClaudeCodeMaterializedRun,
} from '@/lib/ai/runtime/claude-code-tool-runtime'
import {
    buildExecutionPackagePreparedEvent,
    buildSessionBoundEvent,
    type RuntimeFactEventScope,
} from '@/lib/ai/runtime/runtime-fact-events'
import type { RunCompletionSubmission } from '@/lib/ai/runtime/task-execution-orchestrator'
import type { ToolRuntimeMaterializeResult } from '@/lib/ai/runtime/tool-runtime'
import type { NormalizedEvent, RunBundle, TriggerType } from '@/lib/ai/runtime/types'
import { validateRunBundleForLocalExecution } from './run-bundle-guardrails'
import type { StartNoowRuntimeMcpClientLike } from './types'

type JsonRecord = Record<string, unknown>

const DEFAULT_TRIGGER_TYPE: TriggerType = 'TASK_ASSIGNED'

export interface ClaudeCodeLocalExecutionBridgeOptions {
    workspaceId?: string
    streamRawEvents?: boolean
    progressFlushBatchSize?: number
    progressFlushIntervalMs?: number
    onProgressReported?: (input: {
        batchId: string
        events: NormalizedEvent[]
    }) => Promise<void> | void
    onArtifactsUploaded?: (input: {
        artifacts: RunArtifactsRequest['artifacts']
    }) => Promise<void> | void
    onCompletionSubmitted?: (input: {
        completion: RunCompletionSubmission
    }) => Promise<void> | void
}

export interface ClaudeCodeLocalExecutorStartInput {
    bundleResponse: RunBundleResponse
    bundle: RunBundle
    materializedRun: ClaudeCodeMaterializedRun
    materializeResult: ToolRuntimeMaterializeResult
    onRawEvent?: (rawEvent: unknown) => Promise<void> | void
}

export interface ClaudeCodeLocalExecutorStartResult {
    runtimeSessionId?: string
    hostExecutionRef?: string | null
    providerSessionId?: string | null
    startedAt?: Date | null
    logicalSessionId?: string | null
    resumeToken?: string | null
    resumable?: boolean
    rawEvents?: unknown[]
    artifacts?: RunArtifactsRequest['artifacts']
    completion?: RunCompletionSubmission
}

export interface ClaudeCodeLocalExecutorCancelInput {
    signal?: NodeJS.Signals
}

export interface ClaudeCodeLocalExecutor {
    start(
        input: ClaudeCodeLocalExecutorStartInput
    ): Promise<ClaudeCodeLocalExecutorStartResult | void> | ClaudeCodeLocalExecutorStartResult | void
    cancel?(
        input?: ClaudeCodeLocalExecutorCancelInput
    ): Promise<void> | void
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function asStringArray(value: unknown): string[] | undefined {
    return Array.isArray(value) && value.every(item => typeof item === 'string')
        ? [...value]
        : undefined
}

function asDate(value: unknown, fallback?: Date | null): Date | null {
    if (typeof value !== 'string') {
        return fallback ?? null
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? (fallback ?? null) : parsed
}

function asTriggerType(value: unknown): TriggerType | null {
    return (
        value === 'TASK_ASSIGNED'
        || value === 'TASK_RETRY'
        || value === 'TASK_COMMENT'
        || value === 'MANUAL_RESTART'
        || value === 'SYSTEM_RECOVERY'
    )
        ? value
        : null
}

function requireWorkspaceId(
    bundleResponse: RunBundleResponse,
    options: ClaudeCodeLocalExecutionBridgeOptions
): string {
    const envelope = asRecord(bundleResponse.envelope)
    const workspaceId = asString(envelope?.workspaceId) ?? options.workspaceId

    if (!workspaceId) {
        throw new Error(
            'ClaudeCodeLocalExecutionBridge requires workspaceId because RunBundleResponse does not carry it canonically yet'
        )
    }

    return workspaceId
}

function cloneRecord(value: unknown): JsonRecord | null | undefined {
    const record = asRecord(value)
    return record ? { ...record } : value === null ? null : undefined
}

function toRuntimeBundle(
    bundleResponse: RunBundleResponse,
    options: ClaudeCodeLocalExecutionBridgeOptions = {}
): RunBundle {
    const guardedBundle = validateRunBundleForLocalExecution(bundleResponse)
    const envelope = asRecord(guardedBundle.envelope) ?? {}
    const issuedAt = asDate(guardedBundle.issuedAt)

    if (!issuedAt) {
        throw new Error('ClaudeCodeLocalExecutionBridge requires bundleResponse.issuedAt')
    }

    const workspaceId = requireWorkspaceId(guardedBundle, options)
    const compiledAt = asDate(guardedBundle.envelope.compiledAt, issuedAt) ?? issuedAt
    const createdAt = asDate(envelope.createdAt, issuedAt) ?? issuedAt

    return {
        bundleId: guardedBundle.bundleId,
        runId: guardedBundle.runId,
        attemptId: guardedBundle.attemptId,
        attemptNo: guardedBundle.attemptNo,
        contractVersion: guardedBundle.contractVersion,
        issuedAt,
        expiresAt: asDate(guardedBundle.expiresAt),
        idempotencyKey: guardedBundle.envelope.idempotencyKey,
        bundleSequence: guardedBundle.bundleSequence,
        pickupLeaseVersion: guardedBundle.pickupLeaseVersion,
        envelope: {
            runId: guardedBundle.envelope.runId,
            attemptId: guardedBundle.envelope.attemptId,
            attemptNo: guardedBundle.envelope.attemptNo,
            workspaceId,
            projectId: asString(envelope.projectId),
            taskId: guardedBundle.envelope.taskId,
            executionThreadId: guardedBundle.envelope.executionThreadId,
            employeeId: guardedBundle.envelope.employeeId,
            triggerType: asTriggerType(envelope.triggerType) ?? DEFAULT_TRIGGER_TYPE,
            envelopeVersion: asString(envelope.envelopeVersion) ?? guardedBundle.contractVersion,
            createdAt,
            compiledFromTaskVersion: asString(envelope.compiledFromTaskVersion),
            compiledFromThreadVersion: asString(envelope.compiledFromThreadVersion),
            compiledFromProfileVersion: asString(envelope.compiledFromProfileVersion),
            compiledFromCommentIds: asStringArray(envelope.compiledFromCommentIds),
            compiledAt,
            idempotencyKey: guardedBundle.envelope.idempotencyKey,
            executionPlane: guardedBundle.envelope.executionPlane,
            hostType: guardedBundle.envelope.hostType,
            adapterType: guardedBundle.envelope.adapterType,
            localCodingDriver: guardedBundle.envelope.localCodingDriver ?? null,
            dispatchMode: guardedBundle.envelope.dispatchMode,
            goal: guardedBundle.envelope.goal,
            userInstruction: asString(envelope.userInstruction),
            reason: asString(envelope.reason),
            runtimeProfileId: guardedBundle.envelope.runtimeProfileId,
            runtimeProfileSnapshot: cloneRecord(envelope.runtimeProfileSnapshot) ?? {},
            connectionSnapshot: cloneRecord(envelope.connectionSnapshot),
            modelSnapshot: cloneRecord(envelope.modelSnapshot),
            protocolSnapshot: cloneRecord(envelope.protocolSnapshot),
            contextPayload: cloneRecord(envelope.contextPayload),
            contextSummary: asString(envelope.contextSummary),
            contextVersion: asString(envelope.contextVersion),
            instructionSnapshot: cloneRecord(envelope.instructionSnapshot),
            projectRulesSnapshot: cloneRecord(envelope.projectRulesSnapshot),
            runtimeHooksSnapshot: cloneRecord(envelope.runtimeHooksSnapshot),
            skillSnapshot: cloneRecord(envelope.skillSnapshot),
            parallelismPolicy: cloneRecord(envelope.parallelismPolicy),
            preflightRequirementsSnapshot: cloneRecord(envelope.preflightRequirementsSnapshot),
            permissionPreset: guardedBundle.envelope.permissionPreset ?? null,
            capabilityBundle: guardedBundle.envelope.capabilityBundle ?? null,
            guardianDecisionMode: guardedBundle.envelope.guardianDecisionMode ?? null,
            completionPolicySnapshot: cloneRecord(envelope.completionPolicySnapshot),
            summaryPolicySnapshot: cloneRecord(envelope.summaryPolicySnapshot),
            artifactPolicySnapshot: cloneRecord(envelope.artifactPolicySnapshot),
            deliveryMode: guardedBundle.envelope.deliveryMode ?? null,
        },
        serverCapabilities: cloneRecord(guardedBundle.serverCapabilities),
        contextDelivery: cloneRecord(guardedBundle.contextDelivery),
        skillMaterialization: cloneRecord(guardedBundle.skillMaterialization),
        eventIngestPolicy: cloneRecord(guardedBundle.eventIngestPolicy),
        artifactUploadPolicy: cloneRecord(guardedBundle.artifactUploadPolicy),
        completionSubmissionPolicy: cloneRecord(guardedBundle.completionSubmissionPolicy),
    }
}

function resequenceEvents(events: NormalizedEvent[]): NormalizedEvent[] {
    return events.map((event, index) => ({
        ...event,
        sequence: index + 1,
    }))
}

function toReportProgressEvents(events: NormalizedEvent[]) {
    return events.map(event => ({
        eventId: event.id,
        eventVersion: event.eventVersion,
        category: event.category,
        type: event.type,
        stage: event.stage ?? undefined,
        summary: event.summary ?? undefined,
        occurredAt: event.createdAt.toISOString(),
        sequence: event.sequence,
        severity: event.severity,
        source: event.source,
        producerPolicy: event.producerPolicy,
        projectionPolicy: event.projectionPolicy,
        payload: event.payload ?? undefined,
    }))
}

function buildFactEventScope(bundle: RunBundle): RuntimeFactEventScope {
    return {
        runId: bundle.runId,
        attemptId: bundle.attemptId,
        executionThreadId: bundle.envelope.executionThreadId,
        taskId: bundle.envelope.taskId,
        workspaceId: bundle.envelope.workspaceId,
        source: 'claude-code',
    }
}

function resolveLogicalSessionId(
    bundle: RunBundle,
    materializeResult: ToolRuntimeMaterializeResult,
    response: ClaudeCodeLocalExecutorStartResult | void
): string {
    return (
        asString(response?.logicalSessionId)
        ?? asString(materializeResult.ir.session.logicalSessionId)
        ?? bundle.envelope.executionThreadId
    )
}

function resolveResumeToken(
    materializeResult: ToolRuntimeMaterializeResult,
    response: ClaudeCodeLocalExecutorStartResult | void
): string | null {
    return (
        asString(response?.resumeToken)
        ?? asString(materializeResult.ir.session.resumeToken)
    )
}

export class ClaudeCodeLocalExecutionBridge {
    private preparedBundle: RunBundle | null = null
    private materializedRun: ClaudeCodeMaterializedRun | null = null
    private materializeResult: ToolRuntimeMaterializeResult | null = null
    private progressBatchCounter = 0
    private artifactBatchCounter = 0
    private completionCounter = 0
    private writeWindow: {
        pickupLeaseVersion: number
        bundleSequence: number
    } | null = null
    private pendingRawEvents: unknown[] = []
    private streamedRawEventCount = 0
    private rawEventFlushTimer: ReturnType<typeof setTimeout> | null = null
    private rawEventFlushChain: Promise<unknown> = Promise.resolve()

    constructor(
        private readonly bundleResponse: RunBundleResponse,
        private readonly client: StartNoowRuntimeMcpClientLike,
        private readonly executor: ClaudeCodeLocalExecutor,
        private readonly runtimeAdapter: ClaudeCodeRuntimeAdapter = new ClaudeCodeRuntimeAdapter(),
        private readonly toolRuntime: ClaudeCodeToolRuntime = new ClaudeCodeToolRuntime(),
        private readonly options: ClaudeCodeLocalExecutionBridgeOptions = {}
    ) { }

    async prepare(): Promise<{
        bundle: RunBundle
        materializedRun: ClaudeCodeMaterializedRun
        materializeResult: ToolRuntimeMaterializeResult
    }> {
        if (this.preparedBundle && this.materializedRun && this.materializeResult) {
            return {
                bundle: this.preparedBundle,
                materializedRun: this.materializedRun,
                materializeResult: this.materializeResult,
            }
        }

        if (this.bundleResponse.envelope.adapterType !== this.runtimeAdapter.adapterType) {
            throw new Error(
                `ClaudeCodeLocalExecutionBridge adapter mismatch: expected ${this.bundleResponse.envelope.adapterType}, got ${this.runtimeAdapter.adapterType}`
            )
        }

        const bundle = toRuntimeBundle(this.bundleResponse, this.options)
        await this.runtimeAdapter.prepareBundle(bundle)
        const materializeResult = await this.toolRuntime.materialize(bundle)

        const materializedRun = this.toolRuntime.getLatestMaterializedRun()
        if (!materializedRun) {
            throw new Error('ClaudeCodeLocalExecutionBridge expected ClaudeCodeToolRuntime to materialize a run')
        }
        if (!materializeResult) {
            throw new Error('ClaudeCodeLocalExecutionBridge expected ClaudeCodeToolRuntime to return a materialize result')
        }

        this.preparedBundle = bundle
        this.materializedRun = materializedRun
        this.materializeResult = materializeResult
        this.writeWindow = {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
        }

        return {
            bundle,
            materializedRun,
            materializeResult,
        }
    }

    setWriteWindow(window: Partial<{
        pickupLeaseVersion: number
        bundleSequence: number
    }>): void {
        const current = this.writeWindow ?? (
            this.preparedBundle
                ? {
                    pickupLeaseVersion: this.preparedBundle.pickupLeaseVersion,
                    bundleSequence: this.preparedBundle.bundleSequence,
                }
                : {
                    pickupLeaseVersion: this.bundleResponse.pickupLeaseVersion,
                    bundleSequence: this.bundleResponse.bundleSequence,
                }
        )

        this.writeWindow = {
            pickupLeaseVersion: window.pickupLeaseVersion ?? current.pickupLeaseVersion,
            bundleSequence: window.bundleSequence ?? current.bundleSequence,
        }
    }

    private async cleanupPreparedPackage(): Promise<void> {
        const rootPath = this.materializeResult?.materializedPackage.rootPath
        const cleanupStrategy = asString(this.materializeResult?.materializedPackage.cleanupPolicy?.strategy)

        if (rootPath && cleanupStrategy === 'delete_root_dir') {
            await rm(rootPath, {
                recursive: true,
                force: true,
            }).catch(() => undefined)
        }

        if (this.rawEventFlushTimer) {
            clearTimeout(this.rawEventFlushTimer)
            this.rawEventFlushTimer = null
        }

        this.preparedBundle = null
        this.materializedRun = null
        this.materializeResult = null
        this.writeWindow = null
        this.pendingRawEvents = []
        this.streamedRawEventCount = 0
        this.progressBatchCounter = 0
        this.artifactBatchCounter = 0
        this.completionCounter = 0
        this.rawEventFlushChain = Promise.resolve()
    }

    private getProgressFlushBatchSize(): number {
        return Math.max(1, this.options.progressFlushBatchSize ?? 5)
    }

    private getProgressFlushIntervalMs(): number {
        return Math.max(1, this.options.progressFlushIntervalMs ?? 250)
    }

    private async flushPendingRawEvents(): Promise<NormalizedEvent[]> {
        if (this.rawEventFlushTimer) {
            clearTimeout(this.rawEventFlushTimer)
            this.rawEventFlushTimer = null
        }

        if (this.pendingRawEvents.length === 0) {
            return []
        }

        const rawEvents = this.pendingRawEvents.splice(0, this.pendingRawEvents.length)
        const nextFlush = this.rawEventFlushChain.then(() => this.reportRawEvents(rawEvents))
        this.rawEventFlushChain = nextFlush.then(() => undefined, () => undefined)
        return nextFlush
    }

    private schedulePendingRawEventFlush(): void {
        if (this.rawEventFlushTimer) {
            return
        }

        this.rawEventFlushTimer = setTimeout(() => {
            this.rawEventFlushTimer = null
            void this.flushPendingRawEvents()
        }, this.getProgressFlushIntervalMs())

        this.rawEventFlushTimer.unref?.()
    }

    private async handleStreamedRawEvent(rawEvent: unknown): Promise<void> {
        this.pendingRawEvents.push(rawEvent)
        this.streamedRawEventCount += 1

        if (this.pendingRawEvents.length >= this.getProgressFlushBatchSize()) {
            await this.flushPendingRawEvents()
            return
        }

        this.schedulePendingRawEventFlush()
    }

    async reportRawEvents(rawEvents: unknown[]): Promise<NormalizedEvent[]> {
        if (rawEvents.length === 0) {
            return []
        }

        const { bundle } = await this.prepare()
        const writeWindow = this.writeWindow ?? {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
        }
        const mappedEvents = resequenceEvents((
            await Promise.all(rawEvents.map(rawEvent => this.runtimeAdapter.mapRawEvent(rawEvent)))
        ).flat())

        if (mappedEvents.length === 0) {
            return []
        }

        const batchNo = ++this.progressBatchCounter
        await this.client.reportProgress({
            runId: bundle.runId,
            attemptId: bundle.attemptId,
            batchId: `${bundle.attemptId}:claude:progress:${batchNo}`,
            idempotencyKey: `${bundle.idempotencyKey}:claude:progress:${batchNo}`,
            contractVersion: bundle.contractVersion,
            pickupLeaseVersion: writeWindow.pickupLeaseVersion,
            bundleSequence: writeWindow.bundleSequence,
            events: toReportProgressEvents(mappedEvents),
        })
        await this.options.onProgressReported?.({
            batchId: `${bundle.attemptId}:claude:progress:${batchNo}`,
            events: mappedEvents,
        })

        return mappedEvents
    }

    private async reportFactEvents(
        kind: 'prepared' | 'session',
        stableKey: string,
        events: NormalizedEvent[]
    ): Promise<void> {
        if (events.length === 0) {
            return
        }

        const { bundle } = await this.prepare()
        const writeWindow = this.writeWindow ?? {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
        }
        const batchId = `${bundle.attemptId}:claude:fact:${kind}:${stableKey}`

        await this.client.reportProgress({
            runId: bundle.runId,
            attemptId: bundle.attemptId,
            batchId,
            idempotencyKey: `${bundle.idempotencyKey}:claude:fact:${kind}:${stableKey}`,
            contractVersion: bundle.contractVersion,
            pickupLeaseVersion: writeWindow.pickupLeaseVersion,
            bundleSequence: writeWindow.bundleSequence,
            events: toReportProgressEvents(events),
        })
        await this.options.onProgressReported?.({
            batchId,
            events,
        })
    }

    async uploadArtifacts(
        artifacts: RunArtifactsRequest['artifacts']
    ): Promise<AttemptActionAckResponse | null> {
        if (artifacts.length === 0) {
            return null
        }

        const { bundle } = await this.prepare()
        const writeWindow = this.writeWindow ?? {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
        }
        const artifactNo = ++this.artifactBatchCounter

        const response = await this.client.uploadArtifact({
            runId: bundle.runId,
            attemptId: bundle.attemptId,
            idempotencyKey: `${bundle.idempotencyKey}:claude:artifact:${artifactNo}`,
            pickupLeaseVersion: writeWindow.pickupLeaseVersion,
            bundleSequence: writeWindow.bundleSequence,
            artifacts,
        })
        await this.options.onArtifactsUploaded?.({
            artifacts,
        })

        return response
    }

    async submitCompletion(
        completion: RunCompletionSubmission
    ): Promise<AttemptActionAckResponse> {
        const { bundle } = await this.prepare()
        const writeWindow = this.writeWindow ?? {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
        }
        const completionNo = ++this.completionCounter

        const response = await this.client.submitCompletion({
            runId: bundle.runId,
            attemptId: bundle.attemptId,
            idempotencyKey: `${bundle.idempotencyKey}:claude:completion:${completionNo}`,
            pickupLeaseVersion: writeWindow.pickupLeaseVersion,
            bundleSequence: writeWindow.bundleSequence,
            decision: completion.decision,
            outcomeStatus: completion.outcomeStatus,
            confidence: completion.confidence,
            summary: completion.summary,
            reasonCode: completion.reasonCode ?? undefined,
            suggestedNextAction: completion.suggestedNextAction ?? undefined,
            artifactsComplete: completion.artifactsComplete,
            evidence: completion.evidence,
            remainingWork: completion.remainingWork,
            risks: completion.risks,
        })
        await this.options.onCompletionSubmitted?.({
            completion,
        })

        return response
    }

    async start(): Promise<ClaudeCodeLocalExecutorStartResult | void> {
        try {
            const prepared = await this.prepare()
            const factScope = buildFactEventScope(prepared.bundle)
            const preparedEvent = buildExecutionPackagePreparedEvent(factScope, {
                driver: 'CLAUDE_CODE',
                materializeResult: prepared.materializeResult,
            })
            const preparedPayload = asRecord(preparedEvent.payload)
            const preparedBatchKey =
                asString(preparedPayload?.packageHash)
                ?? prepared.materializeResult.materializedPackage.packageId

            await this.reportFactEvents('prepared', preparedBatchKey, [preparedEvent])

            const response = await this.executor.start({
                bundleResponse: this.bundleResponse,
                bundle: prepared.bundle,
                materializedRun: prepared.materializedRun,
                materializeResult: prepared.materializeResult,
                onRawEvent: this.options.streamRawEvents === false
                    ? undefined
                    : rawEvent => this.handleStreamedRawEvent(rawEvent),
            })
            const runtimeSessionRef = asString(response?.runtimeSessionId)

            if (runtimeSessionRef) {
                const logicalSessionId = resolveLogicalSessionId(
                    prepared.bundle,
                    prepared.materializeResult,
                    response
                )
                const resumeToken = resolveResumeToken(prepared.materializeResult, response)

                await this.reportFactEvents('session', runtimeSessionRef, [
                    buildSessionBoundEvent(factScope, {
                        driver: 'CLAUDE_CODE',
                        runtimeSessionRef,
                        hostExecutionRef: response?.hostExecutionRef,
                        providerSessionId: response?.providerSessionId,
                        startedAt: response?.startedAt,
                        logicalSessionId,
                        resumeToken,
                        resumable: response?.resumable ?? Boolean(resumeToken),
                        materializeResult: prepared.materializeResult,
                    }),
                ])
            }

            if (this.streamedRawEventCount > 0) {
                await this.flushPendingRawEvents()

                const remainingRawEvents = response?.rawEvents?.slice(this.streamedRawEventCount) ?? []
                if (remainingRawEvents.length > 0) {
                    await this.reportRawEvents(remainingRawEvents)
                }
            } else if (response?.rawEvents?.length) {
                await this.reportRawEvents(response.rawEvents)
            }

            if (response?.artifacts?.length) {
                await this.uploadArtifacts(response.artifacts)
            }

            if (response?.completion) {
                await this.submitCompletion(response.completion)
            }

            return response
        } finally {
            await this.cleanupPreparedPackage()
        }
    }
}

export { toRuntimeBundle as toClaudeCodeRuntimeRunBundle }
