/**
 * Proactive Monitor
 * 主动行为监控器 - AI 专家主动监控数据并提供建议
 *
 * 功能:
 * 1. 定期检查触发条件
 * 2. 评估条件表达式
 * 3. 生成主动通知
 * 4. 管理冷却时间
 */

import { RoleProfile } from '../roles/types'
import { getEnabledRoles, PREDEFINED_ROLES } from '../roles/loader'

// ============================================
// Types
// ============================================

/**
 * 主动行为动作类型
 */
export type ProactiveAction =
  | 'suggest_reschedule'      // 建议重新排期
  | 'warn_delay_risk'         // 延期风险预警
  | 'suggest_delegation'      // 建议任务委派
  | 'remind_deadline'         // 截止日期提醒
  | 'suggest_break'           // 建议休息
  | 'weekly_summary'          // 周报总结
  | 'custom_notification'     // 自定义通知

/**
 * 主动行为优先级
 */
export type ProactivePriority = 'low' | 'medium' | 'high' | 'critical'

/**
 * 主动行为触发器
 */
export interface ProactiveTrigger {
  /** 触发器 ID */
  id: string
  /** 条件表达式 */
  condition: string
  /** 触发的动作 */
  action: ProactiveAction
  /** 提示消息模板 */
  message: string
  /** 优先级 */
  priority: ProactivePriority
  /** 冷却时间（秒） */
  cooldown?: number
  /** 上次触发时间 */
  lastTriggered?: Date
}

/**
 * 主动通知
 */
export interface ProactiveNotification {
  /** 角色 ID */
  roleId: string
  /** 触发器 ID */
  triggerId: string
  /** 消息内容 */
  message: string
  /** 优先级 */
  priority: ProactivePriority
  /** 动作类型 */
  action: ProactiveAction
  /** 时间戳 */
  timestamp: Date
  /** 元数据 */
  metadata?: Record<string, unknown>
}

/**
 * 评估上下文
 */
export interface EvaluationContext {
  /** 项目相关指标 */
  project?: {
    id: string
    name: string
    completion: number
    overdue_tasks: number
    total_tasks: number
    days_to_deadline?: number
    next_milestone_days?: number
    health: 'on_track' | 'at_risk' | 'off_track'
  }
  /** 用户相关指标 */
  user?: {
    id: string
    name: string
    concurrent_high_priority_tasks: number
    tasks_completed_today: number
    working_hours_today: number
  }
  /** 任务相关指标 */
  task?: {
    id: string
    title: string
    days_overdue: number
    priority: string
    status: string
  }
  /** 时间相关条件 */
  time: {
    now: Date
    day_of_week: number  // 0-6, 0 = Sunday
    hour: number         // 0-23
    is_working_hours: boolean
  }
  /** 分析数据 */
  analytics?: {
    daily_change_rate: number
    weekly_trend: 'up' | 'down' | 'stable'
  }
}

/**
 * 条件 AST 节点
 */
interface ConditionNode {
  type: 'comparison' | 'logical' | 'value'
  operator?: string
  left?: ConditionNode | string
  right?: ConditionNode | string | number
  value?: string | number | boolean
}

// ============================================
// Condition Evaluator
// ============================================

/**
 * 条件评估器
 * 解析和评估条件表达式
 */
export class ConditionEvaluator {
  private context: EvaluationContext

  constructor(context: EvaluationContext) {
    this.context = context
  }

  /**
   * 评估条件表达式
   */
  evaluate(condition: string): boolean {
    try {
      // 处理 AND/OR 逻辑
      if (condition.includes(' AND ')) {
        const parts = condition.split(' AND ')
        return parts.every(part => this.evaluateSingle(part.trim()))
      }

      if (condition.includes(' OR ')) {
        const parts = condition.split(' OR ')
        return parts.some(part => this.evaluateSingle(part.trim()))
      }

      return this.evaluateSingle(condition)
    } catch (error) {
      console.error('[ConditionEvaluator] Error evaluating condition:', condition, error)
      return false
    }
  }

  /**
   * 评估单个条件
   */
  private evaluateSingle(condition: string): boolean {
    // 支持的比较运算符
    const operators = ['>=', '<=', '!=', '==', '>', '<']

    for (const op of operators) {
      if (condition.includes(op)) {
        const [leftStr, rightStr] = condition.split(op).map(s => s.trim())
        const leftValue = this.resolveValue(leftStr)
        const rightValue = this.parseValue(rightStr)

        return this.compare(leftValue, op, rightValue)
      }
    }

    // 布尔值检查
    const value = this.resolveValue(condition)
    return Boolean(value)
  }

