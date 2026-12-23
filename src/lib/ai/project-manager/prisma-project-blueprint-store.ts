import { prisma } from '@/lib/prisma'
import { toPrismaJsonValue } from '@/lib/ai/runtime/runtime-json'

type ProjectBlueprintDelegate = {
    findFirst: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
}

type ProjectBlueprintDbClient = unknown

type ProjectBlueprintRecord = {
    id: string
    workspaceId: string
    projectId: string | null
    status: string
    version: number
    summary: string | null
    payload: unknown
    createdById: string | null
    appliedAt: Date | null
    createdAt: Date
    updatedAt: Date
}

export type ProjectBlueprintSnapshot = {
    id: string
    workspaceId: string
    projectId: string | null
    status: string
    version: number
    summary: string | null
    payload: unknown
    createdById: string | null
    appliedAt: string | null
    createdAt: string
    updatedAt: string
}

export type CreateProjectBlueprintSnapshotInput = {
    workspaceId: string
    projectId?: string | null
    status?: string
    summary?: string | null
    payload: unknown
    createdById?: string | null
    appliedAt?: Date | null
}

const PROJECT_BLUEPRINT_SELECT = {
    id: true,
    workspaceId: true,
    projectId: true,
    status: true,
    version: true,
    summary: true,
    payload: true,
    createdById: true,
    appliedAt: true,
    createdAt: true,
    updatedAt: true,
} as const

function getProjectBlueprintDelegate(db: ProjectBlueprintDbClient): ProjectBlueprintDelegate {
    const delegate = (db as { projectBlueprint?: ProjectBlueprintDelegate }).projectBlueprint
    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 ProjectBlueprint 模型，请先完成生成或迁移。')
    }

    return delegate
}

function summarizeProjectBlueprint(record: ProjectBlueprintRecord): ProjectBlueprintSnapshot {
    return {
        id: record.id,
        workspaceId: record.workspaceId,
        projectId: record.projectId,
        status: record.status,
        version: record.version,
        summary: record.summary,
        payload: record.payload,
        createdById: record.createdById,
        appliedAt: record.appliedAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

export async function createProjectBlueprintSnapshot(
    input: CreateProjectBlueprintSnapshotInput,
    db: ProjectBlueprintDbClient = prisma
): Promise<ProjectBlueprintSnapshot> {
    const delegate = getProjectBlueprintDelegate(db)
    const versionScope = input.projectId
        ? { projectId: input.projectId }
        : { workspaceId: input.workspaceId, projectId: null }

    const latest = await delegate.findFirst({
        where: versionScope,
        orderBy: [
            { version: 'desc' },
            { createdAt: 'desc' },
        ],
        select: {
            version: true,
        },
    }) as { version: number } | null

    const created = await delegate.create({
        data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId ?? null,
            status: input.status ?? 'DRAFT',
            version: (latest?.version ?? 0) + 1,
            summary: input.summary ?? null,
            payload: toPrismaJsonValue(input.payload),
            createdById: input.createdById ?? null,
            appliedAt: input.appliedAt ?? null,
        },
        select: PROJECT_BLUEPRINT_SELECT,
    }) as ProjectBlueprintRecord

    return summarizeProjectBlueprint(created)
}

export async function getLatestProjectBlueprint(
    input: {
        workspaceId: string
        projectId?: string | null
    },
    db: ProjectBlueprintDbClient = prisma
): Promise<ProjectBlueprintSnapshot | null> {
    const delegate = getProjectBlueprintDelegate(db)
    const record = await delegate.findFirst({
        where: input.projectId
            ? { projectId: input.projectId }
            : { workspaceId: input.workspaceId, projectId: null },
        orderBy: [
            { version: 'desc' },
            { createdAt: 'desc' },
        ],
        select: PROJECT_BLUEPRINT_SELECT,
    }) as ProjectBlueprintRecord | null

    return record ? summarizeProjectBlueprint(record) : null
}
