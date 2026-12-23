import { Prisma, prisma } from '@/lib/prisma'
import type { RuntimeDbClient } from './runtime-access'
import {
    mapAttemptStatusToRunStatus,
    mapAttemptStatusToRuntimeStage,
    mapRunStatusToTaskExecutionState,
    type RunProjectionOptions,
} from './projection-mapping'
import type {
    AgentRunStatus,
    CompletionDecision,
    CompletionOutcomeStatus,
    ProjectedRunState,
    RunAttemptStatus,
    RuntimeStage,
    TaskExecutionState,
} from './types'

export interface ProjectRunAttemptStateInput extends RunProjectionOptions {
    runId: string
    attemptId: string
    attemptNo: number
    attemptStatus: RunAttemptStatus
    summary?: string | null
    blockerCode?: string | null
    blockerSummary?: string | null
    startedAt?: Date | null
    finishedAt?: Date | null
    failedAt?: Date | null
    canceledAt?: Date | null
    completionDecision?: CompletionDecision | null
    outcomeStatus?: CompletionOutcomeStatus | null
    runStatusOverride?: AgentRunStatus
    currentStageOverride?: RuntimeStage | null
    taskExecutionStateOverride?: TaskExecutionState | null
}

export class PrismaRuntimeProjector {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async projectAttemptState(input: ProjectRunAttemptStateInput): Promise<ProjectedRunState> {
        const runStatus =
            input.runStatusOverride ??
            mapAttemptStatusToRunStatus(input.attemptStatus, {
                abandonedRequiresManualReview: input.abandonedRequiresManualReview,
            })

        const currentStage =
            input.currentStageOverride ??
            mapAttemptStatusToRuntimeStage(input.attemptStatus, {
                abandonedRequiresManualReview: input.abandonedRequiresManualReview,
            })

        const taskExecutionState =
            input.taskExecutionStateOverride ??
            mapRunStatusToTaskExecutionState(runStatus, input.attemptStatus)

        const latestSummary = input.summary ?? input.blockerSummary ?? null

        const data: Prisma.AgentRunUpdateInput = {
            status: runStatus,
            currentStage,
            currentAttemptId: input.attemptId,
            currentAttemptNo: input.attemptNo,
            blockerCode: runStatus === 'BLOCKED' ? input.blockerCode ?? null : null,
            blockerSummary: runStatus === 'BLOCKED' ? input.blockerSummary ?? latestSummary : null,
        }

        if (input.summary !== undefined || input.blockerSummary !== undefined) {
            data.summary = latestSummary
        }

        if (input.startedAt !== undefined) {
            data.startedAt = input.startedAt
        }

        if (input.finishedAt !== undefined) {
            data.finishedAt = input.finishedAt
        }

        if (input.failedAt !== undefined) {
            data.failedAt = input.failedAt
        }

        if (input.canceledAt !== undefined) {
            data.canceledAt = input.canceledAt
        }

        if (input.completionDecision !== undefined) {
            data.latestCompletionDecision = input.completionDecision
        }

        if (input.outcomeStatus !== undefined) {
            data.latestOutcomeStatus = input.outcomeStatus
        }

        await this.db.agentRun.update({
            where: { id: input.runId },
            data,
        })

        return {
            runId: input.runId,
            attemptId: input.attemptId,
            runStatus,
            attemptStatus: input.attemptStatus,
            currentStage,
            blockerCode: runStatus === 'BLOCKED' ? input.blockerCode ?? null : null,
            latestSummary,
            taskExecutionState,
        }
    }
}
