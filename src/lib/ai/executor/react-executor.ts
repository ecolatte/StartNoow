/**
 * ReAct Executor
 * ReAct 执行引擎 - 实现 Reason-Act-Observe 循环
 * 
 * 核心功能：
 * 1. 执行 Tool 和 Skill
 * 2. 观察执行结果
 * 3. 反思并决定下一步
 * 4. 错误恢复和重试
 */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { generateText } from 'ai'
import { z } from 'zod/v4'
import { selectModel, getDefaultProvider, getModelConfig } from '../model-router'
import { getModelExecutionProfile } from '../config'
import { generateJsonObject, withJsonOutputProfile } from '../json-output'
import {
    ExecutorConfig,
    ExecutionResult,
    ExecutionStep,
    Reflection,
    ReflectionDecision,
    ExecutorCallbacks,
    DEFAULT_EXECUTOR_CONFIG,
    DEFAULT_ERROR_STRATEGIES,
    ErrorType,
    StepStatus,
    ExecutionTask,
    TaskStep,
} from './types'
import { ContextBundle } from '../router/types'

// 获取反思用的快速模型
function getReflectionModel() {
    const config = getModelConfig(getDefaultProvider())
    const provider = createOpenAICompatible({
        name: config.provider,
        baseURL: config.baseURL,
        apiKey: process.env[config.apiKeyEnv] || '',
    })
    return {
        instance: provider.chatModel(config.model),
        modelName: config.model,
    }
}

// ============================================
// Reflection Schema
// ============================================

const ReflectionSchema = z.object({
    observation: z.string().describe('观察到的执行结果'),
    analysis: z.string().describe('分析原因或评估'),
    decision: z.enum(['continue', 'retry', 'skip', 'abort', 'ask_user']).describe('决策'),
    adjustment: z.string().optional().describe('调整策略'),
    suggestedAction: z.string().optional().describe('建议的下一步动作'),
})

// ============================================
// ReAct Executor Class
// ============================================

export class ReActExecutor {
    private config: ExecutorConfig
    private callbacks: ExecutorCallbacks
    private steps: ExecutionStep[] = []
    private reflections: Reflection[] = []
    private startTime: number = 0

    constructor(
        config: Partial<ExecutorConfig> = {},
        callbacks: ExecutorCallbacks = {}
    ) {
        this.config = { ...DEFAULT_EXECUTOR_CONFIG, ...config }
        this.callbacks = callbacks
    }

    /**
     * 执行单个动作（Tool 或 Skill）
     */
    async executeAction(
        action: string,
        params: Record<string, unknown>,
        context: ContextBundle,
        executor: (action: string, params: Record<string, unknown>) => Promise<unknown>
    ): Promise<ExecutionResult> {
        this.startTime = Date.now()
        this.steps = []
        this.reflections = []

        let currentRetries = 0
        let lastStep: ExecutionStep | null = null

        for (let turn = 0; turn < this.config.maxTurns; turn++) {
            // 1. Reason - 准备执行
            const step = this.createStep(action, params)
            this.steps.push(step)
            this.callbacks.onStepStart?.(step)

            // 2. Act - 执行动作
            try {
                step.status = 'running'
                const result = await this.executeWithTimeout(
                    () => executor(action, params),
                    this.config.timeout
                )

                step.output = result
                step.success = true
                step.status = 'completed'
                step.duration = Date.now() - step.timestamp.getTime()

                this.callbacks.onStepComplete?.(step)
                lastStep = step

                // 3. Observe - 如果成功且不需要反思，直接返回
                if (!this.config.reflectionEnabled) {
                    return this.buildResult(true, result)
                }

                // 4. Reflect - 反思执行结果
                const reflection = await this.reflect(step, context)
                this.reflections.push(reflection)
                this.callbacks.onReflection?.(reflection)

                if (reflection.decision === 'continue') {
                    return this.buildResult(true, result)
                } else if (reflection.decision === 'abort') {
                    return this.buildResult(false, null, 'Execution aborted after reflection')
                } else if (reflection.decision === 'ask_user') {
                    return this.buildResult(false, null, undefined, true, reflection.adjustment)
                }
                // retry 或 skip 继续循环

            } catch (error) {
                step.success = false
                step.status = 'failed'
                step.error = error instanceof Error ? error.message : String(error)
                step.duration = Date.now() - step.timestamp.getTime()

                this.callbacks.onError?.(error as Error, step)
                lastStep = step

                // 确定错误类型和恢复策略
                const errorType = this.classifyError(error)
                const strategy = this.getRecoveryStrategy(errorType)

                if (strategy.action === 'abort' || currentRetries >= strategy.maxRetries) {
                    return this.buildResult(false, null, step.error)
                }

                if (strategy.action === 'ask_user') {
                    return this.buildResult(false, null, step.error, true, '请确认是否继续执行')
                }

                if (strategy.action === 'retry') {
                    currentRetries++
                    step.retryCount = currentRetries
                    this.callbacks.onRetry?.(step, currentRetries)

                    if (strategy.retryDelay) {
                        await this.delay(strategy.retryDelay)
                    }

                    // 如果启用反思，尝试调整参数
                    if (this.config.reflectionEnabled && strategy.adjustParams) {
                        const reflection = await this.reflect(step, context)
                        this.reflections.push(reflection)
                        if (reflection.suggestedAction) {
                            action = reflection.suggestedAction
                        }
                    }
                    continue
                }

                if (strategy.action === 'skip') {
                    step.status = 'skipped'
                    return this.buildResult(true, null) // 跳过视为成功
                }
            }
        }

        // 达到最大循环次数
        return this.buildResult(false, null, 'Max turns exceeded')
    }

