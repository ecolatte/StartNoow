import { describe, expect, it, vi } from 'vitest'
import { CanonicalRuntimeEventMapper } from '../event-mapper'
import { PrismaPreflightService } from '../prisma-preflight-service'

describe('PrismaPreflightService', () => {
    it('persists a preflight batch and replaces structured checks when replay is not noop', async () => {
        const batchPersist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
        const deleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const createMany = vi.fn().mockResolvedValue({ count: 2 })
        const service = new PrismaPreflightService({
            $transaction: vi.fn().mockImplementation(async callback => callback({
                runPreflightCheck: {
                    deleteMany,
                    createMany,
                },
            })),
        } as never)

        const originalPersist = service['accept'].bind(service)
        vi.spyOn(
            await import('../prisma-run-event-batch-sink'),
            'PrismaRunEventBatchSink'
        ).mockImplementation(class {
            persist = batchPersist
        } as never)

        const result = await originalPersist(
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
                bundleSequence: 2,
                status: 'BLOCKED',
                checks: [
                    {
                        code: 'MISSING_GIT_CREDENTIAL',
                        status: 'BLOCKED',
                        message: 'Missing git credential',
                    },
                ],
            },
            {
                batchId: 'client:preflight:attempt_1:preflight_1',
                source: 'runtime-client',
                eventMapper: new CanonicalRuntimeEventMapper({
                    executionThreadId: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    defaultSource: 'runtime-client',
                }),
            }
        )

        expect(batchPersist).toHaveBeenCalledWith(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:preflight:attempt_1:preflight_1',
                source: 'runtime-client',
                events: expect.arrayContaining([
                    expect.objectContaining({
                        type: 'PREFLIGHT_REPORTED',
                    }),
                    expect.objectContaining({
                        type: 'BLOCKER_REPORTED',
                    }),
                ]),
            })
        )
        expect(deleteMany).toHaveBeenCalledWith({
            where: {
                attemptId: 'attempt_1',
            },
        })
        expect(createMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    message: 'Missing git credential',
                    status: 'BLOCKED',
                    severity: 'ERROR',
                    requirementPayload: {
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        title: '缺少 Git 凭证',
                        description: 'Missing git credential',
                        recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                        severity: 'ERROR',
                    },
                },
            ],
        })
        expect(result).toEqual({
            batchRecordId: 'batch_preflight',
            created: true,
            noop: false,
            replayed: true,
        })
    })

    it('keeps stored checks untouched when the preflight batch is a noop', async () => {
        const batchPersist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_preflight',
            created: false,
            noop: true,
            replayed: false,
        })
        const deleteMany = vi.fn()
        const createMany = vi.fn()
        const service = new PrismaPreflightService({
            $transaction: vi.fn().mockImplementation(async callback => callback({
                runPreflightCheck: {
                    deleteMany,
                    createMany,
                },
            })),
        } as never)

        vi.spyOn(
            await import('../prisma-run-event-batch-sink'),
            'PrismaRunEventBatchSink'
        ).mockImplementation(class {
            persist = batchPersist
        } as never)

        const result = await service.accept(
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
                bundleSequence: 2,
                status: 'PASSED',
                checks: [],
            },
            {
                eventMapper: new CanonicalRuntimeEventMapper({
                    executionThreadId: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    defaultSource: 'runtime-client',
                }),
            },
        )

        expect(deleteMany).not.toHaveBeenCalled()
        expect(createMany).not.toHaveBeenCalled()
        expect(result.noop).toBe(true)
        expect(result.replayed).toBe(false)
    })
})
