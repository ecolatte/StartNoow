'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { ProjectHealth } from '@prisma/client'
import { checkProjectPermission, checkUpdateCommentPermission } from '@/lib/permissions/permission'
import { emitProjectUpdated, emitProjectUpdatePosted, emitProjectUpdateCommentAdded } from '@/lib/realtime/emitter'
import { getActivityCategory, type ActivityCategory } from '@/lib/utils/activity-utils'
import { createMentionNotifications } from '@/lib/mention-notifications'
import { diffAddedAgentMentionIds, extractAgentMentionIds } from '@/lib/mention-extraction'

const PROJECT_AI_INTERVENTION_ACTION = 'AI_INTERVENTION_REQUESTED'

type ProjectUpdateCommentAiInterventionContext = {
    projectId: string
    projectName: string
    workspaceId: string
    updateId: string
    commentId: string
}

export interface ProjectAiInterventionResult {
    triggered: boolean
    aiEmployeeId: string
    aiEmployeeName: string
    prompt: string
}

type ProjectUpdateAiInterventionContext = {
    projectId: string
    projectName: string
    workspaceId: string
    updateId: string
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

function normalizeRichTextPlainText(content: string): string {
    return content
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function truncateText(value: string, maxLength: number): string {
    if (value.length <= maxLength) {
        return value
    }

    return `${value.slice(0, Math.max(0, maxLength - 3))}...`
}

function buildProjectAiInterventionPrompt(input: {
    aiEmployeeName: string
    projectName: string
    contentLabel: string
    contentText: string
}) {
    const normalizedContent = truncateText(input.contentText, 600)

    return [
        `请以“${input.aiEmployeeName}”的岗位职责介入当前项目。`,
        `你刚在项目协作内容中被点名，请先结合当前项目上下文理解这条协作请求。`,
        `项目：${input.projectName}`,
        `${input.contentLabel}：${normalizedContent || '无具体内容'}`,
        '请先给出你的理解、下一步建议；如果信息不足，明确指出缺口并提出你需要的补充信息。',
    ].join('\n')
}

async function maybeTriggerAiInterventionFromProjectUpdate(input: {
    actorId: string
    actorName?: string | null
    nextContent: string
    previousContent?: string
    context: ProjectUpdateAiInterventionContext
}): Promise<ProjectAiInterventionResult | null> {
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
                workspaceId: input.context.workspaceId,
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
            console.warn('[ProjectUpdate] Mentioned smart member is not available:', targetAiEmployeeId)
            return null
        }

        const aiEmployeeName = getAiMemberDisplayName(aiEmployee)
        const updateText = normalizeRichTextPlainText(input.nextContent)

        await prisma.projectActivity.create({
            data: {
                projectId: input.context.projectId,
                userId: input.actorId,
                action: PROJECT_AI_INTERVENTION_ACTION,
                field: 'projectUpdate',
                newValue: aiEmployeeName,
                metadata: {
                    source: 'project_update',
                    updateId: input.context.updateId,
                    aiEmployeeId: aiEmployee.id,
                    aiEmployeeName,
                },
            },
        })

        emitProjectUpdated(
            input.context.projectId,
            input.actorId,
            input.actorName || '',
            ['aiInterventionRequested']
        ).catch((error) => {
            console.error('[Realtime] Failed to emit project update after AI intervention request:', error)
        })

        return {
            triggered: true,
            aiEmployeeId: aiEmployee.id,
            aiEmployeeName,
            prompt: buildProjectAiInterventionPrompt({
                aiEmployeeName,
                projectName: input.context.projectName,
                contentLabel: '项目更新内容',
                contentText: updateText,
            }),
        }
    } catch (error) {
        console.error('[ProjectUpdate] Failed to trigger AI intervention from update mention:', error)
        return null
    }
}

