'use server'

import { Prisma, ProjectStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { assertDocumentEditLockOwner } from '@/lib/documents/edit-lock'

export interface DocFolderResult<T = unknown> {
    success: boolean
    data?: T
    error?: string
}

export interface PersonalDocItem {
    id: string
    title: string
    docType: string
    tags: string[]
    createdAt: Date
    updatedAt: Date
    projectId: string | null
    project: { id: string; name: string; color?: string | null } | null
}

export interface ProjectDocItem extends PersonalDocItem {
    authorId: string
    author: {
        id: string
        name: string | null
        email: string
    }
}

export interface ProjectDocGroup {
    id: string
    name: string
    color?: string | null
    documents: ProjectDocItem[]
}

export interface PersonalFolderItem {
    id: string
    name: string
    documents: PersonalDocItem[]
    createdAt: Date
}

export interface PersonalDocsData {
    folders: PersonalFolderItem[]
    rootDocuments: PersonalDocItem[]
}

// Workspace 上下文类型（用于文档查询）
export type DocContext =
    | { type: 'PERSONAL'; workspaceId?: string }
    | { type: 'TEAM'; workspaceId: string }

function resolveVisibleProjectIds(
    accessibleProjectIds: string[] | undefined,
    selectedProjectIds?: string[] | null
): string[] | undefined {
    if (selectedProjectIds === null) {
        return []
    }

    if (!selectedProjectIds?.length) {
        return accessibleProjectIds
    }

    if (accessibleProjectIds === undefined) {
        return selectedProjectIds
    }

    return selectedProjectIds.filter(projectId => accessibleProjectIds.includes(projectId))
}

function buildOwnedDocProjectVisibility(
    accessibleProjectIds: string[],
    selectedProjectIds?: string[] | null
): Prisma.DocumentWhereInput {
    if (selectedProjectIds === null) {
        return { projectId: null }
    }

    if (selectedProjectIds?.length) {
        const visibleProjectIds = selectedProjectIds.filter(projectId => accessibleProjectIds.includes(projectId))

        return {
            projectId: { in: visibleProjectIds },
            project: {
                deletedAt: null,
                status: { not: ProjectStatus.DELETED },
            },
        }
    }

    if (accessibleProjectIds.length === 0) {
        return { projectId: null }
    }

    return {
        OR: [
            { projectId: null },
            {
                projectId: { in: accessibleProjectIds },
                project: {
                    deletedAt: null,
                    status: { not: ProjectStatus.DELETED },
                },
            },
        ],
    }
}

/**
 * 创建文档文件夹
 * @param name 文件夹名称
 * @param context 上下文（可选），用于确定是个人文件夹还是团队文件夹
 */
export async function createPersonalFolder(
    name: string,
    context?: DocContext
): Promise<DocFolderResult<{ id: string }>> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 根据上下文确定 teamId
        const teamId = context?.type === 'TEAM' ? context.workspaceId : null

        // 检查名称是否已存在（在同一上下文中）
        const existing = await prisma.docFolder.findFirst({
            where: {
                ownerId: session.user.id,
                name,
                teamId: teamId,
            },
        })

        if (existing) {
            return { success: false, error: '文件夹名称已存在' }
        }

        const folder = await prisma.docFolder.create({
            data: {
                name,
                ownerId: session.user.id,
                teamId: teamId,
            },
        })

        revalidatePath('/')

        return { success: true, data: folder }
    } catch (error) {
        console.error('Create folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '创建文件夹失败',
        }
    }
}

/**
 * 重命名个人文档文件夹
 */
export async function renamePersonalFolder(
    id: string,
    name: string
): Promise<DocFolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 验证所有权
        const folder = await prisma.docFolder.findUnique({
            where: { id },
        })

        if (!folder || folder.ownerId !== session.user.id) {
            return { success: false, error: '文件夹不存在或无权限' }
        }

        const updated = await prisma.docFolder.update({
            where: { id },
            data: { name },
        })

        revalidatePath('/')

        return { success: true, data: updated }
    } catch (error) {
        console.error('Rename personal folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '重命名文件夹失败',
        }
    }
}

/**
 * 删除个人文档文件夹
 * 文件夹内的文档会移到根目录
 */
export async function deletePersonalFolder(id: string): Promise<DocFolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 验证所有权
        const folder = await prisma.docFolder.findUnique({
            where: { id },
        })

        if (!folder || folder.ownerId !== session.user.id) {
            return { success: false, error: '文件夹不存在或无权限' }
        }

        // 将文件夹内的文档移到根目录
        await prisma.document.updateMany({
            where: { docFolderId: id },
            data: { docFolderId: null },
        })

        // 删除文件夹
        await prisma.docFolder.delete({
            where: { id },
        })

        revalidatePath('/')

        return { success: true }
    } catch (error) {
        console.error('Delete personal folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '删除文件夹失败',
        }
    }
}

/**
 * 移动文档到个人文件夹
 */