    /**
     * 执行任务（多步骤）
     */
    async executeTask(
        task: ExecutionTask,
        context: ContextBundle,
        executor: (action: string, params: Record<string, unknown>) => Promise<unknown>
    ): Promise<ExecutionResult> {
        this.startTime = Date.now()
        this.steps = []
        this.reflections = []

        const results: unknown[] = []

        for (const taskStep of task.steps) {
            // 检查依赖
            if (!this.checkDependencies(taskStep, task.steps)) {
                taskStep.status = 'skipped'
                continue
            }

            // 执行单个步骤
            const result = await this.executeAction(
                taskStep.target,
                taskStep.params,
                context,
                executor
            )

            taskStep.result = result.output
            taskStep.status = result.success ? 'completed' : 'failed'
            results.push(result.output)

            // 合并步骤和反思
            this.steps.push(...result.steps)
            this.reflections.push(...result.reflections)

            if (!result.success) {
                // 反思是否应该继续
                if (this.config.reflectionEnabled) {
                    const lastStep = result.steps[result.steps.length - 1]
                    if (lastStep) {
                        const reflection = await this.reflect(lastStep, context, task.goal)
                        this.reflections.push(reflection)

                        if (reflection.decision === 'abort') {
                            return this.buildResult(false, results, result.error)
                        }
                        if (reflection.decision === 'skip') {
                            continue
                        }
                    }
                }
                return this.buildResult(false, results, result.error)
            }
        }

        return this.buildResult(true, results)
    }

    /**
     * 反思执行结果
     */
    private async reflect(
        step: ExecutionStep,
        context: ContextBundle,
        goal?: string
    ): Promise<Reflection> {
        const prompt = this.buildReflectionPrompt(step, goal)

        try {
            const model = getReflectionModel()
            const profile = getModelExecutionProfile(model.modelName, 'reasoning')
            const object = await generateJsonObject(
                () => generateText({
                    model: model.instance,
                    prompt: `${prompt}\n\n仅输出合法 JSON 对象，不要使用 Markdown。`,
                    temperature: 0.2,
                    providerOptions: withJsonOutputProfile(profile),
                }),
                ReflectionSchema,
                'ReActExecutor reflect'
            )

            return {
                stepId: step.stepId,
                observation: object.observation,
                analysis: object.analysis,
                decision: object.decision as ReflectionDecision,
                adjustment: object.adjustment || '',
                suggestedAction: object.suggestedAction,
            }
        } catch (error) {
            // 反思失败，默认继续
            console.error('[ReActExecutor] Reflection failed:', error)
            return {
                stepId: step.stepId,
                observation: step.success ? '执行成功' : '执行失败',
                analysis: '反思过程出错',
                decision: step.success ? 'continue' : 'abort',
                adjustment: '',
            }
        }
    }

