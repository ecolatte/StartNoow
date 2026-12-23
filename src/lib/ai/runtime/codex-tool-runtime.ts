import {
    CodexExecutionPackageCompiler,
    type ExecutionPackageCompiler,
} from './execution-package-compiler'
import {
    DefaultExecutionPackageIrCompiler,
    type ExecutionPackageIrCompiler,
} from './execution-package-ir-compiler'
import {
    InMemoryExecutionPackageMaterializer,
    type ExecutionPackageMaterializer,
} from './execution-package-materializer'
import type { ToolRuntime } from './tool-runtime'
import type { ToolRuntimeMaterializeResult } from './tool-runtime'
import type { CapabilityBundle, RunBundle } from './types'
import {
    extractExecutionReadyTaskPacketBrief,
    type ExecutionReadyTaskPacketBrief,
} from './execution-ready-task-packet-brief'

export interface CodexMaterializedRun {
    driver: 'CODEX'
    bundleId: string
    contractVersion: string
    target: {
        runId: string
        attemptId: string
        attemptNo: number
        workspaceId: string
        taskId: string
        executionThreadId: string
        employeeId: string
    }
    execution: {
        goal: string
        userInstruction?: string | null
        reason?: string | null
        permissionPreset?: string | null
        guardianDecisionMode?: string | null
        capabilityBundle?: CapabilityBundle | null
        guardrailSummary: string
        taskPacketBrief?: ExecutionReadyTaskPacketBrief | null
    }
    runtime: {
        runtimeProfileId: string
        runtimeProfileSnapshot: Record<string, unknown>
        connectionSnapshot?: Record<string, unknown> | null
        modelSnapshot?: Record<string, unknown> | null
        protocolSnapshot?: Record<string, unknown> | null
    }
    promptAssembly: {
        contextSummary?: string | null
        contextPayload?: Record<string, unknown> | null
        contextVersion?: string | null
        instructionSnapshot?: Record<string, unknown> | null
        projectRulesSnapshot?: Record<string, unknown> | null
        runtimeHooksSnapshot?: Record<string, unknown> | null
        skillSnapshot?: Record<string, unknown> | null
        parallelismPolicy?: Record<string, unknown> | null
        preflightRequirementsSnapshot?: Record<string, unknown> | null
        completionPolicySnapshot?: Record<string, unknown> | null
        summaryPolicySnapshot?: Record<string, unknown> | null
        artifactPolicySnapshot?: Record<string, unknown> | null
        deliveryMode?: string | null
    }
    transport: {
        pickupLeaseVersion: number
        bundleSequence: number
        expiresAt?: Date | null
        clientRequirements?: Record<string, unknown> | null
        serverCapabilities?: Record<string, unknown> | null
        contextDelivery?: Record<string, unknown> | null
        skillMaterialization?: Record<string, unknown> | null
        eventIngestPolicy?: Record<string, unknown> | null
        artifactUploadPolicy?: Record<string, unknown> | null
        completionSubmissionPolicy?: Record<string, unknown> | null
    }
}

export interface CodexToolRuntimeHandlers {
    materialize?: (input: CodexMaterializedRun, bundle: RunBundle) => Promise<void> | void
}

export interface CodexToolRuntimePipeline {
    irCompiler?: ExecutionPackageIrCompiler
    packageCompiler?: ExecutionPackageCompiler
    packageMaterializer?: ExecutionPackageMaterializer
}

function assertCodexBundle(bundle: RunBundle): RunBundle {
    if (bundle.envelope.adapterType !== 'LOCAL_CODING') {
        throw new Error('CodexToolRuntime only supports LOCAL_CODING bundles')
    }

    if (bundle.envelope.localCodingDriver !== 'CODEX') {
        throw new Error('CodexToolRuntime requires bundle.envelope.localCodingDriver = CODEX')
    }

    if (bundle.envelope.hostType !== 'USER_LOCAL_HOST') {
        throw new Error('CodexToolRuntime only supports USER_LOCAL_HOST bundles')
    }

    if (bundle.envelope.dispatchMode !== 'USER_MANUAL_MCP') {
        throw new Error('CodexToolRuntime only supports USER_MANUAL_MCP bundles')
    }

    return bundle
}

function summarizeCapabilityBundle(capabilityBundle?: CapabilityBundle | null): string {
    if (!capabilityBundle) {
        return 'Capability bundle is not present in the current run envelope.'
    }

    const deliveryModes: string[] = []
    if (capabilityBundle.allowPatchArtifactDelivery) {
        deliveryModes.push('patch-artifact')
    }
    if (capabilityBundle.allowLocalBranchDelivery) {
        deliveryModes.push('local-branch')
    }
    if (capabilityBundle.allowRemotePush) {
        deliveryModes.push('remote-push')
    }

    return [
        `commands=${capabilityBundle.allowedCommandProfiles.join(', ') || 'none'}`,
        `network=${capabilityBundle.networkProfiles.join(', ') || 'none'}`,
        `delivery=${deliveryModes.join(', ') || 'none'}`,
    ].join('; ')
}

