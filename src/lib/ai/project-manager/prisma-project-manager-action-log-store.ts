import { prisma } from '@/lib/prisma'
import { toPrismaJsonValue } from '@/lib/ai/runtime/runtime-json'

type ProjectManagerActionLogDelegate = {
    findMany: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
}

type ProjectManagerActionLogDbClient = unknown

type ProjectManagerActionLogRecord = {
    id: string
    workspaceId: string
    projectId: string | null
    blueprintId: string | null
    proposalId: string | null
    employeeId: string | null
    actionType: string
    actionStatus: string
    summary: string | null
    actionPayload: unknown
    createdById: string | null
    createdAt: Date
    updatedAt: Date
}

export type ProjectManagerActionLogSummary = {
    id: string
    workspaceId: string
    projectId: string | null
    blueprintId: string | null
    proposalId: string | null
    employeeId: string | null
    actionType: string
    actionStatus: string
    summary: string | null
    actionPayload: unknown
    createdById: string | null
    createdAt: string
    updatedAt: string
}

export type CreateProjectManagerActionLogInput = {
    workspaceId: string
    projectId?: string | null
    blueprintId?: string | null
    proposalId?: string | null
    employeeId?: string | null
    actionType: string
    actionStatus?: string
    summary?: string | null
    actionPayload?: unknown
    createdById?: string | null
}

const PROJECT_MANAGER_ACTION_LOG_SELECT = {
    id: true,
    workspaceId: true,
    projectId: true,
    blueprintId: true,
    proposalId: true,
    employeeId: true,
    actionType: true,
    actionStatus: true,
    summary: true,
    actionPayload: true,
    createdById: true,
    createdAt: true,
    updatedAt: true,
} as const

function getProjectManagerActionLogDelegate(
    db: ProjectManagerActionLogDbClient
): ProjectManagerActionLogDelegate {
    const delegate = (db as {
        projectManagerActionLog?: ProjectManagerActionLogDelegate
    }).projectManagerActionLog

    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 ProjectManagerActionLog 模型，请先完成生成或迁移。')
    }

    return delegate
}

function summarizeProjectManagerActionLog(
    record: ProjectManagerActionLogRecord
): ProjectManagerActionLogSummary {
    return {
        id: record.id,
        workspaceId: record.workspaceId,
        projectId: record.projectId,
        blueprintId: record.blueprintId,
        proposalId: record.proposalId,
        employeeId: record.employeeId,
        actionType: record.actionType,
        actionStatus: record.actionStatus,
        summary: record.summary,
        actionPayload: record.actionPayload,
        createdById: record.createdById,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

export async function createProjectManagerActionLog(
    input: CreateProjectManagerActionLogInput,
    db: ProjectManagerActionLogDbClient = prisma
): Promise<ProjectManagerActionLogSummary> {
    const delegate = getProjectManagerActionLogDelegate(db)
    const created = await delegate.create({
        data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId ?? null,
            blueprintId: input.blueprintId ?? null,
            proposalId: input.proposalId ?? null,
            employeeId: input.employeeId ?? null,
            actionType: input.actionType,
            actionStatus: input.actionStatus ?? 'COMPLETED',
            summary: input.summary ?? null,
            actionPayload: input.actionPayload === undefined
                ? undefined
                : toPrismaJsonValue(input.actionPayload),
            createdById: input.createdById ?? null,
        },
        select: PROJECT_MANAGER_ACTION_LOG_SELECT,
    }) as ProjectManagerActionLogRecord

    return summarizeProjectManagerActionLog(created)
}

export async function listRecentProjectManagerActionLogs(
    input: {
        workspaceId: string
        projectId?: string | null
        limit?: number
    },
    db: ProjectManagerActionLogDbClient = prisma
): Promise<ProjectManagerActionLogSummary[]> {
    const delegate = getProjectManagerActionLogDelegate(db)
    const records = await delegate.findMany({
        where: {
            workspaceId: input.workspaceId,
            ...(input.projectId ? { projectId: input.projectId } : {}),
        },
        orderBy: [
            { createdAt: 'desc' },
        ],
        take: input.limit ?? 20,
        select: PROJECT_MANAGER_ACTION_LOG_SELECT,
    }) as ProjectManagerActionLogRecord[]

    return records.map(summarizeProjectManagerActionLog)
}
