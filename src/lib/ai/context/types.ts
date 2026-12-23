/**
 * Context Manager Types
 * 上下文管理器类型定义
 */

import {
  UserContext,
  WorkspaceContext,
  PageContext,
  MentionEntity,
  RetrievalChunk,
  TemporalContext,
  UserProfile,
  ClassificationResult,
} from '../router/types'

// ============================================
// Enhanced Context Types
// ============================================

/**
 * 静态上下文 (会话级别不变)
 */
export interface StaticContext {
  user: UserContext
  workspace: WorkspaceContext
  profile: UserProfile | null
}

/**
 * RAG 检索结果
 */
export interface RAGResults {
  chunks: RetrievalChunk[]
  searchQuery: string
}

/**
 * 轮次状态
 */
export interface TurnState {
  /** 轮次编号 */
  turnNumber: number
  /** 是否为首轮 */
  isFirstTurn: boolean
  /** 上一轮的意图分类结果 */
  previousIntent?: ClassificationResult
  /** 是否检测到话题切换 */
  contextSwitchDetected: boolean
  /** 是否需要澄清 */
  clarificationNeeded: boolean
}

/**
 * 动态上下文 (每轮可变)
 */
export interface DynamicContext {
  page: PageContext
  mentions: MentionEntity[]
  ragResults?: RAGResults
  temporal: TemporalContext
  turnState?: TurnState
}

// ============================================
// Conversation Context Types
// ============================================

/**
 * 对话摘要
 */
export interface ConversationSummary {
  /** 摘要文本 */
  text: string
  /** 关键话题 */
  keyTopics: string[]
  /** 用户主要意图 */
  userIntent: string
  /** 已解决的问题 */
  resolvedQuestions: string[]
  /** 未解决的问题 */
  openQuestions: string[]
  /** 摘要覆盖的消息范围 [start, end) */
  messageRange: [number, number]
  /** 生成时间 */
  generatedAt: Date
}

/**
 * 关键实体
 */
export interface KeyEntity {
  /** 实体类型 */
  type: 'project' | 'task' | 'document' | 'user' | 'concept'
  /** 实体ID */
  id: string
  /** 实体名称 */
  name: string
  /** 首次提及的消息索引 */
  firstMentionedAt: number
  /** 最后提及的消息索引 */
  lastMentionedAt: number
  /** 相关性分数 (0-1) */
  relevanceScore: number
  /** 实体上下文描述 */
  context: string
}

/**
 * 待处理动作
 */
export interface PendingAction {
  /** 动作ID */
  id: string
  /** 动作类型 */
  type: 'confirmation' | 'follow_up' | 'reminder'
  /** 动作描述 */
  description: string
  /** 创建时间 */
  createdAt: Date
  /** 过期时间 */
  expiresAt?: Date
  /** 关联实体ID */
  relatedEntityId?: string
}

/**
 * 消息重要性级别
 */
export type MessageImportance = 'high' | 'medium' | 'low'

/**
 * 工具调用摘要
 */
export interface ToolCallSummary {
  /** 工具名称 */
  name: string
  /** 是否成功 */
  success: boolean
  /** 简短结果描述 */
  resultSummary?: string
}

/**
 * 压缩消息格式
 */
export interface CompressedMessage {
  /** 消息角色 */
  role: 'user' | 'assistant' | 'system' | 'tool'
  /** 消息内容 */
  content: string
  /** 时间戳 */
  timestamp: Date
  /** 重要性标记 */
  importance: MessageImportance
  /** 是否已压缩 */
  compressed: boolean
  /** 原始长度 (压缩前) */
  originalLength?: number
  /** 工具调用摘要 */
  toolCalls?: ToolCallSummary[]
  /** 工具调用ID (用于tool角色消息) */
  toolCallId?: string
}

/**
 * 对话上下文 (累积演化)
 */
export interface ConversationContext {
  /** 会话ID */
  sessionId: string
  /** 压缩后的消息列表 */
  messages: CompressedMessage[]
  /** 对话摘要 */
  summary?: ConversationSummary
  /** 关键实体追踪 */
  keyEntities: KeyEntity[]
  /** 待处理动作 */
  pendingActions: PendingAction[]
}