    /**
     * 构建反思 Prompt
     */
    private buildReflectionPrompt(step: ExecutionStep, goal?: string): string {
        const previousSteps = this.steps
            .slice(0, -1)
            .map(s => `- ${s.action}: ${s.success ? '成功' : '失败'}`)
            .join('\n')

        return `你是一个执行反思专家。分析当前执行结果，决定下一步行动。

## 当前步骤
- 动作：${step.action}
- 输入：${JSON.stringify(step.input, null, 2)}
- 结果：${JSON.stringify(step.output, null, 2)}
- 状态：${step.success ? '成功' : '失败'}
${step.error ? `- 错误：${step.error}` : ''}

## 历史步骤
${previousSteps || '无'}

${goal ? `## 目标\n${goal}` : ''}

## 分析并决策
1. 观察：描述执行结果
2. 分析：评估是否达到预期
3. 决策：选择 continue（继续/完成）| retry（重试）| skip（跳过）| abort（中止）| ask_user（询问用户）
4. 调整：如果需要重试或调整，说明策略`
    }

    /**
     * 创建执行步骤
     */
    private createStep(action: string, input: unknown): ExecutionStep {
        return {
            stepId: `step_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            type: 'tool',
            action,
            input,
            output: null,
            success: false,
            duration: 0,
            timestamp: new Date(),
            status: 'pending',
            retryCount: 0,
        }
    }

    /**
     * 带超时的执行
     */
    private async executeWithTimeout<T>(
        fn: () => Promise<T>,
        timeout: number
    ): Promise<T> {
        return Promise.race([
            fn(),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Execution timeout')), timeout)
            ),
        ])
    }

    /**
     * 分类错误类型
     */
    private classifyError(error: unknown): ErrorType {
        const message = error instanceof Error ? error.message : String(error)

        if (message.includes('timeout') || message.includes('Timeout')) {
            return 'timeout'
        }
        if (message.includes('permission') || message.includes('unauthorized')) {
            return 'permission_denied'
        }
        if (message.includes('rate limit') || message.includes('429')) {
            return 'rate_limit'
        }
        if (message.includes('missing') || message.includes('required')) {
            return 'parameter_missing'
        }

        return 'tool_execution_failed'
    }

    /**
     * 获取错误恢复策略
     */
    private getRecoveryStrategy(errorType: ErrorType) {
        return DEFAULT_ERROR_STRATEGIES.find(s => s.errorType === errorType)
            || DEFAULT_ERROR_STRATEGIES.find(s => s.errorType === 'unknown')!
    }

    /**
     * 检查步骤依赖
     */
    private checkDependencies(step: TaskStep, allSteps: TaskStep[]): boolean {
        for (const depId of step.dependencies) {
            const depStep = allSteps.find(s => s.id === depId)
            if (!depStep || depStep.status !== 'completed') {
                return false
            }
        }
        return true
    }

    /**
     * 构建执行结果
     */
    private buildResult(
        success: boolean,
        output: unknown,
        error?: string,
        needsUserInput?: boolean,
        userInputPrompt?: string
    ): ExecutionResult {
        return {
            success,
            output,
            steps: this.steps,
            totalDuration: Date.now() - this.startTime,
            retryCount: this.steps.reduce((sum, s) => sum + s.retryCount, 0),
            reflections: this.reflections,
            error,
            needsUserInput,
            userInputPrompt,
        }
    }

    /**
     * 延迟
     */
    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms))
    }
}

// ============================================
// Factory Function
// ============================================

/**
 * 创建 ReAct 执行器实例
 */
export function createReActExecutor(
    config?: Partial<ExecutorConfig>,
    callbacks?: ExecutorCallbacks
): ReActExecutor {
    return new ReActExecutor(config, callbacks)
}
