/**
 * Conversation Summary Generator
 * 对话摘要生成器 - 使用 LLM 生成结构化摘要
 */

import { generateText } from 'ai'
import { z } from 'zod/v4'
import { createModelInstance, getModelExecutionProfile, resolveModelForRole } from '../config'
import { withJsonOutputProfile } from '../json-output'
import {
  ConversationSummary,
  CompressedMessage,
  SummaryGeneratorOptions,
} from './types'

// ============================================
// Schema Definition
// ============================================

/**
 * 对话摘要 Schema
 */
const ConversationSummarySchema = z.object({
  text: z.string().describe('简洁的摘要文本，100-200字'),
  keyTopics: z.array(z.string()).describe('关键话题列表，最多5个'),
  userIntent: z.string().describe('用户的主要意图'),
  resolvedQuestions: z.array(z.string()).describe('已解决的问题列表'),
  openQuestions: z.array(z.string()).describe('仍未解决的问题列表'),
})

// ============================================
// Summary Generator
// ============================================

/**
 * 对话摘要生成器
 */
export class ConversationSummaryGenerator {
  private options: Required<SummaryGeneratorOptions>

  constructor(options?: SummaryGeneratorOptions) {
    this.options = {
      model: options?.model ?? 'router',
      temperature: options?.temperature ?? 0.3,
      maxSummaryLength: options?.maxSummaryLength ?? 300,
    }
  }

  /**
   * 生成对话摘要
   *
   * @param messages - 需要摘要的消息列表
   * @param previousSummary - 之前的摘要（用于增量更新）
   * @returns 生成的摘要
   */
  async generate(
    messages: CompressedMessage[],
    previousSummary?: ConversationSummary
  ): Promise<Omit<ConversationSummary, 'messageRange' | 'generatedAt'>> {
    const prompt = this.buildPrompt(messages, previousSummary)

    try {
      const model = createModelInstance(this.options.model)
      const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
      const modelName = resolveModelForRole(stack, this.options.model)
      const profile = getModelExecutionProfile(modelName, this.options.model, { stack })

      const result = await generateText({
        model,
        prompt: `${prompt}\n\n仅输出合法 JSON 对象，不要使用 Markdown。`,
        temperature: this.options.temperature,
        providerOptions: withJsonOutputProfile(profile),
      })
      const output = ConversationSummarySchema.parse(JSON.parse(result.text))

      return {
        text: this.truncateText(output.text, this.options.maxSummaryLength),
        keyTopics: output.keyTopics.slice(0, 5),
        userIntent: output.userIntent,
        resolvedQuestions: output.resolvedQuestions,
        openQuestions: output.openQuestions,
      }
    } catch (error) {
      console.error('[SummaryGenerator] Failed to generate summary:', error)
      // 返回基于规则的简单摘要作为降级方案
      return this.generateFallbackSummary(messages, previousSummary)
    }
  }

  /**
   * 构建摘要生成提示词
   */
  private buildPrompt(
    messages: CompressedMessage[],
    previousSummary?: ConversationSummary
  ): string {
    let prompt = `请分析以下对话并生成结构化摘要。

## 要求
1. 摘要文本应简洁明了，100-200字
2. 提取最多5个关键话题
3. 识别用户的主要意图
4. 区分已解决和未解决的问题

`

    if (previousSummary) {
      prompt += `## 之前的摘要
${previousSummary.text}

关键话题: ${previousSummary.keyTopics.join(', ')}
用户意图: ${previousSummary.userIntent}
未解决问题: ${previousSummary.openQuestions.join(', ')}

请基于之前的摘要，整合新的对话内容生成更新后的摘要。

`
    }

    prompt += `## 对话内容
`
    for (const msg of messages) {
      const role = msg.role === 'user' ? '用户' : msg.role === 'assistant' ? '助手' : msg.role
      prompt += `[${role}]: ${msg.content}\n`
    }

    prompt += `
请返回 JSON 格式的摘要。`

    return prompt
  }

  /**
   * 截断文本到指定长度
   */
  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength - 3) + '...'
  }

  /**
   * 生成降级摘要（基于规则）
   */
  private generateFallbackSummary(
    messages: CompressedMessage[],
    previousSummary?: ConversationSummary
  ): Omit<ConversationSummary, 'messageRange' | 'generatedAt'> {
    // 提取用户消息
    const userMessages = messages.filter((m) => m.role === 'user')
    const assistantMessages = messages.filter((m) => m.role === 'assistant')

    // 简单提取关键词作为话题
    const keyTopics = this.extractKeywords(
      userMessages.map((m) => m.content).join(' ')
    )

    // 提取问题
    const questions = userMessages
      .filter((m) => m.content.includes('?') || m.content.includes('？'))
      .map((m) => m.content.substring(0, 50))

    // 生成简单摘要
    const summaryParts: string[] = []
    if (previousSummary) {
      summaryParts.push(previousSummary.text)
    }
    if (userMessages.length > 0) {
      summaryParts.push(
        `用户进行了${userMessages.length}次对话，主要讨论了${keyTopics.slice(0, 3).join('、')}等话题。`
      )
    }

    return {
      text: summaryParts.join(' ').substring(0, this.options.maxSummaryLength),
      keyTopics: keyTopics.slice(0, 5),
      userIntent: userMessages[0]?.content.substring(0, 50) || '未知',
      resolvedQuestions: [],
      openQuestions: questions.slice(0, 3),
    }
  }

  /**
   * 提取关键词
   */
  private extractKeywords(text: string): string[] {
    // 简单的关键词提取：移除停用词，提取高频词
    const stopWords = new Set([
      '的',
      '了',
      '是',
      '在',
      '我',
      '有',
      '和',
      '就',
      '不',
      '人',
      '都',
      '一',
      '一个',
      '上',
      '也',
      '很',
      '到',
      '说',
      '要',
      '去',
      '你',
      '会',
      '着',
      '没有',
      '看',
      '好',
      '自己',
      '这',
      '那',
      '什么',
      '怎么',
      '吗',
      '呢',
      '啊',
      '吧',
      '嗯',
      '哦',
      '请',
      '帮',
      '帮我',
      '可以',
      '能',
      '想',
    ])

    // 分词（简单按空格和标点分割）
    const words = text
      .split(/[\s,，。！？!?、；;：:""''()（）\[\]【】]+/)
      .filter((w) => w.length >= 2 && !stopWords.has(w))

    // 统计词频
    const wordCount = new Map<string, number>()
    for (const word of words) {
      wordCount.set(word, (wordCount.get(word) || 0) + 1)
    }

    // 按频率排序
    return Array.from(wordCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([word]) => word)
  }
}

// ============================================
// Singleton Instance
// ============================================

let summaryGeneratorInstance: ConversationSummaryGenerator | null = null

/**
 * 获取摘要生成器实例
 */
export function getSummaryGenerator(
  options?: SummaryGeneratorOptions
): ConversationSummaryGenerator {
  if (!summaryGeneratorInstance) {
    summaryGeneratorInstance = new ConversationSummaryGenerator(options)
  }
  return summaryGeneratorInstance
}

/**
 * 重置摘要生成器（主要用于测试）
 */
export function resetSummaryGenerator(): void {
  summaryGeneratorInstance = null
}
