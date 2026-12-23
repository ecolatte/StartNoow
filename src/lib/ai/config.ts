/**
 * AI Model Stack Configuration
 * Supports CN (China) and GLOBAL region stacks with different model configurations
 */

// ============================================
// Region Stack Types
// ============================================

export type RegionStack = 'CN' | 'GLOBAL'

export type ModelRole = 'router' | 'reasoning' | 'vision' | 'thinking'

export interface ModelStackConfig {
    router: string
    reasoning: string
    vision: string
    thinking: string  // 🆕 专门的 thinking 模型角色
}

export interface ModelFallbackStackConfig {
    router?: string[]
    reasoning?: string[]
    vision?: string[]
    thinking?: string[]
}

export interface ModelInfo {
    name: string
    provider: 'qwen' | 'deepseek' | 'doubao'
    baseURL: string
    apiKeyEnv: string
    maxTokens: number
    supportsVision?: boolean
    supportsLongContext?: boolean
    apiModelName?: string  // 🆕 如果设置，调用 API 时使用此名称而非配置键
}

type ProviderJsonValue =
    | string
    | number
    | boolean
    | null
    | ProviderJsonValue[]
    | { [key: string]: ProviderJsonValue }

export type ModelProviderOptions = {
    openaiCompatible?: Record<string, ProviderJsonValue>
    openai?: Record<string, ProviderJsonValue>
    deepseek?: Record<string, ProviderJsonValue>
    qwen?: Record<string, ProviderJsonValue>
    doubao?: Record<string, ProviderJsonValue>
}

export type ModelExecutionFamily = 'deepseek-v4' | 'qwen-thinking' | 'openai-compatible'

export type JsonOutputMode = 'json_object' | 'json_schema' | 'prompt_only'

export interface ModelExecutionProfile {
    family: ModelExecutionFamily
    modelName: string
    actualModelName: string
    provider: ModelInfo['provider']
    modelRole: ModelRole
    providerOptions?: ModelProviderOptions
    jsonOutputMode: JsonOutputMode
    toolPolicy: {
        disableThinkingForTools: boolean
    }
    fallbackModels: string[]
}

function providerOptionsFor(
    provider: ModelInfo['provider'] | 'openaiCompatible',
    options: Record<string, ProviderJsonValue>
): ModelProviderOptions {
    return {
        openaiCompatible: options,
        openai: options,
        ...(provider === 'openaiCompatible' ? {} : { [provider]: options }),
    }
}

// ============================================
// Model Stack Definitions
// ============================================

/**
 * MODEL_STACKS - 模型堆栈配置
 *
 * 统一使用国内可直连的模型服务
 * - router: deepseek-v4-flash (快速响应，意图识别)
 * - reasoning: deepseek-v4-pro (复杂推理与工具调用)
 * - vision: qwen-vl-max (通义千问视觉模型)
 */
export const MODEL_STACKS: Record<RegionStack, ModelStackConfig> = {
    CN: {
        router: 'deepseek-v4-flash',
        reasoning: 'deepseek-v4-pro',
        vision: 'qwen-vl-max',
        thinking: 'deepseek-v4-pro',
    },
    // GLOBAL 堆栈也使用国内模型，保持兼容性
    GLOBAL: {
        router: 'deepseek-v4-flash',
        reasoning: 'deepseek-v4-pro',
        vision: 'qwen-vl-max',
        thinking: 'deepseek-v4-pro',
    },
}

/**
 * 每个角色的降级模型链。主模型不可用时按顺序尝试 fallback。
 *
 * 当前策略：
 * - DeepSeek V4 作为主模型族
 * - Qwen 保留为稳定降级方案
 * - vision 本身以 Qwen 为主，不额外降级到文本模型
 */
export const MODEL_FALLBACK_STACKS: Record<RegionStack, ModelFallbackStackConfig> = {
    CN: {
        router: ['qwen-turbo', 'qwen-max'],
        reasoning: ['qwen-max', 'deepseek-chat'],
        thinking: ['qwen-max-thinking', 'qwen-max'],
        vision: [],
    },
    GLOBAL: {
        router: ['qwen-turbo', 'qwen-max'],
        reasoning: ['qwen-max', 'deepseek-chat'],
        thinking: ['qwen-max-thinking', 'qwen-max'],
        vision: [],
    },
}

