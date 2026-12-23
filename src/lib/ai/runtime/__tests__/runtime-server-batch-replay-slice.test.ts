import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CanonicalRuntimeEventMapper } from '../event-mapper'
import { PrismaPreflightService } from '../prisma-preflight-service'
import { PrismaServerRunEventPublisher } from '../prisma-server-run-event-publisher'
import { RUNTIME_EVENT_BATCH_PROJECTOR_VERSION } from '../prisma-run-event-batch-projector'

type InMemoryRunEventBatch = {
    id: string
    runId: string
    attemptId: string
    batchId: string
    source: string | null
    eventCount: number
    firstSequence: number
    lastSequence: number
    payload: Record<string, unknown>
    createdAt: Date
    projectedAt: Date | null
    projectorVersion: string | null
}

type InMemoryRun = {
    id: string
    taskId: string
    workspaceId: string
    executionThreadId: string
}

type InMemoryAttempt = {
    id: string
    runId: string
    attemptNo: number
    status: string
    leaseStatus: string | null
    startedAt: Date | null
    completedAt: Date | null
    failedAt: Date | null
    canceledAt: Date | null
    abandonedAt: Date | null
    errorMessage: string | null
    executionThreadId: string
}

type InMemoryAgentRun = {
    id: string
    taskId: string
    status: string
    currentStage: string | null
    currentAttemptId: string
    currentAttemptNo: number
    blockerCode: string | null
    blockerSummary: string | null
    summary: string | null
    startedAt: Date | null
    finishedAt: Date | null
    failedAt: Date | null
    canceledAt: Date | null
    latestCompletionDecision: string | null
    latestOutcomeStatus: string | null
}

type InMemoryTask = {
    id: string
    status: string
    executionState: string | null
    executionBlockerCode: string | null
    executionSummary: string | null
    latestOutcomeStatus: string | null
}

type BatchFindUniqueArgs = {
    where: {
        attemptId_batchId?: {
            attemptId: string
            batchId: string
        }
        id?: string
    }
    include?: {
        attempt?: {
            include?: {
                run?: boolean
            }
        }
    }
}

type BatchCreateArgs = {
    data: {
        runId: string
        attemptId: string
        batchId: string
        source?: string | null
        eventCount: number
        firstSequence: number
        lastSequence: number
        payload: Record<string, unknown>
    }
}

type BatchUpdateArgs = {
    where: {
        id: string
    }
    data: Partial<Pick<InMemoryRunEventBatch, 'projectedAt' | 'projectorVersion'>>
}

type AttemptUpdateArgs = {
    where: {
        id: string
    }
    data: Partial<InMemoryAttempt>
}

type AgentRunUpdateArgs = {
    where: {
        id: string
    }
    data: Partial<InMemoryAgentRun>
}

type AgentRunFindUniqueArgs = {
    where: {
        id: string
    }
    select?: {
        taskId?: boolean
    }
}

type TaskUpdateArgs = {
    where: {
        id: string
    }
    data: Partial<InMemoryTask>
}

type DeleteManyArgs = {
    where: {
        attemptId: string
    }
}

type CreateManyArgs = {
    data: Array<Record<string, unknown>>
}

function mergeDefined<T extends object>(target: T, patch: Partial<T>) {
    for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) {
            ; (target as Record<string, unknown>)[key] = value
        }
    }
}

