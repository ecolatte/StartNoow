import { describe, expect, it, vi } from 'vitest'
import { PrismaLeaseManager } from '../dispatch/prisma-lease-manager'

describe('PrismaLeaseManager', () => {
    it('invalidates the write window when a lease is released', async () => {
        const runAttemptFindUnique = vi.fn().mockResolvedValue({
            id: 'attempt_1',
            pickupLeaseVersion: 3,
            bundleSequence: 7,
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const manager = new PrismaLeaseManager({
            runAttempt: {
                findUnique: runAttemptFindUnique,
                update: runAttemptUpdate,
            },
        } as never)

        await manager.release(
            {
                id: 'attempt_1',
                runId: 'run_1',
                executionThreadId: 'thread_1',
                attemptNo: 1,
                status: 'RUNNING',
            },
            3
        )

        expect(runAttemptUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'attempt_1' },
                data: expect.objectContaining({
                    leaseStatus: 'RELEASED',
                    pickupLeaseVersion: 4,
                    bundleSequence: 8,
                    pickupClientId: null,
                    pickupClientVersion: null,
                }),
            })
        )
    })

    it('invalidates the write window when a lease is reclaimed or expired', async () => {
        const runAttemptFindUnique = vi.fn().mockResolvedValue({
            id: 'attempt_2',
            pickupLeaseVersion: 5,
            bundleSequence: 9,
        })
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        const manager = new PrismaLeaseManager({
            runAttempt: {
                findUnique: runAttemptFindUnique,
                update: runAttemptUpdate,
            },
        } as never)

        await manager.reclaim(
            {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 2,
                status: 'RUNNING',
            },
            5
        )
        await manager.expire(
            {
                id: 'attempt_2',
                runId: 'run_2',
                executionThreadId: 'thread_2',
                attemptNo: 2,
                status: 'RUNNING',
            },
            5
        )

        expect(runAttemptUpdate).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
                where: { id: 'attempt_2' },
                data: expect.objectContaining({
                    leaseStatus: 'RECLAIMED',
                    pickupLeaseVersion: 6,
                    bundleSequence: 10,
                }),
            })
        )
        expect(runAttemptUpdate).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                where: { id: 'attempt_2' },
                data: expect.objectContaining({
                    leaseStatus: 'EXPIRED',
                    pickupLeaseVersion: 6,
                    bundleSequence: 10,
                }),
            })
        )
    })
})
