/**
 * Embedding 服务
 *
 * 使用阿里云 DashScope 兼容 API 生成文本向量
 * 支持 text-embedding-v3 模型
 */

import OpenAI from 'openai'
import { logAIUsage } from './usage-logger'

// 向量维度 (text-embedding-v3 支持 1024/768 等，必须为 [64, 128, 256, 512, 768, 1024])
export const EMBEDDING_DIMENSION = 1024

let dashscope: OpenAI | undefined

function getDashScopeClient(): OpenAI {
  return dashscope ??= new OpenAI({
    apiKey: process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY,
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  })
}

/**
 * Embedding 调用上下文 (用于 Token 记录)
 */
export interface EmbeddingContext {
  userId?: string
  workspaceId?: string
}

/**
 * 生成文本的向量表示
 * @param text 输入文本
 * @param context 可选的上下文信息 (用于 Token 记录)
 * @returns 1024 维向量数组
 */
export async function generateEmbedding(
  text: string,
  context?: EmbeddingContext
): Promise<number[]> {
  if (!text || text.trim().length === 0) {
    throw new Error('Text cannot be empty')
  }

  // 清理文本，移除多余空白
  const cleanedText = text.replace(/\s+/g, ' ').trim()

  // 截断过长文本 (DashScope 限制约 8000 tokens)
  const maxLength = 8000
  const truncatedText = cleanedText.length > maxLength
    ? cleanedText.slice(0, maxLength)
    : cleanedText

  try {
    const response = await getDashScopeClient().embeddings.create({
      model: 'text-embedding-v3',
      input: truncatedText,
      dimensions: EMBEDDING_DIMENSION,
    })

    // 记录 Token 使用 (仅当有用户上下文时)
    if (context?.userId && response.usage) {
      logAIUsage({
        userId: context.userId,
        workspaceId: context.workspaceId,
        model: 'text-embedding-v3',
        provider: 'dashscope',
        inputTokens: response.usage.prompt_tokens || 0,
        outputTokens: 0,
        totalTokens: response.usage.total_tokens || 0,
        source: 'embedding',
      }).catch(err => console.error('[Embedding] Failed to log usage:', err))
    }

    return response.data[0].embedding
  } catch (error) {
    console.error('Embedding generation failed:', error)
    throw error
  }
}

/**
 * 批量生成向量
 * @param texts 文本数组
 * @param context 可选的上下文信息 (用于 Token 记录)
 * @returns 向量数组
 */
export async function generateEmbeddings(
  texts: string[],
  context?: EmbeddingContext
): Promise<number[][]> {
  if (texts.length === 0) {
    return []
  }

  // 清理和截断文本
  const cleanedTexts = texts.map(text => {
    const cleaned = text.replace(/\s+/g, ' ').trim()
    return cleaned.length > 8000 ? cleaned.slice(0, 8000) : cleaned
  }).filter(text => text.length > 0)

  if (cleanedTexts.length === 0) {
    return []
  }

  try {
    const response = await getDashScopeClient().embeddings.create({
      model: 'text-embedding-v3',
      input: cleanedTexts,
      dimensions: EMBEDDING_DIMENSION,
    })

    // 记录 Token 使用 (仅当有用户上下文时)
    if (context?.userId && response.usage) {
      logAIUsage({
        userId: context.userId,
        workspaceId: context.workspaceId,
        model: 'text-embedding-v3',
        provider: 'dashscope',
        inputTokens: response.usage.prompt_tokens || 0,
        outputTokens: 0,
        totalTokens: response.usage.total_tokens || 0,
        source: 'embedding',
      }).catch(err => console.error('[Embedding] Failed to log usage:', err))
    }

    return response.data.map((item: { embedding: number[] }) => item.embedding)
  } catch (error) {
    console.error('Batch embedding generation failed:', error)
    throw error
  }
}

/**
 * 文本切片策略
 * 将长文本按段落或固定长度切分
 * @param text 原始文本
 * @param maxChunkSize 每个切片的最大字符数
 * @param overlap 切片之间的重叠字符数
 * @returns 切片数组
 */
export function chunkText(
  text: string,
  maxChunkSize: number = 500,
  overlap: number = 50
): string[] {
  if (!text || text.trim().length === 0) {
    return []
  }

  const cleanedText = text.replace(/\s+/g, ' ').trim()

  // 如果文本较短，直接返回
  if (cleanedText.length <= maxChunkSize) {
    return [cleanedText]
  }

  const chunks: string[] = []

  // 首先尝试按段落分割
  const paragraphs = cleanedText.split(/\n\n+/)

  let currentChunk = ''

  for (const paragraph of paragraphs) {
    // 如果当前段落本身就超过最大长度，需要进一步切分
    if (paragraph.length > maxChunkSize) {
      // 先保存当前累积的内容
      if (currentChunk.length > 0) {
        chunks.push(currentChunk.trim())
        currentChunk = ''
      }

      // 按句子或固定长度切分长段落
      let start = 0
      while (start < paragraph.length) {
        const end = Math.min(start + maxChunkSize, paragraph.length)
        const chunk = paragraph.slice(start, end)
        if (chunk.trim().length > 0) {
          chunks.push(chunk.trim())
        }
        // 计算下一个 start 位置，确保至少前进 1 个字符以避免无限循环
        const nextStart = end - overlap
        // 防止无限循环：确保 start 始终前进
        if (nextStart <= start) {
          start = start + 1
        } else {
          start = nextStart
        }
        // 如果已经到达末尾，退出循环
        if (end >= paragraph.length) {
          break
        }
      }
    } else if (currentChunk.length + paragraph.length + 1 > maxChunkSize) {
      // 当前累积内容加上新段落会超过限制
      if (currentChunk.length > 0) {
        chunks.push(currentChunk.trim())
      }
      currentChunk = paragraph
    } else {
      // 累积段落
      currentChunk = currentChunk
        ? currentChunk + '\n\n' + paragraph
        : paragraph
    }
  }

  // 保存最后的内容
  if (currentChunk.length > 0) {
    chunks.push(currentChunk.trim())
  }

  return chunks.filter(chunk => chunk.length > 0)
}

/**
 * 将向量数组转换为 PostgreSQL vector 格式字符串
 */
export function vectorToString(vector: number[]): string {
  return `[${vector.join(',')}]`
}
