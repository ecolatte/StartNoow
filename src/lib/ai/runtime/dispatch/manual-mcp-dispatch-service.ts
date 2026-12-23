import { Prisma, prisma } from '@/lib/prisma'
import {
    LeaseMutationResponseSchema,
    type LeaseMutationResponse,
    PendingLocalRunsResponseSchema,
    type PendingLocalRunsResponse,
    PickupResponseSchema,
    type PickupRequest,
    type PickupResponse,
    RunBundleResponseSchema,
    type RunBundleResponse,
    type LeaseReleaseRequest,
    type LeaseRenewRequest,
} from '../payload-schemas'
import { RuntimeRouteError } from '../runtime-errors'
import {
    assertWorkspaceMatch,
    buildPickupLeaseFromAttempt,
    loadAuthorizedAttemptRecord,
    toAgentRunRef,
    toRunAttemptRef,
    type AuthorizedAttemptRecord,
} from '../runtime-access'
import type { RunCompiler, RunCompilerInput } from '../run-compiler'
import type { RunBundleAssembler } from '../run-bundle-assembler'
import type { PublishRunDispatchResult } from '../run-dispatch-port'
import { toRuntimeProfileRef } from '../runtime-profile-ref'
import { deserializeFrozenRunEnvelope } from '../frozen-run-envelope'
import type {
    DispatchMode,
    ExecutionThreadRef,
    LocalAccessTokenClaims,
    PickupLease,
    RunAttemptRef,
    RunBundle,
    RunDispatchPlan,
    RunEnvelope,
    RuntimeProfileRef,
    TriggerType,
} from '../types'
import { DefaultRunBundleAssembler } from './default-run-bundle-assembler'
import { PrismaRunCompiler } from '../prisma-run-compiler'
import { PrismaRunDispatchPort } from './prisma-run-dispatch-port'
import { decideStaleRecovery } from './stale-recovery-policy'
import { PrismaServerRunEventPublisher } from '../prisma-server-run-event-publisher'
import { PrismaRunAttemptManager } from '../prisma-run-attempt-manager'

export interface StaleRecoveryResult {
    decision: ReturnType<typeof decideStaleRecovery>
    activeAttemptId: string
    activeAttemptNo: number
    followUpAttemptId?: string
    requiresBundleReissue: boolean
}

type RuntimeProfileRecord = Prisma.RuntimeProfileGetPayload<Record<string, never>>

function asStringArray(value: Prisma.JsonValue | null | undefined): string[] | undefined {
    if (!Array.isArray(value)) {
        return undefined
    }

    return value.every(item => typeof item === 'string') ? [...value] : undefined
}

function buildPickupResponse(
    attempt: AuthorizedAttemptRecord,
    runStatus: PickupResponse['runStatus'],
    attemptStatus: PickupResponse['attemptStatus'],
    lease: PickupLease
): PickupResponse {
    return PickupResponseSchema.parse({
        runId: attempt.runId,
        attemptId: attempt.id,
        attemptNo: attempt.attemptNo,
        runStatus,
        attemptStatus,
        lease: {
            pickupLeaseVersion: lease.pickupLeaseVersion,
            leaseStatus: lease.leaseStatus,
            leaseAcquiredAt: lease.leaseAcquiredAt?.toISOString(),
            leaseExpiresAt: lease.leaseExpiresAt?.toISOString(),
        },
    })
}

function buildLeaseMutationResponse(
    attempt: AuthorizedAttemptRecord,
    runStatus: LeaseMutationResponse['runStatus'],
    attemptStatus: LeaseMutationResponse['attemptStatus'],
    lease: PickupLease
): LeaseMutationResponse {
    return LeaseMutationResponseSchema.parse({
        runId: attempt.runId,
        attemptId: attempt.id,
        attemptNo: attempt.attemptNo,
        runStatus,
        attemptStatus,
        lease: {
            pickupLeaseVersion: lease.pickupLeaseVersion,
            leaseStatus: lease.leaseStatus,
            leaseAcquiredAt: lease.leaseAcquiredAt?.toISOString(),
            leaseExpiresAt: lease.leaseExpiresAt?.toISOString(),
        },
    })
}

