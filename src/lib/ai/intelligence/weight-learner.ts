/**
 * Weight Learner
 * 权重学习器 - 使用 EMA (指数移动平均) 算法学习用户偏好权重
 *
 * EMA 公式: W_new = α * X_observed + (1 - α) * W_old
 * 其中 α 是平滑因子，越大越重视新数据
 */

import {
  WeightCategory,
  WeightDimension,
  WeightPreference,
  WeightLearnerConfig,
  WeightUpdateEvent,
  LearningProgress,
} from './types'
import {
  loadWeightPreferences,
  saveWeightPreferences,
} from './persistence'

// ============================================
// Default Configuration
// ============================================

const DEFAULT_CONFIG: WeightLearnerConfig = {
  alpha: 0.3,              // EMA 平滑因子
  minSamples: 5,           // 最小样本数
  confidenceDecay: 0.95,   // 置信度衰减因子
  initialWeight: 1.0,      // 初始权重
}

// ============================================
// Weight Learner Class
// ============================================

/**
 * 权重学习器
 * 通过观察用户行为，使用 EMA 算法学习用户偏好权重
 */
export class WeightLearner {
  private config: WeightLearnerConfig
  private weights: Map<string, WeightPreference> = new Map()
  private pendingUpdates: WeightUpdateEvent[] = []