  /**
   * 解析变量路径获取值
   */
  private resolveValue(path: string): unknown {
    const parts = path.split('.')
    let current: unknown = this.context

    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined
      }
      current = (current as Record<string, unknown>)[part]
    }

    return current
  }

  /**
   * 解析字面量值
   */
  private parseValue(str: string): unknown {
    // 数字
    if (/^-?\d+(\.\d+)?$/.test(str)) {
      return parseFloat(str)
    }

    // 布尔值
    if (str === 'true') return true
    if (str === 'false') return false

    // 字符串（去除引号）
    if ((str.startsWith('"') && str.endsWith('"')) ||
        (str.startsWith("'") && str.endsWith("'"))) {
      return str.slice(1, -1)
    }

    // 变量引用
    return this.resolveValue(str)
  }

  /**
   * 比较操作
   */
  private compare(left: unknown, operator: string, right: unknown): boolean {
    const leftNum = typeof left === 'number' ? left : parseFloat(String(left))
    const rightNum = typeof right === 'number' ? right : parseFloat(String(right))

    switch (operator) {
      case '>':
        return leftNum > rightNum
      case '<':
        return leftNum < rightNum
      case '>=':
        return leftNum >= rightNum
      case '<=':
        return leftNum <= rightNum
      case '==':
        return left === right || leftNum === rightNum
      case '!=':
        return left !== right && leftNum !== rightNum
      default:
        return false
    }
  }
}

// ============================================
// Proactive Monitor
// ============================================

/**
 * 主动监控服务
 */
export class ProactiveMonitor {
  /** 角色触发器映射 */
  private triggers: Map<string, ProactiveTrigger[]> = new Map()

  /** 检查间隔 (ms) */
  private checkInterval: number = 60 * 60 * 1000 // 1 hour

  /** 定时器 ID */
  private timerId: NodeJS.Timeout | null = null

  /** 是否运行中 */
  private isRunning: boolean = false

  /** 通知回调 */
  private onNotification?: (notification: ProactiveNotification) => void

  constructor(options?: {
    checkInterval?: number
    onNotification?: (notification: ProactiveNotification) => void
  }) {
    if (options?.checkInterval) {
      this.checkInterval = options.checkInterval
    }
    if (options?.onNotification) {
      this.onNotification = options.onNotification
    }

    // 加载角色触发器
    this.loadRoleTriggers()
  }

  // ============================================
  // Trigger Management
  // ============================================

  /**
   * 加载角色触发器
   */
  private loadRoleTriggers(): void {
    const roles = getEnabledRoles().length > 0 ? getEnabledRoles() : PREDEFINED_ROLES

    for (const role of roles) {
      if (role.proactive?.enabled && role.proactive.triggers) {
        this.triggers.set(role.id, role.proactive.triggers.map(t => ({
          id: t.id,
          condition: t.condition,
          action: t.action as ProactiveAction,
          message: t.message,
          priority: t.priority as ProactivePriority,
          cooldown: t.cooldown,
        })))
      }
    }

    console.log(`[ProactiveMonitor] Loaded triggers for ${this.triggers.size} roles`)
  }

  /**
   * 注册触发器
   */
  registerTrigger(roleId: string, trigger: ProactiveTrigger): void {
    if (!this.triggers.has(roleId)) {
      this.triggers.set(roleId, [])
    }
    this.triggers.get(roleId)!.push(trigger)
  }

  /**
   * 移除触发器
   */
  removeTrigger(roleId: string, triggerId: string): boolean {
    const roleTriggers = this.triggers.get(roleId)
    if (!roleTriggers) return false

    const index = roleTriggers.findIndex(t => t.id === triggerId)
    if (index > -1) {
      roleTriggers.splice(index, 1)
      return true
    }
    return false
  }

  // ============================================
  // Monitoring
  // ============================================

  /**
   * 启动监控
   */
  start(): void {
    if (this.isRunning) {
      console.log('[ProactiveMonitor] Already running')
      return
    }

    this.isRunning = true
    console.log(`[ProactiveMonitor] Started with interval: ${this.checkInterval}ms`)

    // 立即执行一次
    // this.runCheck()

    // 设置定时器
    this.timerId = setInterval(() => {
      this.runCheck()
    }, this.checkInterval)
  }

