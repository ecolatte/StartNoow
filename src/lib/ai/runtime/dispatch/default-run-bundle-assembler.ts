import type { RunBundleAssembler, RunBundleAssemblerInput } from '../run-bundle-assembler'
import type { RunBundle } from '../types'
import { RUNTIME_CONTRACT_VERSION } from './constants'

export class DefaultRunBundleAssembler implements RunBundleAssembler {
    async assemble(input: RunBundleAssemblerInput): Promise<RunBundle> {
        const issuedAt = new Date()

        return {
            bundleId: `${input.envelope.attemptId}:bundle:${input.bundleSequence}`,
            runId: input.envelope.runId,
            attemptId: input.envelope.attemptId,
            attemptNo: input.envelope.attemptNo,
            contractVersion: RUNTIME_CONTRACT_VERSION,
            issuedAt,
            expiresAt: input.lease.leaseExpiresAt,
            idempotencyKey: input.envelope.idempotencyKey,
            bundleSequence: input.bundleSequence,
            pickupLeaseVersion: input.lease.pickupLeaseVersion,
            envelope: input.envelope,
            serverCapabilities: {
                supportsEventBatching: true,
                supportsStructuredArtifacts: true,
            },
            contextDelivery: {
                mode: 'runtime-envelope-placeholder',
            },
            skillMaterialization: {
                mode: 'deferred',
            },
            eventIngestPolicy: {
                requiresPickupLeaseVersion: true,
                requiresBundleSequence: true,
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
}
