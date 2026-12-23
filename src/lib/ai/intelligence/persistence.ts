/**
 * Intelligence Layer Persistence
 * 智能分析层数据持久化
 */

import { prisma } from '@/lib/prisma'
import type {
  BehaviorLog,
  WeightPreference,
  UserProfile,
  WeightCategory,
} from './types'

// ============================================
// User AI Profile Persistence
// ============================================

/**
 * 获取或创建用户 AI Profile
 */
export async function getOrCreateUserAIProfile(userId: string) {
  let profile = await prisma.userAIProfile.findUnique({
    where: { userId },
    include: {
      taskWeights: true,
    },
  })

  if (!profile) {
    profile = await prisma.userAIProfile.create({
      data: { userId },
      include: {
        taskWeights: true,
      },
    })
  }

  return profile
}

/**
 * 更新用户 AI Profile
 */
export async function updateUserAIProfile(
  userId: string,
  data: {
    // 基本信息
    role?: string | null
    industry?: string | null
    communicationStyle?: string | null
    workingHoursStart?: string | null
    workingHoursEnd?: string | null
    timezone?: string | null
    // 调度偏好
    lunchTimeStart?: string | null
    lunchTimeEnd?: string | null
    sleepTimeStart?: string | null
    wakeUpTime?: string | null
    energyPattern?: string | null
    autoScheduleEnabled?: boolean | null
    defaultTaskDuration?: number | null
    // 隐式推断
    preferredPriority?: string | null
    avgTaskDuration?: number | null
    peakProductivityHours?: number[] | null
    commonTaskTypes?: string[] | null
  }
) {
  // 过滤掉 undefined 值，只保留显式设置的字段
  const filteredData: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      filteredData[key] = value
    }
  }

  return prisma.userAIProfile.upsert({
    where: { userId },
    create: {
      userId,
      ...filteredData,
    },
    update: filteredData,
  })
}

/**
 * 加载用户画像
 */
export async function loadUserProfile(userId: string): Promise<UserProfile | null> {
  const dbProfile = await prisma.userAIProfile.findUnique({
    where: { userId },
    include: {
      taskWeights: true,
    },
  })

  if (!dbProfile) {
    return null
  }

  return {
    id: dbProfile.id,
    userId: dbProfile.userId,
    explicit: {
      role: dbProfile.role || undefined,
      industry: dbProfile.industry || undefined,
      communicationStyle: dbProfile.communicationStyle as 'concise' | 'detailed' | 'structured' | undefined,
      workingHoursStart: dbProfile.workingHoursStart || undefined,
      workingHoursEnd: dbProfile.workingHoursEnd || undefined,
    },
    implicit: {
      preferredPriority: dbProfile.preferredPriority || undefined,
      avgTaskDuration: dbProfile.avgTaskDuration || undefined,
      peakProductivityHours: dbProfile.peakProductivityHours || undefined,
      commonTaskTypes: dbProfile.commonTaskTypes || undefined,
    },
    weights: dbProfile.taskWeights.map(w => ({
      id: w.id,
      userId,
      category: w.category as WeightCategory,
      dimension: w.dimension,
      weight: w.weight,
      confidence: w.confidence,
      sampleCount: w.sampleCount,
      lastUpdated: w.updatedAt,
    })),
    createdAt: dbProfile.createdAt,
    updatedAt: dbProfile.updatedAt,
  }
}

/**
 * 保存用户画像
 */
export async function saveUserProfile(profile: UserProfile): Promise<void> {
  await prisma.userAIProfile.upsert({
    where: { userId: profile.userId },
    create: {
      userId: profile.userId,
      role: profile.explicit.role,
      industry: profile.explicit.industry,
      communicationStyle: profile.explicit.communicationStyle,
      workingHoursStart: profile.explicit.workingHoursStart,
      workingHoursEnd: profile.explicit.workingHoursEnd,
      preferredPriority: profile.implicit.preferredPriority,
      avgTaskDuration: profile.implicit.avgTaskDuration,
      peakProductivityHours: profile.implicit.peakProductivityHours,
      commonTaskTypes: profile.implicit.commonTaskTypes,
    },
    update: {
      role: profile.explicit.role,
      industry: profile.explicit.industry,
      communicationStyle: profile.explicit.communicationStyle,
      workingHoursStart: profile.explicit.workingHoursStart,
      workingHoursEnd: profile.explicit.workingHoursEnd,
      preferredPriority: profile.implicit.preferredPriority,
      avgTaskDuration: profile.implicit.avgTaskDuration,
      peakProductivityHours: profile.implicit.peakProductivityHours,
      commonTaskTypes: profile.implicit.commonTaskTypes,
      updatedAt: new Date(),
    },
  })
}

// ============================================
// Behavior Log Persistence
// ============================================

/**
 * 批量保存行为日志
 */
export async function persistBehaviorLogs(logs: BehaviorLog[]): Promise<void> {
  if (logs.length === 0) return

  // 获取所有涉及的用户的 profile ID
  const userIds = [...new Set(logs.map(log => log.userId))]
  const profiles = await Promise.all(
    userIds.map(userId => getOrCreateUserAIProfile(userId))
  )
  const profileMap = new Map(profiles.map(p => [p.userId, p.id]))

  // 批量创建日志
  await prisma.userBehaviorLog.createMany({
    data: logs.map(log => ({
      profileId: profileMap.get(log.userId)!,
      workspaceId: log.workspaceId,
      type: log.type,
      entityType: log.entityType,
      entityId: log.entityId,
      action: log.action,
      metadata: log.metadata as any,
      createdAt: log.timestamp,
    })),
    skipDuplicates: true,
  })
}

/**
 * 查询用户行为日志
 */
