import { prisma } from '@/lib/prisma'
import type { LeaseManager } from '../lease-manager'
import { RuntimeRouteError } from '../runtime-errors'
import { buildPickupLeaseFromAttempt, type RuntimeDbClient } from '../runtime-access'
import type { PickupLease, RunAttemptRef } from '../types'
import { getPickupLeaseExpiry } from './constants'

export class PrismaLeaseManager implements LeaseManager {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async issue(attempt: RunAttemptRef, clientId: string, clientVersion?: string): Promise<PickupLease> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        const now = new Date()
        const nextPickupLeaseVersion =
            persistedAttempt.leaseStatus === 'LEASED' && persistedAttempt.pickupClientId === clientId
                ? persistedAttempt.pickupLeaseVersion ?? 1
                : (persistedAttempt.pickupLeaseVersion ?? 0) + 1

        const updatedAttempt = await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                leaseStatus: 'LEASED',
                pickupLeaseVersion: nextPickupLeaseVersion,
                leaseAcquiredAt: persistedAttempt.leaseAcquiredAt ?? now,
                leaseExpiresAt: getPickupLeaseExpiry(now),
                lastHeartbeatAt: now,
                pickupClientId: clientId,
                pickupClientVersion: clientVersion ?? persistedAttempt.pickupClientVersion,
                bundleSequence: Math.max(persistedAttempt.bundleSequence ?? 0, 1),
            },
        })

        return buildPickupLeaseFromAttempt(updatedAttempt)
    }

    async renew(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<PickupLease> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        if ((persistedAttempt.pickupLeaseVersion ?? 0) !== pickupLeaseVersion) {
            throw new RuntimeRouteError(409, '续租请求使用了过期的 pickup lease version')
        }

        const now = new Date()
        const updatedAttempt = await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                leaseStatus: 'LEASED',
                pickupLeaseVersion: (persistedAttempt.pickupLeaseVersion ?? 0) + 1,
                leaseExpiresAt: getPickupLeaseExpiry(now),
                lastHeartbeatAt: now,
            },
        })

        return buildPickupLeaseFromAttempt(updatedAttempt)
    }

    async release(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        if ((persistedAttempt.pickupLeaseVersion ?? 0) !== pickupLeaseVersion) {
            throw new RuntimeRouteError(409, '释放请求使用了过期的 pickup lease version')
        }

        const now = new Date()
        await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                leaseStatus: 'RELEASED',
                pickupLeaseVersion: (persistedAttempt.pickupLeaseVersion ?? 0) + 1,
                leaseExpiresAt: now,
                lastHeartbeatAt: now,
                bundleSequence: (persistedAttempt.bundleSequence ?? 0) + 1,
                pickupClientId: null,
                pickupClientVersion: null,
            },
        })
    }

    async reclaim(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        if ((persistedAttempt.pickupLeaseVersion ?? 0) !== pickupLeaseVersion) {
            throw new RuntimeRouteError(409, 'reclaim 请求使用了过期的 pickup lease version')
        }

        const now = new Date()
        await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                leaseStatus: 'RECLAIMED',
                pickupLeaseVersion: (persistedAttempt.pickupLeaseVersion ?? 0) + 1,
                leaseExpiresAt: now,
                lastHeartbeatAt: now,
                bundleSequence: (persistedAttempt.bundleSequence ?? 0) + 1,
                pickupClientId: null,
                pickupClientVersion: null,
            },
        })
    }

    async expire(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void> {
        const persistedAttempt = await this.db.runAttempt.findUnique({
            where: { id: attempt.id },
        })

        if (!persistedAttempt) {
            throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
        }

        if ((persistedAttempt.pickupLeaseVersion ?? 0) !== pickupLeaseVersion) {
            throw new RuntimeRouteError(409, 'expire 请求使用了过期的 pickup lease version')
        }

        const now = new Date()
        await this.db.runAttempt.update({
            where: { id: attempt.id },
            data: {
                leaseStatus: 'EXPIRED',
                pickupLeaseVersion: (persistedAttempt.pickupLeaseVersion ?? 0) + 1,
                leaseExpiresAt: now,
                lastHeartbeatAt: now,
                bundleSequence: (persistedAttempt.bundleSequence ?? 0) + 1,
                pickupClientId: null,
                pickupClientVersion: null,
            },
        })
    }
}