// ============================================
// Model Metadata
// ============================================

export const MODEL_INFO: Record<string, ModelInfo> = {
    // Qwen 系列模型
    'qwen-turbo': {
        name: 'Qwen Turbo',
        provider: 'qwen',
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'QWEN_API_KEY',
        maxTokens: 8192,
    },
    'qwen-max': {
        name: 'Qwen Max',
        provider: 'qwen',
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'QWEN_API_KEY',
        maxTokens: 8192,
        supportsLongContext: true,
    },
    'qwen-vl-max': {
        name: 'Qwen VL Max',
        provider: 'qwen',
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'QWEN_API_KEY',
        maxTokens: 8192,
        supportsVision: true,
    },
    // 🆕 Qwen Thinking 模型（支持思考过程输出）
    // 使用 qwen3-max，通过 enable_thinking=true 启用思考模式
    'qwen-max-thinking': {
        name: 'Qwen3 Max (Thinking)',
        provider: 'qwen',
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'QWEN_API_KEY',
        maxTokens: 16384,
        supportsLongContext: true,
        apiModelName: 'qwen3-max',  // 实际调用的 API 模型名称
    },
    // DeepSeek 系列模型
    'deepseek-v4-flash': {
        name: 'DeepSeek V4 Flash',
        provider: 'deepseek',
        baseURL: 'https://api.deepseek.com/v1',
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        maxTokens: 65536,
        supportsLongContext: true,
    },
    'deepseek-v4-pro': {
        name: 'DeepSeek V4 Pro',
        provider: 'deepseek',
        baseURL: 'https://api.deepseek.com/v1',
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        maxTokens: 65536,
        supportsLongContext: true,
    },
    'deepseek-chat': {
        name: 'DeepSeek V3',
        provider: 'deepseek',
        baseURL: 'https://api.deepseek.com/v1',
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        maxTokens: 8192,
        supportsLongContext: true,
    },
    // 豆包系列模型
    'doubao-seed-1-8': {
        name: 'Doubao Seed 1.8',
        provider: 'doubao',
        baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
        apiKeyEnv: 'DOUBAO_API_KEY',
        maxTokens: 4096,
        supportsLongContext: true,
        supportsVision: true,
    },
}

// ============================================
// Region Stack Metadata (for UI)
// ============================================

export const REGION_STACK_INFO: Record<RegionStack, {
    label: string
    description: string
    icon: string
    features: string[]
}> = {
    CN: {
        label: '中国标准版',
        description: '使用国内可直连的模型服务，延迟低，稳定性好',
        icon: '🇨🇳',
        features: ['低延迟', '国内直连', '中文优化'],
    },
    GLOBAL: {
        label: '国际兼容版',
        description: '使用国内模型，保持接口兼容',
        icon: '🌐',
        features: ['低延迟', '国内直连', '中文优化'],
    },
}

// ============================================
// Helper Functions
// ============================================

/**
 * 获取指定区域和角色的模型名称
 * 
 * @param stack - 区域堆栈 ('CN' | 'GLOBAL')
 * @param role - 模型角色 ('router' | 'reasoning' | 'vision')
 * @returns 模型名称字符串
 * 
 * @example
 * getModel('CN', 'router') // => 'deepseek-v4-flash'
 * getModel('GLOBAL', 'reasoning') // => 'deepseek-v4-pro'
 */
export function getModel(stack: RegionStack, role: ModelRole): string {
    return MODEL_STACKS[stack][role]
}

export function getModelFallbacks(stack: RegionStack, role: ModelRole): string[] {
    return MODEL_FALLBACK_STACKS[stack][role] ?? []
}

/**
 * 获取模型的详细信息
 * 
 * @param modelName - 模型名称
 * @returns 模型信息对象
 */
export function getModelInfo(modelName: string): ModelInfo | undefined {
    return MODEL_INFO[modelName]
}

