/**
 * Tracking Utilities
 * 追踪工具函数 - 提供便捷的异步追踪封装
 */

import { getBehaviorTracker } from './behavior-tracker'
import { getPriorityWeightLearner, getTimeEstimateWeightLearner } from './weight-learner'

// ============================================
// Async Tracking Wrapper
// ============================================

/**
 * 异步追踪包装器
 * 使用 fire-and-forget 模式，不阻塞主流程
 */
export function trackAsync(trackFn: () => void | Promise<void>): void {
  try {
    const result = trackFn()
    if (result instanceof Promise) {
      result.catch(err => {
        console.error('[BehaviorTracker] Async tracking failed:', err)
      })
    }
  } catch (err) {
    console.error('[BehaviorTracker] Sync tracking failed:', err)
  }
}

// ============================================
// Task Tracking Helpers
// ============================================

/**
 * 追踪任务创建
 */
export function trackTaskCreated(params: {
  userId: string
  workspaceId: string
  taskId: string
  taskTitle: string
  projectId?: string | null
  priority?: string
  estimate?: number
}): void {
  trackAsync(() => {
    getBehaviorTracker().trackTaskCreated({
      userId: params.userId,
      workspaceId: params.workspaceId,
      taskId: params.taskId,
      taskTitle: params.taskTitle,
      projectId: params.projectId || undefined,
      priority: params.priority,
      estimate: params.estimate,
    })
  })
}

/**
 * 追踪任务完成并更新权重学习器
 */
export function trackTaskCompleted(params: {
  userId: string
  workspaceId: string
  taskId: string
  taskTitle: string
  priority?: string
  actualDuration?: number // 实际耗时 (分钟)
  estimatedDuration?: number // 预估耗时 (分钟)
  taskType?: string
}): void {
  trackAsync(() => {
    const tracker = getBehaviorTracker()

    // 追踪完成事件
    tracker.trackTaskCompleted({
      userId: params.userId,
      workspaceId: params.workspaceId,
      taskId: params.taskId,
      taskTitle: params.taskTitle,
      duration: params.actualDuration,
      estimatedDuration: params.estimatedDuration,
      priority: params.priority,
    })

    // 如果有时间估算数据，更新权重学习器
    if (params.estimatedDuration && params.actualDuration && params.priority) {
      const priorityLearner = getPriorityWeightLearner()
      priorityLearner.learnFromTaskCompletion({
        userId: params.userId,
        priority: params.priority,
        completedOnTime: params.actualDuration <= params.estimatedDuration,
        actualDuration: params.actualDuration,
        estimatedDuration: params.estimatedDuration,
      })
    }

    // 如果有任务类型，更新时间估算学习器
    if (params.taskType && params.actualDuration && params.estimatedDuration) {
      const timeLearner = getTimeEstimateWeightLearner()
      timeLearner.learnFromTaskCompletion({
        userId: params.userId,
        taskType: params.taskType,
        actualDuration: params.actualDuration,
        estimatedDuration: params.estimatedDuration,
      })
    }
  })
}

/**
 * 追踪任务更新
 */
export function trackTaskUpdated(params: {
  userId: string
  workspaceId: string
  taskId: string
  taskTitle: string
  changedFields: string[]
  metadata?: Record<string, unknown>
}): void {
  trackAsync(() => {
    getBehaviorTracker().track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'task_updated',
      action: 'update',
      entityType: 'task',
      entityId: params.taskId,
      metadata: {
        title: params.taskTitle,
        changedFields: params.changedFields,
        ...params.metadata,
      },
    })
  })
}

/**
 * 追踪任务删除
 */
export function trackTaskDeleted(params: {
  userId: string
  workspaceId: string
  taskId: string
  taskTitle: string
  projectId?: string | null
}): void {
  trackAsync(() => {
    getBehaviorTracker().track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'task_deleted',
      action: 'delete',
      entityType: 'task',
      entityId: params.taskId,
      metadata: {
        title: params.taskTitle,
        projectId: params.projectId,
      },
    })
  })
}

// ============================================
// AI Interaction Tracking
// ============================================

/**
 * 追踪 AI 交互
 */
export function trackAIInteraction(params: {
  userId: string
  workspaceId: string
  intentType: string
  toolsUsed?: string[]
  skillUsed?: string
  roleUsed?: string
  success: boolean
  latency?: number
}): void {
  trackAsync(() => {
    getBehaviorTracker().trackAIInteraction({
      userId: params.userId,
      workspaceId: params.workspaceId,
      intentType: params.intentType,
      toolsUsed: params.toolsUsed,
      skillUsed: params.skillUsed,
      roleUsed: params.roleUsed,
      success: params.success,
      latency: params.latency,
    })
  })
}

// ============================================
// Preference Tracking
// ============================================

/**
 * 追踪用户偏好设置
 */
export function trackPreferenceSet(params: {
  userId: string
  workspaceId: string
  key: string
  value: unknown
  previousValue?: unknown
}): void {
  trackAsync(() => {
    getBehaviorTracker().trackPreferenceSet({
      userId: params.userId,
      workspaceId: params.workspaceId,
      key: params.key,
      value: params.value,
      previousValue: params.previousValue,
    })
  })
}

/**
 * 追踪 AI 建议被用户修正
 * 用于学习用户偏好
 */
export function trackAISuggestionCorrected(params: {
  userId: string
  workspaceId: string
  field: string
  aiSuggested: unknown
  userChosen: unknown
  entityType: 'task' | 'project' | 'document'
  entityId: string
}): void {
  trackAsync(() => {
    getBehaviorTracker().track({
      userId: params.userId,
      workspaceId: params.workspaceId,
      type: 'preference_set',
      action: 'correct_ai_suggestion',
      entityType: params.entityType,
      entityId: params.entityId,
      metadata: {
        field: params.field,
        aiSuggested: params.aiSuggested,
        userChosen: params.userChosen,
      },
    })
  })
}
