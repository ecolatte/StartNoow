import type { AgentLoop } from './agent-loop'
import { prisma } from '@/lib/prisma'
import { PrismaRunDispatchPort } from './dispatch/prisma-run-dispatch-port'
import type { CompletionJudge } from './completion-judge'
import type { ExecutionThreadService } from './execution-thread-service'
import { mapCompletionToAttemptStatus } from './projection-mapping'
import type { RunCompiler } from './run-compiler'
import { PrismaCompletionJudge } from './prisma-completion-judge'
import { PrismaExecutionThreadService } from './prisma-execution-thread-service'
import { PrismaRunCompiler } from './prisma-run-compiler'
import { PrismaRunAttemptManager } from './prisma-run-attempt-manager'
import { PrismaServerRunEventPublisher } from './prisma-server-run-event-publisher'
import type { RunAttemptManager } from './run-attempt-manager'
import type { RunDispatchPort } from './run-dispatch-port'
import { toPrismaJsonValue } from './runtime-json'
import type { RuntimeDbClient } from './runtime-access'
import { toRuntimeProfileRef } from './runtime-profile-ref'
import { RuntimeRouteError } from './runtime-errors'
import { RUN_COMPILER_PROFILE_SELECT, type RunCompilerProfileRecord } from './run-compiler'
import type {
    FinalizeRunAttemptCompletionInput,
    FinalizeRunAttemptCompletionResult,
    TaskExecutionOrchestrator,
    TaskExecutionOrchestratorResult,
} from './task-execution-orchestrator'
import type { AgentRunRef, RuntimeProfileRef, RunIntent } from './types'

type TransactionalRuntimeDb = Parameters<typeof prisma.$transaction>[0] extends (arg: infer T) => Promise<unknown> ? T : never
type PostCommitDirectExecutionContext = {
    run: AgentRunRef
    attempt: TaskExecutionOrchestratorResult['dispatchPlan']['attempt']
    intent: RunIntent
    executionThread: Parameters<RunCompiler['compile']>[0]['executionThread']
    runtimeProfile: RuntimeProfileRef
}

function toAgentRunRef(run: {
    id: string
    executionThreadId: string | null
    taskId: string
    workspaceId: string
    employeeId: string
    status: string
}): AgentRunRef {
    if (!run.executionThreadId) {
        throw new RuntimeRouteError(409, '当前 run 尚未绑定 execution thread')
    }

    return {
        id: run.id,
        executionThreadId: run.executionThreadId,
        taskId: run.taskId,
        workspaceId: run.workspaceId,
        employeeId: run.employeeId,
        status: run.status as AgentRunRef['status'],
    }
}

function requiresPickupLease(runtimeProfile: RuntimeProfileRef) {
    return runtimeProfile.dispatchMode === 'USER_MANUAL_MCP'
}

function extractResolvedSkillSnapshots(envelope: { skillSnapshot?: Record<string, unknown> | null }) {
    const resolvedBindings = envelope.skillSnapshot?.resolvedBindings

    if (!Array.isArray(resolvedBindings)) {
        return []
    }

    return resolvedBindings.flatMap(binding => {
        if (!binding || Array.isArray(binding) || typeof binding !== 'object') {
            return []
        }

        const item = binding as Record<string, unknown>
        const skillDefinitionId = item.skillDefinitionId
        const skillVersionId = item.skillVersionId
        const contentHash = item.contentHash

        if (
            typeof skillDefinitionId !== 'string'
            || typeof skillVersionId !== 'string'
            || typeof contentHash !== 'string'
        ) {
            return []
        }

        return [{
            skillDefinitionId,
            skillVersionId,
            contentHash,
            resolvedConfig: {
                bindingId: item.bindingId,
                slug: item.slug,
                scope: item.scope,
                ownerUserId: item.ownerUserId,
                sourceType: item.sourceType,
                resolutionMode: item.resolutionMode,
                priority: item.priority,
                config: item.config,
            },
        }]
    })
}

export class PrismaTaskExecutionOrchestrator implements TaskExecutionOrchestrator {
    constructor(
        private readonly db: typeof prisma = prisma,
        private readonly executionThreadServiceFactory: (db: TransactionalRuntimeDb) => ExecutionThreadService = db =>
            new PrismaExecutionThreadService(db),
        private readonly attemptManagerFactory: (db: TransactionalRuntimeDb) => RunAttemptManager = db =>
            new PrismaRunAttemptManager(db),
        private readonly dispatchPortFactory: (db: TransactionalRuntimeDb) => RunDispatchPort = db =>
            new PrismaRunDispatchPort(db),
        private readonly completionJudgeFactory: () => CompletionJudge = () =>
            new PrismaCompletionJudge(),
        private readonly runCompilerFactory: (db: RuntimeDbClient) => RunCompiler = db =>
            new PrismaRunCompiler(db),
        private readonly agentLoopFactory: (() => AgentLoop | null) | null = null,
        private readonly serverEventPublisherFactory: (db: TransactionalRuntimeDb) => PrismaServerRunEventPublisher = db =>
            new PrismaServerRunEventPublisher(db)
    ) { }