/**
 * 获取指定区域和角色的模型完整配置
 * 
 * @param stack - 区域堆栈
 * @param role - 模型角色
 * @returns 模型信息对象
 */
export function getModelConfig(stack: RegionStack, role: ModelRole): ModelInfo | undefined {
    const modelName = getModel(stack, role)
    return getModelInfo(modelName)
}

function isModelAvailable(modelName: string): boolean {
    const info = getModelInfo(modelName)
    if (!info) return false
    return !!process.env[info.apiKeyEnv]
}

export function resolveModelForRole(
    stack: RegionStack,
    role: ModelRole,
    options?: { requireAvailable?: boolean }
): string {
    const primaryModel = getModel(stack, role)
    const candidates = [primaryModel, ...getModelFallbacks(stack, role)]

    if (options?.requireAvailable === false) {
        return primaryModel
    }

    return candidates.find(isModelAvailable) ?? primaryModel
}

function isQwenThinkingModel(modelName: string, modelInfo?: ModelInfo): boolean {
    const actualModelName = modelInfo?.apiModelName || modelName
    return modelName === 'qwen-max-thinking'
        || actualModelName === 'qwen3-max'
        || actualModelName.startsWith('qwen3-max')
        || actualModelName.startsWith('qwq-')
}

function isDeepSeekV4Model(modelName: string, modelInfo?: ModelInfo): boolean {
    const actualModelName = modelInfo?.apiModelName || modelName
    return actualModelName.startsWith('deepseek-v4-')
}

function getModelExecutionFamily(modelName: string, modelInfo?: ModelInfo): ModelExecutionFamily {
    if (isDeepSeekV4Model(modelName, modelInfo)) {
        return 'deepseek-v4'
    }

    if (isQwenThinkingModel(modelName, modelInfo)) {
        return 'qwen-thinking'
    }

    return 'openai-compatible'
}

