/**
 * Router Layer Type Definitions
 * AI 路由层核心类型定义
 */

import { z } from 'zod/v4'

// ============================================
// Intent Classification Types
// ============================================

/**
 * L1 粗分类 - 决定执行路径
 */
export type IntentL1 =
  | 'atomic_action'       // 原子操作 → 直接执行工具
  | 'skill_execution'     // 技能执行 → 触发技能流程
  | 'expert_consultation' // 专家咨询 → 启动Sub-Agent
  | 'knowledge_query'     // 知识查询 → RAG检索
  | 'casual_chat'         // 闲聊 → 直接对话

/**
 * L2 细分类 - 决定具体工具/技能/角色
 */
export type IntentL2AtomicAction =
  | 'create_task'
  | 'create_project'
  | 'create_document'
  | 'undo_action'
  | 'navigate'
  | 'query_data'
  | 'update_entity'
  | 'delete_entity'

export type IntentL2SkillExecution =
  | 'project_planning'
  | 'document_to_project'  // 从文档生成项目
  | 'document_writing'
  | 'document_editing'
  | 'document_polishing'
  | 'cycle_planning'
  | 'deep_research'
  | 'contract_review'
  | 'daily_scheduling'

export type IntentL2ExpertConsultation =
  | 'project_management'
  | 'operations_strategy'
  | 'legal_advisory'
  | 'tech_consulting'

export type IntentL2KnowledgeQuery =
  | 'document_search'
  | 'project_search'
  | 'general_qa'

export type IntentL2CasualChat =
  | 'greeting'
  | 'feedback'
  | 'help'
  | 'identity'
  | 'general'

export type IntentL2 =
  | IntentL2AtomicAction
  | IntentL2SkillExecution
  | IntentL2ExpertConsultation
  | IntentL2KnowledgeQuery
  | IntentL2CasualChat

/**
 * 意图分类结果
 */
export interface ClassificationResult {
  /** L1 粗分类 */
  l1: IntentL1
  /** L2 细分类 */
  l2: IntentL2
  /** 置信度 (0-1) */
  confidence: number
  /** 建议的专家角色ID */
  suggestedRole?: string
  /** 建议的技能ID */
  suggestedSkill?: string
  /** 建议的工具列表 */
  suggestedTools?: string[]
  /** 分类推理过程 */
  reasoning?: string
}

/**
 * 置信度阈值配置
 */
/**
 * 置信度阈值配置
 * Re-exported from config for convenience
 */
export { CONFIDENCE_THRESHOLDS } from '../config'

// ============================================
// Context Bundle Types
// ============================================

/**
 * 页面类型
 */
export type PageType =
  | 'dashboard'
  | 'project_list'
  | 'project_detail'
  | 'task_detail'
  | 'document'
  | 'enterprise-library'
  | 'settings'
  | 'clients'
  | 'notifications'
  | 'unknown'

/**
 * 用户上下文
 */
export interface UserContext {
  id: string
  name: string
  email?: string
  /** 用户职位/角色 */
  role?: string
  /** 用户画像 (来自 Intelligence Layer) */
  profile?: UserProfile
  /** 最近操作 */
  recentActions?: UserAction[]
}

/**
 * 用户画像 (简化版，详细版在 Intelligence Layer)
 */
export interface UserProfile {
  communicationStyle?: 'concise' | 'detailed' | 'technical'
  preferredPriority?: string
  workingHoursStart?: string
  workingHoursEnd?: string
  timezone?: string
  industry?: string
}

/**
 * 用户操作记录
 */
export interface UserAction {
  type: string
  entityType?: string
  entityId?: string
  timestamp: Date
}

/**
 * 工作区上下文
 */
export interface WorkspaceContext {
  id: string
  name: string
  agentSettings?: {
    defaultProvider?: string
    enabledSkills?: string[]
    customPrompt?: string
  }
}

/**
 * 页面上下文
 */
export interface PageContext {
  /** 当前路径 */
  path: string
  /** 页面类型 */
  type: PageType
  /** 路由参数 */
  params: Record<string, string>
  /** 当前聚焦的实体 */
  activeEntity?: {
    type: 'project' | 'task' | 'document' | 'client'
    id: string
    data: Record<string, unknown>
  }
}

/**
 * @mention 实体
 */
export interface MentionEntity {
  type: 'project' | 'task' | 'document' | 'user' | 'member' | 'agent' | 'client'
  id: string
  name: string
  data?: Record<string, unknown>
}

/**
 * RAG 检索结果块
 */
export interface RetrievalChunk {
  content: string
  source: {
    type: 'document' | 'project' | 'task' | 'knowledge_file'
    id: string
    title: string
    url?: string
  }
  score: number
  metadata?: Record<string, unknown>
}

/**
 * 时间上下文
 */
export interface TemporalContext {
  now: Date
  timezone: string
  isWorkingHours: boolean
}

/**
 * 完整的上下文包
 */
export interface ContextBundle {
  /** 用户信息 */
  user: UserContext
  /** 工作区信息 */
  workspace: WorkspaceContext
  /** 页面上下文 */
  page: PageContext
  /** @mention 实体 */
  mentions: MentionEntity[]
  /** RAG 预检索结果 */
  ragResults?: {
    chunks: RetrievalChunk[]
    searchQuery: string
  }
  /** 对话历史摘要 */
  conversationSummary?: string
  /** 时间上下文 */
  temporal: TemporalContext
  /** 🆕 Skill 恢复上下文 (Phase 5) */
  skillResumeContext?: string
  /** 🆕 用户原始消息 (用于 HITL 前的预验证) */
  rawMessage?: string
}

// ============================================
// Execution Plan Types
// ============================================

