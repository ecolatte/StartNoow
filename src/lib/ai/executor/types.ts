/**
 * ReAct Executor Types
 * ReAct 执行引擎类型定义
 * 
 * 基于 ReAct (Reason + Act) 模式的执行引擎
 * 支持反思循环、错误恢复和动态调整
 */

import { CIRCUIT_BREAKER_CONFIG } from '../config'

// ============================================

// ============================================
// Configuration Types
// ============================================

/**
 * 执行器配置
 */
export interface ExecutorConfig {
    /** 最大重试次数，默认 3 */
    maxRetries: number
    /** 最大循环轮数，默认 10 */
    maxTurns: number
    /** 是否启用反思，默认 true */
    reflectionEnabled: boolean
    /** 单步超时（毫秒），默认 30000 */
    timeout: number
    /** 是否启用详细日志 */
    verbose?: boolean
    /** Circuit Breaker 配置 */
    circuitBreaker?: {
        failureThreshold: number
        resetTimeout: number
    }
}

/**
 * 默认配置
 */
export const DEFAULT_EXECUTOR_CONFIG: ExecutorConfig = {
    maxRetries: 3,
    maxTurns: 10,
    reflectionEnabled: true,
    timeout: 30000,
    verbose: false,
    circuitBreaker: CIRCUIT_BREAKER_CONFIG,
}

// ============================================
// Execution Types
// ============================================

/**
 * 执行步骤类型
 */
export type StepType = 'tool' | 'skill' | 'reasoning' | 'reflection'

/**
 * 执行步骤状态
 */
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

/**
 * 执行步骤
 */
export interface ExecutionStep {
    /** 步骤 ID */
    stepId: string
    /** 步骤类型 */
    type: StepType
    /** 动作名称（Tool 名或 Skill ID） */
    action: string
    /** 输入参数 */
    input: unknown
    /** 输出结果 */
    output: unknown
    /** 是否成功 */
    success: boolean
    /** 错误信息 */
    error?: string
    /** 执行耗时（毫秒） */
    duration: number
    /** 时间戳 */
    timestamp: Date
    /** 状态 */
    status: StepStatus
    /** 重试次数 */
    retryCount: number
}

/**
 * 反思结果
 */
export interface Reflection {
    /** 关联的步骤 ID */
    stepId: string
    /** 观察到的结果 */
    observation: string
    /** 分析原因 */
    analysis: string
    /** 调整策略 */
    adjustment: string
    /** 决策 */
    decision: ReflectionDecision
    /** 建议的下一步动作 */
    suggestedAction?: string
    /** 建议的参数调整 */
    suggestedParams?: Record<string, unknown>
}

/**
 * 反思决策
 */
export type ReflectionDecision = 'continue' | 'retry' | 'skip' | 'abort' | 'ask_user'

/**
 * 执行结果
 */
export interface ExecutionResult {
    /** 是否成功 */
    success: boolean
    /** 最终输出 */
    output: unknown
    /** 执行步骤历史 */
    steps: ExecutionStep[]
    /** 总耗时（毫秒） */
    totalDuration: number
    /** 总重试次数 */
    retryCount: number
    /** 反思记录 */
    reflections: Reflection[]
    /** 错误信息（如果失败） */
    error?: string
    /** 是否需要用户输入 */
    needsUserInput?: boolean
    /** 用户输入提示 */
    userInputPrompt?: string
}

// ============================================
// Task Types
// ============================================

/**
 * 执行任务
 */
export interface ExecutionTask {
    /** 任务 ID */
    id: string
    /** 用户目标 */
    goal: string
    /** 任务步骤 */
    steps: TaskStep[]
    /** 当前步骤索引 */
    currentStepIndex: number
    /** 任务状态 */
    status: 'pending' | 'running' | 'completed' | 'failed' | 'paused'
    /** 创建时间 */
    createdAt: Date
    /** 更新时间 */
    updatedAt: Date
}

/**
 * 任务步骤
 */
export interface TaskStep {
    /** 步骤 ID */
    id: string
    /** 执行顺序 */
    order: number
    /** 步骤类型 */
    type: 'tool' | 'skill' | 'sub_plan'
    /** 目标（Tool 名或 Skill ID） */
    target: string
    /** 参数 */
    params: Record<string, unknown>
    /** 依赖的前置步骤 ID */
    dependencies: string[]
    /** 描述 */
    description: string
    /** 状态 */
    status: StepStatus
    /** 执行结果 */
    result?: unknown
}

// ============================================
// Error Types
// ============================================

/**
 * 错误类型
 */
export type ErrorType =
    | 'tool_execution_failed'
    | 'skill_partial_success'
    | 'parameter_missing'
    | 'permission_denied'
    | 'timeout'
    | 'rate_limit'
    | 'unknown'

/**
 * 错误恢复策略
 */
export interface ErrorRecoveryStrategy {
    /** 错误类型 */
    errorType: ErrorType
    /** 恢复动作 */
    action: 'retry' | 'skip' | 'abort' | 'ask_user'
    /** 最大重试次数 */
    maxRetries: number
    /** 重试延迟（毫秒） */
    retryDelay?: number
    /** 是否调整参数 */
    adjustParams?: boolean
}

/**
 * 默认错误恢复策略
 */
export const DEFAULT_ERROR_STRATEGIES: ErrorRecoveryStrategy[] = [
    { errorType: 'tool_execution_failed', action: 'retry', maxRetries: 3, retryDelay: 1000 },
    { errorType: 'skill_partial_success', action: 'skip', maxRetries: 1 },
    { errorType: 'parameter_missing', action: 'ask_user', maxRetries: 0 },
    { errorType: 'permission_denied', action: 'abort', maxRetries: 0 },
    { errorType: 'timeout', action: 'retry', maxRetries: 2, retryDelay: 2000 },
    { errorType: 'rate_limit', action: 'retry', maxRetries: 3, retryDelay: 5000 },
    { errorType: 'unknown', action: 'abort', maxRetries: 0 },
]

// ============================================
// Callback Types
// ============================================

/**
 * 步骤开始回调
 */
export type OnStepStartCallback = (step: ExecutionStep) => void

/**
 * 步骤完成回调
 */
export type OnStepCompleteCallback = (step: ExecutionStep) => void

/**
 * 反思回调
 */
export type OnReflectionCallback = (reflection: Reflection) => void

/**
 * 执行器回调
 */
export interface ExecutorCallbacks {
    onStepStart?: OnStepStartCallback
    onStepComplete?: OnStepCompleteCallback
    onReflection?: OnReflectionCallback
    onError?: (error: Error, step: ExecutionStep) => void
    onRetry?: (step: ExecutionStep, retryCount: number) => void
}
