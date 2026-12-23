/**
 * Context Window Optimizer
 * 上下文窗口优化器 - 在有限 token 内最大化上下文价值
 */

import {
  EnhancedContextBundle,
  CompressedMessage,
  OptimizedContext,
  WindowOptimizerOptions,
} from './types'
import { getMessageCompressor } from './message-compressor'

// ============================================
// Default Configuration
// ============================================

const DEFAULT_MAX_TOKENS = 4000
const DEFAULT_SYSTEM_PROMPT_BUDGET = 500
const DEFAULT_CONTEXT_INJECTION_BUDGET = 800
const DEFAULT_PRESERVE_RECENT_MESSAGES = 5

// ============================================
// Window Optimizer
// ============================================

/**
 * 上下文窗口优化器
 */
export class ContextWindowOptimizer {
  private options: Required<WindowOptimizerOptions>
  private compressor = getMessageCompressor()

  constructor(options?: WindowOptimizerOptions) {
    this.options = {
      maxTokens: options?.maxTokens ?? DEFAULT_MAX_TOKENS,
      systemPromptBudget: options?.systemPromptBudget ?? DEFAULT_SYSTEM_PROMPT_BUDGET,
      contextInjectionBudget:
        options?.contextInjectionBudget ?? DEFAULT_CONTEXT_INJECTION_BUDGET,
      preserveRecentMessages:
        options?.preserveRecentMessages ?? DEFAULT_PRESERVE_RECENT_MESSAGES,
    }
  }

  /**
   * 优化上下文以适应 token 限制
   *
   * @param context - 增强的上下文包
   * @param roleSystemPrompt - 角色系统提示词（可选）
   * @returns 优化后的上下文
   */
  optimize(
    context: EnhancedContextBundle,
    roleSystemPrompt?: string
  ): OptimizedContext {
    let usedTokens = 0

    // 1. 构建系统提示词
    const systemPrompt = this.buildSystemPrompt(
      context,
      roleSystemPrompt,
      this.options.systemPromptBudget
    )
    usedTokens += this.estimateTokens(systemPrompt)

    // 2. 构建注入上下文
    const remainingBudget = this.options.maxTokens - usedTokens
    const contextBudget = Math.min(
      this.options.contextInjectionBudget,
      remainingBudget - 1000 // 保留至少 1000 tokens 给消息
    )
    const injectedContext = this.buildInjectedContext(context, contextBudget)
    usedTokens += this.estimateTokens(injectedContext)

    // 3. 选择消息
    const messageBudget = this.options.maxTokens - usedTokens
    const messages = this.selectMessages(context, messageBudget)
    usedTokens += this.compressor.estimateTotalTokens(messages)

    return {
      systemPrompt,
      messages,
      injectedContext,
      estimatedTokens: usedTokens,
    }
  }

  /**
   * 构建系统提示词
   */
  private buildSystemPrompt(
    context: EnhancedContextBundle,
    roleSystemPrompt?: string,
    budget: number = this.options.systemPromptBudget
  ): string {
    const parts: string[] = []

    // 角色系统提示词
    if (roleSystemPrompt) {
      parts.push(roleSystemPrompt)
    }

    // 用户画像
    if (context.static.profile) {
      const profile = context.static.profile
      const profileParts: string[] = []

      if (profile.communicationStyle) {
        profileParts.push(`沟通风格: ${profile.communicationStyle}`)
      }
      if (profile.preferredPriority) {
        profileParts.push(`优先级偏好: ${profile.preferredPriority}`)
      }
      if (profile.industry) {
        profileParts.push(`行业: ${profile.industry}`)
      }

      if (profileParts.length > 0) {
        parts.push(`\n## 用户偏好\n${profileParts.join('\n')}`)
      }
    }

    // 工作区自定义提示词
    if (context.static.workspace.agentSettings?.customPrompt) {
      parts.push(
        `\n## 工作区设置\n${context.static.workspace.agentSettings.customPrompt}`
      )
    }

    const result = parts.join('\n')
    return this.truncateToTokens(result, budget)
  }

  /**
   * 构建注入上下文
   */
  private buildInjectedContext(
    context: EnhancedContextBundle,
    budget: number
  ): string {
    const parts: string[] = []
    let usedTokens = 0

    // 1. 对话摘要（高优先级）
    if (context.conversation.summary) {
      const summaryText = `## 对话摘要\n${context.conversation.summary.text}`
      const tokens = this.estimateTokens(summaryText)
      if (usedTokens + tokens <= budget) {
        parts.push(summaryText)
        usedTokens += tokens

        // 添加未解决问题
        if (context.conversation.summary.openQuestions.length > 0) {
          const questionsText = `\n待解决: ${context.conversation.summary.openQuestions.join(', ')}`
          const qTokens = this.estimateTokens(questionsText)
          if (usedTokens + qTokens <= budget) {
            parts.push(questionsText)
            usedTokens += qTokens
          }
        }
      }
    }

    // 2. 关键实体（中优先级）
    const topEntities = context.conversation.keyEntities
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, 5)

