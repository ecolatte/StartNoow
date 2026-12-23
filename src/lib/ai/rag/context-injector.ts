/**
 * RAG Context Injector
 * 为 Skill 执行注入 RAG 上下文
 * 
 * 当 Skill 配置了 knowledge.autoInject: true 时，
 * 在执行前自动检索相关信息并注入到 System Prompt 中
 */

import { getRAGService } from './rag-service'
import type { LoadedSkill, KnowledgeConfig } from '../skills/loader'
import type { ToolExecutionContext } from '../tools'

// ============================================
// Types
// ============================================

export interface RAGInjectionResult {
    /** 是否有相关上下文 */
    hasContext: boolean
    /** 格式化后的上下文字符串 */
    contextString: string
    /** 检索耗时（毫秒） */
    retrievalTime: number
    /** 检索到的原始结果数量 */
    resultCount: number
}

export interface RAGInjectionOptions {
    /** 工作区 ID */
    workspaceId?: string
    /** 当前项目 ID */
    projectId?: string
    /** 当前项目名称 */
    projectName?: string
    /** 当前客户名称 */
    clientName?: string
    /** 用户的原始查询 */
    userQuery?: string
    /** 覆盖的知识库配置 */
    knowledgeConfig?: Partial<KnowledgeConfig>
}

// ============================================
// Core Functions
// ============================================

/**
 * 为 Skill 注入 RAG 上下文
 * 根据 Skill 的 knowledge 配置和当前上下文，检索相关信息
 */
export async function injectRAGContext(
    skill: LoadedSkill,
    context: ToolExecutionContext,
    options: RAGInjectionOptions = {}
): Promise<RAGInjectionResult> {
    const startTime = Date.now()

    // 检查 Skill 是否启用了 autoInject
    const knowledgeConfig = skill.metadata.knowledge
    if (!knowledgeConfig?.autoInject) {
        return {
            hasContext: false,
            contextString: '',
            retrievalTime: 0,
            resultCount: 0,
        }
    }

    try {
        // 构建搜索查询
        const searchQuery = buildSearchQuery(options)
        if (!searchQuery) {
            return {
                hasContext: false,
                contextString: '',
                retrievalTime: Date.now() - startTime,
                resultCount: 0,
            }
        }

        // 确定要搜索的类型
        const searchTypes = knowledgeConfig.context || ['document', 'project', 'task', 'client']

        // 执行 RAG 检索
        const ragService = getRAGService()
        const result = await ragService.retrieve({
            query: searchQuery,
            options: {
                limit: 5,
                threshold: 0.3,
                filters: {
                    workspaceId: options.workspaceId || context.workspaceId,
                    type: searchTypes as ('document' | 'project' | 'task' | 'client')[],
                },
            },
        })

        if (!result.hasRelevantContent || result.chunks.length === 0) {
            return {
                hasContext: false,
                contextString: '',
                retrievalTime: Date.now() - startTime,
                resultCount: 0,
            }
        }

        // 格式化上下文
        const contextString = formatRAGContext(result.chunks, skill)

        return {
            hasContext: true,
            contextString,
            retrievalTime: Date.now() - startTime,
            resultCount: result.chunks.length,
        }
    } catch (error) {
        console.error('[RAGInjector] Failed to inject context:', error)
        return {
            hasContext: false,
            contextString: '',
            retrievalTime: Date.now() - startTime,
            resultCount: 0,
        }
    }
}

/**
 * 构建搜索查询
 * 从选项中提取关键信息构建查询
 */
function buildSearchQuery(options: RAGInjectionOptions): string | null {
    const parts: string[] = []

    // 用户的原始查询
    if (options.userQuery) {
        parts.push(options.userQuery)
    }

    // 当前项目名称
    if (options.projectName) {
        parts.push(`项目: ${options.projectName}`)
    }

    // 客户名称
    if (options.clientName) {
        parts.push(`客户: ${options.clientName}`)
    }

    // 如果没有任何上下文，返回 null
    if (parts.length === 0) {
        return null
    }

    return parts.join(' ')
}

/**
 * 格式化 RAG 上下文为 Markdown 字符串
 */
function formatRAGContext(
    chunks: Array<{
        content: string
        source: {
            type: string
            id: string
            title: string
        }
        score: number
    }>,
    _skill: LoadedSkill
): string {
    const sections: string[] = []

    // 按类型分组
    const byType: Record<string, typeof chunks> = {}
    for (const chunk of chunks) {
        const type = chunk.source.type
        if (!byType[type]) {
            byType[type] = []
        }
        byType[type].push(chunk)
    }

    // 格式化每种类型
    if (byType['project'] && byType['project'].length > 0) {
        sections.push('### 📂 相关历史项目\n')
        for (const chunk of byType['project']) {
            sections.push(`**${chunk.source.title}**`)
            sections.push(chunk.content)
            sections.push('')
        }
    }

    if (byType['document'] && byType['document'].length > 0) {
        sections.push('### 📄 相关文档\n')
        for (const chunk of byType['document']) {
            sections.push(`**${chunk.source.title}**`)
            sections.push(chunk.content)
            sections.push('')
        }
    }

    if (byType['task'] && byType['task'].length > 0) {
        sections.push('### 📋 相关任务/问题记录\n')
        for (const chunk of byType['task']) {
            sections.push(`**${chunk.source.title}**`)
            sections.push(chunk.content)
            sections.push('')
        }
    }

    if (byType['client'] && byType['client'].length > 0) {
        sections.push('### 👥 相关客户信息\n')
        for (const chunk of byType['client']) {
            sections.push(`**${chunk.source.title}**`)
            sections.push(chunk.content)
            sections.push('')
        }
    }

    if (sections.length === 0) {
        return ''
    }

    return `## 📚 知识库检索结果

以下是与当前任务相关的历史信息，请结合这些信息为用户提供建议：

${sections.join('\n')}

---

**⚠️ 注意**：如果上述信息中包含历史项目的问题或风险记录，请在规划时提醒用户注意。
`
}

/**
 * 将 RAG 上下文注入到 System Prompt 中
 */
export function augmentPromptWithRAG(
    basePrompt: string,
    ragContext: string
): string {
    if (!ragContext) {
        return basePrompt
    }

    // 在 Prompt 末尾添加 RAG 上下文
    return `${basePrompt}

${ragContext}`
}