async function maybeTriggerAiInterventionFromProjectUpdateComment(input: {
    actorId: string
    actorName?: string | null
    nextContent: string
    previousContent?: string
    context: ProjectUpdateCommentAiInterventionContext
}): Promise<ProjectAiInterventionResult | null> {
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
                workspaceId: input.context.workspaceId,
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
            console.warn('[ProjectUpdateComment] Mentioned smart member is not available:', targetAiEmployeeId)
            return null
        }

        const aiEmployeeName = getAiMemberDisplayName(aiEmployee)
        const commentText = normalizeRichTextPlainText(input.nextContent)

        await prisma.projectActivity.create({
            data: {
                projectId: input.context.projectId,
                userId: input.actorId,
                action: PROJECT_AI_INTERVENTION_ACTION,
                field: 'projectUpdateComment',
                newValue: aiEmployeeName,
                metadata: {
                    source: 'project_update_comment',
                    updateId: input.context.updateId,
                    commentId: input.context.commentId,
                    aiEmployeeId: aiEmployee.id,
                    aiEmployeeName,
                },
            },
        })

        emitProjectUpdated(
            input.context.projectId,
            input.actorId,
            input.actorName || '',
            ['aiInterventionRequested']
        ).catch((error) => {
            console.error('[Realtime] Failed to emit project update after AI intervention request:', error)
        })

        return {
            triggered: true,
            aiEmployeeId: aiEmployee.id,
            aiEmployeeName,
            prompt: buildProjectAiInterventionPrompt({
                aiEmployeeName,
                projectName: input.context.projectName,
                contentLabel: '评论内容',
                contentText: commentText,
            }),
        }
    } catch (error) {
        console.error('[ProjectUpdateComment] Failed to trigger AI intervention from comment mention:', error)
        return null
    }
}

/**
 * 检查用户是否有权限发布项目更新
 * 使用新的数据库权限服务
 */
async function canPublishUpdate(projectId: string, userId: string): Promise<boolean> {
    return checkProjectPermission(userId, projectId, 'UPDATE', 'CREATE')
}

/**
 * 检查用户是否有权限管理项目更新 (编辑/删除)
 */
async function canManageUpdate(projectId: string, userId: string): Promise<boolean> {
    return checkProjectPermission(userId, projectId, 'UPDATE', 'MANAGE')
}

export interface CreateProjectUpdateInput {
    projectId: string
    health: ProjectHealth
    content: string
}

export interface ProjectUpdateAuthor {
    id: string
    name: string | null
    avatarUrl: string | null
}

export interface ProjectUpdateCommentData {
    id: string
    content: string
    createdAt: Date
    author: ProjectUpdateAuthor | null
}

export interface ProjectUpdateData {
    id: string
    health: ProjectHealth
    content: string
    createdAt: Date
    authorId?: string
    author: ProjectUpdateAuthor | null
    comments: ProjectUpdateCommentData[]
}

export interface ProjectTimelineActivityData {
    id: string
    projectId: string
    userId: string
    action: string
    field: string | null
    oldValue: string | null
    newValue: string | null
    metadata: Record<string, unknown> | null
    createdAt: Date
    user?: ProjectUpdateAuthor
}

export interface ProjectTimelineActivityStats {
    project: number
    task: number
    phase: number
    member: number
    other: number
}

export interface ProjectTimelineProjectUpdateItem {
    id: string
    type: 'project_update'
    dayKey: string
    sortAt: Date
    update: ProjectUpdateData
}

export interface ProjectTimelineActivitySummaryItem {
    id: string
    type: 'activity_summary'
    dayKey: string
    dayLabel: string
    sortAt: Date
    totalCount: number
    stats: ProjectTimelineActivityStats
    activities: ProjectTimelineActivityData[]
}

export type ProjectTimelineItem = ProjectTimelineProjectUpdateItem | ProjectTimelineActivitySummaryItem

const DEFAULT_TIMELINE_UPDATE_LIMIT = 10
const DEFAULT_TIMELINE_ACTIVITY_LIMIT = 100

function getSafeTimeZone(timezone?: string) {
    return timezone || 'UTC'
}

function formatDayKey(date: Date, timeZone: string) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date)
}