function createServerBatchReplayHarness(overrides?: {
    attempt?: Partial<InMemoryAttempt>
    agentRun?: Partial<InMemoryAgentRun>
    task?: Partial<InMemoryTask>
}) {
    const state = {
        run: {
            id: 'run_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            executionThreadId: 'thread_1',
        } satisfies InMemoryRun,
        attempt: {
            id: 'attempt_1',
            runId: 'run_1',
            attemptNo: 1,
            status: 'DISPATCHED',
            leaseStatus: 'PENDING_PICKUP',
            startedAt: null,
            completedAt: null,
            failedAt: null,
            canceledAt: null,
            abandonedAt: null,
            errorMessage: null,
            executionThreadId: 'thread_1',
            ...overrides?.attempt,
        } satisfies InMemoryAttempt,
        agentRun: {
            id: 'run_1',
            taskId: 'task_1',
            status: 'QUEUED',
            currentStage: 'DISPATCHING',
            currentAttemptId: 'attempt_1',
            currentAttemptNo: 1,
            blockerCode: null,
            blockerSummary: null,
            summary: null,
            startedAt: null,
            finishedAt: null,
            failedAt: null,
            canceledAt: null,
            latestCompletionDecision: null,
            latestOutcomeStatus: null,
            ...overrides?.agentRun,
        } satisfies InMemoryAgentRun,
        task: {
            id: 'task_1',
            status: 'IN_PROGRESS',
            executionState: null,
            executionBlockerCode: null,
            executionSummary: null,
            latestOutcomeStatus: null,
            ...overrides?.task,
        } satisfies InMemoryTask,
        runEventBatches: [] as InMemoryRunEventBatch[],
        preflightChecks: [] as Array<Record<string, unknown>>,
    }

    let batchCounter = 0

    type InMemoryDb = {
        $transaction: <T>(callback: (tx: InMemoryDb) => Promise<T>) => Promise<T>
        runEventBatch: typeof runEventBatch
        runAttempt: typeof runAttempt
        agentRun: typeof agentRun
        task: typeof task
        runPreflightCheck: typeof runPreflightCheck
    }

    const runEventBatch = {
        findUnique: vi.fn(async (args: BatchFindUniqueArgs) => {
                if (args.where.attemptId_batchId) {
                    const { attemptId, batchId } = args.where.attemptId_batchId
                    return state.runEventBatches.find(batch => (
                        batch.attemptId === attemptId && batch.batchId === batchId
                    )) ?? null
                }

                if (args.where.id) {
                    const batch = state.runEventBatches.find(candidate => candidate.id === args.where.id)
                    if (!batch) {
                        return null
                    }

                    if (args.include?.attempt?.include?.run) {
                        return {
                            ...batch,
                            attempt: {
                                ...state.attempt,
                                run: {
                                    ...state.run,
                                },
                            },
                        }
                    }

                    return batch
                }

                return null
        }),
        create: vi.fn(async (args: BatchCreateArgs) => {
                batchCounter += 1
                const batch: InMemoryRunEventBatch = {
                    id: `batch_${batchCounter}`,
                    runId: args.data.runId,
                    attemptId: args.data.attemptId,
                    batchId: args.data.batchId,
                    source: args.data.source ?? null,
                    eventCount: args.data.eventCount,
                    firstSequence: args.data.firstSequence,
                    lastSequence: args.data.lastSequence,
                    payload: args.data.payload,
                    createdAt: new Date(),
                    projectedAt: null,
                    projectorVersion: null,
                }
                state.runEventBatches.push(batch)
                return batch
        }),
        update: vi.fn(async (args: BatchUpdateArgs) => {
                const batch = state.runEventBatches.find(candidate => candidate.id === args.where.id)
                if (!batch) {
                    throw new Error(`missing batch ${args.where.id}`)
                }

                mergeDefined(batch, args.data)
                return batch
        }),
    }

    const runAttempt = {
        update: vi.fn(async (args: AttemptUpdateArgs) => {
                if (args.where.id !== state.attempt.id) {
                    throw new Error(`missing attempt ${args.where.id}`)
                }

                mergeDefined(state.attempt, args.data)
                return { ...state.attempt }
        }),
    }

    const agentRun = {
        update: vi.fn(async (args: AgentRunUpdateArgs) => {
                if (args.where.id !== state.agentRun.id) {
                    throw new Error(`missing run ${args.where.id}`)
                }

                mergeDefined(state.agentRun, args.data)
                return { ...state.agentRun }
        }),
        findUnique: vi.fn(async (args: AgentRunFindUniqueArgs) => {
                if (args.where.id !== state.agentRun.id) {
                    return null
                }

                if (args.select?.taskId) {
                    return {
                        taskId: state.agentRun.taskId,
                    }
                }

                return { ...state.agentRun }
        }),
    }

    const task = {
        update: vi.fn(async (args: TaskUpdateArgs) => {
                if (args.where.id !== state.task.id) {
                    throw new Error(`missing task ${args.where.id}`)
                }

                mergeDefined(state.task, args.data)
                return { ...state.task }
        }),
    }

    const runPreflightCheck = {
        deleteMany: vi.fn(async (args: DeleteManyArgs) => {
                const before = state.preflightChecks.length
                state.preflightChecks = state.preflightChecks.filter(
                    check => check.attemptId !== args.where.attemptId
                )

                return {
                    count: before - state.preflightChecks.length,
                }
        }),
        createMany: vi.fn(async (args: CreateManyArgs) => {
                state.preflightChecks.push(...args.data)
                return {
                    count: args.data.length,
                }
        }),
    }

    const db: InMemoryDb = {
        $transaction: async <T>(callback: (tx: InMemoryDb) => Promise<T>) => callback(db),
        runEventBatch,
        runAttempt,
        agentRun,
        task,
        runPreflightCheck,
    }

    return {
        db,
        state,
    }
}

