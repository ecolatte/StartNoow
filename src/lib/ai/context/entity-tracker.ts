/**
 * Entity Tracker
 * 实体追踪器 - 自动追踪对话中的关键实体
 */

import {
  KeyEntity,
  ExtractedEntity,
  EntityTrackerOptions,
} from './types'

// ============================================
// Entity Patterns
// ============================================

/**
 * 实体提取模式
 */
const ENTITY_PATTERNS: Array<{
  type: KeyEntity['type']
  pattern: RegExp
  contextRadius: number
}> = [
  // @mention 模式
  {
    type: 'project',
    pattern: /@项目[：:]\s*([^\s,，。]+)/g,
    contextRadius: 30,
  },
  {
    type: 'task',
    pattern: /@任务[：:]\s*([^\s,，。]+)/g,
    contextRadius: 30,
  },
  {
    type: 'document',
    pattern: /@文档[：:]\s*([^\s,，。]+)/g,
    contextRadius: 30,
  },
  {
    type: 'user',
    pattern: /@用户[：:]\s*([^\s,，。]+)/g,
    contextRadius: 30,
  },
  // 通用 @mention
  {
    type: 'concept',
    pattern: /@([^\s@,，。！？!?]+)/g,
    contextRadius: 30,
  },
  // 项目名称模式
  {
    type: 'project',
    pattern: /(?:项目|Project)[「『"']([^「」『』"']+)[」』"']/gi,
    contextRadius: 50,
  },
  // 任务名称模式
  {
    type: 'task',
    pattern: /(?:任务|Task)[「『"']([^「」『』"']+)[」』"']/gi,
    contextRadius: 50,
  },
  // 文档名称模式
  {
    type: 'document',
    pattern: /(?:文档|文件|Document|File)[「『"']([^「」『』"']+)[」』"']/gi,
    contextRadius: 50,
  },
]

// ============================================
// Entity Tracker
// ============================================

/**
 * 实体追踪器
 */
export class EntityTracker {
  private options: Required<EntityTrackerOptions>

  constructor(options?: EntityTrackerOptions) {
    this.options = {
      decayFactor: options?.decayFactor ?? 0.9,
      removalThreshold: options?.removalThreshold ?? 0.2,
      maxEntities: options?.maxEntities ?? 20,
    }
  }

  /**
   * 从文本中提取实体
   *
   * @param content - 文本内容
   * @returns 提取的实体列表
   */
  extractEntities(content: string): ExtractedEntity[] {
    const entities: ExtractedEntity[] = []
    const seen = new Set<string>()

    for (const { type, pattern, contextRadius } of ENTITY_PATTERNS) {
      // 重置正则表达式
      pattern.lastIndex = 0

      let match
      while ((match = pattern.exec(content)) !== null) {
        const name = match[1]?.trim()
        if (!name || name.length < 2) continue

        const key = `${type}:${name}`
        if (seen.has(key)) continue
        seen.add(key)

        // 提取上下文
        const start = Math.max(0, match.index - contextRadius)
        const end = Math.min(content.length, match.index + match[0].length + contextRadius)
        const context = content.substring(start, end)

        entities.push({
          type,
          id: this.generateEntityId(type, name),
          name,
          context,
          confidence: this.calculateConfidence(match[0], content),
        })
      }
    }

    return entities
  }

