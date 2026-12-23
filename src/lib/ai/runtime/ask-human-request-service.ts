import { prisma } from '@/lib/prisma'
import { toPrismaJsonValue } from './runtime-json'

type AskHumanRequestDelegate = {
    findMany: (args: unknown) => Promise<unknown>
    findFirst: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
    update: (args: unknown) => Promise<unknown>
}

type AskHumanDbClient = unknown

type AskHumanOption = {
    value: string
    label: string
    description?: string
}

type AskHumanRequestRecord = {
    id: string
    taskId: string
    runId: string | null
    attemptId: string | null
    type: string
    status: string
    title: string
    question: string
    contextSummary: string | null
    impactSummary: string | null
    blockerCode: string | null
    optionsPayload: unknown
    recommendedOptionValue: string | null
    createdAt: Date
    updatedAt: Date
}

export type OpenAskHumanRequestSummary = {
    id: string
    taskId: string
    runId: string | null
    attemptId: string | null
    type: string
    status: string
    title: string
    question: string
    contextSummary: string | null
    impactSummary: string | null
    blockerCode: string | null
    options: AskHumanOption[]
    recommendedOptionValue: string | null
    createdAt: string
    updatedAt: string
}

export type EnsureAskHumanRequestInput = {
    workspaceId: string
    projectId?: string | null
    taskId: string
    runId?: string | null
    attemptId?: string | null
    executionThreadId?: string | null
    employeeId?: string | null
    type: string
    title: string
    question: string
    contextSummary?: string | null
    impactSummary?: string | null
    blockerCode?: string | null
    options?: AskHumanOption[]
    recommendedOptionValue?: string | null
}

const ASK_HUMAN_SELECT = {
    id: true,
    taskId: true,
    runId: true,
    attemptId: true,
    type: true,
    status: true,
    title: true,
    question: true,
    contextSummary: true,
    impactSummary: true,
    blockerCode: true,
    optionsPayload: true,
    recommendedOptionValue: true,
    createdAt: true,
    updatedAt: true,
} as const

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function getAskHumanRequestDelegate(db: AskHumanDbClient): AskHumanRequestDelegate {
    const delegate = (db as { askHumanRequest?: AskHumanRequestDelegate }).askHumanRequest
    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 AskHumanRequest 模型，请先完成生成或迁移。')
    }

    return delegate
}

function readOptions(value: unknown): AskHumanOption[] {
    if (!Array.isArray(value)) {
        return []
    }

    const normalized: Array<AskHumanOption | null> = value.map((item) => {
            const record = asRecord(item)
            const value = readString(record?.value)
            const label = readString(record?.label)

            if (!value || !label) {
                return null
            }

            return {
                value,
                label,
                description: readString(record?.description) ?? undefined,
            } satisfies AskHumanOption
        })

    return normalized.filter((item): item is AskHumanOption => item !== null)
}

function normalizeOptions(options: AskHumanOption[] | undefined): AskHumanOption[] {
    if (!options || options.length === 0) {
        return []
    }

    return options
        .map<AskHumanOption>((option) => ({
            value: option.value.trim(),
            label: option.label.trim(),
            description: option.description?.trim() || undefined,
        }))
        .filter(option => option.value.length > 0 && option.label.length > 0)
}

