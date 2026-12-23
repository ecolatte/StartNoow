'use server'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'

/**
 * 引用项类型
 */
export interface MentionItem {
    id: string
    type: 'agent' | 'project' | 'document' | 'task' | 'member' | 'client'
    name: string
    icon?: string
    color?: string
    meta?: string  // 额外信息，如项目状态、任务结束日期等
    metadata?: Record<string, unknown> // 结构化元数据，用于 AI 上下文
}

type WorkspaceMentionSource = {
    id: string
    members: Array<{
        user: {
            id: string
            name: string | null
            email: string | null
            avatarUrl: string | null
        } | null
    }>
    owner: {
        id: string
        name: string | null
        email: string | null
        avatarUrl: string | null
    } | null
}

/**
 * 分类引用数据
 */
export interface CategorizedMentions {
    agents: MentionItem[]
    projects: MentionItem[]
    documents: MentionItem[]
    tasks: MentionItem[]
    members: MentionItem[]
    clients: MentionItem[]
}

/**
 * 获取分类引用数据
 * 包括虚拟员工、最近项目、最近文档、未完成任务、团队成员、客户
 * @param query 搜索关键词
 * @param workspaceId 可选：指定工作区ID，如果提供则只查询该工作区的数据
 */
export async function getCategorizedMentions(query: string = '', workspaceId?: string): Promise<CategorizedMentions> {
    const session = await auth()
    const userId = session?.user?.id

    const builtInAgents: MentionItem[] = [
        {
            id: 'my-assistant',
            type: 'agent',
            name: '我的助手',
            meta: '意图识别、任务分流',
            metadata: {
                source: 'built_in_agent',
            },
        },
        {
            id: 'project',
            type: 'agent',
            name: '项目经理',
            meta: 'WBS分解、进度规划',
            metadata: {
                roleId: 'project-manager',
                source: 'built_in_agent',
            },
        },
        {
            id: 'legal',
            type: 'agent',
            name: '法务总监',
            meta: '合同审核、风险评估',
            metadata: {
                roleId: 'legal-advisor',
                source: 'built_in_agent',
            },
        },
        {
            id: 'operations',
            type: 'agent',
            name: '运营专家',
            meta: '营销策划、文案创作',
            metadata: {
                roleId: 'operations-specialist',
                source: 'built_in_agent',
            },
        },
    ]

    // 如果未登录，只返回 agents
    if (!userId) {
        return {
            agents: filterByQuery(builtInAgents, query),
            projects: [],
            documents: [],
            tasks: [],
            members: [],
            clients: [],
        }
    }

    // 确定要查询的工作区 IDs
    let workspaceIds: string[] = []
    let workspaces: WorkspaceMentionSource[] = []

    if (workspaceId) {
        // 如果指定了工作区ID，验证用户是否有访问权限
        const workspace = await prisma.workspace.findFirst({
            where: {
                id: workspaceId,
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            include: {
                members: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                avatarUrl: true,
                            }
                        }
                    }
                },
                owner: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        avatarUrl: true,
                    }
                }
            }
        })

        if (workspace) {
            workspaceIds = [workspace.id]
            workspaces = [workspace]
        }
    } else {
        // 没有指定工作区ID，获取用户可访问的所有工作空间
        workspaces = await prisma.workspace.findMany({
            where: {
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            include: {
                members: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                avatarUrl: true,
                            }
                        }
                    }
                },
                owner: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        avatarUrl: true,
                    }
                }
            }
        })
        workspaceIds = workspaces.map(ws => ws.id)
    }

    if (workspaceIds.length === 0) {
        return {
            agents: filterByQuery(builtInAgents, query),
            projects: [],
            documents: [],
            tasks: [],
            members: [],
            clients: [],
        }
    }


    const lowerQuery = query.toLowerCase()
    const aiEmployees = await prisma.aiEmployee.findMany({
        where: {
            workspaceId: { in: workspaceIds },
            status: 'ACTIVE',
            ...(lowerQuery ? {
                OR: [
                    { name: { contains: lowerQuery, mode: 'insensitive' as const } },
                    { code: { contains: lowerQuery, mode: 'insensitive' as const } },
                    { roleTitle: { contains: lowerQuery, mode: 'insensitive' as const } },
                    { description: { contains: lowerQuery, mode: 'insensitive' as const } },
                ],
            } : {}),
        },
        orderBy: [
            { createdAt: 'asc' },
            { name: 'asc' },
        ],
        take: 20,
        select: {
            id: true,
            workspaceId: true,
            code: true,
            name: true,
            roleTitle: true,
            description: true,
        },
    })

    // 构造成员列表（合并所有工作区的成员）
    const allMembers: MentionItem[] = []
    const addedMemberIds = new Set<string>()

    // 1. 添加 "@所有人"
    allMembers.push({
        id: 'all',
        type: 'member',
        name: '所有人',
        meta: '通知团队所有成员'
    })

    // 2. 遍历所有工作区，添加成员（去重）
    for (const workspace of workspaces) {
        // 添加 Owner
        if (workspace.owner && !addedMemberIds.has(workspace.owner.id)) {
            addedMemberIds.add(workspace.owner.id)
            allMembers.push({
                id: workspace.owner.id,
                type: 'member',
                name: workspace.owner.name || workspace.owner.email || 'Unknown User',
                meta: workspace.owner.email || undefined,
                icon: workspace.owner.avatarUrl || undefined
            })
        }

        // 添加其他成员
        workspace.members.forEach((member: { user: { id: string; name: string | null; email: string | null; avatarUrl: string | null } | null }) => {
            if (member.user && !addedMemberIds.has(member.user.id)) {
                addedMemberIds.add(member.user.id)
                allMembers.push({
                    id: member.user.id,
                    type: 'member',
                    name: member.user.name || member.user.email || 'Unknown User',
                    meta: member.user.email || undefined,
                    icon: member.user.avatarUrl || undefined
                })
            }
        })
    }

    // 并行查询
    const [projects, documents, tasks, clients] = await Promise.all([
        // 最近活跃的 5 个项目
        prisma.project.findMany({
            where: {
                workspaceId: { in: workspaceIds },
                deletedAt: null, // 排除已删除的项目
                ...(lowerQuery ? {
                    name: { contains: lowerQuery, mode: 'insensitive' as const }
                } : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: 5,
            select: {
                id: true,
                name: true,
                number: true,
                identifier: true,
                status: true,
                client: {
                    select: { name: true }
                },
                _count: {
                    select: { tasks: true, documents: true }
                }
            },
        }),

        // 最近编辑的 5 个文档
        // 包含：工作区文档 OR 当前用户的个人文档（projectId=null）
        prisma.document.findMany({
            where: {
                deletedAt: null, // 排除已删除的文档
                OR: [
                    { workspaceId: { in: workspaceIds } }, // 团队文档
                    { authorId: userId }, // 用户创作的文档
                ],
                ...(lowerQuery ? {
                    title: { contains: lowerQuery, mode: 'insensitive' as const }
                } : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: 5,
            select: {
                id: true,
                title: true,
                updatedAt: true,
                project: {
                    select: { name: true, id: true }
                },
            },
        }),

        // 最近的 5 个未完成任务
        prisma.task.findMany({
            where: {
                workspaceId: { in: workspaceIds },
                deletedAt: null, // 排除已删除的任务
                status: { not: 'DONE' },
                ...(lowerQuery ? {
                    title: { contains: lowerQuery, mode: 'insensitive' as const }
                } : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: 5,
            select: {
                id: true,
                title: true,
                number: true,
                status: true,
                priority: true,
                dueDate: true,
                projectId: true,
                project: {
                    select: { name: true }
                },
            },
        }),

        // 最近的 5 个客户
        optionalFeaturesEnabled ? prisma.client.findMany({
            where: {
                workspaceId: { in: workspaceIds },
                ...(lowerQuery ? {
                    name: { contains: lowerQuery, mode: 'insensitive' as const }
                } : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: 5,
            select: {
                id: true,
                name: true,
                industry: true,
                region: true,
                phone: true,
                contacts: {
                    where: { isPrimary: true },
                    take: 1,
                    select: {
                        name: true,
                        email: true,
                    }
                }
            },
        }) : [],
    ])

    return {
        agents: aiEmployees.map((employee) => ({
                id: employee.id,
                type: 'agent' as const,
                name: employee.name,
                meta: employee.roleTitle || employee.description || `代码: ${employee.code}`,
                metadata: {
                    code: employee.code,
                    roleTitle: employee.roleTitle,
                    description: employee.description,
                    workspaceId: employee.workspaceId,
                    source: 'ai_member',
                },
            })),
        projects: projects.map(p => ({
            id: p.id,
            type: 'project' as const,
            name: p.name,
            meta: p.status === 'STARTED' ? '进行中' : p.status === 'COMPLETED' ? '已完成' : '已暂停',
            metadata: {
                status: p.status,
                clientName: p.client?.name,
                taskCount: p._count.tasks,
                documentCount: p._count.documents,
                code: p.number ? `p${p.number}` : undefined,
            }
        })),
        documents: documents.map(d => ({
            id: d.id,
            type: 'document' as const,
            name: d.title,
            meta: d.project?.name,
            metadata: {
                projectId: d.project?.id,
                projectName: d.project?.name,
                updatedAt: d.updatedAt.toISOString(),
            }
        })),
        tasks: tasks.map(t => ({
            id: t.id,
            type: 'task' as const,
            name: t.title,
            meta: t.dueDate
                ? new Date(t.dueDate).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
                : t.project?.name,
            metadata: {
                projectId: t.projectId,
                projectName: t.project?.name,
                status: t.status,
                priority: t.priority,
                dueDate: t.dueDate?.toISOString(),
                code: `t${t.number}`,
            }
        })),
        members: filterByQuery(allMembers, query),
        clients: clients.map(c => {
            const primaryContact = c.contacts[0]
            return {
                id: c.id,
                type: 'client' as const,
                name: c.name,
                meta: [c.industry, c.region].filter(Boolean).join(' · '),
                metadata: {
                    industry: c.industry,
                    region: c.region,
                    phone: c.phone,
                    contactName: primaryContact?.name,
                    contactEmail: primaryContact?.email,
                }
            }
        }),
    }
}

/**
 * 按查询过滤项目
 */
function filterByQuery(items: MentionItem[], query: string): MentionItem[] {
    if (!query) return items
    const lowerQuery = query.toLowerCase()
    return items.filter(item =>
        item.name.toLowerCase().includes(lowerQuery) ||
        item.id.toLowerCase().includes(lowerQuery)
    )
}

/**
 * 验证 mention 引用的实体是否存在
 * @param mentions 要验证的 mention 列表 [{id, type}]
 * @returns 返回每个 mention 的存在状态 {[id]: boolean}
 */
export async function validateMentions(
    mentions: { id: string; type: string }[]
): Promise<Record<string, boolean>> {
    if (!mentions || mentions.length === 0) return {}

    const result: Record<string, boolean> = {}

    // 按类型分组
    const byType: Record<string, string[]> = {}
    mentions.forEach(m => {
        const type = m.type === 'doc' ? 'document' : m.type
        if (!byType[type]) byType[type] = []
        byType[type].push(m.id)
    })

    // 批量查询每种类型
    const queries: Promise<void>[] = []

    // 文档
    if (byType['document']?.length) {
        queries.push(
            prisma.document.findMany({
                where: { id: { in: byType['document'] } },
                select: { id: true }
            }).then(docs => {
                const existingIds = new Set(docs.map(d => d.id))
                byType['document'].forEach(id => {
                    result[id] = existingIds.has(id)
                })
            })
        )
    }

    // 项目
    if (byType['project']?.length) {
        queries.push(
            prisma.project.findMany({
                where: { id: { in: byType['project'] } },
                select: { id: true }
            }).then(projects => {
                const existingIds = new Set(projects.map(p => p.id))
                byType['project'].forEach(id => {
                    result[id] = existingIds.has(id)
                })
            })
        )
    }

    // 任务
    if (byType['task']?.length) {
        queries.push(
            prisma.task.findMany({
                where: { id: { in: byType['task'] } },
                select: { id: true }
            }).then(tasks => {
                const existingIds = new Set(tasks.map(t => t.id))
                byType['task'].forEach(id => {
                    result[id] = existingIds.has(id)
                })
            })
        )
    }

    // 成员 (用户)
    if (byType['member']?.length) {
        queries.push(
            prisma.user.findMany({
                where: { id: { in: byType['member'] } },
                select: { id: true }
            }).then(users => {
                const existingIds = new Set(users.map(u => u.id))
                byType['member'].forEach(id => {
                    // 'all' 是特殊的，始终存在
                    result[id] = id === 'all' || existingIds.has(id)
                })
            })
        )
    }

    // 客户
    if (optionalFeaturesEnabled && byType['client']?.length) {
        queries.push(
            prisma.client.findMany({
                where: { id: { in: byType['client'] } },
                select: { id: true }
            }).then(clients => {
                const existingIds = new Set(clients.map(c => c.id))
                byType['client'].forEach(id => {
                    result[id] = existingIds.has(id)
                })
            })
        )
    }

    //智能成员
    if (byType['agent']?.length) {
        queries.push(
            prisma.aiEmployee.findMany({
                where: { id: { in: byType['agent'] } },
                select: { id: true }
            }).then(employees => {
                const existingIds = new Set(employees.map(employee => employee.id))
                byType['agent'].forEach(id => {
                    result[id] = existingIds.has(id)
                })
            })
        )
    }

    await Promise.all(queries)

    return result
}
