/**
 * 服务端事件发射器
 * 使用 PostgreSQL LISTEN/NOTIFY 实现真正的实时推送
 */

import { prisma } from '@/lib/prisma'
import { notify, type NotifyDbClient } from './pg-channel'
import type {
    RealtimeEventType,
    RealtimeEvent,
    RealtimeEventMap,
    NotificationNewPayload,
    ProjectEventPayload,
    TaskEventPayload,
    DocEventPayload,
    PhaseEventPayload,
    MemberEventPayload,
    ProjectUpdatePostedPayload,
    ProjectUpdateCommentPayload,
    TaskCommentPayload,
    WorkspaceInvitationPayload,
} from './types'

type EmitOptions = {
    db?: NotifyDbClient
}

// ============================================
// 事件发射核心函数
// ============================================

/**
 * 向指定用户发送实时事件
 */
async function emitToUsers<T extends RealtimeEventType>(
    userIds: string[],
    eventType: T,
    payload: RealtimeEventMap[T],
    alert?: string,
    excludeUserId?: string,
    options?: EmitOptions
) {
    if (userIds.length === 0) return

    const event: RealtimeEvent<RealtimeEventMap[T]> = {
        type: eventType,
        payload: {
            ...payload,
            timestamp: Date.now(),
        },
        alert,
    }

    // 排除触发者
    const targetUsers = excludeUserId
        ? userIds.filter(id => id !== excludeUserId)
        : userIds

    if (targetUsers.length === 0) {
        console.log('[Realtime] No target users after exclusion:', eventType)
        return
    }

    console.log(`[Realtime] Emitting ${eventType} to ${targetUsers.length} users`)

    // 通过 PostgreSQL NOTIFY 发送
    await notify(targetUsers, event, options?.db)
}

/**
 * 向项目成员发送事件
 */
export async function emitToProjectMembers<T extends RealtimeEventType>(
    projectId: string,
    eventType: T,
    payload: RealtimeEventMap[T],
    alert?: string,
    excludeUserId?: string,
    options?: EmitOptions
) {
    try {
        // 获取项目成员列表
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
                workspaceId: true,
                ownerId: true,
                members: {
                    select: { userId: true }
                }
            }
        })

        if (!project) {
            console.log('[Realtime] Project not found:', projectId)
            return
        }

        const memberIds: string[] = []
        if (project.ownerId) memberIds.push(project.ownerId)
        project.members.forEach((m: { userId: string }) => {
            if (!memberIds.includes(m.userId)) {
                memberIds.push(m.userId)
            }
        })

        console.log(`[Realtime] Project ${projectId} has ${memberIds.length} members`)

        // 添加 workspaceId 到 payload
        const enrichedPayload = {
            ...payload,
            workspaceId: project.workspaceId,
        }

        await emitToUsers(
            memberIds,
            eventType,
            enrichedPayload as RealtimeEventMap[T],
            alert,
            excludeUserId,
            options
        )
    } catch (error) {
        console.error('[Realtime] Failed to emit to project members:', error)
    }
}

/**
 * 向指定用户发送通知创建事件
 */
export async function emitNotificationCreated(
    userIds: string[],
    payload: NotificationNewPayload,
    alert?: string
) {
    await emitToUsers(
        userIds,
        'NOTIFICATION_NEW',
        payload,
        alert
    )
}

// ============================================
// 便捷发射函数
// ============================================

/**
 * 发射项目更新事件
 */
export async function emitProjectUpdated(
    projectId: string,
    actorId: string,
    actorName: string,
    changedFields?: string[],
    options?: EmitOptions
) {
    const payload: ProjectEventPayload = {
        projectId,
        actorId,
        actorName,
        changedFields,
    }
    await emitToProjectMembers(
        projectId,
        'PROJECT_UPDATED',
        payload,
        undefined,
        undefined,
        options
    )
}

/**
 * 发射项目动态发布事件
 */
export async function emitProjectUpdatePosted(
    projectId: string,
    updateId: string,
    actorId: string,
    actorName: string,
    health?: string,
    options?: EmitOptions
) {
    const payload: ProjectUpdatePostedPayload = {
        projectId,
        updateId,
        actorId,
        actorName,
        health,
    }
    await emitToProjectMembers(
        projectId,
        'PROJECT_UPDATE_POSTED',
        payload,
        undefined,
        undefined,
        options
    )
}

/**
 * 发射任务更新事件
 */
