/**
 * Message Compressor
 * 消息压缩器 - 评估消息重要性并压缩低重要性消息
 */

import {
  CompressedMessage,
  MessageImportance,
  ToolCallSummary,
} from './types'
import { AgentMessage, ToolCall } from '../agents/types'

// ============================================
// Importance Patterns
// ============================================

/**
 * 高重要性模式
 */
const HIGH_IMPORTANCE_PATTERNS = [
  // 决策和确认
  /确认|同意|取消|删除|创建|新建|添加|修改|更新|保存/,
  // 关键操作
  /完成|开始|结束|提交|发布|部署/,
  // 重要信息
  /密码|账号|金额|预算|截止|deadline/i,
]

/**
 * 中等重要性模式
 */
const MEDIUM_IMPORTANCE_PATTERNS = [
  // 问题
  /\?|？/,
  // 请求
  /请|帮我|帮忙|需要|想要|希望/,
  // 查询
  /查看|查询|搜索|找|看看/,
]

/**
 * 低重要性模式
 */
const LOW_IMPORTANCE_PATTERNS = [
  // 问候
  /^(你好|hi|hello|hey|嗨|早上好|下午好|晚上好)/i,
  // 简单确认
  /^(好的|ok|好|嗯|是的|对|没问题|可以|行|明白|了解|收到)$/i,
  // 感谢
  /^(谢谢|感谢|thanks|thank you)/i,
]

// ============================================
// Message Compressor
// ============================================

/**
 * 消息压缩器
 */
export class MessageCompressor {
  /**
   * 评估消息重要性
   *
   * @param message - 消息内容
   * @param hasToolCalls - 是否包含工具调用
   * @returns 重要性级别
   */
  evaluateImportance(
    message: string,
    hasToolCalls: boolean = false
  ): MessageImportance {
    // 包含工具调用的消息始终为高重要性
    if (hasToolCalls) {
      return 'high'
    }

    // 检查高重要性模式
    if (HIGH_IMPORTANCE_PATTERNS.some((p) => p.test(message))) {
      return 'high'
    }

    // 检查低重要性模式
    if (LOW_IMPORTANCE_PATTERNS.some((p) => p.test(message))) {
      return 'low'
    }

    // 检查中等重要性模式
    if (MEDIUM_IMPORTANCE_PATTERNS.some((p) => p.test(message))) {
      return 'medium'
    }

    // 根据消息长度判断
    if (message.length < 20) {
      return 'low'
    }

    // 默认为中等重要性
    return 'medium'
  }

  /**
   * 压缩单条消息
   *
   * @param content - 消息内容
   * @param maxLength - 最大长度
   * @returns 压缩后的内容
   */
  compress(content: string, maxLength: number = 100): string {
    if (content.length <= maxLength) {
      return content
    }

    // 提取关键句子（包含动词、实体的句子）
    const sentences = content.split(/[。！？.!?]/).filter((s) => s.trim())
    const keySentences = sentences.filter((s) =>
      /创建|更新|删除|查询|确认|完成|开始|任务|项目|文档/.test(s)
    )

    if (keySentences.length > 0) {
      const compressed = keySentences.slice(0, 2).join('。')
      if (compressed.length <= maxLength) {
        return compressed + '...'
      }
    }

    // 截取前面部分
    return content.substring(0, maxLength - 3) + '...'
  }

  /**
   * 将 AgentMessage 转换为 CompressedMessage
   *
   * @param message - Agent 消息
   * @param forceImportance - 强制指定重要性
   * @returns 压缩消息
   */
  convertToCompressed(
    message: AgentMessage,
    forceImportance?: MessageImportance
  ): CompressedMessage {
    const hasToolCalls = !!(message.toolCalls && message.toolCalls.length > 0)
    const importance =
      forceImportance ?? this.evaluateImportance(message.content, hasToolCalls)

    return {
      role: message.role as CompressedMessage['role'],
      content: message.content,
      timestamp: message.timestamp,
      importance,
      compressed: false,
      toolCalls: message.toolCalls?.map((tc) => this.summarizeToolCall(tc)),
      toolCallId: message.toolCallId,
    }
  }

  /**
   * 批量压缩消息
   *
   * @param messages - 消息列表
   * @param options - 压缩选项
   * @returns 压缩后的消息列表
   */
  compressBatch(
    messages: CompressedMessage[],
    options: {
      preserveRecent?: number
      maxLength?: number
      targetImportance?: MessageImportance[]
    } = {}
  ): CompressedMessage[] {
    const {
      preserveRecent = 5,
      maxLength = 100,
      targetImportance = ['low'],
    } = options

    const result = [...messages]
    const compressibleCount = result.length - preserveRecent

    for (let i = 0; i < compressibleCount; i++) {
      const msg = result[i]
      if (
        !msg.compressed &&
        targetImportance.includes(msg.importance) &&
        msg.content.length > maxLength
      ) {
        msg.originalLength = msg.content.length
        msg.content = this.compress(msg.content, maxLength)
        msg.compressed = true
      }
    }

    return result
  }

  /**
   * 估算消息的 token 数
   *
   * @param message - 消息
   * @returns 估算的 token 数
   */
  estimateTokens(message: CompressedMessage): number {
    // 粗略估算：中文约 1.5 字符/token，英文约 4 字符/token
    const content = message.content
    const chineseChars = (content.match(/[\u4e00-\u9fa5]/g) || []).length
    const otherChars = content.length - chineseChars

    return Math.ceil(chineseChars / 1.5 + otherChars / 4)
  }

  /**
   * 估算消息列表的总 token 数
   *
   * @param messages - 消息列表
   * @returns 估算的总 token 数
   */
  estimateTotalTokens(messages: CompressedMessage[]): number {
    return messages.reduce((sum, msg) => sum + this.estimateTokens(msg), 0)
  }

  /**
   * 生成工具调用摘要
   */
  private summarizeToolCall(toolCall: ToolCall): ToolCallSummary {
    return {
      name: toolCall.name,
      success: true, // 默认成功，实际结果需要从工具执行结果推断
      resultSummary: undefined,
    }
  }
}

// ============================================
// Singleton Instance
// ============================================

let messageCompressorInstance: MessageCompressor | null = null

/**
 * 获取消息压缩器实例
 */
export function getMessageCompressor(): MessageCompressor {
  if (!messageCompressorInstance) {
    messageCompressorInstance = new MessageCompressor()
  }
  return messageCompressorInstance
}

/**
 * 重置消息压缩器（主要用于测试）
 */
export function resetMessageCompressor(): void {
  messageCompressorInstance = null
}
