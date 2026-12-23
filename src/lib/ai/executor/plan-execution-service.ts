/**
 * Plan Execution Service
 * 计划执行服务 - 将 Planner Agent 和 ReAct Executor 串联
 * 
 * 核心功能：
 * 1. 接收用户目标，调用 Planner 生成计划
 * 2. 使用 ReAct Executor 执行计划
 * 3. 处理执行过程中的错误和重规划
 * 4. 返回最终执行结果
 */

import { getPlannerAgent, PlannerAgent } from '../planner'
import {
    ExecutionPlan,
    PlanStep,
    PlannerContext,
    PlanConstraints,
    PlanningResult,
    ReplanInput,
} from '../planner/types'
import { ReActExecutor, createReActExecutor } from './react-executor'
import { createCombinedExecutor, initializeToolRegistry } from './tool-adapter'
import {
    ExecutionResult,
    ExecutorConfig,
    ExecutorCallbacks,
    ExecutionTask,
    TaskStep,
} from './types'
import { ContextBundle } from '../router/types'

// ============================================
// Types
// ============================================

/**
 * 计划执行服务配置
 */
export interface PlanExecutionServiceConfig {
    /** Executor 配置 */
    executorConfig?: Partial<ExecutorConfig>
    /** 回调函数 */
    callbacks?: ExecutorCallbacks
    /** 是否启用自动重规划 */
    enableReplan?: boolean
    /** 最大重规划次数 */
    maxReplanAttempts?: number
}

/**
 * 计划执行输入
 */
export interface PlanExecutionInput {
    /** 用户目标 */
    goal: string
    /** 上下文信息 */
    context: ContextBundle
    /** 计划约束 */
    constraints?: PlanConstraints
    /** 已有计划（如果提供则跳过规划阶段） */
    existingPlan?: ExecutionPlan
}

/**
 * 计划执行结果
 */
export interface PlanExecutionResult {
    /** 是否成功 */
    success: boolean
    /** 生成的计划 */
    plan?: ExecutionPlan
    /** 执行结果 */
    executionResult?: ExecutionResult
    /** 错误信息 */
    error?: string
    /** 是否需要用户确认 */
    needsConfirmation?: boolean
    /** 确认消息 */
    confirmationMessage?: string
    /** 重规划次数 */
    replanCount?: number
}

/**
 * 执行进度回调
 */
export interface ExecutionProgressCallback {
    onPlanCreated?: (plan: ExecutionPlan) => void
    onStepStart?: (step: PlanStep, index: number, total: number) => void
    onStepComplete?: (step: PlanStep, result: unknown) => void
    onStepFailed?: (step: PlanStep, error: string) => void
    onReplan?: (reason: string, attempt: number) => void
    onComplete?: (result: PlanExecutionResult) => void
}

// ============================================
// Plan Execution Service
// ============================================

export class PlanExecutionService {
    private planner: PlannerAgent
    private config: PlanExecutionServiceConfig
    private progressCallback?: ExecutionProgressCallback

    constructor(config: PlanExecutionServiceConfig = {}) {
        this.planner = getPlannerAgent()
        this.config = {
            enableReplan: true,
            maxReplanAttempts: 2,
            ...config,
        }
    }

    /**
     * 设置进度回调
     */
    setProgressCallback(callback: ExecutionProgressCallback): void {
        this.progressCallback = callback
    }

