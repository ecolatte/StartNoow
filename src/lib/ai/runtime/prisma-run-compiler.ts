import { Prisma, prisma } from '@/lib/prisma'
import type { ContextEngine } from './context-engine'
import { PrismaContextEngine } from './prisma-context-engine'
import type { Guardian } from './guardian'
import { RuntimeRouteError } from './runtime-errors'
import { RUNTIME_CONTRACT_VERSION } from './dispatch/constants'
import {
    RUN_COMPILER_PROFILE_SELECT,
    type RunCompiler,
    type RunCompilerInput,
    type RunCompilerProfileRecord,
} from './run-compiler'
import type { SkillResolver } from './skill-resolver'
import { PrismaSkillResolver } from './prisma-skill-resolver'
import { RuntimePolicyGuardian } from './runtime-policy-guardian'
import { resolveRuntimeMemoryConfig, toRuntimeMemoryConfigSnapshot } from './memory-config'
import { listProjectManagerMemories } from '@/lib/ai/project-manager/prisma-project-manager-memory-store'

type RuntimeDbClient = Prisma.TransactionClient | typeof prisma
const SYSTEM_RUNTIME_MEMORY_CHUNK_LIMIT = 12

function asRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        return undefined
    }

    return value as Record<string, unknown>
}

function mergeRecordLayers(
    base: Record<string, unknown> | undefined,
    overlay: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
    if (!base && !overlay) {
        return undefined
    }

    return {
        ...(base ?? {}),
        ...(overlay ?? {}),
    }
}

function stripUndefinedValues(record: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(record).filter(([, value]) => value !== undefined)
    )
}

export class PrismaRunCompiler implements RunCompiler {
    constructor(
        private readonly db: RuntimeDbClient = prisma,
        private readonly contextEngine: ContextEngine = new PrismaContextEngine(db),
        private readonly skillResolver: SkillResolver = new PrismaSkillResolver(db),
        private readonly guardian: Guardian = new RuntimePolicyGuardian()
    ) { }

