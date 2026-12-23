/**
 * RAG Retriever
 * 语义检索器 - 提供知识库搜索能力
 */

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { generateEmbedding, vectorToString } from '@/lib/ai/embedding'
import { canAgentAccessEnterpriseLibrarySource, normalizeEnterpriseLibraryAgentType } from '@/lib/enterprise-library/agent-access'
import { RetrievalChunk, SearchOptions, SearchFilters } from './types'

// ============================================
// Types
// ============================================

export interface SearchResult {
    type: 'document' | 'project' | 'task' | 'client' | 'knowledge_file'
    id: string
    sourceId: string
    content: string
    score: number
    title?: string
}

function getEnterpriseLibraryUsageCondition(filters: SearchFilters): Prisma.Sql {
    if (filters.usageContext !== 'external_response') {
        return Prisma.empty
    }

    return Prisma.sql`
        AND ks."canUseForExternalResponse" = true
        AND ks."requireHumanApproval" = false
    `
}

// ============================================
// Core Search Functions
// ============================================

/**
 * 语义搜索知识库
 * 同时搜索文档、项目和任务
 */
export async function searchKnowledgeBase(
    query: string,
    limit: number = 5,
    filters?: SearchFilters
): Promise<SearchResult[]> {
    try {
        // 生成查询向量
        const queryEmbedding = await generateEmbedding(query)
        const vectorStr = vectorToString(queryEmbedding)

        const results: SearchResult[] = []

        const enterpriseAgentType = normalizeEnterpriseLibraryAgentType(filters?.agentType)

        // 确定要搜索的类型
        const typesToSearch = filters?.type || (
            enterpriseAgentType
                ? ['document', 'project', 'task', 'client', 'knowledge_file']
                : ['document', 'project', 'task', 'client']
        )

        // 搜索文档
        if (typesToSearch.includes('document')) {
            const docResults = await searchDocuments(vectorStr, limit, filters)
            results.push(...docResults)
        }

        // 搜索项目
        if (typesToSearch.includes('project')) {
            const projectResults = await searchProjects(vectorStr, limit, filters)
            results.push(...projectResults)
        }

        // 搜索任务（如果启用）
        if (typesToSearch.includes('task')) {
            const taskResults = await searchTasks(vectorStr, limit, filters)
            results.push(...taskResults)
        }

        // 搜索客户（如果启用）
        if (optionalFeaturesEnabled && typesToSearch.includes('client')) {
            const clientResults = await searchClients(vectorStr, limit, filters)
            results.push(...clientResults)
        }

        if (typesToSearch.includes('knowledge_file') && enterpriseAgentType && filters?.workspaceId) {
            const enterpriseResults = await searchEnterpriseLibrary(query, vectorStr, limit, filters, enterpriseAgentType)
            results.push(...enterpriseResults)
        }

        // 合并结果并按相似度排序
        results.sort((a, b) => b.score - a.score)

        // 应用阈值过滤
        const threshold = filters?.workspaceId ? 0.2 : 0.1 // 有工作区过滤时使用更高阈值
        const filteredResults = results.filter(r => r.score >= threshold)

        return filteredResults.slice(0, limit)
    } catch (error) {
        console.error('[RAGRetriever] Knowledge base search failed:', error)
        return []
    }
}

