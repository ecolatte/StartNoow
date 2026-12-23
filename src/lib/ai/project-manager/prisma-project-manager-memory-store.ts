import { prisma } from '@/lib/prisma'
import { toPrismaJsonValue } from '@/lib/ai/runtime/runtime-json'

export const PROJECT_MANAGER_MEMORY_TYPES = {
    GOAL: 'GOAL',
    CONSTRAINT: 'CONSTRAINT',
    DECISION: 'DECISION',
    RISK: 'RISK',
    PREFERENCE: 'PREFERENCE',
    RETROSPECTIVE: 'RETROSPECTIVE',
} as const

export type ProjectManagerMemoryType =
    typeof PROJECT_MANAGER_MEMORY_TYPES[keyof typeof PROJECT_MANAGER_MEMORY_TYPES]

export type ProjectManagerMemoryPayload = {
    memoryType: ProjectManagerMemoryType
    title: string
    content: string
    importance: number
    confidence: number
    sourceType: string
    sourceId: string | null
    evidence: unknown | null
}

type ProjectManagerMemoryDelegate = {
    findFirst: (args: unknown) => Promise<unknown>
    findMany: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
    update: (args: unknown) => Promise<unknown>
}

type ProjectManagerMemoryDbClient = unknown

type ProjectManagerMemoryRecord = {
    id: string
    workspaceId: string
    projectId: string | null
    phaseId: string | null
    taskId: string | null
    scopeType: string
    scopeRefId: string | null
    status: string
    summary: string | null
    memoryPayload: unknown
    createdById: string | null
    createdAt: Date
    updatedAt: Date
}

export type ProjectManagerMemorySummary = {
    id: string
    workspaceId: string
    projectId: string | null
    phaseId: string | null
    taskId: string | null
    memoryType: ProjectManagerMemoryType
    scopeType: string
    scopeRefId: string | null
    status: string
    title: string
    content: string
    summary: string | null
    importance: number
    confidence: number
    sourceType: string
    sourceId: string | null
    evidence: unknown | null
    createdById: string | null
    createdAt: string
    updatedAt: string
}

export type CreateProjectManagerMemoryInput = {
    workspaceId: string
    projectId?: string | null
    phaseId?: string | null
    taskId?: string | null
    memoryType: ProjectManagerMemoryType
    title: string
    content: string
    summary?: string | null
    importance?: number
    confidence?: number
    sourceType?: string
    sourceId?: string | null
    evidence?: unknown
    status?: string
    createdById?: string | null
    dedupe?: boolean
}

export type ListProjectManagerMemoriesInput = {
    workspaceId: string
    projectId?: string | null
    memoryTypes?: ProjectManagerMemoryType[]
    status?: string
    includeWorkspaceLevel?: boolean
    limit?: number
}

const PROJECT_MANAGER_MEMORY_SELECT = {
    id: true,
    workspaceId: true,
    projectId: true,
    phaseId: true,
    taskId: true,
    scopeType: true,
    scopeRefId: true,
    status: true,
    summary: true,
    memoryPayload: true,
    createdById: true,
    createdAt: true,
    updatedAt: true,
} as const

const MEMORY_TYPE_LABELS: Record<ProjectManagerMemoryType, string> = {
    GOAL: '目标',
    CONSTRAINT: '约束',
    DECISION: '决策',
    RISK: '风险',
    PREFERENCE: '协作偏好',
    RETROSPECTIVE: '复盘经验',
}

function getProjectManagerMemoryDelegate(
    db: ProjectManagerMemoryDbClient
): ProjectManagerMemoryDelegate {
    const delegate = (db as {
        projectManagerMemory?: ProjectManagerMemoryDelegate
    }).projectManagerMemory

    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 ProjectManagerMemory 模型，请先完成生成或迁移。')
    }

    return delegate
}

function isProjectManagerMemoryType(value: unknown): value is ProjectManagerMemoryType {
    return typeof value === 'string'
        && Object.values(PROJECT_MANAGER_MEMORY_TYPES).includes(value as ProjectManagerMemoryType)
}

function asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {}
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim()
        ? value.trim()
        : null
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) {
        return fallback
    }

    return Math.min(max, Math.max(min, number))
}

