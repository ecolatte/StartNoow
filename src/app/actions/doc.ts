'use server'

import { Prisma, prisma } from '@/lib/prisma'
import { revalidatePath, unstable_noStore } from 'next/cache'
import { auth } from '@/auth'
import { indexDocument } from './vector'
import { getOrCreatePersonalWorkspace } from './workspace'
import { checkWorkspacePermission, checkDocumentPermission, checkProjectPermission } from '@/lib/permissions/permission'
import { emitDocCreated, emitDocUpdated } from '@/lib/realtime/emitter'
import { assertDocumentEditLockOwner } from '@/lib/documents/edit-lock'
import { createMentionNotifications } from '@/lib/mention-notifications'
import { diffAddedAgentMentionIds } from '@/lib/mention-extraction'

export interface DocResult {
    success: boolean
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data?: any
    error?: string
    aiIntervention?: DocumentAiInterventionResult | null
}

export interface DocumentAiInterventionResult {
    triggered: boolean
    aiEmployeeId: string
    aiEmployeeName: string
    prompt: string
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

function flattenRichTextToPlainText(value: unknown): string {
    if (!value) {
        return ''
    }

    if (typeof value === 'string') {
        return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()
    }

    if (Array.isArray(value)) {
        return value
            .map((item) => flattenRichTextToPlainText(item))
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
    }

    if (typeof value !== 'object') {
        return ''
    }

    const node = value as {
        type?: string
        text?: string
        attrs?: {
            label?: string
        }
        content?: unknown[]
    }

    if (node.type === 'text' && typeof node.text === 'string') {
        return node.text
    }

    if (node.type === 'mention' && node.attrs?.label) {
        return node.attrs.label
    }

    if (Array.isArray(node.content)) {
        return node.content
            .map((item) => flattenRichTextToPlainText(item))
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
    }

    return ''
}

function truncateText(value: string, maxLength: number): string {
    if (value.length <= maxLength) {
        return value
    }

    return `${value.slice(0, Math.max(0, maxLength - 3))}...`
}

function buildDocumentAiInterventionPrompt(input: {
    aiEmployeeName: string
    docTitle: string
    projectName?: string | null
    contentText: string
}) {
    const normalizedContent = truncateText(input.contentText, 600)

    return [
        `请以“${input.aiEmployeeName}”的岗位职责介入当前文档协作。`,
        '你刚在文档内容中被点名，请先结合当前文档上下文理解这次协作请求。',
        `文档：${input.docTitle}`,
        input.projectName ? `所属项目：${input.projectName}` : null,
        `文档内容片段：${normalizedContent || '无具体内容'}`,
        '请先给出你的理解、下一步建议；如果信息不足，明确指出需要补充的上下文。',
    ].filter(Boolean).join('\n')
}

async function maybeTriggerAiInterventionFromDocumentContent(input: {
    actorId: string
    nextContent: unknown
    previousContent?: unknown
    doc: {
        id: string
        title: string
        workspaceId: string
        projectId?: string | null
        projectName?: string | null
    }
}): Promise<DocumentAiInterventionResult | null> {
    const candidateAiEmployeeIds = input.previousContent
        ? diffAddedAgentMentionIds(input.previousContent, input.nextContent)
        : []

    const targetAiEmployeeId = candidateAiEmployeeIds[0]
    if (!targetAiEmployeeId) {
        return null
    }

    try {
        const aiEmployee = await prisma.aiEmployee.findFirst({
            where: {
                id: targetAiEmployeeId,
                workspaceId: input.doc.workspaceId,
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
            console.warn('[Doc] Mentioned smart member is not available:', targetAiEmployeeId)
            return null
        }

        const aiEmployeeName = getAiMemberDisplayName(aiEmployee)
        const contentText = flattenRichTextToPlainText(input.nextContent)

        if (input.doc.projectId) {
            await prisma.projectActivity.create({
                data: {
                    projectId: input.doc.projectId,
                    userId: input.actorId,
                    action: 'AI_INTERVENTION_REQUESTED',
                    field: 'document',
                    newValue: aiEmployeeName,
                    metadata: {
                        source: 'document',
                        docId: input.doc.id,
                        docTitle: input.doc.title,
                        aiEmployeeId: aiEmployee.id,
                        aiEmployeeName,
                    },
                },
            })
        }

        return {
            triggered: true,
            aiEmployeeId: aiEmployee.id,
            aiEmployeeName,
            prompt: buildDocumentAiInterventionPrompt({
                aiEmployeeName,
                docTitle: input.doc.title,
                projectName: input.doc.projectName,
                contentText,
            }),
        }
    } catch (error) {
        console.error('[Doc] Failed to trigger AI intervention from document mention:', error)
        return null
    }
}

/**
 * 创建新文档
 * @param title 文档标题
 * @param projectId 关联项目 ID（可选）
 * @param folderId 团队文件夹 ID（可选）
 * @param docFolderId 个人文件夹 ID（可选）
 * @param docType 文档类型（可选）
 * @param workspaceId 工作区 ID（可选，传 'personal' 表示个人空间，传具体 ID 表示团队空间）
 */
export async function createDoc(
    title: string,
    projectId?: string,
    folderId?: string,
    docFolderId?: string,  // 个人文件夹 ID
    docType?: 'GENERAL' | 'CONTRACT',  // 文档类型
    workspaceId?: string  // 工作区 ID，'personal' 表示个人空间
): Promise<DocResult> {
    try {
        // 获取当前登录用户
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 如果是项目文档，强制使用项目所属工作区，避免使用用户默认工作区/个人空间导致“只有创建者能看到”
        if (projectId) {
            const project = await prisma.project.findUnique({
                where: { id: projectId },
                select: { workspaceId: true },
            })
            if (!project) {
                return { success: false, error: '项目不存在' }
            }

            const canCreateInProject = await checkProjectPermission(
                session.user.id,
                projectId,
                'DOCUMENT',
                'CREATE'
            )
            if (!canCreateInProject) {
                return { success: false, error: '无权限访问该项目' }
            }

            workspaceId = project.workspaceId
            docFolderId = undefined // 项目文档不应挂在个人文档文件夹下
        }

        // 处理 workspaceId：
        // - 'personal' 或未传入：获取或创建用户的个人工作空间
        // - 具体 ID：直接使用
        let targetWorkspaceId = workspaceId
        if (!workspaceId || workspaceId === 'personal') {
            const wsResult = await getOrCreatePersonalWorkspace()
            if (wsResult.success && wsResult.workspaceId) {
                targetWorkspaceId = wsResult.workspaceId
            } else {
                return { success: false, error: '无法获取个人团队' }
            }
        }

        if (!targetWorkspaceId) {
            return { success: false, error: '没有可用的团队' }
        }

        // 检查权限：需要 DOCUMENT CREATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            targetWorkspaceId,
            'DOCUMENT',
            'CREATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限创建文档' }
        }

        const doc = await prisma.$transaction(async (tx) => {
            const maxDocNumber = await tx.document.aggregate({
                where: { workspaceId: targetWorkspaceId },
                _max: { number: true },
            })
            const ws = await tx.workspace.findUnique({
                where: { id: targetWorkspaceId },
                select: { documentCounter: true },
            })
            const currentMax = Math.max(ws?.documentCounter || 0, maxDocNumber._max.number || 0)
            const docNumber = currentMax + 1

            await tx.workspace.update({
                where: { id: targetWorkspaceId },
                data: { documentCounter: docNumber },
            })

            return tx.document.create({
                data: {
                    number: docNumber,
                    title: title,  // 保留用户传入的标题，可以为空
                    // 初始化一个包含空段落的文档，这样用户可以直接输入
                    content: { type: 'doc', content: [{ type: 'paragraph' }] },
                    workspaceId: targetWorkspaceId,
                    authorId: session.user.id,  // 使用当前登录用户
                    projectId: projectId || null,
                    folderId: folderId || null,
                    docFolderId: docFolderId || null,  // 个人文件夹
                    docType: docType || 'GENERAL',  // 文档类型，默认为普通文档
                },
            })
        }, { isolationLevel: 'Serializable' })

        revalidatePath('/docs')
        revalidatePath('/')
        if (projectId) {
            revalidatePath(`/projects/${projectId}`)
        }

        // 异步索引文档（不阻塞返回）
        indexDocument(doc.id).catch(err => {
            console.error('Failed to index new document:', err)
        })

        // 实时更新：发射文档创建事件
        if (projectId) {
            emitDocCreated(
                doc.id,
                projectId,
                session.user.id,
                session.user.name || '',
                doc.title
            ).catch(err => console.error('[Realtime] Failed to emit doc created:', err))
        }

        return { success: true, data: doc }
    } catch (error) {
        console.error('Create doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '创建文档失败',
        }
    }
}

/**
 * 更新文档
 */
export async function updateDoc(
    id: string,
    data: { title?: string; content?: unknown; projectId?: string | null },
    silent: boolean = false
): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id },
            select: {
                workspaceId: true,
                projectId: true,
                authorId: true,
                deletedAt: true,
                content: true,
                title: true,
                project: {
                    select: {
                        name: true,
                    },
                },
            },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }
        if (existingDoc.deletedAt) {
            return { success: false, error: '文档已删除' }
        }

        // 如果要绑定到项目，确保文档属于项目所在工作区（否则会导致项目页成员/管理员看不到）
        let projectWorkspaceId: string | null = null
        if (data.projectId !== undefined && data.projectId) {
            const project = await prisma.project.findUnique({
                where: { id: data.projectId },
                select: { workspaceId: true, deletedAt: true, status: true },
            })
            if (!project) {
                return { success: false, error: '项目不存在' }
            }
            if (project.deletedAt || project.status === 'DELETED') {
                return { success: false, error: '项目已删除' }
            }
            projectWorkspaceId = project.workspaceId
            const canCreateInProject = await checkProjectPermission(
                session.user.id,
                data.projectId,
                'DOCUMENT',
                'CREATE'
            )
            if (!canCreateInProject) {
                return { success: false, error: '无权限访问该项目' }
            }
        }

        // 检查权限：使用 checkDocumentPermission，支持创建者特殊规则
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            existingDoc,
            'UPDATE'
        )
        console.log('[updateDoc] Permission check:', {
            userId: session.user.id,
            docId: id,
            authorId: existingDoc.authorId,
            isAuthor: existingDoc.authorId === session.user.id,
            hasPermission,
        })
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档' }
        }

        await assertDocumentEditLockOwner(id, session.user.id)

        const updateData: Prisma.DocumentUncheckedUpdateInput = {
            ...(data.title !== undefined && { title: data.title }),
            ...(data.content !== undefined && { content: data.content as Prisma.InputJsonValue }),
            ...(data.projectId !== undefined && { projectId: data.projectId }),
            ...(projectWorkspaceId && existingDoc.workspaceId !== projectWorkspaceId && {
                workspaceId: projectWorkspaceId,
                docFolderId: null,
                folderId: null,
            }),
            updatedAt: new Date(),
        }

        const doc = await prisma.document.update({
            where: { id },
            data: updateData,
        })

        revalidatePath('/docs')
        revalidatePath(`/docs/${id}`)
        revalidatePath('/')

        // 异步重新索引文档（不阻塞返回）
        indexDocument(id).catch(err => {
            console.error('Failed to reindex document:', err)
        })

        // 实时更新：发射文档更新事件
        if (existingDoc.projectId && !silent) {
            emitDocUpdated(
                id,
                existingDoc.projectId,
                session.user.id,
                session.user.name || '',
                data.title
            ).catch(err => console.error('[Realtime] Failed to emit doc updated:', err))
        }

        if (data.content !== undefined) {
            await createMentionNotifications({
                actorId: session.user.id,
                actorName: session.user.name,
                previousContent: existingDoc.content,
                nextContent: data.content,
                target: {
                    kind: 'document',
                    workspaceId: doc.workspaceId,
                    docId: doc.id,
                    docTitle: data.title ?? doc.title ?? existingDoc.title ?? '未命名文档',
                    authorId: doc.authorId,
                },
            })
        }

        const aiIntervention = data.content !== undefined
            ? await maybeTriggerAiInterventionFromDocumentContent({
                actorId: session.user.id,
                previousContent: existingDoc.content,
                nextContent: data.content,
                doc: {
                    id: doc.id,
                    title: data.title ?? doc.title ?? existingDoc.title ?? '未命名文档',
                    workspaceId: doc.workspaceId,
                    projectId: doc.projectId,
                    projectName: existingDoc.project?.name ?? null,
                },
            })
            : null

        return { success: true, data: doc, aiIntervention }
    } catch (error) {
        console.error('Update doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '更新文档失败',
        }
    }
}