describe('runtime server batch replay slice', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-20T15:10:00.000Z'))
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('replays server-only dispatch -> pickup -> stale requeue through the real batch sink and projector chain', async () => {
        const { db, state } = createServerBatchReplayHarness()
        const publisher = new PrismaServerRunEventPublisher(db as never)

        const dispatchResult = await publisher.publishRunDispatched({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            requiresPickupLease: true,
            occurredAt: new Date('2026-04-20T15:10:00.000Z'),
        })

        expect(dispatchResult).toEqual({
            batchRecordId: 'batch_1',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                summary: 'Run dispatched and waiting for local pickup',
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'WAITING_LOCAL_PICKUP',
                executionSummary: 'Run dispatched and waiting for local pickup',
            })
        )

        Object.assign(state.attempt, {
            status: 'LEASED',
            leaseStatus: 'LEASED',
            startedAt: null,
        })

        const pickupResult = await publisher.publishRunPickedUp({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-20T15:11:00.000Z'),
        })

        const pickupReplayNoop = await publisher.publishRunPickedUp({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 1,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-20T15:11:00.000Z'),
        })

        expect(pickupResult).toEqual({
            batchRecordId: 'batch_2',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(pickupReplayNoop).toEqual({
            batchRecordId: 'batch_2',
            created: false,
            noop: true,
            replayed: false,
        })
        expect(state.attempt).toEqual(
            expect.objectContaining({
                status: 'LEASED',
                leaseStatus: 'LEASED',
                startedAt: new Date('2026-04-20T15:11:00.000Z'),
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'ACTIVE',
                currentStage: 'PICKUP',
                summary: 'Pickup lease acquired',
                startedAt: new Date('2026-04-20T15:11:00.000Z'),
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'PICKED_UP',
                executionSummary: 'Pickup lease acquired',
            })
        )

        Object.assign(state.attempt, {
            status: 'DISPATCHED',
            leaseStatus: 'RECLAIMED',
        })

        const requeueResult = await publisher.publishLeaseExpired({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            expiredPickupLeaseVersion: 1,
            attemptStatus: 'DISPATCHED',
            leaseStatus: 'RECLAIMED',
            summary: 'Stale lease expired and attempt returned to pending pickup',
            blockerCode: 'LEASE_RECLAIMED',
            abandonedRequiresManualReview: false,
            occurredAt: new Date('2026-04-20T15:15:00.000Z'),
        })

        expect(requeueResult).toEqual({
            batchRecordId: 'batch_3',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(state.attempt).toEqual(
            expect.objectContaining({
                status: 'DISPATCHED',
                leaseStatus: 'RECLAIMED',
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                blockerCode: null,
                blockerSummary: null,
                summary: 'Stale lease expired and attempt returned to pending pickup',
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'WAITING_LOCAL_PICKUP',
                executionBlockerCode: null,
                executionSummary: 'Stale lease expired and attempt returned to pending pickup',
            })
        )
        expect(state.runEventBatches).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: 'batch_1',
                    batchId: 'srv:run-dispatched:attempt_1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_2',
                    batchId: 'srv:pickup:attempt_1:1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_3',
                    batchId: 'srv:lease-expired:attempt_1:1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
            ])
        )
    })

    it('replays server-only stale manual-review expiry into blocked runtime and task state', async () => {
        const { db, state } = createServerBatchReplayHarness({
            attempt: {
                status: 'ABANDONED',
                leaseStatus: 'RECLAIMED',
            },
            agentRun: {
                status: 'ACTIVE',
                currentStage: 'RUNNING',
                summary: 'Execution was running before lease expired',
                startedAt: new Date('2026-04-20T15:00:00.000Z'),
            },
            task: {
                executionState: 'PICKED_UP',
                executionSummary: 'Execution was running before lease expired',
            },
        })
        const publisher = new PrismaServerRunEventPublisher(db as never)

        const manualReviewResult = await publisher.publishLeaseExpired({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            expiredPickupLeaseVersion: 2,
            attemptStatus: 'ABANDONED',
            leaseStatus: 'RECLAIMED',
            summary: 'Stale lease expired and requires manual review',
            blockerCode: 'LEASE_RECLAIMED',
            abandonedRequiresManualReview: true,
            occurredAt: new Date('2026-04-20T15:20:00.000Z'),
        })

        expect(manualReviewResult).toEqual({
            batchRecordId: 'batch_1',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(state.attempt).toEqual(
            expect.objectContaining({
                status: 'ABANDONED',
                leaseStatus: 'RECLAIMED',
                abandonedAt: new Date('2026-04-20T15:20:00.000Z'),
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                blockerCode: 'LEASE_RECLAIMED',
                blockerSummary: 'Stale lease expired and requires manual review',
                summary: 'Stale lease expired and requires manual review',
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'BLOCKED',
                executionBlockerCode: 'LEASE_RECLAIMED',
                executionSummary: 'Stale lease expired and requires manual review',
            })
        )
        expect(state.runEventBatches).toEqual([
            expect.objectContaining({
                id: 'batch_1',
                batchId: 'srv:lease-expired:attempt_1:2',
                projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                projectedAt: expect.any(Date),
            }),
        ])
    })

    it('replays follow-up attempt dispatch after manual-review stale recovery back to waiting pickup', async () => {
        const { db, state } = createServerBatchReplayHarness({
            attempt: {
                id: 'attempt_2',
                attemptNo: 2,
                status: 'DISPATCHED',
                leaseStatus: 'PENDING_PICKUP',
            },
            agentRun: {
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_1',
                currentAttemptNo: 1,
                blockerCode: 'LEASE_RECLAIMED',
                blockerSummary: 'Stale lease expired and requires manual review',
                summary: 'Stale lease expired and requires manual review',
            },
            task: {
                status: 'BLOCKED',
                executionState: 'BLOCKED',
                executionBlockerCode: 'LEASE_RECLAIMED',
                executionSummary: 'Stale lease expired and requires manual review',
            },
        })
        const publisher = new PrismaServerRunEventPublisher(db as never)

        const retryDispatchResult = await publisher.publishRunDispatched({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            requiresPickupLease: true,
            dispatchKey: 2,
            occurredAt: new Date('2026-04-20T15:25:00.000Z'),
        })

        expect(retryDispatchResult).toEqual({
            batchRecordId: 'batch_1',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(state.attempt).toEqual(
            expect.objectContaining({
                id: 'attempt_2',
                attemptNo: 2,
                status: 'DISPATCHED',
                leaseStatus: 'PENDING_PICKUP',
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptId: 'attempt_2',
                currentAttemptNo: 2,
                blockerCode: null,
                blockerSummary: null,
                summary: 'Run dispatched and waiting for local pickup',
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'WAITING_LOCAL_PICKUP',
                executionBlockerCode: null,
                executionSummary: 'Run dispatched and waiting for local pickup',
            })
        )
        expect(state.runEventBatches).toEqual([
            expect.objectContaining({
                id: 'batch_1',
                batchId: 'srv:run-dispatched:attempt_2:2',
                projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                projectedAt: expect.any(Date),
            }),
        ])
    })

    it('replays follow-up attempt pickup -> preflight -> completion after retry dispatch into completed runtime state', async () => {
        const { db, state } = createServerBatchReplayHarness({
            attempt: {
                id: 'attempt_2',
                attemptNo: 2,
                status: 'DISPATCHED',
                leaseStatus: 'PENDING_PICKUP',
            },
            agentRun: {
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_1',
                currentAttemptNo: 1,
                blockerCode: 'LEASE_RECLAIMED',
                blockerSummary: 'Stale lease expired and requires manual review',
                summary: 'Stale lease expired and requires manual review',
            },
            task: {
                status: 'BLOCKED',
                executionState: 'BLOCKED',
                executionBlockerCode: 'LEASE_RECLAIMED',
                executionSummary: 'Stale lease expired and requires manual review',
            },
        })
        const publisher = new PrismaServerRunEventPublisher(db as never)
        const preflightService = new PrismaPreflightService(db as never)
        const mapper = new CanonicalRuntimeEventMapper({
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            defaultSource: 'runtime-client',
        })

        const retryDispatchResult = await publisher.publishRunDispatched({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            requiresPickupLease: true,
            dispatchKey: 2,
            occurredAt: new Date('2026-04-20T15:30:00.000Z'),
        })

        Object.assign(state.attempt, {
            status: 'LEASED',
            leaseStatus: 'LEASED',
            startedAt: null,
        })

        const pickupResult = await publisher.publishRunPickedUp({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            pickupLeaseVersion: 2,
            pickupSource: 'claude_code_skill',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-20T15:31:00.000Z'),
        })

        const preflightResult = await preflightService.accept(
            {
                id: 'attempt_2',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 2,
                status: 'LEASED',
            },
            {
                runId: 'run_1',
                attemptId: 'attempt_2',
                attemptNo: 2,
                pickupLeaseVersion: 2,
                bundleSequence: 1,
                status: 'PASSED',
                summary: 'Repository ready after stale recovery',
                checks: [
                    {
                        code: 'LOCAL_REPOSITORY_READY',
                        status: 'PASSED',
                        message: 'Repository ready after stale recovery',
                    },
                ],
            },
            {
                batchId: 'client:preflight:attempt_2:preflight_retry_replay_1',
                source: 'runtime-client',
                eventMapper: mapper,
            }
        )

        const deliveryReadyResult = await publisher.publishDeliveryReady({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            summary: 'Retry delivery ready after stale recovery',
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            occurredAt: new Date('2026-04-20T15:33:00.000Z'),
        })

        const completionJudgedResult = await publisher.publishCompletionJudged({
            runId: 'run_1',
            attemptId: 'attempt_2',
            attemptNo: 2,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            attemptStatus: 'COMPLETED',
            summary: 'Retry delivered successfully after stale recovery',
            occurredAt: new Date('2026-04-20T15:34:00.000Z'),
        })

        expect(retryDispatchResult).toEqual({
            batchRecordId: 'batch_1',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(pickupResult).toEqual({
            batchRecordId: 'batch_2',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(preflightResult).toEqual({
            batchRecordId: 'batch_3',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(deliveryReadyResult).toEqual({
            batchRecordId: 'batch_4',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(completionJudgedResult).toEqual({
            batchRecordId: 'batch_5',
            created: true,
            noop: false,
            replayed: true,
        })

        expect(state.preflightChecks).toEqual([
            {
                runId: 'run_1',
                attemptId: 'attempt_2',
                type: 'LOCAL_REPOSITORY_READY',
                title: 'LOCAL_REPOSITORY_READY',
                message: 'Repository ready after stale recovery',
                status: 'PASSED',
                severity: 'INFO',
            },
        ])
        expect(state.attempt).toEqual(
            expect.objectContaining({
                id: 'attempt_2',
                attemptNo: 2,
                status: 'COMPLETED',
                leaseStatus: 'LEASED',
                startedAt: new Date('2026-04-20T15:31:00.000Z'),
                completedAt: new Date('2026-04-20T15:34:00.000Z'),
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'COMPLETED',
                currentStage: 'COMPLETED',
                currentAttemptId: 'attempt_2',
                currentAttemptNo: 2,
                blockerCode: null,
                blockerSummary: null,
                summary: 'Retry delivered successfully after stale recovery',
                latestCompletionDecision: 'DONE',
                latestOutcomeStatus: 'COMPLETED',
                finishedAt: new Date('2026-04-20T15:34:00.000Z'),
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'COMPLETED',
                executionBlockerCode: null,
                executionSummary: 'Retry delivered successfully after stale recovery',
                latestOutcomeStatus: 'COMPLETED',
            })
        )
        expect(state.runEventBatches).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: 'batch_1',
                    batchId: 'srv:run-dispatched:attempt_2:2',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_2',
                    batchId: 'srv:pickup:attempt_2:2',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_3',
                    batchId: 'client:preflight:attempt_2:preflight_retry_replay_1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_4',
                    batchId: 'srv:delivery-ready:attempt_2',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_5',
                    batchId: 'srv:completion-judged:attempt_2',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
            ])
        )
    })
})