export async function emitTaskUpdated(
    taskId: string,
    projectId: string | null,
    workspaceId: string | null,
    actorId: string,
    actorName: string,
    changedFields?: string[],
    options?: EmitOptions
) {
    const payload: TaskEventPayload = {
        taskId,
        projectId: projectId || undefined,
        actorId,
        actorName,
        changedFields,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'TASK_UPDATED',
            payload,
            undefined,
            undefined,
            options
        )
    } else if (workspaceId) {
        await emitToWorkspaceMembers(
            workspaceId,
            'TASK_UPDATED',
            payload,
            undefined,
            undefined,
            options
        )
    }
}

/**
 * 发射项目动态评论事件
 */
export async function emitProjectUpdateCommentAdded(
    projectId: string,
    updateId: string,
    commentId: string,
    actorId: string,
    actorName: string,
    options?: EmitOptions
) {
    const payload: ProjectUpdateCommentPayload = {
        projectId,
        updateId,
        commentId,
        actorId,
        actorName,
    }
    await emitToProjectMembers(
        projectId,
        'PROJECT_UPDATE_COMMENT_ADDED',
        payload,
        undefined,
        undefined,
        options
    )
}


/**
 * 发射任务状态变更事件
 * 注意：不再显示弹窗通知，仅用于数据同步
 */
export async function emitTaskStatusChanged(
    taskId: string,
    projectId: string | null,
    workspaceId: string | null,
    actorId: string,
    actorName: string,
    oldStatus: string,
    newStatus: string,
    options?: EmitOptions
) {
    const payload: TaskEventPayload = {
        taskId,
        projectId: projectId || undefined,
        actorId,
        actorName,
        oldStatus,
        newStatus,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'TASK_STATUS_CHANGED',
            payload,
            undefined, // 不显示弹窗
            undefined,
            options
        )
    } else if (workspaceId) {
        await emitToWorkspaceMembers(
            workspaceId,
            'TASK_STATUS_CHANGED',
            payload,
            undefined,
            undefined,
            options
        )
    }
}

/**
 * 发射任务创建事件
 * 注意：不再显示弹窗通知，仅用于数据同步
 */
export async function emitTaskCreated(
    taskId: string,
    projectId: string | null,
    workspaceId: string | null,
    actorId: string,
    actorName: string
) {
    const payload: TaskEventPayload = {
        taskId,
        projectId: projectId || undefined,
        actorId,
        actorName,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'TASK_CREATED',
            payload,
            undefined // 不显示弹窗
        )
    } else if (workspaceId) {
        await emitToWorkspaceMembers(
            workspaceId,
            'TASK_CREATED',
            payload,
            undefined
        )
    }
}

/**
 * 发射任务指派事件
 * 只向被指派用户发送通知和弹窗
 */
export async function emitTaskAssigned(
    taskId: string,
    taskTitle: string,
    assigneeId: string,
    actorId: string,
    actorName: string,
    projectId?: string | null
) {
    // 不向自己发送通知
    if (assigneeId === actorId) return

    const payload: TaskEventPayload = {
        taskId,
        projectId: projectId || undefined,
        actorId,
        actorName,
    }

    const event: RealtimeEvent<TaskEventPayload> = {
        type: 'TASK_UPDATED',
        payload: {
            ...payload,
            timestamp: Date.now(),
        },
        alert: `${actorName} 指派了任务给你：${taskTitle}`,
    }

    console.log(`[Realtime] Emitting TASK_ASSIGNED to user ${assigneeId}`)
    await notify([assigneeId], event)
}

/**
 * 发射任务删除事件
 * @param taskId 任务 ID
 * @param projectId 项目 ID（项目任务）
 * @param actorId 操作者 ID
 * @param actorName 操作者名称
 * @param workspaceId 工作区 ID（收件箱任务需要此参数）
 */
export async function emitTaskDeleted(
    taskId: string,
    projectId: string | null,
    actorId: string,
    actorName: string,
    workspaceId?: string,
    options?: EmitOptions
) {
    const payload: TaskEventPayload = {
        taskId,
        projectId: projectId || undefined,
        actorId,
        actorName,
    }
    if (projectId) {
        // 项目任务：发送到项目成员
        await emitToProjectMembers(
            projectId,
            'TASK_DELETED',
            payload,
            undefined,
            undefined,
            options
        )
    } else if (workspaceId) {
        // 🆕 收件箱任务：发送到工作区成员
        await emitToWorkspaceMembers(
            workspaceId,
            'TASK_DELETED',
            payload,
            undefined,
            undefined,
            options
        )
    }
}

/**
 * 发射任务评论事件
 */