/**
 * 通不知道文档编辑结束（用于离开页面时推送更新）
 */
export async function notifyDocEditEnd(docId: string): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        const doc = await prisma.document.findUnique({
            where: { id: docId },
            select: { projectId: true, title: true, authorId: true, workspaceId: true },
        })

        if (!doc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限 - 只要有读取/写入权限都可以触发通知，但通常是编辑者触发
        // 这里简化为有 update 权限或者是作者
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            doc,
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '无权限' }
        }

        if (doc.projectId) {
            emitDocUpdated(
                docId,
                doc.projectId,
                session.user.id,
                session.user.name || '',
                doc.title // 这里不需要 alert 文本，因为是静默更新（或按前端逻辑处理）
            ).catch(err => console.error('[Realtime] Failed to emit doc edit end:', err))
        }

        return { success: true }
    } catch (error) {
        console.error('Notify doc edit end error:', error)
        return { success: false, error: '通知失败' }
    }
}

/**
 * 获取单个文档
 */
export async function getDoc(id: string): Promise<DocResult> {
    // 禁用缓存，确保每次获取最新数据
    unstable_noStore()

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        const doc = await prisma.document.findUnique({
            where: { id },
            include: {
                author: {
                    select: { id: true, name: true, email: true },
                },
                project: {
                    select: { id: true, name: true, deletedAt: true, status: true },
                },
                workspace: {
                    select: { id: true, name: true },
                },
                docFolder: {
                    select: { id: true, name: true },
                },
            },
        })

        if (!doc) {
            return { success: false, error: '文档不存在' }
        }

        if (doc.deletedAt) {
            return { success: false, error: '文档已删除' }
        }

        if (doc.project && (doc.project.deletedAt || doc.project.status === 'DELETED')) {
            return { success: false, error: '项目已删除，文档不可访问' }
        }

        // 检查权限：需要 DOCUMENT READ 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            doc.workspace.id,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限查看文档' }
        }

        // 检查编辑权限：使用 checkDocumentPermission，支持创建者特殊规则
        // 注意：必须使用标量字段 (authorId) 而不是关联对象 (author?.id)
        // 因为当 author 关联为 null 时，author?.id 会返回 undefined，导致创建者规则失效
        const canEdit = await checkDocumentPermission(
            session.user.id,
            {
                workspaceId: doc.workspaceId,
                projectId: doc.projectId,
                authorId: doc.authorId,
            },
            'UPDATE'
        )

        return { success: true, data: { ...doc, canEdit } }
    } catch (error) {
        console.error('Get doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取文档失败',
        }
    }
}