function toExecutionThreadRef(attempt: AuthorizedAttemptRecord): ExecutionThreadRef {
    const executionThreadId = attempt.executionThreadId ?? attempt.run.executionThreadId
    if (!executionThreadId) {
        throw new RuntimeRouteError(409, '当前 run 尚未绑定 execution thread')
    }

    return {
        id: executionThreadId,
        projectId: attempt.run.projectId,
        taskId: attempt.run.taskId,
        workspaceId: attempt.run.workspaceId,
        employeeId: attempt.run.employeeId,
        targetRepositoryId: attempt.run.repositoryId,
    }
}

function buildRunCompilerInput(
    attempt: AuthorizedAttemptRecord,
    runtimeProfile: RuntimeProfileRecord
): RunCompilerInput {
    return {
        intent: {
            workspaceId: attempt.run.workspaceId,
            projectId: attempt.run.projectId,
            taskId: attempt.run.taskId,
            employeeId: attempt.run.employeeId,
            runtimeProfileId: runtimeProfile.id,
            triggerType: attempt.run.triggerType as TriggerType,
            goal: attempt.run.goal,
        },
        executionThread: toExecutionThreadRef(attempt),
        attempt: toRunAttemptRef(attempt),
        runtimeProfile: toRuntimeProfileRef(runtimeProfile),
        runtimeProfileRecord: runtimeProfile,
        snapshot: {
            createdAt: attempt.run.createdAt,
            envelopeVersion: attempt.envelopeVersion,
            compiledFromTaskVersion: attempt.compiledFromTaskVersion,
            compiledFromThreadVersion: attempt.compiledFromThreadVersion,
            compiledFromProfileVersion: attempt.compiledFromProfileVersion,
            compiledFromCommentIds: asStringArray(attempt.compiledFromCommentIds),
            compiledAt: attempt.compiledAt,
            idempotencyKey: attempt.idempotencyKey,
            bundleSequence: attempt.bundleSequence,
            localCodingDriver: attempt.localCodingDriver as RuntimeProfileRef['localCodingDriver'],
            dispatchMode: attempt.dispatchMode as DispatchMode | null | undefined,
            deliveryMode: attempt.run.deliveryMode,
        },
    }
}

async function resolveFrozenOrCompileEnvelope(
    attempt: AuthorizedAttemptRecord,
    runtimeProfile: RuntimeProfileRecord,
    runCompiler: RunCompiler
): Promise<RunEnvelope> {
    const frozenEnvelope = deserializeFrozenRunEnvelope(attempt.compiledEnvelopePayload)
    if (frozenEnvelope) {
        return frozenEnvelope
    }

    return runCompiler.compile(buildRunCompilerInput(attempt, runtimeProfile))
}

