import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assertAttemptFactWriteAllowed } from '../runtime-access'
import { CanonicalRuntimeEventMapper, toRunEventBatchInputEvents } from '../event-mapper'
import { PrismaPreflightService } from '../prisma-preflight-service'
import { PrismaRunEventBatchSink } from '../prisma-run-event-batch-sink'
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
    leaseStatus: string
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

function createRuntimeReplayHarness() {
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
            status: 'LEASED',
            leaseStatus: 'LEASED',
            startedAt: null as Date | null,
            completedAt: null as Date | null,
            failedAt: null as Date | null,
            canceledAt: null as Date | null,
            abandonedAt: null as Date | null,
            errorMessage: null as string | null,
            executionThreadId: 'thread_1',
        } satisfies InMemoryAttempt,
        agentRun: {
            id: 'run_1',
            taskId: 'task_1',
            status: 'ACTIVE',
            currentStage: 'PICKUP',
            currentAttemptId: 'attempt_1',
            currentAttemptNo: 1,
            blockerCode: null as string | null,
            blockerSummary: null as string | null,
            summary: null as string | null,
            startedAt: null as Date | null,
            finishedAt: null as Date | null,
            failedAt: null as Date | null,
            canceledAt: null as Date | null,
            latestCompletionDecision: null as string | null,
            latestOutcomeStatus: null as string | null,
        } satisfies InMemoryAgentRun,
        task: {
            id: 'task_1',
            status: 'IN_PROGRESS',
            executionState: 'PICKED_UP',
            executionBlockerCode: null as string | null,
            executionSummary: null as string | null,
            latestOutcomeStatus: null as string | null,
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
            if (args?.where?.attemptId_batchId) {
                const { attemptId, batchId } = args.where.attemptId_batchId
                return state.runEventBatches.find(batch => (
                    batch.attemptId === attemptId && batch.batchId === batchId
                )) ?? null
            }

            if (args?.where?.id) {
                const batch = state.runEventBatches.find(candidate => candidate.id === args.where.id)
                if (!batch) {
                    return null
                }

                if (args?.include?.attempt?.include?.run) {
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

            Object.assign(batch, args.data)
            return batch
        }),
    }

    const runAttempt = {
        update: vi.fn(async (args: AttemptUpdateArgs) => {
            if (args.where.id !== state.attempt.id) {
                throw new Error(`missing attempt ${args.where.id}`)
            }

            Object.assign(state.attempt, args.data)
            return { ...state.attempt }
        }),
    }

    const agentRun = {
        update: vi.fn(async (args: AgentRunUpdateArgs) => {
            if (args.where.id !== state.agentRun.id) {
                throw new Error(`missing run ${args.where.id}`)
            }

            Object.assign(state.agentRun, args.data)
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

            Object.assign(state.task, args.data)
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

describe('runtime blocked replay slice', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-20T14:40:00.000Z'))
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('replays blocked preflight and blocker batches into attempt/run/task state through the real sink and projector chain', async () => {
        const { db, state } = createRuntimeReplayHarness()
        const mapper = new CanonicalRuntimeEventMapper({
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            defaultSource: 'runtime-client',
        })

        const preflightService = new PrismaPreflightService(db as never)
        const batchSink = new PrismaRunEventBatchSink(db as never)

        const preflightResult = await preflightService.accept(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'LEASED',
            },
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                attemptNo: 1,
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                status: 'BLOCKED',
                checks: [
                    {
                        code: 'MISSING_GIT_CREDENTIAL',
                        status: 'BLOCKED',
                        message: 'Git credential is missing for push',
                    },
                ],
            },
            {
                batchId: 'client:preflight:attempt_1:preflight_blocked_replay_1',
                source: 'runtime-client',
                eventMapper: mapper,
            }
        )

        const blockerEvents = toRunEventBatchInputEvents(
            await mapper.fromBlocker({
                runId: 'run_1',
                attemptId: 'attempt_1',
                pickupLeaseVersion: 1,
                bundleSequence: 1,
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                summary: 'Git credential still missing after manual verification',
                details: {
                    missingScope: 'repo',
                    nextAction: 'configure git credential',
                },
            })
        )

        const blockerResult = await batchSink.persist({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'client:blocker:attempt_1:blocker_replay_1',
            source: 'runtime-client',
            events: blockerEvents,
        })

        const blockerReplayNoop = await batchSink.persist({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'client:blocker:attempt_1:blocker_replay_1',
            source: 'runtime-client',
            events: blockerEvents,
        })

        expect(preflightResult).toEqual({
            batchRecordId: 'batch_1',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(blockerResult).toEqual({
            batchRecordId: 'batch_2',
            created: true,
            noop: false,
            replayed: true,
        })
        expect(blockerReplayNoop).toEqual({
            batchRecordId: 'batch_2',
            created: false,
            noop: true,
            replayed: false,
        })

        expect(state.preflightChecks).toEqual([
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                type: 'MISSING_GIT_CREDENTIAL',
                title: '缺少 Git 凭证',
                message: 'Git credential is missing for push',
                status: 'BLOCKED',
                severity: 'ERROR',
                requirementPayload: {
                    blockerCode: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    description: 'Git credential is missing for push',
                    recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                    severity: 'ERROR',
                },
            },
        ])

        expect(state.attempt).toEqual(
            expect.objectContaining({
                status: 'BLOCKED',
                leaseStatus: 'LEASED',
                errorMessage: 'Git credential is missing for push',
            })
        )
        expect(state.agentRun).toEqual(
            expect.objectContaining({
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptId: 'attempt_1',
                currentAttemptNo: 1,
                blockerCode: 'MISSING_GIT_CREDENTIAL',
                blockerSummary: 'Git credential still missing after manual verification',
                summary: 'Git credential still missing after manual verification',
            })
        )
        expect(state.task).toEqual(
            expect.objectContaining({
                status: 'IN_PROGRESS',
                executionState: 'BLOCKED',
                executionBlockerCode: 'MISSING_GIT_CREDENTIAL',
                executionSummary: 'Git credential still missing after manual verification',
            })
        )
        expect(state.runEventBatches).toHaveLength(2)
        expect(state.runEventBatches).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    id: 'batch_1',
                    batchId: 'client:preflight:attempt_1:preflight_blocked_replay_1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
                expect.objectContaining({
                    id: 'batch_2',
                    batchId: 'client:blocker:attempt_1:blocker_replay_1',
                    projectorVersion: RUNTIME_EVENT_BATCH_PROJECTOR_VERSION,
                    projectedAt: expect.any(Date),
                }),
            ])
        )

        expect(() =>
            assertAttemptFactWriteAllowed(
                {
                    status: state.attempt.status,
                    leaseStatus: state.attempt.leaseStatus,
                },
                ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
            )
        ).toThrow('当前 attempt 不处于可写入状态')
    })
})
