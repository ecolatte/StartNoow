import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { pickAvailableProjectColor, planProjectColorRepairs } from '@/lib/project-colors'

type ProjectColorDbClient = Prisma.TransactionClient | typeof prisma

function getActiveWorkspaceProjectWhere(workspaceId: string, excludeProjectId?: string) {
    return {
        workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' as const },
        ...(excludeProjectId ? { NOT: { id: excludeProjectId } } : {}),
    }
}

export async function getNextWorkspaceProjectColor(
    workspaceId: string,
    client: ProjectColorDbClient = prisma,
    preferredColor?: string | null,
    excludeProjectId?: string
) {
    const projects = await client.project.findMany({
        where: getActiveWorkspaceProjectWhere(workspaceId, excludeProjectId),
        select: { color: true },
    })

    return pickAvailableProjectColor(
        projects.map(project => project.color),
        preferredColor
    )
}

export async function ensureWorkspaceProjectColors(
    workspaceId: string,
    client: ProjectColorDbClient = prisma
) {
    const projects = await client.project.findMany({
        where: getActiveWorkspaceProjectWhere(workspaceId),
        orderBy: [
            { createdAt: 'asc' },
            { id: 'asc' },
        ],
        select: {
            id: true,
            color: true,
        },
    })

    const updates = planProjectColorRepairs(projects)
    if (updates.length === 0) {
        return []
    }

    await Promise.all(
        updates.map(({ id, color }) =>
            client.project.update({
                where: { id },
                data: { color },
            })
        )
    )

    return updates
}
