'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { assertDocumentEditLockOwner } from '@/lib/documents/edit-lock'

export interface FolderResult {
    success: boolean
    data?: any
    error?: string
}

export interface FolderWithChildren {
    id: string
    name: string
    parentId: string | null
    order: number
    children: FolderWithChildren[]
    documents: {
        id: string
        title: string
        docType: string
        tags: string[]
        updatedAt: Date
    }[]
}

/**
 * 获取工作空间的文件夹树结构
 */
export async function getFolderTree(): Promise<FolderResult> {
    try {
        const session = await auth()

        // 获取用户的工作空间
        let workspace = null
        if (session?.user?.id) {
            const membership = await prisma.workspaceMember.findFirst({
                where: { userId: session.user.id },
                include: { workspace: true },
            })
            if (membership) {
                workspace = membership.workspace
            }
        }

        // 如果没有工作空间，尝试获取默认工作空间
        if (!workspace) {
            workspace = await prisma.workspace.findFirst({
                where: { slug: 'default' },
            })
        }

        if (!workspace) {
            return { success: true, data: { folders: [], rootDocuments: [] } }
        }

        // 获取所有文件夹
        const folders = await prisma.folder.findMany({
            where: { workspaceId: workspace.id },
            include: {
                documents: {
                    select: {
                        id: true,
                        title: true,
                        docType: true,
                        tags: true,
                        updatedAt: true,
                    },
                    orderBy: { updatedAt: 'desc' },
                },
            },
            orderBy: { order: 'asc' },
        })

        // 获取根目录的文档（没有文件夹的文档）
        const rootDocuments = await prisma.document.findMany({
            where: {
                workspaceId: workspace.id,
                folderId: null,
            },
            select: {
                id: true,
                title: true,
                docType: true,
                tags: true,
                updatedAt: true,
                project: {
                    select: { id: true, name: true },
                },
            },
            orderBy: { updatedAt: 'desc' },
        })

        // 构建树结构
        const folderMap = new Map<string, FolderWithChildren>()
        const rootFolders: FolderWithChildren[] = []

        // 初始化所有文件夹
        folders.forEach(folder => {
            folderMap.set(folder.id, {
                id: folder.id,
                name: folder.name,
                parentId: folder.parentId,
                order: folder.order,
                children: [],
                documents: folder.documents,
            })
        })

        // 构建层级关系
        folders.forEach(folder => {
            const folderNode = folderMap.get(folder.id)!
            if (folder.parentId) {
                const parent = folderMap.get(folder.parentId)
                if (parent) {
                    parent.children.push(folderNode)
                }
            } else {
                rootFolders.push(folderNode)
            }
        })

        // 递归排序子文件夹
        const sortChildren = (folders: FolderWithChildren[]) => {
            folders.sort((a, b) => a.order - b.order)
            folders.forEach(folder => sortChildren(folder.children))
        }
        sortChildren(rootFolders)

        return {
            success: true,
            data: {
                folders: rootFolders,
                rootDocuments,
            },
        }
    } catch (error) {
        console.error('Get folder tree error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取文件夹结构失败',
        }
    }
}

/**
 * 创建文件夹
 */
export async function createFolder(
    name: string,
    parentId?: string | null
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取用户的工作空间
        let workspace = null
        if (session?.user?.id) {
            const membership = await prisma.workspaceMember.findFirst({
                where: { userId: session.user.id },
                include: { workspace: true },
            })
            if (membership) {
                workspace = membership.workspace
            }
        }

        if (!workspace) {
            workspace = await prisma.workspace.findFirst({
                where: { slug: 'default' },
            })
        }

        if (!workspace) {
            return { success: false, error: '团队不存在' }
        }

        // 检查权限：需要 DOCUMENT CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            workspace.id,
            'DOCUMENT',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限创建文件夹' }
        }

        // 获取同级文件夹的最大 order
        const maxOrderFolder = await prisma.folder.findFirst({
            where: {
                workspaceId: workspace.id,
                parentId: parentId || null,
            },
            orderBy: { order: 'desc' },
        })

        const folder = await prisma.folder.create({
            data: {
                name,
                parentId: parentId || null,
                workspaceId: workspace.id,
                order: (maxOrderFolder?.order ?? -1) + 1,
            },
        })

        revalidatePath('/docs')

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
 * 重命名文件夹
 */
export async function renameFolder(
    id: string,
    name: string
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文件夹信息以检查权限
        const existingFolder = await prisma.folder.findUnique({
            where: { id },
            select: { workspaceId: true },
        })
        if (!existingFolder) {
            return { success: false, error: '文件夹不存在' }
        }

        // 检查权限：需要 DOCUMENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingFolder.workspaceId,
            'DOCUMENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文件夹' }
        }

        const folder = await prisma.folder.update({
            where: { id },
            data: { name },
        })

        revalidatePath('/docs')

        return { success: true, data: folder }
    } catch (error) {
        console.error('Rename folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '重命名文件夹失败',
        }
    }
}

/**
 * 递归获取所有子文件夹 ID
 */
async function getAllDescendantFolderIds(folderId: string): Promise<string[]> {
    const children = await prisma.folder.findMany({
        where: { parentId: folderId },
        select: { id: true },
    })

    let ids = children.map((c) => c.id)

    for (const childId of ids) {
        const descendants = await getAllDescendantFolderIds(childId)
        ids = [...ids, ...descendants]
    }

    return ids
}