function formatDayLabel(date: Date, timeZone: string) {
    return new Intl.DateTimeFormat('zh-CN', {
        timeZone,
        month: 'numeric',
        day: 'numeric',
    }).format(date).replace(/\//g, '月').replace(/$/, '日')
}

function createEmptyActivityStats(): ProjectTimelineActivityStats {
    return {
        project: 0,
        task: 0,
        phase: 0,
        member: 0,
        other: 0,
    }
}

function mapProjectUpdate(
    update: {
        id: string
        authorId: string
        health: ProjectHealth
        content: string
        createdAt: Date
        comments: {
            id: string
            content: string
            createdAt: Date
            author: ProjectUpdateAuthor | null
        }[]
    },
    authorMap: Map<string, ProjectUpdateAuthor>
): ProjectUpdateData {
    return {
        id: update.id,
        authorId: update.authorId,
        health: update.health,
        content: update.content,
        createdAt: update.createdAt,
        author: authorMap.get(update.authorId) || null,
        comments: update.comments.map(comment => ({
            id: comment.id,
            content: comment.content,
            createdAt: comment.createdAt,
            author: comment.author,
        })),
    }
}

export async function createProjectUpdate(data: CreateProjectUpdateInput) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const project = await prisma.project.findUnique({
            where: { id: data.projectId },
            select: {
                id: true,
                name: true,
                workspaceId: true,
                status: true,
                _count: {
                    select: { updates: true },
                },
            },
        })

        if (!project || project.status === 'DELETED') {
            return { success: false, message: '项目不存在' }
        }

        const hasStartedBefore = project.status !== 'PLANNED' || project._count.updates > 0
        if (!hasStartedBefore) {
            return { success: false, message: '项目未启动前不能发布更新' }
        }

        // 检查权限：只有项目 OWNER 和 MEMBER 可以发布更新
        const hasPermission = await canPublishUpdate(data.projectId, session.user.id)
        if (!hasPermission) {
            return { success: false, message: '只有项目负责人和成员可以发布更新' }
        }

        const update = await prisma.projectUpdate.create({
            data: {
                projectId: data.projectId,
                authorId: session.user.id,
                health: data.health,
                content: data.content,
            },
        })

        // 同步更新项目健康状态
        await prisma.project.update({
            where: { id: data.projectId },
            data: { health: data.health },
        })

        // 记录活动
        await prisma.projectActivity.create({
            data: {
                projectId: data.projectId,
                userId: session.user.id,
                action: 'UPDATED',
                field: 'update',
                newValue: data.health,
            },
        }).catch(err => console.error('Failed to log activity:', err))

        revalidatePath(`/projects/${data.projectId}`)

        // 实时更新：发射项目更新发布事件
        emitProjectUpdatePosted(
            data.projectId,
            update.id,
            session.user.id,
            session.user.name || '',
            data.health
        ).catch(err => console.error('[Realtime] Failed to emit project update posted:', err))

        await createMentionNotifications({
            actorId: session.user.id,
            actorName: session.user.name,
            nextContent: data.content,
            target: {
                kind: 'project-update',
                workspaceId: project.workspaceId,
                projectId: data.projectId,
                projectName: project.name,
                updateId: update.id,
            },
        })

        const aiIntervention = await maybeTriggerAiInterventionFromProjectUpdate({
            actorId: session.user.id,
            actorName: session.user.name,
            nextContent: data.content,
            context: {
                projectId: data.projectId,
                projectName: project.name,
                workspaceId: project.workspaceId,
                updateId: update.id,
            },
        })

        return { success: true, update, aiIntervention }
    } catch (error) {
        console.error('Create project update error:', error)
        return { success: false, message: '创建更新失败' }
    }
}

export async function getProjectUpdates(projectId: string, limit = 10) {
    try {
        const updates = await prisma.projectUpdate.findMany({
            where: { projectId },
            orderBy: { createdAt: 'desc' },
            take: limit,
            include: {
                project: {
                    select: { name: true },
                },
                comments: {
                    orderBy: { createdAt: 'asc' },
                    include: {
                        author: { select: { id: true, name: true, avatarUrl: true } },
                    },
                },
            },
        })

        // 获取作者信息
        const authorIds = [...new Set(updates.map(u => u.authorId))]
        const authors = await prisma.user.findMany({
            where: { id: { in: authorIds } },
            select: { id: true, name: true, avatarUrl: true },
        })
        const authorMap = new Map(authors.map(a => [a.id, a]))

        return {
            success: true,
            updates: updates.map(update => mapProjectUpdate(update, authorMap)),
        }
    } catch (error) {
        console.error('Get project updates error:', error)
        return { success: false, updates: [] }
    }
}

