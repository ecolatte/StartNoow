/**
 * Planner Agent Types
 * Planner Agent 类型定义
 * 
 * Planner 负责将复杂任务拆解为可执行的子任务序列
 */

// ============================================
// Input Types
// ============================================

/**
 * 规划约束条件
 */
export interface PlanConstraints {
    /** 最大步骤数 */
    maxSteps?: number
    /** 截止时间 */
    deadline?: Date
    /** 优先使用的技能 */
    preferredSkills?: string[]
    /** 排除的技能 */
    excludeSkills?: string[]
    /** 最大预估时长（秒） */
    maxDuration?: number
}

/**
 * Planner 输入
 */
export interface PlannerInput {
    /** 用户的高层目标 */
    goal: string
    /** 上下文信息 */
    context: PlannerContext
    /** 约束条件 */
    constraints?: PlanConstraints
}

/**
 * 规划上下文
 */
export interface PlannerContext {
    /** 用户 ID */
    userId: string
    /** 工作空间 ID */
    workspaceId: string
    /** 当前项目（如有） */
    currentProject?: {
        id: string
        name: string
    }
    /** 可用技能列表 */
    availableSkills: SkillSummary[]
    /** 可用工具列表 */
    availableTools: string[]
    /** 历史对话摘要 */
    conversationSummary?: string
}

/**
 * 技能摘要（用于规划）
 */
export interface SkillSummary {
    id: string
    name: string
    description: string
    triggers?: string[]
}

// ============================================
// Plan Types
// ============================================

/**
 * 计划步骤类型
 */
export type PlanStepType = 'skill' | 'tool' | 'sub_plan'

/**
 * 计划步骤状态
 */
export type PlanStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

/**
 * 计划步骤
 */
export interface PlanStep {
    /** 步骤 ID */
    id: string
    /** 执行顺序 */
    order: number
    /** 步骤类型 */
    type: PlanStepType
    /** 目标（Skill ID 或 Tool 名称） */
    target: string
    /** 参数 */
    params: Record<string, unknown>
    /** 依赖的前置步骤 ID */
    dependencies: string[]
    /** 步骤描述 */
    description: string
    /** 状态 */
    status: PlanStepStatus
    /** 执行结果 */
    result?: unknown
    /** 预估耗时（秒） */
    estimatedDuration?: number
}

/**
 * 执行计划
 */
export interface ExecutionPlan {
    /** 计划 ID */
    id: string
    /** 目标描述 */
    goal: string
    /** 计划步骤 */
    steps: PlanStep[]
    /** 预计总耗时（秒） */
    estimatedDuration: number
    /** 计划置信度 (0-1) */
    confidence: number
    /** 创建时间 */
    createdAt: Date
    /** 状态 */
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
}

// ============================================
// Planner Output Types
// ============================================

/**
 * 规划结果
 */
export interface PlanningResult {
    /** 是否成功 */
    success: boolean
    /** 执行计划 */
    plan?: ExecutionPlan
    /** 错误信息 */
    error?: string
    /** 是否需要用户确认 */
    needsConfirmation?: boolean
    /** 确认消息 */
    confirmationMessage?: string
}

/**
 * LLM 输出的原始计划格式
 */
export interface RawPlanOutput {
    goal: string
    steps: Array<{
        id: string
        order: number
        type: 'skill' | 'tool' | 'sub_plan'
        target: string
        params: Record<string, unknown>
        dependencies: string[]
        description: string
        estimatedDuration?: number
    }>
    estimatedDuration: number
    confidence: number
}

// ============================================
// Re-planning Types
// ============================================

/**
 * 重规划原因
 */
export type ReplanReason =
    | 'step_failed'
    | 'user_feedback'
    | 'context_changed'
    | 'timeout'

/**
 * 重规划输入
 */
export interface ReplanInput {
    /** 原计划 */
    originalPlan: ExecutionPlan
    /** 已完成的步骤 */
    completedSteps: PlanStep[]
    /** 失败的步骤（如有） */
    failedStep?: PlanStep
    /** 重规划原因 */
    reason: ReplanReason
    /** 用户反馈（如有） */
    userFeedback?: string
}