async function searchEnterpriseLibrary(
    query: string,
    vectorStr: string,
    limit: number,
    filters: SearchFilters,
    agentType: string
): Promise<SearchResult[]> {
    try {
        const workspaceCondition = Prisma.sql`AND ks."workspaceId" = ${filters.workspaceId}`
        const excludeCondition = filters.excludeIds?.length
            ? Prisma.sql`AND ks.id NOT IN (${Prisma.join(filters.excludeIds)})`
            : Prisma.empty
        const usageCondition = getEnterpriseLibraryUsageCondition(filters)

        const vectorResults = await prisma.$queryRaw<Array<{
            id: string
            chunkId: string
            sourceId: string
            content: string
            distance: number
            title: string
            sensitivityLevel: string
            allowedAgentTypes: string[]
            deniedAgentTypes: string[]
            canUseForExternalResponse: boolean
            requireHumanApproval: boolean
        }>>`
            SELECT
                kce.id,
                kc.id AS "chunkId",
                ks.id AS "sourceId",
                kce.content,
                kce.embedding <=> ${vectorStr}::vector AS distance,
                ks.title,
                ks."sensitivityLevel",
                ks."allowedAgentTypes",
                ks."deniedAgentTypes",
                ks."canUseForExternalResponse",
                ks."requireHumanApproval"
            FROM knowledge_chunk_embeddings kce
            JOIN knowledge_chunks kc ON kc.id = kce."chunkId"
            JOIN knowledge_sources ks ON ks.id = kc."sourceId"
            JOIN file_objects fo ON fo.id = ks."fileObjectId"
            WHERE kce.embedding IS NOT NULL
            AND kc."embeddingStatus" = 'COMPLETED'
            AND ks."parseStatus" <> 'FAILED'
            AND fo.status NOT IN ('ARCHIVED', 'DELETED')
            AND ks."sensitivityLevel" <> 'RESTRICTED'
            AND ks."allowedAgentTypes" @> ARRAY[${agentType}]::text[]
            AND NOT (ks."deniedAgentTypes" @> ARRAY[${agentType}]::text[])
            ${workspaceCondition}
            ${usageCondition}
            ${excludeCondition}
            ORDER BY distance ASC
            LIMIT ${limit}
        `

        const fullTextResults = query.trim()
            ? await prisma.$queryRaw<Array<{
                id: string
                chunkId: string
                sourceId: string
                content: string
                rank: number
                title: string
                sensitivityLevel: string
                allowedAgentTypes: string[]
                deniedAgentTypes: string[]
                canUseForExternalResponse: boolean
                requireHumanApproval: boolean
            }>>`
                WITH q AS (
                    SELECT websearch_to_tsquery('pg_catalog.simple'::regconfig, ${query.trim()}) AS query
                )
                SELECT
                    kc.id AS id,
                    kc.id AS "chunkId",
                    ks.id AS "sourceId",
                    kc.content,
                    ts_rank_cd(
                        to_tsvector(
                            'pg_catalog.simple'::regconfig,
                            coalesce(kc.content, '') || ' ' ||
                            coalesce(kc.summary, '') || ' ' ||
                            coalesce(kc."sectionTitle", '') || ' ' ||
                            coalesce(kc."sheetName", '')
                        ),
                        q.query
                    ) AS rank,
                    ks.title,
                    ks."sensitivityLevel",
                    ks."allowedAgentTypes",
                    ks."deniedAgentTypes",
                    ks."canUseForExternalResponse",
                    ks."requireHumanApproval"
                FROM knowledge_chunks kc
                JOIN knowledge_sources ks ON ks.id = kc."sourceId"
                JOIN file_objects fo ON fo.id = ks."fileObjectId"
                CROSS JOIN q
                WHERE ks."workspaceId" = ${filters.workspaceId}
                AND ks."parseStatus" <> 'FAILED'
                AND fo.status NOT IN ('ARCHIVED', 'DELETED')
                AND ks."sensitivityLevel" <> 'RESTRICTED'
                AND ks."allowedAgentTypes" @> ARRAY[${agentType}]::text[]
                AND NOT (ks."deniedAgentTypes" @> ARRAY[${agentType}]::text[])
                ${usageCondition}
                AND (
                    to_tsvector(
                        'pg_catalog.simple'::regconfig,
                        coalesce(kc.content, '') || ' ' ||
                        coalesce(kc.summary, '') || ' ' ||
                        coalesce(kc."sectionTitle", '') || ' ' ||
                        coalesce(kc."sheetName", '')
                    ) @@ q.query
                    OR (
                        coalesce(kc.content, '') || ' ' ||
                        coalesce(kc.summary, '') || ' ' ||
                        coalesce(kc."sectionTitle", '') || ' ' ||
                        coalesce(kc."sheetName", '')
                    ) ILIKE ('%' || ${query.trim()} || '%')
                )
                ${excludeCondition}
                ORDER BY rank DESC
                LIMIT ${limit}
            `
            : []

        const merged = new Map<string, SearchResult>()

        for (const result of vectorResults) {
            if (!canAgentAccessEnterpriseLibrarySource({
                agentType,
                sensitivityLevel: result.sensitivityLevel,
                allowedAgentTypes: result.allowedAgentTypes,
                deniedAgentTypes: result.deniedAgentTypes,
                usageContext: filters.usageContext,
                canUseForExternalResponse: result.canUseForExternalResponse,
                requireHumanApproval: result.requireHumanApproval,
            })) {
                continue
            }

            merged.set(result.chunkId, {
                type: 'knowledge_file' as const,
                id: result.id,
                sourceId: result.sourceId,
                content: result.content,
                score: 1 - result.distance,
                title: result.title,
            })
        }

        for (const result of fullTextResults) {
            if (!canAgentAccessEnterpriseLibrarySource({
                agentType,
                sensitivityLevel: result.sensitivityLevel,
                allowedAgentTypes: result.allowedAgentTypes,
                deniedAgentTypes: result.deniedAgentTypes,
                usageContext: filters.usageContext,
                canUseForExternalResponse: result.canUseForExternalResponse,
                requireHumanApproval: result.requireHumanApproval,
            })) {
                continue
            }

            const score = Math.min(0.95, 0.45 + Number(result.rank || 0))
            const existing = merged.get(result.chunkId)
            if (!existing || score > existing.score) {
                merged.set(result.chunkId, {
                    type: 'knowledge_file' as const,
                    id: result.id,
                    sourceId: result.sourceId,
                    content: result.content,
                    score,
                    title: result.title,
                })
            }
        }

        return Array.from(merged.values())
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
    } catch (error) {
        console.error('[RAGRetriever] Enterprise library search failed:', error)
        return []
    }
}

