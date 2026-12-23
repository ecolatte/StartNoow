import { Prisma, prisma } from '@/lib/prisma'
import type { RuntimeDbClient } from './runtime-access'
import { PrismaDomainProjector } from './prisma-domain-projector'
import { normalizeStoredBatchEvents } from './event-mapper'
import {
    buildCompletionJudgmentResult,
    mapCompletionToAttemptStatus,
    normalizeRuntimeStage,
} from './projection-mapping'
import { PrismaRuntimeProjector } from './prisma-runtime-projector'
import { RuntimeRouteError } from './runtime-errors'
import type {
    CompletionDecision,
    CompletionJudgmentResult,
    CompletionOutcomeStatus,
    NormalizedEvent,
    RunAttemptStatus,
    RuntimeStage,
} from './types'

export const RUNTIME_EVENT_BATCH_PROJECTOR_VERSION = 'runtime-v0.5-session-projection-v1'

type ProjectableRunEventBatch = Prisma.RunEventBatchGetPayload<{
    include: {
        attempt: {
            include: {
                run: true
            }
        }
    }
}>

interface EventProjectionAnalysis {
    nextAttemptStatus?: RunAttemptStatus
    currentStage?: RuntimeStage | null
    summary?: string | null
    blockerCode?: string | null
    blockerSummary?: string | null
    runtimeSessionRef?: string | null
    hostExecutionRef?: string | null
    runtimeLogicalSessionId?: string | null
    runtimeSessionResumable?: boolean | null
    runtimeResumeTokenPresent?: boolean | null
    runtimeEngine?: string | null
    abandonedAt?: Date | null
    startedAt?: Date | null
    finishedAt?: Date | null
    failedAt?: Date | null
    canceledAt?: Date | null
    completionDecision?: CompletionDecision | null
    outcomeStatus?: CompletionOutcomeStatus | null
    completionResult?: CompletionJudgmentResult | null
    abandonedRequiresManualReview?: boolean
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
}

function asDate(value: unknown, fallback: Date): Date {
    if (typeof value !== 'string') {
        return fallback
    }

    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? fallback : parsed
}

function asBoolean(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined
}

function asAttemptStatus(value: unknown): RunAttemptStatus | null {
    switch (value) {
        case 'CREATED':
        case 'DISPATCHED':
        case 'LEASED':
        case 'PREFLIGHT_REPORTED':
        case 'RUNNING':
        case 'BLOCKED':
        case 'FAILED_RETRYABLE':
        case 'FAILED_FATAL':
        case 'COMPLETED':
        case 'ABANDONED':
        case 'CANCELED':
            return value
        default:
            return null
    }
}

function asCompletionDecision(value: unknown): CompletionDecision | null {
    switch (value) {
        case 'DONE':
        case 'NEED_MORE_WORK':
        case 'BLOCKED':
            return value
        default:
            return null
    }
}

function asCompletionOutcomeStatus(value: unknown): CompletionOutcomeStatus | null {
    switch (value) {
        case 'COMPLETED':
        case 'PARTIAL':
        case 'PENDING_REVIEW':
        case 'BLOCKED_USER_INPUT':
        case 'BLOCKED_ENVIRONMENT':
        case 'FAILED_RETRYABLE':
        case 'FAILED_FATAL':
        case 'EXPIRED_PICKUP':
        case 'ABANDONED':
            return value
        default:
            return null
    }
}

function isTerminalAttemptStatus(status: RunAttemptStatus): boolean {
    return ['FAILED_FATAL', 'COMPLETED', 'ABANDONED', 'CANCELED'].includes(status)
}

function canReplayTerminalBatch(events: NormalizedEvent[]): boolean {
    return events.some(event => (
        event.type === 'SESSION_BOUND'
        || event.type === 'COMPLETION_JUDGED'
        || event.type === 'RUN_CANCELED'
        || event.type === 'LEASE_EXPIRED'
    ))
}

function canPromoteToRunning(status: RunAttemptStatus): boolean {
    return ['DISPATCHED', 'LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'].includes(status)
}

