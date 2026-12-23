import { PickupLease, RunAttemptRef } from './types'

export interface LeaseManager {
    issue(attempt: RunAttemptRef, clientId: string, clientVersion?: string): Promise<PickupLease>
    renew(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<PickupLease>
    release(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void>
    reclaim(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void>
    expire(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void>
}
