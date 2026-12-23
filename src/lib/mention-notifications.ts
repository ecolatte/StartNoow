import { NotificationType } from '@prisma/client'
import { checkDocumentPermission, checkProjectPermission, checkTaskPermission } from '@/lib/permissions/permission'
import { prisma } from '@/lib/prisma'
import { emitNotificationCreated } from '@/lib/realtime/emitter'
import { diffAddedMemberMentionIds } from '@/lib/mention-extraction'

export type MentionNotificationTarget =
    | {
        kind: 'document'
        workspaceId: string
        docId: string
        docTitle: string
        authorId: string | null
    }
    | {
        kind: 'project'
        workspaceId: string
        projectId: string
        projectName: string
    }
    | {
        kind: 'project-update'
        workspaceId: string
        projectId: string
        projectName: string
        updateId: string
    }
    | {
        kind: 'project-update-comment'
        workspaceId: string
        projectId: string
        projectName: string
        updateId: string
        commentId: string
    }
    | {
        kind: 'task'
        workspaceId: string
        taskId: string
        taskTitle: string
        projectId: string | null
        creatorId: string | null
        assigneeId: string | null
        assigneeIds?: string[]
    }
    | {
        kind: 'task-comment'
        workspaceId: string
        taskId: string
        taskTitle: string
        projectId: string | null
        commentId: string
        creatorId: string | null
        assigneeId: string | null
        assigneeIds?: string[]
    }

interface MentionNotificationRecordData {
    event: 'MENTION'
    actorId: string
    actorName: string
    target: MentionNotificationTarget
}

interface CreateMentionNotificationsOptions {
    actorId: string
    actorName?: string | null
    previousContent?: unknown
    nextContent: unknown
    target: MentionNotificationTarget
}

function getActorName(actorName?: string | null): string {
    const normalized = actorName?.trim()
    return normalized || '有人'
}

function toUniqueIds(ids: string[]): string[] {
    return [...new Set(ids.filter(Boolean))]
}

export function buildMentionNotificationRedirectPath(notificationId: string): string {
    return `/notifications/redirect/${notificationId}`
}

export function buildMentionTargetPath(target: MentionNotificationTarget): string {
    switch (target.kind) {
        case 'document':
            return `/dashboard?view=doc&id=${target.docId}`
        case 'project':
            return `/dashboard?view=project&id=${target.projectId}`
        case 'project-update':
            return `/dashboard?view=project&id=${target.projectId}&tab=updates&updateId=${target.updateId}`
        case 'project-update-comment':
            return `/dashboard?view=project&id=${target.projectId}&tab=updates&updateId=${target.updateId}&commentId=${target.commentId}`
        case 'task':
            return `/dashboard?view=task-detail&id=${target.taskId}`
        case 'task-comment':
            return `/dashboard?view=task-detail&id=${target.taskId}&commentId=${target.commentId}`
    }
}

function buildMentionContent(actorName: string, target: MentionNotificationTarget): string {
    switch (target.kind) {
        case 'document':
            return `${actorName} 在文档《${target.docTitle || '未命名文档'}》中 @ 了你`
        case 'project':
            return `${actorName} 在项目「${target.projectName || '未命名项目'}」详情中 @ 了你`
        case 'project-update':
            return `${actorName} 在项目「${target.projectName || '未命名项目'}」的更新中 @ 了你`
        case 'project-update-comment':
            return `${actorName} 在项目「${target.projectName || '未命名项目'}」的更新评论中 @ 了你`
        case 'task':
            return `${actorName} 在任务「${target.taskTitle || '未命名任务'}」详情中 @ 了你`
        case 'task-comment':
            return `${actorName} 在任务「${target.taskTitle || '未命名任务'}」评论中 @ 了你`
    }
}

async function canUserAccessMentionTarget(
    userId: string,
    target: MentionNotificationTarget
): Promise<boolean> {
    switch (target.kind) {
        case 'document':
            return checkDocumentPermission(userId, {
                workspaceId: target.workspaceId,
                projectId: null,
                authorId: target.authorId,
            }, 'READ')
        case 'project':
        case 'project-update':
        case 'project-update-comment':
            return checkProjectPermission(userId, target.projectId, 'PROJECT', 'READ')
        case 'task':
        case 'task-comment':
            return checkTaskPermission(userId, {
                workspaceId: target.workspaceId,
                projectId: target.projectId,
                creatorId: target.creatorId,
                assigneeId: target.assigneeId,
                assignees: (target.assigneeIds || []).map((assigneeId) => ({ userId: assigneeId })),
            }, 'READ')
    }
}

