import { createHash } from 'crypto'
import { decodeMentionMarkdown } from '@/lib/mention-markdown'
import { Prisma, prisma } from '@/lib/prisma'
import { stableStringify, toPrismaJsonValue } from './runtime-json'

type PacketDbClient = Prisma.TransactionClient | typeof prisma

type PacketTaskRecord = {
    id: string
    title: string
    description: string | null
    workspaceId: string
    projectId: string | null
    assignedAiEmployeeId: string | null
    targetRepositoryId: string | null
}

type PacketRepositoryRecord = {
    id: string
    name: string
}

type PacketExecutionThreadRecord = {
    id: string
}

type PacketMemoryRecord = {
    summary: string | null
    memoryPayload: unknown
}

type PacketCommentRecord = {
    content: string
    createdAt: Date
}

type ExecutionReadyTaskPacketSeedRef = {
    id: string
    title: string
}

export type ExecutionReadyTaskPacketSeed = {
    sourceProposalId?: string | null
    proposalSummary?: string | null
    problemStatement?: string | null
    businessGoal?: string | null
    technicalGoal?: string | null
    whyNow?: string | null
    definitionOfDone?: string | null
    scopeIn?: string[]
    scopeOut?: string[]
    targetRepositoryId?: string | null
    targetRepositoryName?: string | null
    targetModules?: string[]
    targetPaths?: string[]
    relatedDocumentRefs?: ExecutionReadyTaskPacketSeedRef[]
    relatedTaskRefs?: ExecutionReadyTaskPacketSeedRef[]
    dependencyTaskRefs?: ExecutionReadyTaskPacketSeedRef[]
    constraints?: string[]
    deliverables?: string[]
    acceptanceCriteria?: string[]
    testRequirements?: string[]
    documentationRequirements?: string[]
    requiredArtifacts?: string[]
    risks?: string[]
    disallowedActions?: string[]
    assumptions?: string[]
    humanDecisionBoundaries?: string[]
}

type ExecutionReadyTaskPacketRecord = {
    id: string
    taskId: string
    executionThreadId: string | null
    generatedByEmployeeId: string
    version: number
    status: string
    packetPayload: unknown
    packetSummary: string | null
    packetHash: string | null
    createdAt: Date
    updatedAt: Date
    activatedAt: Date | null
}

export type ActiveExecutionReadyTaskPacketSummary = {
    id: string
    version: number
    status: string
    packetVersion: string | null
    summary: string | null
    generatedAt: string | null
    problemStatement: string | null
    technicalGoal: string | null
    definitionOfDone: string | null
    targetRepositoryName: string | null
    targetModules: string[]
    targetPaths: string[]
    scopeIn: string[]
    scopeOut: string[]
    implementationSteps: string[]
    acceptanceCriteria: string[]
    recentClarifications: string[]
}

type TaskExecutionMemoryDigest = {
    summary: string | null
    knownFailures: string[]
    knownOpenQuestions: string[]
    doNotRepeat: string[]
}

const ACTIVE_PACKET_SELECT = {
    id: true,
    taskId: true,
    executionThreadId: true,
    generatedByEmployeeId: true,
    version: true,
    status: true,
    packetPayload: true,
    packetSummary: true,
    packetHash: true,
    createdAt: true,
    updatedAt: true,
    activatedAt: true,
} as const

function toPlainText(html: string | null | undefined): string | null {
    if (!html) {
        return null
    }

    const text = html
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    return text.length > 0 ? text : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function readStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return []
    }

    return value
        .map((item) => readString(item))
        .filter((item): item is string => Boolean(item))
}

function readStringArrayFromRecord(record: Record<string, unknown> | null, key: string): string[] {
    return record ? readStringArray(record[key]) : []
}

function normalizeStringArray(values: string[] | undefined): string[] {
    return Array.from(new Set(
        (values ?? [])
            .map((value) => value.trim())
            .filter((value) => value.length > 0)
    ))
}

function mergeStringArrays(base: string[], overlay: string[] | undefined): string[] {
    return normalizeStringArray([...base, ...(overlay ?? [])])
}