function analyzeEvents(
    currentAttemptStatus: RunAttemptStatus,
    events: NormalizedEvent[]
): EventProjectionAnalysis {
    if (
        isTerminalAttemptStatus(currentAttemptStatus)
        && !canReplayTerminalBatch(events)
    ) {
        return {}
    }

    const sortedEvents = [...events].sort((left, right) => left.sequence - right.sequence)
    const analysis: EventProjectionAnalysis = {}

    for (const event of sortedEvents) {
        if (event.summary && event.type !== 'SESSION_BOUND') {
            analysis.summary = event.summary
        }

        const payload = asRecord(event.payload)
        const normalizedStage = normalizeRuntimeStage(event.stage)

        if (normalizedStage) {
            analysis.currentStage = normalizedStage
        }

        switch (event.type) {
            case 'RUN_DISPATCHED':
                analysis.nextAttemptStatus = asAttemptStatus(payload?.attemptStatus) ?? 'DISPATCHED'
                analysis.currentStage = normalizeRuntimeStage(event.stage) ?? 'PICKUP'
                break
            case 'RUN_PICKED_UP':
            case 'LEASE_ACQUIRED':
                analysis.nextAttemptStatus = asAttemptStatus(payload?.attemptStatus) ?? 'LEASED'
                analysis.currentStage = 'PICKUP'
                analysis.startedAt = asDate(payload?.startedAt, event.createdAt)
                break
            case 'RUN_CANCELED':
                analysis.nextAttemptStatus = asAttemptStatus(payload?.attemptStatus) ?? 'CANCELED'
                analysis.currentStage = normalizeRuntimeStage(event.stage)
                analysis.canceledAt = asDate(payload?.canceledAt, event.createdAt)
                analysis.summary = event.summary ?? asString(payload?.reason) ?? analysis.summary
                break
            case 'LEASE_EXPIRED': {
                const attemptStatus = asAttemptStatus(payload?.attemptStatus) ?? 'ABANDONED'
                const abandonedRequiresManualReview = asBoolean(payload?.abandonedRequiresManualReview)

                analysis.nextAttemptStatus = attemptStatus
                analysis.currentStage = normalizeRuntimeStage(event.stage) ?? analysis.currentStage
                analysis.summary = event.summary ?? asString(payload?.summary) ?? analysis.summary
                analysis.blockerCode = asString(payload?.blockerCode) ?? analysis.blockerCode
                analysis.abandonedRequiresManualReview =
                    abandonedRequiresManualReview
                    ?? (attemptStatus === 'ABANDONED' ? analysis.abandonedRequiresManualReview : false)

                if (attemptStatus === 'ABANDONED') {
                    analysis.abandonedAt = asDate(payload?.abandonedAt ?? payload?.expiredAt, event.createdAt)
                    if (analysis.abandonedRequiresManualReview) {
                        analysis.blockerSummary = event.summary ?? asString(payload?.summary) ?? analysis.summary
                    }
                }
                break
            }
            case 'STAGE_CHANGED':
                if (payload?.startedAt) {
                    analysis.startedAt = asDate(payload.startedAt, event.createdAt)
                }

                if (normalizedStage === 'BLOCKED') {
                    analysis.nextAttemptStatus = 'BLOCKED'
                } else if (normalizedStage === 'PREFLIGHT' && currentAttemptStatus === 'LEASED') {
                    analysis.nextAttemptStatus = 'PREFLIGHT_REPORTED'
                } else if (
                    normalizedStage
                    && ['RUNNING', 'DELIVERING', 'COMPLETED'].includes(normalizedStage)
                    && canPromoteToRunning(currentAttemptStatus)
                ) {
                    analysis.nextAttemptStatus = 'RUNNING'
                }
                break
            case 'SESSION_BOUND':
                analysis.currentStage = 'RUNNING'
                analysis.startedAt = asDate(payload?.startedAt, event.createdAt)
                analysis.runtimeSessionRef =
                    asString(payload?.runtimeSessionRef)
                    ?? analysis.runtimeSessionRef
                analysis.hostExecutionRef =
                    payload?.hostExecutionRef === null
                        ? null
                        : asString(payload?.hostExecutionRef) ?? analysis.hostExecutionRef
                analysis.runtimeLogicalSessionId =
                    payload?.logicalSessionId === null
                        ? null
                        : asString(payload?.logicalSessionId) ?? analysis.runtimeLogicalSessionId
                analysis.runtimeSessionResumable =
                    asBoolean(payload?.resumable)
                    ?? analysis.runtimeSessionResumable
                analysis.runtimeResumeTokenPresent =
                    asBoolean(payload?.resumeTokenPresent)
                    ?? analysis.runtimeResumeTokenPresent
                analysis.runtimeEngine =
                    asString(payload?.runtimeEngine)
                    ?? analysis.runtimeEngine

                if (canPromoteToRunning(currentAttemptStatus)) {
                    analysis.nextAttemptStatus = 'RUNNING'
                }
                break
            case 'ACTION_REQUESTED':
            case 'ACTION_COMPLETED':
            case 'ACTION_FAILED':
            case 'ARTIFACT_READY':
            case 'SUMMARY_UPDATED':
            case 'COMPLETION_SUBMITTED':
                if (canPromoteToRunning(currentAttemptStatus)) {
                    analysis.nextAttemptStatus = 'RUNNING'
                }

                if (event.type === 'ARTIFACT_READY' || event.type === 'COMPLETION_SUBMITTED') {
                    analysis.currentStage = 'DELIVERING'
                }
                break
            case 'PREFLIGHT_REPORTED':
                if (currentAttemptStatus === 'LEASED') {
                    analysis.nextAttemptStatus = 'PREFLIGHT_REPORTED'
                }
                analysis.currentStage = 'PREFLIGHT'
                break
            case 'BLOCKER_REPORTED':
                analysis.nextAttemptStatus = 'BLOCKED'
                analysis.currentStage = 'BLOCKED'
                analysis.blockerCode = asString(payload?.blockerCode) ?? asString(payload?.code)
                analysis.blockerSummary = event.summary ?? asString(payload?.summary) ?? analysis.summary
                break
            case 'DELIVERY_READY':
                analysis.currentStage = 'DELIVERING'
                if (canPromoteToRunning(currentAttemptStatus)) {
                    analysis.nextAttemptStatus = 'RUNNING'
                }
                break
            case 'COMPLETION_JUDGED': {
                const decision = asCompletionDecision(payload?.decision)
                const outcomeStatus = asCompletionOutcomeStatus(payload?.outcomeStatus)
                const attemptStatus =
                    asAttemptStatus(payload?.attemptStatus)
                    ?? (decision && outcomeStatus ? mapCompletionToAttemptStatus(decision, outcomeStatus) : null)

                if (attemptStatus) {
                    analysis.nextAttemptStatus = attemptStatus
                    analysis.currentStage = normalizeRuntimeStage(event.stage)
                        ?? (attemptStatus === 'COMPLETED'
                            ? 'COMPLETED'
                            : attemptStatus === 'FAILED_RETRYABLE'
                                ? 'PICKUP'
                                : 'BLOCKED')
                    analysis.abandonedRequiresManualReview = attemptStatus === 'ABANDONED'
                }

                if (decision && outcomeStatus && event.summary) {
                    analysis.completionDecision = decision
                    analysis.outcomeStatus = outcomeStatus
                    analysis.completionResult = buildCompletionJudgmentResult({
                        decision,
                        outcomeStatus,
                        summary: event.summary,
                    })
                }

                if (attemptStatus === 'COMPLETED') {
                    analysis.finishedAt = asDate(payload?.finishedAt ?? payload?.judgedAt, event.createdAt)
                }

                if (attemptStatus === 'FAILED_FATAL') {
                    analysis.failedAt = asDate(payload?.failedAt ?? payload?.judgedAt, event.createdAt)
                }
                break
            }
            default:
                break
        }
    }

    return analysis
}

