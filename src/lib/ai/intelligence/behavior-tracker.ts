/**
 * Behavior Tracker
 * 行为追踪系统 - 记录用户行为用于画像构建和权重学习
 */

import {
  BehaviorType,
  BehaviorLog,
  BehaviorTrackerConfig,
  UserBehaviorStats,
} from './types'
import {
  persistBehaviorLogs,
  aggregateBehaviorStats,
} from './persistence'

// ============================================
// Default Configuration
// ============================================

const DEFAULT_CONFIG: BehaviorTrackerConfig = {
  enabled: true,
  batchSize: 50,
  flushInterval: 5000, // 5 seconds
  retentionDays: 90,
}

// ============================================
// Behavior Tracker Class
// ============================================

/**
 * 行为追踪器
 * 负责收集、缓存和持久化用户行为数据
 */
export class BehaviorTracker {
  private config: BehaviorTrackerConfig
  private buffer: BehaviorLog[] = []
  private flushTimer: NodeJS.Timeout | null = null
  private listeners: Map<BehaviorType, Array<(log: BehaviorLog) => void>> = new Map()

  constructor(config: Partial<BehaviorTrackerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }

    if (this.config.enabled) {
      this.startFlushTimer()
    }
  }

  // ============================================
  // Public Methods
  // ============================================

  /**
   * 记录行为
   */
  track(params: {
    userId: string
    workspaceId: string
    type: BehaviorType
    action: string
    entityType?: 'task' | 'project' | 'document' | 'cycle'
    entityId?: string
    metadata?: Record<string, unknown>
  }): void {
    if (!this.config.enabled) return

    const log: BehaviorLog = {
      id: this.generateId(),
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: params.type,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      metadata: params.metadata || {},
      timestamp: new Date(),
    }

    // 添加到缓冲区
    this.buffer.push(log)

    // 通知监听器
    this.notifyListeners(log)

    // 检查是否需要刷新
    if (this.buffer.length >= this.config.batchSize) {
      this.flush()
    }
  }

  /**
   * 追踪任务创建
   */
  trackTaskCreated(params: {
    userId: string
    workspaceId: string
    taskId: string
    taskTitle: string
    projectId?: string
    priority?: string
    estimate?: number
  }): void {
    this.track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'task_created',
      action: 'create',
      entityType: 'task',
      entityId: params.taskId,
      metadata: {
        title: params.taskTitle,
        projectId: params.projectId,
        priority: params.priority,
        estimate: params.estimate,
      },
    })
  }

  /**
   * 追踪任务完成
   */
  trackTaskCompleted(params: {
    userId: string
    workspaceId: string
    taskId: string
    taskTitle: string
    duration?: number // 实际耗时 (分钟)
    estimatedDuration?: number // 预估耗时 (分钟)
    priority?: string
    complexity?: number
  }): void {
    this.track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'task_completed',
      action: 'complete',
      entityType: 'task',
      entityId: params.taskId,
      metadata: {
        title: params.taskTitle,
        duration: params.duration,
        estimatedDuration: params.estimatedDuration,
        priority: params.priority,
        complexity: params.complexity,
        accuracyRatio: params.estimatedDuration && params.duration
          ? params.duration / params.estimatedDuration
          : undefined,
      },
    })
  }

  /**
   * 追踪 AI 交互
   */
  trackAIInteraction(params: {
    userId: string
    workspaceId: string
    intentType: string
    toolsUsed?: string[]
    skillUsed?: string
    roleUsed?: string
    success: boolean
    latency?: number
  }): void {
    this.track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'ai_interaction',
      action: params.intentType,
      metadata: {
        toolsUsed: params.toolsUsed,
        skillUsed: params.skillUsed,
        roleUsed: params.roleUsed,
        success: params.success,
        latency: params.latency,
      },
    })
  }

  /**
   * 追踪偏好设置
   */
  trackPreferenceSet(params: {
    userId: string
    workspaceId: string
    key: string
    value: unknown
    previousValue?: unknown
  }): void {
    this.track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'preference_set',
      action: 'set_preference',
      metadata: {
        key: params.key,
        value: params.value,
        previousValue: params.previousValue,
      },
    })
  }

  /**
   * 注册行为监听器
   */
  on(type: BehaviorType, listener: (log: BehaviorLog) => void): void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, [])
    }
    this.listeners.get(type)!.push(listener)
  }

  /**
   * 移除行为监听器
   */
  off(type: BehaviorType, listener: (log: BehaviorLog) => void): void {
    const listeners = this.listeners.get(type)
    if (listeners) {
      const index = listeners.indexOf(listener)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  /**
   * 手动刷新缓冲区
   */
  async flush(): Promise<void> {
    if (this.buffer.length === 0) return

    const logsToFlush = [...this.buffer]
    this.buffer = []

    try {
      await this.persistLogs(logsToFlush)
    } catch (error) {
      console.error('[BehaviorTracker] Failed to flush logs:', error)
      // 失败时将日志放回缓冲区
      this.buffer = [...logsToFlush, ...this.buffer]
    }
  }

  /**
   * 获取用户行为统计
   */
  async getUserStats(
    userId: string,
    period: 'day' | 'week' | 'month' = 'week'
  ): Promise<UserBehaviorStats> {
    const now = new Date()
    const startDate = this.getStartDate(now, period)

    // 从数据库查询统计数据
    const stats = await this.queryUserStats(userId, startDate, now)

    return {
      userId,
      period,
      startDate,
      endDate: now,
      ...stats,
    }
  }

  /**
   * 停止追踪器
   */
  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer)
      this.flushTimer = null
    }
    // 最后刷新一次
    this.flush()
  }

  // ============================================
  // Private Methods
  // ============================================

  private generateId(): string {
    return `bh_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => {
      this.flush()
    }, this.config.flushInterval)
  }

  private notifyListeners(log: BehaviorLog): void {
    const listeners = this.listeners.get(log.type)
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(log)
        } catch (error) {
          console.error('[BehaviorTracker] Listener error:', error)
        }
      }
    }
  }

  private async persistLogs(logs: BehaviorLog[]): Promise<void> {
    // 使用持久化层保存日志
    await persistBehaviorLogs(logs)
  }

  private getStartDate(now: Date, period: 'day' | 'week' | 'month'): Date {
    const start = new Date(now)
    switch (period) {
      case 'day':
        start.setDate(start.getDate() - 1)
        break
      case 'week':
        start.setDate(start.getDate() - 7)
        break
      case 'month':
        start.setMonth(start.getMonth() - 1)
        break
    }
    return start
  }

  private async queryUserStats(
    userId: string,
    startDate: Date,
    endDate: Date
  ): Promise<Omit<UserBehaviorStats, 'userId' | 'period' | 'startDate' | 'endDate'>> {
    // 使用持久化层查询统计数据
    return aggregateBehaviorStats(userId, startDate, endDate)
  }
}

// ============================================
// Singleton Instance
// ============================================

let trackerInstance: BehaviorTracker | null = null

/**
 * 获取行为追踪器单例
 */
export function getBehaviorTracker(
  config?: Partial<BehaviorTrackerConfig>
): BehaviorTracker {
  if (!trackerInstance) {
    trackerInstance = new BehaviorTracker(config)
  }
  return trackerInstance
}

/**
 * 创建新的行为追踪器实例
 */
export function createBehaviorTracker(
  config?: Partial<BehaviorTrackerConfig>
): BehaviorTracker {
  return new BehaviorTracker(config)
}
