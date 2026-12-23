/**
 * Planner Agent
 * 规划智能体 - 将复杂任务拆解为可执行的子任务序列
 * 
 * 核心功能：
 * 1. 目标分析 - 解析用户意图和约束
 * 2. 技能匹配 - 选择最合适的技能
 * 3. 任务拆解 - 分解为子任务
 * 4. 依赖解析 - 确定执行顺序
 * 5. 计划验证 - 检查可行性
 */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { z } from 'zod/v4'
import { generateText } from 'ai'
import { getDefaultProvider, getModelConfig } from '../model-router'
import { getSkillsSummary } from '../skills/loader'
import { getModelExecutionProfile } from '../config'
import { generateJsonObject, withJsonOutputProfile } from '../json-output'
import {
    PlannerInput,
    PlannerContext,
    PlanConstraints,
    ExecutionPlan,
    PlanStep,
    PlanningResult,
    RawPlanOutput,
    ReplanInput,
    SkillSummary,
} from './types'

// ============================================
// Planner Schema
// ============================================

const PlanStepSchema = z.object({
    id: z.string(),
    order: z.number(),
    type: z.enum(['skill', 'tool', 'sub_plan']),
    target: z.string(),
    params: z.record(z.string(), z.unknown()),
    dependencies: z.array(z.string()),
    description: z.string(),
    estimatedDuration: z.number().optional(),
})

const ExecutionPlanSchema = z.object({
    goal: z.string(),
    steps: z.array(PlanStepSchema),
    estimatedDuration: z.number(),
    confidence: z.number().min(0).max(1),
})

// ============================================
// Planner Agent Class
// ============================================

export class PlannerAgent {
    private maxSteps: number
    private defaultConfidenceThreshold: number

    constructor(options?: { maxSteps?: number; confidenceThreshold?: number }) {
        this.maxSteps = options?.maxSteps ?? 10
        this.defaultConfidenceThreshold = options?.confidenceThreshold ?? 0.6
    }