function truncateText(value: string, maxLength: number): string {
    return value.length > maxLength ? value.slice(0, maxLength) : value
}

function normalizeProjectManagerMemoryPayload(input: {
    memoryType: ProjectManagerMemoryType
    title: string
    content: string
    importance?: number
    confidence?: number
    sourceType?: string
    sourceId?: string | null
    evidence?: unknown
}): ProjectManagerMemoryPayload {
    const title = truncateText(input.title.replace(/\s+/g, ' ').trim(), 200)
    const content = truncateText(input.content.replace(/\s+/g, ' ').trim(), 4000)

    if (!title) {
        throw new Error('项目经理记忆标题不能为空')
    }

    if (!content) {
        throw new Error('项目经理记忆内容不能为空')
    }

    return {
        memoryType: input.memoryType,
        title,
        content,
        importance: clampNumber(input.importance, 3, 1, 5),
        confidence: clampNumber(input.confidence, 0.8, 0, 1),
        sourceType: readString(input.sourceType) ?? 'AI_PROJECT_MANAGER',
        sourceId: readString(input.sourceId) ?? null,
        evidence: input.evidence ?? null,
    }
}

function extractProjectManagerMemoryPayload(
    record: ProjectManagerMemoryRecord
): ProjectManagerMemoryPayload {
    const payload = asRecord(record.memoryPayload)
    const memoryType = isProjectManagerMemoryType(payload.memoryType)
        ? payload.memoryType
        : (isProjectManagerMemoryType(record.scopeType) ? record.scopeType : PROJECT_MANAGER_MEMORY_TYPES.RETROSPECTIVE)
    const fallbackSummary = record.summary ?? ''

    return {
        memoryType,
        title: readString(payload.title) ?? readString(truncateText(fallbackSummary, 200)) ?? MEMORY_TYPE_LABELS[memoryType],
        content: readString(payload.content) ?? fallbackSummary,
        importance: clampNumber(payload.importance, 3, 1, 5),
        confidence: clampNumber(payload.confidence, 0.8, 0, 1),
        sourceType: readString(payload.sourceType) ?? 'UNKNOWN',
        sourceId: readString(payload.sourceId),
        evidence: 'evidence' in payload ? payload.evidence : null,
    }
}