export async function getProjectTimeline(
    projectId: string,
    options?: {
        timezone?: string
        updateLimit?: number
        activityLimit?: number
    }
): Promise<{ success: boolean; items: ProjectTimelineItem[] }> {
    try {
        const timeZone = getSafeTimeZone(options?.timezone)
        const [updates, activities] = await Promise.all([
            prisma.projectUpdate.findMany({
                where: { projectId },
                orderBy: { createdAt: 'desc' },
                take: options?.updateLimit ?? DEFAULT_TIMELINE_UPDATE_LIMIT,
                include: {
                    comments: {
                        orderBy: { createdAt: 'asc' },
                        include: {
                            author: { select: { id: true, name: true, avatarUrl: true } },
                        },
                    },
                },
            }),
            prisma.projectActivity.findMany({
                where: {
                    projectId,
                    NOT: {
                        action: 'UPDATED',
                        field: 'update',
                    },
                },
                orderBy: { createdAt: 'desc' },
                take: options?.activityLimit ?? DEFAULT_TIMELINE_ACTIVITY_LIMIT,
            }),
        ])

        const authorIds = [...new Set(updates.map(update => update.authorId))]
        const activityUserIds = [...new Set(activities.map(activity => activity.userId))]
        const users = await prisma.user.findMany({
            where: { id: { in: [...new Set([...authorIds, ...activityUserIds])] } },
            select: { id: true, name: true, avatarUrl: true },
        })
        const userMap = new Map(users.map(user => [user.id, user]))

        const updateItems: ProjectTimelineProjectUpdateItem[] = updates.map(update => {
            const mapped = mapProjectUpdate(update, userMap)
            return {
                id: `project-update:${mapped.id}`,
                type: 'project_update',
                dayKey: formatDayKey(mapped.createdAt, timeZone),
                sortAt: mapped.createdAt,
                update: mapped,
            }
        })

        const activitySummaries = new Map<string, ProjectTimelineActivitySummaryItem>()

        for (const activity of activities) {
            const dayKey = formatDayKey(activity.createdAt, timeZone)
            const user = userMap.get(activity.userId)
            const mappedActivity: ProjectTimelineActivityData = {
                id: activity.id,
                projectId: activity.projectId,
                userId: activity.userId,
                action: activity.action,
                field: activity.field,
                oldValue: activity.oldValue,
                newValue: activity.newValue,
                metadata: activity.metadata as Record<string, unknown> | null,
                createdAt: activity.createdAt,
                user,
            }

            if (!activitySummaries.has(dayKey)) {
                activitySummaries.set(dayKey, {
                    id: `activity-summary:${projectId}:${dayKey}`,
                    type: 'activity_summary',
                    dayKey,
                    dayLabel: formatDayLabel(activity.createdAt, timeZone),
                    sortAt: activity.createdAt,
                    totalCount: 0,
                    stats: createEmptyActivityStats(),
                    activities: [],
                })
            }

            const summary = activitySummaries.get(dayKey)!
            summary.totalCount += 1
            summary.activities.push(mappedActivity)
            if (activity.createdAt > summary.sortAt) {
                summary.sortAt = activity.createdAt
            }

            const category = getActivityCategory(mappedActivity) as ActivityCategory
            summary.stats[category] += 1
        }

        const items: ProjectTimelineItem[] = [
            ...updateItems,
            ...Array.from(activitySummaries.values()).map(summary => ({
                ...summary,
                activities: summary.activities.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime()),
            })),
        ]

        items.sort((left, right) => {
            if (left.dayKey !== right.dayKey) {
                return right.dayKey.localeCompare(left.dayKey)
            }
            if (left.type !== right.type) {
                return left.type === 'project_update' ? -1 : 1
            }
            return right.sortAt.getTime() - left.sortAt.getTime()
        })

        return {
            success: true,
            items,
        }
    } catch (error) {
        console.error('Get project timeline error:', error)
        return { success: false, items: [] }
    }
}

export async function deleteProjectUpdate(updateId: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const update = await prisma.projectUpdate.findUnique({
            where: { id: updateId },
            select: {
                authorId: true,
                projectId: true,
                content: true,
                project: {
                    select: {
                        name: true,
                        workspaceId: true,
                    },
                },
            },
        })

        if (!update) {
            return { success: false, message: '更新不存在' }
        }

        // 只有作者或有管理权限的人可以删除
        const isAuthor = update.authorId === session.user.id
        const canManage = await canManageUpdate(update.projectId, session.user.id)
        if (!isAuthor && !canManage) {
            return { success: false, message: '没有权限删除此更新' }
        }

        await prisma.projectUpdate.delete({
            where: { id: updateId },
        })

        revalidatePath(`/projects/${update.projectId}`)

        return { success: true }
    } catch (error) {
        console.error('Delete project update error:', error)
        return { success: false, message: '删除失败' }
    }
}