export async function moveDocToPersonalFolder(
    docId: string,
    folderId: string | null
): Promise<DocFolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 验证文档所有权
        const doc = await prisma.document.findUnique({
            where: { id: docId },
        })

        if (!doc || doc.authorId !== session.user.id) {
            return { success: false, error: '文档不存在或无权限' }
        }

        await assertDocumentEditLockOwner(docId, session.user.id)

        // 如果指定了文件夹，验证文件夹所有权
        if (folderId) {
            const folder = await prisma.docFolder.findUnique({
                where: { id: folderId },
            })

            if (!folder || folder.ownerId !== session.user.id) {
                return { success: false, error: '文件夹不存在或无权限' }
            }
        }

        const updated = await prisma.document.update({
            where: { id: docId },
            data: { docFolderId: folderId },
        })

        revalidatePath('/')

        return { success: true, data: updated }
    } catch (error) {
        console.error('Move doc to personal folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '移动文档失败',
        }
    }
}

/**
 * 获取当前用户的文档（包含文件夹和根目录文档）
 * @param context 上下文类型：PERSONAL 或 TEAM
 */
export async function getPersonalDocs(context?: DocContext): Promise<DocFolderResult<PersonalDocsData>> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 根据上下文类型确定查询条件
        const isTeamContext = context?.type === 'TEAM' && context.workspaceId
        const workspaceId = context?.workspaceId
        const teamId = isTeamContext ? context.workspaceId : null

        // 如果没有 workspaceId，返回空结果（确保数据隔离）
        if (!workspaceId) {
            return {
                success: true,
                data: { folders: [], rootDocuments: [] }
            }
        }

        // 构建文档过滤条件（始终按 workspaceId 过滤）
        const documentWhereClause = { workspaceId: workspaceId }

        // 获取文件夹及其文档
        const folders = await prisma.docFolder.findMany({
            where: {
                ownerId: session.user.id,
                teamId: teamId, // 个人空间为 null，团队空间为具体 workspaceId
            },
            include: {
                documents: {
                    where: documentWhereClause,
                    select: {
                        id: true,
                        title: true,
                        docType: true,
                        tags: true,
                        createdAt: true,
                        updatedAt: true,
                        projectId: true,
                        project: {
                            select: { id: true, name: true },
                        },
                    },
                    orderBy: { updatedAt: 'desc' },
                },
            },
            orderBy: { createdAt: 'asc' },
        })

        // 获取根目录的文档（没有在任何文件夹中）
        // 按 workspaceId 过滤，确保数据隔离
        const rootDocumentsWhere: Prisma.DocumentWhereInput = {
            authorId: session.user.id,
            docFolderId: null,
            projectId: null, // 不属于任何项目的文档
        }

        // 如果有 workspaceId，按其过滤
        if (workspaceId) {
            rootDocumentsWhere.workspaceId = workspaceId
        }

        const rootDocuments = await prisma.document.findMany({
            where: rootDocumentsWhere,
            select: {
                id: true,
                title: true,
                docType: true,
                tags: true,
                createdAt: true,
                updatedAt: true,
                projectId: true,
                project: {
                    select: { id: true, name: true },
                },
            },
            orderBy: { updatedAt: 'desc' },
        })

        const data: PersonalDocsData = {
            folders: folders.map(f => ({
                id: f.id,
                name: f.name,
                documents: f.documents,
                createdAt: f.createdAt,
            })),
            rootDocuments,
        }

        return { success: true, data }
    } catch (error) {
        console.error('Get personal docs error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取文档失败',
        }
    }
}

export interface AllDocsData extends PersonalDocsData {
    projectGroups: ProjectDocGroup[]
}

// 文档筛选条件
export interface DocFilterValues {
    projectId?: string[] | null  // null 表示只看非项目文档
    datePreset?: 'today' | 'week' | 'month' | 'all'
}

/**
 * 获取所有文档（包括项目文档）
 * @param context 上下文类型：PERSONAL 或 TEAM
 * @param filters 筛选条件
 */