function toRunBundleResponse(bundle: RunBundle): RunBundleResponse {
    return RunBundleResponseSchema.parse({
        bundleId: bundle.bundleId,
        runId: bundle.runId,
        attemptId: bundle.attemptId,
        attemptNo: bundle.attemptNo,
        contractVersion: bundle.contractVersion,
        issuedAt: bundle.issuedAt.toISOString(),
        expiresAt: bundle.expiresAt?.toISOString(),
        bundleSequence: bundle.bundleSequence,
        pickupLeaseVersion: bundle.pickupLeaseVersion,
        envelope: {
            runId: bundle.envelope.runId,
            attemptId: bundle.envelope.attemptId,
            attemptNo: bundle.envelope.attemptNo,
            taskId: bundle.envelope.taskId,
            employeeId: bundle.envelope.employeeId,
            executionThreadId: bundle.envelope.executionThreadId,
            executionPlane: bundle.envelope.executionPlane,
            hostType: bundle.envelope.hostType,
            adapterType: bundle.envelope.adapterType,
            localCodingDriver: bundle.envelope.localCodingDriver,
            dispatchMode: bundle.envelope.dispatchMode,
            runtimeProfileId: bundle.envelope.runtimeProfileId,
            goal: bundle.envelope.goal,
            compiledAt: bundle.envelope.compiledAt.toISOString(),
            idempotencyKey: bundle.envelope.idempotencyKey,
            runtimeProfileSnapshot: bundle.envelope.runtimeProfileSnapshot,
            connectionSnapshot: bundle.envelope.connectionSnapshot,
            modelSnapshot: bundle.envelope.modelSnapshot,
            protocolSnapshot: bundle.envelope.protocolSnapshot,
            contextPayload: bundle.envelope.contextPayload,
            contextSummary: bundle.envelope.contextSummary,
            contextVersion: bundle.envelope.contextVersion,
            instructionSnapshot: bundle.envelope.instructionSnapshot,
            projectRulesSnapshot: bundle.envelope.projectRulesSnapshot,
            runtimeHooksSnapshot: bundle.envelope.runtimeHooksSnapshot,
            skillSnapshot: bundle.envelope.skillSnapshot,
            parallelismPolicy: bundle.envelope.parallelismPolicy,
            preflightRequirementsSnapshot: bundle.envelope.preflightRequirementsSnapshot,
            permissionPreset: bundle.envelope.permissionPreset,
            capabilityBundle: bundle.envelope.capabilityBundle,
            guardianDecisionMode: bundle.envelope.guardianDecisionMode,
            completionPolicySnapshot: bundle.envelope.completionPolicySnapshot,
            summaryPolicySnapshot: bundle.envelope.summaryPolicySnapshot,
            artifactPolicySnapshot: bundle.envelope.artifactPolicySnapshot,
            deliveryMode: bundle.envelope.deliveryMode,
        },
        serverCapabilities: bundle.serverCapabilities ?? undefined,
        contextDelivery: bundle.contextDelivery ?? undefined,
        skillMaterialization: bundle.skillMaterialization ?? undefined,
        eventIngestPolicy: bundle.eventIngestPolicy ?? undefined,
        artifactUploadPolicy: bundle.artifactUploadPolicy ?? undefined,
        completionSubmissionPolicy: bundle.completionSubmissionPolicy ?? undefined,
    })
}

export class ManualMcpDispatchService {
    constructor(
        private readonly bundleAssembler: RunBundleAssembler = new DefaultRunBundleAssembler(),
        private readonly runCompiler: RunCompiler = new PrismaRunCompiler()
    ) { }

    async publishPendingAttempt(plan: RunDispatchPlan): Promise<PublishRunDispatchResult> {
        const dispatchPort = new PrismaRunDispatchPort()
        return dispatchPort.publish(plan)
    }