export function summarizeAskHumanRequest(
    record: AskHumanRequestRecord
): OpenAskHumanRequestSummary {
    return {
        id: record.id,
        taskId: record.taskId,
        runId: record.runId,
        attemptId: record.attemptId,
        type: record.type,
        status: record.status,
        title: record.title,
        question: record.question,
        contextSummary: record.contextSummary,
        impactSummary: record.impactSummary,
        blockerCode: record.blockerCode,
        options: readOptions(record.optionsPayload),
        recommendedOptionValue: record.recommendedOptionValue,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

export async function listOpenTaskAskHumanRequests(
    taskId: string,
    db: AskHumanDbClient = prisma
): Promise<OpenAskHumanRequestSummary[]> {
    const delegate = getAskHumanRequestDelegate(db)
    const records = await delegate.findMany({
        where: {
            taskId,
            status: 'OPEN',
        },
        orderBy: [
            { createdAt: 'asc' },
        ],
        select: ASK_HUMAN_SELECT,
    }) as AskHumanRequestRecord[]

    return records.map(summarizeAskHumanRequest)
}

export async function ensureAskHumanRequest(
    input: EnsureAskHumanRequestInput,
    db: AskHumanDbClient = prisma
): Promise<OpenAskHumanRequestSummary> {
    const delegate = getAskHumanRequestDelegate(db)
    const options = normalizeOptions(input.options)
    const existing = await delegate.findFirst({
        where: {
            taskId: input.taskId,
            runId: input.runId ?? null,
            attemptId: input.attemptId ?? null,
            status: 'OPEN',
            type: input.type,
            title: input.title,
            question: input.question,
            blockerCode: input.blockerCode ?? null,
        },
        orderBy: [
            { createdAt: 'desc' },
        ],
        select: ASK_HUMAN_SELECT,
    }) as AskHumanRequestRecord | null

    if (existing) {
        return summarizeAskHumanRequest(existing)
    }

    const created = await delegate.create({
        data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId ?? null,
            taskId: input.taskId,
            runId: input.runId ?? null,
            attemptId: input.attemptId ?? null,
            executionThreadId: input.executionThreadId ?? null,
            employeeId: input.employeeId ?? null,
            type: input.type,
            status: 'OPEN',
            title: input.title,
            question: input.question,
            contextSummary: input.contextSummary ?? null,
            impactSummary: input.impactSummary ?? null,
            blockerCode: input.blockerCode ?? null,
            optionsPayload: options.length > 0 ? toPrismaJsonValue(options) : undefined,
            recommendedOptionValue: input.recommendedOptionValue ?? null,
        },
        select: ASK_HUMAN_SELECT,
    }) as AskHumanRequestRecord

    return summarizeAskHumanRequest(created)
}

export async function resolveAskHumanRequest(
    input: {
        requestId: string
        taskId: string
        resolvedByUserId: string
        response: string
        selectedOptionValue?: string | null
    },
    db: AskHumanDbClient = prisma
) {
    const delegate = getAskHumanRequestDelegate(db)
    const response = input.response.trim()
    if (!response && !input.selectedOptionValue) {
        throw new Error('需要至少提供答复内容或选择一个建议选项')
    }

    const request = await delegate.findFirst({
        where: {
            id: input.requestId,
            taskId: input.taskId,
            status: 'OPEN',
        },
        select: ASK_HUMAN_SELECT,
    }) as AskHumanRequestRecord | null

    if (!request) {
        throw new Error('未找到待处理的 Ask Human 请求')
    }

    const resolvedAt = new Date()
    const resolutionPayload = {
        response: response || undefined,
        selectedOptionValue: input.selectedOptionValue ?? undefined,
    }

    await delegate.update({
        where: { id: input.requestId },
        data: {
            status: 'RESOLVED',
            resolvedAt,
            resolvedByUserId: input.resolvedByUserId,
            resolutionSummary: response || `选择了建议选项：${input.selectedOptionValue}`,
            resolutionPayload: toPrismaJsonValue(resolutionPayload),
        },
    })

    return {
        id: input.requestId,
        status: 'RESOLVED',
        resolvedAt: resolvedAt.toISOString(),
    }
}

export function buildAskHumanRequestInputFromBlocker(
    context: {
        workspaceId: string
        projectId?: string | null
        taskId: string
        runId: string
        attemptId: string
        executionThreadId?: string | null
        employeeId?: string | null
    },
    blocker: {
        code: string
        summary: string
        needsAskHuman?: boolean
        suggestedAskHumanType?: string | null
        askHuman?: {
            type?: string | null
            title?: string | null
            question?: string | null
            contextSummary?: string | null
            impactSummary?: string | null
            options?: AskHumanOption[]
            recommendedOptionValue?: string | null
        } | null
        fallbackRecommendation?: string | null
    }
): EnsureAskHumanRequestInput | null {
    const askHuman = blocker.askHuman ?? null
    const shouldCreate = Boolean(
        blocker.needsAskHuman
        || askHuman
        || blocker.fallbackRecommendation === 'ASK_HUMAN'
    )

    if (!shouldCreate) {
        return null
    }

    const type =
        askHuman?.type
        ?? blocker.suggestedAskHumanType
        ?? 'BLOCKER_RESOLUTION'
    const title =
        askHuman?.title
        ?? `需要用户确认：${blocker.summary}`
    const question =
        askHuman?.question
        ?? blocker.summary

    return {
        ...context,
        type,
        title,
        question,
        contextSummary: askHuman?.contextSummary ?? null,
        impactSummary: askHuman?.impactSummary ?? null,
        blockerCode: blocker.code,
        options: askHuman?.options ?? [],
        recommendedOptionValue: askHuman?.recommendedOptionValue ?? null,
    }
}
