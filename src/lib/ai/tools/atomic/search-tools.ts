/**
 * Search Tools
 * 搜索原子工具 - 提供网络搜索功能和知识库检索
 */

import { z } from 'zod/v4'
import type { ToolDefinition, ToolExecutionContext, ToolResult } from '../types'
import { searchKnowledgeBase } from '@/lib/ai/rag/retriever'
import { resolveEnterpriseLibraryAgentType } from '@/lib/enterprise-library/agent-access'

// ============================================
// Search Tool Types
// ============================================

/**
 * 网络搜索参数
 */
export const WebSearchParamsSchema = z.object({
  query: z.string().trim().min(1).max(300).describe('搜索关键词'),
  maxResults: z.coerce.number().int().min(1).optional().default(5).describe('返回结果数量（1-10）'),
  searchDepth: z.enum(['basic', 'advanced']).optional().default('basic').describe('搜索深度：basic（快速）或 advanced（深入）'),
  includeAnswer: z.boolean().optional().default(true).describe('是否包含 AI 生成的摘要答案'),
  includeDomains: z.array(z.string().trim().min(1).max(120)).max(10).optional().describe('限定搜索的域名列表'),
  excludeDomains: z.array(z.string().trim().min(1).max(120)).max(10).optional().describe('排除的域名列表'),
})
export type WebSearchParams = z.infer<typeof WebSearchParamsSchema>

/**
 * 知识库搜索参数
 */
export const KnowledgeSearchParamsSchema = z.object({
  query: z.string().describe('搜索关键词'),
  limit: z.number().optional().default(5).describe('返回结果数量'),
  usageContext: z.enum(['internal', 'external_response']).optional().describe('检索使用场景。对外回复必须使用 external_response。'),
})
export type KnowledgeSearchParams = z.infer<typeof KnowledgeSearchParamsSchema>

/**
 * 搜索结果项
 */
export interface SearchResultItem {
  title: string
  url: string
  content: string
  score?: number
  publishedDate?: string
}

/**
 * 搜索结果
 */
export interface WebSearchResult {
  query: string
  answer?: string
  results: SearchResultItem[]
  responseTime?: number
}

function resolveKnowledgeUsageContext(
  requestedUsageContext: KnowledgeSearchParams['usageContext'],
  context: ToolExecutionContext
): 'internal' | 'external_response' {
  const metadataValues = [
    context.metadata?.knowledgeUsageContext,
    context.metadata?.usageContext,
    context.metadata?.responseContext,
  ]

  if (metadataValues.some((value) => value === 'external_response')) {
    return 'external_response'
  }

  return requestedUsageContext ?? 'internal'
}

// ============================================
// Tavily API Integration
// ============================================

const TAVILY_API_URL = 'https://api.tavily.com/search'
const WEB_SEARCH_TIMEOUT_MS = 20_000
const WEB_SEARCH_ADVANCED_TIMEOUT_MS = 35_000
const WEB_SEARCH_MAX_CALLS_PER_TURN = 3
const webSearchCallCounts = new WeakMap<ToolExecutionContext, number>()

interface TavilySearchRequest {
  api_key: string
  query: string
  search_depth?: 'basic' | 'advanced'
  include_answer?: boolean
  include_raw_content?: boolean
  max_results?: number
  include_domains?: string[]
  exclude_domains?: string[]
}

interface TavilySearchResult {
  title: string
  url: string
  content: string
  score: number
  published_date?: string
}

interface TavilySearchResponse {
  query: string
  answer?: string
  results: TavilySearchResult[]
  response_time: number
}

/**
 * 调用 Tavily API 执行搜索
 */
