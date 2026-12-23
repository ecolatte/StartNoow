import { prisma } from '@/lib/prisma'
import { RUNTIME_CONTRACT_VERSION } from './dispatch/constants'
import {
    PrismaRunEventBatchProjector,
    RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
} from './prisma-run-event-batch-projector'
import type { RuntimeDbClient } from './runtime-access'
import { RuntimeRouteError } from './runtime-errors'
import { stableStringify, toPrismaJsonValue } from './runtime-json'
import type {
    NormalizedEventCategory,
    NormalizedEventProducerPolicy,
    NormalizedEventProjectionPolicy,
} from './types'

export interface RunEventBatchInputEvent {
    eventId: string
    eventVersion: string
    category?: NormalizedEventCategory
    type: string
    stage?: string
    summary?: string
    occurredAt: string
    sequence?: number
    severity?: 'INFO' | 'WARN' | 'ERROR'
    source?: string
    producerPolicy?: NormalizedEventProducerPolicy
    projectionPolicy?: NormalizedEventProjectionPolicy
    payload?: Record<string, unknown>
}

export interface PersistRunEventBatchInput {
    runId: string
    attemptId: string
    batchId: string
    contractVersion?: string
    source?: string
    events: RunEventBatchInputEvent[]
}

export interface PersistRunEventBatchResult {
    batchRecordId: string
    created: boolean
    noop: boolean
    replayed: boolean
}

function resolveEventBatchSequenceBounds(events: RunEventBatchInputEvent[]) {
    const sequences = events.map((event, index) => {
        return typeof event.sequence === 'number' && Number.isInteger(event.sequence) && event.sequence >= 0
            ? event.sequence
            : index + 1
    })

    return {
        firstSequence: Math.min(...sequences),
        lastSequence: Math.max(...sequences),
    }
}

export class PrismaRunEventBatchSink {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async persist(input: PersistRunEventBatchInput): Promise<PersistRunEventBatchResult> {
        if (input.events.length === 0) {
            throw new RuntimeRouteError(400, 'RunEventBatch 至少需要一个事件')
        }

        const normalizedPayload = {
            contractVersion: input.contractVersion ?? RUNTIME_CONTRACT_VERSION,
            events: input.events,
        }
        const { firstSequence, lastSequence } = resolveEventBatchSequenceBounds(input.events)

        const existingBatch = await this.db.runEventBatch.findUnique({
            where: {
                attemptId_batchId: {
                    attemptId: input.attemptId,
                    batchId: input.batchId,
                },
            },
        })

        if (existingBatch && stableStringify(existingBatch.payload) !== stableStringify(normalizedPayload)) {
            throw new RuntimeRouteError(409, '同一 event batchId 的 payload 不一致')
        }

        const batch = existingBatch ?? await this.db.runEventBatch.create({
            data: {
                runId: input.runId,
                attemptId: input.attemptId,
                batchId: input.batchId,
                source: input.source ?? input.events[0]?.source ?? 'runtime-client',
                eventCount: input.events.length,
                firstSequence,
                lastSequence,
                payload: toPrismaJsonValue(normalizedPayload),
            },
        })

        const shouldReplay =
            !batch.projectedAt ||
            batch.projectorVersion !== RUNTIME_EVENT_BATCH_PROJECTOR_VERSION

        if (shouldReplay) {
            const projector = new PrismaRunEventBatchProjector(this.db)
            await projector.projectBatch(batch.id)
        }

        return {
            batchRecordId: batch.id,
            created: !existingBatch,
            noop: Boolean(existingBatch && !shouldReplay),
            replayed: shouldReplay,
        }
    }
}
