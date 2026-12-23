/**
 * AI Model Router
 * Automatically selects the best model based on user intent
 * 统一使用国内模型：Qwen、DeepSeek、豆包
 */

export type ModelProvider = 'deepseek' | 'deepseek-flash' | 'qwen' | 'qwen-vl' | 'qwen-235b' | 'qwen-turbo' | 'doubao'

export function getDefaultProvider(): ModelProvider {
    // 优先级: DeepSeek V4 Pro > V4 Flash > Qwen > 豆包
    const providers: ModelProvider[] = ['deepseek', 'deepseek-flash', 'qwen', 'qwen-turbo', 'doubao']

    for (const provider of providers) {
        if (isProviderConfigured(provider)) {
            return provider
        }
    }

    // Fallback to deepseek
    return 'deepseek'
}

export interface ModelConfig {
    provider: ModelProvider
    model: string
    baseURL: string
    apiKeyEnv: string
    maxTokens: number
    temperature: number
}

// Model configurations for different providers
const MODEL_CONFIGS: Record<ModelProvider, ModelConfig> = {
    deepseek: {
        provider: 'deepseek',
        model: 'deepseek-v4-pro',
        baseURL: 'https://api.deepseek.com/v1',
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        maxTokens: 65536,
        temperature: 0.7,
    },
    'deepseek-flash': {
        provider: 'deepseek-flash',
        model: 'deepseek-v4-flash',
        baseURL: 'https://api.deepseek.com/v1',
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        maxTokens: 65536,
        temperature: 0.7,
    },
    qwen: {
        provider: 'qwen',
        model: 'qwen-max',  // Qwen3 系列，支持 Function Calling
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'DASHSCOPE_API_KEY',
        maxTokens: 8192,
        temperature: 0.7,
    },
    'qwen-turbo': {
        provider: 'qwen-turbo',
        model: 'qwen-turbo',  // Qwen Turbo，快速响应
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'DASHSCOPE_API_KEY',
        maxTokens: 8192,
        temperature: 0.7,
    },
    'qwen-vl': {
        provider: 'qwen-vl',
        model: 'qwen-vl-max',  // Qwen-VL 视觉语言模型
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'DASHSCOPE_API_KEY',
        maxTokens: 8192,
        temperature: 0.7,
    },
    'qwen-235b': {
        provider: 'qwen-235b',
        model: 'qwen3-235b-a22b',  // Qwen3 235B 超大参数推理模型
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKeyEnv: 'DASHSCOPE_API_KEY',
        maxTokens: 8192,
        temperature: 0.7,
    },
    doubao: {
        provider: 'doubao',
        model: 'doubao-seed-1-8-251228',  // 豆包 Seed 1.8 模型
        baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
        apiKeyEnv: 'DOUBAO_API_KEY',
        maxTokens: 4096,
        temperature: 0.7,
    },
}

// Intent patterns for model selection
const INTENT_PATTERNS: Record<string, ModelProvider> = {
    // DeepSeek V4 Pro - 工具调用、代码、JSON、逻辑推理
    '工具': 'deepseek',
    '执行': 'deepseek',
    '修改文档': 'deepseek',
    '编辑': 'deepseek',
    '添加': 'deepseek',
    '创建项目': 'deepseek',
    '创建任务': 'deepseek',
    '创建文档': 'deepseek',
    '新建文档': 'deepseek',
    '新建': 'deepseek',
    'prd': 'deepseek',
    '周报': 'deepseek',
    'code': 'deepseek',
    '代码': 'deepseek',
    'json': 'deepseek',
    '数据': 'deepseek',
    '分析': 'deepseek',
    '计算': 'deepseek',
    '逻辑': 'deepseek',
    '报表': 'deepseek',

    // DeepSeek V4 Flash - 快速写作、总结、轻量任务
    '写作': 'deepseek-flash',
    '润色': 'deepseek-flash',
    '翻译': 'deepseek-flash',
    '文案': 'deepseek-flash',
    '公文': 'deepseek-flash',
    '邮件': 'deepseek-flash',
    '总结': 'deepseek-flash',
    '摘要': 'deepseek-flash',

    // 豆包 - 长文档、视觉任务
    '长文': 'doubao',
    '文档分析': 'doubao',
    '全文': 'doubao',
    '图片': 'doubao',
    '看图': 'doubao',
    '识别': 'doubao',
}

/**
 * Analyze user intent and select appropriate model
 */
export function selectModel(intent: string): ModelConfig {
    const lowerIntent = intent.toLowerCase()

    // Check for matching patterns
    for (const [pattern, provider] of Object.entries(INTENT_PATTERNS)) {
        if (lowerIntent.includes(pattern)) {
            // 确保该 provider 已配置
            if (isProviderConfigured(provider)) {
                return MODEL_CONFIGS[provider]
            }
        }
    }

    // 使用默认可用的 provider
    return MODEL_CONFIGS[getDefaultProvider()]
}

/**
 * Get model config by provider name
 */
export function getModelConfig(provider: ModelProvider): ModelConfig {
    return MODEL_CONFIGS[provider]
}

/**
 * Get all available model configs
 */
export function getAllModelConfigs(): Record<ModelProvider, ModelConfig> {
    return MODEL_CONFIGS
}

/**
 * Check if API key is configured for a provider
 */
export function isProviderConfigured(provider: ModelProvider): boolean {
    const config = MODEL_CONFIGS[provider]
    return !!process.env[config.apiKeyEnv]
}
