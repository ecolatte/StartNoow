export const RUNTIME_CONTRACT_VERSION = '2026-04-15'
export const DEFAULT_PICKUP_LEASE_LIFETIME_MS = 15 * 60 * 1000

export function getPickupLeaseExpiry(now = new Date()): Date {
    return new Date(now.getTime() + DEFAULT_PICKUP_LEASE_LIFETIME_MS)
}
