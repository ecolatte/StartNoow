/**
 * Context Manager
 * 上下文管理器 - 整合所有上下文管理功能
 */

import { v4 as uuidv4 } from 'uuid'
import {
  EnhancedContextBundle,
  StaticContext,
  DynamicContext,
  ConversationContext,
  ContextMeta,
  CompressedMessage,
  KeyEntity,
  PendingAction,
  ConversationSummary,
  ContextManagerOptions,
  GetContextOptions,
  AddMessageOptions,
  MessageImportance,
} from './types'
import {
  PageContext,
  UserContext,
  WorkspaceContext,
  UserProfile,
} from '../router/types'
import { AgentMessage } from '../agents/types'
import { getStaticCache, getSessionCache } from './context-cache'
import { getSummaryGenerator } from './summary-generator'
import { getMessageCompressor } from './message-compressor'
import { getEntityTracker } from './entity-tracker'
import {
  getUserContext,
  getWorkspaceContext,
  getTemporalContext,
  preRetrieveRAG,
  inferPageType,
} from '../router/context-aggregator'

// ============================================
// Default Configuration
// ============================================

const DEFAULT_OPTIONS: Required<ContextManagerOptions> = {
  staticCacheMax: 100,
  staticCacheTTL: 5 * 60 * 1000, // 5 minutes
  compressionThreshold: 3000,
  summaryInterval: 10,
  maxMessages: 50,
  entityDecayFactor: 0.9,
  entityRemovalThreshold: 0.2,
}

// ============================================
// Context Manager
// ============================================

/**
 * 上下文管理器
 * 负责上下文的生命周期管理、缓存、压缩和跨 Agent 传递
 */
export class ContextManager {
  private options: Required<ContextManagerOptions>
  private staticCache = getStaticCache()
  private sessionCache = getSessionCache()
  private summaryGenerator = getSummaryGenerator()
  private messageCompressor = getMessageCompressor()
  private entityTracker = getEntityTracker()

  constructor(options?: ContextManagerOptions) {
    this.options = { ...DEFAULT_OPTIONS, ...options }
  }

  /**
   * 获取或创建会话上下文
   *
   * @param sessionId - 会话 ID
   * @param userId - 用户 ID
   * @param workspaceId - 工作区 ID
   * @param options - 获取选项
   * @returns 增强的上下文包
   */
  async getOrCreateContext(
    sessionId: string,
    userId: string,
    workspaceId: string,
    options?: GetContextOptions
  ): Promise<EnhancedContextBundle> {
    // 1. 检查会话缓存
    const cached = this.sessionCache.get(sessionId)
    if (cached) {
      // 更新动态上下文
      if (options?.pageContext) {
        this.updateDynamicContext(sessionId, {
          page: this.buildPageContext(options.pageContext),
        })
      }
      return cached
    }

    // 2. 获取静态上下文（带缓存）
    const staticContext = await this.getStaticContext(userId, workspaceId)

    // 3. 构建动态上下文
    const dynamicContext = await this.buildDynamicContext(
      options?.pageContext,
      options?.enableRAG ?? true,
      options?.ragTopK ?? 3,
      workspaceId,
      '', // 初始消息为空
      options?.agentType
    )

    // 4. 创建新的上下文包
    const context: EnhancedContextBundle = {
      static: staticContext,
      dynamic: dynamicContext,
      conversation: {
        sessionId,
        messages: [],
        keyEntities: [],
        pendingActions: [],
      },
      meta: {
        version: 1,
        lastUpdated: new Date(),
        source: 'main_agent',
      },
    }

    // 5. 缓存并返回
    this.sessionCache.set(sessionId, context)
    return context
  }

  /**
   * 更新动态上下文
   *
   * @param sessionId - 会话 ID
   * @param updates - 更新内容
   */
  updateDynamicContext(
    sessionId: string,
    updates: Partial<DynamicContext>
  ): void {
    const context = this.sessionCache.get(sessionId)
    if (!context) return

    context.dynamic = { ...context.dynamic, ...updates }
    context.meta.version++
    context.meta.lastUpdated = new Date()
  }

  /**
   * 添加消息并管理上下文窗口
   *
   * @param sessionId - 会话 ID
   * @param message - Agent 消息
   * @param options - 添加选项
   */
  async addMessage(
    sessionId: string,
    message: AgentMessage,
    options?: AddMessageOptions
  ): Promise<void> {
    const context = this.sessionCache.get(sessionId)
    if (!context) return

    const messageIndex = context.conversation.messages.length

    // 1. 转换为压缩消息格式
    const compressedMessage = this.messageCompressor.convertToCompressed(
      message,
      options?.forceImportance
    )

    // 2. 提取并更新关键实体
    if (!options?.skipEntityExtraction) {
      const extractedEntities = this.entityTracker.extractEntities(message.content)
      context.conversation.keyEntities = this.entityTracker.updateEntities(
        context.conversation.keyEntities,
        extractedEntities,
        messageIndex
      )
    }

    // 3. 添加消息
    context.conversation.messages.push(compressedMessage)

    // 4. 检查是否需要压缩
    if (!options?.skipCompressionCheck && this.shouldCompress(context)) {
      await this.compressOldMessages(context)
    }

    // 5. 检查是否需要生成摘要
    if (this.shouldGenerateSummary(context)) {
      await this.generateSummary(context)
    }

    // 6. 限制消息数量
    if (context.conversation.messages.length > this.options.maxMessages) {
      context.conversation.messages = context.conversation.messages.slice(
        -this.options.maxMessages
      )
    }

    // 7. 更新元数据
    context.meta.version++
    context.meta.lastUpdated = new Date()
  }