export async function emitTaskCommentAdded(
    taskId: string,
    commentId: string,
    projectId: string | null,
    actorId: string,
    actorName: string
) {
    const payload: TaskCommentPayload = {
        taskId,
        commentId,
        projectId: projectId || undefined,
        actorId,
        actorName,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'TASK_COMMENT_ADDED',
            payload,
            `${actorName} 添加了评论`,
            actorId
        )
    }
}

/**
 * 发射文档更新事件
 */
export async function emitDocUpdated(
    docId: string,
    projectId: string | null,
    actorId: string,
    actorName: string,
    title?: string
) {
    const payload: DocEventPayload = {
        docId,
        projectId: projectId || undefined,
        actorId,
        actorName,
        title,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'DOC_UPDATED',
            payload,
            undefined,
            actorId
        )
    }
}

/**
 * 发射文档创建事件
 */
export async function emitDocCreated(
    docId: string,
    projectId: string | null,
    actorId: string,
    actorName: string,
    title?: string
) {
    const payload: DocEventPayload = {
        docId,
        projectId: projectId || undefined,
        actorId,
        actorName,
        title,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'DOC_CREATED',
            payload,
            undefined, // 不显示弹窗
            actorId
        )
    }
}

/**
 * 发射文档删除事件
 */
export async function emitDocDeleted(
    docId: string,
    projectId: string | null,
    workspaceId: string | null,
    actorId: string,
    actorName: string,
    title?: string,
    options?: EmitOptions
) {
    const payload: DocEventPayload = {
        docId,
        projectId: projectId || undefined,
        actorId,
        actorName,
        title,
    }
    if (projectId) {
        await emitToProjectMembers(
            projectId,
            'DOC_DELETED',
            payload,
            undefined,
            undefined,
            options
        )
    } else if (workspaceId) {
        await emitToWorkspaceMembers(
            workspaceId,
            'DOC_DELETED',
            payload,
            undefined,
            undefined,
            options
        )
    }
}

// ============================================
// 里程碑/阶段事件
// ============================================

/**
 * 发射里程碑/阶段创建事件
 */
export async function emitPhaseCreated(
    phaseId: string,
    projectId: string,
    actorId: string,
    actorName: string,
    phaseName?: string
) {
    const payload: PhaseEventPayload = {
        phaseId,
        projectId,
        actorId,
        actorName,
        phaseName,
    }
    await emitToProjectMembers(
        projectId,
        'PHASE_CREATED',
        payload,
        undefined // 不显示弹窗
    )
}

/**
 * 发射里程碑/阶段更新事件
 */
export async function emitPhaseUpdated(
    phaseId: string,
    projectId: string,
    actorId: string,
    actorName: string,
    phaseName?: string,
    options?: EmitOptions
) {
    const payload: PhaseEventPayload = {
        phaseId,
        projectId,
        actorId,
        actorName,
        phaseName,
    }
    await emitToProjectMembers(
        projectId,
        'PHASE_UPDATED',
        payload,
        undefined, // 不显示弹窗
        undefined,
        options
    )
}

/**
 * 发射里程碑/阶段删除事件
 */
export async function emitPhaseDeleted(
    phaseId: string,
    projectId: string,
    actorId: string,
    actorName: string,
    phaseName?: string
) {
    const payload: PhaseEventPayload = {
        phaseId,
        projectId,
        actorId,
        actorName,
        phaseName,
    }
    await emitToProjectMembers(
        projectId,
        'PHASE_DELETED',
        payload,
        undefined // 不显示弹窗
    )
}

/**
 * 发射里程碑/阶段排序变更事件
 */
export async function emitPhaseReordered(
    projectId: string,
    actorId: string,
    actorName: string
) {
    const payload: PhaseEventPayload = {
        phaseId: '', // 排序涉及多个阶段，不指定单个 phaseId
        projectId,
        actorId,
        actorName,
    }
    await emitToProjectMembers(
        projectId,
        'PHASE_REORDERED',
        payload,
        undefined // 不显示弹窗
    )
}

// ============================================
// 成员事件
// ============================================

export async function emitMemberAdded(
    projectId: string,
    memberId: string,
    actorId: string,
    actorName: string,
    memberName?: string,
    role?: string
) {
    const payload: MemberEventPayload = {
        memberId,
        memberName,
        role,
        actorId,
        actorName,
    }
    await emitToProjectMembers(
        projectId,
        'MEMBER_ADDED',
        payload,
        undefined
    )
}

