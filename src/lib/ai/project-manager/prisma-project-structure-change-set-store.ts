import { prisma } from '@/lib/prisma'
import { toPrismaJsonValue } from '@/lib/ai/runtime/runtime-json'

type ProjectStructureChangeSetDelegate = {
    findFirst: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
}

type ProjectStructureChangeSetDbClient = unknown

type ProjectStructureChangeSetRecord = {
    id: string
    workspaceId: string
    projectId: string
    blueprintId: string | null
    status: string
    summary: string | null
    changePayload: unknown
    createdById: string | null
    appliedAt: Date | null
    createdAt: Date
    updatedAt: Date
}

export type ProjectStructureChangeSetSummary = {
    id: string
    workspaceId: string
    projectId: string
    blueprintId: string | null
    status: string
    summary: string | null
    changePayload: unknown
    createdById: string | null
    appliedAt: string | null
    createdAt: string
    updatedAt: string
}

export type CreateProjectStructureChangeSetInput = {
    workspaceId: string
    projectId: string
    blueprintId?: string | null
    status?: string
    summary?: string | null
    changePayload: unknown
    createdById?: string | null
    appliedAt?: Date | null
}

const PROJECT_STRUCTURE_CHANGE_SET_SELECT = {
    id: true,
    workspaceId: true,
    projectId: true,
    blueprintId: true,
    status: true,
    summary: true,
    changePayload: true,
    createdById: true,
    appliedAt: true,
    createdAt: true,
    updatedAt: true,
} as const

function getProjectStructureChangeSetDelegate(
    db: ProjectStructureChangeSetDbClient
): ProjectStructureChangeSetDelegate {
    const delegate = (db as {
        projectStructureChangeSet?: ProjectStructureChangeSetDelegate
    }).projectStructureChangeSet

    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 ProjectStructureChangeSet 模型，请先完成生成或迁移。')
    }

    return delegate
}

function summarizeProjectStructureChangeSet(
    record: ProjectStructureChangeSetRecord
): ProjectStructureChangeSetSummary {
    return {
        id: record.id,
        workspaceId: record.workspaceId,
        projectId: record.projectId,
        blueprintId: record.blueprintId,
        status: record.status,
        summary: record.summary,
        changePayload: record.changePayload,
        createdById: record.createdById,
        appliedAt: record.appliedAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

export async function createProjectStructureChangeSet(
    input: CreateProjectStructureChangeSetInput,
    db: ProjectStructureChangeSetDbClient = prisma
): Promise<ProjectStructureChangeSetSummary> {
    const delegate = getProjectStructureChangeSetDelegate(db)
    const created = await delegate.create({
        data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            blueprintId: input.blueprintId ?? null,
            status: input.status ?? 'PENDING',
            summary: input.summary ?? null,
            changePayload: toPrismaJsonValue(input.changePayload),
            createdById: input.createdById ?? null,
            appliedAt: input.appliedAt ?? null,
        },
        select: PROJECT_STRUCTURE_CHANGE_SET_SELECT,
    }) as ProjectStructureChangeSetRecord

    return summarizeProjectStructureChangeSet(created)
}

export async function getLatestProjectStructureChangeSet(
    projectId: string,
    db: ProjectStructureChangeSetDbClient = prisma
): Promise<ProjectStructureChangeSetSummary | null> {
    const delegate = getProjectStructureChangeSetDelegate(db)
    const record = await delegate.findFirst({
        where: { projectId },
        orderBy: [
            { createdAt: 'desc' },
        ],
        select: PROJECT_STRUCTURE_CHANGE_SET_SELECT,
    }) as ProjectStructureChangeSetRecord | null

    return record ? summarizeProjectStructureChangeSet(record) : null
}