    /**
     * 执行用户目标
     */
    async execute(input: PlanExecutionInput): Promise<PlanExecutionResult> {
        let replanCount = 0

        try {
            // 1. 初始化工具注册表
            await initializeToolRegistry()

            // 2. 生成或使用已有计划
            let plan: ExecutionPlan
            if (input.existingPlan) {
                plan = input.existingPlan
            } else {
                const planResult = await this.createPlan(input)
                if (!planResult.success || !planResult.plan) {
                    return {
                        success: false,
                        error: planResult.error || 'Failed to create plan',
                        needsConfirmation: planResult.needsConfirmation,
                        confirmationMessage: planResult.confirmationMessage,
                    }
                }

                // 如果需要用户确认
                if (planResult.needsConfirmation) {
                    return {
                        success: false,
                        plan: planResult.plan,
                        needsConfirmation: true,
                        confirmationMessage: planResult.confirmationMessage,
                    }
                }

                plan = planResult.plan
            }

            this.progressCallback?.onPlanCreated?.(plan)

            // 3. 执行计划
            let executionResult = await this.executePlan(plan, input.context)

            // 4. 如果执行失败且启用重规划，尝试重规划
            while (
                !executionResult.success &&
                this.config.enableReplan &&
                replanCount < (this.config.maxReplanAttempts || 2)
            ) {
                replanCount++
                this.progressCallback?.onReplan?.(
                    executionResult.error || 'Execution failed',
                    replanCount
                )

                // 获取已完成和失败的步骤
                const completedSteps = plan.steps.filter(s => s.status === 'completed')
                const failedStep = plan.steps.find(s => s.status === 'failed')

                // 重规划
                const replanResult = await this.replan({
                    originalPlan: plan,
                    completedSteps,
                    failedStep,
                    reason: 'step_failed',
                })

                if (!replanResult.success || !replanResult.plan) {
                    break
                }

                plan = replanResult.plan
                this.progressCallback?.onPlanCreated?.(plan)

                // 重新执行
                executionResult = await this.executePlan(plan, input.context)
            }

            // 5. 返回结果
            const result: PlanExecutionResult = {
                success: executionResult.success,
                plan,
                executionResult,
                error: executionResult.error,
                needsConfirmation: executionResult.needsUserInput,
                confirmationMessage: executionResult.userInputPrompt,
                replanCount,
            }

            this.progressCallback?.onComplete?.(result)
            return result

        } catch (error) {
            console.error('[PlanExecutionService] Execution failed:', error)
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error),
                replanCount,
            }
        }
    }

    /**
     * 创建执行计划
     */
    private async createPlan(input: PlanExecutionInput): Promise<PlanningResult> {
        const plannerContext: PlannerContext = {
            userId: input.context.user.id,
            workspaceId: input.context.workspace.id,
            currentProject: input.context.page.activeEntity?.type === 'project'
                ? {
                    id: input.context.page.activeEntity.id,
                    name: String(input.context.page.activeEntity.data?.name || ''),
                }
                : undefined,
            availableSkills: [], // 将由 Planner 内部加载
            availableTools: [], // 将由 Planner 内部加载
            conversationSummary: input.context.conversationSummary,
        }

        return this.planner.createPlan({
            goal: input.goal,
            context: plannerContext,
            constraints: input.constraints,
        })
    }

    /**
     * 重规划
     */
    private async replan(input: ReplanInput): Promise<PlanningResult> {
        return this.planner.replan(input)
    }

    /**
     * 执行计划
     */
    private async executePlan(
        plan: ExecutionPlan,
        context: ContextBundle
    ): Promise<ExecutionResult> {
        // 创建执行器
        const executor = createReActExecutor(
            this.config.executorConfig,
            {
                ...this.config.callbacks,
                onStepStart: (step) => {
                    this.config.callbacks?.onStepStart?.(step)
                },
                onStepComplete: (step) => {
                    this.config.callbacks?.onStepComplete?.(step)
                    // 更新计划步骤状态
                    const planStep = plan.steps.find(s => s.id === step.stepId)
                    if (planStep) {
                        planStep.status = step.success ? 'completed' : 'failed'
                        planStep.result = step.output
                    }
                },
            }
        )

        // 转换为执行任务
        const task = this.convertPlanToTask(plan)

        // 创建组合执行函数
        const combinedExecutor = createCombinedExecutor(context)

        // 执行任务
        return executor.executeTask(task, context, combinedExecutor)
    }

    /**
     * 将 ExecutionPlan 转换为 ExecutionTask
     */
    private convertPlanToTask(plan: ExecutionPlan): ExecutionTask {
        return {
            id: plan.id,
            goal: plan.goal,
            steps: plan.steps.map((step): TaskStep => ({
                id: step.id,
                order: step.order,
                type: step.type as 'tool' | 'skill' | 'sub_plan',
                target: step.target,
                params: step.params,
                dependencies: step.dependencies,
                description: step.description,
                status: step.status === 'pending' ? 'pending' : step.status,
                result: step.result,
            })),
            currentStepIndex: 0,
            status: 'pending',
            createdAt: plan.createdAt,
            updatedAt: new Date(),
        }
    }

    /**
     * 执行单个动作（不经过规划）
     */
    async executeAction(
        action: string,
        params: Record<string, unknown>,
        context: ContextBundle
    ): Promise<ExecutionResult> {
        // 初始化工具注册表
        await initializeToolRegistry()

        const executor = createReActExecutor(
            this.config.executorConfig,
            this.config.callbacks
        )

        const combinedExecutor = createCombinedExecutor(context)

        return executor.executeAction(action, params, context, combinedExecutor)
    }
}

// ============================================
// Factory Functions
// ============================================

let serviceInstance: PlanExecutionService | null = null

/**
 * 获取 PlanExecutionService 单例
 */
export function getPlanExecutionService(): PlanExecutionService {
    if (!serviceInstance) {
        serviceInstance = new PlanExecutionService()
    }
    return serviceInstance
}

/**
 * 创建新的 PlanExecutionService 实例
 */
export function createPlanExecutionService(
    config?: PlanExecutionServiceConfig
): PlanExecutionService {
    return new PlanExecutionService(config)
}

// ============================================
// Convenience Functions
// ============================================

/**
 * 快速执行用户目标
 */
export async function executeGoal(
    goal: string,
    context: ContextBundle,
    constraints?: PlanConstraints
): Promise<PlanExecutionResult> {
    const service = getPlanExecutionService()
    return service.execute({ goal, context, constraints })
}

/**
 * 快速执行单个动作
 */
export async function executeAction(
    action: string,
    params: Record<string, unknown>,
    context: ContextBundle
): Promise<ExecutionResult> {
    const service = getPlanExecutionService()
    return service.executeAction(action, params, context)
}
