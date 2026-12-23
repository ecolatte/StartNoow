/**
 * Sub-Agent Manager
 * 专家智能体管理器 - 管理专家角色的 Sub-Agent 实例
 */

import { randomUUID } from 'crypto'
import { streamText, stepCountIs, type ModelMessage } from 'ai'
import { RoleProfile } from '../roles/types'
import {
  getRoleById,
  getEnabledRoles,
  initWithPredefinedRoles,
  PREDEFINED_ROLES,
} from '../roles/loader'
import { ContextBundle } from '../router/types'
import {
  SubAgentInstance,
  SubAgentCreateParams,
  AgentSession,
  AgentMessage,
  AgentResponse,
  AgentEventListener,
  AgentEventType,
} from './types'
import {
  createSession,
  getSession,
  getRecentActiveSession,
  addMessage,
  addMessages,
  getSessionContext,
  updateSession,
  archiveSession as archivePersistedSession,
  listSessions,
  generateSessionTitle,
  type PersistedSession,
} from './session-persistence'
import { createModelInstance, getModelProviderOptions, resolveModelForRole } from '../config'
import { getAdaptedTools, getAllAdaptedTools, type ToolExecutionContext } from '../tools'
import { resolveEnterpriseLibraryAgentType } from '@/lib/enterprise-library/agent-access'
import {
  getContextManager,
  EnhancedContextBundle,
} from '../context'

// ============================================
// Sub-Agent Manager Class
// ============================================

/**
 * Sub-Agent 管理器
 * 负责创建、管理和销毁专家 Agent 实例
 */
export class SubAgentManager {
  /** 活跃的 Sub-Agent 实例 */
  private activeAgents: Map<string, SubAgentInstance> = new Map()

  /** 用户的 Agent 实例映射 (userId -> instanceId[]) */
  private userAgentMap: Map<string, string[]> = new Map()

  /** 最大同时活跃实例数 */
  private maxActiveAgents: number = 10

  /** 实例超时时间 (ms) */
  private instanceTimeout: number = 30 * 60 * 1000 // 30 minutes

  /** 全局事件监听器 */
  private globalListeners: Map<AgentEventType, AgentEventListener[]> = new Map()

  /** 上下文管理器 */
  private contextManager = getContextManager()

  constructor(options?: { maxActiveAgents?: number; instanceTimeout?: number }) {
    if (options?.maxActiveAgents) {
      this.maxActiveAgents = options.maxActiveAgents
    }
    if (options?.instanceTimeout) {
      this.instanceTimeout = options.instanceTimeout
    }

    // 确保角色已加载
    this.ensureRolesLoaded()

    // 启动清理定时器
    this.startCleanupTimer()
  }

  // ============================================
  // Role Loading
  // ============================================

  /**
   * 确保角色已加载
   */
  private ensureRolesLoaded(): void {
    try {
      const roles = getEnabledRoles()
      if (roles.length === 0) {
        initWithPredefinedRoles()
      }
    } catch {
      initWithPredefinedRoles()
    }
  }

  // ============================================
  // Agent Instance Management
  // ============================================