    async createRun(intent: RunIntent): Promise<TaskExecutionOrchestratorResult> {
        const agentLoopFactory = this.agentLoopFactory
        const transactionResult: {
            result: TaskExecutionOrchestratorResult
            directExecutionContext: PostCommitDirectExecutionContext | null
        } = await this.db.$transaction(async tx => {
            const executionThreadService = this.executionThreadServiceFactory(tx)
            const attemptManager = this.attemptManagerFactory(tx)
            const dispatchPort = this.dispatchPortFactory(tx)

            const [executionThread, runtimeProfileRecord] = await Promise.all([
                executionThreadService.resolve(intent),
                this.loadRuntimeProfile(tx, intent),
            ])
            const runtimeProfile = toRuntimeProfileRef(runtimeProfileRecord)
            const runCompiler = this.runCompilerFactory(tx)

            const createdRun = await tx.agentRun.create({
                data: {
                    workspaceId: intent.workspaceId,
                    projectId: intent.projectId ?? executionThread.projectId,
                    taskId: intent.taskId,
                    executionThreadId: executionThread.id,
                    employeeId: intent.employeeId,
                    repositoryId: executionThread.targetRepositoryId,
                    runtimeProfileId: runtimeProfile.id,
                    triggerType: intent.triggerType,
                    goal: intent.goal,
                    status: 'QUEUED',
                    currentStage: 'DISPATCHING',
                },
            })
            const run = toAgentRunRef(createdRun)
            const attempt = await attemptManager.createAttempt({
                run,
                reason: intent.reason,
            })
            const compiledEnvelope = runtimeProfile.dispatchMode === 'USER_MANUAL_MCP'
                ? await runCompiler.compile({
                    intent,
                    executionThread,
                    attempt,
                    runtimeProfile,
                    runtimeProfileRecord,
                })
                : null

            if (compiledEnvelope) {
                const skillSnapshots = extractResolvedSkillSnapshots(compiledEnvelope)

                if (skillSnapshots.length > 0) {
                    await tx.agentRunSkillSnapshot.createMany({
                        data: skillSnapshots.map(snapshot => ({
                            runId: run.id,
                            attemptId: attempt.id,
                            skillDefinitionId: snapshot.skillDefinitionId,
                            skillVersionId: snapshot.skillVersionId,
                            contentHash: snapshot.contentHash,
                            resolvedConfig: toPrismaJsonValue(snapshot.resolvedConfig),
                        })),
                    })
                }
            }

            const dispatchPlan = {
                run,
                attempt,
                runtimeProfile,
                dispatchMode: runtimeProfile.dispatchMode,
                publishAt: new Date(),
                requiresPickupLease: requiresPickupLease(runtimeProfile),
                compiledEnvelope,
            }
            const publishedAttempt = await dispatchPort.publish(dispatchPlan)
            const publishedRun = await tx.agentRun.findUnique({
                where: {
                    id: createdRun.id,
                },
                select: {
                    id: true,
                    executionThreadId: true,
                    taskId: true,
                    workspaceId: true,
                    employeeId: true,
                    status: true,
                },
            })

            if (!publishedRun) {
                throw new RuntimeRouteError(404, '未找到刚创建的 AgentRun')
            }

            const publishedRunRef = toAgentRunRef(publishedRun)
            const finalizedResult = {
                run: publishedRunRef,
                dispatchPlan: {
                    ...dispatchPlan,
                    attempt: publishedAttempt.attempt,
                },
            }

            return {
                result: finalizedResult,
                directExecutionContext:
                    runtimeProfile.dispatchMode === 'PLATFORM_DIRECT' && agentLoopFactory
                        ? {
                            run: publishedRunRef,
                            attempt: publishedAttempt.attempt,
                            intent,
                            executionThread,
                            runtimeProfile,
                        }
                        : null,
            }
        })

        const { result, directExecutionContext } = transactionResult

        if (directExecutionContext && agentLoopFactory) {
            const agentLoop = agentLoopFactory()

            if (agentLoop) {
                const runCompiler = this.runCompilerFactory(this.db)
                const envelope = await runCompiler.compile({
                    intent: directExecutionContext.intent,
                    executionThread: directExecutionContext.executionThread,
                    attempt: directExecutionContext.attempt,
                    runtimeProfile: directExecutionContext.runtimeProfile,
                })
                const skillSnapshots = extractResolvedSkillSnapshots(envelope)

                if (skillSnapshots.length > 0) {
                    await this.db.agentRunSkillSnapshot.createMany({
                        data: skillSnapshots.map(snapshot => ({
                            runId: directExecutionContext.run.id,
                            attemptId: directExecutionContext.attempt.id,
                            skillDefinitionId: snapshot.skillDefinitionId,
                            skillVersionId: snapshot.skillVersionId,
                            contentHash: snapshot.contentHash,
                            resolvedConfig: toPrismaJsonValue(snapshot.resolvedConfig),
                        })),
                    })
                }

                await agentLoop.execute({
                    run: directExecutionContext.run,
                    attempt: directExecutionContext.attempt,
                    envelope,
                })
            }
        }

        return result
    }