function normalizeSeedRefs(values: ExecutionReadyTaskPacketSeedRef[] | undefined) {
    return (values ?? [])
        .map((value) => ({
            id: value.id.trim(),
            title: value.title.trim(),
        }))
        .filter((value) => value.id.length > 0 && value.title.length > 0)
}

function buildPacketHash(payload: unknown): string {
    return createHash('sha256').update(stableStringify(payload)).digest('hex')
}

function normalizeRecentClarification(content: string): string | null {
    const normalized = decodeMentionMarkdown(content).text
        .replace(/\s+/g, ' ')
        .trim()

    if (!normalized) {
        return null
    }

    return normalized.length > 220 ? `${normalized.slice(0, 217)}...` : normalized
}

function buildRecentClarifications(comments: PacketCommentRecord[]): string[] {
    return [...comments]
        .reverse()
        .map((comment) => normalizeRecentClarification(comment.content))
        .filter((comment): comment is string => Boolean(comment))
}

export function buildTaskExecutionMemoryDigest(memory: PacketMemoryRecord | null | undefined): TaskExecutionMemoryDigest | null {
    const payload = asRecord(memory?.memoryPayload)
    const summary = readString(memory?.summary)
    const knownFailures = readStringArrayFromRecord(payload, 'knownFailures')
    const knownOpenQuestions = [
        ...readStringArrayFromRecord(payload, 'knownOpenQuestions'),
        ...readStringArrayFromRecord(payload, 'openQuestions'),
    ]
    const doNotRepeat = readStringArrayFromRecord(payload, 'doNotRepeat')

    if (!summary && knownFailures.length === 0 && knownOpenQuestions.length === 0 && doNotRepeat.length === 0) {
        return null
    }

    return {
        summary,
        knownFailures,
        knownOpenQuestions: Array.from(new Set(knownOpenQuestions)),
        doNotRepeat,
    }
}

function buildPacketSummary(payload: Record<string, unknown>): string {
    const technicalGoal = readString(payload.technicalGoal)
    const targetRepositoryName = readString(payload.targetRepositoryName)
    const targetPaths = readStringArray(payload.targetPaths).slice(0, 2)
    const scopeLabel = targetPaths.length > 0
        ? targetPaths.join(' / ')
        : (targetRepositoryName ?? null)

    return [technicalGoal, scopeLabel].filter(Boolean).join(' · ') || '已生成执行任务包'
}

