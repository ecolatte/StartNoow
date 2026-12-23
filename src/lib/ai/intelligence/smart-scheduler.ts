/**
 * Smart Scheduler
 * 智能调度器 - 自动预测任务属性和提供调度建议
 */

import {
  TaskPrediction,
  ScheduleSuggestion,
  SmartSchedulerConfig,
  TaskContext,
  UserProfile,
} from './types'
import { getProfileBuilder, ProfileBuilder } from './profile-builder'
import { getWeightLearner, WeightLearner } from './weight-learner'

// ============================================
// Default Configuration
// ============================================

const DEFAULT_CONFIG: SmartSchedulerConfig = {
  autoSetAttributes: true,
  minConfidenceThreshold: 0.6,
  enableSuggestions: true,
  predictionModel: 'rule_based',
}

// ============================================
// Priority Keywords
// ============================================

const PRIORITY_KEYWORDS = {
  URGENT: ['紧急', '立即', '马上', 'urgent', 'asap', '今天', '现在', '立刻', '火急'],
  HIGH: ['重要', '优先', 'important', 'high', '关键', '核心', '必须'],
  MEDIUM: ['一般', '正常', 'medium', 'normal', '常规'],
  LOW: ['低', '不急', 'low', '有空', '闲时', '以后'],
}

// ============================================
// Complexity Keywords
// ============================================

const COMPLEXITY_KEYWORDS = {
  high: ['复杂', '困难', '大型', '重构', '架构', '设计', '研究', '分析'],
  medium: ['修改', '更新', '调整', '优化', '改进'],
  low: ['简单', '小', '快速', '修复', 'bug', '文档', '注释'],
}

// ============================================
// Time Estimate Patterns
// ============================================

const TIME_PATTERNS = [
  { pattern: /(\d+)\s*分钟/, unit: 'minute', multiplier: 1 / 60 },
  { pattern: /(\d+)\s*小时/, unit: 'hour', multiplier: 1 },
  { pattern: /(\d+)\s*天/, unit: 'day', multiplier: 8 },
  { pattern: /(\d+)\s*周/, unit: 'week', multiplier: 40 },
  { pattern: /(\d+)\s*min/, unit: 'minute', multiplier: 1 / 60 },
  { pattern: /(\d+)\s*h(our)?s?/, unit: 'hour', multiplier: 1 },
  { pattern: /(\d+)\s*d(ay)?s?/, unit: 'day', multiplier: 8 },
]

// ============================================
// Smart Scheduler Class
// ============================================

/**
 * 智能调度器
 * 负责预测任务属性和提供调度建议
 */
export class SmartScheduler {
  private config: SmartSchedulerConfig
  private profileBuilder: ProfileBuilder
  private weightLearner: WeightLearner

