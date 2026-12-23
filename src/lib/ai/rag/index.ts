/**
 * RAG (Retrieval-Augmented Generation) 模块
 * 
 * 提供文档、项目、任务、客户的向量索引和语义检索能力
 * 
 * 核心功能：
 * - 索引：将内容切片并生成向量存储
 * - 检索：根据查询语义搜索相关内容
 * - 增强：为 LLM 提供上下文信息
 * - 注入：为 Skill 自动注入相关上下文
 */

// Types
export * from './types'

// Indexer
export {
    indexDocument,
    indexProject,
    indexTask,
    indexClient,
    reindexAllDocuments,
    reindexAllProjects,
    reindexAllTasks,
    reindexAllClients,
    reindexAll,
} from './indexer'

// Retriever
export {
    searchKnowledgeBase,
    retrieveContext,
    type SearchResult,
} from './retriever'

// RAG Service
export {
    RAGService,
    getRAGService,
} from './rag-service'

// Context Injector
export {
    injectRAGContext,
    augmentPromptWithRAG,
    type RAGInjectionResult,
    type RAGInjectionOptions,
} from './context-injector'