  /**
   * 停止监控
   */
  stop(): void {
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
    this.isRunning = false
    console.log('[ProactiveMonitor] Stopped')
  }

  /**
   * 执行检查
   */
  private async runCheck(): Promise<void> {
    console.log('[ProactiveMonitor] Running check...')
    // 实际实现中，这里会获取所有活跃用户并检查触发器
    // 目前仅作为框架
  }

  /**
   * 检查特定用户的触发器
   */
  async checkTriggers(
    userId: string,
    workspaceId: string,
    contextData?: Partial<EvaluationContext>
  ): Promise<ProactiveNotification[]> {
    const context = await this.buildContext(userId, workspaceId, contextData)
    const evaluator = new ConditionEvaluator(context)

    const notifications: ProactiveNotification[] = []

    for (const [roleId, roleTriggers] of this.triggers) {
      for (const trigger of roleTriggers) {
        // 检查冷却时间
        if (this.isInCooldown(trigger)) {
          continue
        }

        // 评估条件
        if (evaluator.evaluate(trigger.condition)) {
          const notification: ProactiveNotification = {
            roleId,
            triggerId: trigger.id,
            message: this.renderMessage(trigger.message, context),
            priority: trigger.priority,
            action: trigger.action,
            timestamp: new Date(),
            metadata: {
              condition: trigger.condition,
              context: {
                projectId: context.project?.id,
                userId: context.user?.id,
              },
            },
          }

          notifications.push(notification)

          // 更新触发时间
          trigger.lastTriggered = new Date()

          // 触发回调
          if (this.onNotification) {
            this.onNotification(notification)
          }
        }
      }
    }

    if (notifications.length > 0) {
      console.log(`[ProactiveMonitor] Generated ${notifications.length} notifications for user ${userId}`)
    }

    return notifications
  }

  /**
   * 检查是否在冷却期
   */
  private isInCooldown(trigger: ProactiveTrigger): boolean {
    if (!trigger.cooldown || !trigger.lastTriggered) {
      return false
    }

    const elapsed = Date.now() - trigger.lastTriggered.getTime()
    return elapsed < trigger.cooldown * 1000
  }

  /**
   * 构建评估上下文
   */
  private async buildContext(
    userId: string,
    workspaceId: string,
    contextData?: Partial<EvaluationContext>
  ): Promise<EvaluationContext> {
    const now = new Date()

    // 基础时间上下文
    const timeContext = {
      now,
      day_of_week: now.getDay(),
      hour: now.getHours(),
      is_working_hours: now.getHours() >= 9 && now.getHours() < 18,
    }

    // 合并传入的上下文数据
    return {
      time: timeContext,
      ...contextData,
    }
  }

  /**
   * 渲染消息模板
   */
  private renderMessage(template: string, context: EvaluationContext): string {
    return template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
      const parts = path.trim().split('.')
      let value: unknown = context

      for (const part of parts) {
        if (value === null || value === undefined) {
          return match
        }
        value = (value as Record<string, unknown>)[part]
      }

      return value !== undefined ? String(value) : match
    })
  }

  // ============================================
  // Statistics
  // ============================================

  /**
   * 获取统计信息
   */
  getStats(): {
    isRunning: boolean
    totalTriggers: number
    triggersByRole: Record<string, number>
  } {
    const triggersByRole: Record<string, number> = {}

    for (const [roleId, triggers] of this.triggers) {
      triggersByRole[roleId] = triggers.length
    }

    return {
      isRunning: this.isRunning,
      totalTriggers: Array.from(this.triggers.values()).reduce((sum, t) => sum + t.length, 0),
      triggersByRole,
    }
  }
}

// ============================================
// Singleton Instance
// ============================================

let defaultMonitor: ProactiveMonitor | null = null

/**
 * 获取默认主动监控器
 */
export function getProactiveMonitor(): ProactiveMonitor {
  if (!defaultMonitor) {
    defaultMonitor = new ProactiveMonitor()
  }
  return defaultMonitor
}

/**
 * 创建新的主动监控器
 */
export function createProactiveMonitor(options?: {
  checkInterval?: number
  onNotification?: (notification: ProactiveNotification) => void
}): ProactiveMonitor {
  return new ProactiveMonitor(options)
}
