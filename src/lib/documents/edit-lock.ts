import { prisma } from '@/lib/prisma'

export const DOCUMENT_EDIT_LOCK_TIMEOUT_MS = 90_000

type DocumentEditingSessionDelegate = {
    deleteMany: (args: unknown) => Promise<unknown>
    findUnique: (args: unknown) => Promise<any>
    create: (args: unknown) => Promise<unknown>
    update: (args: unknown) => Promise<unknown>
}

let hasWarnedMissingDocumentEditingSessionDelegate = false

function warnMissingDocumentEditingSessionDelegate() {
    if (hasWarnedMissingDocumentEditingSessionDelegate) {
        return
    }

    hasWarnedMissingDocumentEditingSessionDelegate = true
    console.warn(
        '[DocumentEditLock] Prisma client has no documentEditingSession delegate. ' +
        'Falling back to unlocked mode. Restart the Next dev server after Prisma schema changes.'
    )
}

export interface DocumentEditLockSnapshot {
    documentId: string
    editorId: string
    startedAt: Date
    lastHeartbeatAt: Date
    editor: {
        id: string
        name: string | null
        email: string
        avatarUrl: string | null
    }
}

export function isDocumentEditLockExpired(lastHeartbeatAt: Date, now: Date = new Date()): boolean {
    return now.getTime() - lastHeartbeatAt.getTime() > DOCUMENT_EDIT_LOCK_TIMEOUT_MS
}

export function getDocumentEditingSessionDelegate(client: unknown = prisma): DocumentEditingSessionDelegate | null {
    const delegate = (client as { documentEditingSession?: DocumentEditingSessionDelegate }).documentEditingSession

    if (!delegate) {
        warnMissingDocumentEditingSessionDelegate()
        return null
    }

    return delegate
}

export function isDocumentEditLockStoreAvailable(client: unknown = prisma): boolean {
    return getDocumentEditingSessionDelegate(client) !== null
}

export async function cleanupExpiredDocumentEditLocks(documentId?: string): Promise<void> {
    const documentEditingSession = getDocumentEditingSessionDelegate()
    if (!documentEditingSession) {
        return
    }

    const now = new Date(Date.now() - DOCUMENT_EDIT_LOCK_TIMEOUT_MS)

    await documentEditingSession.deleteMany({
        where: {
            ...(documentId ? { documentId } : {}),
            lastHeartbeatAt: { lt: now },
        },
    })
}

export async function getDocumentEditLockSnapshot(documentId: string): Promise<DocumentEditLockSnapshot | null> {
    const documentEditingSession = getDocumentEditingSessionDelegate()
    if (!documentEditingSession) {
        return null
    }

    await cleanupExpiredDocumentEditLocks(documentId)

    const session = await documentEditingSession.findUnique({
        where: { documentId },
        include: {
            editor: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    avatarUrl: true,
                },
            },
        },
    })

    if (!session) {
        return null
    }

    return {
        documentId: session.documentId,
        editorId: session.editorId,
        startedAt: session.startedAt,
        lastHeartbeatAt: session.lastHeartbeatAt,
        editor: session.editor,
    }
}

export async function assertDocumentEditLockOwner(documentId: string, userId: string): Promise<void> {
    const lock = await getDocumentEditLockSnapshot(documentId)

    if (!lock || lock.editorId === userId) {
        return
    }

    const editorName = lock.editor.name || lock.editor.email || '其他成员'
    throw new Error(`文档当前由 ${editorName} 编辑中，请稍后再试`)
}