export async function getAllDocsWithProjects(
    context?: DocContext,
    filters?: DocFilterValues
): Promise<DocFolderResult<AllDocsData>> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        const isTeamContext = context?.type === 'TEAM' && context.workspaceId
        const workspaceId = context?.workspaceId
        const teamId = isTeamContext ? context.workspaceId : null

        if (!workspaceId) {
            return {
                success: true,
                data: { folders: [], rootDocuments: [], projectGroups: [] }
            }
        }

        // 构建日期过滤条件
        let dateFilter: { createdAt?: { gte: Date } } = {}
        if (filters?.datePreset && filters.datePreset !== 'all') {
            const now = new Date()
            let startDate: Date
            switch (filters.datePreset) {
                case 'today':
                    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
                    break
                case 'week':
                    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
                    break
                case 'month':
                    startDate = new Date(now.getFullYear(), now.getMonth(), 1)
                    break
                default:
                    startDate = new Date(0)
            }
            dateFilter = { createdAt: { gte: startDate } }
        }

        const [projectMemberships, ownedProjects] = await Promise.all([
            prisma.projectMember.findMany({
                where: { userId: session.user.id },
                select: { projectId: true },
            }),
            prisma.project.findMany({
                where: { ownerId: session.user.id, workspaceId },
                select: { id: true },
            }),
        ])
        const memberProjectIds = projectMemberships.map(pm => pm.projectId)
        const ownedProjectIds = ownedProjects.map(project => project.id)
        const accessibleProjectIds = [...new Set([...memberProjectIds, ...ownedProjectIds])]

        const visibleProjectIds = resolveVisibleProjectIds(accessibleProjectIds, filters?.projectId)
        const ownedDocProjectVisibility = buildOwnedDocProjectVisibility(
            accessibleProjectIds,
            filters?.projectId
        )

        // 获取文件夹及其文档
        const folders = await prisma.docFolder.findMany({
            where: {
                ownerId: session.user.id,
                teamId: teamId,
            },
            include: {
                documents: {
                    where: {
                        authorId: session.user.id,
                        workspaceId: workspaceId,
                        deletedAt: null,
                        ...dateFilter,
                        ...ownedDocProjectVisibility,
                    },
                    select: {
                        id: true,
                        title: true,
                        docType: true,
                        tags: true,
                        createdAt: true,
                        updatedAt: true,
                        projectId: true,
                        project: {
                            select: { id: true, name: true, color: true },
                        },
                    },
                    orderBy: { updatedAt: 'desc' },
                },
            },
            orderBy: { createdAt: 'asc' },
        })

        // 获取根目录文档
        const [rootDocuments, sharedProjectDocs] = await Promise.all([
            prisma.document.findMany({
                where: {
                    authorId: session.user.id,
                    workspaceId: workspaceId,
                    docFolderId: null,
                    deletedAt: null,
                    ...dateFilter,
                    ...ownedDocProjectVisibility,
                },
                select: {
                    id: true,
                    title: true,
                    docType: true,
                    tags: true,
                    createdAt: true,
                    updatedAt: true,
                    projectId: true,
                    project: {
                        select: { id: true, name: true, color: true },
                    },
                },
                orderBy: { updatedAt: 'desc' },
            }),
            visibleProjectIds && visibleProjectIds.length > 0
                ? prisma.document.findMany({
                    where: {
                        workspaceId: workspaceId,
                        deletedAt: null,
                        projectId: { in: visibleProjectIds },
                        project: {
                            deletedAt: null,
                            status: { not: ProjectStatus.DELETED },
                        },
                        ...dateFilter,
                    },
                    select: {
                        id: true,
                        title: true,
                        docType: true,
                        tags: true,
                        createdAt: true,
                        updatedAt: true,
                        projectId: true,
                        project: {
                            select: { id: true, name: true, color: true },
                        },
                        authorId: true,
                        author: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                            },
                        },
                    },
                    orderBy: { updatedAt: 'desc' },
                })
                : Promise.resolve([]),
        ])

        const projectGroupMap = new Map<string, ProjectDocGroup>()

        for (const doc of sharedProjectDocs) {
            if (!doc.project) {
                continue
            }

            if (!projectGroupMap.has(doc.project.id)) {
                projectGroupMap.set(doc.project.id, {
                    id: doc.project.id,
                    name: doc.project.name,
                    color: doc.project.color,
                    documents: [],
                })
            }

            projectGroupMap.get(doc.project.id)!.documents.push({
                id: doc.id,
                title: doc.title,
                docType: doc.docType,
                tags: doc.tags,
                createdAt: doc.createdAt,
                updatedAt: doc.updatedAt,
                projectId: doc.projectId,
                project: doc.project,
                authorId: doc.authorId,
                author: doc.author,
            })
        }

        const projectGroups = Array.from(projectGroupMap.values()).sort((a, b) =>
            a.name.localeCompare(b.name, 'zh-Hans-CN')
        )

        const data: AllDocsData = {
            folders: folders.map(f => ({
                id: f.id,
                name: f.name,
                documents: f.documents,
                createdAt: f.createdAt,
            })),
            rootDocuments,
            projectGroups,
        }

        return { success: true, data }
    } catch (error) {
        console.error('Get all docs with projects error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取文档失败',
        }
    }
}

/**
 * 获取当前工作区的项目列表（用于筛选）
 */
export async function getProjectsForDocFilter(
    workspaceId: string
): Promise<DocFolderResult<{ id: string; name: string; color?: string | null }[]>> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        const projects = await prisma.project.findMany({
            where: {
                workspaceId,
                deletedAt: null,
                status: { not: 'DELETED' },
                OR: [
                    { ownerId: session.user.id },
                    { members: { some: { userId: session.user.id } } },
                ],
            },
            select: {
                id: true,
                name: true,
                color: true,
            },
            orderBy: { name: 'asc' },
        })

        return { success: true, data: projects }
    } catch (error) {
        console.error('Get projects for filter error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取项目列表失败',
        }
    }
}