  /**
   * 为 Sub-Agent 派生上下文
   *
   * @param parentContext - 父上下文
   * @param roleId - 角色 ID
   * @param initialMessage - 初始消息
   * @returns 派生的上下文
   */
  deriveContextForSubAgent(
    parentContext: EnhancedContextBundle,
    roleId: string,
    initialMessage?: string
  ): EnhancedContextBundle {
    const subSessionId = `${parentContext.conversation.sessionId}-sub-${roleId}-${Date.now()}`

    const derivedContext: EnhancedContextBundle = {
      // 共享静态上下文
      static: parentContext.static,
      // 复制动态上下文，重置轮次状态
      dynamic: {
        ...parentContext.dynamic,
        turnState: {
          turnNumber: 0,
          isFirstTurn: true,
          contextSwitchDetected: false,
          clarificationNeeded: false,
        },
      },
      // 新的对话上下文，但继承摘要和高相关性实体
      conversation: {
        sessionId: subSessionId,
        messages: [], // Sub-Agent 从空消息开始
        summary: parentContext.conversation.summary, // 继承摘要
        keyEntities: parentContext.conversation.keyEntities.filter(
          (e) => e.relevanceScore > 0.5
        ), // 继承高相关性实体
        pendingActions: [], // 不继承待处理动作
      },
      // 新的元数据
      meta: {
        version: 1,
        lastUpdated: new Date(),
        source: 'sub_agent',
        parentContextId: parentContext.conversation.sessionId,
      },
    }

    // 缓存派生上下文
    this.sessionCache.set(subSessionId, derivedContext)

    return derivedContext
  }

  /**
   * 合并 Sub-Agent 上下文回主上下文
   *
   * @param mainContext - 主上下文
   * @param subAgentContext - Sub-Agent 上下文
   */
  mergeSubAgentContext(
    mainContext: EnhancedContextBundle,
    subAgentContext: EnhancedContextBundle
  ): void {
    // 1. 合并关键实体
    mainContext.conversation.keyEntities = this.entityTracker.mergeEntities(
      mainContext.conversation.keyEntities,
      subAgentContext.conversation.keyEntities
    )

    // 2. 合并待处理动作
    mainContext.conversation.pendingActions.push(
      ...subAgentContext.conversation.pendingActions
    )

    // 3. 如果 Sub-Agent 生成了新摘要，考虑合并
    if (
      subAgentContext.conversation.summary &&
      (!mainContext.conversation.summary ||
        subAgentContext.conversation.summary.generatedAt >
          mainContext.conversation.summary.generatedAt)
    ) {
      // 可以选择合并或保留更新的摘要
      // 这里选择保留主上下文的摘要，但添加 Sub-Agent 的关键话题
      if (mainContext.conversation.summary) {
        const newTopics = subAgentContext.conversation.summary.keyTopics.filter(
          (t) => !mainContext.conversation.summary!.keyTopics.includes(t)
        )
        mainContext.conversation.summary.keyTopics.push(...newTopics.slice(0, 2))
      }
    }

    // 4. 更新元数据
    mainContext.meta.version++
    mainContext.meta.lastUpdated = new Date()
  }

  /**
   * 添加待处理动作
   *
   * @param sessionId - 会话 ID
   * @param action - 待处理动作
   */
  addPendingAction(
    sessionId: string,
    action: Omit<PendingAction, 'id' | 'createdAt'>
  ): void {
    const context = this.sessionCache.get(sessionId)
    if (!context) return

    context.conversation.pendingActions.push({
      ...action,
      id: uuidv4(),
      createdAt: new Date(),
    })

    context.meta.version++
    context.meta.lastUpdated = new Date()
  }

  /**
   * 完成待处理动作
   *
   * @param sessionId - 会话 ID
   * @param actionId - 动作 ID
   */
  completePendingAction(sessionId: string, actionId: string): void {
    const context = this.sessionCache.get(sessionId)
    if (!context) return

    context.conversation.pendingActions = context.conversation.pendingActions.filter(
      (a) => a.id !== actionId
    )

    context.meta.version++
    context.meta.lastUpdated = new Date()
  }

  /**
   * 获取会话上下文
   *
   * @param sessionId - 会话 ID
   * @returns 上下文或 undefined
   */
  getContext(sessionId: string): EnhancedContextBundle | undefined {
    return this.sessionCache.get(sessionId)
  }