export function getModelExecutionProfile(
    modelName: string,
    modelRole: ModelRole,
    options?: {
        hasToolCalls?: boolean
        stack?: RegionStack
    }
): ModelExecutionProfile | undefined {
    const modelInfo = getModelInfo(modelName)
    if (!modelInfo) return undefined

    const hasToolCalls = options?.hasToolCalls ?? false
    const actualModelName = modelInfo.apiModelName || modelName
    const family = getModelExecutionFamily(modelName, modelInfo)
    const stack = options?.stack ?? (process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN')

    if (family === 'deepseek-v4') {
        return {
            family,
            modelName,
            actualModelName,
            provider: modelInfo.provider,
            modelRole,
            providerOptions: providerOptionsFor('deepseek', {
                thinking: { type: modelRole === 'thinking' && !hasToolCalls ? 'enabled' : 'disabled' },
                ...(modelRole === 'thinking' && !hasToolCalls ? { reasoningEffort: 'max' } : {}),
            }),
            jsonOutputMode: 'json_object',
            toolPolicy: {
                disableThinkingForTools: true,
            },
            fallbackModels: getModelFallbacks(stack, modelRole),
        }
    }

    if (family === 'qwen-thinking') {
        return {
            family,
            modelName,
            actualModelName,
            provider: modelInfo.provider,
            modelRole,
            providerOptions: hasToolCalls
                ? undefined
                : providerOptionsFor(modelInfo.provider, {
                    enable_thinking: true,
                    thinking_budget: 8192,
                }),
            jsonOutputMode: 'prompt_only',
            toolPolicy: {
                disableThinkingForTools: true,
            },
            fallbackModels: getModelFallbacks(stack, modelRole),
        }
    }

    return {
        family,
        modelName,
        actualModelName,
        provider: modelInfo.provider,
        modelRole,
        providerOptions: undefined,
        jsonOutputMode: 'json_object',
        toolPolicy: {
            disableThinkingForTools: false,
        },
        fallbackModels: getModelFallbacks(stack, modelRole),
    }
}

export function getModelProviderOptions(
    modelName: string,
    modelRole: ModelRole,
    hasToolCalls = false
): ModelProviderOptions | undefined {
    return getModelExecutionProfile(modelName, modelRole, { hasToolCalls })?.providerOptions
}

/**
 * 检查指定区域堆栈是否可用（API Key 是否配置）
 * 
 * @param stack - 区域堆栈
 * @returns 是否所有必需的 API Key 都已配置
 */
export function isStackAvailable(stack: RegionStack): boolean {
    const stackConfig = MODEL_STACKS[stack]
    const models = Object.values(stackConfig)

    return models.every((modelName) => {
        const info = MODEL_INFO[modelName]
        if (!info) return false
        return !!process.env[info.apiKeyEnv]
    })
}

/**
 * 获取默认的区域堆栈
 * 优先返回 CN，如果 CN 不可用则返回 GLOBAL
 *
 * @returns 默认区域堆栈
 */
export function getDefaultStack(): RegionStack {
    // 优先使用中国堆栈（延迟更低）
    if (isStackAvailable('CN')) return 'CN'
    if (isStackAvailable('GLOBAL')) return 'GLOBAL'
    // 默认返回 CN
    return 'CN'
}

// ============================================
// Model Instance Creation
// ============================================

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'

/**
 * 创建模型实例
 * 根据区域堆栈和模型角色创建对应的 AI SDK 模型实例
 *
 * @param modelRole - 模型角色 ('router' | 'reasoning' | 'vision')
 * @param stack - 可选的区域堆栈，默认从环境变量读取
 * @returns AI SDK 模型实例
 *
 * @example
 * const model = createModelInstance('reasoning')
 * const result = await streamText({ model, messages: [...] })
 */
export function createModelInstance(
    modelRole: ModelRole = 'reasoning',
    stack?: RegionStack
) {
    // 确定区域堆栈
    const regionStack = stack ?? (process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN')
    const modelName = resolveModelForRole(regionStack, modelRole)
    return createModelInstanceByName(modelName)
}

export function createModelInstanceByName(modelName: string) {
    const info = getModelInfo(modelName)

    if (!info) {
        throw new Error(`Model configuration not found for ${modelName}`)
    }

    // 使用 OpenAI 兼容接口（Qwen 和 DeepSeek 都支持）
    // 注意：需要使用 .chatModel() 创建 Chat Completions 模型
    // 而非默认的 Responses API（国内服务不支持）
    const openaiCompatible = createOpenAICompatible({
        name: info.provider,
        apiKey: process.env[info.apiKeyEnv],
        baseURL: info.baseURL,
    })

    // 显式使用 .chatModel() 方法创建 Chat Completions 模型
    // 如果配置了 apiModelName，使用它来调用 API（例如 qwen3-max）
    const actualModelName = info.apiModelName || modelName
    return openaiCompatible.chatModel(actualModelName)
}

// ============================================
// Threshold Configuration
// ============================================

export const CONFIDENCE_THRESHOLDS = {
    /** 高置信度 - 直接执行 */
    HIGH: 0.85,
    /** 中置信度 - 执行但记录 */
    MEDIUM: 0.60,
    /** 低置信度 - 需要用户确认 */
    LOW: 0.40,
} as const

/** 规则匹配阈值 - 高于此值直接使用规则结果 */
export const RULE_MATCH_THRESHOLD = 0.85

/** Circuit Breaker Configuration */
export const CIRCUIT_BREAKER_CONFIG = {
    failureThreshold: 5, // 连续失败次数阈值
    resetTimeout: 30000, // 熔断重置时间 (ms)
}

// ============================================
// Environment Validation
// ============================================

export function validateEnv() {
    const requiredVars = [
        'DATABASE_URL',
        // 'DASHSCOPE_API_KEY', // Optional if QWEN_API_KEY is present
    ]

    const missing = requiredVars.filter(key => !process.env[key])

    // Check for at least one AI provider key
    if (!process.env.DASHSCOPE_API_KEY && !process.env.QWEN_API_KEY && !process.env.DEEPSEEK_API_KEY && !process.env.OPENAI_API_KEY) {
        missing.push('AI_PROVIDER_API_KEY (DASHSCOPE_API_KEY, QWEN_API_KEY, DEEPSEEK_API_KEY, or OPENAI_API_KEY)')
    }

    if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
    }

    return true
}
