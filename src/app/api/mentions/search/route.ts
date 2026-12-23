/**
 * @ Mention 实体搜索 API
 * 
 * GET /api/mentions/search?q=xxx&types=project,document
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import type { MentionEntity, MentionType } from '@/lib/ai/mentions'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
    try {
        // 验证登录
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: '未登录' }, { status: 401 })
        }

        const searchParams = req.nextUrl.searchParams
        const query = searchParams.get('q') || ''
        const typesParam = searchParams.get('types') || 'project,document,user,task,agent'
        const limit = parseInt(searchParams.get('limit') || '10')
        const workspaceId = searchParams.get('workspaceId')

        const types = typesParam.split(',').filter(Boolean) as MentionType[]
        const results: MentionEntity[] = []

        // 并行搜索各类实体
        const searchPromises: Promise<void>[] = []

        // 搜索项目
        if (types.includes('project')) {
            searchPromises.push(
                searchProjects(query, limit, workspaceId).then(projects => {
                    results.push(...projects)
                })
            )
        }

        // 搜索文档
        if (types.includes('document')) {
            searchPromises.push(
                searchDocuments(query, limit, workspaceId).then(documents => {
                    results.push(...documents)
                })
            )
        }

        // 搜索用户
        if (types.includes('user')) {
            searchPromises.push(
                searchUsers(query, limit, workspaceId).then(users => {
                    results.push(...users)
                })
            )
        }

        // 搜索任务
        if (types.includes('task')) {
            searchPromises.push(
                searchTasks(query, limit, workspaceId).then(tasks => {
                    results.push(...tasks)
                })
            )
        }

        // 搜索智能成员
        if (types.includes('agent')) {
            searchPromises.push(
                searchAgents(query, limit, session.user.id, workspaceId).then(agents => {
                    results.push(...agents)
                })
            )
        }

        await Promise.all(searchPromises)

        // 按相关性排序（名称精确匹配优先）
        results.sort((a, b) => {
            const aExact = a.name.toLowerCase() === query.toLowerCase()
            const bExact = b.name.toLowerCase() === query.toLowerCase()
            if (aExact && !bExact) return -1
            if (!aExact && bExact) return 1
            return 0
        })

        return NextResponse.json({
            success: true,
            results: results.slice(0, limit)
        })
    } catch (error) {
        console.error('Mention search error:', error)
        return NextResponse.json(
            { error: '搜索失败' },
            { status: 500 }
        )
    }
}

// ============================================
// 搜索函数
// ============================================

async function searchProjects(
    query: string,
    limit: number,
    workspaceId?: string | null
): Promise<MentionEntity[]> {
    const where: Record<string, unknown> = {
        deletedAt: null, // 排除已删除的项目
    }

    if (query) {
        where.OR = [
            { name: { contains: query, mode: 'insensitive' } },
            { clientName: { contains: query, mode: 'insensitive' } }
        ]
    }

    if (workspaceId) {
        where.workspaceId = workspaceId
    }

    // 使用 _count 一次性获取任务和文档数量，避免 N+1 查询
    const projects = await prisma.project.findMany({
        where,
        select: {
            id: true,
            name: true,
            status: true,
            clientName: true,
            _count: {
                select: {
                    tasks: true,
                    documents: true
                }
            }
        },
        take: limit,
        orderBy: { updatedAt: 'desc' }
    })

    return projects.map(p => ({
        id: p.id,
        type: 'project' as const,
        name: p.name,
        icon: '📁',
        description: p.clientName || `${p._count.tasks} 任务`,
        metadata: {
            status: p.status,
            clientName: p.clientName || undefined,
            taskCount: p._count.tasks,
            documentCount: p._count.documents
        }
    }))
}

async function searchDocuments(
    query: string,
    limit: number,
    workspaceId?: string | null
): Promise<MentionEntity[]> {
    const where: Record<string, unknown> = {
        deletedAt: null, // 排除已删除的文档
    }

    if (query) {
        where.title = { contains: query, mode: 'insensitive' }
    }

    if (workspaceId) {
        where.workspaceId = workspaceId
    }

    const documents = await prisma.document.findMany({
        where,
        select: {
            id: true,
            title: true,
            updatedAt: true,
            content: true,
            project: {
                select: {
                    id: true,
                    name: true
                }
            }
        },
        take: limit,
        orderBy: { updatedAt: 'desc' }
    })

    return documents.map(d => ({
        id: d.id,
        type: 'document' as const,
        name: d.title,
        icon: '📄',
        description: d.project?.name || '未关联项目',
        metadata: {
            projectId: d.project?.id,
            projectName: d.project?.name,
            updatedAt: d.updatedAt.toISOString(),
            contentLength: typeof d.content === 'string' ? d.content.length : (d.content ? JSON.stringify(d.content).length : 0)
        }
    }))
}

async function searchUsers(
    query: string,
    limit: number,
    workspaceId?: string | null
): Promise<MentionEntity[]> {
    const where: Record<string, unknown> = {}

    if (query) {
        where.OR = [
            { name: { contains: query, mode: 'insensitive' } },
            { email: { contains: query, mode: 'insensitive' } }
        ]
    }

    // 如果有 workspaceId，只搜索该工作区的成员
    if (workspaceId) {
        where.memberships = {
            some: { workspaceId }
        }
    }

    const users = await prisma.user.findMany({
        where,
        select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            memberships: {
                select: {
                    role: true,
                    workspaceId: true
                },
                take: 1
            }
        },
        take: limit
    })

    return users.map(u => ({
        id: u.id,
        type: 'user' as const,
        name: u.name || u.email.split('@')[0],
        icon: '👤',
        description: u.email,
        metadata: {
            email: u.email,
            role: u.memberships[0]?.role,
            avatarUrl: u.avatarUrl || undefined
        }
    }))
}

async function searchTasks(
    query: string,
    limit: number,
    workspaceId?: string | null
): Promise<MentionEntity[]> {
    const where: Record<string, unknown> = {
        deletedAt: null, // 排除已删除的任务
    }

    if (query) {
        where.title = { contains: query, mode: 'insensitive' }
    }

    if (workspaceId) {
        where.workspaceId = workspaceId
    }

    const tasks = await prisma.task.findMany({
        where,
        select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            project: {
                select: {
                    id: true,
                    name: true
                }
            }
        },
        take: limit,
        orderBy: { updatedAt: 'desc' }
    })

    return tasks.map(t => ({
        id: t.id,
        type: 'task' as const,
        name: t.title,
        icon: '✅',
        description: t.project?.name || '未关联项目',
        metadata: {
            projectId: t.project?.id || '',
            projectName: t.project?.name,
            status: t.status,
            priority: t.priority || undefined
        }
    }))
}

async function searchAgents(
    query: string,
    limit: number,
    userId: string,
    workspaceId?: string | null
): Promise<MentionEntity[]> {
    let workspaceIds: string[] = []

    if (workspaceId) {
        const workspace = await prisma.workspace.findFirst({
            where: {
                id: workspaceId,
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            select: { id: true },
        })

        if (!workspace) {
            return []
        }

        workspaceIds = [workspace.id]
    } else {
        const workspaces = await prisma.workspace.findMany({
            where: {
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            select: { id: true },
            take: 20,
        })

        workspaceIds = workspaces.map(workspace => workspace.id)
    }

    if (workspaceIds.length === 0) {
        return []
    }

    const agents = await prisma.aiEmployee.findMany({
        where: {
            workspaceId: { in: workspaceIds },
            status: 'ACTIVE',
            ...(query ? {
                OR: [
                    { name: { contains: query, mode: 'insensitive' } },
                    { code: { contains: query, mode: 'insensitive' } },
                    { roleTitle: { contains: query, mode: 'insensitive' } },
                    { description: { contains: query, mode: 'insensitive' } },
                ],
            } : {}),
        },
        select: {
            id: true,
            name: true,
            code: true,
            roleTitle: true,
            description: true,
        },
        take: limit,
        orderBy: [
            { createdAt: 'asc' },
            { name: 'asc' },
        ],
    })

    return agents.map(agent => ({
        id: agent.id,
        type: 'agent' as const,
        name: agent.name,
        icon: '🤖',
        description: agent.roleTitle || agent.description || `代码: ${agent.code}`,
        metadata: {
            code: agent.code,
            roleTitle: agent.roleTitle,
            description: agent.description,
            source: 'ai_member',
        },
    }))
}