    async listPendingRuns(
        claims: LocalAccessTokenClaims,
        workspaceId: string
    ): Promise<PendingLocalRunsResponse> {
        assertWorkspaceMatch(claims, workspaceId)

        const attempts = await prisma.runAttempt.findMany({
            where: {
                status: 'DISPATCHED',
                OR: [
                    {
                        leaseStatus: {
                            in: ['PENDING_PICKUP', 'RELEASED', 'EXPIRED', 'RECLAIMED'],
                        },
                    },
                    {
                        leaseStatus: null,
                    },
                ],
                run: {
                    is: {
                        workspaceId,
                        status: 'WAITING_LOCAL_PICKUP',
                        ...(claims.employeeId ? { employeeId: claims.employeeId } : {}),
                    },
                },
            },
            include: {
                run: true,
            },
            orderBy: {
                createdAt: 'asc',
            },
        })

        const taskIds = Array.from(new Set(attempts.map(attempt => attempt.run.taskId)))
        const projectIds = Array.from(
            new Set(
                attempts
                    .map(attempt => attempt.run.projectId)
                    .filter((projectId): projectId is string => Boolean(projectId))
            )
        )
        const employeeIds = Array.from(new Set(attempts.map(attempt => attempt.run.employeeId)))
        const repositoryIds = Array.from(
            new Set(
                attempts
                    .map(attempt => attempt.run.repositoryId)
                    .filter((repositoryId): repositoryId is string => Boolean(repositoryId))
            )
        )

        const [tasks, projects, employees, repositories, repositoryBindings] = await Promise.all([
            taskIds.length > 0
                ? prisma.task.findMany({
                    where: {
                        id: { in: taskIds },
                    },
                    select: {
                        id: true,
                        title: true,
                    },
                })
                : Promise.resolve([]),
            projectIds.length > 0
                ? prisma.project.findMany({
                    where: {
                        id: { in: projectIds },
                    },
                    select: {
                        id: true,
                        name: true,
                    },
                })
                : Promise.resolve([]),
            employeeIds.length > 0
                ? prisma.aiEmployee.findMany({
                    where: {
                        id: { in: employeeIds },
                    },
                    select: {
                        id: true,
                        name: true,
                    },
                })
                : Promise.resolve([]),
            repositoryIds.length > 0
                ? prisma.repository.findMany({
                    where: {
                        id: { in: repositoryIds },
                    },
                    select: {
                        id: true,
                        name: true,
                        repositoryPathHint: true,
                    },
                })
                : Promise.resolve([]),
            projectIds.length > 0 && repositoryIds.length > 0
                ? prisma.projectRepositoryBinding.findMany({
                    where: {
                        workspaceId,
                        projectId: { in: projectIds },
                        repositoryId: { in: repositoryIds },
                        status: 'ACTIVE',
                    },
                    select: {
                        projectId: true,
                        repositoryId: true,
                        workingDirectoryHint: true,
                    },
                })
                : Promise.resolve([]),
        ])

        const taskTitleMap = new Map(tasks.map(task => [task.id, task.title]))
        const projectNameMap = new Map(projects.map(project => [project.id, project.name]))
        const employeeNameMap = new Map(employees.map(employee => [employee.id, employee.name]))
        const repositoryMap = new Map(repositories.map(repository => [repository.id, repository]))
        const workingDirectoryHintMap = new Map(
            repositoryBindings.map(binding => [
                `${binding.projectId}:${binding.repositoryId}`,
                binding.workingDirectoryHint,
            ])
        )

        return PendingLocalRunsResponseSchema.parse({
            items: attempts.map(attempt => ({
                runId: attempt.runId,
                attemptId: attempt.id,
                attemptNo: attempt.attemptNo,
                taskId: attempt.run.taskId,
                taskTitle: taskTitleMap.get(attempt.run.taskId) ?? 'Untitled Task',
                projectId: attempt.run.projectId ?? undefined,
                projectName: attempt.run.projectId
                    ? projectNameMap.get(attempt.run.projectId) ?? 'Unknown Project'
                    : undefined,
                employeeId: attempt.run.employeeId,
                employeeName: employeeNameMap.get(attempt.run.employeeId) ?? 'AI Employee',
                repositoryId: attempt.run.repositoryId ?? undefined,
                repositoryName: attempt.run.repositoryId
                    ? repositoryMap.get(attempt.run.repositoryId)?.name ?? 'Unknown Repository'
                    : undefined,
                repositoryPathHint: attempt.run.repositoryId
                    ? repositoryMap.get(attempt.run.repositoryId)?.repositoryPathHint ?? undefined
                    : undefined,
                workingDirectoryHint:
                    attempt.run.projectId && attempt.run.repositoryId
                        ? workingDirectoryHintMap.get(`${attempt.run.projectId}:${attempt.run.repositoryId}`) ?? undefined
                        : undefined,
                dispatchMode: (attempt.dispatchMode ?? 'USER_MANUAL_MCP') as 'USER_MANUAL_MCP',
                runStatus: attempt.run.status as PendingLocalRunsResponse['items'][number]['runStatus'],
                attemptStatus: attempt.status as PendingLocalRunsResponse['items'][number]['attemptStatus'],
                leaseStatus: (attempt.leaseStatus ?? 'PENDING_PICKUP') as PendingLocalRunsResponse['items'][number]['leaseStatus'],
                createdAt: attempt.createdAt.toISOString(),
            })),
        })
    }

