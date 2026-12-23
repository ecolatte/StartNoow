/**
 * Context Aggregator
 * 上下文聚合器 - 收集和整合多源上下文信息
 */

import { prisma } from '@/lib/prisma'
import { searchKnowledgeBase } from '@/app/actions/vector'
import {
  ContextBundle,
  UserContext,
  WorkspaceContext,
  PageContext,
  MentionEntity,
  RetrievalChunk,
  TemporalContext,
  PageType,
  UserProfile,
} from './types'

// ============================================
// Page Type Detection
// ============================================

/**
 * 根据路径推断页面类型
 */
export function inferPageType(path: string): PageType {
  if (path.includes('view=enterprise-library') || path.includes('/enterprise-library')) {
    return 'enterprise-library'
  }
  if (path.includes('/dashboard') || path === '/') {
    return 'dashboard'
  }
  if (path.includes('/projects/') && path.split('/').length > 3) {
    return 'project_detail'
  }
  if (path.includes('/projects')) {
    return 'project_list'
  }
  if (path.includes('/tasks/')) {
    return 'task_detail'
  }
  if (path.includes('/documents/') || path.includes('/doc/')) {
    return 'document'
  }
  if (path.includes('/settings')) {
    return 'settings'
  }
  if (path.includes('/clients')) {
    return 'clients'
  }
  if (path.includes('/notifications')) {
    return 'notifications'
  }
  return 'unknown'
}

// ============================================
// User Context
// ============================================

/**
 * 获取用户上下文
 */
export async function getUserContext(userId: string): Promise<UserContext> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        systemRole: true,
      },
    })

    if (!user) {
      return {
        id: userId,
        name: 'Unknown User',
      }
    }

    // 获取用户画像 (如果存在)
    const profile = await getUserProfile(userId)

    return {
      id: user.id,
      name: user.name || 'User',
      email: user.email ?? undefined,
      role: user.systemRole ?? undefined,
      profile,
    }
  } catch (error) {
    console.error('[ContextAggregator] Failed to get user context:', error)
    return {
      id: userId,
      name: 'Unknown User',
    }
  }
}

/**
 * 获取用户画像
 */
async function getUserProfile(userId: string): Promise<UserProfile | undefined> {
  void userId
  // TODO: 从 UserProfile 表获取
  // 目前返回 undefined，在 Intelligence Layer 实现后补充
  return undefined
}

// ============================================
// Workspace Context
// ============================================

/**
 * 获取工作区上下文
 */
export async function getWorkspaceContext(workspaceId: string): Promise<WorkspaceContext> {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        agentSettings: true,
      },
    })

    if (!workspace) {
      return {
        id: workspaceId,
        name: 'Unknown Workspace',
      }
    }

    // 解析 agentSettings JSON
    const agentSettings = workspace.agentSettings as Record<string, unknown> | null

    return {
      id: workspace.id,
      name: workspace.name,
      agentSettings: agentSettings
        ? {
            customPrompt: agentSettings.customPrompt as string | undefined,
          }
        : undefined,
    }
  } catch (error) {
    console.error('[ContextAggregator] Failed to get workspace context:', error)
    return {
      id: workspaceId,
      name: 'Unknown Workspace',
    }
  }
}

// ============================================
// Mention Resolution
// ============================================

/**
 * 解析 @mention 实体
 */
