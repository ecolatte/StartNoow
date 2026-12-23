import type {
    LocalRuntimeWorkerStatus,
    WorkerPolicyResponse,
} from '@/lib/ai/runtime/payload-schemas'
import type { StartNoowRuntimeWorkerControlClientLike } from './types'

const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000

export interface LocalWorkerPresenceTarget {
    runId?: string | null
    attemptId?: string | null
}

export interface LocalWorkerPresenceCycleResult {
    kind: 'executed' | 'idle' | 'target_not_ready' | 'ambiguous'
    target?: {
        runId: string
        attemptId: string
    }
}

export interface LocalWorkerPresenceControllerOptions {
    workspaceId: string
    pickupSource?: string
    heartbeatIntervalMs?: number
    onReportError?: (error: unknown) => void
    onPolicyUpdated?: (policy: WorkerPolicyResponse) => void
}

type WorkerPresenceState = {
    status: LocalRuntimeWorkerStatus
    summary: string | null
    runId: string | null
    attemptId: string | null
}

function normalizeSummary(value: string | null | undefined): string | null {
    const normalized = value?.trim()
    return normalized ? normalized : null
}

function normalizeTarget(target?: LocalWorkerPresenceTarget | null): {
    runId: string | null
    attemptId: string | null
} {
    return {
        runId: target?.runId?.trim() || null,
        attemptId: target?.attemptId?.trim() || null,
    }
}

function toErrorSummary(error: unknown): string {
    if (error instanceof Error && error.message.trim().length > 0) {
        return `Worker error: ${error.message.trim()}`
    }

    const message = String(error ?? '').trim()
    return message ? `Worker error: ${message}` : 'Worker error: unknown failure'
}

function createState(
    status: LocalRuntimeWorkerStatus,
    input?: {
        summary?: string | null
        target?: LocalWorkerPresenceTarget | null
    }
): WorkerPresenceState {
    const target = normalizeTarget(input?.target)

    return {
        status,
        summary: normalizeSummary(input?.summary),
        runId: target.runId,
        attemptId: target.attemptId,
    }
}

export class LocalWorkerPresenceController {
    private heartbeatIntervalMs: number
    private heartbeatTimer: NodeJS.Timeout | null = null
    private publishQueue: Promise<void> = Promise.resolve()
    private lastState = createState('STARTING')
    private stopped = false
    private workerId: string | null = null
    private policyRevision: number | null = null
    private lastKnownPolicy: WorkerPolicyResponse | null = null

    constructor(
        private readonly client: StartNoowRuntimeWorkerControlClientLike,
        private readonly options: LocalWorkerPresenceControllerOptions
    ) {
        this.heartbeatIntervalMs = Math.max(5_000, options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS)
    }

    async start(summary = 'Worker starting.'): Promise<void> {
        this.stopped = false
        await this.publish(createState('STARTING', { summary }))
        this.ensureHeartbeatLoop()
    }

    async markIdle(summary?: string | null): Promise<void> {
        await this.publish(createState('IDLE', { summary }))
    }

    async markBusy(target: LocalWorkerPresenceTarget, summary?: string | null): Promise<void> {
        await this.publish(createState('BUSY', { summary, target }))
    }

    async applyCycleResult(
        result: LocalWorkerPresenceCycleResult,
        summary?: string | null
    ): Promise<void> {
        if (result.kind === 'executed') {
            await this.publish(createState('IDLE', { summary }))
            return
        }

        await this.publish(createState('IDLE', { summary }))
    }

    async markError(
        error: unknown,
        input?: {
            summary?: string | null
            target?: LocalWorkerPresenceTarget | null
        }
    ): Promise<void> {
        const fallbackTarget = input?.target ?? {
            runId: this.lastState.runId,
            attemptId: this.lastState.attemptId,
        }

        await this.publish(createState('ERROR', {
            summary: input?.summary ?? toErrorSummary(error),
            target: fallbackTarget,
        }))
    }

    async stop(summary = 'Worker stopped.'): Promise<void> {
        this.stopped = true
        this.disposeHeartbeatLoop()
        await this.publish(createState('STOPPED', { summary }))
    }

    private ensureHeartbeatLoop(): void {
        if (this.heartbeatTimer) {
            return
        }

        this.heartbeatTimer = setInterval(() => {
            if (this.stopped) {
                return
            }

            void this.publish(this.lastState, { reuseState: true })
        }, this.heartbeatIntervalMs)
        this.heartbeatTimer.unref?.()
    }

    private disposeHeartbeatLoop(): void {
        if (!this.heartbeatTimer) {
            return
        }

        clearInterval(this.heartbeatTimer)
        this.heartbeatTimer = null
    }

    private resetHeartbeatLoop(): void {
        this.disposeHeartbeatLoop()
        if (!this.stopped) {
            this.ensureHeartbeatLoop()
        }
    }

    private maybeUpdateHeartbeatInterval(nextIntervalMs: number | null | undefined): void {
        if (!nextIntervalMs) {
            return
        }

        const normalized = Math.max(5_000, nextIntervalMs)
        if (normalized === this.heartbeatIntervalMs) {
            return
        }

        this.heartbeatIntervalMs = normalized
        this.resetHeartbeatLoop()
    }

    private async refreshPolicyIfNeeded(
        workerId: string,
        policyRevision: number | null | undefined
    ): Promise<void> {
        if (!policyRevision) {
            return
        }

        if (this.lastKnownPolicy?.policyRevision === policyRevision) {
            return
        }

        const policy = await this.client.getWorkerPolicy({ workerId })
        this.policyRevision = policy.policyRevision
        this.lastKnownPolicy = policy
        this.options.onPolicyUpdated?.(policy)
    }

    private async sendWorkerSignal(state: WorkerPresenceState): Promise<void> {
        if (!this.workerId) {
            const response = await this.client.registerWorker({
                workspaceId: this.options.workspaceId,
                pickupSource: this.options.pickupSource,
                status: state.status,
                summary: state.summary,
            })

            this.workerId = response.workerId
            this.policyRevision = response.policyRevision
            this.maybeUpdateHeartbeatInterval(response.heartbeatIntervalMs)
            await this.refreshPolicyIfNeeded(response.workerId, response.policyRevision)
            return
        }

        const response = await this.client.heartbeatWorker({
            workerId: this.workerId,
            pickupSource: this.options.pickupSource,
            status: state.status,
            summary: state.summary,
            runId: state.runId,
            attemptId: state.attemptId,
        })

        this.policyRevision = response.policyRevision
        this.maybeUpdateHeartbeatInterval(response.nextHeartbeatAfterMs)
        await this.refreshPolicyIfNeeded(this.workerId, response.policyRevision)
    }

    private async publish(
        state: WorkerPresenceState,
        options: {
            reuseState?: boolean
        } = {}
    ): Promise<void> {
        if (!options.reuseState) {
            this.lastState = state
        }

        this.publishQueue = this.publishQueue.then(async () => {
            try {
                await this.sendWorkerSignal(state)
            } catch (error) {
                this.options.onReportError?.(error)
            }
        })

        await this.publishQueue
    }
}