// 编辑更新
export async function updateProjectUpdate(updateId: string, data: { health?: ProjectHealth; content?: string }) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const update = await prisma.projectUpdate.findUnique({
            where: { id: updateId },
            select: {
                authorId: true,
                projectId: true,
                content: true,
                project: {
                    select: {
                        name: true,
                        workspaceId: true,
                    },
                },
            },
        })

        if (!update) {
            return { success: false, message: '更新不存在' }
        }

        // 只有作者或有管理权限的人可以编辑
        const isAuthor = update.authorId === session.user.id
        const canManage = await canManageUpdate(update.projectId, session.user.id)
        if (!isAuthor && !canManage) {
            return { success: false, message: '没有权限编辑此更新' }
        }

        const updated = await prisma.projectUpdate.update({
            where: { id: updateId },
            data: {
                ...(data.health && { health: data.health }),
                ...(data.content && { content: data.content }),
            },
        })

        // 如果更新了健康状态，同步到项目
        if (data.health) {
            await prisma.project.update({
                where: { id: update.projectId },
                data: { health: data.health },
            })
        }

        revalidatePath(`/projects/${update.projectId}`)

        if (data.content !== undefined) {
            await createMentionNotifications({
                actorId: session.user.id,
                actorName: session.user.name,
                previousContent: update.content,
                nextContent: data.content,
                target: {
                    kind: 'project-update',
                    workspaceId: update.project.workspaceId,
                    projectId: update.projectId,
                    projectName: update.project.name,
                    updateId,
                },
            })
        }

        const aiIntervention = data.content !== undefined
            ? await maybeTriggerAiInterventionFromProjectUpdate({
                actorId: session.user.id,
                actorName: session.user.name,
                previousContent: update.content,
                nextContent: data.content,
                context: {
                    projectId: update.projectId,
                    projectName: update.project.name,
                    workspaceId: update.project.workspaceId,
                    updateId,
                },
            })
            : null

        return { success: true, update: updated, aiIntervention }
    } catch (error) {
        console.error('Update project update error:', error)
        return { success: false, message: '更新失败' }
    }
}

export async function getProjectUpdateComments(updateId: string) {
    try {
        const comments = await prisma.projectUpdateComment.findMany({
            where: { updateId },
            orderBy: { createdAt: 'asc' },
            include: { author: { select: { id: true, name: true, avatarUrl: true } } },
        })
        return {
            success: true,
            comments: comments.map(c => ({
                id: c.id,
                content: c.content,
                createdAt: c.createdAt,
                author: c.author ? { id: c.author.id, name: c.author.name, avatarUrl: c.author.avatarUrl } : null,
            })),
        }
    } catch (error) {
        console.error('Get project update comments error:', error)
        return { success: false, comments: [] }
    }
}

export async function createProjectUpdateComment(updateId: string, content: string) {
    try {
        const session = await auth()
        const userId = session?.user?.id

        if (!userId) {
            return { success: false, message: '请先登录' }
        }

        const textContent = content.replace(/<[^>]*>/g, '').trim()
        if (!textContent) {
            return { success: false, message: '内容不能为空' }
        }

        const canComment = await checkUpdateCommentPermission(userId, updateId, 'CREATE')
        if (!canComment) {
            return { success: false, message: '没有权限评论该项目更新' }
        }

        const comment = await prisma.projectUpdateComment.create({
            data: {
                updateId,
                authorId: userId,
                content,
            },
            include: {
                author: { select: { id: true, name: true, avatarUrl: true } },
                update: {
                    select: {
                        projectId: true,
                        project: {
                            select: {
                                name: true,
                                workspaceId: true,
                            },
                        },
                    },
                },
            },
        })

        // 实时更新：发射评论添加事件
        emitProjectUpdateCommentAdded(
            comment.update.projectId,
            updateId,
            comment.id,
            session.user.id,
            session.user.name || ''
        ).catch(err => console.error('[Realtime] Failed to emit update comment added:', err))

        await createMentionNotifications({
            actorId: session.user.id,
            actorName: session.user.name,
            nextContent: content,
            target: {
                kind: 'project-update-comment',
                workspaceId: comment.update.project.workspaceId,
                projectId: comment.update.projectId,
                projectName: comment.update.project.name,
                updateId,
                commentId: comment.id,
            },
        })

        const aiIntervention = await maybeTriggerAiInterventionFromProjectUpdateComment({
            actorId: session.user.id,
            actorName: session.user.name,
            nextContent: content,
            context: {
                projectId: comment.update.projectId,
                projectName: comment.update.project.name,
                workspaceId: comment.update.project.workspaceId,
                updateId,
                commentId: comment.id,
            },
        })

        return {
            success: true,
            comment: {
                id: comment.id,
                content: comment.content,
                createdAt: comment.createdAt,
                author: comment.author ? { id: comment.author.id, name: comment.author.name, avatarUrl: comment.author.avatarUrl } : null,
            },
            aiIntervention,
        }
    } catch (error) {
        console.error('Create project update comment error:', error)
        return { success: false, message: '创建评论失败' }
    }
}