    async pickupAttempt(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string,
        payload: PickupRequest
    ): Promise<PickupResponse> {
        assertWorkspaceMatch(claims, payload.workspaceId)

        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
        if (
            attempt.leaseStatus === 'LEASED' &&
            attempt.pickupClientId &&
            attempt.pickupClientId !== payload.client.clientId
        ) {
            throw new RuntimeRouteError(409, '当前 attempt 已被其他客户端 pickup')
        }

        if (
            attempt.status !== 'DISPATCHED' &&
            !(attempt.leaseStatus === 'LEASED' && attempt.pickupClientId === payload.client.clientId)
        ) {
            throw new RuntimeRouteError(409, '当前 attempt 不处于可 pickup 状态')
        }

        return prisma.$transaction(async tx => {
            const dispatchPort = new PrismaRunDispatchPort(tx, this.bundleAssembler)
            const serverEventPublisher = new PrismaServerRunEventPublisher(tx)
            const lease = await dispatchPort.acquireLease(
                toRunAttemptRef(attempt),
                payload.client.clientId
            )
            const startedAt = attempt.run.startedAt ?? new Date()

            await tx.runAttempt.update({
                where: { id: attempt.id },
                data: {
                    status: 'LEASED',
                    pickupSource: payload.pickupSource,
                    pickupClientVersion: payload.client.clientVersion,
                    pickupClientSnapshot: payload.client,
                },
            })

            await serverEventPublisher.publishRunPickedUp({
                runId: attempt.runId,
                attemptId: attempt.id,
                attemptNo: attempt.attemptNo,
                pickupLeaseVersion: lease.pickupLeaseVersion,
                pickupSource: payload.pickupSource,
                clientId: payload.client.clientId,
                clientVersion: payload.client.clientVersion,
                occurredAt: startedAt,
            })

            return buildPickupResponse(attempt, 'ACTIVE', 'LEASED', lease)
        })
    }

    async getRunBundle(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string
    ): Promise<RunBundleResponse> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
        if (!attempt.run.runtimeProfileId) {
            throw new RuntimeRouteError(409, '当前 run 尚未绑定 runtime profile')
        }

        const runtimeProfile = await prisma.runtimeProfile.findUnique({
            where: { id: attempt.run.runtimeProfileId },
        })

        if (!runtimeProfile) {
            throw new RuntimeRouteError(404, '未找到对应的 runtime profile')
        }

        if ((attempt.bundleSequence ?? 0) <= 0) {
            throw new RuntimeRouteError(409, '当前 attempt 还没有有效 bundle')
        }

        const envelope = await resolveFrozenOrCompileEnvelope(attempt, runtimeProfile, this.runCompiler)
        const bundle = await this.bundleAssembler.assemble({
            envelope,
            lease: buildPickupLeaseFromAttempt(attempt),
            bundleSequence: attempt.bundleSequence ?? 0,
        })

