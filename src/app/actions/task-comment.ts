'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { recordTaskActivity } from './task-activity'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import { auth } from '@/auth'
import { checkTaskCommentPermission } from '@/lib/permissions/permission'
import { emitTaskCommentAdded, emitTaskUpdated } from '@/lib/realtime/emitter'
import { createMentionNotifications } from '@/lib/mention-notifications'
import { diffAddedAgentMentionIds, extractAgentMentionIds } from '@/lib/mention-extraction'
import { startTaskExecutionRun, updateTaskExecutionConfig } from './task-runtime'

export interface TaskCommentData {
    id: string
    taskId: string
    authorId: string
    content: string
    createdAt: Date
    updatedAt: Date
    author: {
        id: string
        name: string | null
        avatarUrl: string | null
    } | null
}

type TaskCommentAiInterventionTaskContext = {
    projectId: string | null
    workspaceId: string
    assignedAiEmployeeId: string | null
    permissionPreset: string | null
}

export interface TaskCommentAiInterventionResult {
    triggered: boolean
    aiEmployeeId: string
    aiEmployeeName: string
    switchedAiEmployee: boolean
}

function getAiMemberDisplayName(aiEmployee: {
    name?: string | null
    roleTitle?: string | null
    code?: string | null
    id: string
}) {
    return aiEmployee.name?.trim()
        || aiEmployee.roleTitle?.trim()
        || aiEmployee.code?.trim()
        || aiEmployee.id
}

// ============================================
// 辅助函数
// ============================================

async function maybeTriggerAiInterventionFromTaskComment(input: {
    actorId: string
    actorName?: string | null
    taskId: string
    nextContent: string
    previousContent?: string
    task: TaskCommentAiInterventionTaskContext
}): Promise<TaskCommentAiInterventionResult | null> {
    const candidateAiEmployeeIds = input.previousContent
        ? diffAddedAgentMentionIds(input.previousContent, input.nextContent)
        : extractAgentMentionIds(input.nextContent)

    const targetAiEmployeeId = candidateAiEmployeeIds[0]
    if (!targetAiEmployeeId) {
        return null
    }

    try {
        const aiEmployee = await prisma.aiEmployee.findFirst({
            where: {
                id: targetAiEmployeeId,
                workspaceId: input.task.workspaceId,
                status: 'ACTIVE',
            },
            select: {
                id: true,
                code: true,
                name: true,
                roleTitle: true,
            },
        })

        if (!aiEmployee) {
            console.warn('[TaskComment] Mentioned smart member is not available:', targetAiEmployeeId)
            return null
        }

        const willSwitchAiMember = input.task.assignedAiEmployeeId !== aiEmployee.id

        if (willSwitchAiMember) {
            const configResult = await updateTaskExecutionConfig(input.taskId, {
                assignedAiEmployeeId: aiEmployee.id,
                runtimeProfileOverrideId: null,
                permissionPreset: input.task.permissionPreset,
            })

            if (!configResult.success) {
                console.warn('[TaskComment] Failed to switch smart member from comment mention:', configResult.message)
                return null
            }
        }

        const startResult = await startTaskExecutionRun(input.taskId, {
            triggerType: 'TASK_COMMENT',
            generationReason: 'TASK_COMMENT_INTERVENTION',
            reason: 'AI_INTERVENTION_REQUESTED',
        })
        if (!startResult.success) {
            console.warn('[TaskComment] Failed to start AI intervention from comment mention:', startResult.message)
            return null
        }

        const aiMemberName = getAiMemberDisplayName(aiEmployee)
        await recordTaskActivity(
            input.taskId,
            ACTIVITY_ACTIONS.AI_INTERVENTION_REQUESTED,
            'comment-mention',
            null,
            aiMemberName
        )

        emitTaskUpdated(
            input.taskId,
            input.task.projectId,
            input.task.workspaceId,
            input.actorId,
            input.actorName || '',
            willSwitchAiMember
                ? ['assignedAiEmployeeId', 'aiInterventionRequested']
                : ['aiInterventionRequested']
        ).catch((error) => {
            console.error('[Realtime] Failed to emit task update after AI intervention request:', error)
        })

        return {
            triggered: true,
            aiEmployeeId: aiEmployee.id,
            aiEmployeeName: aiMemberName,
            switchedAiEmployee: willSwitchAiMember,
        }
    } catch (error) {
        console.error('[TaskComment] Failed to trigger AI intervention from comment mention:', error)
        return null
    }
}

