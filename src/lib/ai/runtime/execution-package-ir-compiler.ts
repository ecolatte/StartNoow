import {
    buildExecutionReadyTaskPacketUserInstruction,
    extractExecutionReadyTaskPacketBrief,
    resolveExecutionGoalFromTaskPacket,
} from './execution-ready-task-packet-brief'
import type { ExecutionIntent, ExecutionPackageIR, InteractionMode } from './execution-package-ir'
import type { CapabilityBundle, RunBundle } from './types'

export interface ExecutionPackageIrCompilerInput {
    bundle: RunBundle
}

export interface ExecutionPackageIrCompiler {
    compile(input: ExecutionPackageIrCompilerInput): Promise<ExecutionPackageIR>
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0
        ? value.trim()
        : null
}

function mergeUserInstruction(
    primary?: string | null,
    secondary?: string | null
): string | null {
    const parts = [primary, secondary]
        .map(value => asString(value))
        .filter((value): value is string => Boolean(value))

    if (parts.length === 0) {
        return null
    }

    return Array.from(new Set(parts)).join('\n\n')
}

function normalizeIntent(value: string | null | undefined): ExecutionIntent | null {
    switch (value) {
        case 'implement':
        case 'inspect':
        case 'verify':
        case 'refactor':
        case 'explain':
        case 'recover':
        case 'unblock':
            return value
        default:
            return null
    }
}

function normalizeInteractionMode(value: string | null | undefined): InteractionMode | null {
    switch (value) {
        case 'fully_headless':
        case 'question_first':
        case 'approval_before_write':
        case 'approval_before_external_call':
        case 'user_checkpoint_required':
            return value
        default:
            return null
    }
}

function inferExecutionIntent(bundle: RunBundle): ExecutionIntent {
    const contextPayload = bundle.envelope.contextPayload ?? null
    const explicitIntent = normalizeIntent(
        asString(contextPayload?.executionIntent)
        ?? asString(asRecord(contextPayload?.executionReadyTaskPacket)?.executionIntent)
    )

    if (explicitIntent) {
        return explicitIntent
    }

    const signal = [
        bundle.envelope.triggerType,
        bundle.envelope.reason,
        bundle.envelope.goal,
        bundle.envelope.userInstruction,
    ]
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .join(' ')
        .toLowerCase()

    if (bundle.envelope.triggerType === 'TASK_RETRY' || bundle.envelope.triggerType === 'SYSTEM_RECOVERY') {
        return 'recover'
    }

    if (signal.includes('unblock') || signal.includes('blocked')) {
        return 'unblock'
    }

    if (
        signal.includes('recover')
        || signal.includes('retry')
        || signal.includes('restart')
        || signal.includes('resume')
    ) {
        return 'recover'
    }

    if (signal.includes('verify') || signal.includes('test') || signal.includes('validate')) {
        return 'verify'
    }

    if (signal.includes('refactor')) {
        return 'refactor'
    }

    if (
        signal.includes('inspect')
        || signal.includes('review')
        || signal.includes('analyze')
        || signal.includes('analyse')
        || signal.includes('investigate')
    ) {
        return 'inspect'
    }

    if (signal.includes('explain') || signal.includes('document')) {
        return 'explain'
    }

    return 'implement'
}

function inferInteractionMode(
    permissionPreset?: string | null,
    capabilityBundle?: CapabilityBundle | null,
    explicitMode?: string | null
): InteractionMode {
    const normalizedExplicitMode = normalizeInteractionMode(explicitMode)
    if (normalizedExplicitMode) {
        return normalizedExplicitMode
    }

    if (permissionPreset === 'ALL_OPEN') {
        return 'fully_headless'
    }

    if (permissionPreset === 'CONSERVATIVE') {
        return 'approval_before_write'
    }

    if (capabilityBundle && capabilityBundle.networkProfiles.length === 0) {
        return 'approval_before_external_call'
    }

    return 'question_first'
}

function toTargetDriver(bundle: RunBundle): ExecutionPackageIR['targetDriver'] {
    switch (bundle.envelope.localCodingDriver) {
        case 'CLAUDE_CODE':
        case 'CODEX':
            return bundle.envelope.localCodingDriver
        default:
            return 'GENERIC'
    }
}

function toTargetKind(bundle: RunBundle): ExecutionPackageIR['targetKind'] {
    switch (bundle.envelope.adapterType) {
        case 'LOCAL_CODING':
            return 'LOCAL_CODING'
        default:
            return 'GENERIC_AGENT'
    }
}