/**
 * 获取文档列表
 * @param workspaceId 工作区 ID，'personal' 表示个人空间，具体 ID 表示团队空间
 * @param projectId 项目 ID（可选）
 */
export async function getDocs(workspaceId?: string, projectId?: string): Promise<DocResult> {
    // 禁用缓存，确保每次获取最新数据
    unstable_noStore()

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: true, data: [] }
        }

        const currentUserId = session.user.id

        // 判断是个人空间还是团队空间
        const isPersonalSpace = !workspaceId || workspaceId === 'personal'

        // 获取目标 workspaceId
        let targetWorkspaceId = workspaceId
        if (isPersonalSpace) {
            // 查找用户的个人工作空间
            const personalWorkspace = await prisma.workspace.findFirst({
                where: {
                    ownerId: currentUserId,
                    slug: { startsWith: 'personal-' },
                },
                select: { id: true },
            })
            if (personalWorkspace) {
                targetWorkspaceId = personalWorkspace.id
            } else {
                // 如果没有个人工作空间，返回空列表
                return { success: true, data: [] }
            }
        }

        // 检查权限：需要 DOCUMENT READ 权限
        const hasPermission = await checkWorkspacePermission(
            currentUserId,
            targetWorkspaceId!,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限查看文档' }
        }

        // 构建查询条件
        const whereCondition: {
            workspaceId: string
            projectId?: string
            authorId?: string
            deletedAt: null
        } = {
            workspaceId: targetWorkspaceId!,
            deletedAt: null,
            ...(projectId && { projectId }),
        }

        // 个人空间只能查看自己的文档
        if (isPersonalSpace) {
            whereCondition.authorId = currentUserId
        } else if (projectId) {
            const projectStatus = await prisma.project.findUnique({
                where: { id: projectId },
                select: { deletedAt: true, status: true },
            })
            if (!projectStatus || projectStatus.deletedAt || projectStatus.status === 'DELETED') {
                return { success: true, data: [] }
            }

            // 如果指定了项目，检查用户是否是项目成员或项目所有者
            // 项目成员/所有者可以查看项目中的所有文档
            const [projectMembership, project] = await Promise.all([
                prisma.projectMember.findFirst({
                    where: { userId: currentUserId, projectId },
                }),
                prisma.project.findUnique({
                    where: { id: projectId },
                    select: { ownerId: true },
                }),
            ])
            const isProjectOwner = project?.ownerId === currentUserId
            const isProjectMember = !!projectMembership

            console.log('[getDocs] Project access check:', {
                projectId,
                currentUserId,
                isProjectMember,
                isProjectOwner,
                projectOwnerId: project?.ownerId,
            })

            if (!projectMembership && !isProjectOwner) {
                return { success: true, data: [] }
            }
        } else {
            const [workspace, membership] = await Promise.all([
                prisma.workspace.findUnique({
                    where: { id: targetWorkspaceId },
                    select: { ownerId: true },
                }),
                prisma.workspaceMember.findFirst({
                    where: { userId: currentUserId, workspaceId: targetWorkspaceId },
                }),
            ])

            const hasWorkspaceAccess = workspace?.ownerId === currentUserId || !!membership
            if (!hasWorkspaceAccess) {
                return { success: true, data: [] }
            }

            // 非项目文档按创建者隔离，Workspace Owner 不再拥有全量可见特权。
            whereCondition.authorId = currentUserId
        }

        console.log('[getDocs] Final query condition:', {
            whereCondition,
            hasAuthorIdFilter: !!whereCondition.authorId,
        })

        const docs = await prisma.document.findMany({
            where: whereCondition,
            include: {
                author: {
                    select: { id: true, name: true },
                },
                project: {
                    select: { id: true, name: true },
                },
            },
            orderBy: { updatedAt: 'desc' },
        })

        console.log('[getDocs] Result count:', docs.length)

        return { success: true, data: docs }
    } catch (error) {
        console.error('Get docs error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取文档列表失败',
        }
    }
}

