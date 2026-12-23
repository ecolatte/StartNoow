import { prisma } from '@/lib/prisma'
import type {
    CreateRunAttemptInput,
    ReissueRunBundleInput,
    RunAttemptManager,
} from './run-attempt-manager'
import { RuntimeRouteError } from './runtime-errors'
import type { RuntimeDbClient } from './runtime-access'
import type { RunAttemptRef } from './types'

export class PrismaRunAttemptManager implements RunAttemptManager {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async createAttempt(input: CreateRunAttemptInput): Promise<RunAttemptRef> {
        const latestAttempt = await this.db.runAttempt.findFirst({
            where: {
                runId: input.run.id,
            },
            orderBy: {
                attemptNo: 'desc',
            },
        })

        const createdAttempt = await this.db.runAttempt.create({
            data: {
                runId: input.run.id,
                executionThreadId: input.run.executionThreadId,
                attemptNo: (latestAttempt?.attemptNo ?? 0) + 1,
                status: 'CREATED',
                retryReason: input.reason ?? undefined,
                hostType: latestAttempt?.hostType,
                adapterType: latestAttempt?.adapterType,
                localCodingDriver: latestAttempt?.localCodingDriver,
                dispatchMode: latestAttempt?.dispatchMode,
                envelopeVersion: latestAttempt?.envelopeVersion,
                pickupLeaseVersion: 0,
                bundleSequence: 0,
            },
        })

        if (input.run.executionThreadId) {
            await this.db.executionThread.update({
                where: { id: input.run.executionThreadId },
                data: {
                    lastRunId: input.run.id,
                    lastAttemptId: createdAttempt.id,
                },
            })
        }

        return {
            id: createdAttempt.id,
            runId: createdAttempt.runId,
            executionThreadId: createdAttempt.executionThreadId ?? input.run.executionThreadId,
            attemptNo: createdAttempt.attemptNo,
            status: createdAttempt.status as RunAttemptRef['status'],
        }
    }

    async reissueBundle(input: ReissueRunBundleInput): Promise<RunAttemptRef> {
        const attempt = await this.db.runAttempt.findUnique({
            where: { id: input.attempt.id },
        })

        if (!attempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        await this.db.runAttempt.update({
            where: { id: input.attempt.id },
            data: {
                status: 'DISPATCHED',
                retryReason: input.reason ?? attempt.retryReason ?? undefined,
            },
        })

        return {
            id: attempt.id,
            runId: attempt.runId,
            executionThreadId: attempt.executionThreadId ?? input.attempt.executionThreadId,
            attemptNo: attempt.attemptNo,
            status: 'DISPATCHED',
        }
    }

    async markAttemptStatus(attemptId: string, status: RunAttemptRef['status']): Promise<RunAttemptRef> {
        const attempt = await this.db.runAttempt.update({
            where: { id: attemptId },
            data: {
                status,
                abandonedAt: status === 'ABANDONED' ? new Date() : undefined,
            },
        })

        if (!attempt.executionThreadId) {
            throw new RuntimeRouteError(409, '当前 attempt 尚未绑定 execution thread')
        }

        return {
            id: attempt.id,
            runId: attempt.runId,
            executionThreadId: attempt.executionThreadId,
            attemptNo: attempt.attemptNo,
            status: attempt.status as RunAttemptRef['status'],
        }
    }
}