export async function queryBehaviorLogs(params: {
  userId: string
  startDate: Date
  endDate: Date
  type?: string
  limit?: number
}) {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId: params.userId },
  })

  if (!profile) {
    return []
  }

  return prisma.userBehaviorLog.findMany({
    where: {
      profileId: profile.id,
      createdAt: {
        gte: params.startDate,
        lte: params.endDate,
      },
      ...(params.type && { type: params.type }),
    },
    orderBy: { createdAt: 'desc' },
    take: params.limit || 1000,
  })
}

/**
 * 聚合用户行为统计
 */
export async function aggregateBehaviorStats(
  userId: string,
  startDate: Date,
  endDate: Date
) {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId },
  })

  if (!profile) {
    return {
      tasksCreated: 0,
      tasksCompleted: 0,
      avgCompletionTime: 0,
      priorityDistribution: {},
      hourlyActivity: new Array(24).fill(0),
      aiInteractions: 0,
      toolUsage: {},
    }
  }

  const logs = await prisma.userBehaviorLog.findMany({
    where: {
      profileId: profile.id,
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    },
  })

  // 聚合统计
  let tasksCreated = 0
  let tasksCompleted = 0
  let totalCompletionTime = 0
  let completedWithTime = 0
  const priorityDistribution: Record<string, number> = {}
  const hourlyActivity = new Array(24).fill(0)
  let aiInteractions = 0
  const toolUsage: Record<string, number> = {}

  for (const log of logs) {
    const hour = new Date(log.createdAt).getHours()
    hourlyActivity[hour]++

    switch (log.type) {
      case 'task_created':
        tasksCreated++
        const createMeta = log.metadata as { priority?: string }
        if (createMeta?.priority) {
          priorityDistribution[createMeta.priority] = (priorityDistribution[createMeta.priority] || 0) + 1
        }
        break

      case 'task_completed':
        tasksCompleted++
        const completeMeta = log.metadata as { duration?: number; priority?: string }
        if (completeMeta?.duration) {
          totalCompletionTime += completeMeta.duration
          completedWithTime++
        }
        if (completeMeta?.priority) {
          priorityDistribution[completeMeta.priority] = (priorityDistribution[completeMeta.priority] || 0) + 1
        }
        break

      case 'ai_interaction':
        aiInteractions++
        const aiMeta = log.metadata as { toolsUsed?: string[] }
        if (aiMeta?.toolsUsed) {
          for (const tool of aiMeta.toolsUsed) {
            toolUsage[tool] = (toolUsage[tool] || 0) + 1
          }
        }
        break
    }
  }

  return {
    tasksCreated,
    tasksCompleted,
    avgCompletionTime: completedWithTime > 0 ? totalCompletionTime / completedWithTime / 60 : 0, // 转换为小时
    priorityDistribution,
    hourlyActivity,
    aiInteractions,
    toolUsage,
  }
}

/**
 * 清理过期的行为日志
 */
export async function cleanupOldBehaviorLogs(retentionDays: number = 90): Promise<number> {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - retentionDays)

  const result = await prisma.userBehaviorLog.deleteMany({
    where: {
      createdAt: {
        lt: cutoffDate,
      },
    },
  })

  return result.count
}

// ============================================
// Weight Preference Persistence
// ============================================

/**
 * 加载用户权重偏好
 */
export async function loadWeightPreferences(userId: string): Promise<WeightPreference[]> {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId },
    include: {
      taskWeights: true,
    },
  })

  if (!profile) {
    return []
  }

  return profile.taskWeights.map(w => ({
    id: w.id,
    userId,
    category: w.category as WeightCategory,
    dimension: w.dimension,
    weight: w.weight,
    confidence: w.confidence,
    sampleCount: w.sampleCount,
    lastUpdated: w.updatedAt,
  }))
}

/**
 * 保存权重偏好
 */
export async function saveWeightPreference(
  userId: string,
  preference: WeightPreference
): Promise<void> {
  const profile = await getOrCreateUserAIProfile(userId)

  await prisma.taskWeightPreference.upsert({
    where: {
      profileId_category_dimension: {
        profileId: profile.id,
        category: preference.category,
        dimension: preference.dimension,
      },
    },
    create: {
      profileId: profile.id,
      category: preference.category,
      dimension: preference.dimension,
      weight: preference.weight,
      confidence: preference.confidence,
      sampleCount: preference.sampleCount,
    },
    update: {
      weight: preference.weight,
      confidence: preference.confidence,
      sampleCount: preference.sampleCount,
      updatedAt: new Date(),
    },
  })
}

/**
 * 批量保存权重偏好
 */
export async function saveWeightPreferences(
  userId: string,
  preferences: WeightPreference[]
): Promise<void> {
  if (preferences.length === 0) return

  const profile = await getOrCreateUserAIProfile(userId)

  // 使用事务批量更新
  await prisma.$transaction(
    preferences.map(pref =>
      prisma.taskWeightPreference.upsert({
        where: {
          profileId_category_dimension: {
            profileId: profile.id,
            category: pref.category,
            dimension: pref.dimension,
          },
        },
        create: {
          profileId: profile.id,
          category: pref.category,
          dimension: pref.dimension,
          weight: pref.weight,
          confidence: pref.confidence,
          sampleCount: pref.sampleCount,
        },
        update: {
          weight: pref.weight,
          confidence: pref.confidence,
          sampleCount: pref.sampleCount,
          updatedAt: new Date(),
        },
      })
    )
  )
}

/**
 * 删除用户权重偏好
 */
export async function deleteWeightPreferences(
  userId: string,
  category?: WeightCategory
): Promise<number> {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId },
  })

  if (!profile) {
    return 0
  }

  const result = await prisma.taskWeightPreference.deleteMany({
    where: {
      profileId: profile.id,
      ...(category && { category }),
    },
  })

  return result.count
}