function parseBatchEvents(batch: ProjectableRunEventBatch): NormalizedEvent[] {
    const payload = batch.payload && typeof batch.payload === 'object' && !Array.isArray(batch.payload)
        ? batch.payload as Record<string, unknown>
        : null
    const payloadEvents = Array.isArray(payload?.events) ? payload.events : []
    const executionThreadId = batch.attempt.executionThreadId ?? batch.attempt.run.executionThreadId

    if (!executionThreadId) {
        throw new RuntimeRouteError(409, '当前 event batch 对应的 attempt 尚未绑定 execution thread')
    }

    return normalizeStoredBatchEvents({
        runId: batch.runId,
        attemptId: batch.attemptId,
        source: batch.source,
        scope: {
            executionThreadId,
            taskId: batch.attempt.run.taskId,
            workspaceId: batch.attempt.run.workspaceId,
            defaultSource: batch.source ?? 'runtime-client',
        },
        events: payloadEvents.map(event => {
            const record = event && typeof event === 'object' && !Array.isArray(event)
                ? { ...event as Record<string, unknown> }
                : event

            if (
                record
                && typeof record === 'object'
                && !Array.isArray(record)
                && typeof record.occurredAt !== 'string'
            ) {
                record.occurredAt = batch.createdAt.toISOString()
            }

            return record
        }),
    })
}

export class PrismaRunEventBatchProjector {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async projectBatch(batchId: string) {
        const batch = await this.db.runEventBatch.findUnique({
            where: { id: batchId },
            include: {
                attempt: {
                    include: {
                        run: true,
                    },
                },
            },
        })

        if (!batch) {
            throw new RuntimeRouteError(404, '未找到对应的 RunEventBatch')
        }

        const events = parseBatchEvents(batch)
        const projectorEligibleEvents = events.filter(event => event.projectionPolicy === 'PROJECTOR_ELIGIBLE')
        let projectedState = null

