import {
    buildCompletionOutcomePairingMismatchMessage,
    isAllowedCompletionOutcomePairing,
} from '@/lib/ai/runtime/completion-decision-pairing'
import {
    CapabilityBundleSchema,
    GuardianDecisionModeSchema,
    type RunBundleResponse,
} from '@/lib/ai/runtime/payload-schemas'
import { resolveRuntimeBlockerDetails } from '@/lib/ai/runtime/runtime-blocker-catalog'
import type {
    ReportBlockerInput,
    ReportPreflightInput,
    ReportProgressInput,
    SubmitCompletionInput,
    UploadArtifactInput,
} from './schemas'
import type { StartNoowRuntimeMcpToolContext } from './types'

type ManualMcpRunBundle = RunBundleResponse & {
    envelope: RunBundleResponse['envelope'] & {
        capabilityBundle: NonNullable<RunBundleResponse['envelope']['capabilityBundle']>
        guardianDecisionMode: NonNullable<RunBundleResponse['envelope']['guardianDecisionMode']>
    }
}

function formatDeliverySummary(bundle: ManualMcpRunBundle['envelope']['capabilityBundle']): string {
    const deliveries: string[] = []

    if (bundle.allowPatchArtifactDelivery) {
        deliveries.push('patch-artifact')
    }

    if (bundle.allowLocalBranchDelivery) {
        deliveries.push('local-branch')
    }

    if (bundle.allowRemotePush) {
        deliveries.push('remote-push')
    }

    return deliveries.length > 0 ? deliveries.join(', ') : 'none'
}

function buildAttemptCacheKey(target: {
    runId: string
    attemptId: string
}): string {
    return `${target.runId}:${target.attemptId}`
}

function getManualGuardrailSummary(bundle: ManualMcpRunBundle): string {
    const capabilityBundle = bundle.envelope.capabilityBundle
    const commandProfiles = capabilityBundle.allowedCommandProfiles.join(', ') || 'none'
    const networkProfiles = capabilityBundle.networkProfiles.join(', ') || 'none'
    const delivery = formatDeliverySummary(capabilityBundle)
    const guardianDecision = bundle.envelope.guardianDecisionMode
    const driver = bundle.envelope.localCodingDriver ?? 'UNKNOWN'
    const preset = bundle.envelope.permissionPreset ?? 'INHERIT_RUNTIME_DEFAULT'

    return [
        `Driver ${driver}; guardian ${guardianDecision}; preset ${preset};`,
        `commands ${commandProfiles}; network ${networkProfiles}; delivery ${delivery}.`,
    ].join(' ')
}

function hasCanonicalLeaseGuardrails(bundle: RunBundleResponse): boolean {
    if (!bundle.eventIngestPolicy) {
        return false
    }

    return (
        bundle.eventIngestPolicy.requiresPickupLeaseVersion === true
        && bundle.eventIngestPolicy.requiresBundleSequence === true
    )
}

export function validateRunBundleForLocalExecution(bundle: RunBundleResponse): RunBundleResponse {
    if (bundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return bundle
    }

    return assertManualMcpBundleGuardrails(bundle)
}

function assertManualMcpBundleGuardrails(bundle: RunBundleResponse): ManualMcpRunBundle {
    const capabilityBundle = CapabilityBundleSchema.safeParse(bundle.envelope.capabilityBundle)
    if (!capabilityBundle.success) {
        throw new Error('Manual MCP run bundle is missing canonical capabilityBundle.')
    }

    const guardianDecisionMode = GuardianDecisionModeSchema.safeParse(bundle.envelope.guardianDecisionMode)
    if (!guardianDecisionMode.success) {
        throw new Error('Manual MCP run bundle is missing guardianDecisionMode.')
    }

    if (!hasCanonicalLeaseGuardrails(bundle)) {
        throw new Error('Manual MCP run bundle is missing canonical pickupLeaseVersion + bundleSequence guardrails.')
    }

    return {
        ...bundle,
        envelope: {
            ...bundle.envelope,
            capabilityBundle: capabilityBundle.data,
            guardianDecisionMode: guardianDecisionMode.data,
        },
    }
}

function summarizeManualGuardrails(bundle: ManualMcpRunBundle): string {
    return getManualGuardrailSummary(bundle)
}