    /**
     * 创建执行计划
     */
    async createPlan(input: PlannerInput): Promise<PlanningResult> {
        try {
            // 1. 准备上下文
            const availableSkills = input.context.availableSkills.length > 0
                ? input.context.availableSkills
                : this.loadAvailableSkills()

            // 2. 构建规划 Prompt
            const prompt = this.buildPlannerPrompt(input.goal, availableSkills, input.constraints)

            // 3. 调用 LLM 生成计划
            const model = this.getModel()
            const profile = getModelExecutionProfile(model.modelName, 'reasoning')
            const rawPlan = await generateJsonObject(
                () => generateText({
                    model: model.instance,
                    prompt: `${prompt}\n\n仅输出合法 JSON 对象，不要使用 Markdown。`,
                    temperature: 0.2,
                    providerOptions: withJsonOutputProfile(profile),
                }),
                ExecutionPlanSchema,
                'PlannerAgent createPlan'
            )

            // 4. 验证和转换计划
            const plan = this.convertToPlan(rawPlan as RawPlanOutput)

            // 5. 验证计划
            const validation = this.validatePlan(plan, input.constraints)
            if (!validation.valid) {
                return {
                    success: false,
                    error: validation.reason,
                }
            }

            // 6. 检查是否需要用户确认
            if (plan.confidence < this.defaultConfidenceThreshold) {
                return {
                    success: true,
                    plan,
                    needsConfirmation: true,
                    confirmationMessage: `计划置信度为 ${Math.round(plan.confidence * 100)}%，包含 ${plan.steps.length} 个步骤。是否继续执行？`,
                }
            }

            return {
                success: true,
                plan,
            }
        } catch (error) {
            console.error('[PlannerAgent] Planning failed:', error)
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Planning failed',
            }
        }
    }

    /**
     * 重新规划
     */
    async replan(input: ReplanInput): Promise<PlanningResult> {
        const { originalPlan, completedSteps, failedStep, reason, userFeedback } = input

        try {
            // 构建重规划 Prompt
            const prompt = this.buildReplanPrompt(
                originalPlan,
                completedSteps,
                failedStep,
                reason,
                userFeedback
            )

            const model = this.getModel()
            const profile = getModelExecutionProfile(model.modelName, 'reasoning')
            const rawPlan = await generateJsonObject(
                () => generateText({
                    model: model.instance,
                    prompt: `${prompt}\n\n仅输出合法 JSON 对象，不要使用 Markdown。`,
                    temperature: 0.2,
                    providerOptions: withJsonOutputProfile(profile),
                }),
                ExecutionPlanSchema,
                'PlannerAgent replan'
            )

            const plan = this.convertToPlan(rawPlan as RawPlanOutput)

            return {
                success: true,
                plan,
            }
        } catch (error) {
            console.error('[PlannerAgent] Replanning failed:', error)
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Replanning failed',
            }
        }
    }

    /**
     * 构建规划 Prompt
     */
    private buildPlannerPrompt(
        goal: string,
        availableSkills: SkillSummary[],
        constraints?: PlanConstraints
    ): string {
        const skillList = availableSkills
            .map(s => `- ${s.id}: ${s.description}`)
            .join('\n')

        const constraintText = constraints
            ? `\n## 约束条件\n${constraints.maxSteps ? `- 最多 ${constraints.maxSteps} 步` : ''}\n${constraints.maxDuration ? `- 最长 ${constraints.maxDuration} 秒` : ''}\n${constraints.preferredSkills?.length ? `- 优先使用: ${constraints.preferredSkills.join(', ')}` : ''}`
            : ''

        return `你是一个任务规划专家。根据用户目标，生成可执行的任务计划。

## 用户目标
${goal}
${constraintText}

## 可用技能
${skillList}

## 规划原则
1. 拆解任务时，每个子任务应该是独立可执行的
2. 明确子任务之间的依赖关系
3. 优先使用最匹配的技能
4. 控制总步骤数（建议 3-7 步），避免过度拆解
5. 简单任务不需要过度规划

## 输出要求
- id: 使用 step_1, step_2 格式
- type: skill（技能）| tool（原子工具）
- target: 对应的技能 ID 或工具名称
- dependencies: 依赖的前置步骤 ID 数组
- confidence: 0-1 之间，表示计划的可行性`
    }

    /**
     * 构建重规划 Prompt
     */
    private buildReplanPrompt(
        originalPlan: ExecutionPlan,
        completedSteps: PlanStep[],
        failedStep?: PlanStep,
        reason?: string,
        userFeedback?: string
    ): string {
        const completedList = completedSteps
            .map(s => `- ${s.id}: ${s.description} ✓`)
            .join('\n')

        const failedInfo = failedStep
            ? `\n## 失败的步骤\n- ${failedStep.id}: ${failedStep.description}\n- 错误: ${failedStep.result || '未知错误'}`
            : ''

        return `你是一个任务规划专家。需要根据执行情况调整计划。

## 原目标
${originalPlan.goal}

## 已完成步骤
${completedList || '无'}
${failedInfo}

## 重规划原因
${reason || '执行过程中需要调整'}

${userFeedback ? `## 用户反馈\n${userFeedback}` : ''}

## 要求
请生成调整后的计划，从当前状态继续执行。不要重复已完成的步骤。`
    }

    /**
     * 转换为 ExecutionPlan
     */
    private convertToPlan(raw: RawPlanOutput): ExecutionPlan {
        return {
            id: `plan_${Date.now()}`,
            goal: raw.goal,
            steps: raw.steps.map(s => ({
                ...s,
                status: 'pending' as const,
            })),
            estimatedDuration: raw.estimatedDuration,
            confidence: raw.confidence,
            createdAt: new Date(),
            status: 'pending',
        }
    }

    /**
     * 验证计划
     */
    private validatePlan(
        plan: ExecutionPlan,
        constraints?: PlanConstraints
    ): { valid: boolean; reason?: string } {
        // 检查步骤数
        if (constraints?.maxSteps && plan.steps.length > constraints.maxSteps) {
            return {
                valid: false,
                reason: `计划包含 ${plan.steps.length} 步，超过最大限制 ${constraints.maxSteps}`,
            }
        }

        // 检查预估时长
        if (constraints?.maxDuration && plan.estimatedDuration > constraints.maxDuration) {
            return {
                valid: false,
                reason: `预估时长 ${plan.estimatedDuration}s 超过限制 ${constraints.maxDuration}s`,
            }
        }

        // 检查循环依赖
        const hasCycle = this.detectCyclicDependencies(plan.steps)
        if (hasCycle) {
            return {
                valid: false,
                reason: '计划存在循环依赖',
            }
        }

        // 检查依赖完整性
        const stepIds = new Set(plan.steps.map(s => s.id))
        for (const step of plan.steps) {
            for (const dep of step.dependencies) {
                if (!stepIds.has(dep)) {
                    return {
                        valid: false,
                        reason: `步骤 ${step.id} 依赖不存在的步骤 ${dep}`,
                    }
                }
            }
        }

        return { valid: true }
    }

    /**
     * 检测循环依赖
     */
    private detectCyclicDependencies(steps: PlanStep[]): boolean {
        const graph = new Map<string, string[]>()
        for (const step of steps) {
            graph.set(step.id, step.dependencies)
        }

        const visited = new Set<string>()
        const recursionStack = new Set<string>()

        const hasCycle = (nodeId: string): boolean => {
            visited.add(nodeId)
            recursionStack.add(nodeId)

            const deps = graph.get(nodeId) || []
            for (const dep of deps) {
                if (!visited.has(dep)) {
                    if (hasCycle(dep)) return true
                } else if (recursionStack.has(dep)) {
                    return true
                }
            }

            recursionStack.delete(nodeId)
            return false
        }

        for (const step of steps) {
            if (!visited.has(step.id)) {
                if (hasCycle(step.id)) return true
            }
        }

        return false
    }

    /**
     * 加载可用技能
     */
    private loadAvailableSkills(): SkillSummary[] {
        try {
            return getSkillsSummary()
        } catch {
            return []
        }
    }

    /**
     * 获取模型
     */
    private getModel() {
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
}

// ============================================
// Factory Function
// ============================================

let plannerInstance: PlannerAgent | null = null

/**
 * 获取 Planner Agent 单例
 */
export function getPlannerAgent(): PlannerAgent {
    if (!plannerInstance) {
        plannerInstance = new PlannerAgent()
    }
    return plannerInstance
}

/**
 * 创建新的 Planner Agent 实例
 */
export function createPlannerAgent(options?: {
    maxSteps?: number
    confidenceThreshold?: number
}): PlannerAgent {
    return new PlannerAgent(options)
}
