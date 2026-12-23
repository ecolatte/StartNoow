/**
 * Base Agent
 * 基础智能体抽象类
 */

import { randomUUID } from 'crypto'
import { RoleProfile } from '../roles/types'
import { ContextBundle } from '../router/types'
import {
  AgentConfig,
  AgentSession,
  AgentState,
  AgentMessage,
  AgentResponse,
  AgentEvent,
  AgentEventType,
  AgentEventListener,
  ToolCall,
  ToolResult,
} from './types'

// ============================================
// Base Agent Abstract Class
// ============================================

/**
 * 基础智能体抽象类
 * 定义智能体的核心接口和生命周期
 */
export abstract class BaseAgent {
  /** Agent 配置 */
  protected config: AgentConfig

  /** 当前会话 */
  protected session: AgentSession | null = null

  /** 事件监听器 */
  protected eventListeners: Map<AgentEventType, AgentEventListener[]> = new Map()

  constructor(config: AgentConfig) {
    this.config = config
  }

  // ============================================
  // Abstract Methods (子类必须实现)
  // ============================================

  /**
   * 生成响应
   * 子类实现具体的 LLM 调用逻辑
   */
  protected abstract generateResponse(
    messages: AgentMessage[]
  ): Promise<AgentResponse>

  /**
   * 执行工具调用
   * 子类实现具体的工具执行逻辑
   */
  protected abstract executeToolCall(toolCall: ToolCall): Promise<ToolResult>

  // ============================================
  // Session Management
  // ============================================

  /**
   * 创建新会话
   */
  createSession(context: ContextBundle, role?: RoleProfile): AgentSession {
    const session: AgentSession = {
      id: randomUUID(),
      agentId: this.config.id,
      role,
      messages: [],
      state: 'idle',
      context,
      createdAt: new Date(),
      updatedAt: new Date(),
      turnCount: 0,
      metadata: {},
    }

    // 添加系统消息
    const systemPrompt = this.buildSystemPrompt(role)
    session.messages.push({
      role: 'system',
      content: systemPrompt,
      timestamp: new Date(),
    })

    this.session = session
    this.emit('session_started', { sessionId: session.id })

    return session
  }

  /**
   * 获取当前会话
   */
  getSession(): AgentSession | null {
    return this.session
  }

  /**
   * 结束会话
   */
  endSession(): void {
    if (this.session) {
      this.session.state = 'completed'
      this.emit('session_completed', { sessionId: this.session.id })
      this.session = null
    }
  }

  // ============================================
  // Message Processing
  // ============================================

  /**
   * 处理用户消息
   */
  async processMessage(content: string): Promise<AgentResponse> {
    if (!this.session) {
      throw new Error('No active session. Call createSession first.')
    }

    // 检查最大轮数
    if (this.session.turnCount >= this.config.maxTurns) {
      return {
        content: '对话轮数已达上限，请开始新的对话。',
        isComplete: true,
      }
    }

    // 添加用户消息
    this.session.messages.push({
      role: 'user',
      content,
      timestamp: new Date(),
    })
    this.emit('message_received', { content })

    // 更新状态
    this.session.state = 'thinking'
    this.emit('thinking_started', {})

    try {
      // 生成响应
      const response = await this.generateResponse(this.session.messages)
      this.emit('thinking_completed', {})

      // 处理工具调用
      if (response.toolCalls && response.toolCalls.length > 0) {
        await this.processToolCalls(response.toolCalls)
        // 工具调用后重新生成响应
        return this.generateResponse(this.session.messages)
      }

      // 添加助手消息
      this.session.messages.push({
        role: 'assistant',
        content: response.content,
        timestamp: new Date(),
      })

      // 更新轮数和状态
      this.session.turnCount++
      this.session.state = response.isComplete ? 'completed' : 'idle'
      this.session.updatedAt = new Date()

      this.emit('response_generated', { content: response.content })

      return response
    } catch (error) {
      this.session.state = 'error'
      this.emit('session_error', { error })
      throw error
    }
  }

  /**
   * 处理工具调用
   */
  protected async processToolCalls(toolCalls: ToolCall[]): Promise<void> {
    for (const toolCall of toolCalls) {
      this.emit('tool_call_started', { toolCall })

      try {
        const result = await this.executeToolCall(toolCall)

        // 添加工具结果消息
        this.session!.messages.push({
          role: 'tool',
          content: JSON.stringify(result.result),
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          timestamp: new Date(),
        })

        this.emit('tool_call_completed', { toolCall, result })
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error'

        this.session!.messages.push({
          role: 'tool',
          content: JSON.stringify({ error: errorMessage }),
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          timestamp: new Date(),
        })

        this.emit('tool_call_failed', { toolCall, error: errorMessage })
      }
    }
  }

  // ============================================
  // Human-in-the-Loop
  // ============================================

  /**
   * 请求人工输入
   */
  async requestHumanInput(request: {
    type: 'confirmation' | 'choice' | 'text'
    question: string
    options?: Array<{ id: string; label: string }>
  }): Promise<void> {
    if (!this.session) {
      throw new Error('No active session')
    }

    this.session.state = 'waiting_human'
    this.emit('human_input_requested', { request })
  }

  /**
   * 提供人工输入
   */
  async provideHumanInput(input: string): Promise<AgentResponse> {
    if (!this.session || this.session.state !== 'waiting_human') {
      throw new Error('Agent is not waiting for human input')
    }

    this.emit('human_input_received', { input })
    this.session.state = 'idle'

    // 将人工输入作为用户消息处理
    return this.processMessage(input)
  }

  // ============================================
  // System Prompt Building
  // ============================================

  /**
   * 构建系统提示词
   */
  protected buildSystemPrompt(role?: RoleProfile): string {
    if (role) {
      // 使用角色的系统提示词
      let prompt = role.systemPrompt
      prompt = prompt.replace(/\{\{displayName\}\}/g, role.displayName)
      prompt = prompt.replace(/\{\{name\}\}/g, role.name)
      return prompt
    }

    return this.config.systemPrompt
  }

  // ============================================
  // Event System
  // ============================================

  /**
   * 注册事件监听器
   */
  on(eventType: AgentEventType, listener: AgentEventListener): void {
    if (!this.eventListeners.has(eventType)) {
      this.eventListeners.set(eventType, [])
    }
    this.eventListeners.get(eventType)!.push(listener)
  }

  /**
   * 移除事件监听器
   */
  off(eventType: AgentEventType, listener: AgentEventListener): void {
    const listeners = this.eventListeners.get(eventType)
    if (listeners) {
      const index = listeners.indexOf(listener)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  /**
   * 发送事件
   */
  protected emit(
    eventType: AgentEventType,
    data: Record<string, unknown>
  ): void {
    const event: AgentEvent = {
      type: eventType,
      sessionId: this.session?.id || '',
      agentId: this.config.id,
      timestamp: new Date(),
      data,
    }

    const listeners = this.eventListeners.get(eventType)
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(event)
        } catch (error) {
          console.error(`[BaseAgent] Event listener error:`, error)
        }
      }
    }
  }

  // ============================================
  // Utility Methods
  // ============================================

  /**
   * 获取配置
   */
  getConfig(): AgentConfig {
    return this.config
  }

  /**
   * 获取 Agent ID
   */
  getId(): string {
    return this.config.id
  }

  /**
   * 获取状态
   */
  getState(): AgentState {
    return this.session?.state || 'idle'
  }

  /**
   * 检查是否可以处理消息
   */
  canProcessMessage(): boolean {
    const state = this.getState()
    return state === 'idle' && this.session !== null
  }
}