  /**
   * 创建 Sub-Agent 实例
   * @param params 创建参数
   * @param options 选项
   * @param options.persist 是否持久化会话 (默认 true)
   * @param options.resumeExisting 是否恢复已有会话 (默认 true)
   */
  async createAgent(
    params: SubAgentCreateParams,
    options?: { persist?: boolean; resumeExisting?: boolean }
  ): Promise<SubAgentInstance> {
    const { roleId, context, initialMessage, parentAgentId } = params
    const { persist = true, resumeExisting = true } = options ?? {}

    // 获取角色配置
    let role = getRoleById(roleId)
    if (!role) {
      // 尝试从预定义角色获取
      role = PREDEFINED_ROLES.find(r => r.id === roleId)
      if (!role) {
        throw new Error(`Role not found: ${roleId}`)
      }
    }

    // 尝试恢复已有会话
    if (resumeExisting && persist) {
      const existingSession = await getRecentActiveSession(
        context.user.id,
        context.workspace.id,
        roleId
      )
      if (existingSession) {
        return this.resumeFromPersistedSession(existingSession, role, context, initialMessage)
      }
    }

    // 检查活跃实例数量
    if (this.activeAgents.size >= this.maxActiveAgents) {
      await this.cleanupOldestAgent()
    }

    // 创建持久化会话
    let persistedSessionId: string | undefined
    if (persist) {
      const persistedSession = await createSession({
        userId: context.user.id,
        workspaceId: context.workspace.id,
        roleId,
        metadata: {
          parentAgentId,
          pagePath: context.page.path,
          pageType: context.page.type,
        },
      })
      persistedSessionId = persistedSession.id
    }

    // 创建内存会话
    const session: AgentSession = {
      id: persistedSessionId ?? randomUUID(),
      agentId: `sub-agent-${roleId}-${randomUUID().slice(0, 8)}`,
      role,
      messages: [],
      state: 'idle',
      context,
      createdAt: new Date(),
      updatedAt: new Date(),
      turnCount: 0,
      metadata: {
        parentAgentId,
        roleId,
        persistedSessionId,
      },
    }

    // 添加系统消息
    const systemMessage: AgentMessage = {
      role: 'system',
      content: this.buildRoleSystemPrompt(role, context),
      timestamp: new Date(),
    }
    session.messages.push(systemMessage)

    // 持久化系统消息
    if (persist && persistedSessionId) {
      await addMessage({
        sessionId: persistedSessionId,
        role: 'system',
        content: systemMessage.content,
      })
    }

    // 添加初始消息 (如果有)
    if (initialMessage) {
      const userMessage: AgentMessage = {
        role: 'user',
        content: initialMessage,
        timestamp: new Date(),
      }
      session.messages.push(userMessage)

      // 持久化用户消息
      if (persist && persistedSessionId) {
        await addMessage({
          sessionId: persistedSessionId,
          role: 'user',
          content: initialMessage,
        })
      }
    }

    // 创建实例
    const instance: SubAgentInstance = {
      id: session.id,
      role,
      session,
      createdAt: new Date(),
      isActive: true,
    }

    // 注册实例
    this.activeAgents.set(instance.id, instance)

    // 更新用户映射
    const userId = context.user.id
    if (!this.userAgentMap.has(userId)) {
      this.userAgentMap.set(userId, [])
    }
    this.userAgentMap.get(userId)!.push(instance.id)

    return instance
  }

  /**
   * 从持久化会话恢复 Agent 实例
   */
  private async resumeFromPersistedSession(
    persistedSession: PersistedSession,
    role: RoleProfile,
    context: ContextBundle,
    newMessage?: string
  ): Promise<SubAgentInstance> {
    // 检查活跃实例数量
    if (this.activeAgents.size >= this.maxActiveAgents) {
      await this.cleanupOldestAgent()
    }

    // 获取会话上下文 (最近 20 条消息)
    const contextMessages = await getSessionContext(persistedSession.id, 20)

    // 创建内存会话
    const session: AgentSession = {
      id: persistedSession.id,
      agentId: `sub-agent-${role.id}-${persistedSession.id.slice(0, 8)}`,
      role,
      messages: contextMessages,
      state: 'idle',
      context,
      createdAt: persistedSession.createdAt,
      updatedAt: new Date(),
      turnCount: persistedSession.turnCount,
      metadata: {
        roleId: role.id,
        persistedSessionId: persistedSession.id,
        resumed: true,
      },
    }

    // 添加新消息 (如果有)
    if (newMessage) {
      const userMessage: AgentMessage = {
        role: 'user',
        content: newMessage,
        timestamp: new Date(),
      }
      session.messages.push(userMessage)

      // 持久化新消息
      await addMessage({
        sessionId: persistedSession.id,
        role: 'user',
        content: newMessage,
      })
    }

    // 创建实例
    const instance: SubAgentInstance = {
      id: session.id,
      role,
      session,
      createdAt: persistedSession.createdAt,
      isActive: true,
    }

    // 注册实例
    this.activeAgents.set(instance.id, instance)

    // 更新用户映射
    const userId = context.user.id
    if (!this.userAgentMap.has(userId)) {
      this.userAgentMap.set(userId, [])
    }
    if (!this.userAgentMap.get(userId)!.includes(instance.id)) {
      this.userAgentMap.get(userId)!.push(instance.id)
    }

    return instance
  }