/**
 * 搜索文档
 */
async function searchDocuments(
    vectorStr: string,
    limit: number,
    filters?: SearchFilters
): Promise<SearchResult[]> {
    try {
        // 构建动态 WHERE 条件
        const excludeCondition = filters?.excludeIds?.length
            ? Prisma.sql`AND de."documentId" NOT IN (${Prisma.join(filters.excludeIds)})`
            : Prisma.empty

        const docResults = await prisma.$queryRaw<Array<{
            id: string
            documentId: string
            content: string
            distance: number
            title: string
        }>>`
            SELECT
                de.id,
                de."documentId",
                de.content,
                de.embedding <=> ${vectorStr}::vector AS distance,
                d.title
            FROM document_embeddings de
            JOIN documents d ON d.id = de."documentId"
            WHERE de.embedding IS NOT NULL
            ${excludeCondition}
            ORDER BY distance ASC
            LIMIT ${limit}
        `

        return docResults.map(r => ({
            type: 'document' as const,
            id: r.id,
            sourceId: r.documentId,
            content: r.content,
            score: 1 - r.distance,
            title: r.title,
        }))
    } catch (error) {
        console.error('[RAGRetriever] Document search failed:', error)
        return []
    }
}

/**
 * 搜索项目
 */
async function searchProjects(
    vectorStr: string,
    limit: number,
    filters?: SearchFilters
): Promise<SearchResult[]> {
    try {
        // 构建动态 WHERE 条件
        const workspaceCondition = filters?.workspaceId
            ? Prisma.sql`AND p."workspaceId" = ${filters.workspaceId}`
            : Prisma.empty

        const projectResults = await prisma.$queryRaw<Array<{
            id: string
            projectId: string
            content: string
            distance: number
            name: string
        }>>`
            SELECT
                pe.id,
                pe."projectId",
                pe.content,
                pe.embedding <=> ${vectorStr}::vector AS distance,
                p.name
            FROM project_embeddings pe
            JOIN projects p ON p.id = pe."projectId"
            WHERE pe.embedding IS NOT NULL
            ${workspaceCondition}
            ORDER BY distance ASC
            LIMIT ${limit}
        `

        return projectResults.map(r => ({
            type: 'project' as const,
            id: r.id,
            sourceId: r.projectId,
            content: r.content,
            score: 1 - r.distance,
            title: r.name,
        }))
    } catch (error) {
        console.error('[RAGRetriever] Project search failed:', error)
        return []
    }
}

/**
 * 搜索任务
 */
