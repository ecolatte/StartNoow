import { decodeMentionMarkdown } from '@/lib/mention-markdown'
import { prisma } from '@/lib/prisma'
import {
    checkDocumentPermission,
    checkTaskCommentPermission,
    checkTaskPermission,
} from '@/lib/permissions/permission'
import { RuntimeRouteError } from './runtime-errors'
import { assertWorkspaceMatch } from './runtime-access'
import { assertWorkspaceMembership } from './runtime-route-helpers'
import type {
    ContextReadRequest,
    ContextReadResponse,
    ContextResourceType,
    ContextSearchItem,
    ContextSearchRequest,
    ContextSearchResponse,
} from './payload-schemas'
import type { LocalAccessTokenClaims } from './types'

type ContextMode = ContextReadRequest['mode']

function collapseWhitespace(value: string | null | undefined): string | null {
    const normalized = value?.replace(/\s+/g, ' ').trim()
    return normalized ? normalized : null
}

function stripHtml(value: string | null | undefined): string | null {
    if (!value) {
        return null
    }

    return collapseWhitespace(
        value
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
    )
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null
}

function extractJsonText(value: unknown): string | null {
    if (typeof value === 'string') {
        return collapseWhitespace(value)
    }

    if (Array.isArray(value)) {
        return collapseWhitespace(value.map((item) => extractJsonText(item)).filter(Boolean).join(' '))
    }

    const record = asRecord(value)
    if (!record) {
        return null
    }

    return collapseWhitespace(
        Object.values(record)
            .map((item) => extractJsonText(item))
            .filter(Boolean)
            .join(' ')
    )
}

function limitText(value: string | null, maxLength = 320): string | null {
    if (!value) {
        return null
    }

    return value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value
}

function normalizeMarkdown(value: string | null | undefined): string | null {
    return collapseWhitespace(decodeMentionMarkdown(value ?? '').text)
}

function buildSnippet(query: string, candidates: Array<string | null | undefined>): string {
    const normalizedQuery = query.trim().toLowerCase()
    const source = collapseWhitespace(
        candidates
            .map((value) => collapseWhitespace(value))
            .filter(Boolean)
            .join(' ')
    ) ?? ''
    if (!normalizedQuery || !source) {
        return source || ''
    }

    const haystack = source.toLowerCase()
    const index = haystack.indexOf(normalizedQuery)
    if (index < 0) {
        return limitText(source, 180) ?? ''
    }

    const start = Math.max(0, index - 60)
    const end = Math.min(source.length, index + normalizedQuery.length + 120)
    const snippet = source.slice(start, end).trim()
    return `${start > 0 ? '...' : ''}${snippet}${end < source.length ? '...' : ''}`
}

function computeScore(query: string, title: string, body?: string | null): number {
    const normalizedQuery = query.trim().toLowerCase()
    if (!normalizedQuery) {
        return 0
    }

    const normalizedTitle = title.toLowerCase()
    const normalizedBody = (body ?? '').toLowerCase()

    let score = 0
    if (normalizedTitle === normalizedQuery) {
        score += 100
    } else if (normalizedTitle.includes(normalizedQuery)) {
        score += 70
    }

    if (normalizedBody.includes(normalizedQuery)) {
        score += 35
    }

    return score
}

function buildReadResponse(input: {
    resourceType: ContextResourceType
    resourceId: string
    title: string
    summary?: string | null
    content?: string | null
    structuredPayload?: Record<string, unknown>
    version: Date
    mode: ContextMode
}): ContextReadResponse {
    return {
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        title: input.title,
        summary: input.summary ?? null,
        content: input.mode === 'SUMMARY' ? null : (input.content ?? null),
        structuredPayload: input.structuredPayload,
        version: input.version.toISOString(),
    }
}

function isApiSpecDocument(document: {
    title: string
    tags: string[]
    markdown: string | null
}): boolean {
    const candidates = [
        document.title,
        ...document.tags,
        document.markdown ?? '',
    ].join(' ').toLowerCase()

    return /\b(api|openapi|swagger|spec)\b/.test(candidates)
}