  /**
   * 恢复指定的持久化会话
   */
  async resumeSession(
    sessionId: string,
    context: ContextBundle
  ): Promise<SubAgentInstance | null> {
    const persistedSession = await getSession(sessionId)
    if (!persistedSession || persistedSession.state !== 'ACTIVE') {
      return null
    }

    // 获取角色配置
    let role = getRoleById(persistedSession.roleId)
    if (!role) {
      role = PREDEFINED_ROLES.find(r => r.id === persistedSession.roleId)
      if (!role) {
        console.error(`[SubAgentManager] Role not found: ${persistedSession.roleId}`)
        return null
      }
    }

    return this.resumeFromPersistedSession(persistedSession, role, context)
  }

  /**
   * 获取用户的持久化会话列表
   */
  async getUserSessions(
    userId: string,
    options?: {
      workspaceId?: string
      roleId?: string
      limit?: number
      offset?: number
    }
  ): Promise<{ sessions: PersistedSession[]; total: number }> {
    return listSessions({
      userId,
      workspaceId: options?.workspaceId,
      roleId: options?.roleId,
      state: 'ACTIVE',
      limit: options?.limit ?? 20,
      offset: options?.offset ?? 0,
    })
  }

  /**
   * 归档会话
   */
  async archiveAgentSession(instanceId: string): Promise<boolean> {
    const instance = this.activeAgents.get(instanceId)
    if (!instance) {
      return false
    }

    const persistedSessionId = instance.session.metadata.persistedSessionId as string | undefined
    if (persistedSessionId) {
      await archivePersistedSession(persistedSessionId)
    }

    // 销毁内存实例
    this.destroyAgent(instanceId)
    return true
  }

  /**
   * 获取 Agent 实例
   */
  getAgent(instanceId: string): SubAgentInstance | undefined {
    return this.activeAgents.get(instanceId)
  }

  /**
   * 获取用户的所有活跃 Agent
   */
  getUserAgents(userId: string): SubAgentInstance[] {
    const instanceIds = this.userAgentMap.get(userId) || []
    return instanceIds
      .map(id => this.activeAgents.get(id))
      .filter((a): a is SubAgentInstance => a !== undefined && a.isActive)
  }

  /**
   * 销毁 Agent 实例
   */
  destroyAgent(instanceId: string): boolean {
    const instance = this.activeAgents.get(instanceId)
    if (!instance) {
      return false
    }

    instance.isActive = false
    this.activeAgents.delete(instanceId)

    // 从用户映射中移除
    for (const [userId, ids] of this.userAgentMap.entries()) {
      const index = ids.indexOf(instanceId)
      if (index > -1) {
        ids.splice(index, 1)
        if (ids.length === 0) {
          this.userAgentMap.delete(userId)
        }
        break
      }
    }

    return true
  }

  /**
   * 清理最旧的 Agent
   */
  private async cleanupOldestAgent(): Promise<void> {
    let oldest: SubAgentInstance | null = null
    let oldestTime = Date.now()

    for (const instance of this.activeAgents.values()) {
      if (instance.createdAt.getTime() < oldestTime) {
        oldestTime = instance.createdAt.getTime()
        oldest = instance
      }
    }

    if (oldest) {
      this.destroyAgent(oldest.id)
    }
  }

  /**
   * 启动清理定时器
   */
  private startCleanupTimer(): void {
    setInterval(() => {
      this.cleanupExpiredAgents()
    }, 60 * 1000) // 每分钟检查一次
  }