function summarizeProjectManagerMemory(
    record: ProjectManagerMemoryRecord
): ProjectManagerMemorySummary {
    const payload = extractProjectManagerMemoryPayload(record)

    return {
        id: record.id,
        workspaceId: record.workspaceId,
        projectId: record.projectId,
        phaseId: record.phaseId,
        taskId: record.taskId,
        memoryType: payload.memoryType,
        scopeType: record.scopeType,
        scopeRefId: record.scopeRefId,
        status: record.status,
        title: payload.title,
        content: payload.content,
        summary: record.summary,
        importance: payload.importance,
        confidence: payload.confidence,
        sourceType: payload.sourceType,
        sourceId: payload.sourceId,
        evidence: payload.evidence,
        createdById: record.createdById,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

function buildSummary(input: {
    summary?: string | null
    title: string
    content: string
}): string {
    const explicitSummary = readString(input.summary)
    if (explicitSummary) {
        return truncateText(explicitSummary, 500)
    }

    return truncateText(`${input.title}: ${input.content}`, 500)
}

export async function createProjectManagerMemory(
    input: CreateProjectManagerMemoryInput,
    db: ProjectManagerMemoryDbClient = prisma
): Promise<ProjectManagerMemorySummary> {
    const delegate = getProjectManagerMemoryDelegate(db)
    const payload = normalizeProjectManagerMemoryPayload(input)

    if (input.dedupe !== false) {
        const existing = await delegate.findFirst({
            where: {
                workspaceId: input.workspaceId,
                projectId: input.projectId ?? null,
                taskId: input.taskId ?? null,
                scopeType: payload.memoryType,
                status: input.status ?? 'ACTIVE',
                memoryPayload: {
                    path: ['title'],
                    equals: payload.title,
                },
            },
            orderBy: [
                { updatedAt: 'desc' },
                { createdAt: 'desc' },
            ],
            select: {
                id: true,
            },
        }) as { id: string } | null

        if (existing) {
            const updated = await delegate.update({
                where: {
                    id: existing.id,
                },
                data: {
                    phaseId: input.phaseId ?? null,
                    taskId: input.taskId ?? null,
                    scopeRefId: input.projectId ?? input.workspaceId,
                    summary: buildSummary({
                        summary: input.summary,
                        title: payload.title,
                        content: payload.content,
                    }),
                    memoryPayload: toPrismaJsonValue(payload),
                    createdById: input.createdById ?? null,
                },
                select: PROJECT_MANAGER_MEMORY_SELECT,
            }) as ProjectManagerMemoryRecord

            return summarizeProjectManagerMemory(updated)
        }
    }

    const created = await delegate.create({
        data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId ?? null,
            phaseId: input.phaseId ?? null,
            taskId: input.taskId ?? null,
            scopeType: payload.memoryType,
            scopeRefId: input.projectId ?? input.workspaceId,
            status: input.status ?? 'ACTIVE',
            summary: buildSummary({
                summary: input.summary,
                title: payload.title,
                content: payload.content,
            }),
            memoryPayload: toPrismaJsonValue(payload),
            createdById: input.createdById ?? null,
        },
        select: PROJECT_MANAGER_MEMORY_SELECT,
    }) as ProjectManagerMemoryRecord

    return summarizeProjectManagerMemory(created)
}

export async function listProjectManagerMemories(
    input: ListProjectManagerMemoriesInput,
    db: ProjectManagerMemoryDbClient = prisma
): Promise<ProjectManagerMemorySummary[]> {
    const delegate = getProjectManagerMemoryDelegate(db)
    const scopeFilter = input.projectId
        ? (input.includeWorkspaceLevel === false
            ? { projectId: input.projectId }
            : {
                OR: [
                    { projectId: input.projectId },
                    { projectId: null, scopeRefId: input.workspaceId },
                ],
            })
        : { projectId: null }

    const records = await delegate.findMany({
        where: {
            workspaceId: input.workspaceId,
            status: input.status ?? 'ACTIVE',
            ...scopeFilter,
            ...(input.memoryTypes && input.memoryTypes.length > 0
                ? { scopeType: { in: input.memoryTypes } }
                : {}),
        },
        orderBy: [
            { updatedAt: 'desc' },
            { createdAt: 'desc' },
        ],
        take: input.limit ?? 12,
        select: PROJECT_MANAGER_MEMORY_SELECT,
    }) as ProjectManagerMemoryRecord[]

    return records.map(summarizeProjectManagerMemory)
}

function formatSource(memory: ProjectManagerMemorySummary): string {
    const source = memory.sourceId
        ? `${memory.sourceType}/${memory.sourceId}`
        : memory.sourceType

    return memory.memoryType === PROJECT_MANAGER_MEMORY_TYPES.DECISION
        ? ` 来源：${source}。`
        : ''
}

export function formatProjectManagerMemoriesForPrompt(
    memories: ProjectManagerMemorySummary[]
): string {
    if (memories.length === 0) {
        return ''
    }

    const lines = [
        '## AI 项目经理项目工作记忆',
        '以下是 AI 项目经理围绕当前项目沉淀的结构化工作记忆。它们用于理解目标、约束、风险、决策和协作偏好，但不能替代项目、阶段、任务等真实业务数据；如发生冲突，以当前项目主数据为准。',
        '',
    ]

    for (const memory of memories) {
        const label = MEMORY_TYPE_LABELS[memory.memoryType] ?? memory.memoryType
        const confidence = Math.round(memory.confidence * 100)
        lines.push(
            `- [${label}] ${memory.title}：${memory.content}（重要度 ${memory.importance}/5，置信度 ${confidence}%）。${formatSource(memory)}`
        )
    }

    lines.push('')
    lines.push('使用规则：优先参考高重要度、高置信度记忆；低置信度记忆只作为线索。不要把记忆内容直接改写为项目事实，除非用户明确确认。')

    return lines.join('\n')
}

export async function getProjectManagerMemoryPrompt(
    input: {
        workspaceId: string
        projectId?: string | null
        limit?: number
    },
    db: ProjectManagerMemoryDbClient = prisma
): Promise<string> {
    const memories = await listProjectManagerMemories({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        limit: input.limit ?? 12,
    }, db)

    return formatProjectManagerMemoriesForPrompt(memories)
}