export async function resolveMentions(
  mentions: Array<{ type: string; id: string; name?: string }>
): Promise<MentionEntity[]> {
  const resolved: MentionEntity[] = []

  for (const mention of mentions) {
    try {
      let entity: MentionEntity | null = null

      switch (mention.type) {
        case 'project':
          const project = await prisma.project.findUnique({
            where: { id: mention.id },
            select: {
              id: true,
              name: true,
              status: true,
              health: true,
            },
          })
          if (project) {
            entity = {
              type: 'project',
              id: project.id,
              name: project.name,
              data: {
                status: project.status,
                health: project.health,
              },
            }
          }
          break

        case 'task':
          const task = await prisma.task.findUnique({
            where: { id: mention.id },
            select: {
              id: true,
              title: true,
              status: true,
              priority: true,
            },
          })
          if (task) {
            entity = {
              type: 'task',
              id: task.id,
              name: task.title,
              data: {
                status: task.status,
                priority: task.priority,
              },
            }
          }
          break

        case 'document':
          const document = await prisma.document.findUnique({
            where: { id: mention.id },
            select: {
              id: true,
              title: true,
            },
          })
          if (document) {
            entity = {
              type: 'document',
              id: document.id,
              name: document.title,
            }
          }
          break

        case 'user':
        case 'member':
          const user = await prisma.user.findUnique({
            where: { id: mention.id },
            select: {
              id: true,
              name: true,
              email: true,
            },
          })
          if (user) {
            entity = {
              type: mention.type === 'member' ? 'member' : 'user',
              id: user.id,
              name: user.name || user.email || 'Unknown',
              data: {
                email: user.email,
              },
            }
          }
          break

        case 'agent':
          const aiEmployee = await prisma.aiEmployee.findUnique({
            where: { id: mention.id },
            select: {
              id: true,
              name: true,
              code: true,
              roleTitle: true,
              description: true,
            },
          })
          if (aiEmployee) {
            entity = {
              type: 'agent',
              id: aiEmployee.id,
              name: aiEmployee.name,
              data: {
                code: aiEmployee.code,
                roleTitle: aiEmployee.roleTitle,
                description: aiEmployee.description,
                source: 'ai_member',
              },
            }
          }
          break
      }

      if (entity) {
        resolved.push(entity)
      } else if (mention.name) {
        // 无法解析但有名称，保留基本信息
        resolved.push({
          type: mention.type as MentionEntity['type'],
          id: mention.id,
          name: mention.name,
        })
      }
    } catch (error) {
      console.error(`[ContextAggregator] Failed to resolve mention:`, mention, error)
    }
  }

  return resolved
}

// ============================================
// RAG Pre-retrieval
// ============================================

/**
 * RAG 预检索
 * 在路由阶段预先检索相关上下文
 */
export async function preRetrieveRAG(
  message: string,
  workspaceId: string,
  agentType?: string,
  topK: number = 3
): Promise<{ chunks: RetrievalChunk[]; searchQuery: string } | undefined> {
  // 跳过太短的消息
  if (message.length < 10) {
    return undefined
  }

  // 跳过明显不需要 RAG 的消息
  const skipPatterns = [
    /^(你好|hi|hello)/i,
    /^(创建|新建|添加)/,
    /^(打开|跳转|去)/,
  ]

  if (skipPatterns.some(p => p.test(message))) {
    return undefined
  }

  try {
    const results = await searchKnowledgeBase(message, topK, {
      workspaceId,
      agentType,
      type: agentType
        ? ['document', 'project', 'task', 'client', 'knowledge_file']
        : ['document', 'project', 'task', 'client'],
    })

    if (!results || results.length === 0) {
      return undefined
    }

    const chunks: RetrievalChunk[] = results.map(r => ({
      content: r.content,
      source: {
        type: r.type as RetrievalChunk['source']['type'],
        id: r.id,
        title: r.title || 'Untitled',
      },
      score: r.score,
    }))

    return {
      chunks,
      searchQuery: message,
    }
  } catch (error) {
    console.error('[ContextAggregator] RAG pre-retrieval failed:', error)
    return undefined
  }
}

// ============================================
// Temporal Context
// ============================================

/**
 * 获取时间上下文
 */
export function getTemporalContext(timezone?: string): TemporalContext {
  const now = new Date()
  const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone

  // 计算当前小时（本地时间）
  const localHour = new Date(now.toLocaleString('en-US', { timeZone: tz })).getHours()

  // 工作时间判断（9:00 - 18:00）
  const isWorkingHours = localHour >= 9 && localHour < 18

  return {
    now,
    timezone: tz,
    isWorkingHours,
  }
}

// ============================================
// Main Aggregator
// ============================================

/**
 * 聚合上下文
 * 并行获取各类上下文信息
 */
export async function aggregateContext(
  userId: string,
  workspaceId: string,
  message: string,
  pageContext: Partial<PageContext>,
  mentions: Array<{ type: string; id: string; name?: string }> = [],
  options: {
    enableRAG?: boolean
    ragTopK?: number
    agentType?: string
  } = {}
): Promise<ContextBundle> {
  const { enableRAG = true, ragTopK = 3, agentType } = options

  // 构建完整的页面上下文
  const page: PageContext = {
    path: pageContext.path || '/',
    type: pageContext.type || inferPageType(pageContext.path || '/'),
    params: pageContext.params || {},
    activeEntity: pageContext.activeEntity,
  }

  // 并行获取各类上下文
  const [user, workspace, resolvedMentions, ragResults] = await Promise.all([
    getUserContext(userId),
    getWorkspaceContext(workspaceId),
    resolveMentions(mentions),
    enableRAG ? preRetrieveRAG(message, workspaceId, agentType, ragTopK) : Promise.resolve(undefined),
  ])

  const temporal = getTemporalContext(user.profile?.timezone)

  return {
    user,
    workspace,
    page,
    mentions: resolvedMentions,
    ragResults,
    temporal,
    rawMessage: message, // 🆕 保存原始消息用于 HITL 前的预验证
  }
}