async function readDocumentResource(
    request: ContextReadRequest,
    canRead: boolean
): Promise<ContextReadResponse> {
    const document = await prisma.document.findFirst({
        where: {
            id: request.resourceId,
            workspaceId: request.workspaceId,
            deletedAt: null,
        },
        select: {
            id: true,
            title: true,
            markdown: true,
            content: true,
            tags: true,
            docType: true,
            workspaceId: true,
            projectId: true,
            authorId: true,
            updatedAt: true,
        },
    })

    if (!document) {
        throw new RuntimeRouteError(404, '未找到对应的上下文资源')
    }

    if (!canRead) {
        throw new RuntimeRouteError(403, '无权读取该上下文资源')
    }

    const content = normalizeMarkdown(document.markdown) ?? extractJsonText(document.content)
    const summary = limitText(content, 220) ?? document.title

    return buildReadResponse({
        resourceType: request.resourceType,
        resourceId: document.id,
        title: document.title,
        summary,
        content: request.mode === 'STRUCTURED_ONLY' ? null : content,
        structuredPayload: {
            docType: document.docType,
            tags: document.tags,
            projectId: document.projectId,
            authorId: document.authorId,
            source: request.resourceType === 'API_SPEC' ? 'DOCUMENT' : undefined,
        },
        version: document.updatedAt,
        mode: request.mode,
    })
}

async function readTaskResource(
    request: ContextReadRequest,
    canRead: boolean
): Promise<ContextReadResponse> {
    const task = await prisma.task.findFirst({
        where: {
            id: request.resourceId,
            workspaceId: request.workspaceId,
            deletedAt: null,
        },
        select: {
            id: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            workspaceId: true,
            projectId: true,
            creatorId: true,
            assigneeId: true,
            executionSummary: true,
            executionState: true,
            executionBlockerCode: true,
            latestOutcomeStatus: true,
            targetRepositoryId: true,
            updatedAt: true,
            assignees: {
                select: {
                    userId: true,
                },
            },
        },
    })

    if (!task) {
        throw new RuntimeRouteError(404, '未找到对应的上下文资源')
    }

    if (!canRead) {
        throw new RuntimeRouteError(403, '无权读取该上下文资源')
    }

    const description = stripHtml(task.description)
    const content = collapseWhitespace([description, task.executionSummary].filter(Boolean).join('\n\n'))
    const summary = limitText(task.executionSummary ?? description, 220) ?? task.title

    return buildReadResponse({
        resourceType: 'TASK',
        resourceId: task.id,
        title: task.title,
        summary,
        content: request.mode === 'STRUCTURED_ONLY' ? null : content,
        structuredPayload: {
            status: task.status,
            priority: task.priority,
            projectId: task.projectId,
            creatorId: task.creatorId,
            assigneeId: task.assigneeId,
            assigneeIds: task.assignees.map((item) => item.userId),
            executionState: task.executionState,
            executionBlockerCode: task.executionBlockerCode,
            latestOutcomeStatus: task.latestOutcomeStatus,
            targetRepositoryId: task.targetRepositoryId,
        },
        version: task.updatedAt,
        mode: request.mode,
    })
}

async function readTaskCommentResource(
    request: ContextReadRequest,
    canRead: boolean
): Promise<ContextReadResponse> {
    const comment = await prisma.taskComment.findFirst({
        where: {
            id: request.resourceId,
            task: {
                workspaceId: request.workspaceId,
                deletedAt: null,
            },
        },
        select: {
            id: true,
            content: true,
            authorId: true,
            createdAt: true,
            updatedAt: true,
            taskId: true,
            task: {
                select: {
                    id: true,
                    title: true,
                    workspaceId: true,
                },
            },
        },
    })

    if (!comment) {
        throw new RuntimeRouteError(404, '未找到对应的上下文资源')
    }

    if (!canRead) {
        throw new RuntimeRouteError(403, '无权读取该上下文资源')
    }

    const content = normalizeMarkdown(comment.content) ?? collapseWhitespace(comment.content)
    const title = `任务评论 · ${comment.task.title}`

    return buildReadResponse({
        resourceType: 'TASK_COMMENT',
        resourceId: comment.id,
        title,
        summary: limitText(content, 220),
        content: request.mode === 'STRUCTURED_ONLY' ? null : content,
        structuredPayload: {
            taskId: comment.taskId,
            taskTitle: comment.task.title,
            authorId: comment.authorId,
            createdAt: comment.createdAt.toISOString(),
        },
        version: comment.updatedAt,
        mode: request.mode,
    })
}