// ============================================
// 获取任务评论 - 无需权限检查（只读）
// ============================================
export async function getTaskComments(taskId: string): Promise<TaskCommentData[]> {
    try {
        const comments = await prisma.taskComment.findMany({
            where: { taskId },
            orderBy: { createdAt: 'asc' },
        })

        // 获取所有相关用户
        const authorIds = [...new Set(comments.map(c => c.authorId))]
        const users = await prisma.user.findMany({
            where: { id: { in: authorIds } },
            select: { id: true, name: true, avatarUrl: true },
        })
        const userMap = new Map(users.map(u => [u.id, u]))

        return comments.map(comment => ({
            id: comment.id,
            taskId: comment.taskId,
            authorId: comment.authorId,
            content: comment.content,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
            author: userMap.get(comment.authorId) || null,
        }))
    } catch (error) {
        console.error('Get task comments error:', error)
        return []
    }
}

// ============================================
// 添加评论 - TASK UPDATE
// ============================================
export async function addTaskComment(taskId: string, content: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const textContent = content.trim()
        if (!textContent) {
            return { success: false, message: '内容不能为空' }
        }

        const hasPermission = await checkTaskCommentPermission(session.user.id, taskId, 'CREATE')
        if (!hasPermission) {
            return { success: false, message: '没有权限评论该任务' }
        }

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: {
                projectId: true,
                workspaceId: true,
                title: true,
                creatorId: true,
                assigneeId: true,
                assignedAiEmployeeId: true,
                permissionPreset: true,
                assignees: {
                    select: { userId: true },
                },
            },
        })

        if (!task) {
            return { success: false, message: '任务不存在' }
        }

        const comment = await prisma.taskComment.create({
            data: {
                taskId,
                authorId: session.user.id,
                content,
            },
        })

        // 记录活动
        await recordTaskActivity(taskId, ACTIVITY_ACTIONS.COMMENT_ADDED)

        // 刷新页面
        if (task.projectId) {
            revalidatePath(`/projects/${task.projectId}`)
        }

        // 实时更新：发射任务评论添加事件
        if (task.projectId) {
            emitTaskCommentAdded(
                taskId,
                comment.id,
                task.projectId,
                session.user.id,
                session.user.name || ''
            ).catch(err => console.error('[Realtime] Failed to emit task comment added:', err))
        }

        await createMentionNotifications({
            actorId: session.user.id,
            actorName: session.user.name,
            nextContent: content,
            target: {
                kind: 'task-comment',
                workspaceId: task.workspaceId,
                taskId,
                taskTitle: task.title,
                projectId: task.projectId,
                commentId: comment.id,
                creatorId: task.creatorId,
                assigneeId: task.assigneeId,
                assigneeIds: task.assignees.map((assignee) => assignee.userId),
            },
        })

        const aiIntervention = await maybeTriggerAiInterventionFromTaskComment({
            actorId: session.user.id,
            actorName: session.user.name,
            taskId,
            nextContent: content,
            task: {
                projectId: task.projectId,
                workspaceId: task.workspaceId,
                assignedAiEmployeeId: task.assignedAiEmployeeId,
                permissionPreset: task.permissionPreset,
            },
        })

        return { success: true, comment, aiIntervention }
    } catch (error) {
        console.error('Add task comment error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '添加评论失败',
        }
    }
}