    async compile(input: RunCompilerInput) {
        const runtimeProfile = await this.loadRuntimeProfile(input)
        const [context, skillResolution] = await Promise.all([
            this.contextEngine.build(input.intent, input.executionThread),
            this.skillResolver.resolve(input.intent, input.executionThread),
        ])

        const compiledAt = input.snapshot?.compiledAt ?? new Date()
        const createdAt = input.snapshot?.createdAt ?? compiledAt
        const bundleSequence = input.snapshot?.bundleSequence ?? 0
        const memoryConfig = resolveRuntimeMemoryConfig(runtimeProfile.memoryPolicy)
        const projectManagerMemories = memoryConfig.projectManager.enabled && (input.intent.projectId || input.executionThread.projectId)
            ? await listProjectManagerMemories({
                workspaceId: input.intent.workspaceId,
                projectId: input.intent.projectId ?? input.executionThread.projectId,
                limit: SYSTEM_RUNTIME_MEMORY_CHUNK_LIMIT,
            }, this.db)
            : []
        const runtimeMemorySnapshot = stripUndefinedValues({
            config: toRuntimeMemoryConfigSnapshot(memoryConfig),
            projectManagerMemories: projectManagerMemories.length > 0 ? projectManagerMemories : undefined,
        })
        const contextPayload = mergeRecordLayers(
            asRecord(runtimeProfile.contextPolicy),
            mergeRecordLayers(
                {
                    runtimeMemoryConfig: toRuntimeMemoryConfigSnapshot(memoryConfig),
                    runtimeMemory: runtimeMemorySnapshot,
                },
                context.contextPayload
            )
        )
        const skillSnapshot = asRecord(skillResolution.skillSnapshot)

        const envelope = {
            runId: input.attempt.runId,
            attemptId: input.attempt.id,
            attemptNo: input.attempt.attemptNo,
            workspaceId: input.intent.workspaceId,
            projectId: input.intent.projectId ?? input.executionThread.projectId,
            taskId: input.intent.taskId,
            executionThreadId: input.executionThread.id,
            employeeId: input.intent.employeeId,
            triggerType: input.intent.triggerType,
            envelopeVersion: input.snapshot?.envelopeVersion ?? RUNTIME_CONTRACT_VERSION,
            createdAt,
            compiledFromTaskVersion: input.snapshot?.compiledFromTaskVersion,
            compiledFromThreadVersion: input.snapshot?.compiledFromThreadVersion,
            compiledFromProfileVersion: input.snapshot?.compiledFromProfileVersion,
            compiledFromCommentIds: context.commentIds ?? input.snapshot?.compiledFromCommentIds,
            compiledAt,
            idempotencyKey: input.snapshot?.idempotencyKey ?? `${input.attempt.id}:bundle:${bundleSequence}`,
            executionPlane: input.runtimeProfile.executionPlane,
            hostType: input.runtimeProfile.hostType,
            adapterType: input.runtimeProfile.adapterType,
            localCodingDriver: input.snapshot?.localCodingDriver ?? input.runtimeProfile.localCodingDriver,
            dispatchMode: input.snapshot?.dispatchMode ?? input.runtimeProfile.dispatchMode,
            goal: input.intent.goal,
            userInstruction: input.intent.userInstruction,
            reason: input.intent.reason,
            runtimeProfileId: runtimeProfile.id,
            runtimeProfileSnapshot: {
                code: runtimeProfile.code,
                name: runtimeProfile.name,
                executionPlane: runtimeProfile.executionPlane,
                hostType: runtimeProfile.hostType,
                adapterType: runtimeProfile.adapterType,
                localCodingDriver: runtimeProfile.localCodingDriver,
                dispatchMode: runtimeProfile.dispatchMode,
                readinessMode: runtimeProfile.readinessMode,
            },
            connectionSnapshot: runtimeProfile.connectionId ? { connectionId: runtimeProfile.connectionId } : undefined,
            modelSnapshot:
                runtimeProfile.aiModelId || runtimeProfile.externalModelId || runtimeProfile.modelProvider
                    ? {
                        aiModelId: runtimeProfile.aiModelId,
                        externalModelId: runtimeProfile.externalModelId,
                        modelProvider: runtimeProfile.modelProvider,
                    }
                    : undefined,
            protocolSnapshot: runtimeProfile.protocol ? { protocol: runtimeProfile.protocol } : undefined,
            contextPayload,
            contextSummary: context.contextSummary ?? runtimeProfile.description ?? undefined,
            contextVersion: context.contextVersion ?? runtimeProfile.updatedAt.toISOString(),
            instructionSnapshot: asRecord(runtimeProfile.instructionPolicy),
            projectRulesSnapshot: asRecord(runtimeProfile.projectRulesPolicy),
            runtimeHooksSnapshot: asRecord(runtimeProfile.runtimeHooksPolicy),
            skillSnapshot,
            parallelismPolicy: asRecord(runtimeProfile.parallelismPolicy),
            preflightRequirementsSnapshot: asRecord(runtimeProfile.preflightPolicy),
            permissionPreset: input.intent.permissionPreset ?? runtimeProfile.permissionPreset ?? null,
            completionPolicySnapshot: asRecord(runtimeProfile.completionPolicy),
            summaryPolicySnapshot: asRecord(runtimeProfile.summaryPolicy),
            artifactPolicySnapshot: asRecord(runtimeProfile.artifactPolicy),
            deliveryMode: input.snapshot?.deliveryMode,
        }

        const guardianDecision = await this.guardian.evaluate({
            envelope,
            requestedCapabilities: null,
        })

        return {
            ...envelope,
            capabilityBundle: guardianDecision.capabilityBundle,
            guardianDecisionMode: guardianDecision.mode,
        }
    }

    private async loadRuntimeProfile(input: RunCompilerInput): Promise<RunCompilerProfileRecord> {
        if (input.runtimeProfileRecord) {
            return input.runtimeProfileRecord
        }

        const runtimeProfile = await this.db.runtimeProfile.findUnique({
            where: {
                id: input.runtimeProfile.id,
            },
            select: RUN_COMPILER_PROFILE_SELECT,
        })

        if (!runtimeProfile) {
            throw new RuntimeRouteError(404, '未找到对应的 runtime profile')
        }

        return runtimeProfile
    }
}
