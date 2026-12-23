/**
 * Profile Builder
 * 用户画像构建器 - 整合显式设置和隐式行为推断
 */

import {
  UserProfile,
  ProfileUpdateRequest,
  WeightPreference,
  BehaviorLog,
  UserBehaviorStats,
} from './types'
import { getBehaviorTracker, BehaviorTracker } from './behavior-tracker'
import { getWeightLearner, WeightLearner } from './weight-learner'
import {
  loadUserProfile,
  saveUserProfile,
} from './persistence'

// ============================================
// Profile Builder Class
// ============================================

/**
 * 用户画像构建器
 * 负责构建和维护用户画像，整合显式设置和隐式推断
 */
export class ProfileBuilder {
  private profiles: Map<string, UserProfile> = new Map()
  private behaviorTracker: BehaviorTracker
  private weightLearner: WeightLearner

  constructor(
    behaviorTracker?: BehaviorTracker,
    weightLearner?: WeightLearner
  ) {
    this.behaviorTracker = behaviorTracker || getBehaviorTracker()
    this.weightLearner = weightLearner || getWeightLearner()

    // 监听行为事件以更新隐式画像
    this.setupBehaviorListeners()
  }

  // ============================================
  // Public Methods
  // ============================================

  /**
   * 获取用户画像
   */
  async getProfile(userId: string): Promise<UserProfile> {
    let profile = this.profiles.get(userId)

    if (!profile) {
      // 尝试从数据库加载
      const loadedProfile = await this.loadProfile(userId)

      if (loadedProfile) {
        profile = loadedProfile
      } else {
        // 创建新画像
        profile = this.createEmptyProfile(userId)
      }

      this.profiles.set(userId, profile)
    }

    // 附加权重偏好
    profile.weights = this.weightLearner.getAllWeights(userId)

    return profile
  }

  /**
   * 更新用户画像 (显式设置)
   */
  async updateProfile(request: ProfileUpdateRequest): Promise<UserProfile> {
    const profile = await this.getProfile(request.userId)

    if (request.explicit) {
      profile.explicit = {
        ...profile.explicit,
        ...request.explicit,
      }
    }

    if (request.implicit) {
      profile.implicit = {
        ...profile.implicit,
        ...request.implicit,
      }
    }

    profile.updatedAt = new Date()

    // 保存到数据库
    await this.saveProfile(profile)

    // 追踪偏好设置行为
    if (request.explicit) {
      for (const [key, value] of Object.entries(request.explicit)) {
        if (value !== undefined) {
          this.behaviorTracker.trackPreferenceSet({
            userId: request.userId,
            workspaceId: '', // 画像是用户级别的
            key,
            value,
          })
        }
      }
    }

    return profile
  }

  /**
   * 从行为统计推断隐式画像
   */
  async inferImplicitProfile(
    userId: string,
    stats: UserBehaviorStats
  ): Promise<Partial<UserProfile['implicit']>> {
    const implicit: Partial<UserProfile['implicit']> = {}

    // 推断偏好优先级
    if (Object.keys(stats.priorityDistribution).length > 0) {
      const sortedPriorities = Object.entries(stats.priorityDistribution)
        .sort(([, a], [, b]) => b - a)
      if (sortedPriorities.length > 0) {
        implicit.preferredPriority = sortedPriorities[0][0]
      }
    }

    // 推断平均任务时长
    if (stats.tasksCompleted > 0 && stats.avgCompletionTime > 0) {
      implicit.avgTaskDuration = stats.avgCompletionTime * 60 // 转换为分钟
    }

    // 推断高效时段 (活跃度最高的 3 个小时)
    const hourlyWithIndex = stats.hourlyActivity.map((activity, hour) => ({
      hour,
      activity,
    }))
    const topHours = hourlyWithIndex
      .sort((a, b) => b.activity - a.activity)
      .slice(0, 3)
      .map(h => h.hour)
    if (topHours.some(h => stats.hourlyActivity[h] > 0)) {
      implicit.peakProductivityHours = topHours
    }

    // 推断常用工具
    if (Object.keys(stats.toolUsage).length > 0) {
      const sortedTools = Object.entries(stats.toolUsage)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([tool]) => tool)
      implicit.commonTaskTypes = sortedTools
    }

