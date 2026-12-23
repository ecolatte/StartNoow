import { prisma } from '@/lib/prisma'
import { toRunEventBatchInputEvents } from './event-mapper'
import type {
    PreflightAcceptOptions,
    PreflightAcceptResult,
    PreflightService,
} from './preflight-service'
import { PrismaRunEventBatchSink } from './prisma-run-event-batch-sink'
import { RuntimeRouteError } from './runtime-errors'
import { toPrismaJsonValue } from './runtime-json'
import { buildRuntimeBlockerRequirementPayload, resolveRuntimeBlockerDetails } from './runtime-blocker-catalog'
import type { RunAttemptRef, RunPreflightPayload } from './types'

type TransactionalRuntimeDb =
    Parameters<typeof prisma.$transaction>[0] extends (arg: infer T) => Promise<unknown> ? T : never

function buildDefaultBatchId(attempt: RunAttemptRef, payload: RunPreflightPayload) {
    return `server:preflight:${attempt.id}:${payload.pickupLeaseVersion}:${payload.bundleSequence}`
}

export class PrismaPreflightService implements PreflightService {
    constructor(private readonly db: Pick<typeof prisma, '$transaction'> = prisma) { }

    async accept(
        attempt: RunAttemptRef,
        payload: RunPreflightPayload,
        options: PreflightAcceptOptions
    ): Promise<PreflightAcceptResult> {
        if (payload.attemptId !== attempt.id || payload.runId !== attempt.runId) {
            throw new RuntimeRouteError(409, 'preflight payload 与当前 RunAttempt 不匹配')
        }

        return this.db.$transaction(async tx => {
            const batchSink = new PrismaRunEventBatchSink(tx)
            const result = await batchSink.persist({
                runId: payload.runId,
                attemptId: attempt.id,
                batchId: options.batchId ?? buildDefaultBatchId(attempt, payload),
                source: options.source ?? 'runtime-client',
                events: toRunEventBatchInputEvents(await options.eventMapper.fromPreflight(payload)).map(event => ({
                    ...event,
                    source: options.source ?? event.source,
                })),
            })

            if (!result.noop) {
                await this.replacePreflightChecks(tx, payload)
            }

            return result
        })
    }

    private async replacePreflightChecks(
        tx: TransactionalRuntimeDb,
        payload: RunPreflightPayload
    ) {
        await tx.runPreflightCheck.deleteMany({
            where: {
                attemptId: payload.attemptId,
            },
        })

        if (!payload.checks || payload.checks.length === 0) {
            return
        }

        await tx.runPreflightCheck.createMany({
            data: payload.checks.map(check => {
                const blockerDetails = resolveRuntimeBlockerDetails(check.code, {
                    message: check.message,
                })
                const requirementPayload = buildRuntimeBlockerRequirementPayload(check.code, check.message)

                return {
                    runId: payload.runId,
                    attemptId: payload.attemptId,
                    type: check.code,
                    title: blockerDetails?.title ?? check.code,
                    message: check.message ?? blockerDetails?.description ?? null,
                    status: check.status,
                    severity: blockerDetails?.severity ?? (check.status === 'BLOCKED' ? 'ERROR' : 'INFO'),
                    ...(requirementPayload ? { requirementPayload: toPrismaJsonValue(requirementPayload) } : {}),
                }
            }),
        })
    }
}
