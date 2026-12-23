import { prisma } from '@/lib/prisma'

export type WorkspaceBootstrapTeam = {
    id: string
    name: string
    slug: string | null
    plan: string
    planExpiresAt: Date | null
    role: string
}

export type WorkspaceBootstrapData = {
    userId: string
    workspaces: WorkspaceBootstrapTeam[]
    workspaceId: string | null
    workspaceName: string
    workspace: WorkspaceBootstrapTeam | null
    isPersonal: boolean
}

export async function getWorkspaceBootstrapForUser(userId: string): Promise<WorkspaceBootstrapData> {
    const [user, ownedWorkspaces, memberships] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: { defaultWorkspaceId: true },
        }),
        prisma.workspace.findMany({
            where: { ownerId: userId },
            select: {
                id: true,
                name: true,
                slug: true,
                plan: true,
                planExpiresAt: true,
            },
            orderBy: { createdAt: 'asc' },
        }),
        prisma.workspaceMember.findMany({
            where: { userId },
            include: {
                workspace: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        plan: true,
                        planExpiresAt: true,
                    },
                },
            },
            orderBy: { joinedAt: 'asc' },
        }),
    ])

    const workspaceMap = new Map<string, WorkspaceBootstrapTeam>()

    for (const workspace of ownedWorkspaces) {
        workspaceMap.set(workspace.id, {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            plan: workspace.plan,
            planExpiresAt: workspace.planExpiresAt,
            role: 'OWNER',
        })
    }

    for (const membership of memberships) {
        if (workspaceMap.has(membership.workspace.id)) continue

        workspaceMap.set(membership.workspace.id, {
            id: membership.workspace.id,
            name: membership.workspace.name,
            slug: membership.workspace.slug,
            plan: membership.workspace.plan,
            planExpiresAt: membership.workspace.planExpiresAt,
            role: membership.role,
        })
    }

    const workspaces = Array.from(workspaceMap.values())
    const defaultWorkspace = user?.defaultWorkspaceId
        ? workspaces.find((workspace) => workspace.id === user.defaultWorkspaceId) ?? null
        : null
    const selectedWorkspace = defaultWorkspace ?? workspaces[0] ?? null

    if (user?.defaultWorkspaceId && !defaultWorkspace) {
        await prisma.user.update({
            where: { id: userId },
            data: { defaultWorkspaceId: null },
        })
    }

    return {
        userId,
        workspaces,
        workspaceId: selectedWorkspace?.id ?? null,
        workspaceName: selectedWorkspace?.name ?? '个人空间',
        workspace: selectedWorkspace,
        isPersonal: !selectedWorkspace,
    }
}