function getCachedManualGuardrailSummary(
    context: StartNoowRuntimeMcpToolContext,
    target: {
        runId: string
        attemptId: string
    }
): string | null {
    const cachedBundle = getCachedRunBundleForAttempt(context, target)
    if (!cachedBundle || cachedBundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return null
    }

    return getManualGuardrailSummary(assertManualMcpBundleGuardrails(cachedBundle))
}

export function rememberRunBundleForAttempt(
    context: StartNoowRuntimeMcpToolContext,
    bundle: RunBundleResponse
): RunBundleResponse {
    context.state.activeBundles.set(buildAttemptCacheKey(bundle), bundle)
    return bundle
}

export function getCachedRunBundleForAttempt(
    context: StartNoowRuntimeMcpToolContext,
    target: {
        runId: string
        attemptId: string
    }
): RunBundleResponse | null {
    return context.state.activeBundles.get(buildAttemptCacheKey(target)) ?? null
}

export function assertCachedBundleWriteGuardrails(
    context: StartNoowRuntimeMcpToolContext,
    input: {
        runId: string
        attemptId: string
        pickupLeaseVersion: number
        bundleSequence: number
    },
    operationName: string
): RunBundleResponse | null {
    const cachedBundle = getCachedRunBundleForAttempt(context, input)
    if (!cachedBundle || cachedBundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return cachedBundle
    }

    if (
        cachedBundle.pickupLeaseVersion !== input.pickupLeaseVersion
        || cachedBundle.bundleSequence !== input.bundleSequence
    ) {
        throw new Error(
            `${operationName} is using stale local guardrails. Refetch get_run_bundle first. `
            + `Expected pickupLeaseVersion=${cachedBundle.pickupLeaseVersion} and bundleSequence=${cachedBundle.bundleSequence}.`
        )
    }

    return cachedBundle
}

export function validatePreflightReportInput(input: ReportPreflightInput): void {
    const blockedChecks = input.checks.filter(check => check.status === 'BLOCKED')

    if (input.status === 'BLOCKED' && blockedChecks.length === 0) {
        throw new Error('Blocked preflight must include at least one BLOCKED check.')
    }

    if (input.status === 'PASSED' && blockedChecks.length > 0) {
        throw new Error('Passed preflight cannot include BLOCKED checks.')
    }
}

export function summarizePreflightReportForLocalExecution(
    output: {
        runId: string
        attemptId: string
    },
    input: ReportPreflightInput,
    context: StartNoowRuntimeMcpToolContext
): string {
    const cachedBundle = getCachedRunBundleForAttempt(context, input)
    const guardrailSummary = cachedBundle && cachedBundle.envelope.dispatchMode === 'USER_MANUAL_MCP'
        ? summarizeManualGuardrails(assertManualMcpBundleGuardrails(cachedBundle))
        : null

    if (input.status === 'BLOCKED') {
        const blockedCheck = input.checks.find(check => check.status === 'BLOCKED')
        const blockerDetails = resolveRuntimeBlockerDetails(blockedCheck?.code, {
            message: blockedCheck?.message,
        })

        return [
            `Recorded blocked preflight for run ${output.runId} attempt ${output.attemptId}.`,
            blockerDetails
                ? `${blockerDetails.title}. Recommended next step: ${blockerDetails.recommendedAction}.`
                : null,
            guardrailSummary ? `Active guardrails remain ${guardrailSummary}` : null,
        ]
            .filter(Boolean)
            .join(' ')
    }

    return [
        `Recorded preflight for run ${output.runId} attempt ${output.attemptId}.`,
        guardrailSummary ? `Active guardrails: ${guardrailSummary}` : null,
    ]
        .filter(Boolean)
        .join(' ')
}

export function summarizeBlockerReportForLocalExecution(
    output: {
        runId: string
        attemptId: string
    },
    input: ReportBlockerInput,
    context: StartNoowRuntimeMcpToolContext
): string {
    const cachedBundle = getCachedRunBundleForAttempt(context, input)
    const blockerDetails = resolveRuntimeBlockerDetails(input.code, {
        message: input.summary,
        requirementPayload: input.details,
    })
    const guardrailSummary = cachedBundle && cachedBundle.envelope.dispatchMode === 'USER_MANUAL_MCP'
        ? summarizeManualGuardrails(assertManualMcpBundleGuardrails(cachedBundle))
        : null

    return [
        `Recorded blocker for run ${output.runId} attempt ${output.attemptId}.`,
        blockerDetails
            ? `${blockerDetails.title}. Recommended next step: ${blockerDetails.recommendedAction}.`
            : null,
        guardrailSummary ? `Active guardrails: ${guardrailSummary}` : null,
    ]
        .filter(Boolean)
        .join(' ')
}

