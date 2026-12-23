/**
 * AI Usage Logger
 *
 * 记录 AI 调用的 token 使用量和成本
 */

import { prisma } from '@/lib/prisma'

// ============================================
// 模型定价配置 (USD per 1M tokens)
// ============================================

interface ModelPricing {
    input: number   // 输入 token 价格 (USD/1M tokens)
    output: number  // 输出 token 价格 (USD/1M tokens)
}

const MODEL_PRICING: Record<string, ModelPricing> = {
    // Qwen 系列模型
    'qwen-turbo': { input: 0.3, output: 0.6 },
    'qwen-plus': { input: 0.8, output: 2.0 },
    'qwen-max': { input: 2.0, output: 6.0 },
    'qwen-vl-max': { input: 3.0, output: 9.0 },
    'qwen3-vl-plus': { input: 2.0, output: 6.0 },
    'qwen3-235b-a22b': { input: 4.0, output: 12.0 },

    // DeepSeek 系列模型
    'deepseek-v4-flash': { input: 0.14, output: 0.28 },
    'deepseek-v4-pro': { input: 0.435, output: 0.87 },
    'deepseek-chat': { input: 0.14, output: 0.28 },
    'deepseek-reasoner': { input: 0.55, output: 2.19 },

    // 豆包系列模型
    'doubao-seed-1-8-251228': { input: 0.8, output: 2.0 },
    'doubao-pro-128k': { input: 0.8, output: 2.0 },
    'doubao-lite-128k': { input: 0.3, output: 0.6 },

    // Embedding 模型
    'text-embedding-v3': { input: 0.1, output: 0 },
}

// 默认定价（用于未知模型）
const DEFAULT_PRICING: ModelPricing = { input: 1.0, output: 3.0 }

// ============================================
// 成本计算
// ============================================

/**
 * 计算 AI 调用成本
 *
 * @param modelName - 模型名称
 * @param inputTokens - 输入 token 数
 * @param outputTokens - 输出 token 数
 * @returns 成本 (USD)
 */
export function calculateCost(
    modelName: string,
    inputTokens: number,
    outputTokens: number
): number {
    const pricing = MODEL_PRICING[modelName] || DEFAULT_PRICING

    // 计算成本: (tokens / 1M) * price
    const inputCost = (inputTokens / 1_000_000) * pricing.input
    const outputCost = (outputTokens / 1_000_000) * pricing.output

    return inputCost + outputCost
}

// ============================================
// Usage Logger
// ============================================

export interface LogUsageParams {
    userId: string
    workspaceId?: string
    model: string
    provider: string
    inputTokens: number
    outputTokens: number
    totalTokens: number
    latency?: number
    error?: boolean
    errorMessage?: string
    source?: string // 调用来源: chat, sub_agent, skill_runner, router, embedding
}

/**
 * 记录 AI 使用量到数据库
 *
 * @param params - 使用量参数
 */
export async function logAIUsage(params: LogUsageParams): Promise<void> {
    const {
        userId,
        workspaceId,
        model,
        provider,
        inputTokens,
        outputTokens,
        totalTokens,
        latency,
        error = false,
        errorMessage,
        source,
    } = params

    // 计算成本
    const cost = calculateCost(model, inputTokens, outputTokens)

    try {
        await prisma.aiUsageLog.create({
            data: {
                userId,
                workspaceId: workspaceId || null,
                model,
                provider,
                inputTokens,
                outputTokens,
                totalTokens,
                cost,
                latency,
                error,
                errorMessage,
                source,
            },
        })
    } catch (err) {
        // 记录失败不应影响主流程
        console.error('[AI Usage] Failed to log usage:', err)
    }
}

/**
 * 从 AI SDK 的 usage 对象中提取 token 信息并记录
 *
 * @param usage - AI SDK 返回的 usage 对象
 * @param context - 上下文信息
 */
export async function logUsageFromSDK(
    usage: {
        promptTokens?: number
        completionTokens?: number
        totalTokens?: number
    } | undefined,
    context: {
        userId: string
        workspaceId?: string
        model: string
        provider: string
        latency?: number
        error?: boolean
        errorMessage?: string
        source?: string // 调用来源: chat, sub_agent, skill_runner, router, embedding
    }
): Promise<void> {
    if (!usage) {
        console.warn('[AI Usage] Missing usage data for:', context.model, context.source || 'unknown')
        return
    }

    const inputTokens = usage.promptTokens || 0
    const outputTokens = usage.completionTokens || 0
    const totalTokens = usage.totalTokens || (inputTokens + outputTokens)

    await logAIUsage({
        ...context,
        inputTokens,
        outputTokens,
        totalTokens,
    })
}