async function readProjectRuleResource(
    request: ContextReadRequest
): Promise<ContextReadResponse> {
    const rule = await prisma.permissionRule.findUnique({
        where: {
            id: request.resourceId,
        },
        select: {
            id: true,
            resource: true,
            ruleName: true,
            enabled: true,
            description: true,
            createdAt: true,
            updatedAt: true,
        },
    })

    if (!rule) {
        throw new RuntimeRouteError(404, '未找到对应的上下文资源')
    }

    return buildReadResponse({
        resourceType: 'PROJECT_RULE',
        resourceId: rule.id,
        title: rule.ruleName,
        summary: rule.description ?? `${rule.resource} / ${rule.ruleName}`,
        content: request.mode === 'STRUCTURED_ONLY'
            ? null
            : collapseWhitespace([
                `resource: ${rule.resource}`,
                `enabled: ${rule.enabled ? 'true' : 'false'}`,
                rule.description ?? null,
            ].filter(Boolean).join('\n')),
        structuredPayload: {
            resource: rule.resource,
            ruleName: rule.ruleName,
            enabled: rule.enabled,
            description: rule.description,
        },
        version: rule.updatedAt,
        mode: request.mode,
    })
}

export async function readContextResourceForLocalToken(
    claims: LocalAccessTokenClaims,
    request: ContextReadRequest
): Promise<ContextReadResponse> {
    assertWorkspaceMatch(claims, request.workspaceId)

    switch (request.resourceType) {
        case 'DOCUMENT':
            return readDocumentResource(request, true)
        case 'API_SPEC':
            return readDocumentResource(request, true)
        case 'TASK':
            return readTaskResource(request, true)
        case 'TASK_COMMENT':
            return readTaskCommentResource(request, true)
        case 'PROJECT_RULE':
            return readProjectRuleResource(request)
        default:
            throw new RuntimeRouteError(400, '不支持的上下文资源类型')
    }
}

export async function readContextResourceForSessionUser(
    userId: string,
    request: ContextReadRequest
): Promise<ContextReadResponse> {
    await assertWorkspaceMembership(userId, request.workspaceId)

    switch (request.resourceType) {
        case 'DOCUMENT': {
            const document = await prisma.document.findFirst({
                where: {
                    id: request.resourceId,
                    workspaceId: request.workspaceId,
                    deletedAt: null,
                },
                select: {
                    workspaceId: true,
                    projectId: true,
                    authorId: true,
                },
            })

            if (!document) {
                throw new RuntimeRouteError(404, '未找到对应的上下文资源')
            }

            const canRead = await checkDocumentPermission(userId, document, 'READ')
            return readDocumentResource(request, canRead)
        }
        case 'API_SPEC': {
            const document = await prisma.document.findFirst({
                where: {
                    id: request.resourceId,
                    workspaceId: request.workspaceId,
                    deletedAt: null,
                },
                select: {
                    workspaceId: true,
                    projectId: true,
                    authorId: true,
                },
            })

            if (!document) {
                throw new RuntimeRouteError(404, '未找到对应的上下文资源')
            }

            const canRead = await checkDocumentPermission(userId, document, 'READ')
            return readDocumentResource(request, canRead)
        }
        case 'TASK': {
            const task = await prisma.task.findFirst({
                where: {
                    id: request.resourceId,
                    workspaceId: request.workspaceId,
                    deletedAt: null,
                },
                select: {
                    workspaceId: true,
                    projectId: true,
                    creatorId: true,
                    assigneeId: true,
                    assignees: {
                        select: {
                            userId: true,
                        },
                    },
                },
            })

            if (!task) {
                throw new RuntimeRouteError(404, '未找到对应的上下文资源')
            }

            const canRead = await checkTaskPermission(userId, task, 'READ')
            return readTaskResource(request, canRead)
        }
        case 'TASK_COMMENT': {
            const comment = await prisma.taskComment.findFirst({
                where: {
                    id: request.resourceId,
                    task: {
                        workspaceId: request.workspaceId,
                        deletedAt: null,
                    },
                },
                select: {
                    taskId: true,
                },
            })

            if (!comment) {
                throw new RuntimeRouteError(404, '未找到对应的上下文资源')
            }

            const canRead = await checkTaskCommentPermission(userId, comment.taskId, 'READ')
            return readTaskCommentResource(request, canRead)
        }
        case 'PROJECT_RULE':
            return readProjectRuleResource(request)
        default:
            throw new RuntimeRouteError(400, '不支持的上下文资源类型')
    }
}