export function summarizeProgressReportForLocalExecution(
    output: {
        runId: string
        attemptId: string
    },
    input: ReportProgressInput,
    context: StartNoowRuntimeMcpToolContext
): string {
    const guardrailSummary = getCachedManualGuardrailSummary(context, input)

    return [
        `Accepted progress batch for run ${output.runId} attempt ${output.attemptId}.`,
        `${input.events.length} event(s) accepted for batch ${input.batchId}.`,
        guardrailSummary ? `Active guardrails: ${guardrailSummary}` : null,
    ]
        .filter(Boolean)
        .join(' ')
}

export function validateArtifactUploadAgainstGuardrails(
    input: UploadArtifactInput,
    context: StartNoowRuntimeMcpToolContext
): void {
    const cachedBundle = getCachedRunBundleForAttempt(context, input)
    if (!cachedBundle || cachedBundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return
    }

    const capabilityBundle = assertManualMcpBundleGuardrails(cachedBundle).envelope.capabilityBundle

    for (const artifact of input.artifacts) {
        if (artifact.type === 'LOCAL_BRANCH' && !capabilityBundle.allowLocalBranchDelivery) {
            const details = resolveRuntimeBlockerDetails('POLICY_BLOCKED_DELIVERY')
            throw new Error(
                details
                    ? `${details.title}: ${details.recommendedAction} Current capabilityBundle does not allow LOCAL_BRANCH delivery.`
                    : 'Current capabilityBundle does not allow LOCAL_BRANCH delivery.'
            )
        }

        if (artifact.type === 'PATCH_ARTIFACT' && !capabilityBundle.allowPatchArtifactDelivery) {
            const details = resolveRuntimeBlockerDetails('POLICY_BLOCKED_DELIVERY')
            throw new Error(
                details
                    ? `${details.title}: ${details.recommendedAction} Current capabilityBundle does not allow PATCH_ARTIFACT delivery.`
                    : 'Current capabilityBundle does not allow PATCH_ARTIFACT delivery.'
            )
        }
    }
}

export function summarizeArtifactUploadForLocalExecution(
    output: {
        runId: string
        attemptId: string
    },
    input: UploadArtifactInput,
    context: StartNoowRuntimeMcpToolContext
): string {
    const guardrailSummary = getCachedManualGuardrailSummary(context, input)
    const artifactTypes = input.artifacts.map(artifact => artifact.type).join(', ')

    return [
        `Uploaded artifacts for run ${output.runId} attempt ${output.attemptId}.`,
        `Accepted artifact types: ${artifactTypes}.`,
        guardrailSummary ? `Active guardrails: ${guardrailSummary}` : null,
    ]
        .filter(Boolean)
        .join(' ')
}

export function validateCompletionSubmissionInput(input: SubmitCompletionInput): void {
    if (!isAllowedCompletionOutcomePairing(input.decision, input.outcomeStatus)) {
        throw new Error(buildCompletionOutcomePairingMismatchMessage(input.decision, input.outcomeStatus))
    }
}

export function summarizeCompletionSubmissionForLocalExecution(
    output: {
        runId: string
        attemptId: string
    },
    input: SubmitCompletionInput,
    context: StartNoowRuntimeMcpToolContext
): string {
    const guardrailSummary = getCachedManualGuardrailSummary(context, input)

    return [
        `Submitted completion for run ${output.runId} attempt ${output.attemptId}.`,
        `Decision ${input.decision}; outcome ${input.outcomeStatus}.`,
        guardrailSummary ? `Active guardrails: ${guardrailSummary}` : null,
    ]
        .filter(Boolean)
        .join(' ')
}

export function summarizeRunBundleForLocalExecution(bundle: RunBundleResponse): string {
    if (bundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        return `Fetched bundle ${bundle.bundleId} for run ${bundle.runId} attempt ${bundle.attemptNo}.`
    }

    const validated = assertManualMcpBundleGuardrails(bundle)

    return [
        `Fetched bundle ${validated.bundleId} for run ${validated.runId} attempt ${validated.attemptNo}.`,
        summarizeManualGuardrails(validated),
        `All writebacks must use pickupLeaseVersion=${validated.pickupLeaseVersion} and bundleSequence=${validated.bundleSequence}.`,
    ].join(' ')
}
