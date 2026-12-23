import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { checkProjectPermission } from '@/lib/permissions/permission'

export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const hasPermission = await checkProjectPermission(session.user.id, params.id, 'PROJECT', 'READ')
        if (!hasPermission) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }

        const project = await prisma.project.findUnique({
            where: { id: params.id },
            include: {
                client: {
                    select: { id: true, name: true }
                },
                members: {
                    where: { role: 'OWNER' },
                    take: 1,
                    include: {
                        user: { select: { id: true, name: true } }
                    }
                }
            }
        })

        if (!project) {
            return NextResponse.json({ error: 'Project not found' }, { status: 404 })
        }

        return NextResponse.json({
            id: project.id,
            name: project.name,
            description: project.description,
            summary: project.summary,
            icon: project.icon,
            color: project.color,
            status: project.status,
            health: project.health,
            startDate: project.startDate,
            endDate: project.endDate,
            client: project.client,
            owner: project.members[0]?.user || null,
        })
    } catch (error) {
        console.error('Error fetching project:', error)
        return NextResponse.json(
            { error: 'Failed to fetch project' },
            { status: 500 }
        )
    }
}
