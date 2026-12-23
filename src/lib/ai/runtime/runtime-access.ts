import { Prisma, prisma } from '@/lib/prisma'
import { RuntimeRouteError } from './runtime-errors'
import type { AgentRunRef, LocalAccessTokenClaims, PickupLease, RunAttemptRef } from './types'

export type RuntimeDbClient = Prisma.TransactionClient | typeof prisma

export type AuthorizedAttemptRecord = Prisma.RunAttemptGetPayload<{
    include: {
        run: true
    }
}>

export function assertWorkspaceMatch(claims: LocalAccessTokenClaims, workspaceId: string) {
    if (claims.workspaceId !== workspaceId) {
        throw new RuntimeRouteError(403, '本地访问令牌与工作区不匹配')
    }
}

export async function loadAuthorizedAttemptRecord(
    claims: LocalAccessTokenClaims,
    runId: string,
    attemptId: string,
    db: RuntimeDbClient = prisma
): Promise<AuthorizedAttemptRecord> {
    const attempt = await db.runAttempt.findFirst({
        where: {
            id: attemptId,
            runId,
            run: {
                is: {
                    workspaceId: claims.workspaceId,
                    ...(claims.employeeId ? { employeeId: claims.employeeId } : {}),
                },
            },
        },
        include: {
            run: true,
        },
    })

    if (!attempt) {
        throw new RuntimeRouteError(404, '未找到对应的 RunAttempt')
    }

    return attempt
}

export function assertAttemptWriteWindow(
    attempt: Pick<AuthorizedAttemptRecord, 'pickupLeaseVersion' | 'bundleSequence'>,
    pickupLeaseVersion: number,
    bundleSequence: number
) {
    const currentPickupLeaseVersion = attempt.pickupLeaseVersion ?? 0
    const currentBundleSequence = attempt.bundleSequence ?? 0

    if (
        currentPickupLeaseVersion !== pickupLeaseVersion ||
        currentBundleSequence !== bundleSequence
    ) {
        throw new RuntimeRouteError(409, '当前请求使用了过期的 lease 或 bundle')
    }
}

export function assertAttemptFactWriteAllowed(
    attempt: Pick<AuthorizedAttemptRecord, 'status' | 'leaseStatus'>,
    allowedStatuses: RunAttemptRef['status'][]
) {
    if (attempt.leaseStatus !== 'LEASED') {
        throw new RuntimeRouteError(409, '当前 attempt 没有有效 lease，不能继续写入执行事实')
    }

    if (!allowedStatuses.includes(attempt.status as RunAttemptRef['status'])) {
        throw new RuntimeRouteError(409, '当前 attempt 不处于可写入状态')
    }
}

export function toRunAttemptRef(attempt: AuthorizedAttemptRecord): RunAttemptRef {
    const executionThreadId = attempt.executionThreadId ?? attempt.run.executionThreadId
    if (!executionThreadId) {
        throw new RuntimeRouteError(409, '当前 attempt 尚未绑定 execution thread')
    }

    return {
        id: attempt.id,
        runId: attempt.runId,
        executionThreadId,
        attemptNo: attempt.attemptNo,
        status: attempt.status as RunAttemptRef['status'],
    }
}

export function toAgentRunRef(
    run: Pick<AuthorizedAttemptRecord['run'], 'id' | 'executionThreadId' | 'taskId' | 'workspaceId' | 'employeeId' | 'status'>
): AgentRunRef {
    if (!run.executionThreadId) {
        throw new RuntimeRouteError(409, '当前 run 尚未绑定 execution thread')
    }

    return {
        id: run.id,
        executionThreadId: run.executionThreadId,
        taskId: run.taskId,
        workspaceId: run.workspaceId,
        employeeId: run.employeeId,
        status: run.status as AgentRunRef['status'],
    }
}

export function buildPickupLeaseFromAttempt(
    attempt: Pick<
        AuthorizedAttemptRecord,
        | 'runId'
        | 'id'
        | 'pickupLeaseVersion'
        | 'leaseStatus'
        | 'leaseAcquiredAt'
        | 'leaseExpiresAt'
        | 'lastHeartbeatAt'
        | 'pickupClientId'
        | 'pickupClientVersion'
    >
): PickupLease {
    return {
        runId: attempt.runId,
        attemptId: attempt.id,
        pickupLeaseVersion: attempt.pickupLeaseVersion ?? 0,
        leaseStatus: (attempt.leaseStatus ?? 'PENDING_PICKUP') as PickupLease['leaseStatus'],
        leaseAcquiredAt: attempt.leaseAcquiredAt,
        leaseExpiresAt: attempt.leaseExpiresAt,
        lastHeartbeatAt: attempt.lastHeartbeatAt,
        pickupClientId: attempt.pickupClientId,
        pickupClientVersion: attempt.pickupClientVersion,
    }
}