        return toRunBundleResponse(bundle)
    }

    async reissueBundle(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string
    ): Promise<RunBundleResponse> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
        if (!['DISPATCHED', 'LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'].includes(attempt.status)) {
            throw new RuntimeRouteError(409, '当前 attempt 不处于可重签发 bundle 状态')
        }

        if (!attempt.run.runtimeProfileId) {
            throw new RuntimeRouteError(409, '当前 run 尚未绑定 runtime profile')
        }

        const runtimeProfile = await prisma.runtimeProfile.findUnique({
            where: { id: attempt.run.runtimeProfileId },
        })

        if (!runtimeProfile) {
            throw new RuntimeRouteError(404, '未找到对应的 runtime profile')
        }

        const envelope = await resolveFrozenOrCompileEnvelope(attempt, runtimeProfile, this.runCompiler)
        const dispatchPort = new PrismaRunDispatchPort(prisma, this.bundleAssembler)
        const bundle = await dispatchPort.issueBundle(
            toRunAttemptRef(attempt),
            buildPickupLeaseFromAttempt(attempt),
            envelope
        )

        return toRunBundleResponse(bundle)
    }

    async renewLease(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string,
        payload: LeaseRenewRequest
    ): Promise<LeaseMutationResponse> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)

        if ((attempt.pickupLeaseVersion ?? 0) !== payload.pickupLeaseVersion) {
            throw new RuntimeRouteError(409, '续租请求使用了过期的 pickup lease version')
        }

        if (!['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING'].includes(attempt.status)) {
            throw new RuntimeRouteError(409, '当前 attempt 不处于可续租状态')
        }

        return prisma.$transaction(async tx => {
            const dispatchPort = new PrismaRunDispatchPort(tx, this.bundleAssembler)
            const serverEventPublisher = new PrismaServerRunEventPublisher(tx)
            const lease = await dispatchPort.renewLease(toRunAttemptRef(attempt), payload.pickupLeaseVersion)

            await serverEventPublisher.publishLeaseRenewed({
                runId: attempt.runId,
                attemptId: attempt.id,
                attemptNo: attempt.attemptNo,
                attemptStatus: attempt.status as RunAttemptRef['status'],
                pickupLeaseVersion: lease.pickupLeaseVersion,
                leaseExpiresAt: lease.leaseExpiresAt,
            })

            return buildLeaseMutationResponse(
                attempt,
                'ACTIVE',
                attempt.status as LeaseMutationResponse['attemptStatus'],
                lease
            )
        })
    }

    async releaseLease(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string,
        payload: LeaseReleaseRequest
    ): Promise<LeaseMutationResponse> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)

        if ((attempt.pickupLeaseVersion ?? 0) !== payload.pickupLeaseVersion) {
            throw new RuntimeRouteError(409, '释放请求使用了过期的 pickup lease version')
        }

        return prisma.$transaction(async tx => {
            const dispatchPort = new PrismaRunDispatchPort(tx, this.bundleAssembler)
            const serverEventPublisher = new PrismaServerRunEventPublisher(tx)
            await dispatchPort.releaseLease(toRunAttemptRef(attempt), payload.pickupLeaseVersion)

            const releasedAttempt = await tx.runAttempt.findUnique({
                where: { id: attempt.id },
            })

            await serverEventPublisher.publishRunDispatched({
                runId: attempt.runId,
                attemptId: attempt.id,
                attemptNo: attempt.attemptNo,
                requiresPickupLease: true,
                dispatchKey: releasedAttempt?.pickupLeaseVersion ?? payload.pickupLeaseVersion,
                occurredAt: releasedAttempt?.lastHeartbeatAt ?? new Date(),
            })

            return buildLeaseMutationResponse(
                attempt,
                'WAITING_LOCAL_PICKUP',
                'DISPATCHED',
                buildPickupLeaseFromAttempt({
                    ...attempt,
                    pickupLeaseVersion: releasedAttempt?.pickupLeaseVersion ?? attempt.pickupLeaseVersion,
                    leaseStatus: releasedAttempt?.leaseStatus ?? 'RELEASED',
                    leaseAcquiredAt: releasedAttempt?.leaseAcquiredAt ?? attempt.leaseAcquiredAt,
                    leaseExpiresAt: releasedAttempt?.leaseExpiresAt ?? new Date(),
                    lastHeartbeatAt: releasedAttempt?.lastHeartbeatAt ?? new Date(),
                    pickupClientId: releasedAttempt?.pickupClientId ?? attempt.pickupClientId,
                    pickupClientVersion: releasedAttempt?.pickupClientVersion ?? attempt.pickupClientVersion,
                })
            )
        })
    }

    async cancelAttempt(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string,
        reason?: string
    ): Promise<void> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)
        const dispatchPort = new PrismaRunDispatchPort()
        await dispatchPort.cancel(toRunAttemptRef(attempt), reason)
    }

    async recoverStaleAttempt(
        claims: LocalAccessTokenClaims,
        runId: string,
        attemptId: string,
        pickupLeaseVersion: number
    ): Promise<StaleRecoveryResult> {
        const attempt = await loadAuthorizedAttemptRecord(claims, runId, attemptId)

        const [preflightCount, eventBatchCount, artifactCount, completionJudgment] = await Promise.all([
            prisma.runPreflightCheck.count({ where: { attemptId } }),
            prisma.runEventBatch.count({ where: { attemptId } }),
            prisma.agentRunArtifact.count({ where: { attemptId } }),
            prisma.completionJudgment.findUnique({ where: { attemptId } }),
        ])

        const decision = decideStaleRecovery({
            attemptStatus: attempt.status as RunAttemptRef['status'],
            hasPreflightFacts: preflightCount > 0,
            hasEventFacts: eventBatchCount > 0,
            hasArtifactFacts: artifactCount > 0,
            hasCompletionJudgment: Boolean(completionJudgment),
        })

        return prisma.$transaction(async tx => {
            const dispatchPort = new PrismaRunDispatchPort(tx, this.bundleAssembler)
            const attemptManager = new PrismaRunAttemptManager(tx)
            const serverEventPublisher = new PrismaServerRunEventPublisher(tx)
            await dispatchPort.reclaimLease(toRunAttemptRef(attempt), pickupLeaseVersion)

            if (decision.requiresFollowUpAttempt) {
                if (!attempt.run.runtimeProfileId) {
                    throw new RuntimeRouteError(409, 'stale recovery 无法找到 runtime profile')
                }

                const runtimeProfile = await tx.runtimeProfile.findUnique({
                    where: { id: attempt.run.runtimeProfileId },
                })

                if (!runtimeProfile) {
                    throw new RuntimeRouteError(404, '未找到对应的 runtime profile')
                }

                await serverEventPublisher.publishLeaseExpired({
                    runId: attempt.runId,
                    attemptId: attempt.id,
                    attemptNo: attempt.attemptNo,
                    expiredPickupLeaseVersion: pickupLeaseVersion,
                    attemptStatus: decision.nextAttemptStatus,
                    leaseStatus: decision.nextLeaseStatus,
                    summary: 'Stale lease expired and follow-up attempt required',
                    blockerCode: decision.blockerCode,
                    abandonedRequiresManualReview: false,
                })

                const followUpAttempt = await attemptManager.createAttempt({
                    run: toAgentRunRef(attempt.run),
                    reason: 'STALE_RECOVERY_RETRY',
                })
                const followUpEnvelope = await this.runCompiler.compile({
                    intent: {
                        workspaceId: attempt.run.workspaceId,
                        projectId: attempt.run.projectId,
                        taskId: attempt.run.taskId,
                        employeeId: attempt.run.employeeId,
                        runtimeProfileId: runtimeProfile.id,
                        triggerType: attempt.run.triggerType as TriggerType,
                        goal: attempt.run.goal,
                        reason: 'STALE_RECOVERY_RETRY',
                    },
                    executionThread: toExecutionThreadRef(attempt),
                    attempt: followUpAttempt,
                    runtimeProfile: toRuntimeProfileRef(runtimeProfile),
                    runtimeProfileRecord: runtimeProfile,
                    snapshot: {
                        createdAt: attempt.run.createdAt,
                        deliveryMode: attempt.run.deliveryMode,
                    },
                })

                await dispatchPort.publish({
                    run: toAgentRunRef(attempt.run),
                    attempt: followUpAttempt,
                    runtimeProfile: toRuntimeProfileRef(runtimeProfile),
                    dispatchMode: toRuntimeProfileRef(runtimeProfile).dispatchMode,
                    publishAt: new Date(),
                    requiresPickupLease: true,
                    compiledEnvelope: followUpEnvelope,
                })

                return {
                    decision,
                    activeAttemptId: followUpAttempt.id,
                    activeAttemptNo: followUpAttempt.attemptNo,
                    followUpAttemptId: followUpAttempt.id,
                    requiresBundleReissue: false,
                }
            }

            await serverEventPublisher.publishLeaseExpired({
                runId: attempt.runId,
                attemptId: attempt.id,
                attemptNo: attempt.attemptNo,
                expiredPickupLeaseVersion: pickupLeaseVersion,
                attemptStatus: decision.nextAttemptStatus,
                leaseStatus: decision.nextLeaseStatus,
                summary:
                    decision.strategy === 'MANUAL_REVIEW_REQUIRED'
                        ? 'Stale lease expired and requires manual review'
                        : 'Stale lease expired and attempt returned to pending pickup',
                blockerCode: decision.blockerCode,
                abandonedRequiresManualReview: decision.strategy === 'MANUAL_REVIEW_REQUIRED',
            })

            return {
                decision,
                activeAttemptId: attempt.id,
                activeAttemptNo: attempt.attemptNo,
                requiresBundleReissue: decision.shouldReissueBundle,
            }
        })
    }
}

export const manualMcpDispatchService = new ManualMcpDispatchService()