/**
 * 快速聚合（不含 RAG 和数据库查询）
 * 用于需要快速响应的场景
 */
export function aggregateContextFast(
  userId: string,
  workspaceId: string,
  pageContext: Partial<PageContext>,
  message?: string, // 🆕 新增可选参数，用于 HITL 前的预验证
  mentions: Array<{ type: string; id: string; name?: string }> = [] // 🆕 新增 mentions 参数
): ContextBundle {
  const page: PageContext = {
    path: pageContext.path || '/',
    type: pageContext.type || inferPageType(pageContext.path || '/'),
    params: pageContext.params || {},
    activeEntity: pageContext.activeEntity,
  }

  return {
    user: {
      id: userId,
      name: 'User',
    },
    workspace: {
      id: workspaceId,
      name: 'Workspace',
    },
    page,
    mentions: mentions.map((m): MentionEntity => ({
      type: isRouterMentionType(m.type) ? m.type : 'user',
      id: m.id,
      name: m.name || '',
    })),
    temporal: getTemporalContext(),
    rawMessage: message, // 🆕 保存原始消息用于 HITL 前的预验证
  }
}

function isRouterMentionType(value: string): value is MentionEntity['type'] {
  return value === 'project'
    || value === 'task'
    || value === 'document'
    || value === 'user'
    || value === 'member'
    || value === 'agent'
    || value === 'client'
}

// ============================================
// Enhanced Context Integration
// ============================================

import {
  getContextManager,
  EnhancedContextBundle,
  GetContextOptions,
} from '../context'

/**
 * 获取或创建增强上下文
 * 使用新的上下文管理器，支持缓存、摘要和实体追踪
 *
 * @param sessionId - 会话 ID
 * @param userId - 用户 ID
 * @param workspaceId - 工作区 ID
 * @param options - 获取选项
 * @returns 增强的上下文包
 */
export async function getEnhancedContext(
  sessionId: string,
  userId: string,
  workspaceId: string,
  options?: GetContextOptions
): Promise<EnhancedContextBundle> {
  const contextManager = getContextManager()
  return contextManager.getOrCreateContext(sessionId, userId, workspaceId, options)
}

/**
 * 将旧的 ContextBundle 转换为 EnhancedContextBundle
 *
 * @param legacyContext - 旧的上下文包
 * @param sessionId - 会话 ID
 * @returns 增强的上下文包
 */
export async function upgradeToEnhancedContext(
  legacyContext: ContextBundle,
  sessionId: string
): Promise<EnhancedContextBundle> {
  const contextManager = getContextManager()

  // 创建增强上下文
  const enhancedContext = await contextManager.getOrCreateContext(
    sessionId,
    legacyContext.user.id,
    legacyContext.workspace.id,
    {
      pageContext: legacyContext.page,
      enableRAG: !!legacyContext.ragResults,
    }
  )

  // 如果旧上下文有 RAG 结果，更新动态上下文
  if (legacyContext.ragResults) {
    contextManager.updateDynamicContext(sessionId, {
      ragResults: legacyContext.ragResults,
    })
  }

  // 如果旧上下文有 mentions，更新动态上下文
  if (legacyContext.mentions.length > 0) {
    contextManager.updateDynamicContext(sessionId, {
      mentions: legacyContext.mentions,
    })
  }

  return enhancedContext
}

/**
 * 从增强上下文提取旧格式的 ContextBundle
 * 用于向后兼容
 *
 * @param enhancedContext - 增强的上下文包
 * @returns 旧格式的上下文包
 */
export function extractLegacyContext(enhancedContext: EnhancedContextBundle): ContextBundle {
  return {
    user: enhancedContext.static.user,
    workspace: enhancedContext.static.workspace,
    page: enhancedContext.dynamic.page,
    mentions: enhancedContext.dynamic.mentions,
    ragResults: enhancedContext.dynamic.ragResults,
    conversationSummary: enhancedContext.conversation.summary?.text,
    temporal: enhancedContext.dynamic.temporal,
  }
}