function buildExecutionReadyTaskPacketPayload(input: {
    task: PacketTaskRecord
    repository: PacketRepositoryRecord | null
    executionThread: PacketExecutionThreadRecord | null
    memory: PacketMemoryRecord | null
    recentComments: PacketCommentRecord[]
    generatedAt: Date
}) {
    const descriptionText = toPlainText(input.task.description)
    const memoryDigest = buildTaskExecutionMemoryDigest(input.memory)
    const recentClarifications = buildRecentClarifications(input.recentComments)

    return {
        packetVersion: '1.0',
        taskId: input.task.id,
        taskTitle: input.task.title,
        workspaceId: input.task.workspaceId,
        projectId: input.task.projectId ?? undefined,
        generatedByAiEmployeeId: input.task.assignedAiEmployeeId,
        generatedAt: input.generatedAt.toISOString(),
        problemStatement: descriptionText ?? input.task.title,
        businessGoal: input.task.title,
        technicalGoal: descriptionText ?? `完成任务「${input.task.title}」的研发实现与验证`,
        definitionOfDone: descriptionText ?? `完成任务「${input.task.title}」并提交结构化执行结果`,
        scopeIn: [input.task.title],
        scopeOut: [],
        targetRepositoryId: input.task.targetRepositoryId ?? undefined,
        targetRepositoryName: input.repository?.name ?? undefined,
        targetModules: [],
        targetPaths: [],
        relatedDocumentRefs: [],
        relatedTaskRefs: [],
        dependencyTaskRefs: [],
        actionCommands: [
            '阅读当前任务描述、最近评论和执行上下文',
            '定位相关实现并完成最小必要修改',
            '运行与本次改动直接相关的验证',
            '整理结果摘要并写回系统',
        ],
        implementationSteps: [
            '阅读任务描述、执行记忆和最近评论',
            input.task.targetRepositoryId
                ? '在目标仓库中定位相关模块与实现位置'
                : '根据上下文定位需要修改的实现位置',
            '完成最小必要修改，避免无关范围扩张',
            '执行相关验证并整理结果摘要',
        ],
        verificationSteps: [
            '执行与本次修改直接相关的验证',
            '确认关键路径没有明显回归',
            '输出当前完成情况、风险与下一步建议',
        ],
        recommendedCommandHints: [],
        deliverables: ['代码修改', '执行总结'],
        acceptanceCriteria: [
            descriptionText ?? `任务「${input.task.title}」完成并具备可解释的执行结果`,
            '结果写回任务详情并可供后续继续推进',
        ],
        recentClarifications,
        testRequirements: ['至少完成与本次修改直接相关的验证'],
        documentationRequirements: [],
        requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
        constraints: [],
        disallowedActions: [
            '不要擅自扩大业务范围',
            '不要执行未授权高风险操作',
        ],
        assumptions: [],
        risks: [],
        askHumanBoundaries: [
            '当目标仓库、关键验收标准或任务范围不明确时，必须请求人工确认',
        ],
        previousAttemptSummary: memoryDigest?.summary ?? undefined,
        knownFailures: memoryDigest?.knownFailures ?? [],
        knownOpenQuestions: memoryDigest?.knownOpenQuestions ?? [],
        taskExecutionMemorySummary: memoryDigest?.summary ?? undefined,
        writebackTargets: ['TASK_RESULT_SUMMARY', 'RUNTIME_EXECUTION'],
        resultSummaryFormat: 'SHORT_STATUS_AND_NEXT_STEP',
        completionExpectation: '提交已完成事项、验证结果、剩余风险和下一步建议',
        executionThreadId: input.executionThread?.id ?? undefined,
    }
}

function mergeExecutionReadyTaskPacketPayload(
    basePayload: ReturnType<typeof buildExecutionReadyTaskPacketPayload>,
    seed: ExecutionReadyTaskPacketSeed | null | undefined
) {
    if (!seed) {
        return basePayload
    }

    return {
        ...basePayload,
        ...(seed.problemStatement?.trim() ? { problemStatement: seed.problemStatement.trim() } : {}),
        ...(seed.businessGoal?.trim() ? { businessGoal: seed.businessGoal.trim() } : {}),
        ...(seed.technicalGoal?.trim() ? { technicalGoal: seed.technicalGoal.trim() } : {}),
        ...(seed.whyNow?.trim() ? { whyNow: seed.whyNow.trim() } : {}),
        ...(seed.definitionOfDone?.trim() ? { definitionOfDone: seed.definitionOfDone.trim() } : {}),
        ...(seed.targetRepositoryId?.trim() ? { targetRepositoryId: seed.targetRepositoryId.trim() } : {}),
        ...(seed.targetRepositoryName?.trim() ? { targetRepositoryName: seed.targetRepositoryName.trim() } : {}),
        ...(seed.scopeIn?.length ? { scopeIn: normalizeStringArray(seed.scopeIn) } : {}),
        ...(seed.scopeOut?.length ? { scopeOut: normalizeStringArray(seed.scopeOut) } : {}),
        ...(seed.targetModules?.length ? { targetModules: normalizeStringArray(seed.targetModules) } : {}),
        ...(seed.targetPaths?.length ? { targetPaths: normalizeStringArray(seed.targetPaths) } : {}),
        ...(seed.relatedDocumentRefs?.length ? { relatedDocumentRefs: normalizeSeedRefs(seed.relatedDocumentRefs) } : {}),
        ...(seed.relatedTaskRefs?.length ? { relatedTaskRefs: normalizeSeedRefs(seed.relatedTaskRefs) } : {}),
        ...(seed.dependencyTaskRefs?.length ? { dependencyTaskRefs: normalizeSeedRefs(seed.dependencyTaskRefs) } : {}),
        ...(seed.deliverables?.length ? { deliverables: normalizeStringArray(seed.deliverables) } : {}),
        ...(seed.acceptanceCriteria?.length ? { acceptanceCriteria: normalizeStringArray(seed.acceptanceCriteria) } : {}),
        ...(seed.testRequirements?.length ? { testRequirements: normalizeStringArray(seed.testRequirements) } : {}),
        ...(seed.documentationRequirements?.length ? { documentationRequirements: normalizeStringArray(seed.documentationRequirements) } : {}),
        ...(seed.requiredArtifacts?.length ? { requiredArtifacts: normalizeStringArray(seed.requiredArtifacts) } : {}),
        ...(seed.risks?.length ? { risks: normalizeStringArray(seed.risks) } : {}),
        ...(seed.assumptions?.length ? { assumptions: normalizeStringArray(seed.assumptions) } : {}),
        constraints: mergeStringArrays(
            readStringArray(basePayload.constraints),
            seed.constraints
        ),
        disallowedActions: mergeStringArrays(
            readStringArray(basePayload.disallowedActions),
            seed.disallowedActions
        ),
        askHumanBoundaries: mergeStringArrays(
            readStringArray(basePayload.askHumanBoundaries),
            seed.humanDecisionBoundaries
        ),
    }
}