/**
 * 重命名文档
 */
export async function renameDoc(id: string, title: string): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id },
            select: { workspaceId: true, projectId: true, authorId: true, deletedAt: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }
        if (existingDoc.deletedAt) {
            return { success: false, error: '文档已删除' }
        }

        // 检查权限：使用 checkDocumentPermission，支持创建者特殊规则
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            existingDoc,
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档' }
        }

        await assertDocumentEditLockOwner(id, session.user.id)

        const doc = await prisma.document.update({
            where: { id },
            data: { title, updatedAt: new Date() },
        })

        revalidatePath('/docs')
        return { success: true, data: doc }
    } catch (error) {
        console.error('Rename doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '重命名文档失败',
        }
    }
}

/**
 * 移动文档到指定文件夹
 */
export async function moveDocToFolder(docId: string, folderId: string | null): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id: docId },
            select: { workspaceId: true, projectId: true, authorId: true, deletedAt: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }
        if (existingDoc.deletedAt) {
            return { success: false, error: '文档已删除' }
        }

        // 检查权限：使用 checkDocumentPermission，支持创建者特殊规则
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            existingDoc,
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档' }
        }

        await assertDocumentEditLockOwner(docId, session.user.id)

        const doc = await prisma.document.update({
            where: { id: docId },
            data: { folderId, updatedAt: new Date() },
        })

        revalidatePath('/docs')
        return { success: true, data: doc }
    } catch (error) {
        console.error('Move doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '移动文档失败',
        }
    }
}

