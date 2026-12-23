'use server'

/**
 * 向量索引 Actions
 * 
 * 用于将文档和项目数据索引到向量数据库
 * 
 * Refactored to use logic from @/lib/ai/rag
 */

import {
  indexDocument as libIndexDocument,
  indexProject as libIndexProject,
  reindexAllDocuments as libReindexAllDocuments,
  reindexAllProjects as libReindexAllProjects
} from '@/lib/ai/rag/indexer'

import {
  searchKnowledgeBase as libSearchKnowledgeBase,
  SearchResult as LibSearchResult
} from '@/lib/ai/rag/retriever'
import type { SearchFilters } from '@/lib/ai/rag/types'

export type SearchResult = LibSearchResult

// ============================================
// 文档索引
// ============================================

/**
 * 索引单个文档
 * 将文档内容切片并生成向量存储
 */
export async function indexDocument(docId: string): Promise<{ success: boolean; chunks: number }> {
  return libIndexDocument(docId)
}

// ============================================
// 项目索引
// ============================================

/**
 * 索引单个项目
 * 将项目信息生成摘要并存储向量
 */
export async function indexProject(projectId: string): Promise<{ success: boolean }> {
  const result = await libIndexProject(projectId)
  return { success: result.success }
}

// ============================================
// 语义搜索
// ============================================

/**
 * 语义搜索知识库
 * 同时搜索文档和项目
 */
export async function searchKnowledgeBase(
  query: string,
  limit: number = 5,
  filters?: SearchFilters
): Promise<SearchResult[]> {
  return libSearchKnowledgeBase(query, limit, filters)
}

// ============================================
// 批量索引
// ============================================

/**
 * 重建所有文档索引
 */
export async function reindexAllDocuments(): Promise<{ success: boolean; total: number }> {
  return libReindexAllDocuments()
}

/**
 * 重建所有项目索引
 */
export async function reindexAllProjects(): Promise<{ success: boolean; total: number }> {
  return libReindexAllProjects()
}