    return implicit
  }

  /**
   * 刷新用户画像 (重新计算隐式部分)
   */
  async refreshProfile(userId: string): Promise<UserProfile> {
    const profile = await this.getProfile(userId)

    // 获取行为统计
    const stats = await this.behaviorTracker.getUserStats(userId, 'month')

    // 推断隐式画像
    const implicit = await this.inferImplicitProfile(userId, stats)

    // 更新画像
    profile.implicit = {
      ...profile.implicit,
      ...implicit,
    }
    profile.updatedAt = new Date()

    // 保存
    await this.saveProfile(profile)

    return profile
  }

  /**
   * 获取用户的沟通风格
   */
  getCommunicationStyle(profile: UserProfile): {
    tone: 'professional' | 'friendly' | 'casual' | 'technical'
    style: 'concise' | 'detailed' | 'structured'
  } {
    // 默认值
    let tone: 'professional' | 'friendly' | 'casual' | 'technical' = 'professional'
    let style: 'concise' | 'detailed' | 'structured' = 'concise'

    // 从显式设置获取
    if (profile.explicit.communicationStyle) {
      style = profile.explicit.communicationStyle
    }

    // 根据角色推断语气
    if (profile.explicit.role) {
      const role = profile.explicit.role.toLowerCase()
      if (role.includes('engineer') || role.includes('developer') || role.includes('技术')) {
        tone = 'technical'
      } else if (role.includes('manager') || role.includes('经理') || role.includes('总监')) {
        tone = 'professional'
      } else if (role.includes('designer') || role.includes('设计')) {
        tone = 'friendly'
      }
    }

    return { tone, style }
  }

  /**
   * 获取用户的工作时间
   */
  getWorkingHours(profile: UserProfile): {
    start: string
    end: string
    isWorkingNow: boolean
  } {
    const start = profile.explicit.workingHoursStart || '09:00'
    const end = profile.explicit.workingHoursEnd || '18:00'

    // 检查当前是否在工作时间
    const now = new Date()
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
    const isWorkingNow = currentTime >= start && currentTime <= end

    return { start, end, isWorkingNow }
  }

  /**
   * 获取用户的任务偏好
   */
  getTaskPreferences(profile: UserProfile): {
    preferredPriority: string
    avgDuration: number
    peakHours: number[]
  } {
    return {
      preferredPriority: profile.implicit.preferredPriority || 'MEDIUM',
      avgDuration: profile.implicit.avgTaskDuration || 60, // 默认 60 分钟
      peakHours: profile.implicit.peakProductivityHours || [9, 10, 14], // 默认上午和下午
    }
  }

  /**
   * 删除用户画像
   */
  async deleteProfile(userId: string): Promise<void> {
    this.profiles.delete(userId)
    // TODO: 从数据库删除
  }

  // ============================================
  // Private Methods
  // ============================================

  private createEmptyProfile(userId: string): UserProfile {
    return {
      id: `profile_${userId}`,
      userId,
      explicit: {},
      implicit: {},
      weights: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  private async loadProfile(userId: string): Promise<UserProfile | null> {
    // 使用持久化层加载画像
    const profile = await loadUserProfile(userId)
    return profile
  }

  private async saveProfile(profile: UserProfile): Promise<void> {
    // 使用持久化层保存画像
    await saveUserProfile(profile)
  }

  private setupBehaviorListeners(): void {
    // 监听任务完成事件，更新隐式画像
    this.behaviorTracker.on('task_completed', (log: BehaviorLog) => {
      this.handleTaskCompleted(log)
    })

    // 监听偏好设置事件
    this.behaviorTracker.on('preference_set', (log: BehaviorLog) => {
      this.handlePreferenceSet(log)
    })
  }

  private async handleTaskCompleted(log: BehaviorLog): Promise<void> {
    const profile = await this.getProfile(log.userId)
    const metadata = log.metadata as {
      priority?: string
      duration?: number
      estimatedDuration?: number
    }

    // 更新权重学习器
    if (metadata.priority && metadata.duration && metadata.estimatedDuration) {
      this.weightLearner.observe({
        userId: log.userId,
        category: 'priority',
        dimension: metadata.priority,
        observedValue: metadata.estimatedDuration / metadata.duration,
        timestamp: log.timestamp,
      })
    }
  }

  private async handlePreferenceSet(log: BehaviorLog): Promise<void> {
    // 偏好设置已经在 updateProfile 中处理
    // 这里可以添加额外的处理逻辑
  }
}

// ============================================
// Profile Context Builder
// ============================================

/**
 * 构建用于 AI 上下文的用户画像摘要
 */
export function buildProfileContext(profile: UserProfile): string {
  const parts: string[] = []

  // 角色信息
  if (profile.explicit.role) {
    parts.push(`用户角色: ${profile.explicit.role}`)
  }

  // 行业信息
  if (profile.explicit.industry) {
    parts.push(`所在行业: ${profile.explicit.industry}`)
  }

  // 沟通风格
  if (profile.explicit.communicationStyle) {
    const styleMap = {
      concise: '简洁',
      detailed: '详细',
      structured: '结构化',
    }
    parts.push(`偏好沟通风格: ${styleMap[profile.explicit.communicationStyle]}`)
  }

  // 工作时间
  if (profile.explicit.workingHoursStart && profile.explicit.workingHoursEnd) {
    parts.push(`工作时间: ${profile.explicit.workingHoursStart} - ${profile.explicit.workingHoursEnd}`)
  }

  // 任务偏好
  if (profile.implicit.preferredPriority) {
    parts.push(`常用优先级: ${profile.implicit.preferredPriority}`)
  }

  // 高效时段
  if (profile.implicit.peakProductivityHours && profile.implicit.peakProductivityHours.length > 0) {
    const hours = profile.implicit.peakProductivityHours.map(h => `${h}:00`).join(', ')
    parts.push(`高效时段: ${hours}`)
  }

  if (parts.length === 0) {
    return '暂无用户画像信息'
  }

  return parts.join('\n')
}

// ============================================
// Singleton Instance
// ============================================

let builderInstance: ProfileBuilder | null = null

/**
 * 获取画像构建器单例
 */
export function getProfileBuilder(): ProfileBuilder {
  if (!builderInstance) {
    builderInstance = new ProfileBuilder()
  }
  return builderInstance
}

/**
 * 创建新的画像构建器实例
 */
export function createProfileBuilder(
  behaviorTracker?: BehaviorTracker,
  weightLearner?: WeightLearner
): ProfileBuilder {
  return new ProfileBuilder(behaviorTracker, weightLearner)
}