export async function createMentionNotifications({
    actorId,
    actorName,
    previousContent,
    nextContent,
    target,
}: CreateMentionNotificationsOptions): Promise<void> {
    const mentionedUserIds = toUniqueIds(
        diffAddedMemberMentionIds(previousContent, nextContent).filter((id) => id !== actorId)
    )

    if (mentionedUserIds.length === 0) {
        return
    }

    const accessibleRecipients: string[] = []
    for (const userId of mentionedUserIds) {
        const canAccess = await canUserAccessMentionTarget(userId, target)
        if (canAccess) {
            accessibleRecipients.push(userId)
        }
    }

    if (accessibleRecipients.length === 0) {
        return
    }

    const normalizedActorName = getActorName(actorName)
    const title = `${normalizedActorName} @ 了你`
    const content = buildMentionContent(normalizedActorName, target)

    for (const userId of accessibleRecipients) {
        const notification = await prisma.notification.create({
            data: {
                userId,
                type: NotificationType.MENTION,
                title,
                content,
                data: {
                    event: 'MENTION',
                    actorId,
                    actorName: normalizedActorName,
                    target,
                } satisfies MentionNotificationRecordData,
            },
        })

        const link = buildMentionNotificationRedirectPath(notification.id)
        await prisma.notification.update({
            where: { id: notification.id },
            data: { link },
        })

        await emitNotificationCreated(
            [userId],
            {
                id: notification.id,
                title,
                message: content,
                type: NotificationType.MENTION,
                link,
                actorId,
                actorName: normalizedActorName,
            },
            content
        )
    }
}

export async function resolveMentionNotificationTargetPath(
    userId: string,
    target: MentionNotificationTarget
): Promise<string | null> {
    switch (target.kind) {
        case 'document': {
            const doc = await prisma.document.findUnique({
                where: { id: target.docId },
                select: {
                    id: true,
                    workspaceId: true,
                    projectId: true,
                    authorId: true,
                    deletedAt: true,
                },
            })

            if (!doc || doc.deletedAt) {
                return null
            }

            const hasPermission = await checkDocumentPermission(userId, doc, 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
        case 'project': {
            const project = await prisma.project.findUnique({
                where: { id: target.projectId },
                select: { id: true, deletedAt: true, status: true },
            })

            if (!project || project.deletedAt || project.status === 'DELETED') {
                return null
            }

            const hasPermission = await checkProjectPermission(userId, target.projectId, 'PROJECT', 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
        case 'project-update': {
            const update = await prisma.projectUpdate.findUnique({
                where: { id: target.updateId },
                select: {
                    id: true,
                    projectId: true,
                    project: { select: { deletedAt: true, status: true } },
                },
            })

            if (!update || update.projectId !== target.projectId || update.project.deletedAt || update.project.status === 'DELETED') {
                return null
            }

            const hasPermission = await checkProjectPermission(userId, update.projectId, 'PROJECT', 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
        case 'project-update-comment': {
            const comment = await prisma.projectUpdateComment.findUnique({
                where: { id: target.commentId },
                select: {
                    id: true,
                    updateId: true,
                    update: {
                        select: {
                            id: true,
                            projectId: true,
                            project: { select: { deletedAt: true, status: true } },
                        },
                    },
                },
            })

            if (
                !comment ||
                comment.updateId !== target.updateId ||
                comment.update.projectId !== target.projectId ||
                comment.update.project.deletedAt ||
                comment.update.project.status === 'DELETED'
            ) {
                return null
            }

            const hasPermission = await checkProjectPermission(userId, comment.update.projectId, 'PROJECT', 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
        case 'task': {
            const task = await prisma.task.findUnique({
                where: { id: target.taskId },
                select: {
                    id: true,
                    workspaceId: true,
                    projectId: true,
                    creatorId: true,
                    assigneeId: true,
                    status: true,
                    deletedAt: true,
                    assignees: { select: { userId: true } },
                },
            })

            if (!task || task.deletedAt || task.status === 'DELETED') {
                return null
            }

            const hasPermission = await checkTaskPermission(userId, task, 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
        case 'task-comment': {
            const comment = await prisma.taskComment.findUnique({
                where: { id: target.commentId },
                select: {
                    id: true,
                    taskId: true,
                    task: {
                        select: {
                            id: true,
                            workspaceId: true,
                            projectId: true,
                            creatorId: true,
                            assigneeId: true,
                            status: true,
                            deletedAt: true,
                            assignees: { select: { userId: true } },
                        },
                    },
                },
            })

            if (!comment || comment.taskId !== target.taskId || comment.task.deletedAt || comment.task.status === 'DELETED') {
                return null
            }

            const hasPermission = await checkTaskPermission(userId, comment.task, 'READ')
            return hasPermission ? buildMentionTargetPath(target) : null
        }
    }
}