  /**
   * 删除会话上下文
   *
   * @param sessionId - 会话 ID
   */
  deleteContext(sessionId: string): void {
    this.sessionCache.delete(sessionId)
  }

  /**
   * 使用户缓存失效
   *
   * @param userId - 用户 ID
   */
  invalidateUserCache(userId: string): void {
    this.staticCache.invalidateUser(userId)
  }

  /**
   * 使工作区缓存失效
   *
   * @param workspaceId - 工作区 ID
   */
  invalidateWorkspaceCache(workspaceId: string): void {
    this.staticCache.invalidateWorkspace(workspaceId)
  }

  // ============================================
  // Private Methods
  // ============================================

  /**
   * 获取静态上下文（带缓存）
   */
  private async getStaticContext(
    userId: string,
    workspaceId: string
  ): Promise<StaticContext> {
    // 检查缓存
    const cached = this.staticCache.get(userId, workspaceId)
    if (cached) {
      return cached
    }

    // 并行获取用户和工作区信息
    const [user, workspace] = await Promise.all([
      getUserContext(userId),
      getWorkspaceContext(workspaceId),
    ])

    // 获取用户画像（如果有）
    const profile = await this.getUserProfile(userId)

    const staticContext: StaticContext = {
      user,
      workspace,
      profile,
    }

    // 缓存
    this.staticCache.set(userId, workspaceId, staticContext)

    return staticContext
  }

  /**
   * 获取用户画像
   */
  private async getUserProfile(userId: string): Promise<UserProfile | null> {
    // TODO: 从 Intelligence Layer 获取用户画像
    // 目前返回 null
    return null
  }

  /**
   * 构建动态上下文
   */
  private async buildDynamicContext(
    pageContext: Partial<PageContext> | undefined,
    enableRAG: boolean,
    ragTopK: number,
    workspaceId: string,
    message: string,
    agentType?: string
  ): Promise<DynamicContext> {
    const page = this.buildPageContext(pageContext)

    // 获取 RAG 结果（如果启用）
    const ragResults = enableRAG
      ? await preRetrieveRAG(message, workspaceId, agentType, ragTopK)
      : undefined

    return {
      page,
      mentions: [],
      ragResults,
      temporal: getTemporalContext(),
      turnState: {
        turnNumber: 0,
        isFirstTurn: true,
        contextSwitchDetected: false,
        clarificationNeeded: false,
      },
    }
  }

  /**
   * 构建页面上下文
   */
  private buildPageContext(partial?: Partial<PageContext>): PageContext {
    return {
      path: partial?.path || '/',
      type: partial?.type || inferPageType(partial?.path || '/'),
      params: partial?.params || {},
      activeEntity: partial?.activeEntity,
    }
  }

  /**
   * 检查是否需要压缩
   */
  private shouldCompress(context: EnhancedContextBundle): boolean {
    const totalTokens = this.messageCompressor.estimateTotalTokens(
      context.conversation.messages
    )
    return totalTokens > this.options.compressionThreshold
  }

  /**
   * 压缩旧消息
   */
  private async compressOldMessages(
    context: EnhancedContextBundle
  ): Promise<void> {
    context.conversation.messages = this.messageCompressor.compressBatch(
      context.conversation.messages,
      {
        preserveRecent: 5,
        maxLength: 100,
        targetImportance: ['low'],
      }
    )
  }

  /**
   * 检查是否需要生成摘要
   */
  private shouldGenerateSummary(context: EnhancedContextBundle): boolean {
    const messageCount = context.conversation.messages.length
    const lastSummary = context.conversation.summary

    // 每 N 条消息生成一次摘要
    if (!lastSummary && messageCount >= this.options.summaryInterval) {
      return true
    }

    if (
      lastSummary &&
      messageCount - lastSummary.messageRange[1] >= this.options.summaryInterval
    ) {
      return true
    }

    return false
  }

  /**
   * 生成摘要
   */
  private async generateSummary(context: EnhancedContextBundle): Promise<void> {
    const messages = context.conversation.messages
    const startIdx = context.conversation.summary?.messageRange[1] || 0
    const endIdx = messages.length

    try {
      const summaryResult = await this.summaryGenerator.generate(
        messages.slice(startIdx, endIdx),
        context.conversation.summary
      )

      context.conversation.summary = {
        ...summaryResult,
        messageRange: [0, endIdx],
        generatedAt: new Date(),
      }
    } catch (error) {
      console.error('[ContextManager] Failed to generate summary:', error)
    }
  }
}

// ============================================
// Singleton Instance
// ============================================

let contextManagerInstance: ContextManager | null = null

/**
 * 获取上下文管理器实例
 */
export function getContextManager(options?: ContextManagerOptions): ContextManager {
  if (!contextManagerInstance) {
    contextManagerInstance = new ContextManager(options)
  }
  return contextManagerInstance
}

/**
 * 重置上下文管理器（主要用于测试）
 */
export function resetContextManager(): void {
  contextManagerInstance = null
}