  constructor(config: Partial<WeightLearnerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }
  }

  // ============================================
  // Public Methods
  // ============================================

  /**
   * 记录观察值并更新权重
   */
  observe(event: WeightUpdateEvent): WeightPreference {
    const key = this.getKey(event.userId, event.category, event.dimension)
    let preference = this.weights.get(key)

    if (!preference) {
      // 创建新的权重偏好
      preference = this.createPreference(event.userId, event.category, event.dimension)
      this.weights.set(key, preference)
    }

    // 使用 EMA 更新权重
    preference.weight = this.calculateEMA(preference.weight, event.observedValue)
    preference.sampleCount++
    preference.lastUpdated = event.timestamp

    // 更新置信度
    preference.confidence = this.calculateConfidence(preference.sampleCount)

    return preference
  }

  /**
   * 批量观察
   */
  observeBatch(events: WeightUpdateEvent[]): WeightPreference[] {
    return events.map(event => this.observe(event))
  }

  /**
   * 获取用户的权重偏好
   */
  getWeight(
    userId: string,
    category: WeightCategory,
    dimension: WeightDimension
  ): WeightPreference | undefined {
    const key = this.getKey(userId, category, dimension)
    return this.weights.get(key)
  }

  /**
   * 获取用户某类别的所有权重
   */
  getWeightsByCategory(
    userId: string,
    category: WeightCategory
  ): WeightPreference[] {
    const result: WeightPreference[] = []
    const prefix = `${userId}:${category}:`
    this.weights.forEach((preference, key) => {
      if (key.startsWith(prefix)) {
        result.push(preference)
      }
    })
    return result
  }

  /**
   * 获取用户所有权重
   */
  getAllWeights(userId: string): WeightPreference[] {
    const result: WeightPreference[] = []
    const prefix = `${userId}:`
    this.weights.forEach((preference, key) => {
      if (key.startsWith(prefix)) {
        result.push(preference)
      }
    })
    return result
  }

  /**
   * 应用权重 (如果置信度足够)
   */
  applyWeight(
    userId: string,
    category: WeightCategory,
    dimension: WeightDimension,
    baseValue: number,
    minConfidence: number = 0.5
  ): { value: number; applied: boolean; confidence: number } {
    const preference = this.getWeight(userId, category, dimension)

    if (!preference || preference.confidence < minConfidence) {
      return {
        value: baseValue,
        applied: false,
        confidence: preference?.confidence || 0,
      }
    }

    return {
      value: baseValue * preference.weight,
      applied: true,
      confidence: preference.confidence,
    }
  }

  /**
   * 获取学习进度
   */
  getLearningProgress(userId: string): LearningProgress[] {
    const categories: WeightCategory[] = ['priority', 'complexity', 'time_estimate', 'task_type']
    const progress: LearningProgress[] = []

    for (const category of categories) {
      const weights = this.getWeightsByCategory(userId, category)

      if (weights.length === 0) {
        progress.push({
          userId,
          category,
          totalSamples: 0,
          avgConfidence: 0,
          lastLearningDate: new Date(0),
          isStable: false,
        })
        continue
      }

      const totalSamples = weights.reduce((sum, w) => sum + w.sampleCount, 0)
      const avgConfidence = weights.reduce((sum, w) => sum + w.confidence, 0) / weights.length
      const lastLearningDate = new Date(
        Math.max(...weights.map(w => w.lastUpdated.getTime()))
      )

      // 判断是否稳定 (样本数足够且置信度高)
      const isStable = totalSamples >= this.config.minSamples * 3 && avgConfidence >= 0.7

      progress.push({
        userId,
        category,
        totalSamples,
        avgConfidence,
        lastLearningDate,
        isStable,
      })
    }

    return progress
  }

  /**
   * 从数据库加载权重
   */
  async loadWeights(userId: string): Promise<void> {
    const preferences = await loadWeightPreferences(userId)

    for (const pref of preferences) {
      const key = this.getKey(userId, pref.category, pref.dimension)
      this.weights.set(key, pref)
    }
  }

  /**
   * 保存权重到数据库
   */
  async saveWeights(userId: string): Promise<void> {
    const weights = this.getAllWeights(userId)
    await saveWeightPreferences(userId, weights)
  }

  /**
   * 衰减所有权重的置信度 (用于长时间未更新的情况)
   */
  decayConfidence(userId: string, maxAge: number = 30 * 24 * 60 * 60 * 1000): void {
    const now = Date.now()
    const weights = this.getAllWeights(userId)

    for (const weight of weights) {
      const age = now - weight.lastUpdated.getTime()
      if (age > maxAge) {
        // 超过最大年龄，应用衰减
        const decayFactor = Math.pow(this.config.confidenceDecay, age / maxAge)
        weight.confidence *= decayFactor
      }
    }
  }

  /**
   * 重置用户权重
   */
  resetWeights(userId: string, category?: WeightCategory): void {
    const keysToDelete: string[] = []

    this.weights.forEach((_, key) => {
      if (category) {
        if (key.startsWith(`${userId}:${category}:`)) {
          keysToDelete.push(key)
        }
      } else {
        if (key.startsWith(`${userId}:`)) {
          keysToDelete.push(key)
        }
      }
    })

    for (const key of keysToDelete) {
      this.weights.delete(key)
    }
  }

  // ============================================
  // Private Methods
  // ============================================

  private getKey(
    userId: string,
    category: WeightCategory,
    dimension: WeightDimension
  ): string {
    return `${userId}:${category}:${dimension}`
  }

  private createPreference(
    userId: string,
    category: WeightCategory,
    dimension: WeightDimension
  ): WeightPreference {
    return {
      id: `wp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      category,
      dimension,
      weight: this.config.initialWeight,
      confidence: 0,
      sampleCount: 0,
      lastUpdated: new Date(),
    }
  }

  /**
   * 计算 EMA (指数移动平均)
   * W_new = α * X_observed + (1 - α) * W_old
   */
  private calculateEMA(currentWeight: number, observedValue: number): number {
    return this.config.alpha * observedValue + (1 - this.config.alpha) * currentWeight
  }

  /**
   * 计算置信度
   * 基于样本数量，使用 sigmoid 函数平滑增长
   */
  private calculateConfidence(sampleCount: number): number {
    // 使用 sigmoid 函数: 1 / (1 + e^(-k*(x-x0)))
    // k 控制增长速度，x0 是中点
    const k = 0.5
    const x0 = this.config.minSamples
    const confidence = 1 / (1 + Math.exp(-k * (sampleCount - x0)))
    return Math.min(confidence, 0.99) // 最大置信度 99%
  }
}

// ============================================
// Specialized Learners
// ============================================

/**
 * 优先级权重学习器
 * 学习用户对不同优先级任务的偏好
 */
export class PriorityWeightLearner extends WeightLearner {
  /**
   * 从任务完成事件学习
   */
  learnFromTaskCompletion(params: {
    userId: string
    priority: string
    completedOnTime: boolean
    actualDuration: number
    estimatedDuration: number
  }): void {
    // 计算观察值：完成效率
    const efficiency = params.estimatedDuration > 0
      ? params.estimatedDuration / params.actualDuration
      : 1

    // 如果按时完成，给予更高权重
    const observedValue = params.completedOnTime ? efficiency * 1.2 : efficiency * 0.8

    this.observe({
      userId: params.userId,
      category: 'priority',
      dimension: params.priority,
      observedValue,
      timestamp: new Date(),
    })
  }
}

/**
 * 时间估算权重学习器
 * 学习用户的时间估算准确度
 */
export class TimeEstimateWeightLearner extends WeightLearner {
  /**
   * 从任务完成事件学习
   */
  learnFromTaskCompletion(params: {
    userId: string
    taskType: string
    actualDuration: number
    estimatedDuration: number
  }): void {
    if (params.estimatedDuration <= 0) return

    // 计算校正因子：实际/预估
    const correctionFactor = params.actualDuration / params.estimatedDuration

    this.observe({
      userId: params.userId,
      category: 'time_estimate',
      dimension: params.taskType,
      observedValue: correctionFactor,
      timestamp: new Date(),
    })
  }

  /**
   * 获取校正后的时间估算
   */
  getCorrectedEstimate(
    userId: string,
    taskType: string,
    rawEstimate: number
  ): { estimate: number; confidence: number } {
    const result = this.applyWeight(userId, 'time_estimate', taskType, rawEstimate)
    return {
      estimate: result.value,
      confidence: result.confidence,
    }
  }
}

// ============================================
// Singleton Instances
// ============================================

let learnerInstance: WeightLearner | null = null
let priorityLearnerInstance: PriorityWeightLearner | null = null
let timeEstimateLearnerInstance: TimeEstimateWeightLearner | null = null

/**
 * 获取权重学习器单例
 */
export function getWeightLearner(
  config?: Partial<WeightLearnerConfig>
): WeightLearner {
  if (!learnerInstance) {
    learnerInstance = new WeightLearner(config)
  }
  return learnerInstance
}

/**
 * 获取优先级权重学习器单例
 */
export function getPriorityWeightLearner(
  config?: Partial<WeightLearnerConfig>
): PriorityWeightLearner {
  if (!priorityLearnerInstance) {
    priorityLearnerInstance = new PriorityWeightLearner(config)
  }
  return priorityLearnerInstance
}

/**
 * 获取时间估算权重学习器单例
 */
export function getTimeEstimateWeightLearner(
  config?: Partial<WeightLearnerConfig>
): TimeEstimateWeightLearner {
  if (!timeEstimateLearnerInstance) {
    timeEstimateLearnerInstance = new TimeEstimateWeightLearner(config)
  }
  return timeEstimateLearnerInstance
}

/**
 * 创建新的权重学习器实例
 */
export function createWeightLearner(
  config?: Partial<WeightLearnerConfig>
): WeightLearner {
  return new WeightLearner(config)
}