  constructor(
    config: Partial<SmartSchedulerConfig> = {},
    profileBuilder?: ProfileBuilder,
    weightLearner?: WeightLearner
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config }
    this.profileBuilder = profileBuilder || getProfileBuilder()
    this.weightLearner = weightLearner || getWeightLearner()
  }

  // ============================================
  // Public Methods
  // ============================================

  /**
   * 预测任务属性
   */
  async predictTaskAttributes(
    context: TaskContext,
    userProfile?: UserProfile
  ): Promise<TaskPrediction> {
    const profile = userProfile || await this.profileBuilder.getProfile(context.creatorId)
    const prediction: TaskPrediction = {}

    // 预测优先级
    const priorityPrediction = this.predictPriority(context, profile)
    if (priorityPrediction.confidence >= this.config.minConfidenceThreshold) {
      prediction.priority = priorityPrediction
    }

    // 预测复杂度
    const complexityPrediction = this.predictComplexity(context, profile)
    if (complexityPrediction.confidence >= this.config.minConfidenceThreshold) {
      prediction.complexity = complexityPrediction
    }

    // 预测时间估算
    const estimatePrediction = this.predictEstimate(context, profile)
    if (estimatePrediction.confidence >= this.config.minConfidenceThreshold) {
      prediction.estimate = estimatePrediction
    }

    // 建议截止日期
    const dueDatePrediction = this.suggestDueDate(context, profile, prediction.estimate?.value)
    if (dueDatePrediction.confidence >= this.config.minConfidenceThreshold) {
      prediction.suggestedDueDate = dueDatePrediction
    }

    // 建议标签
    const labelsPrediction = this.suggestLabels(context)
    if (labelsPrediction.confidence >= this.config.minConfidenceThreshold) {
      prediction.suggestedLabels = labelsPrediction
    }

    return prediction
  }

  /**
   * 获取调度建议
   */
  async getScheduleSuggestions(
    userId: string,
    tasks: Array<{
      id: string
      title: string
      priority: string
      dueDate?: Date
      estimate?: number
      status: string
    }>
  ): Promise<ScheduleSuggestion[]> {
    if (!this.config.enableSuggestions) {
      return []
    }

    const suggestions: ScheduleSuggestion[] = []
    const profile = await this.profileBuilder.getProfile(userId)
    const now = new Date()

    for (const task of tasks) {
      // 检查过期任务
      if (task.dueDate && task.dueDate < now && task.status !== 'DONE') {
        suggestions.push({
          taskId: task.id,
          suggestion: 'reschedule',
          reason: '任务已过期，建议重新安排截止日期',
          newDueDate: this.calculateNewDueDate(task.estimate || 2),
          confidence: 0.9,
        })
        continue
      }

      // 检查高优先级但无截止日期的任务
      if ((task.priority === 'URGENT' || task.priority === 'HIGH') && !task.dueDate) {
        suggestions.push({
          taskId: task.id,
          suggestion: 'prioritize',
          reason: '高优先级任务建议设置截止日期',
          newDueDate: this.calculateNewDueDate(task.estimate || 4),
          confidence: 0.8,
        })
        continue
      }

      // 检查估时过长的任务
      if (task.estimate && task.estimate > 16) { // 超过 2 天
        suggestions.push({
          taskId: task.id,
          suggestion: 'split',
          reason: '任务估时较长，建议拆分为子任务',
          confidence: 0.7,
        })
        continue
      }
    }

    return suggestions
  }

  /**
   * 自动设置任务属性
   */
  async autoSetTaskAttributes(
    context: TaskContext
  ): Promise<{
    priority?: string
    complexity?: number
    estimate?: number
    dueDate?: Date
    labels?: string[]
    applied: boolean
  }> {
    if (!this.config.autoSetAttributes) {
      return { applied: false }
    }

    const prediction = await this.predictTaskAttributes(context)
    const result: {
      priority?: string
      complexity?: number
      estimate?: number
      dueDate?: Date
      labels?: string[]
      applied: boolean
    } = { applied: false }

    if (prediction.priority && prediction.priority.confidence >= this.config.minConfidenceThreshold) {
      result.priority = prediction.priority.value
      result.applied = true
    }

    if (prediction.complexity && prediction.complexity.confidence >= this.config.minConfidenceThreshold) {
      result.complexity = prediction.complexity.value
      result.applied = true
    }

    if (prediction.estimate && prediction.estimate.confidence >= this.config.minConfidenceThreshold) {
      result.estimate = prediction.estimate.value
      result.applied = true
    }

    if (prediction.suggestedDueDate && prediction.suggestedDueDate.confidence >= this.config.minConfidenceThreshold) {
      result.dueDate = prediction.suggestedDueDate.value
      result.applied = true
    }

    if (prediction.suggestedLabels && prediction.suggestedLabels.confidence >= this.config.minConfidenceThreshold) {
      result.labels = prediction.suggestedLabels.values
      result.applied = true
    }

    return result
  }

  // ============================================
  // Private Methods - Prediction
  // ============================================

  private predictPriority(
    context: TaskContext,
    profile: UserProfile
  ): { value: string; confidence: number } {
    const text = `${context.title} ${context.description || ''}`.toLowerCase()
    let maxScore = 0
    let predictedPriority = 'NONE'

    // 基于关键词匹配
    for (const [priority, keywords] of Object.entries(PRIORITY_KEYWORDS)) {
      let score = 0
      for (const keyword of keywords) {
        if (text.includes(keyword.toLowerCase())) {
          score += 1
        }
      }
      if (score > maxScore) {
        maxScore = score
        predictedPriority = priority
      }
    }

    // 如果没有匹配到关键词，使用用户偏好
    if (maxScore === 0 && profile.implicit.preferredPriority) {
      predictedPriority = profile.implicit.preferredPriority
      maxScore = 0.3 // 较低的置信度
    }

    // 应用权重学习
    const weightResult = this.weightLearner.applyWeight(
      context.creatorId,
      'priority',
      predictedPriority,
      1,
      0.5
    )

    // 计算置信度
    const confidence = Math.min(
      0.95,
      0.3 + maxScore * 0.2 + (weightResult.applied ? weightResult.confidence * 0.3 : 0)
    )

    return { value: predictedPriority, confidence }
  }

  private predictComplexity(
    context: TaskContext,
    profile: UserProfile
  ): { value: number; confidence: number } {
    const text = `${context.title} ${context.description || ''}`.toLowerCase()
    let complexityScore = 2 // 默认中等复杂度

    // 基于关键词匹配
    for (const keyword of COMPLEXITY_KEYWORDS.high) {
      if (text.includes(keyword)) {
        complexityScore = Math.max(complexityScore, 4)
      }
    }
    for (const keyword of COMPLEXITY_KEYWORDS.medium) {
      if (text.includes(keyword)) {
        complexityScore = Math.max(complexityScore, 3)
      }
    }
    for (const keyword of COMPLEXITY_KEYWORDS.low) {
      if (text.includes(keyword)) {
        complexityScore = Math.min(complexityScore, 2)
      }
    }

    // 基于描述长度调整
    if (context.description) {
      const descLength = context.description.length
      if (descLength > 500) {
        complexityScore = Math.min(5, complexityScore + 1)
      } else if (descLength < 50) {
        complexityScore = Math.max(1, complexityScore - 1)
      }
    }

    // 计算置信度
    const confidence = 0.5 + (complexityScore > 2 || complexityScore < 2 ? 0.2 : 0)

    return { value: complexityScore, confidence }
  }

  private predictEstimate(
    context: TaskContext,
    profile: UserProfile
  ): { value: number; confidence: number } {
    const text = `${context.title} ${context.description || ''}`

    // 尝试从文本中提取时间
    for (const { pattern, multiplier } of TIME_PATTERNS) {
      const match = text.match(pattern)
      if (match) {
        const value = parseFloat(match[1]) * multiplier
        return { value, confidence: 0.9 }
      }
    }

    // 基于复杂度估算
    const complexity = this.predictComplexity(context, profile)
    const baseEstimate = complexity.value * 2 // 复杂度 * 2 小时

    // 应用用户的时间估算权重
    const weightResult = this.weightLearner.applyWeight(
      context.creatorId,
      'time_estimate',
      'default',
      baseEstimate,
      0.5
    )

    // 使用用户平均任务时长作为参考
    let estimate = weightResult.value
    if (profile.implicit.avgTaskDuration) {
      estimate = (estimate + profile.implicit.avgTaskDuration / 60) / 2
    }

    return {
      value: Math.round(estimate * 10) / 10, // 保留一位小数
      confidence: weightResult.applied ? 0.7 : 0.5,
    }
  }

  private suggestDueDate(
    context: TaskContext,
    profile: UserProfile,
    estimatedHours?: number
  ): { value: Date; confidence: number } {
    const now = new Date()
    const estimate = estimatedHours || 4 // 默认 4 小时

    // 计算工作日数
    const workDays = Math.ceil(estimate / 8)

    // 计算截止日期（跳过周末）
    const dueDate = this.addWorkDays(now, workDays)

    // 设置为工作日结束时间
    const workingHours = profile.explicit.workingHoursEnd || '18:00'
    const [hours, minutes] = workingHours.split(':').map(Number)
    dueDate.setHours(hours, minutes, 0, 0)

    return {
      value: dueDate,
      confidence: 0.6,
    }
  }

  private suggestLabels(
    context: TaskContext
  ): { values: string[]; confidence: number } {
    const text = `${context.title} ${context.description || ''}`.toLowerCase()
    const labels: string[] = []

    // 基于关键词建议标签
    const labelKeywords: Record<string, string[]> = {
      'bug': ['bug', '错误', '问题', 'fix', '修复'],
      'feature': ['功能', '新增', 'feature', '添加'],
      'improvement': ['优化', '改进', 'improve', '提升'],
      'documentation': ['文档', 'doc', '说明', 'readme'],
      'design': ['设计', 'ui', 'ux', '界面'],
      'research': ['研究', '调研', 'research', '分析'],
    }

    for (const [label, keywords] of Object.entries(labelKeywords)) {
      for (const keyword of keywords) {
        if (text.includes(keyword)) {
          labels.push(label)
          break
        }
      }
    }

    // 从 mentions 中提取标签
    if (context.mentions) {
      for (const mention of context.mentions) {
        if (mention.startsWith('#')) {
          labels.push(mention.slice(1))
        }
      }
    }

    return {
      values: Array.from(new Set(labels)), // 去重
      confidence: labels.length > 0 ? 0.7 : 0.3,
    }
  }

  // ============================================
  // Private Methods - Utility
  // ============================================

  private calculateNewDueDate(estimatedHours: number): Date {
    const now = new Date()
    const workDays = Math.ceil(estimatedHours / 8)
    return this.addWorkDays(now, workDays)
  }

  private addWorkDays(date: Date, days: number): Date {
    const result = new Date(date)
    let addedDays = 0

    while (addedDays < days) {
      result.setDate(result.getDate() + 1)
      const dayOfWeek = result.getDay()
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        addedDays++
      }
    }

    return result
  }
}

// ============================================
// Singleton Instance
// ============================================

let schedulerInstance: SmartScheduler | null = null

/**
 * 获取智能调度器单例
 */
export function getSmartScheduler(
  config?: Partial<SmartSchedulerConfig>
): SmartScheduler {
  if (!schedulerInstance) {
    schedulerInstance = new SmartScheduler(config)
  }
  return schedulerInstance
}

/**
 * 创建新的智能调度器实例
 */
export function createSmartScheduler(
  config?: Partial<SmartSchedulerConfig>,
  profileBuilder?: ProfileBuilder,
  weightLearner?: WeightLearner
): SmartScheduler {
  return new SmartScheduler(config, profileBuilder, weightLearner)
}
