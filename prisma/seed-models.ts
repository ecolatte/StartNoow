import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const models = [
  // ============================================
  // 国内组 (DOMESTIC) - 国内可直连
  // ============================================
  {
    name: 'DeepSeek V4 Pro',
    modelId: 'deepseek-v4-pro',
    provider: 'DeepSeek',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.435,
    outputPrice: 0.87,
    maxTokens: 1000000,
    description: 'DeepSeek V4 Pro，适合复杂推理、工具调用和智能成员任务',
    priority: 120,
  },
  {
    name: 'DeepSeek V4 Flash',
    modelId: 'deepseek-v4-flash',
    provider: 'DeepSeek',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.14,
    outputPrice: 0.28,
    maxTokens: 1000000,
    description: 'DeepSeek V4 Flash，适合路由、摘要和轻量任务',
    priority: 115,
  },
  {
    name: 'DeepSeek V3',
    modelId: 'deepseek-chat',
    provider: 'DeepSeek',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.14,
    outputPrice: 0.28,
    maxTokens: 64000,
    description: '国产高性价比模型，强推理能力',
    priority: 100,
  },
  {
    name: 'Qwen Turbo',
    modelId: 'qwen-turbo',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.3,
    outputPrice: 0.6,
    maxTokens: 8192,
    description: '通义千问快速响应模型，适合意图识别',
    priority: 90,
  },
  {
    name: 'Qwen Max',
    modelId: 'qwen-max',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.4,
    outputPrice: 1.2,
    maxTokens: 32000,
    description: '通义千问旗舰模型，中文写作优化',
    priority: 80,
  },
  {
    name: 'Qwen3 Max Thinking',
    modelId: 'qwen-max-thinking',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.4,
    outputPrice: 1.2,
    maxTokens: 16384,
    description: '通义千问 Thinking 降级模型，适合 DeepSeek thinking 不可用时保留深度思考能力',
    priority: 78,
  },
  {
    name: 'Qwen VL Max',
    modelId: 'qwen-vl-max',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.5,
    outputPrice: 1.5,
    maxTokens: 8192,
    description: '通义千问视觉模型，支持图像理解',
    priority: 70,
  },
  {
    name: 'Qwen3 VL Plus',
    modelId: 'qwen3-vl-plus',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: true,
    inputPrice: 0.6,
    outputPrice: 1.8,
    maxTokens: 8192,
    description: 'Qwen3 视觉语言模型',
    priority: 60,
  },
  {
    name: 'Qwen3 235B',
    modelId: 'qwen3-235b-a22b',
    provider: 'Alibaba',
    group: 'DOMESTIC' as const,
    enabled: false,
    inputPrice: 1.0,
    outputPrice: 3.0,
    maxTokens: 8192,
    description: 'Qwen3 超大参数推理模型',
    priority: 50,
  },

  // ============================================
  // 国际组 (INTERNATIONAL) - 需要代理
  // ============================================
  {
    name: 'GPT-4o',
    modelId: 'gpt-4o',
    provider: 'OpenAI',
    group: 'INTERNATIONAL' as const,
    enabled: true,
    inputPrice: 2.5,
    outputPrice: 10,
    maxTokens: 128000,
    description: 'OpenAI 旗舰模型，支持多模态和工具调用',
    priority: 100,
  },
  {
    name: 'GPT-4o Mini',
    modelId: 'gpt-4o-mini',
    provider: 'OpenAI',
    group: 'INTERNATIONAL' as const,
    enabled: true,
    inputPrice: 0.15,
    outputPrice: 0.6,
    maxTokens: 128000,
    description: '轻量级模型，性价比高，快速响应',
    priority: 90,
  },
  {
    name: 'Claude 3.5 Sonnet',
    modelId: 'claude-3-5-sonnet-latest',
    provider: 'Anthropic',
    group: 'INTERNATIONAL' as const,
    enabled: true,
    inputPrice: 3,
    outputPrice: 15,
    maxTokens: 200000,
    description: 'Anthropic 最新模型，深度推理能力强',
    priority: 95,
  },
  {
    name: 'Gemini 2.0 Flash',
    modelId: 'gemini-2.0-flash',
    provider: 'Google',
    group: 'INTERNATIONAL' as const,
    enabled: true,
    inputPrice: 0.075,
    outputPrice: 0.3,
    maxTokens: 32768,
    description: 'Google 快速模型，长上下文支持',
    priority: 80,
  },
  {
    name: 'Gemini 3.0 Pro Preview',
    modelId: 'gemini-3-pro-preview',
    provider: 'Google',
    group: 'INTERNATIONAL' as const,
    enabled: false,
    inputPrice: 1.25,
    outputPrice: 5,
    maxTokens: 32768,
    description: 'Google 最新预览版，支持深度思考',
    priority: 70,
  },

  // ============================================
  // 备用组 (BACKUP)
  // ============================================
  {
    name: 'Claude 3 Opus',
    modelId: 'claude-3-opus-20240229',
    provider: 'Anthropic',
    group: 'BACKUP' as const,
    enabled: false,
    inputPrice: 15,
    outputPrice: 75,
    maxTokens: 200000,
    description: 'Anthropic 旗舰模型，复杂任务专用',
    priority: 50,
  },
  {
    name: 'GPT-4 Turbo',
    modelId: 'gpt-4-turbo',
    provider: 'OpenAI',
    group: 'BACKUP' as const,
    enabled: false,
    inputPrice: 10,
    outputPrice: 30,
    maxTokens: 128000,
    description: 'OpenAI 上一代旗舰模型',
    priority: 40,
  },
]

async function main() {
  console.log('开始添加 AI 模型配置...')

  for (const model of models) {
    const existing = await prisma.aiModel.findUnique({
      where: { modelId: model.modelId },
    })

    if (existing) {
      console.log(`更新模型: ${model.name}`)
      await prisma.aiModel.update({
        where: { modelId: model.modelId },
        data: model,
      })
    } else {
      console.log(`创建模型: ${model.name}`)
      await prisma.aiModel.create({
        data: model,
      })
    }
  }

  console.log(`✅ 完成! 共处理 ${models.length} 个模型`)
}

main()
  .catch((e) => {
    console.error('❌ 错误:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
