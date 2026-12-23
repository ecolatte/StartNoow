import type { ExecutionReadyTaskPacketBrief } from './execution-ready-task-packet-brief'
import type { CapabilityBundle } from './types'

export type ExecutionIntent =
    | 'implement'
    | 'inspect'
    | 'verify'
    | 'refactor'
    | 'explain'
    | 'recover'
    | 'unblock'

export type InteractionMode =
    | 'fully_headless'
    | 'question_first'
    | 'approval_before_write'
    | 'approval_before_external_call'
    | 'user_checkpoint_required'

export type ExecutionPackageTargetDriver = 'CLAUDE_CODE' | 'CODEX' | 'GENERIC'

export type ExecutionPackageTargetKind = 'LOCAL_CODING' | 'GENERIC_AGENT'

export interface ExecutionPackageIR {
    irVersion: string
    targetDriver: ExecutionPackageTargetDriver
    targetKind: ExecutionPackageTargetKind
    identity: {
        workspaceId: string
        projectId?: string | null
        taskId: string
        executionThreadId: string
        runId: string
        attemptId: string
        attemptNo: number
        employeeId: string
    }
    execution: {
        goal: string
        userInstruction?: string | null
        reason?: string | null
        executionIntent: ExecutionIntent
        interactionMode: InteractionMode
    }
    context: {
        summary?: string | null
        payload?: Record<string, unknown> | null
        version?: string | null
        memory?: Record<string, unknown> | null
        taskPacketBrief?: ExecutionReadyTaskPacketBrief | null
    }
    rules: {
        instructions?: Record<string, unknown> | null
        projectRules?: Record<string, unknown> | null
        hooks?: Record<string, unknown> | null
        skills?: Record<string, unknown> | null
        subagents?: Record<string, unknown> | null
    }
    governance: {
        permissionPreset?: string | null
        capabilityBundle?: CapabilityBundle | null
        approvalCheckpointPolicy?: Record<string, unknown> | null
        riskLevel?: string | null
    }
    delivery: {
        completionPolicy?: Record<string, unknown> | null
        summaryPolicy?: Record<string, unknown> | null
        artifactPolicy?: Record<string, unknown> | null
        verificationPolicy?: Record<string, unknown> | null
    }
    session: {
        logicalSessionId?: string | null
        providerSessionId?: string | null
        resumeToken?: string | null
        compactionPolicy?: Record<string, unknown> | null
    }
    transport: {
        pickupLeaseVersion: number
        bundleSequence: number
        expiresAt?: string | null
        eventIngestPolicy?: Record<string, unknown> | null
        artifactUploadPolicy?: Record<string, unknown> | null
        completionSubmissionPolicy?: Record<string, unknown> | null
    }
}