export async function emitMemberRemoved(
    projectId: string,
    memberId: string,
    actorId: string,
    actorName: string,
    memberName?: string
) {
    const payload: MemberEventPayload = {
        memberId,
        memberName,
        actorId,
        actorName,
    }
    await emitToProjectMembers(
        projectId,
        'MEMBER_REMOVED',
        payload,
        undefined
    )
}

export async function emitMemberRoleChanged(
    projectId: string,
    memberId: string,
    actorId: string,
    actorName: string,
    memberName?: string,
    role?: string
) {
    const payload: MemberEventPayload = {
        memberId,
        memberName,
        role,
        actorId,
        actorName,
    }
    await emitToProjectMembers(
        projectId,
        'MEMBER_ROLE_CHANGED',
        payload,
        undefined
    )
}

// ============================================
// 工作空间邀请事件
// ============================================

/**
 * 向指定用户发送工作空间邀请通知
 */
export async function emitWorkspaceInvitation(
    targetUserId: string,
    invitationId: string,
    workspaceId: string,
    workspaceName: string,
    inviterId: string,
    inviterName: string,
    role: string
) {
    const payload: WorkspaceInvitationPayload = {
        invitationId,
        workspaceId,
        workspaceName,
        inviterName,
        role,
        actorId: inviterId,
        actorName: inviterName,
    }

    const event: RealtimeEvent<WorkspaceInvitationPayload> = {
        type: 'WORKSPACE_INVITATION_RECEIVED',
        payload: {
            ...payload,
            timestamp: Date.now(),
        },
        alert: `${inviterName} 邀请你加入 ${workspaceName}`,
    }

    console.log(`[Realtime] Emitting WORKSPACE_INVITATION_RECEIVED to user ${targetUserId}`)
    await notify([targetUserId], event)
}

/**
 * 向工作空间成员发送事件
 */
export async function emitToWorkspaceMembers<T extends RealtimeEventType>(
    workspaceId: string,
    eventType: T,
    payload: RealtimeEventMap[T],
    alert?: string,
    excludeUserId?: string,
    options?: EmitOptions
) {
    try {
        // 获取工作空间所有成员
        const members = await prisma.workspaceMember.findMany({
            where: { workspaceId },
            select: { userId: true },
        })

        const memberIds = members.map(m => m.userId)

        if (memberIds.length === 0) {
            console.log('[Realtime] No members in workspace:', workspaceId)
            return
        }

        console.log(`[Realtime] Workspace ${workspaceId} has ${memberIds.length} members`)

        // 添加 workspaceId 到 payload
        const enrichedPayload = {
            ...payload,
            workspaceId,
        }

        await emitToUsers(
            memberIds,
            eventType,
            enrichedPayload as RealtimeEventMap[T],
            alert,
            excludeUserId,
            options
        )
    } catch (error) {
        console.error('[Realtime] Failed to emit to workspace members:', error)
    }
}

/**
 * 发射项目删除事件
 * 向工作空间所有成员发送（因为项目可能已被删除，无法查询项目成员）
 */
export async function emitProjectDeleted(
    projectId: string,
    workspaceId: string,
    actorId: string,
    actorName: string,
    projectName?: string
) {
    const payload: ProjectEventPayload = {
        projectId,
        workspaceId,
        actorId,
        actorName,
        projectName,
    }
    await emitToWorkspaceMembers(
        workspaceId,
        'PROJECT_DELETED',
        payload,
        undefined,
        actorId
    )
}

/**
 * 通知工作空间成员有新成员通过邀请加入
 */
export async function emitInvitationAccepted(
    workspaceId: string,
    invitationId: string,
    workspaceName: string,
    newMemberId: string,
    newMemberName: string
) {
    try {
        // 获取工作空间所有成员
        const members = await prisma.workspaceMember.findMany({
            where: { workspaceId },
            select: { userId: true },
        })

        const memberIds = members.map(m => m.userId).filter(id => id !== newMemberId)

        const payload: WorkspaceInvitationPayload = {
            invitationId,
            workspaceId,
            workspaceName,
            actorId: newMemberId,
            actorName: newMemberName,
        }

        const event: RealtimeEvent<WorkspaceInvitationPayload> = {
            type: 'WORKSPACE_INVITATION_ACCEPTED',
            payload: {
                ...payload,
                timestamp: Date.now(),
            },
            alert: `${newMemberName} 已加入 ${workspaceName}`,
        }

        console.log(`[Realtime] Emitting WORKSPACE_INVITATION_ACCEPTED to ${memberIds.length} members`)
        await notify(memberIds, event)
    } catch (error) {
        console.error('[Realtime] Failed to emit invitation accepted:', error)
    }
}