  /**
   * 清理过期的 Agent
   */
  private cleanupExpiredAgents(): void {
    const now = Date.now()
    for (const instance of this.activeAgents.values()) {
      const age = now - instance.session.updatedAt.getTime()
      if (age > this.instanceTimeout) {
        this.destroyAgent(instance.id)
      }
    }
  }

  // ============================================
  // Message Processing
  // ============================================

  /**
   * 向 Agent 发送消息
   */
  async sendMessage(
    instanceId: string,
    content: string
  ): Promise<AgentResponse> {
    const instance = this.activeAgents.get(instanceId)
    if (!instance || !instance.isActive) {
      throw new Error(`Agent not found or inactive: ${instanceId}`)
    }

    const persistedSessionId = instance.session.metadata.persistedSessionId as string | undefined

    // 添加用户消息
    const userMessage: AgentMessage = {
      role: 'user',
      content,
      timestamp: new Date(),
    }
    instance.session.messages.push(userMessage)

    // 持久化用户消息
    if (persistedSessionId) {
      await addMessage({
        sessionId: persistedSessionId,
        role: 'user',
        content,
      })
    }

    // 更新增强上下文
    await this.contextManager.addMessage(instanceId, userMessage)

    // 更新状态
    instance.session.state = 'thinking'
    instance.session.updatedAt = new Date()

    // 准备工具执行上下文
    const toolContext: ToolExecutionContext = {
      userId: instance.session.context.user.id,
      workspaceId: instance.session.context.workspace.id,
      agentType: resolveEnterpriseLibraryAgentType(instance.role.id) ?? undefined,
      sessionId: instance.id,
      metadata: {
        userMessage: content,
        activeRoleId: instance.role.id,
        enterpriseLibraryAgentType: resolveEnterpriseLibraryAgentType(instance.role.id) ?? undefined,
      },
    }

    // 获取角色工具集
    const roleTools = instance.role.capabilities.tools
    const adaptedTools = roleTools.length > 0
      ? getAdaptedTools(roleTools, toolContext)
      : getAllAdaptedTools(toolContext)

    // 转换消息格式为 AI SDK 格式
    const messages = this.convertMessagesToAIFormat(instance.session.messages)

    // 调用 LLM
    let assistantContent = ''
    let toolCalls: { id: string; name: string; arguments: Record<string, unknown> }[] = []

    try {
      const model = createModelInstance('reasoning')
      const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
      const modelName = resolveModelForRole(stack, 'reasoning')
      const result = await streamText({
        model,
        messages,
        tools: adaptedTools,
        toolChoice: 'auto',
        stopWhen: [stepCountIs(5)],
        temperature: 0.2,
        providerOptions: getModelProviderOptions(modelName, 'reasoning', Object.keys(adaptedTools).length > 0),
        onStepFinish: (step) => {
          // 收集工具调用信息
          if (step.toolCalls) {
            for (const tc of step.toolCalls) {
              toolCalls.push({
                id: tc.toolCallId,
                name: tc.toolName,
                arguments: (tc as any).args ?? {},
              })
            }
          }
        },
      })

      // 收集流式响应
      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          const text = (part as any).text || (part as any).textDelta || ''
          assistantContent += text
        }
      }
    } catch (error) {
      console.error(`[SubAgentManager] LLM call failed for ${instanceId}:`, error)
      assistantContent = `抱歉，我在处理您的请求时遇到了问题。请稍后再试。`
    }

    // 添加助手消息
    const assistantMessage: AgentMessage = {
      role: 'assistant',
      content: assistantContent,
      timestamp: new Date(),
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    }
    instance.session.messages.push(assistantMessage)

    // 持久化助手消息
    if (persistedSessionId) {
      await addMessage({
        sessionId: persistedSessionId,
        role: 'assistant',
        content: assistantContent,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      })

      // 首轮对话完成后，先生成基础标题，再异步优化
      const session = await getSession(persistedSessionId)
      if (session && !session.title && instance.session.turnCount === 0) {
        // 1. 同步生成基础标题（兜底）
        const baseTitle = await generateSessionTitle(persistedSessionId)
        await updateSession(persistedSessionId, { title: baseTitle })

        // 2. 异步调用 AI 生成智能摘要（优化）
        this.generateSessionSummaryAsync(persistedSessionId).catch(err => {
          console.error('[SubAgentManager] Failed to generate summary:', err)
        })
      }
    }

    // 更新增强上下文
    await this.contextManager.addMessage(instanceId, assistantMessage)

    instance.session.turnCount++
    instance.session.state = 'idle'

    return {
      content: assistantContent,
      isComplete: true,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    }
  }

  /**
   * 转换消息格式为 AI SDK 格式
   */
  private convertMessagesToAIFormat(messages: AgentMessage[]): ModelMessage[] {
    return messages.map(msg => ({
      role: msg.role as 'system' | 'user' | 'assistant',
      content: msg.content,
    }))
  }

  /**
   * 持久化助手响应 (供外部调用)
   * 用于在流式响应完成后持久化完整的助手消息
   */
  async persistAssistantMessage(
    instanceId: string,
    content: string,
    toolCalls?: { id: string; name: string; arguments: Record<string, unknown> }[]
  ): Promise<void> {
    const instance = this.activeAgents.get(instanceId)
    if (!instance) return

    const persistedSessionId = instance.session.metadata.persistedSessionId as string | undefined
    if (!persistedSessionId) return

    await addMessage({
      sessionId: persistedSessionId,
      role: 'assistant',
      content,
      toolCalls,
    })

    // 首轮对话完成后，先生成基础标题，再异步优化
    const session = await getSession(persistedSessionId)
    if (session && !session.title) {
      // 1. 同步生成基础标题（兜底）
      const baseTitle = await generateSessionTitle(persistedSessionId)
      await updateSession(persistedSessionId, { title: baseTitle })

      // 2. 异步调用 AI 生成智能摘要（优化）
      this.generateSessionSummaryAsync(persistedSessionId).catch(err => {
        console.error('[SubAgentManager] Failed to generate summary:', err)
      })
    }
  }

  /**
   * 异步生成会话摘要（使用 AI）
   * 不阻塞主流程，在后台调用摘要 API
   */
  private async generateSessionSummaryAsync(sessionId: string): Promise<void> {
    try {
      // 获取会话消息
      const session = await getSession(sessionId)
      if (!session || session.messages.length < 2) return  // 至少需要一轮对话

      // 获取对话内容（排除 system 消息）
      const conversationMessages = session.messages
        .filter(m => m.role !== 'system')
        .slice(0, 10)

      if (conversationMessages.length === 0) return

      // 构建对话文本
      const conversationText = conversationMessages
        .map(m => `${m.role === 'user' ? '用户' : 'AI'}: ${m.content.slice(0, 300)}`)
        .join('\n')

      // 使用 AI 生成摘要
      const model = createModelInstance('router')  // 使用快速模型
      const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
      const modelName = resolveModelForRole(stack, 'router')

      const { generateText } = await import('ai')
      const { text: summary } = await generateText({
        model,
        system: `你是一个对话摘要生成器。请根据以下对话内容，生成一个简短的标题（不超过25个字符）。
要求：
1. 标题要简洁明了，概括对话的主要主题
2. 使用中文
3. 不要使用引号或其他标点符号包裹
4. 直接输出标题文本，不要有任何前缀或解释`,
        prompt: `对话内容：\n${conversationText}\n\n请生成标题：`,
        providerOptions: getModelProviderOptions(modelName, 'router'),
      })

      // 清理摘要文本
      const cleanSummary = summary
        .trim()
        .replace(/^["'「『]|["'」』]$/g, '')
        .slice(0, 30)

      // 更新会话
      if (cleanSummary) {
        await updateSession(sessionId, {
          title: cleanSummary,
          summary: cleanSummary,
        })
        console.log('[SubAgentManager] Generated summary:', { sessionId, summary: cleanSummary })
      }
    } catch (error: unknown) {
      console.error('[SubAgentManager] generateSessionSummaryAsync failed:', error)
    }
  }

  /**
   * 获取会话历史
   */
  getSessionHistory(instanceId: string): AgentMessage[] {
    const instance = this.activeAgents.get(instanceId)
    if (!instance) {
      return []
    }
    return instance.session.messages
  }

  // ============================================
  // Role Matching
  // ============================================

  /**
   * 根据意图匹配角色
   */
  matchRoleByIntent(intent: string): RoleProfile | undefined {
    const roles = getEnabledRoles().length > 0 ? getEnabledRoles() : PREDEFINED_ROLES

    // 精确匹配意图
    for (const role of roles) {
      if (role.triggers.intents.some(i =>
        i.toLowerCase() === intent.toLowerCase()
      )) {
        return role
      }
    }

    // 模糊匹配关键词
    for (const role of roles) {
      const keywords = role.triggers.keywords || []
      if (keywords.some(k => intent.toLowerCase().includes(k.toLowerCase()))) {
        return role
      }
    }

    return undefined
  }

  /**
   * 根据消息内容推荐角色
   */
  recommendRole(message: string): RoleProfile | undefined {
    const roles = getEnabledRoles().length > 0 ? getEnabledRoles() : PREDEFINED_ROLES

    // 计算每个角色的匹配分数
    const scores: Array<{ role: RoleProfile; score: number }> = []

    for (const role of roles) {
      let score = 0

      // 关键词匹配
      for (const keyword of role.triggers.keywords || []) {
        if (message.toLowerCase().includes(keyword.toLowerCase())) {
          score += 2
        }
      }

      // 意图匹配
      for (const intent of role.triggers.intents) {
        if (message.toLowerCase().includes(intent.toLowerCase())) {
          score += 3
        }
      }

      if (score > 0) {
        scores.push({ role, score })
      }
    }

    // 返回最高分的角色
    if (scores.length > 0) {
      scores.sort((a, b) => b.score - a.score)
      return scores[0].role
    }

    return undefined
  }

  // ============================================
  // System Prompt Building
  // ============================================

  /**
   * 构建角色系统提示词
   */
  private buildRoleSystemPrompt(
    role: RoleProfile,
    context: ContextBundle
  ): string {
    let prompt = role.systemPrompt

    // 替换角色变量
    prompt = prompt.replace(/\{\{displayName\}\}/g, role.displayName)
    prompt = prompt.replace(/\{\{name\}\}/g, role.name)
    prompt = prompt.replace(/\{\{id\}\}/g, role.id)

    // 添加上下文信息
    prompt += `\n\n## 当前上下文\n`
    prompt += `- 用户: ${context.user.name}\n`
    prompt += `- 工作区: ${context.workspace.name}\n`
    prompt += `- 当前页面: ${context.page.path} (${context.page.type})\n`

    if (context.page.activeEntity) {
      prompt += `- 聚焦实体: ${context.page.activeEntity.type} - ${context.page.activeEntity.id}\n`
    }

    if (context.mentions.length > 0) {
      prompt += `- @提及: ${context.mentions.map(m => `${m.type}:${m.name}`).join(', ')}\n`
    }

    if (context.temporal) {
      prompt += `- 当前时间: ${context.temporal.now.toISOString()}\n`
      prompt += `- 工作时间: ${context.temporal.isWorkingHours ? '是' : '否'}\n`
    }

    return prompt
  }

  // ============================================
  // Enhanced Context Management
  // ============================================

  /**
   * 为 Sub-Agent 派生增强上下文
   * 从父上下文派生，继承摘要和高相关性实体
   *
   * @param parentContext - 父上下文（可以是 ContextBundle 或 EnhancedContextBundle）
   * @param roleId - 角色 ID
   * @param initialMessage - 初始消息
   * @returns 派生的增强上下文
   */
  async deriveEnhancedContext(
    parentContext: ContextBundle | EnhancedContextBundle,
    roleId: string,
    initialMessage?: string
  ): Promise<EnhancedContextBundle> {
    // 检查是否已经是增强上下文
    if ('static' in parentContext && 'dynamic' in parentContext && 'conversation' in parentContext) {
      // 已经是 EnhancedContextBundle，直接派生
      return this.contextManager.deriveContextForSubAgent(
        parentContext as EnhancedContextBundle,
        roleId,
        initialMessage
      )
    }

    // 是旧的 ContextBundle，先转换为增强上下文
    const legacyContext = parentContext as ContextBundle
    const sessionId = `legacy-${legacyContext.user.id}-${Date.now()}`

    const enhancedContext = await this.contextManager.getOrCreateContext(
      sessionId,
      legacyContext.user.id,
      legacyContext.workspace.id,
      {
        pageContext: legacyContext.page,
        enableRAG: !!legacyContext.ragResults,
        agentType: resolveEnterpriseLibraryAgentType(roleId) ?? undefined,
      }
    )

    // 派生子上下文
    return this.contextManager.deriveContextForSubAgent(
      enhancedContext,
      roleId,
      initialMessage
    )
  }

  /**
   * 合并 Sub-Agent 上下文回主上下文
   *
   * @param mainSessionId - 主会话 ID
   * @param subAgentSessionId - Sub-Agent 会话 ID
   */
  mergeSubAgentContext(mainSessionId: string, subAgentSessionId: string): void {
    const mainContext = this.contextManager.getContext(mainSessionId)
    const subContext = this.contextManager.getContext(subAgentSessionId)

    if (mainContext && subContext) {
      this.contextManager.mergeSubAgentContext(mainContext, subContext)
    }
  }

  /**
   * 获取实例的增强上下文
   *
   * @param instanceId - 实例 ID
   * @returns 增强上下文或 undefined
   */
  getEnhancedContext(instanceId: string): EnhancedContextBundle | undefined {
    return this.contextManager.getContext(instanceId)
  }

  /**
   * 添加消息到增强上下文
   *
   * @param instanceId - 实例 ID
   * @param message - Agent 消息
   */
  async addMessageToContext(instanceId: string, message: AgentMessage): Promise<void> {
    await this.contextManager.addMessage(instanceId, message)
  }

  // ============================================
  // Event System
  // ============================================

  /**
   * 注册全局事件监听器
   */
  on(eventType: AgentEventType, listener: AgentEventListener): void {
    if (!this.globalListeners.has(eventType)) {
      this.globalListeners.set(eventType, [])
    }
    this.globalListeners.get(eventType)!.push(listener)
  }

  /**
   * 移除全局事件监听器
   */
  off(eventType: AgentEventType, listener: AgentEventListener): void {
    const listeners = this.globalListeners.get(eventType)
    if (listeners) {
      const index = listeners.indexOf(listener)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  // ============================================
  // Statistics
  // ============================================

  /**
   * 获取统计信息
   */
  getStats(): {
    activeAgents: number
    totalUsers: number
    agentsByRole: Record<string, number>
  } {
    const agentsByRole: Record<string, number> = {}

    for (const instance of this.activeAgents.values()) {
      const roleId = instance.role.id
      agentsByRole[roleId] = (agentsByRole[roleId] || 0) + 1
    }

    return {
      activeAgents: this.activeAgents.size,
      totalUsers: this.userAgentMap.size,
      agentsByRole,
    }
  }

  /**
   * 获取所有可用角色
   */
  getAvailableRoles(): RoleProfile[] {
    const roles = getEnabledRoles()
    return roles.length > 0 ? roles : PREDEFINED_ROLES
  }
}

// ============================================
// Singleton Instance
// ============================================

let defaultManager: SubAgentManager | null = null

/**
 * 获取默认 Sub-Agent 管理器
 */
export function getSubAgentManager(): SubAgentManager {
  if (!defaultManager) {
    defaultManager = new SubAgentManager()
  }
  return defaultManager
}

/**
 * 创建新的 Sub-Agent 管理器
 */
export function createSubAgentManager(options?: {
  maxActiveAgents?: number
  instanceTimeout?: number
}): SubAgentManager {
  return new SubAgentManager(options)
}