// ============================================
// 更新评论 - 作者 OR TASK UPDATE
// ============================================
export async function updateTaskComment(commentId: string, content: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const textContent = content.trim()
        if (!textContent) {
            return { success: false, message: '内容不能为空' }
        }

        const comment = await prisma.taskComment.findUnique({
            where: { id: commentId },
            select: {
                taskId: true,
                authorId: true,
                content: true,
                task: {
                    select: {
                        workspaceId: true,
                        projectId: true,
                        title: true,
                        creatorId: true,
                        assigneeId: true,
                        assignedAiEmployeeId: true,
                        permissionPreset: true,
                        assignees: {
                            select: { userId: true },
                        },
                    },
                },
            },
        })

        if (!comment) {
            return { success: false, message: '评论不存在' }
        }

        const isAuthor = comment.authorId === session.user.id
        if (!isAuthor) {
            const hasPermission = await checkTaskCommentPermission(session.user.id, comment.taskId, 'UPDATE')
            if (!hasPermission) {
                return { success: false, message: '没有权限更新评论' }
            }
        }

        const updated = await prisma.taskComment.update({
            where: { id: commentId },
            data: { content },
        })

        await createMentionNotifications({
            actorId: session.user.id,
            actorName: session.user.name,
            previousContent: comment.content,
            nextContent: content,
            target: {
                kind: 'task-comment',
                workspaceId: comment.task.workspaceId,
                taskId: comment.taskId,
                taskTitle: comment.task.title,
                projectId: comment.task.projectId,
                commentId,
                creatorId: comment.task.creatorId,
                assigneeId: comment.task.assigneeId,
                assigneeIds: comment.task.assignees.map((assignee) => assignee.userId),
            },
        })

        const aiIntervention = await maybeTriggerAiInterventionFromTaskComment({
            actorId: session.user.id,
            actorName: session.user.name,
            taskId: comment.taskId,
            previousContent: comment.content,
            nextContent: content,
            task: {
                projectId: comment.task.projectId,
                workspaceId: comment.task.workspaceId,
                assignedAiEmployeeId: comment.task.assignedAiEmployeeId,
                permissionPreset: comment.task.permissionPreset,
            },
        })

        return { success: true, comment: updated, aiIntervention }
    } catch (error) {
        console.error('Update task comment error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新评论失败',
        }
    }
}

// ============================================
// 删除评论 - 作者 OR TASK DELETE
// ============================================
export async function deleteTaskComment(commentId: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const comment = await prisma.taskComment.findUnique({
            where: { id: commentId },
            select: { taskId: true, authorId: true },
        })

        if (!comment) {
            return { success: false, message: '评论不存在' }
        }

        const isAuthor = comment.authorId === session.user.id
        if (!isAuthor) {
            const hasPermission = await checkTaskCommentPermission(session.user.id, comment.taskId, 'DELETE')
            if (!hasPermission) {
                return { success: false, message: '没有权限删除评论' }
            }
        }

        await prisma.taskComment.delete({
            where: { id: commentId },
        })

        await recordTaskActivity(comment.taskId, ACTIVITY_ACTIONS.COMMENT_DELETED)

        return { success: true, message: '评论已删除' }
    } catch (error) {
        console.error('Delete task comment error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除评论失败',
        }
    }
}

// ============================================
// 获取当前用户对任务评论的权限信息
// ============================================
export interface CommentPermissions {
    currentUserId: string | null
    isProjectOwner: boolean
}

export async function getTaskCommentPermissions(taskId: string): Promise<CommentPermissions> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { currentUserId: null, isProjectOwner: false }
        }

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: { projectId: true },
        })

        if (!task?.projectId) {
            // 任务不属于项目（收件箱任务），只能操作自己的评论
            return { currentUserId: session.user.id, isProjectOwner: false }
        }

        // 检查用户在项目中的角色
        const membership = await prisma.projectMember.findUnique({
            where: {
                projectId_userId: { projectId: task.projectId, userId: session.user.id },
            },
            select: { role: true },
        })

        const isProjectOwner = membership?.role === 'OWNER'

        return {
            currentUserId: session.user.id,
            isProjectOwner,
        }
    } catch (error) {
        console.error('Get task comment permissions error:', error)
        return { currentUserId: null, isProjectOwner: false }
    }
}
