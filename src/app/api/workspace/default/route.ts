import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from '@/lib/current-user'

export const dynamic = 'force-dynamic'

export async function GET() {
    try {
        const currentUser = await getCurrentDbUser()
        if (!currentUser) {
            return NextResponse.json(
                { error: STALE_SESSION_MESSAGE },
                { status: 401 }
            )
        }

        const user = await prisma.user.findUnique({
            where: { id: currentUser.id },
            select: {
                defaultWorkspaceId: true,
                defaultWorkspace: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        ownerId: true,
                    },
                },
            },
        })

        if (user?.defaultWorkspaceId && user.defaultWorkspace) {
            const membership = await prisma.workspaceMember.findUnique({
                where: {
                    userId_workspaceId: {
                        userId: currentUser.id,
                        workspaceId: user.defaultWorkspaceId,
                    },
                },
                select: { role: true },
            })

            const isOwner = user.defaultWorkspace.ownerId === currentUser.id

            if (membership || isOwner) {
                return NextResponse.json({
                    workspaceId: user.defaultWorkspace.id,
                    userId: currentUser.id,
                    workspaceName: user.defaultWorkspace.name,
                    workspace: {
                        id: user.defaultWorkspace.id,
                        name: user.defaultWorkspace.name,
                        slug: user.defaultWorkspace.slug,
                        role: membership?.role ?? 'OWNER',
                    },
                    isPersonal: false,
                })
            }

            await prisma.user.update({
                where: { id: currentUser.id },
                data: { defaultWorkspaceId: null },
            })
        }

        const [ownedWorkspace, membership] = await Promise.all([
            prisma.workspace.findFirst({
                where: { ownerId: currentUser.id },
                select: {
                    id: true,
                    name: true,
                    slug: true,
                },
                orderBy: { createdAt: 'asc' },
            }),
            prisma.workspaceMember.findFirst({
                where: { userId: currentUser.id },
                include: {
                    workspace: {
                        select: {
                            id: true,
                            name: true,
                            slug: true,
                        },
                    },
                },
                orderBy: { joinedAt: 'asc' },
            }),
        ])

        if (ownedWorkspace) {
            return NextResponse.json({
                workspaceId: ownedWorkspace.id,
                userId: currentUser.id,
                workspaceName: ownedWorkspace.name,
                workspace: {
                    id: ownedWorkspace.id,
                    name: ownedWorkspace.name,
                    slug: ownedWorkspace.slug,
                    role: 'OWNER',
                },
                isPersonal: false,
            })
        }

        if (!membership) {
            return NextResponse.json({
                workspaceId: null,
                userId: currentUser.id,
                workspaceName: '个人空间',
                isPersonal: true,
            })
        }

        return NextResponse.json({
            workspaceId: membership.workspace.id,
            userId: currentUser.id,
            workspaceName: membership.workspace.name,
            workspace: {
                id: membership.workspace.id,
                name: membership.workspace.name,
                slug: membership.workspace.slug,
                role: membership.role,
            },
            isPersonal: false,
        })
    } catch (error) {
        console.error('Failed to get default workspace:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
