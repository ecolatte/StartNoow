import { prisma } from '@/lib/prisma'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { serializeFrozenRunEnvelope } from '../frozen-run-envelope'
import type { LeaseManager } from '../lease-manager'
import { PrismaServerRunEventPublisher } from '../prisma-server-run-event-publisher'
import type { RunBundleAssembler } from '../run-bundle-assembler'
import type { PublishRunDispatchResult, RunDispatchPort } from '../run-dispatch-port'
import { toPrismaJsonValue } from '../runtime-json'
import { RuntimeRouteError } from '../runtime-errors'
import type { RuntimeDbClient } from '../runtime-access'
import type { PickupLease, RunAttemptRef, RunBundle, RunDispatchPlan } from '../types'
import { DefaultRunBundleAssembler } from './default-run-bundle-assembler'
import { PrismaLeaseManager } from './prisma-lease-manager'

function hasProjectManagerActionLogDelegate(db: RuntimeDbClient): boolean {
    return Boolean((db as { projectManagerActionLog?: unknown }).projectManagerActionLog)
}

export class PrismaRunDispatchPort implements RunDispatchPort {
    private readonly leaseManager: LeaseManager

    constructor(
        private readonly db: RuntimeDbClient = prisma,
        private readonly bundleAssembler: RunBundleAssembler = new DefaultRunBundleAssembler(),
        leaseManager?: LeaseManager
    ) {
        this.leaseManager = leaseManager ?? new PrismaLeaseManager(db)
    }

    async publish(plan: RunDispatchPlan): Promise<PublishRunDispatchResult> {
        const serverEventPublisher = new PrismaServerRunEventPublisher(this.db)

        await this.db.runAttempt.update({
            where: { id: plan.attempt.id },
            data: {
                status: 'DISPATCHED',
                dispatchMode: plan.dispatchMode,
                hostType: plan.compiledEnvelope?.hostType ?? plan.runtimeProfile.hostType,
                adapterType: plan.compiledEnvelope?.adapterType ?? plan.runtimeProfile.adapterType,
                localCodingDriver: plan.compiledEnvelope?.localCodingDriver ?? plan.runtimeProfile.localCodingDriver,
                leaseStatus: plan.requiresPickupLease ? 'PENDING_PICKUP' : null,
                pickupLeaseVersion: plan.requiresPickupLease ? 0 : null,
                envelopeVersion: plan.compiledEnvelope?.envelopeVersion ?? undefined,
                compiledAt: plan.compiledEnvelope?.compiledAt ?? undefined,
                idempotencyKey: plan.compiledEnvelope?.idempotencyKey ?? undefined,
                compiledEnvelopePayload: plan.compiledEnvelope
                    ? toPrismaJsonValue(serializeFrozenRunEnvelope(plan.compiledEnvelope))
                    : undefined,
                bundleSequence: plan.requiresPickupLease && plan.compiledEnvelope ? 1 : undefined,
            },
        })

        await serverEventPublisher.publishRunDispatched({
            runId: plan.run.id,
            attemptId: plan.attempt.id,
            attemptNo: plan.attempt.attemptNo,
            requiresPickupLease: plan.requiresPickupLease,
            occurredAt: plan.publishAt,
        })

        if (
            plan.attempt.attemptNo > 1 &&
            plan.compiledEnvelope?.projectId &&
            hasProjectManagerActionLogDelegate(this.db)
        ) {
            try {
                await createProjectManagerActionLog({
                    workspaceId: plan.run.workspaceId,
                    projectId: plan.compiledEnvelope.projectId,
                    employeeId: plan.run.employeeId,
                    actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED',
                    actionStatus: 'TRIGGERED',
                    summary: `已重新派发第 ${plan.attempt.attemptNo} 次 AI 执行`,
                    actionPayload: {
                        taskId: plan.run.taskId,
                        runId: plan.run.id,
                        followUpRunId: plan.run.id,
                        followUpAttemptId: plan.attempt.id,
                        recoveryKind: 'NEED_MORE_WORK',
                        retryCount: plan.attempt.attemptNo,
                        runtimeProfileId: plan.runtimeProfile.id,
                        dispatchMode: plan.dispatchMode,
                        requiresPickupLease: plan.requiresPickupLease,
                    },
                }, this.db)
            } catch (error) {
                console.error('Failed to create project manager action log for runtime auto retry:', error)
            }
        }

        return {
            attempt: {
                ...plan.attempt,
                status: 'DISPATCHED',
            },
            publishedAt: plan.publishAt,
        }
    }

    async cancel(attempt: RunAttemptRef, reason?: string): Promise<void> {
        const canceledAt = new Date()
        const serverEventPublisher = new PrismaServerRunEventPublisher(this.db)

        await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                status: 'CANCELED',
                canceledAt,
                errorMessage: reason,
            },
        })

        await serverEventPublisher.publishRunCanceled({
            runId: attempt.runId,
            attemptId: attempt.id,
            attemptNo: attempt.attemptNo,
            reason,
            occurredAt: canceledAt,
        })
    }

    async issueBundle(
        attempt: RunAttemptRef,
        lease: PickupLease,
        envelope: RunBundle['envelope']
    ): Promise<RunBundle> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        const nextBundleSequence = (persistedAttempt.bundleSequence ?? 0) + 1
        const updatedAttempt = await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                bundleSequence: nextBundleSequence,
                envelopeVersion: envelope.envelopeVersion,
                compiledAt: envelope.compiledAt,
                idempotencyKey: envelope.idempotencyKey,
                compiledEnvelopePayload: toPrismaJsonValue(serializeFrozenRunEnvelope(envelope)),
                hostType: envelope.hostType,
                adapterType: envelope.adapterType,
                localCodingDriver: envelope.localCodingDriver,
                dispatchMode: envelope.dispatchMode,
            },
        })

        return this.bundleAssembler.assemble({
            envelope,
            lease,
            bundleSequence: updatedAttempt.bundleSequence ?? nextBundleSequence,
        })
    }

    async acquireLease(attempt: RunAttemptRef, clientId: string): Promise<PickupLease> {
        return this.leaseManager.issue(attempt, clientId)
    }

    async renewLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<PickupLease> {
        return this.leaseManager.renew(attempt, pickupLeaseVersion)
    }

    async releaseLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void> {
        await this.leaseManager.release(attempt, pickupLeaseVersion)
    }

    async reclaimLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void> {
        await this.leaseManager.reclaim(attempt, pickupLeaseVersion)
    }
}