export function materializeCodexRun(bundle: RunBundle): CodexMaterializedRun {
    assertCodexBundle(bundle)

    return {
        driver: 'CODEX',
        bundleId: bundle.bundleId,
        contractVersion: bundle.contractVersion,
        target: {
            runId: bundle.runId,
            attemptId: bundle.attemptId,
            attemptNo: bundle.attemptNo,
            workspaceId: bundle.envelope.workspaceId,
            taskId: bundle.envelope.taskId,
            executionThreadId: bundle.envelope.executionThreadId,
            employeeId: bundle.envelope.employeeId,
        },
        execution: {
            goal: bundle.envelope.goal,
            userInstruction: bundle.envelope.userInstruction,
            reason: bundle.envelope.reason,
            permissionPreset: bundle.envelope.permissionPreset,
            guardianDecisionMode: bundle.envelope.guardianDecisionMode,
            capabilityBundle: bundle.envelope.capabilityBundle,
            guardrailSummary: summarizeCapabilityBundle(bundle.envelope.capabilityBundle),
            taskPacketBrief: extractExecutionReadyTaskPacketBrief(bundle.envelope.contextPayload),
        },
        runtime: {
            runtimeProfileId: bundle.envelope.runtimeProfileId,
            runtimeProfileSnapshot: bundle.envelope.runtimeProfileSnapshot,
            connectionSnapshot: bundle.envelope.connectionSnapshot,
            modelSnapshot: bundle.envelope.modelSnapshot,
            protocolSnapshot: bundle.envelope.protocolSnapshot,
        },
        promptAssembly: {
            contextSummary: bundle.envelope.contextSummary,
            contextPayload: bundle.envelope.contextPayload,
            contextVersion: bundle.envelope.contextVersion,
            instructionSnapshot: bundle.envelope.instructionSnapshot,
            projectRulesSnapshot: bundle.envelope.projectRulesSnapshot,
            runtimeHooksSnapshot: bundle.envelope.runtimeHooksSnapshot,
            skillSnapshot: bundle.envelope.skillSnapshot,
            parallelismPolicy: bundle.envelope.parallelismPolicy,
            preflightRequirementsSnapshot: bundle.envelope.preflightRequirementsSnapshot,
            completionPolicySnapshot: bundle.envelope.completionPolicySnapshot,
            summaryPolicySnapshot: bundle.envelope.summaryPolicySnapshot,
            artifactPolicySnapshot: bundle.envelope.artifactPolicySnapshot,
            deliveryMode: bundle.envelope.deliveryMode,
        },
        transport: {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
            expiresAt: bundle.expiresAt,
            clientRequirements: bundle.clientRequirements,
            serverCapabilities: bundle.serverCapabilities,
            contextDelivery: bundle.contextDelivery,
            skillMaterialization: bundle.skillMaterialization,
            eventIngestPolicy: bundle.eventIngestPolicy,
            artifactUploadPolicy: bundle.artifactUploadPolicy,
            completionSubmissionPolicy: bundle.completionSubmissionPolicy,
        },
    }
}

export class CodexToolRuntime implements ToolRuntime {
    private latestMaterializedRun: CodexMaterializedRun | null = null
    private latestMaterializeResult: ToolRuntimeMaterializeResult | null = null

    private readonly irCompiler: ExecutionPackageIrCompiler
    private readonly packageCompiler: ExecutionPackageCompiler
    private readonly packageMaterializer: ExecutionPackageMaterializer

    constructor(
        private readonly handlers: CodexToolRuntimeHandlers = {},
        pipeline: CodexToolRuntimePipeline = {}
    ) {
        this.irCompiler = pipeline.irCompiler ?? new DefaultExecutionPackageIrCompiler()
        this.packageCompiler = pipeline.packageCompiler ?? new CodexExecutionPackageCompiler()
        this.packageMaterializer = pipeline.packageMaterializer ?? new InMemoryExecutionPackageMaterializer()
    }

    getLatestMaterializedRun(): CodexMaterializedRun | null {
        return this.latestMaterializedRun
    }

    getLatestMaterializeResult(): ToolRuntimeMaterializeResult | null {
        return this.latestMaterializeResult
    }

    async materialize(bundle: RunBundle): Promise<ToolRuntimeMaterializeResult> {
        const materializedRun = materializeCodexRun(bundle)
        const ir = await this.irCompiler.compile({ bundle })
        const hostPackage = await this.packageCompiler.compile(ir)
        const materializedPackage = await this.packageMaterializer.materialize(hostPackage)
        const result: ToolRuntimeMaterializeResult = {
            ir,
            hostPackage,
            materializedPackage,
            revisionMetadata: {
                packageHash:
                    typeof hostPackage.metadata.packageHash === 'string'
                        ? hostPackage.metadata.packageHash
                        : materializedPackage.packageId,
                packageKind: hostPackage.packageKind,
            },
        }

        this.latestMaterializedRun = materializedRun
        this.latestMaterializeResult = result
        await this.handlers.materialize?.(materializedRun, bundle)
        return result
    }
}