// ============================================
// Context Metadata Types
// ============================================

/**
 * 上下文来源
 */
export type ContextSource = 'main_agent' | 'sub_agent'

/**
 * 上下文元数据
 */
export interface ContextMeta {
  /** 上下文版本号 */
  version: number
  /** 最后更新时间 */
  lastUpdated: Date
  /** 上下文来源 */
  source: ContextSource
  /** 父上下文ID (用于跨Agent追踪) */
  parentContextId?: string
}

// ============================================
// Enhanced Context Bundle
// ============================================

/**
 * 增强的上下文包
 */
export interface EnhancedContextBundle {
  /** 静态上下文 (会话级别不变) */
  static: StaticContext
  /** 动态上下文 (每轮可变) */
  dynamic: DynamicContext
  /** 对话上下文 (累积演化) */
  conversation: ConversationContext
  /** 元数据 */
  meta: ContextMeta
}

// ============================================
// Context Manager Options
// ============================================

/**
 * 上下文管理器配置
 */
export interface ContextManagerOptions {
  /** 静态上下文缓存最大数量 */
  staticCacheMax?: number
  /** 静态上下文缓存TTL (毫秒) */
  staticCacheTTL?: number
  /** 消息压缩阈值 (token数) */
  compressionThreshold?: number
  /** 摘要生成间隔 (消息数) */
  summaryInterval?: number
  /** 最大保留消息数 */
  maxMessages?: number
  /** 实体相关性衰减因子 */
  entityDecayFactor?: number
  /** 实体移除阈值 */
  entityRemovalThreshold?: number
}

/**
 * 获取上下文选项
 */
export interface GetContextOptions {
  /** 页面上下文 */
  pageContext?: Partial<PageContext>
  /** 是否启用RAG */
  enableRAG?: boolean
  /** RAG返回数量 */
  ragTopK?: number
  /** 当前 AI 员工类型（用于企业资料库访问控制） */
  agentType?: string
}

/**
 * 添加消息选项
 */
export interface AddMessageOptions {
  /** 强制重要性级别 */
  forceImportance?: MessageImportance
  /** 跳过实体提取 */
  skipEntityExtraction?: boolean
  /** 跳过压缩检查 */
  skipCompressionCheck?: boolean
}

// ============================================
// Window Optimizer Types
// ============================================

/**
 * 优化后的上下文
 */
export interface OptimizedContext {
  /** 系统提示词 */
  systemPrompt: string
  /** 选中的消息 */
  messages: CompressedMessage[]
  /** 注入的上下文信息 */
  injectedContext: string
  /** 使用的token数估算 */
  estimatedTokens: number
}

/**
 * 窗口优化器配置
 */
export interface WindowOptimizerOptions {
  /** 最大token数 */
  maxTokens?: number
  /** 系统提示词预算 */
  systemPromptBudget?: number
  /** 上下文注入预算 */
  contextInjectionBudget?: number
  /** 保留最近N条消息不压缩 */
  preserveRecentMessages?: number
}

// ============================================
// Summary Generator Types
// ============================================

/**
 * 摘要生成器配置
 */
export interface SummaryGeneratorOptions {
  /** 使用的模型 */
  model?: 'router' | 'reasoning'
  /** 温度参数 */
  temperature?: number
  /** 最大摘要长度 (字符) */
  maxSummaryLength?: number
}

// ============================================
// Entity Tracker Types
// ============================================

/**
 * 提取的实体
 */
export interface ExtractedEntity {
  type: KeyEntity['type']
  id: string
  name: string
  context: string
  confidence: number
}

/**
 * 实体追踪器配置
 */
export interface EntityTrackerOptions {
  /** 衰减因子 (0-1) */
  decayFactor?: number
  /** 移除阈值 */
  removalThreshold?: number
  /** 最大追踪实体数 */
  maxEntities?: number
}
