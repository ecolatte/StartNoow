import type { ToolRuntimeMaterializeResult } from './tool-runtime'
import type { NormalizedEvent, RuntimeStage } from './types'

export interface RuntimeFactEventScope {
    runId: string
    attemptId: string
    executionThreadId: string
    taskId: string
    workspaceId: string
    source: string
}

export interface ExecutionPackagePreparedEventInput {
    driver: string
    materializeResult: ToolRuntimeMaterializeResult
    stage?: RuntimeStage
    occurredAt?: Date
}

export interface SessionBoundEventInput {
    driver: string
    runtimeSessionRef: string
    hostExecutionRef?: string | null
    providerSessionId?: string | null
    startedAt?: Date | null
    resumable?: boolean
    logicalSessionId?: string | null
    resumeToken?: string | null
    materializeResult?: ToolRuntimeMaterializeResult | null
    stage?: RuntimeStage
    occurredAt?: Date
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0
        ? value.trim()
        : null
}

function buildPreparedPayload(input: ExecutionPackagePreparedEventInput): Record<string, unknown> {
    const { materializeResult } = input

    return {
        driver: input.driver,
        packageId: materializeResult.materializedPackage.packageId,
        packageHash:
            materializeResult.revisionMetadata?.packageHash
            ?? asString(materializeResult.hostPackage.metadata.packageHash)
            ?? materializeResult.materializedPackage.packageId,
        packageKind:
            materializeResult.revisionMetadata?.packageKind
            ?? materializeResult.hostPackage.packageKind,
        entryFile: asString(materializeResult.hostPackage.metadata.entryFile),
        settingsFile: asString(materializeResult.hostPackage.metadata.settingsFile),
        rootPath: materializeResult.materializedPackage.rootPath ?? null,
        materializationMode: materializeResult.materializedPackage.metadata.materializationMode ?? null,
        fileCount: materializeResult.materializedPackage.fileManifest.length,
        fileManifest: materializeResult.materializedPackage.fileManifest.map(file => ({
            relativePath: file.relativePath,
            contentHash: file.contentHash,
            absolutePath: file.absolutePath ?? null,
        })),
        envKeys: Object.keys(materializeResult.materializedPackage.env).sort(),
        cliArgs: materializeResult.materializedPackage.cliArgs,
        executionIntent: materializeResult.ir.execution.executionIntent,
        interactionMode: materializeResult.ir.execution.interactionMode,
        targetDriver: materializeResult.ir.targetDriver,
    }
}

export function buildExecutionPackagePreparedEvent(
    scope: RuntimeFactEventScope,
    input: ExecutionPackagePreparedEventInput
): NormalizedEvent {
    const occurredAt = input.occurredAt ?? new Date()
    const payload = buildPreparedPayload(input)
    const packageHash = asString(payload.packageHash) ?? input.materializeResult.materializedPackage.packageId

    return {
        id: `${scope.attemptId}:execution-package-prepared:${packageHash}`,
        runId: scope.runId,
        attemptId: scope.attemptId,
        executionThreadId: scope.executionThreadId,
        taskId: scope.taskId,
        workspaceId: scope.workspaceId,
        eventVersion: '1',
        category: 'CONTROL',
        type: 'EXECUTION_PACKAGE_PREPARED',
        stage: input.stage ?? 'PICKUP',
        source: scope.source,
        producerPolicy: 'CLIENT_REPORTABLE',
        projectionPolicy: 'AUDIT_ONLY',
        summary: `Execution package prepared for ${input.driver}`,
        payload,
        sequence: 1,
        createdAt: occurredAt,
    }
}

export function buildSessionBoundEvent(
    scope: RuntimeFactEventScope,
    input: SessionBoundEventInput
): NormalizedEvent {
    const occurredAt = input.occurredAt ?? input.startedAt ?? new Date()
    const packageHash = input.materializeResult?.revisionMetadata?.packageHash
        ?? asString(input.materializeResult?.hostPackage.metadata.packageHash)
        ?? null
    const packageKind = input.materializeResult?.revisionMetadata?.packageKind
        ?? input.materializeResult?.hostPackage.packageKind
        ?? null

    return {
        id: `${scope.attemptId}:session-bound:${input.runtimeSessionRef}`,
        runId: scope.runId,
        attemptId: scope.attemptId,
        executionThreadId: scope.executionThreadId,
        taskId: scope.taskId,
        workspaceId: scope.workspaceId,
        eventVersion: '1',
        category: 'CONTROL',
        type: 'SESSION_BOUND',
        stage: input.stage ?? 'RUNNING',
        source: scope.source,
        producerPolicy: 'CLIENT_REPORTABLE',
        projectionPolicy: 'PROJECTOR_ELIGIBLE',
        summary: `Runtime session bound for ${input.driver}`,
        payload: {
            runtimeSessionRef: input.runtimeSessionRef,
            hostExecutionRef: input.hostExecutionRef ?? null,
            providerSessionId: input.providerSessionId ?? null,
            runtimeEngine: input.driver,
            startedAt: occurredAt.toISOString(),
            resumable: input.resumable ?? false,
            logicalSessionId: input.logicalSessionId ?? null,
            resumeTokenPresent: Boolean(input.resumeToken),
            packageHash,
            packageKind,
        },
        sequence: 1,
        createdAt: occurredAt,
    }
}