async function loadPacketBuildContext(taskId: string, db: PacketDbClient) {
    const task = await db.task.findUnique({
        where: { id: taskId },
        select: {
            id: true,
            title: true,
            description: true,
            workspaceId: true,
            projectId: true,
            assignedAiEmployeeId: true,
            targetRepositoryId: true,
        },
    })

    if (!task) {
        throw new Error('任务不存在，无法生成执行任务包')
    }

    if (!task.assignedAiEmployeeId) {
        throw new Error('任务未配置智能成员，无法生成执行任务包')
    }

    const [repository, executionThread, memory, recentComments] = await Promise.all([
        task.targetRepositoryId
            ? db.repository.findFirst({
                where: {
                    id: task.targetRepositoryId,
                    workspaceId: task.workspaceId,
                },
                select: {
                    id: true,
                    name: true,
                },
            })
            : Promise.resolve(null),
        db.executionThread.findFirst({
            where: {
                taskId: task.id,
                workspaceId: task.workspaceId,
                employeeId: task.assignedAiEmployeeId,
                status: 'ACTIVE',
            },
            orderBy: [
                { updatedAt: 'desc' },
            ],
            select: {
                id: true,
            },
        }),
        db.taskExecutionMemory.findUnique({
            where: {
                taskId: task.id,
            },
            select: {
                summary: true,
                memoryPayload: true,
            },
        }),
        db.taskComment.findMany({
            where: {
                taskId: task.id,
            },
            orderBy: [
                { createdAt: 'desc' },
            ],
            take: 3,
            select: {
                content: true,
                createdAt: true,
            },
        }),
    ])

    return {
        task,
        repository,
        executionThread,
        memory,
        recentComments,
    }
}

export async function getActiveExecutionReadyTaskPacket(
    taskId: string,
    db: PacketDbClient = prisma
): Promise<ExecutionReadyTaskPacketRecord | null> {
    return db.executionReadyTaskPacket.findFirst({
        where: {
            taskId,
            status: 'ACTIVE',
        },
        orderBy: [
            { version: 'desc' },
        ],
        select: ACTIVE_PACKET_SELECT,
    }) as Promise<ExecutionReadyTaskPacketRecord | null>
}

export function toExecutionReadyTaskPacketContext(record: ExecutionReadyTaskPacketRecord) {
    const payload = asRecord(record.packetPayload) ?? {}

    return {
        ...payload,
        recordId: record.id,
        recordVersion: record.version,
        recordStatus: record.status,
        packetSummary: record.packetSummary,
        generatedAt: (record.activatedAt ?? record.createdAt).toISOString(),
    }
}