/**
 * 执行计划类型
 */
export type ExecutionPlanType =
  | 'atomic'      // 原子工具执行
  | 'skill'       // 技能执行
  | 'sub_agent'   // Sub-Agent 执行
  | 'hybrid'      // 混合执行
  | 'complex'     // 复杂任务（需要 Planner 规划）
  | 'chat'        // 自由对话
  | 'hitl'        // Human-in-the-Loop

/**
 * 原子执行步骤
 */
export interface AtomicStep {
  tool: string
  params: Record<string, unknown>
  order: number
}

/**
 * 技能执行配置
 */
export interface SkillExecutionConfig {
  id: string
  params: Record<string, unknown>
  mode: 'agent' | 'instruction'
  tools?: string[]
}

/**
 * Sub-Agent 执行配置
 */
export interface SubAgentExecutionConfig {
  roleId: string
  initialPrompt: string
  tools: string[]
}

/**
 * 模型配置
 */
export interface ModelConfig {
  provider: string
  role: 'router' | 'reasoning' | 'vision'
  temperature: number
  maxTokens?: number
}

/**
 * 上下文注入配置
 */
export interface ContextInjectionConfig {
  includeUserProfile?: boolean
  includePageContext?: boolean
  includeRAG?: boolean
  ragTopK?: number
}

/**
 * HITL 步骤配置
 */
export interface HITLStepConfig {
  reason: HITLTriggerReason
  askHuman: AskHumanParams
  onConfirm: ExecutionPlan
  onCancel: { type: 'chat'; message: string }
}

/**
 * HITL 触发原因
 */
export type HITLTriggerReason =
  | 'low_confidence'
  | 'high_risk'
  | 'missing_params'
  | 'multiple_matches'
  | 'clarification_needed'

/**
 * HITL 触发来源
 */
export type HITLTriggerSource =
  | 'router_low_confidence'
  | 'router_high_risk'
  | 'router_missing_params'
  | 'tool_confirmation'
  | 'tool_choice'
  | 'agent_clarification'

/**
 * Ask Human 参数
 */
export interface AskHumanParams {
  type: 'confirmation' | 'choice' | 'text' | 'multi_choice'
  question: string
  options?: Array<{
    id: string
    label: string
    description?: string
  }>
  riskLevel: 'low' | 'medium' | 'high'
  context?: string
  defaultValue?: string
  timeoutSeconds?: number
  /** 自定义确认按钮文字，默认为"确认" */
  confirmLabel?: string
  /** 自定义取消按钮文字，默认为"取消" */
  cancelLabel?: string
  /** 需要用户确认的业务对象，用于前端展示对象卡片 */
  subject?: {
    kind: 'task'
    task: {
      taskId: string
      title: string
      projectId?: string | null
      startTime?: string | Date | null
      endTime?: string | Date | null
      dueDate?: string | Date | null
      assigneeName?: string | null
      assigneeNames?: string[] | null
      projectName?: string | null
      projectColor?: string | null
    }
  }
}

/**
 * 执行计划
 */
export interface ExecutionPlan {
  type: ExecutionPlanType

  /** 原子执行步骤 */
  atomicSteps?: AtomicStep[]

  /** 技能执行配置 */
  skill?: SkillExecutionConfig

  /** Sub-Agent 执行配置 */
  subAgent?: SubAgentExecutionConfig

  /** HITL 步骤配置 */
  hitlStep?: HITLStepConfig

  /** 模型配置 */
  modelConfig: ModelConfig

  /** 上下文注入配置 */
  contextInjection: ContextInjectionConfig

  /** 聊天消息 (用于 chat 类型) */
  chatMessage?: string
}

// ============================================
// HITL Check Types
// ============================================

/**
 * HITL 检查结果
 */
export interface HITLCheck {
  required: boolean
  reason?: HITLTriggerReason
  askHumanParams?: AskHumanParams
  nextPlan?: ExecutionPlan
}

// ============================================
// Fallback Strategy Types
// ============================================

/**
 * Fallback 策略配置
 */
export interface FallbackStrategy {
  /** 低置信度时的处理 */
  onLowConfidence: 'ask_user' | 'use_main_agent' | 'retry_with_context'
  /** 分类失败时的处理 */
  onClassificationError: 'fallback_to_chat' | 'ask_clarification'
  /** 工具执行失败时的处理 */
  onToolError: 'retry' | 'suggest_alternative' | 'report_error'
}

// ============================================
// Zod Schemas for Validation
// ============================================

/**
 * 分类结果 Schema (用于 LLM 输出验证)
 */
export const ClassificationResultSchema = z.object({
  l1: z.enum([
    'atomic_action',
    'skill_execution',
    'expert_consultation',
    'knowledge_query',
    'casual_chat',
  ]),
  l2: z.string(),
  confidence: z.number().min(0).max(1),
  suggestedRole: z.string().nullish(),  // 允许 null 或 undefined
  suggestedSkill: z.string().nullish(), // 允许 null 或 undefined
  suggestedTools: z.array(z.string()).nullish(),
  reasoning: z.string().nullish(),
})

/**
 * Ask Human 参数 Schema
 */
export const AskHumanParamsSchema = z.object({
  type: z.enum(['confirmation', 'choice', 'text', 'multi_choice']),
  question: z.string(),
  options: z.array(z.object({
    id: z.string(),
    label: z.string(),
    description: z.string().optional(),
  })).optional(),
  riskLevel: z.enum(['low', 'medium', 'high']).default('low'),
  context: z.string().optional(),
  defaultValue: z.string().optional(),
  timeoutSeconds: z.number().optional(),
  confirmLabel: z.string().optional(),
  cancelLabel: z.string().optional(),
})