/**
 * 移动文档到指定项目（跨团队移动）
 */
export async function moveDocToProject(docId: string, projectId: string | null): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '未登录' }
        }

        // 获取文档信息
        const doc = await prisma.document.findUnique({
            where: { id: docId },
            select: { workspaceId: true, authorId: true, projectId: true, folderId: true, docFolderId: true, deletedAt: true },
        })

        if (!doc) {
            return { success: false, error: '文档不存在' }
        }
        if (doc.deletedAt) {
            return { success: false, error: '文档已删除' }
        }

        // 检查权限：使用 checkDocumentPermission，支持创建者特殊规则
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            doc,
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限修改文档' }
        }

        await assertDocumentEditLockOwner(docId, session.user.id)

        // 如果指定了项目，验证项目存在且用户有权限，并强制将文档移动到项目所属工作区
        let targetWorkspaceId: string | null = null
        if (projectId) {
            const project = await prisma.project.findUnique({
                where: { id: projectId },
                select: {
                    id: true,
                    workspaceId: true,
                    deletedAt: true,
                    status: true,
                },
            })

            if (!project) {
                return { success: false, error: '项目不存在' }
            }
            if (project.deletedAt || project.status === 'DELETED') {
                return { success: false, error: '项目已删除' }
            }

            const hasAccess = await checkProjectPermission(
                session.user.id,
                projectId,
                'DOCUMENT',
                'CREATE'
            )
            if (!hasAccess) {
                return { success: false, error: '无权限访问该项目' }
            }

            targetWorkspaceId = project.workspaceId
        }

        const isCrossWorkspaceMove = !!targetWorkspaceId && doc.workspaceId !== targetWorkspaceId

        const updated = await prisma.document.update({
            where: { id: docId },
            data: {
                projectId,
                ...(targetWorkspaceId && { workspaceId: targetWorkspaceId }),
                ...(projectId && { docFolderId: null }), // 移动到项目后清除个人文件夹关联
                ...(isCrossWorkspaceMove && { folderId: null }),
                updatedAt: new Date()
            },
        })

        revalidatePath('/')
        revalidatePath('/docs')

        return { success: true, data: updated }
    } catch (error) {
        console.error('Move doc to project error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '移动文档失败',
        }
    }
}

