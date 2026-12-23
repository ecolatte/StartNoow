/**
 * RAG Service
 * RAG 服务 - 提供统一的检索增强生成能力
 * 
 * 功能：
 * 1. 智能检索：根据查询自动选择最佳检索策略
 * 2. 结果重排序：基于相关性对结果进行重新排序
 * 3. 上下文构建：为 LLM 构建最优上下文
 */

import { retrieveContext, SearchResult, searchKnowledgeBase } from './retriever'
import { RetrievalChunk, SearchOptions } from './types'

// ============================================
// Types
// ============================================

export interface RAGQuery {
    /** 查询文本 */
    query: string
    /** 检索选项 */
    options?: SearchOptions
    /** 查询意图（可选，用于优化检索） */
    intent?: 'document_search' | 'project_search' | 'task_search' | 'general_qa'
    /** 用户上下文（可选，用于个性化） */
    userContext?: {
        userId?: string
        workspaceId?: string
        recentEntities?: string[]
    }
}

export interface RAGResult {
    /** 检索到的内容块 */
    chunks: RetrievalChunk[]
    /** 原始搜索结果 */
    rawResults: SearchResult[]
    /** 检索耗时（毫秒） */
    retrievalTime: number
    /** 使用的检索策略 */
    strategy: 'semantic' | 'hybrid' | 'keyword'
    /** 是否有足够的相关内容 */
    hasRelevantContent: boolean
    /** 推荐的上下文窗口大小 */
    suggestedContextSize: number
}

export interface ContextBuilderOptions {
    /** 最大 token 数 */
    maxTokens?: number
    /** 是否包含来源引用 */
    includeCitations?: boolean
    /** 格式化风格 */
    format?: 'markdown' | 'plain' | 'structured'
}

// ============================================
// RAG Service Implementation
// ============================================

export class RAGService {
    private static instance: RAGService | null = null

    private constructor() { }

    static getInstance(): RAGService {
        if (!RAGService.instance) {
            RAGService.instance = new RAGService()
        }
        return RAGService.instance
    }

    /**
     * 执行 RAG 检索
     */
    async retrieve(ragQuery: RAGQuery): Promise<RAGResult> {
        const startTime = Date.now()
        const { query, options = {}, intent } = ragQuery

        // 根据意图调整检索参数
        const limit = this.getOptimalLimit(intent, options.limit)
        const threshold = options.threshold || 0.3

        try {
            // 执行语义检索
            const rawResults = await searchKnowledgeBase(query, limit, options.filters)

            // 过滤低分结果
            const filteredResults = rawResults.filter(r => r.score >= threshold)

            // 转换为 RetrievalChunk 格式
            const chunks = await retrieveContext(query, { limit, threshold, filters: options.filters })

            // 评估结果质量
            const hasRelevantContent = chunks.length > 0 && chunks[0].score >= 0.5

            // 计算建议的上下文大小
            const suggestedContextSize = this.calculateContextSize(chunks)

            return {
                chunks,
                rawResults: filteredResults,
                retrievalTime: Date.now() - startTime,
                strategy: 'semantic',
                hasRelevantContent,
                suggestedContextSize,
            }
        } catch (error) {
            console.error('[RAGService] Retrieval failed:', error)
            return {
                chunks: [],
                rawResults: [],
                retrievalTime: Date.now() - startTime,
                strategy: 'semantic',
                hasRelevantContent: false,
                suggestedContextSize: 0,
            }
        }
    }

    /**
     * 构建 LLM 上下文
     * 将检索结果格式化为 LLM 可用的上下文字符串
     */
    buildContext(
        result: RAGResult,
        options: ContextBuilderOptions = {}
    ): string {
        const {
            maxTokens = 4000,
            includeCitations = true,
            format = 'markdown',
        } = options

        if (result.chunks.length === 0) {
            return ''
        }

        const contextParts: string[] = []
        let estimatedTokens = 0
        const tokensPerChar = 0.25 // 粗略估计

        for (let i = 0; i < result.chunks.length; i++) {
            const chunk = result.chunks[i]
            const chunkTokens = Math.ceil(chunk.content.length * tokensPerChar)

            if (estimatedTokens + chunkTokens > maxTokens) {
                break
            }

            if (format === 'markdown') {
                if (includeCitations) {
                    contextParts.push(
                        `### [${i + 1}] ${chunk.source.title} (${chunk.source.type})\n\n${chunk.content}\n`
                    )
                } else {
                    contextParts.push(`${chunk.content}\n`)
                }
            } else if (format === 'structured') {
                contextParts.push(JSON.stringify({
                    index: i + 1,
                    source: chunk.source,
                    content: chunk.content,
                    score: chunk.score,
                }))
            } else {
                contextParts.push(chunk.content)
            }

            estimatedTokens += chunkTokens
        }

        if (format === 'markdown') {
            return `## 相关参考资料\n\n${contextParts.join('\n---\n\n')}`
        } else if (format === 'structured') {
            return `[${contextParts.join(',')}]`
        } else {
            return contextParts.join('\n\n')
        }
    }

    /**
     * 增强提示词
     * 将 RAG 结果注入到提示词中
     */
    augmentPrompt(
        basePrompt: string,
        result: RAGResult,
        options: ContextBuilderOptions = {}
    ): string {
        if (!result.hasRelevantContent) {
            return basePrompt
        }

        const context = this.buildContext(result, options)

        return `${basePrompt}

## 参考信息

以下是与用户问题相关的参考资料，请结合这些信息回答：

${context}

请基于上述参考资料回答用户的问题。如果参考资料中没有相关信息，请明确告知用户。`
    }

    /**
     * 根据意图确定最佳检索数量
     */
    private getOptimalLimit(
        intent?: RAGQuery['intent'],
        configuredLimit?: number
    ): number {
        if (configuredLimit) {
            return configuredLimit
        }

        switch (intent) {
            case 'document_search':
                return 10
            case 'project_search':
                return 5
            case 'task_search':
                return 8
            case 'general_qa':
            default:
                return 5
        }
    }

    /**
     * 计算建议的上下文大小（字符数）
     */
    private calculateContextSize(chunks: RetrievalChunk[]): number {
        return chunks.reduce((total, chunk) => total + chunk.content.length, 0)
    }
}

// ============================================
// Factory Function
// ============================================

/**
 * 获取 RAG 服务单例
 */
export function getRAGService(): RAGService {
    return RAGService.getInstance()
}
