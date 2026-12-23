import { RUNTIME_CONTRACT_VERSION } from './dispatch/constants'
import type { PlatformDirectExecutionFactRelayPort } from './platform-direct-execution-fact-relay'
import type {
    PlatformDirectExecutionHostHandlers,
    PlatformDirectHostStartResponse,
} from './platform-direct-execution-host'
import type { RuntimeAdapter } from './runtime-adapter'
import type { ToolRuntime } from './tool-runtime'
import type { RunAttemptRef, RunBundle, RunEnvelope } from './types'

export interface PlatformDirectExecutionRuntimeExecutorStartInput {
    envelope: RunEnvelope
    bundle: RunBundle
}

export interface PlatformDirectExecutionRuntimeExecutor {
    start: (
        input: PlatformDirectExecutionRuntimeExecutorStartInput
    ) => Promise<PlatformDirectHostStartResponse | void> | PlatformDirectHostStartResponse | void
    cancel?: (attempt: RunAttemptRef) => Promise<void> | void
}

function assertPlatformDirectEnvelope(envelope: RunEnvelope) {
    if (envelope.dispatchMode !== 'PLATFORM_DIRECT') {
        throw new Error('PlatformDirectExecutionRuntimeBridge only supports PLATFORM_DIRECT envelopes')
    }

    if (envelope.hostType !== 'PLATFORM_HOST') {
        throw new Error('PlatformDirectExecutionRuntimeBridge only supports PLATFORM_HOST envelopes')
    }
}

export function materializePlatformDirectBundle(envelope: RunEnvelope): RunBundle {
    const issuedAt = envelope.compiledAt ?? envelope.createdAt ?? new Date()

    return {
        bundleId: `${envelope.attemptId}:direct:0`,
        runId: envelope.runId,
        attemptId: envelope.attemptId,
        attemptNo: envelope.attemptNo,
        contractVersion: RUNTIME_CONTRACT_VERSION,
        issuedAt,
        expiresAt: null,
        idempotencyKey: envelope.idempotencyKey,
        bundleSequence: 0,
        pickupLeaseVersion: 0,
        envelope,
        serverCapabilities: {
            supportsEventBatching: true,
            supportsStructuredArtifacts: true,
            platformDirect: true,
        },
        contextDelivery: {
            mode: 'platform-direct-inline',
        },
        skillMaterialization: {
            mode: 'platform-direct-runtime',
        },
        eventIngestPolicy: {
            requiresPickupLeaseVersion: false,
            requiresBundleSequence: false,
        },
        artifactUploadPolicy: {
            acceptsInlineContent: true,
            acceptsUriReferences: true,
        },
        completionSubmissionPolicy: {
            requiresDecisionAndOutcome: true,
        },
    }
}

export class PlatformDirectExecutionRuntimeBridge implements PlatformDirectExecutionHostHandlers {
    constructor(
        private readonly runtimeAdapter: RuntimeAdapter,
        private readonly toolRuntime: ToolRuntime,
        private readonly executor: PlatformDirectExecutionRuntimeExecutor,
        private readonly factRelay: PlatformDirectExecutionFactRelayPort | null = null
    ) { }

    async start(envelope: RunEnvelope): Promise<PlatformDirectHostStartResponse | void> {
        assertPlatformDirectEnvelope(envelope)

        if (this.runtimeAdapter.adapterType !== envelope.adapterType) {
            throw new Error(
                `PlatformDirectExecutionRuntimeBridge adapter mismatch: expected ${envelope.adapterType}, got ${this.runtimeAdapter.adapterType}`
            )
        }

        const bundle = materializePlatformDirectBundle(envelope)

        await this.runtimeAdapter.prepareBundle(bundle)
        await this.toolRuntime.materialize(bundle)

        const response = await this.executor.start({
            envelope,
            bundle,
        })

        if (this.factRelay) {
            await this.factRelay.relaySessionBound(envelope, response)
        }

        if (response?.rawEvents && response.rawEvents.length > 0 && this.factRelay) {
            await this.factRelay.relayRawEvents(envelope, response.rawEvents)
        }

        if (response?.completion && this.factRelay) {
            await this.factRelay.relayCompletion(envelope, response.completion)
        }

        return response
    }

    async cancel(attempt: RunAttemptRef): Promise<void> {
        await this.executor.cancel?.(attempt)
    }
}