/**
 * 删除文档
 */
export async function deleteDoc(id: string): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取文档信息以检查权限
        const existingDoc = await prisma.document.findUnique({
            where: { id },
            select: { workspaceId: true, projectId: true, authorId: true },
        })
        if (!existingDoc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限：使用 checkDocumentPermission，支持创建者特殊规则
        const hasPermission = await checkDocumentPermission(
            session.user.id,
            existingDoc,
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限删除文档' }
        }

        await assertDocumentEditLockOwner(id, session.user.id)

        await prisma.document.update({
            where: { id },
            data: { deletedAt: new Date() },
        })

        revalidatePath('/docs')

        return { success: true }
    } catch (error) {
        console.error('Delete doc error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '删除文档失败',
        }
    }
}

/**
 * 引用项信息
 */
export interface ReferenceItem {
    id: string
    title: string
    type: 'document' | 'project'
    docType?: 'GENERAL' | 'CONTRACT'
}

/**
 * 文档引用关系
 */
export interface DocReferences {
    references: ReferenceItem[]      // 当前文档引用的其他文档/项目
    referencedBy: ReferenceItem[]    // 引用当前文档的其他文档
}

/**
 * 从文档内容中提取 mention
 */
function extractMentionsFromContent(content: unknown): { id: string; type: string }[] {
    const mentions: { id: string; type: string }[] = []

    function traverse(node: unknown) {
        if (!node || typeof node !== 'object') return

        const candidate = node as {
            type?: string
            attrs?: {
                id?: string
                type?: string | null
            }
            content?: unknown[]
        }

        // 检查是否是 mention 节点
        if (candidate.type === 'mention' && candidate.attrs) {
            const { id, type } = candidate.attrs
            // 支持 document, doc, project 类型
            // 注意：早期版本的 mention 可能 type 为 null，默认当作 document 处理
            if (id) {
                const normalizedType = type === 'project' ? 'project' : 'document'
                if (!type || type === 'document' || type === 'doc' || type === 'project') {
                    mentions.push({ id, type: normalizedType })
                }
            }
        }

        // 递归遍历子节点
        if (candidate.content && Array.isArray(candidate.content)) {
            candidate.content.forEach(traverse)
        }
    }

    // 如果 content 是字符串，尝试解析为 JSON
    let parsedContent = content
    if (typeof content === 'string') {
        try {
            parsedContent = JSON.parse(content)
        } catch (e) {
            // 如果解析失败，返回空数组
            return mentions
        }
    }

    traverse(parsedContent)
    return mentions
}