    if (topEntities.length > 0) {
      const entityLines = topEntities.map(
        (e) => `- ${e.name} (${e.type}): ${e.context.substring(0, 50)}...`
      )
      const entityText = `\n## 关键实体\n${entityLines.join('\n')}`
      const tokens = this.estimateTokens(entityText)
      if (usedTokens + tokens <= budget) {
        parts.push(entityText)
        usedTokens += tokens
      }
    }

    // 3. 待处理动作（中优先级）
    const pendingActions = context.conversation.pendingActions.filter(
      (a) => !a.expiresAt || a.expiresAt > new Date()
    )

    if (pendingActions.length > 0) {
      const actionLines = pendingActions.map((a) => `- ${a.description}`)
      const actionText = `\n## 待处理\n${actionLines.join('\n')}`
      const tokens = this.estimateTokens(actionText)
      if (usedTokens + tokens <= budget) {
        parts.push(actionText)
        usedTokens += tokens
      }
    }

    // 4. RAG 结果（低优先级）
    if (context.dynamic.ragResults?.chunks.length) {
      const ragChunks = context.dynamic.ragResults.chunks.slice(0, 3)
      const ragLines = ragChunks.map(
        (c) => `[${c.source.title}]: ${c.content.substring(0, 100)}...`
      )
      const ragText = `\n## 相关信息\n${ragLines.join('\n')}`
      const tokens = this.estimateTokens(ragText)
      if (usedTokens + tokens <= budget) {
        parts.push(ragText)
        usedTokens += tokens
      }
    }

    // 5. 页面上下文（低优先级）
    if (context.dynamic.page.activeEntity) {
      const entity = context.dynamic.page.activeEntity
      const pageText = `\n## 当前页面\n正在查看: ${entity.type} - ${entity.id}`
      const tokens = this.estimateTokens(pageText)
      if (usedTokens + tokens <= budget) {
        parts.push(pageText)
      }
    }

    return parts.join('\n')
  }

  /**
   * 选择消息
   */
  private selectMessages(
    context: EnhancedContextBundle,
    budget: number
  ): CompressedMessage[] {
    const messages = context.conversation.messages
    const selected: CompressedMessage[] = []
    let usedTokens = 0

    // 从最新消息开始选择
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i]
      const tokens = this.compressor.estimateTokens(msg)

      // 最近的消息优先保留
      const isRecent = messages.length - i <= this.options.preserveRecentMessages

      if (usedTokens + tokens <= budget) {
        selected.unshift(msg)
        usedTokens += tokens
      } else if (isRecent || msg.importance === 'high') {
        // 高重要性消息强制包含，可能需要压缩其他消息
        const compressed = this.compressToFit(msg, budget - usedTokens)
        if (compressed) {
          selected.unshift(compressed)
          usedTokens += this.compressor.estimateTokens(compressed)
        }
      }
    }

    return selected
  }

  /**
   * 压缩消息以适应预算
   */
  private compressToFit(
    message: CompressedMessage,
    budget: number
  ): CompressedMessage | null {
    if (budget <= 0) return null

    const targetLength = Math.max(50, budget * 4) // 粗略估算
    const compressed: CompressedMessage = {
      ...message,
      content: this.compressor.compress(message.content, targetLength),
      compressed: true,
      originalLength: message.content.length,
    }

    return compressed
  }

  /**
   * 估算文本的 token 数
   */
  private estimateTokens(text: string): number {
    // 粗略估算：中文约 1.5 字符/token，英文约 4 字符/token
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length
    const otherChars = text.length - chineseChars
    return Math.ceil(chineseChars / 1.5 + otherChars / 4)
  }

  /**
   * 截断文本到指定 token 数
   */
  private truncateToTokens(text: string, maxTokens: number): string {
    const currentTokens = this.estimateTokens(text)
    if (currentTokens <= maxTokens) return text

    // 粗略计算需要保留的字符数
    const ratio = maxTokens / currentTokens
    const targetLength = Math.floor(text.length * ratio * 0.9) // 留一些余量
    return text.substring(0, targetLength) + '...'
  }

  /**
   * 获取优化统计信息
   */
  getOptimizationStats(
    original: EnhancedContextBundle,
    optimized: OptimizedContext
  ): {
    originalTokens: number
    optimizedTokens: number
    compressionRatio: number
    messagesKept: number
    messagesTotal: number
  } {
    const originalTokens =
      this.compressor.estimateTotalTokens(original.conversation.messages) +
      this.estimateTokens(original.conversation.summary?.text || '')

    return {
      originalTokens,
      optimizedTokens: optimized.estimatedTokens,
      compressionRatio:
        originalTokens > 0
          ? (originalTokens - optimized.estimatedTokens) / originalTokens
          : 0,
      messagesKept: optimized.messages.length,
      messagesTotal: original.conversation.messages.length,
    }
  }
}

// ============================================
// Singleton Instance
// ============================================

let windowOptimizerInstance: ContextWindowOptimizer | null = null

/**
 * 获取窗口优化器实例
 */
export function getWindowOptimizer(
  options?: WindowOptimizerOptions
): ContextWindowOptimizer {
  if (!windowOptimizerInstance) {
    windowOptimizerInstance = new ContextWindowOptimizer(options)
  }
  return windowOptimizerInstance
}

/**
 * 重置窗口优化器（主要用于测试）
 */
export function resetWindowOptimizer(): void {
  windowOptimizerInstance = null
}