/**
 * 删除文件夹（包含子文件夹和文档）
 */
export async function deleteFolder(id: string): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文件夹信息以检查权限
        const existingFolder = await prisma.folder.findUnique({
            where: { id },
            select: { workspaceId: true },
        })
        if (!existingFolder) {
            return { success: false, error: '文件夹不存在' }
        }

        // 检查权限：需要 DOCUMENT DELETE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingFolder.workspaceId,
            'DOCUMENT',
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限删除文件夹' }
        }

        const descendantIds = await getAllDescendantFolderIds(id)
        const allFolderIds = [id, ...descendantIds]

        // 删除这些文件夹内的所有文档
        await prisma.document.deleteMany({
            where: { folderId: { in: allFolderIds } },
        })

        // 删除文件夹（会级联删除子文件夹）
        await prisma.folder.delete({
            where: { id },
        })

        revalidatePath('/docs')

        return { success: true }
    } catch (error) {
        console.error('Delete folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '删除文件夹失败',
        }
    }
}

/**
 * 移动文件夹
 */
export async function moveFolder(
    id: string,
    newParentId: string | null
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文件夹信息以检查权限
        const existingFolder = await prisma.folder.findUnique({
            where: { id },
            select: { workspaceId: true },
        })
        if (!existingFolder) {
            return { success: false, error: '文件夹不存在' }
        }

        // 检查权限：需要 DOCUMENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingFolder.workspaceId,
            'DOCUMENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限移动文件夹' }
        }

        // 检查是否会形成循环引用
        if (newParentId) {
            let currentParent = newParentId
            while (currentParent) {
                if (currentParent === id) {
                    return { success: false, error: '不能将文件夹移动到自己的子文件夹中' }
                }
                const parent = await prisma.folder.findUnique({
                    where: { id: currentParent },
                    select: { parentId: true },
                })
                currentParent = parent?.parentId || ''
            }
        }

        const folder = await prisma.folder.update({
            where: { id },
            data: { parentId: newParentId },
        })

        revalidatePath('/docs')

        return { success: true, data: folder }
    } catch (error) {
        console.error('Move folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '移动文件夹失败',
        }
    }
}

/**
 * 移动文档到文件夹
 */
export async function moveDocumentToFolder(
    documentId: string,
    folderId: string | null
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id: documentId },
            select: { workspaceId: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限：需要 DOCUMENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingDoc.workspaceId,
            'DOCUMENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限移动文档' }
        }

        await assertDocumentEditLockOwner(documentId, session.user.id)

        const doc = await prisma.document.update({
            where: { id: documentId },
            data: { folderId },
        })

        revalidatePath('/docs')

        return { success: true, data: doc }
    } catch (error) {
        console.error('Move document error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '移动文档失败',
        }
    }
}

/**
 * 更新文档标签
 */
export async function updateDocumentTags(
    documentId: string,
    tags: string[]
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id: documentId },
            select: { workspaceId: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限：需要 DOCUMENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingDoc.workspaceId,
            'DOCUMENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档标签' }
        }

        await assertDocumentEditLockOwner(documentId, session.user.id)

        const doc = await prisma.document.update({
            where: { id: documentId },
            data: { tags },
        })

        revalidatePath('/docs')

        return { success: true, data: doc }
    } catch (error) {
        console.error('Update document tags error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '更新标签失败',
        }
    }
}

/**
 * 更新文档类型
 */
export async function updateDocumentType(
    documentId: string,
    docType: 'GENERAL' | 'CONTRACT'
): Promise<FolderResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id: documentId },
            select: { workspaceId: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限：需要 DOCUMENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingDoc.workspaceId,
            'DOCUMENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档类型' }
        }

        await assertDocumentEditLockOwner(documentId, session.user.id)

        const doc = await prisma.document.update({
            where: { id: documentId },
            data: { docType },
        })

        revalidatePath('/docs')

        return { success: true, data: doc }
    } catch (error) {
        console.error('Update document type error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '更新文档类型失败',
        }
    }
}

/**
 * 获取或创建默认的"个人文件"文件夹
 */
export async function getOrCreateDefaultFolder(): Promise<FolderResult> {
    try {
        const session = await auth()

        // 获取用户的工作空间
        let workspace = null
        if (session?.user?.id) {
            const membership = await prisma.workspaceMember.findFirst({
                where: { userId: session.user.id },
                include: { workspace: true },
            })
            if (membership) {
                workspace = membership.workspace
            }
        }

        if (!workspace) {
            workspace = await prisma.workspace.findFirst({
                where: { slug: 'default' },
            })
        }

        if (!workspace) {
            return { success: false, error: '团队不存在' }
        }

        // 查找"个人文件"文件夹
        let personalFolder = await prisma.folder.findFirst({
            where: {
                workspaceId: workspace.id,
                name: '个人文件',
                parentId: null,
            },
        })

        // 如果不存在，创建它
        if (!personalFolder) {
            personalFolder = await prisma.folder.create({
                data: {
                    name: '个人文件',
                    workspaceId: workspace.id,
                    parentId: null,
                    order: 0,
                },
            })
        }

        return { success: true, data: personalFolder }
    } catch (error) {
        console.error('Get or create default folder error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取默认文件夹失败',
        }
    }
}