/**
 * 获取文档的引用关系
 */
export async function getDocReferences(docId: string): Promise<DocResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, error: '请先登录' }
        }

        // 获取当前文档
        const currentDoc = await prisma.document.findUnique({
            where: { id: docId },
            select: { id: true, content: true, workspaceId: true, authorId: true },
        })

        if (!currentDoc) {
            return { success: false, error: '文档不存在' }
        }

        // 检查权限：需要 DOCUMENT READ 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            currentDoc.workspaceId,
            'DOCUMENT',
            'READ'
        )
        if (!hasPermission) {
            return { success: false, error: '没有权限查看文档' }
        }

        // 1. 提取当前文档引用的其他文档/项目
        const mentionedItems = extractMentionsFromContent(currentDoc.content)

        // 分类 mention
        const docIds = mentionedItems.filter(m => m.type === 'document').map(m => m.id)
        const projectIds = mentionedItems.filter(m => m.type === 'project').map(m => m.id)

        // 查询引用的文档
        const referencedDocs = docIds.length > 0 ? await prisma.document.findMany({
            where: { id: { in: docIds } },
            select: { id: true, title: true, docType: true },
        }) : []

        // 查询引用的项目
        const referencedProjects = projectIds.length > 0 ? await prisma.project.findMany({
            where: { id: { in: projectIds } },
            select: { id: true, name: true },
        }) : []

        // 构建引用列表
        const references: ReferenceItem[] = [
            ...referencedDocs.map(d => ({
                id: d.id,
                title: d.title,
                type: 'document' as const,
                docType: d.docType as 'GENERAL' | 'CONTRACT',
            })),
            ...referencedProjects.map(p => ({
                id: p.id,
                title: p.name,
                type: 'project' as const,
            })),
        ]

        // 2. 查找引用当前文档的其他文档
        // 通过搜索 content 中包含当前文档 ID 的文档
        const allDocs = await prisma.document.findMany({
            where: {
                id: { not: docId },
                OR: [
                    { workspaceId: currentDoc.workspaceId },
                    { authorId: currentDoc.authorId },
                ],
            },
            select: { id: true, title: true, content: true, docType: true },
        })

        // 过滤出引用当前文档的文档
        const referencedBy: ReferenceItem[] = allDocs
            .filter(doc => {
                const mentions = extractMentionsFromContent(doc.content)
                return mentions.some(m => m.id === docId)
            })
            .map(doc => ({
                id: doc.id,
                title: doc.title,
                type: 'document' as const,
                docType: doc.docType as 'GENERAL' | 'CONTRACT',
            }))

        const result: DocReferences = { references, referencedBy }

        return { success: true, data: result }
    } catch (error) {
        console.error('Get doc references error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取引用关系失败',
        }
    }
}