async function searchWithTavily(params: WebSearchParams): Promise<WebSearchResult> {
  const apiKey = process.env.TAVILY_API_KEY

  if (!apiKey) {
    throw new Error('TAVILY_API_KEY 未配置')
  }

  const maxResults = Math.min(Math.max(params.maxResults || 5, 1), 10)
  const timeoutMs = params.searchDepth === 'advanced' ? WEB_SEARCH_ADVANCED_TIMEOUT_MS : WEB_SEARCH_TIMEOUT_MS
  const abortController = new AbortController()
  const timeoutId = setTimeout(() => abortController.abort(), timeoutMs)

  const requestBody: TavilySearchRequest = {
    api_key: apiKey,
    query: params.query,
    search_depth: params.searchDepth || 'basic',
    include_answer: params.includeAnswer ?? true,
    include_raw_content: false,
    max_results: maxResults,
  }

  if (params.includeDomains && params.includeDomains.length > 0) {
    requestBody.include_domains = params.includeDomains
  }

  if (params.excludeDomains && params.excludeDomains.length > 0) {
    requestBody.exclude_domains = params.excludeDomains
  }

  let response: Response
  let data: TavilySearchResponse | undefined
  try {
    response = await fetch(TAVILY_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: abortController.signal,
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Tavily API 错误: ${response.status} - ${errorText}`)
    }

    data = await response.json()
  } catch (error) {
    if (abortController.signal.aborted) {
      throw new Error(`WEB_SEARCH_TIMEOUT:${timeoutMs}`)
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }

  if (!data) {
    throw new Error('Tavily API 未返回有效数据')
  }

  return {
    query: data.query,
    answer: data.answer,
    results: data.results.map((r) => ({
      title: r.title,
      url: r.url,
      content: r.content,
      score: r.score,
      publishedDate: r.published_date,
    })),
    responseTime: data.response_time,
  }
}

// ============================================
// Search Tools Implementation
// ============================================

/**
 * 网络搜索工具
 */
export const webSearch: ToolDefinition = {
  name: 'webSearch',
  description: '联网搜索互联网信息。用于获取最新新闻、行业动态、产品价格、技术文档等实时信息。当内部知识库无法满足用户需求时使用。',
  type: 'atomic',
  parameters: {
    query: {
      type: 'string',
      description: '搜索关键词（必填）',
      required: true,
    },
    maxResults: {
      type: 'number',
      description: '返回结果数量，默认 5，范围 1-10',
      required: false,
      default: 5,
    },
    searchDepth: {
      type: 'enum',
      enum: ['basic', 'advanced'],
      description: '搜索深度：basic（快速搜索）或 advanced（深入搜索，耗时更长）',
      required: false,
      default: 'basic',
    },
    includeAnswer: {
      type: 'boolean',
      description: '是否包含 AI 生成的摘要答案',
      required: false,
      default: true,
    },
    includeDomains: {
      type: 'array',
      description: '限定搜索的域名列表，如 ["wikipedia.org", "github.com"]',
      required: false,
      items: { type: 'string', description: '域名' },
    },
    excludeDomains: {
      type: 'array',
      description: '排除的域名列表',
      required: false,
      items: { type: 'string', description: '域名' },
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const validated = WebSearchParamsSchema.parse(params)
      const previousCallCount = webSearchCallCounts.get(context) ?? 0

      if (previousCallCount >= WEB_SEARCH_MAX_CALLS_PER_TURN) {
        return {
          success: false,
          message: '本轮联网搜索次数已达到上限',
          errorMessage: '联网搜索次数已达到本轮上限。请先基于已有结果回答，或让用户确认是否继续扩大搜索。',
          error: `webSearch call limit exceeded (${WEB_SEARCH_MAX_CALLS_PER_TURN} per turn)`,
          data: {
            query: validated.query,
            limit: WEB_SEARCH_MAX_CALLS_PER_TURN,
            reason: 'per_turn_web_search_limit',
          },
        }
      }

      webSearchCallCounts.set(context, previousCallCount + 1)

      console.log(`[webSearch] 开始搜索: "${validated.query}"`)

      const searchResult = await searchWithTavily(validated)

      console.log(`[webSearch] 搜索完成: ${searchResult.results.length} 条结果, 耗时 ${searchResult.responseTime}ms`)

      // 格式化结果用于 AI 回复
      const formattedResults = searchResult.results.map((r, i) => ({
        index: i + 1,
        title: r.title,
        url: r.url,
        snippet: r.content.slice(0, 300) + (r.content.length > 300 ? '...' : ''),
        publishedDate: r.publishedDate,
      }))

      return {
        success: true,
        message: `搜索完成，找到 ${searchResult.results.length} 条相关结果`,
        data: {
          query: searchResult.query,
          answer: searchResult.answer,
          results: formattedResults,
          totalResults: searchResult.results.length,
          responseTime: searchResult.responseTime,
        },
      }
    } catch (error) {
      console.error('[webSearch] 搜索失败:', error)

      // 检查是否是 API key 未配置
      if (error instanceof Error && error.message.includes('TAVILY_API_KEY')) {
        return {
          success: false,
          message: '搜索服务未配置，请联系管理员',
          error: 'TAVILY_API_KEY 未配置',
        }
      }

      if (error instanceof Error && error.message.startsWith('WEB_SEARCH_TIMEOUT:')) {
        const timeoutMs = Number(error.message.split(':')[1]) || WEB_SEARCH_TIMEOUT_MS
        return {
          success: false,
          message: '联网搜索超时，已自动停止',
          errorMessage: '联网搜索耗时过长，系统已自动停止。请缩小搜索范围或稍后重试。',
          error: `Web search timed out after ${timeoutMs}ms`,
          data: {
            timeoutMs,
            reason: 'web_search_timeout',
          },
        }
      }

      return {
        success: false,
        message: '搜索失败，请稍后重试',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

/**
 * 知识库检索工具
 */
export const searchKnowledgeBaseTool: ToolDefinition = {
  name: 'searchKnowledgeBase',
  description: '检索公司内部知识库、项目文档、历史记录等。用于回答关于公司内部信息、项目细节、过往经验的问题。',
  type: 'atomic',
  parameters: {
    query: {
      type: 'string',
      description: '搜索关键词',
      required: true,
    },
    limit: {
      type: 'number',
      description: '返回结果数量，默认 5',
      required: false,
      default: 5,
    },
    usageContext: {
      type: 'enum',
      description: '检索使用场景。内部协作使用 internal；对外回复、客服、销售话术必须使用 external_response。',
      required: false,
      default: 'internal',
      enum: ['internal', 'external_response'],
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const validated = KnowledgeSearchParamsSchema.parse(params)
      console.log(`[searchKnowledgeBase] Searching for: "${validated.query}"`)

      const enterpriseLibraryAgentType = resolveEnterpriseLibraryAgentType(
        context.agentType,
        typeof context.metadata?.enterpriseLibraryAgentType === 'string' ? context.metadata.enterpriseLibraryAgentType : undefined,
        typeof context.metadata?.legacyEnterpriseLibraryAgentType === 'string' ? context.metadata.legacyEnterpriseLibraryAgentType : undefined,
        typeof context.metadata?.activeRoleId === 'string' ? context.metadata.activeRoleId : undefined,
      )
      const usageContext = resolveKnowledgeUsageContext(validated.usageContext, context)

      const results = await searchKnowledgeBase(validated.query, validated.limit, {
        workspaceId: context.workspaceId,
        agentType: enterpriseLibraryAgentType ?? undefined,
        usageContext,
        type: enterpriseLibraryAgentType
          ? ['document', 'project', 'task', 'client', 'knowledge_file']
          : ['document', 'project', 'task', 'client'],
      })

      // Format results
      const formattedResults = results.map((r, i) => ({
        index: i + 1,
        type: r.type,
        title: r.title,
        content: r.content.slice(0, 300) + (r.content.length > 300 ? '...' : ''),
        score: r.score.toFixed(2),
        sourceId: r.sourceId,
      }))

      return {
        success: true,
        message: `Found ${results.length} relevant items in knowledge base`,
        data: {
          query: validated.query,
          results: formattedResults,
          totalResults: results.length,
        },
      }
    } catch (error) {
      console.error('[searchKnowledgeBase] Search failed:', error)
      return {
        success: false,
        message: 'Knowledge base search failed',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

// ============================================
// Export All Search Tools
// ============================================

export const searchTools: ToolDefinition[] = [webSearch, searchKnowledgeBaseTool]