        if (projectorEligibleEvents.length > 0) {
            const runtimeProjector = new PrismaRuntimeProjector(this.db)
            const domainProjector = new PrismaDomainProjector(this.db)
            const analysis = analyzeEvents(batch.attempt.status as RunAttemptStatus, projectorEligibleEvents)
            const nextAttemptStatus = analysis.nextAttemptStatus ?? batch.attempt.status as RunAttemptStatus
            const nextStartedAt = analysis.startedAt ?? (
                nextAttemptStatus === 'RUNNING'
                    ? batch.attempt.startedAt ?? new Date()
                    : undefined
            )
            const executionThreadId = batch.attempt.executionThreadId ?? batch.attempt.run.executionThreadId

            if (
                (analysis.nextAttemptStatus && analysis.nextAttemptStatus !== batch.attempt.status)
                || analysis.abandonedAt !== undefined
                || analysis.runtimeSessionRef !== undefined
                || analysis.hostExecutionRef !== undefined
                || analysis.runtimeLogicalSessionId !== undefined
                || analysis.runtimeSessionResumable !== undefined
                || analysis.runtimeResumeTokenPresent !== undefined
                || nextStartedAt !== undefined
                || analysis.finishedAt !== undefined
                || analysis.failedAt !== undefined
                || analysis.canceledAt !== undefined
            ) {
                await this.db.runAttempt.update({
                    where: { id: batch.attemptId },
                    data: {
                        status: nextAttemptStatus,
                        abandonedAt: analysis.abandonedAt ?? undefined,
                        runtimeSessionRef:
                            analysis.runtimeSessionRef === undefined
                                ? undefined
                                : analysis.runtimeSessionRef,
                        hostExecutionRef:
                            analysis.hostExecutionRef === undefined
                                ? undefined
                                : analysis.hostExecutionRef,
                        runtimeLogicalSessionId:
                            analysis.runtimeLogicalSessionId === undefined
                                ? undefined
                                : analysis.runtimeLogicalSessionId,
                        runtimeSessionResumable:
                            analysis.runtimeSessionResumable === undefined
                                ? undefined
                                : analysis.runtimeSessionResumable,
                        runtimeResumeTokenPresent:
                            analysis.runtimeResumeTokenPresent === undefined
                                ? undefined
                                : analysis.runtimeResumeTokenPresent,
                        startedAt: nextStartedAt,
                        completedAt: analysis.finishedAt ?? undefined,
                        failedAt: analysis.failedAt ?? undefined,
                        canceledAt: analysis.canceledAt ?? undefined,
                        errorMessage: analysis.nextAttemptStatus === 'BLOCKED'
                            ? analysis.blockerSummary ?? analysis.summary ?? undefined
                            : analysis.nextAttemptStatus === 'CANCELED'
                                ? analysis.summary ?? undefined
                            : undefined,
                    },
                })
            }

            if (
                executionThreadId
                && (
                    analysis.runtimeSessionRef !== undefined
                    || analysis.runtimeEngine !== undefined
                    || analysis.runtimeLogicalSessionId !== undefined
                    || analysis.runtimeSessionResumable !== undefined
                    || analysis.runtimeResumeTokenPresent !== undefined
                )
            ) {
                await this.db.executionThread.update({
                    where: { id: executionThreadId },
                    data: {
                        lastRuntimeSessionRef:
                            analysis.runtimeSessionRef === undefined
                                ? undefined
                                : analysis.runtimeSessionRef,
                        lastRuntimeEngine:
                            analysis.runtimeEngine === undefined
                                ? undefined
                                : analysis.runtimeEngine,
                        lastRuntimeLogicalSessionId:
                            analysis.runtimeLogicalSessionId === undefined
                                ? undefined
                                : analysis.runtimeLogicalSessionId,
                        lastRuntimeSessionResumable:
                            analysis.runtimeSessionResumable === undefined
                                ? undefined
                                : analysis.runtimeSessionResumable,
                        lastRuntimeResumeTokenPresent:
                            analysis.runtimeResumeTokenPresent === undefined
                                ? undefined
                                : analysis.runtimeResumeTokenPresent,
                    },
                })
            }

            projectedState = await runtimeProjector.projectAttemptState({
                runId: batch.runId,
                attemptId: batch.attemptId,
                attemptNo: batch.attempt.attemptNo,
                attemptStatus: nextAttemptStatus,
                currentStageOverride: analysis.currentStage,
                summary: analysis.summary,
                blockerCode: analysis.blockerCode,
                blockerSummary: analysis.blockerSummary,
                startedAt: nextStartedAt,
                finishedAt: analysis.finishedAt ?? undefined,
                failedAt: analysis.failedAt ?? undefined,
                canceledAt: analysis.canceledAt ?? undefined,
                completionDecision: analysis.completionDecision ?? undefined,
                outcomeStatus: analysis.outcomeStatus ?? undefined,
                abandonedRequiresManualReview: analysis.abandonedRequiresManualReview,
            })

            await domainProjector.project(projectedState, analysis.completionResult)
        }

        await this.db.runEventBatch.update({
            where: { id: batchId },
            data: {
                projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                projectedAt: new Date(),
            },
        })

        return projectedState
    }
}