function extractMemorySnapshot(contextPayload?: JsonRecord | null): JsonRecord | null {
    const memory = asRecord(contextPayload?.runtimeMemory) ?? asRecord(contextPayload?.memory)
    return memory ?? null
}

function extractSessionSnapshot(contextPayload?: JsonRecord | null): JsonRecord | null {
    const session = asRecord(contextPayload?.runtimeSession) ?? asRecord(contextPayload?.session)
    return session ?? null
}

function inferRiskLevel(capabilityBundle?: CapabilityBundle | null): string | null {
    if (!capabilityBundle) {
        return null
    }

    if (capabilityBundle.allowRemotePush) {
        return 'high'
    }

    if (capabilityBundle.runTestCommands || capabilityBundle.installDependencies) {
        return 'medium'
    }

    return 'low'
}

export class DefaultExecutionPackageIrCompiler implements ExecutionPackageIrCompiler {
    async compile(input: ExecutionPackageIrCompilerInput): Promise<ExecutionPackageIR> {
        const { bundle } = input
        const contextPayload = bundle.envelope.contextPayload ?? null
        const packetBrief = extractExecutionReadyTaskPacketBrief(contextPayload)
        const packetUserInstruction = buildExecutionReadyTaskPacketUserInstruction(packetBrief)
        const sessionSnapshot = extractSessionSnapshot(contextPayload)

        return {
            irVersion: bundle.contractVersion,
            targetDriver: toTargetDriver(bundle),
            targetKind: toTargetKind(bundle),
            identity: {
                workspaceId: bundle.envelope.workspaceId,
                projectId: bundle.envelope.projectId ?? null,
                taskId: bundle.envelope.taskId,
                executionThreadId: bundle.envelope.executionThreadId,
                runId: bundle.runId,
                attemptId: bundle.attemptId,
                attemptNo: bundle.attemptNo,
                employeeId: bundle.envelope.employeeId,
            },
            execution: {
                goal: resolveExecutionGoalFromTaskPacket(packetBrief, bundle.envelope.goal),
                userInstruction: mergeUserInstruction(bundle.envelope.userInstruction, packetUserInstruction),
                reason: bundle.envelope.reason,
                executionIntent: inferExecutionIntent(bundle),
                interactionMode: inferInteractionMode(
                    bundle.envelope.permissionPreset,
                    bundle.envelope.capabilityBundle,
                    asString(contextPayload?.interactionMode)
                ),
            },
            context: {
                summary: bundle.envelope.contextSummary,
                payload: contextPayload,
                version: bundle.envelope.contextVersion,
                memory: extractMemorySnapshot(contextPayload),
                taskPacketBrief: packetBrief,
            },
            rules: {
                instructions: bundle.envelope.instructionSnapshot,
                projectRules: bundle.envelope.projectRulesSnapshot,
                hooks: bundle.envelope.runtimeHooksSnapshot,
                skills: bundle.envelope.skillSnapshot,
                subagents: bundle.envelope.parallelismPolicy,
            },
            governance: {
                permissionPreset: bundle.envelope.permissionPreset,
                capabilityBundle: bundle.envelope.capabilityBundle,
                approvalCheckpointPolicy: asRecord(contextPayload?.approvalCheckpointPolicy),
                riskLevel: inferRiskLevel(bundle.envelope.capabilityBundle),
            },
            delivery: {
                completionPolicy: bundle.envelope.completionPolicySnapshot,
                summaryPolicy: bundle.envelope.summaryPolicySnapshot,
                artifactPolicy: bundle.envelope.artifactPolicySnapshot,
                verificationPolicy: bundle.envelope.preflightRequirementsSnapshot,
            },
            session: {
                logicalSessionId: asString(sessionSnapshot?.logicalSessionId),
                providerSessionId: asString(sessionSnapshot?.providerSessionId),
                resumeToken: asString(sessionSnapshot?.resumeToken),
                compactionPolicy: asRecord(contextPayload?.compactionPolicy),
            },
            transport: {
                pickupLeaseVersion: bundle.pickupLeaseVersion,
                bundleSequence: bundle.bundleSequence,
                expiresAt: bundle.expiresAt?.toISOString() ?? null,
                eventIngestPolicy: bundle.eventIngestPolicy,
                artifactUploadPolicy: bundle.artifactUploadPolicy,
                completionSubmissionPolicy: bundle.completionSubmissionPolicy,
            },
        }
    }
}