// 编辑评论
export async function updateProjectUpdateComment(commentId: string, content: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const textContent = content.replace(/<[^>]*>/g, '').trim()
        if (!textContent) {
            return { success: false, message: '内容不能为空' }
        }

        const comment = await prisma.projectUpdateComment.findUnique({
            where: { id: commentId },
            include: {
                update: {
                    select: {
                        projectId: true,
                        project: {
                            select: {
                                name: true,
                                workspaceId: true,
                            },
                        },
                    },
                },
            },
        })

        if (!comment) {
            return { success: false, message: '评论不存在' }
        }

        // 只有作者或有管理权限的人可以编辑
        const isAuthor = comment.authorId === session.user.id
        const canEdit = await checkUpdateCommentPermission(session.user.id, comment.updateId, 'UPDATE')
        if (!isAuthor && !canEdit) {
            return { success: false, message: '没有权限编辑此评论' }
        }

        const updated = await prisma.projectUpdateComment.update({
            where: { id: commentId },
            data: { content },
            include: { author: { select: { id: true, name: true, avatarUrl: true } } },
        })

        await createMentionNotifications({
            actorId: session.user.id,
            actorName: session.user.name,
            previousContent: comment.content,
            nextContent: content,
            target: {
                kind: 'project-update-comment',
                workspaceId: comment.update.project.workspaceId,
                projectId: comment.update.projectId,
                projectName: comment.update.project.name,
                updateId: comment.updateId,
                commentId,
            },
        })

        const aiIntervention = await maybeTriggerAiInterventionFromProjectUpdateComment({
            actorId: session.user.id,
            actorName: session.user.name,
            previousContent: comment.content,
            nextContent: content,
            context: {
                projectId: comment.update.projectId,
                projectName: comment.update.project.name,
                workspaceId: comment.update.project.workspaceId,
                updateId: comment.updateId,
                commentId,
            },
        })

        return {
            success: true,
            comment: {
                id: updated.id,
                content: updated.content,
                createdAt: updated.createdAt,
                author: updated.author ? { id: updated.author.id, name: updated.author.name, avatarUrl: updated.author.avatarUrl } : null,
            },
            aiIntervention,
        }
    } catch (error) {
        console.error('Update project update comment error:', error)
        return { success: false, message: '更新评论失败' }
    }
}

// 删除评论
export async function deleteProjectUpdateComment(commentId: string) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const comment = await prisma.projectUpdateComment.findUnique({
            where: { id: commentId },
            include: {
                update: {
                    select: { projectId: true },
                },
            },
        })

        if (!comment) {
            return { success: false, message: '评论不存在' }
        }

        // 只有作者或有管理权限的人可以删除
        const isAuthor = comment.authorId === session.user.id
        const canDelete = await checkUpdateCommentPermission(session.user.id, comment.updateId, 'DELETE')
        if (!isAuthor && !canDelete) {
            return { success: false, message: '没有权限删除此评论' }
        }

        await prisma.projectUpdateComment.delete({
            where: { id: commentId },
        })

        return { success: true }
    } catch (error) {
        console.error('Delete project update comment error:', error)
        return { success: false, message: '删除评论失败' }
    }
}
