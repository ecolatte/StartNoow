import { PickupLease, RunAttemptRef, RunBundle, RunDispatchPlan } from './types'

export interface PublishRunDispatchResult {
    attempt: RunAttemptRef
    publishedAt: Date
}

export interface RunDispatchPort {
    publish(plan: RunDispatchPlan): Promise<PublishRunDispatchResult>
    cancel(attempt: RunAttemptRef, reason?: string): Promise<void>
    issueBundle(attempt: RunAttemptRef, lease: PickupLease, envelope: RunBundle['envelope']): Promise<RunBundle>
    acquireLease(attempt: RunAttemptRef, clientId: string): Promise<PickupLease>
    renewLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<PickupLease>
    releaseLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void>
    reclaimLease(attempt: RunAttemptRef, pickupLeaseVersion: number): Promise<void>
}
