'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { checkDocumentPermission } from '@/lib/permissions/permission'
import {
    cleanupExpiredDocumentEditLocks,
    getDocumentEditLockSnapshot,
    getDocumentEditingSessionDelegate,
    isDocumentEditLockStoreAvailable,
    type DocumentEditLockSnapshot,
} from '@/lib/documents/edit-lock'

export type DocumentEditLockStatus = 'available' | 'owned' | 'locked' | 'forbidden'

export interface DocumentEditLockActionResult {
    success: boolean
    status?: DocumentEditLockStatus
    canEdit?: boolean
    lock?: DocumentEditLockSnapshot | null
    error?: string
}

async function getDocumentForLock(documentId: string) {
    return prisma.document.findUnique({
        where: { id: documentId },
        select: {
            id: true,
            workspaceId: true,
            projectId: true,
            authorId: true,
            deletedAt: true,
        },
    })
}

async function buildLockState(documentId: string, userId: string): Promise<DocumentEditLockActionResult> {
    const document = await getDocumentForLock(documentId)

    if (!document || document.deletedAt) {
        return { success: false, error: '文档不存在或已删除' }
    }

    const hasEditPermission = await checkDocumentPermission(userId, document, 'UPDATE')

    if (!hasEditPermission) {
        const lock = await getDocumentEditLockSnapshot(documentId)
        return {
            success: true,
            status: 'forbidden',
            canEdit: false,
            lock,
        }
    }

    if (!isDocumentEditLockStoreAvailable()) {
        return {
            success: true,
            status: 'owned',
            canEdit: true,
            lock: null,
        }
    }

    const lock = await getDocumentEditLockSnapshot(documentId)

    if (!lock) {
        return {
            success: true,
            status: 'available',
            canEdit: true,
            lock: null,
        }
    }

    if (lock.editorId === userId) {
        return {
            success: true,
            status: 'owned',
            canEdit: true,
            lock,
        }
    }

    return {
        success: true,
        status: 'locked',
        canEdit: false,
        lock,
    }
}

export async function getDocumentEditLock(documentId: string): Promise<DocumentEditLockActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: '请先登录' }
    }

    return buildLockState(documentId, session.user.id)
}

export async function acquireDocumentEditLock(
    documentId: string,
    options?: { force?: boolean }
): Promise<DocumentEditLockActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: '请先登录' }
    }

    const userId = session.user.id
    const force = options?.force === true

    const document = await getDocumentForLock(documentId)
    if (!document || document.deletedAt) {
        return { success: false, error: '文档不存在或已删除' }
    }

    const hasEditPermission = await checkDocumentPermission(userId, document, 'UPDATE')
    if (!hasEditPermission) {
        return {
            success: true,
            status: 'forbidden',
            canEdit: false,
            lock: await getDocumentEditLockSnapshot(documentId),
        }
    }

    const documentEditingSession = getDocumentEditingSessionDelegate()
    if (!documentEditingSession) {
        return {
            success: true,
            status: 'owned',
            canEdit: true,
            lock: null,
        }
    }

    await cleanupExpiredDocumentEditLocks(documentId)

    const now = new Date()

    try {
        await prisma.$transaction(async (tx) => {
            const transactionDocumentEditingSession = getDocumentEditingSessionDelegate(tx)
            if (!transactionDocumentEditingSession) {
                return
            }

            const existing = await transactionDocumentEditingSession.findUnique({
                where: { documentId },
            })

            if (!existing) {
                await transactionDocumentEditingSession.create({
                    data: {
                        documentId,
                        editorId: userId,
                        startedAt: now,
                        lastHeartbeatAt: now,
                    },
                })
                return
            }

            if (existing.editorId === userId) {
                await transactionDocumentEditingSession.update({
                    where: { documentId },
                    data: { lastHeartbeatAt: now },
                })
                return
            }

            if (!force) {
                throw new Error('LOCK_CONFLICT')
            }

            await transactionDocumentEditingSession.update({
                where: { documentId },
                data: {
                    editorId: userId,
                    startedAt: now,
                    lastHeartbeatAt: now,
                },
            })
        }, { isolationLevel: 'Serializable' })
    } catch (error) {
        if (error instanceof Error && error.message === 'LOCK_CONFLICT') {
            const lock = await getDocumentEditLockSnapshot(documentId)
            return {
                success: true,
                status: lock?.editorId === userId ? 'owned' : 'locked',
                canEdit: lock?.editorId === userId,
                lock,
            }
        }

        console.error('Acquire document edit lock error:', error)
        return { success: false, error: '获取编辑锁失败' }
    }

    return buildLockState(documentId, userId)
}

export async function refreshDocumentEditLock(documentId: string): Promise<DocumentEditLockActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: '请先登录' }
    }

    const userId = session.user.id
    const document = await getDocumentForLock(documentId)
    if (!document || document.deletedAt) {
        return { success: false, error: '文档不存在或已删除' }
    }

    const hasEditPermission = await checkDocumentPermission(userId, document, 'UPDATE')
    if (!hasEditPermission) {
        return {
            success: true,
            status: 'forbidden',
            canEdit: false,
            lock: await getDocumentEditLockSnapshot(documentId),
        }
    }

    const documentEditingSession = getDocumentEditingSessionDelegate()
    if (!documentEditingSession) {
        return {
            success: true,
            status: 'owned',
            canEdit: true,
            lock: null,
        }
    }

    await cleanupExpiredDocumentEditLocks(documentId)

    const existing = await documentEditingSession.findUnique({
        where: { documentId },
    })

    if (!existing) {
        return {
            success: true,
            status: 'available',
            canEdit: true,
            lock: null,
        }
    }

    if (existing.editorId !== userId) {
        return {
            success: true,
            status: 'locked',
            canEdit: false,
            lock: await getDocumentEditLockSnapshot(documentId),
        }
    }

    await documentEditingSession.update({
        where: { documentId },
        data: { lastHeartbeatAt: new Date() },
    })

    return buildLockState(documentId, userId)
}

export async function releaseDocumentEditLock(documentId: string): Promise<DocumentEditLockActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: '请先登录' }
    }

    const documentEditingSession = getDocumentEditingSessionDelegate()
    if (!documentEditingSession) {
        return {
            success: true,
            status: 'available',
            canEdit: true,
            lock: null,
        }
    }

    await documentEditingSession.deleteMany({
        where: {
            documentId,
            editorId: session.user.id,
        },
    })

    return {
        success: true,
        status: 'available',
        canEdit: true,
        lock: null,
    }
}
