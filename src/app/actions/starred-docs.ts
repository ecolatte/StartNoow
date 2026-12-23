'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { revalidatePath } from 'next/cache'
import { getNavigationSettings, updateNavigationSettings } from './navigation-settings'

export interface StarredDocument {
    id: string
    title: string
    docType: 'GENERAL' | 'CONTRACT'
    workspaceId: string
    projectId: string | null
    projectName: string | null
}

async function getStarredDocumentIds(userId: string, workspaceId: string): Promise<string[]> {
    const preference = await prisma.userPreference.findUnique({
        where: {
            userId_key: {
                userId,
                key: `starred_documents_${workspaceId}`,
            },
        },
    })

    if (!preference?.value) {
        return []
    }

    try {
        const ids = JSON.parse(preference.value)
        return Array.isArray(ids) ? ids : []
    } catch {
        return []
    }
}

async function saveStarredDocumentIds(userId: string, workspaceId: string, documentIds: string[]): Promise<void> {
    await prisma.userPreference.upsert({
        where: {
            userId_key: {
                userId,
                key: `starred_documents_${workspaceId}`,
            },
        },
        update: {
            value: JSON.stringify(documentIds),
            updatedAt: new Date(),
        },
        create: {
            userId,
            key: `starred_documents_${workspaceId}`,
            value: JSON.stringify(documentIds),
            category: 'starred',
        },
    })
}

export async function isDocumentStarred(docId: string): Promise<boolean> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return false
        }

        const doc = await prisma.document.findUnique({
            where: { id: docId },
            select: { workspaceId: true, deletedAt: true },
        })

        if (!doc || doc.deletedAt) {
            return false
        }

        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            doc.workspaceId,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return false
        }

        const starredIds = await getStarredDocumentIds(session.user.id, doc.workspaceId)
        return starredIds.includes(docId)
    } catch (error) {
        console.error('检查文档星标状态失败:', error)
        return false
    }
}

export async function toggleDocumentStar(docId: string): Promise<{
    success: boolean
    message: string
    isStarred?: boolean
    autoEnabled?: boolean
}> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const userId = session.user.id
        const doc = await prisma.document.findUnique({
            where: { id: docId },
            select: {
                id: true,
                workspaceId: true,
                deletedAt: true,
            },
        })

        if (!doc || doc.deletedAt) {
            return { success: false, message: '文档不存在' }
        }

        const hasPermission = await checkWorkspacePermission(
            userId,
            doc.workspaceId,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限查看文档' }
        }

        const starredIds = await getStarredDocumentIds(userId, doc.workspaceId)
        const isCurrentlyStarred = starredIds.includes(docId)

        let autoEnabled = false
        if (!isCurrentlyStarred) {
            const navSettings = await getNavigationSettings(doc.workspaceId)
            if (!navSettings.settings.starredProjects) {
                const updateResult = await updateNavigationSettings(doc.workspaceId, { starredProjects: true })
                if (updateResult.success) {
                    autoEnabled = true
                }
            }
        }

        const newStarredIds = isCurrentlyStarred
            ? starredIds.filter(id => id !== docId)
            : [...starredIds, docId]

        await saveStarredDocumentIds(userId, doc.workspaceId, newStarredIds)

        revalidatePath('/dashboard')
        revalidatePath('/docs')
        revalidatePath(`/docs/${docId}`)

        return {
            success: true,
            message: isCurrentlyStarred ? '已取消星标' : '已添加星标',
            isStarred: !isCurrentlyStarred,
            autoEnabled,
        }
    } catch (error) {
        console.error('切换文档星标状态失败:', error)
        return { success: false, message: '操作失败' }
    }
}

export async function getStarredDocuments(workspaceId?: string): Promise<StarredDocument[]> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return []
        }

        const userId = session.user.id
        let targetWorkspaceId = workspaceId

        if (!targetWorkspaceId) {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { defaultWorkspaceId: true },
            })
            targetWorkspaceId = user?.defaultWorkspaceId || undefined

            if (!targetWorkspaceId) {
                const membership = await prisma.workspaceMember.findFirst({
                    where: { userId },
                    select: { workspaceId: true },
                })
                targetWorkspaceId = membership?.workspaceId
            }
        }

        if (!targetWorkspaceId) {
            return []
        }

        const hasPermission = await checkWorkspacePermission(
            userId,
            targetWorkspaceId,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return []
        }

        const starredIds = await getStarredDocumentIds(userId, targetWorkspaceId)
        if (starredIds.length === 0) {
            return []
        }

        const docs = await prisma.document.findMany({
            where: {
                id: { in: starredIds },
                workspaceId: targetWorkspaceId,
                deletedAt: null,
            },
            select: {
                id: true,
                title: true,
                docType: true,
                workspaceId: true,
                projectId: true,
                project: {
                    select: {
                        name: true,
                        deletedAt: true,
                        status: true,
                    },
                },
            },
        })

        const docMap = new Map(
            docs
                .filter(doc => !doc.project || (!doc.project.deletedAt && doc.project.status !== 'DELETED'))
                .map(doc => [
                    doc.id,
                    {
                        id: doc.id,
                        title: doc.title,
                        docType: doc.docType,
                        workspaceId: doc.workspaceId,
                        projectId: doc.projectId,
                        projectName: doc.project?.name || null,
                    } satisfies StarredDocument,
                ])
        )

        return starredIds
            .map(id => docMap.get(id))
            .filter((doc): doc is StarredDocument => doc !== undefined)
    } catch (error) {
        console.error('获取星标文档失败:', error)
        return []
    }
}
