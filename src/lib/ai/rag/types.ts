/**
 * RAG (Retrieval-Augmented Generation) 类型定义
 */

// ============================================
// Core Types
// ============================================

/**
 * 检索结果块
 */
export interface RetrievalChunk {
    /** 内容文本 */
    content: string
    /** 来源信息 */
    source: {
        type: 'document' | 'project' | 'task' | 'client' | 'knowledge_file'
        id: string
        title: string
        url?: string
    }
    /** 相似度分数 (0-1) */
    score: number
    /** 额外元数据 */
    metadata?: Record<string, unknown>
}

/**
 * 搜索选项
 */
export interface SearchOptions {
    /** 返回结果数量 */
    limit?: number
    /** 相似度阈值 (0-1) */
    threshold?: number
    /** 过滤条件 */
    filters?: SearchFilters
    /** 是否启用重排序 */
    enableRerank?: boolean
}

/**
 * 搜索过滤器
 */
export interface SearchFilters {
    /** 内容类型过滤 */
    type?: ('document' | 'project' | 'task' | 'client' | 'knowledge_file')[]
    /** 日期范围 */
    dateRange?: {
        start: Date
        end: Date
    }
    /** 工作区 ID */
    workspaceId?: string
    /** 当前 AI 员工类型（用于企业资料库访问控制） */
    agentType?: string
    /** 检索使用场景（用于企业资料库对外回复保护） */
    usageContext?: 'internal' | 'external_response'
    /** 标签过滤 */
    tags?: string[]
    /** 排除的 ID */
    excludeIds?: string[]
}

/**
 * 索引结果
 */
export interface IndexResult {
    /** 是否成功 */
    success: boolean
    /** 索引的块数 */
    chunks: number
    /** 错误信息 */
    error?: string
}

// ============================================
// RAG Pipeline Types
// ============================================

/**
 * RAG 管道配置
 */
export interface RAGPipelineConfig {
    /** 检索器配置 */
    retriever: {
        /** 默认返回数量 */
        defaultLimit: number
        /** 默认相似度阈值 */
        defaultThreshold: number
        /** 是否启用混合搜索 */
        enableHybridSearch: boolean
    }
    /** 重排序器配置 */
    reranker?: {
        /** 是否启用 */
        enabled: boolean
        /** 模型名称 */
        model?: string
        /** 重排序后返回的数量 */
        topK: number
    }
    /** 上下文构建配置 */
    contextBuilder: {
        /** 最大 token 数 */
        maxTokens: number
        /** 是否包含引用 */
        includeCitations: boolean
        /** 格式化风格 */
        format: 'markdown' | 'plain' | 'structured'
    }
}

/**
 * 默认 RAG 配置
 */
export const DEFAULT_RAG_CONFIG: RAGPipelineConfig = {
    retriever: {
        defaultLimit: 5,
        defaultThreshold: 0.3,
        enableHybridSearch: false,
    },
    reranker: {
        enabled: false,
        topK: 3,
    },
    contextBuilder: {
        maxTokens: 4000,
        includeCitations: true,
        format: 'markdown',
    },
}

// ============================================
// Embedding Types
// ============================================

/**
 * 向量记录
 */
export interface EmbeddingRecord {
    id: string
    sourceId: string
    sourceType: 'document' | 'project' | 'task'
    content: string
    embedding: number[]
    metadata?: Record<string, unknown>
    createdAt: Date
    updatedAt?: Date
}

/**
 * 批量索引任务
 */
export interface BatchIndexTask {
    id: string
    type: 'document' | 'project' | 'task' | 'all'
    status: 'pending' | 'running' | 'completed' | 'failed'
    totalItems: number
    processedItems: number
    errors: string[]
    startedAt?: Date
    completedAt?: Date
}

// ============================================
// Query Types
// ============================================

/**
 * 查询分析结果
 */
export interface QueryAnalysis {
    /** 原始查询 */
    originalQuery: string
    /** 规范化后的查询 */
    normalizedQuery: string
    /** 提取的关键词 */
    keywords: string[]
    /** 推断的意图 */
    intent?: 'search' | 'question' | 'comparison' | 'summary'
    /** 提取的实体 */
    entities?: {
        type: string
        value: string
    }[]
    /** 时间约束 */
    temporalConstraint?: {
        type: 'before' | 'after' | 'between'
        value: Date | [Date, Date]
    }
}

/**
 * 查询扩展结果
 */
export interface QueryExpansion {
    /** 原始查询 */
    original: string
    /** 扩展后的查询变体 */
    expanded: string[]
    /** 同义词映射 */
    synonyms: Record<string, string[]>
}