async function searchDocuments(
    workspaceId: string,
    query: string,
    limit: number,
    resourceType: 'DOCUMENT' | 'API_SPEC'
): Promise<Array<{
    item: ContextSearchItem
    workspaceId: string
    projectId: string | null
    authorId: string
}>> {
    const documents = await prisma.document.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { markdown: { contains: query, mode: 'insensitive' } },
                { tags: { has: query } },
            ],
        },
        orderBy: [
            { updatedAt: 'desc' },
        ],
        take: limit,
        select: {
            id: true,
            title: true,
            markdown: true,
            tags: true,
            projectId: true,
            authorId: true,
            updatedAt: true,
        },
    })

    return documents
        .filter((document) => resourceType === 'DOCUMENT' || isApiSpecDocument(document))
        .map((document) => {
            const body = normalizeMarkdown(document.markdown)
            return {
                workspaceId,
                projectId: document.projectId,
                authorId: document.authorId,
                item: {
                    resourceType,
                    resourceId: document.id,
                    title: document.title,
                    snippet: buildSnippet(query, [document.title, body, document.tags.join(' ')]),
                    score: computeScore(query, document.title, body),
                    version: document.updatedAt.toISOString(),
                },
            }
        })
}

async function searchTasks(
    workspaceId: string,
    query: string,
    limit: number
): Promise<Array<{
    item: ContextSearchItem
    task: {
        workspaceId: string
        projectId: string | null
        creatorId: string | null
        assigneeId: string | null
        assignees: Array<{ userId: string }>
    }
}>> {
    const tasks = await prisma.task.findMany({
        where: {
            workspaceId,
            deletedAt: null,
            OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { description: { contains: query, mode: 'insensitive' } },
                { executionSummary: { contains: query, mode: 'insensitive' } },
            ],
        },
        orderBy: [
            { updatedAt: 'desc' },
        ],
        take: limit,
        select: {
            id: true,
            title: true,
            description: true,
            executionSummary: true,
            updatedAt: true,
            workspaceId: true,
            projectId: true,
            creatorId: true,
            assigneeId: true,
            assignees: {
                select: {
                    userId: true,
                },
            },
        },
    })

    return tasks.map((task) => {
        const body = collapseWhitespace([stripHtml(task.description), task.executionSummary].filter(Boolean).join(' '))
        return {
            task: {
                workspaceId: task.workspaceId,
                projectId: task.projectId,
                creatorId: task.creatorId,
                assigneeId: task.assigneeId,
                assignees: task.assignees,
            },
            item: {
                resourceType: 'TASK',
                resourceId: task.id,
                title: task.title,
                snippet: buildSnippet(query, [task.title, body]),
                score: computeScore(query, task.title, body),
                version: task.updatedAt.toISOString(),
            },
        }
    })
}

async function searchTaskComments(
    workspaceId: string,
    query: string,
    limit: number
): Promise<Array<{
    item: ContextSearchItem
    taskId: string
}>> {
    const comments = await prisma.taskComment.findMany({
        where: {
            content: { contains: query, mode: 'insensitive' },
            task: {
                workspaceId,
                deletedAt: null,
            },
        },
        orderBy: [
            { updatedAt: 'desc' },
        ],
        take: limit,
        select: {
            id: true,
            content: true,
            taskId: true,
            updatedAt: true,
            task: {
                select: {
                    title: true,
                },
            },
        },
    })

    return comments.map((comment) => {
        const content = normalizeMarkdown(comment.content) ?? collapseWhitespace(comment.content)
        const title = `任务评论 · ${comment.task.title}`
        return {
            taskId: comment.taskId,
            item: {
                resourceType: 'TASK_COMMENT',
                resourceId: comment.id,
                title,
                snippet: buildSnippet(query, [content]),
                score: computeScore(query, title, content),
                version: comment.updatedAt.toISOString(),
            },
        }
    })
}

