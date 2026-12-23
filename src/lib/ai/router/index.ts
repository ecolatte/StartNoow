/**
 * Router Layer
 * AI 路由层 - 统一入口
 *
 * 职责:
 * 1. 意图识别和分类
 * 2. 上下文聚合
 * 3. 执行路径分发
 * 4. HITL 检查
 */

// Types
export * from './types'

// Intent Classifier
export {
  classifyIntent,
  classifyIntentFast,
  needsConfirmation,
  canExecuteDirectly,
} from './intent-classifier'

// Context Aggregator
export {
  aggregateContext,
  aggregateContextFast,
  getUserContext,
  getWorkspaceContext,
  resolveMentions,
  preRetrieveRAG,
  getTemporalContext,
  inferPageType,
} from './context-aggregator'

// Tool Dispatcher
export {
  dispatch,
  checkHITLRequired,
  getRoleConfig,
  getSkillConfig,
} from './tool-dispatcher'

// Skill Session Detector
export {
  detectSkillSession,
  getSkillSessionIntent,
  getSessionIntentForSkillId,
  // Phase 5: 恢复/退出意图检测
  detectResumeIntent,
  detectExitIntent,
  findInterruptedSkill,
  buildResumePrompt,
  getSkillDisplayName,
  generatePauseMessage,
  // 🆕 Doc-Assistant 确认机制
  detectDocAssistantConfirmationState,
  type SkillSessionDetection,
  type SkillSessionDetectOptions,
  type InterruptedSkillInfo,
  type SkillConfirmationState,
  type DocAssistantConfirmationResult,
} from './skill-session-detector'

// ============================================
// Main Router Function
// ============================================

import { classifyIntent, classifyIntentFast } from './intent-classifier'
import { aggregateContext, aggregateContextFast } from './context-aggregator'
import { dispatch, checkHITLRequired } from './tool-dispatcher'
import {
  ClassificationResult,
  ContextBundle,
  ExecutionPlan,
  PageContext,
  CONFIDENCE_THRESHOLDS,
} from './types'

/**
 * Router 结果
 */
export interface RouterResult {
  /** 分类结果 */
  classification: ClassificationResult
  /** 上下文包 */
  context: ContextBundle
  /** 执行计划 */
  plan: ExecutionPlan
  /** 路由耗时 (ms) */
  routingTime: number
}

/**
 * Router 选项
 */
export interface RouterOptions {
  /** 是否启用 RAG 预检索 */
  enableRAG?: boolean
  /** RAG 返回数量 */
  ragTopK?: number
  /** 当前 AI 员工类型（用于企业资料库访问控制） */
  agentType?: string
  /** 是否使用快速模式 (跳过数据库查询) */
  fastMode?: boolean
  /** 强制使用的意图 (跳过分类) */
  forceIntent?: {
    l1: ClassificationResult['l1']
    l2: ClassificationResult['l2']
  }
}

/**
 * 主路由函数
 *
 * @param message 用户消息
 * @param userId 用户ID
 * @param workspaceId 工作区ID
 * @param pageContext 页面上下文
 * @param mentions @mention 列表
 * @param options 路由选项
 */
export async function route(
  message: string,
  userId: string,
  workspaceId: string,
  pageContext: Partial<PageContext> = {},
  mentions: Array<{ type: string; id: string; name?: string }> = [],
  options: RouterOptions = {}
): Promise<RouterResult> {
  const startTime = Date.now()

  const {
    enableRAG = true,
    ragTopK = 3,
    agentType,
    fastMode = false,
    forceIntent,
  } = options

  // Step 1: 聚合上下文
  const context = fastMode
    ? aggregateContextFast(userId, workspaceId, pageContext)
    : await aggregateContext(userId, workspaceId, message, pageContext, mentions, {
      enableRAG,
      ragTopK,
      agentType,
    })

  // Step 2: 意图分类
  let classification: ClassificationResult

  if (forceIntent) {
    // 强制使用指定意图
    classification = {
      l1: forceIntent.l1,
      l2: forceIntent.l2,
      confidence: 1.0,
      reasoning: 'Forced intent',
    }
  } else {
    classification = await classifyIntent(message, context)
  }

  // Step 3: 分发执行计划
  const plan = await dispatch(classification, context)

  const routingTime = Date.now() - startTime

  return {
    classification,
    context,
    plan,
    routingTime,
  }
}

/**
 * 快速路由 (仅规则匹配，不调用 LLM)
 */
export async function routeFast(
  message: string,
  userId: string,
  workspaceId: string,
  pageContext: Partial<PageContext> = {},
  mentions: Array<{ type: string; id: string; name?: string }> = [] // 🆕 新增 mentions 参数
): Promise<RouterResult | null> {
  const startTime = Date.now()

  // 快速上下文 - 传递 message 和 mentions 用于 HITL 前的预验证
  const context = aggregateContextFast(userId, workspaceId, pageContext, message, mentions)

  // 快速分类 (仅规则)
  const classification = classifyIntentFast(message)

  if (!classification || classification.confidence < CONFIDENCE_THRESHOLDS.HIGH) {
    return null // 无法快速路由
  }

  // 分发
  const plan = await dispatch(classification, context)

  return {
    classification,
    context,
    plan,
    routingTime: Date.now() - startTime,
  }
}

/**
 * 判断是否需要完整路由
 * 如果快速路由失败，需要完整路由
 */
export function needsFullRouting(message: string): boolean {
  const result = classifyIntentFast(message)
  return !result || result.confidence < CONFIDENCE_THRESHOLDS.HIGH
}
