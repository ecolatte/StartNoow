/**
 * Intelligence Layer Type Definitions
 * 智能分析层类型定义
 */

// ============================================
// Behavior Tracking Types
// ============================================

/**
 * 行为类型
 */
export type BehaviorType =
  | 'task_created'
  | 'task_completed'
  | 'task_updated'
  | 'task_deleted'
  | 'project_created'
  | 'project_updated'
  | 'document_created'
  | 'document_updated'
  | 'ai_interaction'
  | 'navigation'
  | 'search'
  | 'preference_set'

/**
 * 行为日志
 */
export interface BehaviorLog {
  id: string
  userId: string
  workspaceId: string
  type: BehaviorType
  entityType?: 'task' | 'project' | 'document' | 'cycle'
  entityId?: string
  action: string
  metadata: Record<string, unknown>
  timestamp: Date
}

/**
 * 行为追踪配置
 */
export interface BehaviorTrackerConfig {
  /** 是否启用追踪 */
  enabled: boolean
  /** 批量写入阈值 */
  batchSize: number
  /** 刷新间隔 (ms) */
  flushInterval: number
  /** 保留天数 */
  retentionDays: number
}

// ============================================
// Weight Learning Types
// ============================================

/**
 * 权重类别
 */
export type WeightCategory =
  | 'priority'      // 优先级偏好
  | 'complexity'    // 复杂度评估
  | 'time_estimate' // 时间估算
  | 'task_type'     // 任务类型偏好

/**
 * 权重维度
 */
export type WeightDimension = string // 如 'urgent', 'high', 'medium', 'low' 或具体任务类型

/**
 * 权重偏好
 */
export interface WeightPreference {
  id: string
  userId: string
  category: WeightCategory
  dimension: WeightDimension
  weight: number      // 当前权重值
  confidence: number  // 置信度 (0-1)
  sampleCount: number // 样本数量
  lastUpdated: Date
}

/**
 * 权重学习配置
 */
export interface WeightLearnerConfig {
  /** EMA 平滑因子 (0-1, 越大越重视新数据) */
  alpha: number
  /** 最小样本数 (达到后才开始应用) */
  minSamples: number
  /** 置信度衰减因子 */
  confidenceDecay: number
  /** 初始权重 */
  initialWeight: number
}

/**
 * 权重更新事件
 */
export interface WeightUpdateEvent {
  userId: string
  category: WeightCategory
  dimension: WeightDimension
  observedValue: number
  timestamp: Date
}

// ============================================
// User Profile Types
// ============================================

/**
 * 用户画像
 */
export interface UserProfile {
  id: string
  userId: string

  // 显式信息 (用户主动设置)
  explicit: {
    role?: string           // 职位角色
    industry?: string       // 行业
    workingHoursStart?: string  // 工作开始时间 (HH:mm)
    workingHoursEnd?: string    // 工作结束时间 (HH:mm)
    timezone?: string       // 时区
    communicationStyle?: 'concise' | 'detailed' | 'structured'
  }

  // 隐式信息 (从行为推断)
  implicit: {
    preferredPriority?: string      // 偏好的优先级
    avgTaskDuration?: number        // 平均任务时长 (分钟)
    peakProductivityHours?: number[] // 高效时段
    commonTaskTypes?: string[]      // 常见任务类型
    projectPreferences?: string[]   // 项目偏好
  }

  // 权重偏好
  weights: WeightPreference[]

  // 元数据
  createdAt: Date
  updatedAt: Date
}

/**
 * 画像更新请求
 */
export interface ProfileUpdateRequest {
  userId: string
  explicit?: Partial<UserProfile['explicit']>
  implicit?: Partial<UserProfile['implicit']>
}

// ============================================
// Smart Scheduler Types
// ============================================

/**
 * 任务属性预测
 */
export interface TaskPrediction {
  /** 预测的优先级 */
  priority?: {
    value: string
    confidence: number
  }
  /** 预测的复杂度 */
  complexity?: {
    value: number
    confidence: number
  }
  /** 预测的时间估算 (小时) */
  estimate?: {
    value: number
    confidence: number
  }
  /** 建议的截止日期 */
  suggestedDueDate?: {
    value: Date
    confidence: number
  }
  /** 建议的标签 */
  suggestedLabels?: {
    values: string[]
    confidence: number
  }
}

/**
 * 调度建议
 */
export interface ScheduleSuggestion {
  taskId: string
  suggestion: 'reschedule' | 'split' | 'delegate' | 'prioritize' | 'defer'
  reason: string
  newDueDate?: Date
  newPriority?: string
  confidence: number
}

/**
 * 智能调度配置
 */
export interface SmartSchedulerConfig {
  /** 是否启用自动属性设置 */
  autoSetAttributes: boolean
  /** 最小置信度阈值 (低于此值不自动应用) */
  minConfidenceThreshold: number
  /** 是否启用调度建议 */
  enableSuggestions: boolean
  /** 预测模型类型 */
  predictionModel: 'rule_based' | 'ml_based' | 'hybrid'
}