async function searchProjectRules(query: string, limit: number): Promise<ContextSearchItem[]> {
    const rules = await prisma.permissionRule.findMany({
        where: {
            OR: [
                { ruleName: { contains: query, mode: 'insensitive' } },
                { description: { contains: query, mode: 'insensitive' } },
            ],
        },
        orderBy: [
            { updatedAt: 'desc' },
        ],
        take: limit,
        select: {
            id: true,
            ruleName: true,
            description: true,
            updatedAt: true,
        },
    })

    return rules.map((rule) => ({
        resourceType: 'PROJECT_RULE',
        resourceId: rule.id,
        title: rule.ruleName,
        snippet: buildSnippet(query, [rule.ruleName, rule.description]),
        score: computeScore(query, rule.ruleName, rule.description),
        version: rule.updatedAt.toISOString(),
    }))
}

function finalizeSearchResults(items: ContextSearchItem[], limit: number): ContextSearchResponse {
    return {
        items: items
            .filter((item) => item.score > 0)
            .sort((left, right) => right.score - left.score)
            .slice(0, limit),
    }
}

export async function searchWorkspaceContextForLocalToken(
    claims: LocalAccessTokenClaims,
    request: ContextSearchRequest
): Promise<ContextSearchResponse> {
    assertWorkspaceMatch(claims, request.workspaceId)
    const resourceTypes = request.resourceTypes ?? ['DOCUMENT', 'TASK', 'TASK_COMMENT', 'API_SPEC', 'PROJECT_RULE']
    const perTypeLimit = Math.max(request.limit, 8)
    const items: ContextSearchItem[] = []

    for (const type of resourceTypes) {
        if (type === 'DOCUMENT' || type === 'API_SPEC') {
            const documents = await searchDocuments(request.workspaceId, request.query, perTypeLimit, type)
            items.push(...documents.map((entry) => entry.item))
            continue
        }

        if (type === 'TASK') {
            const tasks = await searchTasks(request.workspaceId, request.query, perTypeLimit)
            items.push(...tasks.map((entry) => entry.item))
            continue
        }

        if (type === 'TASK_COMMENT') {
            const comments = await searchTaskComments(request.workspaceId, request.query, perTypeLimit)
            items.push(...comments.map((entry) => entry.item))
            continue
        }

        if (type === 'PROJECT_RULE') {
            items.push(...await searchProjectRules(request.query, perTypeLimit))
        }
    }

    return finalizeSearchResults(items, request.limit)
}

export async function searchWorkspaceContextForSessionUser(
    userId: string,
    request: ContextSearchRequest
): Promise<ContextSearchResponse> {
    await assertWorkspaceMembership(userId, request.workspaceId)
    const resourceTypes = request.resourceTypes ?? ['DOCUMENT', 'TASK', 'TASK_COMMENT', 'API_SPEC', 'PROJECT_RULE']
    const perTypeLimit = Math.max(request.limit, 8)
    const items: ContextSearchItem[] = []

    for (const type of resourceTypes) {
        if (type === 'DOCUMENT' || type === 'API_SPEC') {
            const documents = await searchDocuments(request.workspaceId, request.query, perTypeLimit, type)
            const visibility = await Promise.all(documents.map(async (entry) => ({
                item: entry.item,
                allowed: await checkDocumentPermission(userId, {
                    workspaceId: request.workspaceId,
                    projectId: entry.projectId,
                    authorId: entry.authorId,
                }, 'READ'),
            })))
            items.push(...visibility.filter((entry) => entry.allowed).map((entry) => entry.item))
            continue
        }

        if (type === 'TASK') {
            const tasks = await searchTasks(request.workspaceId, request.query, perTypeLimit)
            const visibility = await Promise.all(tasks.map(async (entry) => ({
                item: entry.item,
                allowed: await checkTaskPermission(userId, entry.task, 'READ'),
            })))
            items.push(...visibility.filter((entry) => entry.allowed).map((entry) => entry.item))
            continue
        }

        if (type === 'TASK_COMMENT') {
            const comments = await searchTaskComments(request.workspaceId, request.query, perTypeLimit)
            const visibility = await Promise.all(comments.map(async (entry) => ({
                item: entry.item,
                allowed: await checkTaskCommentPermission(userId, entry.taskId, 'READ'),
            })))
            items.push(...visibility.filter((entry) => entry.allowed).map((entry) => entry.item))
            continue
        }

        if (type === 'PROJECT_RULE') {
            items.push(...await searchProjectRules(request.query, perTypeLimit))
        }
    }

    return finalizeSearchResults(items, request.limit)
}
