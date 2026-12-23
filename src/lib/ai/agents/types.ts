/**
 * Agent Types
 * 智能体类型定义
 */

import { RoleProfile } from '../roles/types'
import { ContextBundle, ExecutionPlan } from '../router/types'

// ============================================
// Message Types
// ============================================

/**
 * 消息角色
 */
export type MessageRole = 'system' | 'user' | 'assistant' | 'tool'

/**
 * 消息内容
 */
export interface AgentMessage {
  role: MessageRole
  content: string
  toolCallId?: string
  toolName?: string
  toolCalls?: ToolCall[]
  timestamp: Date
}

/**
 * 工具调用
 */
export interface ToolCall {
  id: string
  name: string
  arguments: Record<string, unknown>
}

/**
 * 工具结果
 */
export interface ToolResult {
  callId: string
  name: string
  result: unknown
  error?: string
}

// ============================================
// Agent State Types
// ============================================

/**
 * Agent 状态
 */
export type AgentState =
  | 'idle'           // 空闲
  | 'thinking'       // 思考中
  | 'executing'      // 执行中
  | 'waiting_human'  // 等待人工输入
  | 'completed'      // 已完成
  | 'error'          // 错误

/**
 * Agent 会话
 */
export interface AgentSession {
  /** 会话 ID */
  id: string
  /** Agent ID */
  agentId: string
  /** 角色配置 */
  role?: RoleProfile
  /** 消息历史 */
  messages: AgentMessage[]
  /** 当前状态 */
  state: AgentState
  /** 上下文 */
  context: ContextBundle
  /** 执行计划 */
  plan?: ExecutionPlan
  /** 创建时间 */
  createdAt: Date
  /** 更新时间 */
  updatedAt: Date
  /** 轮数计数 */
  turnCount: number
  /** 元数据 */
  metadata: Record<string, unknown>
}

// ============================================
// Agent Configuration Types
// ============================================

/**
 * Agent 配置
 */
export interface AgentConfig {
  /** Agent ID */
  id: string
  /** 名称 */
  name: string
  /** 描述 */
  description?: string
  /** 模型配置 */
  model: {
    provider: string
    modelId: string
    temperature: number
    maxTokens?: number
  }
  /** 系统提示词 */
  systemPrompt: string
  /** 可用工具 */
  tools: string[]
  /** 最大轮数 */
  maxTurns: number
  /** 角色配置 */
  role?: RoleProfile
}

// ============================================
// Agent Response Types
// ============================================

/**
 * Agent 响应
 */
export interface AgentResponse {
  /** 响应文本 */
  content: string
  /** 工具调用 */
  toolCalls?: ToolCall[]
  /** 是否需要人工介入 */
  needsHumanInput?: boolean
  /** 人工介入请求 */
  humanInputRequest?: {
    type: 'confirmation' | 'choice' | 'text'
    question: string
    options?: Array<{ id: string; label: string }>
  }
  /** 是否完成 */
  isComplete: boolean
  /** 元数据 */
  metadata?: Record<string, unknown>
}

// ============================================
// Agent Events Types
// ============================================

/**
 * Agent 事件类型
 */
export type AgentEventType =
  | 'session_started'
  | 'message_received'
  | 'thinking_started'
  | 'thinking_completed'
  | 'tool_call_started'
  | 'tool_call_completed'
  | 'tool_call_failed'
  | 'response_generated'
  | 'human_input_requested'
  | 'human_input_received'
  | 'session_completed'
  | 'session_error'

/**
 * Agent 事件
 */
export interface AgentEvent {
  type: AgentEventType
  sessionId: string
  agentId: string
  timestamp: Date
  data?: Record<string, unknown>
}

/**
 * Agent 事件监听器
 */
export type AgentEventListener = (event: AgentEvent) => void

// ============================================
// Sub-Agent Types
// ============================================

/**
 * Sub-Agent 创建参数
 */
export interface SubAgentCreateParams {
  /** 角色 ID */
  roleId: string
  /** 初始上下文 */
  context: ContextBundle
  /** 初始消息 */
  initialMessage?: string
  /** 父 Agent ID */
  parentAgentId?: string
}

/**
 * Sub-Agent 实例
 */
export interface SubAgentInstance {
  /** 实例 ID */
  id: string
  /** 角色配置 */
  role: RoleProfile
  /** 会话 */
  session: AgentSession
  /** 创建时间 */
  createdAt: Date
  /** 是否活跃 */
  isActive: boolean
}