  /**
   * 更新实体列表
   *
   * @param existingEntities - 现有实体列表
   * @param newEntities - 新提取的实体
   * @param messageIndex - 当前消息索引
   * @returns 更新后的实体列表
   */
  updateEntities(
    existingEntities: KeyEntity[],
    newEntities: ExtractedEntity[],
    messageIndex: number
  ): KeyEntity[] {
    const entities = [...existingEntities]

    // 处理新实体
    for (const newEntity of newEntities) {
      const existing = entities.find(
        (e) => e.type === newEntity.type && e.id === newEntity.id
      )

      if (existing) {
        // 更新现有实体
        existing.lastMentionedAt = messageIndex
        existing.relevanceScore = Math.min(
          1,
          existing.relevanceScore + 0.2 * newEntity.confidence
        )
        // 更新上下文（如果新上下文更长）
        if (newEntity.context.length > existing.context.length) {
          existing.context = newEntity.context
        }
      } else {
        // 添加新实体
        entities.push({
          type: newEntity.type,
          id: newEntity.id,
          name: newEntity.name,
          firstMentionedAt: messageIndex,
          lastMentionedAt: messageIndex,
          relevanceScore: 0.5 + 0.3 * newEntity.confidence,
          context: newEntity.context,
        })
      }
    }

    // 衰减未提及的实体
    for (const entity of entities) {
      if (entity.lastMentionedAt < messageIndex) {
        entity.relevanceScore *= this.options.decayFactor
      }
    }

    // 移除低相关性实体
    const filtered = entities.filter(
      (e) => e.relevanceScore >= this.options.removalThreshold
    )

    // 限制实体数量
    if (filtered.length > this.options.maxEntities) {
      filtered.sort((a, b) => b.relevanceScore - a.relevanceScore)
      return filtered.slice(0, this.options.maxEntities)
    }

    return filtered
  }

  /**
   * 获取高相关性实体
   *
   * @param entities - 实体列表
   * @param threshold - 相关性阈值
   * @returns 高相关性实体列表
   */
  getHighRelevanceEntities(
    entities: KeyEntity[],
    threshold: number = 0.5
  ): KeyEntity[] {
    return entities
      .filter((e) => e.relevanceScore >= threshold)
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
  }

  /**
   * 合并两个实体列表
   *
   * @param primary - 主实体列表
   * @param secondary - 次要实体列表
   * @returns 合并后的实体列表
   */
  mergeEntities(primary: KeyEntity[], secondary: KeyEntity[]): KeyEntity[] {
    const merged = [...primary]

    for (const entity of secondary) {
      const existing = merged.find(
        (e) => e.type === entity.type && e.id === entity.id
      )

      if (existing) {
        // 合并：取较高的相关性分数
        existing.relevanceScore = Math.max(
          existing.relevanceScore,
          entity.relevanceScore
        )
        existing.lastMentionedAt = Math.max(
          existing.lastMentionedAt,
          entity.lastMentionedAt
        )
      } else {
        merged.push({ ...entity })
      }
    }

    // 限制数量
    if (merged.length > this.options.maxEntities) {
      merged.sort((a, b) => b.relevanceScore - a.relevanceScore)
      return merged.slice(0, this.options.maxEntities)
    }

    return merged
  }

  /**
   * 生成实体 ID
   */
  private generateEntityId(type: KeyEntity['type'], name: string): string {
    // 简单的 ID 生成：类型 + 名称的哈希
    const hash = this.simpleHash(name)
    return `${type}_${hash}`
  }

  /**
   * 计算实体置信度
   */
  private calculateConfidence(match: string, content: string): number {
    // 基于匹配长度和上下文计算置信度
    let confidence = 0.5

    // 较长的匹配更可信
    if (match.length > 5) confidence += 0.1
    if (match.length > 10) confidence += 0.1

    // 如果是 @mention 格式，置信度更高
    if (match.startsWith('@')) confidence += 0.2

    // 如果有引号包围，置信度更高
    if (/[「『"']/.test(match)) confidence += 0.1

    return Math.min(1, confidence)
  }

  /**
   * 简单哈希函数
   */
  private simpleHash(str: string): string {
    let hash = 0
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i)
      hash = (hash << 5) - hash + char
      hash = hash & hash // Convert to 32bit integer
    }
    return Math.abs(hash).toString(36)
  }
}

// ============================================
// Singleton Instance
// ============================================

let entityTrackerInstance: EntityTracker | null = null

/**
 * 获取实体追踪器实例
 */
export function getEntityTracker(options?: EntityTrackerOptions): EntityTracker {
  if (!entityTrackerInstance) {
    entityTrackerInstance = new EntityTracker(options)
  }
  return entityTrackerInstance
}

/**
 * 重置实体追踪器（主要用于测试）
 */
export function resetEntityTracker(): void {
  entityTrackerInstance = null
}