/**
 * 任务上下文 (用于预测)
 */
export interface TaskContext {
  title: string
  description?: string
  projectId?: string
  projectName?: string
  parentTaskId?: string
  creatorId: string
  workspaceId: string
  labels?: string[]
  mentions?: string[]
}

// ============================================
// Analytics Types
// ============================================

/**
 * 用户行为统计
 */
export interface UserBehaviorStats {
  userId: string
  period: 'day' | 'week' | 'month'
  startDate: Date
  endDate: Date

  // 任务统计
  tasksCreated: number
  tasksCompleted: number
  avgCompletionTime: number // 小时

  // 优先级分布
  priorityDistribution: Record<string, number>

  // 时间分布
  hourlyActivity: number[] // 24 小时活跃度

  // AI 交互
  aiInteractions: number
  toolUsage: Record<string, number>
}

/**
 * 学习进度
 */
export interface LearningProgress {
  userId: string
  category: WeightCategory
  totalSamples: number
  avgConfidence: number
  lastLearningDate: Date
  isStable: boolean // 权重是否已稳定
}

// ============================================
// Daily Scheduler Types (每日任务时间调度)
// ============================================

/**
 * 能量模式
 */
export type EnergyPattern = 'MORNING_PERSON' | 'NIGHT_OWL' | 'BALANCED'

/**
 * 能量级别
 */
export type EnergyLevel = 'high' | 'medium' | 'low'

/**
 * 时间槽类型
 */
export type TimeSlotType = 'work' | 'break' | 'meal' | 'sleep' | 'occupied'

/**
 * 时间槽
 */
export interface TimeSlot {
  start: Date
  end: Date
  type: TimeSlotType
  energyLevel: EnergyLevel
  durationMinutes: number
}

/**
 * 任务类型
 */
export type TaskType =
  | 'development'   // 研发/开发工作
  | 'design'        // 设计工作
  | 'meeting'       // 会议
  | 'documentation' // 文档工作
  | 'review'        // 评审/审核
  | 'admin'         // 行政事务
  | 'research'      // 研究/调研
  | 'communication' // 沟通交流
  | 'planning'      // 规划/计划
  | 'other'         // 其他

/**
 * 任务类型-时间偏好映射
 */
export interface TaskTypeTimePreference {
  taskType: TaskType
  preferredHours: number[]      // 偏好的小时 (0-23)
  energyRequired: EnergyLevel   // 所需能量级别
  bestDuration: number          // 最佳持续时长 (分钟)
}

/**
 * 调度偏好设置
 */
export interface SchedulingPreferences {
  // 基础时间设置
  workingHoursStart: string     // 工作开始时间 (HH:mm)
  workingHoursEnd: string       // 工作结束时间 (HH:mm)
  lunchTimeStart: string        // 午餐开始时间 (HH:mm)
  lunchTimeEnd: string          // 午餐结束时间 (HH:mm)
  sleepTimeStart: string        // 休息开始时间 (HH:mm)
  wakeUpTime: string            // 起床时间 (HH:mm)

  // 能量和偏好
  energyPattern: EnergyPattern  // 能量模式
  peakProductivityHours: number[] // 高效时段

  // 任务调度
  autoScheduleEnabled: boolean  // 是否启用自动调度
  defaultTaskDuration: number   // 默认任务时长 (分钟)
  taskTypeTimePreferences?: Record<TaskType, TaskTypeTimePreference>

  // 时区
  timezone?: string
}

/**
 * 调度任务上下文
 */
export interface ScheduleTaskContext {
  taskId: string
  title: string
  description?: string
  priority?: string
  estimate?: number             // 预估时长 (小时)
  dueDate?: Date
  projectId?: string
  projectName?: string
  labels?: string[]
  userId: string
  workspaceId: string
}

/**
 * 调度结果
 */
export interface ScheduleResult {
  success: boolean
  taskId: string
  scheduledStart?: Date
  scheduledEnd?: Date
  suggestedPriority?: string
  confidence: number
  reasoning: string
  appliedAutoSchedule: boolean
}

/**
 * 批量调度结果
 */
export interface BatchScheduleResult {
  success: boolean
  date: Date
  totalTasks: number
  scheduledTasks: number
  failedTasks: number
  results: ScheduleResult[]
  unscheduledTaskIds: string[]
  message: string
}

/**
 * 每日调度器配置
 */
export interface DailySchedulerConfig {
  /** 是否启用自动调度 */
  enabled: boolean
  /** 最小置信度阈值 */
  minConfidenceThreshold: number
  /** 时间槽最小间隔 (分钟) */
  minSlotDuration: number
  /** 任务间缓冲时间 (分钟) */
  bufferBetweenTasks: number
  /** 是否考虑能量级别 */
  considerEnergyLevel: boolean
  /** 是否自动设置优先级 */
  autoSetPriority: boolean
}