async function searchTasks(
    vectorStr: string,
    limit: number,
    filters?: SearchFilters
): Promise<SearchResult[]> {
    try {
        // 构建动态 WHERE 条件
        const workspaceCondition = filters?.workspaceId
            ? Prisma.sql`AND t."workspaceId" = ${filters.workspaceId}`
            : Prisma.empty

        const taskResults = await prisma.$queryRaw<Array<{
            id: string
            taskId: string
            content: string
            distance: number
            title: string
        }>>`
            SELECT
                te.id,
                te."taskId",
                te.content,
                te.embedding <=> ${vectorStr}::vector AS distance,
                t.title
            FROM task_embeddings te
            JOIN tasks t ON t.id = te."taskId"
            WHERE te.embedding IS NOT NULL
            AND t."deletedAt" IS NULL
            ${workspaceCondition}
            ORDER BY distance ASC
            LIMIT ${limit}
        `

        return taskResults.map(r => ({
            type: 'task' as const,
            id: r.id,
            sourceId: r.taskId,
            content: r.content,
            score: 1 - r.distance,
            title: r.title,
        }))
    } catch (error) {
        console.error('[RAGRetriever] Task search failed:', error)
        return []
    }
}

/**
 * 搜索客户
 */
async function searchClients(
    vectorStr: string,
    limit: number,
    filters?: SearchFilters
): Promise<SearchResult[]> {
    try {
        // 构建动态 WHERE 条件
        const workspaceCondition = filters?.workspaceId
            ? Prisma.sql`AND c."workspaceId" = ${filters.workspaceId}`
            : Prisma.empty

        const clientResults = await prisma.$queryRaw<Array<{
            id: string
            clientId: string
            content: string
            distance: number
            name: string
        }>>`
            SELECT
                ce.id,
                ce."clientId",
                ce.content,
                ce.embedding <=> ${vectorStr}::vector AS distance,
                c.name
            FROM client_embeddings ce
            JOIN clients c ON c.id = ce."clientId"
            WHERE ce.embedding IS NOT NULL
            ${workspaceCondition}
            ORDER BY distance ASC
            LIMIT ${limit}
        `

        return clientResults.map(r => ({
            type: 'client' as const,
            id: r.id,
            sourceId: r.clientId,
            content: r.content,
            score: 1 - r.distance,
            title: r.name,
        }))
    } catch (error) {
        console.error('[RAGRetriever] Client search failed:', error)
        return []
    }
}

// ============================================
// Context Retrieval
// ============================================

/**
 * Retrieve relevant chunks for RAG context
 * Uses searchKnowledgeBase and converts to standardized RetrievalChunk format
 */
export async function retrieveContext(
    query: string,
    options: SearchOptions = {}
): Promise<RetrievalChunk[]> {
    const limit = options.limit || 5
    const threshold = options.threshold || 0.1

    const results = await searchKnowledgeBase(query, limit, options.filters)

    // 过滤低于阈值的结果
    const filteredResults = results.filter(r => r.score >= threshold)

    return filteredResults.map(r => ({
        content: r.content,
        source: {
            type: r.type,
            id: r.sourceId,
            title: r.title || 'Untitled',
        },
        score: r.score,
        metadata: {
            embeddingId: r.id,
        },
    }))
}

// ============================================
// Utility Functions
// ============================================

/**
 * 获取文档的相关内容
 */
export async function getRelatedDocuments(
    documentId: string,
    limit: number = 5
): Promise<RetrievalChunk[]> {
    try {
        // 获取文档的 embedding
        const docEmbedding = await prisma.$queryRaw<Array<{
            embedding: number[]
            content: string
        }>>`
            SELECT embedding, content
            FROM document_embeddings
            WHERE "documentId" = ${documentId}
            LIMIT 1
        `

        if (!docEmbedding || docEmbedding.length === 0) {
            return []
        }

        // 使用文档内容作为查询
        const results = await searchKnowledgeBase(docEmbedding[0].content, limit + 1, {
            excludeIds: [documentId],
        })

        return results.slice(0, limit).map(r => ({
            content: r.content,
            source: {
                type: r.type,
                id: r.sourceId,
                title: r.title || 'Untitled',
            },
            score: r.score,
        }))
    } catch (error) {
        console.error('[RAGRetriever] Get related documents failed:', error)
        return []
    }
}

/**
 * 检查知识库是否为空
 */
export async function isKnowledgeBaseEmpty(): Promise<boolean> {
    try {
        const docCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(*) as count FROM document_embeddings
        `
        const projectCount = await prisma.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(*) as count FROM project_embeddings
        `

        const totalCount = Number(docCount[0]?.count || 0) + Number(projectCount[0]?.count || 0)
        return totalCount === 0
    } catch (error) {
        console.error('[RAGRetriever] Check knowledge base failed:', error)
        return true
    }
}
