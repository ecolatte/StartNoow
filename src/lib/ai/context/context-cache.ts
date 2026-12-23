/**
 * Context Cache
 * 上下文缓存层 - 减少重复数据库查询
 */

import { LRUCache } from 'lru-cache'
import { StaticContext, EnhancedContextBundle } from './types'

// ============================================
// Cache Configuration
// ============================================

const DEFAULT_STATIC_CACHE_MAX = 100
const DEFAULT_STATIC_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

// ============================================
// Static Context Cache
// ============================================

/**
 * 静态上下文缓存
 * 缓存用户和工作区信息，减少数据库查询
 */
class StaticContextCache {
  private cache: LRUCache<string, StaticContext>

  constructor(options?: { max?: number; ttl?: number }) {
    this.cache = new LRUCache<string, StaticContext>({
      max: options?.max ?? DEFAULT_STATIC_CACHE_MAX,
      ttl: options?.ttl ?? DEFAULT_STATIC_CACHE_TTL,
    })
  }

  /**
   * 生成缓存键
   */
  private getKey(userId: string, workspaceId: string): string {
    return `${userId}:${workspaceId}`
  }

  /**
   * 获取缓存的静态上下文
   */
  get(userId: string, workspaceId: string): StaticContext | undefined {
    return this.cache.get(this.getKey(userId, workspaceId))
  }

  /**
   * 设置静态上下文缓存
   */
  set(userId: string, workspaceId: string, context: StaticContext): void {
    this.cache.set(this.getKey(userId, workspaceId), context)
  }

  /**
   * 检查缓存是否存在
   */
  has(userId: string, workspaceId: string): boolean {
    return this.cache.has(this.getKey(userId, workspaceId))
  }

  /**
   * 删除缓存
   */
  delete(userId: string, workspaceId: string): boolean {
    return this.cache.delete(this.getKey(userId, workspaceId))
  }

  /**
   * 清空所有缓存
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * 获取缓存统计信息
   */
  getStats(): { size: number; max: number } {
    return {
      size: this.cache.size,
      max: this.cache.max,
    }
  }

  /**
   * 使指定用户的所有缓存失效
   */
  invalidateUser(userId: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${userId}:`)) {
        this.cache.delete(key)
      }
    }
  }

  /**
   * 使指定工作区的所有缓存失效
   */
  invalidateWorkspace(workspaceId: string): void {
    for (const key of this.cache.keys()) {
      if (key.endsWith(`:${workspaceId}`)) {
        this.cache.delete(key)
      }
    }
  }
}

// ============================================
// Session Context Cache
// ============================================

/**
 * 会话上下文缓存
 * 缓存活跃会话的完整上下文
 */
class SessionContextCache {
  private cache: Map<string, EnhancedContextBundle>
  private maxSize: number

  constructor(maxSize: number = 50) {
    this.cache = new Map()
    this.maxSize = maxSize
  }

  /**
   * 获取会话上下文
   */
  get(sessionId: string): EnhancedContextBundle | undefined {
    return this.cache.get(sessionId)
  }

  /**
   * 设置会话上下文
   */
  set(sessionId: string, context: EnhancedContextBundle): void {
    // 如果超过最大容量，删除最旧的条目
    if (this.cache.size >= this.maxSize && !this.cache.has(sessionId)) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) {
        this.cache.delete(oldestKey)
      }
    }
    this.cache.set(sessionId, context)
  }

  /**
   * 检查会话是否存在
   */
  has(sessionId: string): boolean {
    return this.cache.has(sessionId)
  }

  /**
   * 删除会话上下文
   */
  delete(sessionId: string): boolean {
    return this.cache.delete(sessionId)
  }

  /**
   * 清空所有会话缓存
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * 获取所有会话ID
   */
  getSessionIds(): string[] {
    return Array.from(this.cache.keys())
  }

  /**
   * 获取缓存统计信息
   */
  getStats(): { size: number; maxSize: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
    }
  }
}

// ============================================
// Singleton Instances
// ============================================

let staticCacheInstance: StaticContextCache | null = null
let sessionCacheInstance: SessionContextCache | null = null

/**
 * 获取静态上下文缓存实例
 */
export function getStaticCache(options?: {
  max?: number
  ttl?: number
}): StaticContextCache {
  if (!staticCacheInstance) {
    staticCacheInstance = new StaticContextCache(options)
  }
  return staticCacheInstance
}

/**
 * 获取会话上下文缓存实例
 */
export function getSessionCache(maxSize?: number): SessionContextCache {
  if (!sessionCacheInstance) {
    sessionCacheInstance = new SessionContextCache(maxSize)
  }
  return sessionCacheInstance
}

/**
 * 重置所有缓存 (主要用于测试)
 */
export function resetAllCaches(): void {
  staticCacheInstance?.clear()
  sessionCacheInstance?.clear()
  staticCacheInstance = null
  sessionCacheInstance = null
}

// ============================================
// Exports
// ============================================

export { StaticContextCache, SessionContextCache }