export function summarizeExecutionReadyTaskPacket(
    record: ExecutionReadyTaskPacketRecord | null
): ActiveExecutionReadyTaskPacketSummary | null {
    if (!record) {
        return null
    }

    const payload = asRecord(record.packetPayload)

    return {
        id: record.id,
        version: record.version,
        status: record.status,
        packetVersion: readString(payload?.packetVersion),
        summary: record.packetSummary,
        generatedAt: (record.activatedAt ?? record.createdAt).toISOString(),
        problemStatement: readString(payload?.problemStatement),
        technicalGoal: readString(payload?.technicalGoal),
        definitionOfDone: readString(payload?.definitionOfDone),
        targetRepositoryName: readString(payload?.targetRepositoryName),
        targetModules: readStringArray(payload?.targetModules),
        targetPaths: readStringArray(payload?.targetPaths),
        scopeIn: readStringArray(payload?.scopeIn),
        scopeOut: readStringArray(payload?.scopeOut),
        implementationSteps: readStringArray(payload?.implementationSteps),
        acceptanceCriteria: readStringArray(payload?.acceptanceCriteria),
        recentClarifications: readStringArray(payload?.recentClarifications),
    }
}

export async function getActiveExecutionReadyTaskPacketSummary(
    taskId: string,
    db: PacketDbClient = prisma
) {
    const packet = await getActiveExecutionReadyTaskPacket(taskId, db)
    return summarizeExecutionReadyTaskPacket(packet)
}

export async function ensureActiveExecutionReadyTaskPacket(
    taskId: string,
    options?: {
        generationReason?: string
        sourceProposalId?: string | null
        packetSeed?: ExecutionReadyTaskPacketSeed | null
    }
) {
    const now = new Date()

    return prisma.$transaction(async (tx) => {
        const currentActivePacket = await getActiveExecutionReadyTaskPacket(taskId, tx)
        const latestPacket = await tx.executionReadyTaskPacket.findFirst({
            where: { taskId },
            orderBy: [
                { version: 'desc' },
            ],
            select: {
                version: true,
            },
        })
        const context = await loadPacketBuildContext(taskId, tx)
        const payload = mergeExecutionReadyTaskPacketPayload(buildExecutionReadyTaskPacketPayload({
            ...context,
            generatedAt: now,
        }), options?.packetSeed)
        const generatedByEmployeeId = context.task.assignedAiEmployeeId

        if (!generatedByEmployeeId) {
            throw new Error('任务未配置智能成员，无法生成执行任务包')
        }

        const packetHash = buildPacketHash(payload)
        const packetSummary = buildPacketSummary(payload)

        if (
            currentActivePacket
            && currentActivePacket.packetHash === packetHash
            && currentActivePacket.generatedByEmployeeId === generatedByEmployeeId
        ) {
            return currentActivePacket
        }

        if (currentActivePacket) {
            await tx.executionReadyTaskPacket.update({
                where: { id: currentActivePacket.id },
                data: {
                    status: 'SUPERSEDED',
                    supersededAt: now,
                },
            })
        }

        return tx.executionReadyTaskPacket.create({
            data: {
                workspaceId: context.task.workspaceId,
                projectId: context.task.projectId,
                taskId: context.task.id,
                executionThreadId: context.executionThread?.id ?? null,
                generatedByEmployeeId,
                sourceProposalId: options?.sourceProposalId ?? options?.packetSeed?.sourceProposalId ?? null,
                version: (latestPacket?.version ?? 0) + 1,
                status: 'ACTIVE',
                packetPayload: toPrismaJsonValue(payload),
                packetSummary,
                packetHash,
                generationReason: options?.generationReason ?? 'TASK_EXECUTION_START',
                activatedAt: now,
            },
            select: ACTIVE_PACKET_SELECT,
        }) as Promise<ExecutionReadyTaskPacketRecord>
    }, {
        isolationLevel: 'Serializable',
    })
}