    async finalizeCompletion(
        input: FinalizeRunAttemptCompletionInput
    ): Promise<FinalizeRunAttemptCompletionResult> {
        const completionJudge = this.completionJudgeFactory()
        const judgment = await completionJudge.judge({
            run: input.run,
            attempt: input.attempt,
            completion: {
                runId: input.run.id,
                attemptId: input.attempt.id,
                attemptNo: input.attempt.attemptNo,
                pickupLeaseVersion: input.completion.pickupLeaseVersion,
                bundleSequence: input.completion.bundleSequence,
                decision: input.completion.decision,
                outcomeStatus: input.completion.outcomeStatus,
                summary: input.completion.summary,
                reasonCode: input.completion.reasonCode,
                suggestedNextAction: input.completion.suggestedNextAction,
                artifactsComplete: input.completion.artifactsComplete,
            },
            artifacts: [],
            latestProjectedState: input.latestProjectedState ?? null,
        })
        const occurredAt = new Date()
        const attemptStatus = mapCompletionToAttemptStatus(judgment.decision, judgment.outcomeStatus)
        const completedAt = judgment.decision === 'DONE' ? occurredAt : undefined
        const failedAt = judgment.outcomeStatus === 'FAILED_FATAL' ? occurredAt : undefined

        await this.db.$transaction(async tx => {
            const serverEventPublisher = this.serverEventPublisherFactory(tx)

            await tx.completionJudgment.create({
                data: {
                    runId: input.run.id,
                    attemptId: input.attempt.id,
                    taskId: input.run.taskId,
                    decision: judgment.decision,
                    outcomeStatus: judgment.outcomeStatus,
                    confidence: input.completion.confidence,
                    reason: judgment.reasonCode ?? undefined,
                    suggestedNextAction: input.completion.suggestedNextAction ?? undefined,
                    artifactsComplete: input.completion.artifactsComplete,
                    summary: judgment.summary,
                    evidence: input.completion.evidence ? toPrismaJsonValue(input.completion.evidence) : undefined,
                    remainingWork: input.completion.remainingWork
                        ? toPrismaJsonValue(input.completion.remainingWork)
                        : undefined,
                    risks: input.completion.risks ? toPrismaJsonValue(input.completion.risks) : undefined,
                },
            })

            if (judgment.decision === 'DONE') {
                await serverEventPublisher.publishDeliveryReady({
                    runId: input.run.id,
                    attemptId: input.attempt.id,
                    attemptNo: input.attempt.attemptNo,
                    summary: judgment.summary,
                    decision: judgment.decision,
                    outcomeStatus: judgment.outcomeStatus,
                    occurredAt,
                })
            }

            await tx.runAttempt.update({
                where: { id: input.attempt.id },
                data: {
                    status: attemptStatus,
                    completedAt,
                    failedAt,
                },
            })

            await serverEventPublisher.publishCompletionJudged({
                runId: input.run.id,
                attemptId: input.attempt.id,
                attemptNo: input.attempt.attemptNo,
                decision: judgment.decision,
                outcomeStatus: judgment.outcomeStatus,
                attemptStatus,
                summary: judgment.summary,
                occurredAt,
            })
        })

        return {
            judgment,
            attempt: {
                ...input.attempt,
                status: attemptStatus,
            },
            occurredAt,
        }
    }

    private async loadRuntimeProfile(tx: TransactionalRuntimeDb, intent: RunIntent): Promise<RunCompilerProfileRecord> {
        const runtimeProfile = await tx.runtimeProfile.findFirst({
            where: {
                id: intent.runtimeProfileId,
                workspaceId: intent.workspaceId,
                status: 'ACTIVE',
            },
            select: RUN_COMPILER_PROFILE_SELECT,
        })

        if (!runtimeProfile) {
            throw new RuntimeRouteError(404, '未找到可用的 RuntimeProfile')
        }

        return runtimeProfile
    }
}
