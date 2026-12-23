import {
    DispatchMode,
    ExecutionThreadRef,
    LocalCodingDriver,
    RunAttemptRef,
    RunEnvelope,
    RunIntent,
    RuntimeProfileRef,
} from './types'

export interface RunCompilerProfileRecord {
    id: string
    code?: string | null
    name: string
    description?: string | null
    executionPlane: string
    hostType: string
    adapterType: string
    localCodingDriver?: string | null
    dispatchMode?: string | null
    readinessMode?: string | null
    connectionId?: string | null
    aiModelId?: string | null
    externalModelId?: string | null
    modelProvider?: string | null
    protocol?: string | null
    permissionPreset?: string | null
    parallelismPolicy?: unknown
    preflightPolicy?: unknown
    contextPolicy?: unknown
    memoryPolicy?: unknown
    defaultSkillBindings?: unknown
    instructionPolicy?: unknown
    projectRulesPolicy?: unknown
    runtimeHooksPolicy?: unknown
    completionPolicy?: unknown
    summaryPolicy?: unknown
    artifactPolicy?: unknown
    updatedAt: Date
}

export const RUN_COMPILER_PROFILE_SELECT = {
    id: true,
    code: true,
    name: true,
    description: true,
    executionPlane: true,
    hostType: true,
    adapterType: true,
    localCodingDriver: true,
    dispatchMode: true,
    readinessMode: true,
    connectionId: true,
    aiModelId: true,
    externalModelId: true,
    modelProvider: true,
    protocol: true,
    permissionPreset: true,
    parallelismPolicy: true,
    preflightPolicy: true,
    contextPolicy: true,
    memoryPolicy: true,
    defaultSkillBindings: true,
    instructionPolicy: true,
    projectRulesPolicy: true,
    runtimeHooksPolicy: true,
    completionPolicy: true,
    summaryPolicy: true,
    artifactPolicy: true,
    updatedAt: true,
} as const

export interface RunCompilerSnapshotInput {
    createdAt?: Date
    envelopeVersion?: string | null
    compiledFromTaskVersion?: string | null
    compiledFromThreadVersion?: string | null
    compiledFromProfileVersion?: string | null
    compiledFromCommentIds?: string[]
    compiledAt?: Date | null
    idempotencyKey?: string | null
    bundleSequence?: number | null
    localCodingDriver?: LocalCodingDriver | null
    dispatchMode?: DispatchMode | null
    deliveryMode?: string | null
}

export interface RunCompilerInput {
    intent: RunIntent
    executionThread: ExecutionThreadRef
    attempt: RunAttemptRef
    runtimeProfile: RuntimeProfileRef
    runtimeProfileRecord?: RunCompilerProfileRecord
    snapshot?: RunCompilerSnapshotInput
}

export interface RunCompiler {
    compile(input: RunCompilerInput): Promise<RunEnvelope>
}
