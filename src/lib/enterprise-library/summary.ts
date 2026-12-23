import { generateText } from 'ai'
import { createModelInstance, getModelProviderOptions, resolveModelForRole } from '@/lib/ai/config'
import type { SensitivityLevel } from '@prisma/client'
import { ENTERPRISE_LIBRARY_LIMITS } from './config'

function heuristicSummary(input: {
  title: string
  text: string
  sensitivityLevel: SensitivityLevel
}): string {
  const preview = input.text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600)

  if (!preview) {
    return [
      `这份资料是「${input.title}」。`,
      '当前文件未提取出可摘要的文本内容，可能是图片或解析能力暂未覆盖的文件。',
      `敏感等级为 ${input.sensitivityLevel}，默认按保守策略处理。`,
    ].join('\n')
  }

  return [
    `这份资料是「${input.title}」。`,
    `主要内容预览：${preview}`,
    `敏感等级为 ${input.sensitivityLevel}，AI 使用前需要继续经过权限与场景过滤。`,
  ].join('\n')
}

export async function generateKnowledgeSummary(input: {
  title: string
  text: string
  sensitivityLevel: SensitivityLevel
  tags?: string[]
}): Promise<string> {
  const trimmedText = input.text.trim()
  if (!trimmedText) {
    return heuristicSummary(input)
  }

  const sourceText = trimmedText.slice(0, ENTERPRISE_LIBRARY_LIMITS.maxSummaryInputLength)

  try {
    const stack = (process.env.NEXT_PUBLIC_REGION as 'CN' | 'GLOBAL') || 'GLOBAL'
    const modelName = resolveModelForRole(stack, 'router')
    const model = createModelInstance('router')
    const result = await generateText({
      model,
      providerOptions: getModelProviderOptions(modelName, 'router'),
      system: '你是企业知识库资料分析助手。只输出简洁中文摘要，不要编造文件中没有的信息。',
      prompt: [
        `资料名称：${input.title}`,
        `敏感等级：${input.sensitivityLevel}`,
        input.tags?.length ? `标签：${input.tags.join('、')}` : null,
        '',
        '请按以下结构生成摘要：',
        '1. 这份资料是什么',
        '2. 主要内容',
        '3. 可能适合哪些 AI 员工使用',
        '4. 是否可能包含敏感信息',
        '5. 可抽取的企业资产类型建议',
        '',
        '资料文本：',
        sourceText,
      ].filter(Boolean).join('\n'),
      temperature: 0.2,
    })

    const summary = result.text.trim()
    return summary || heuristicSummary(input)
  } catch (error) {
    console.error('[EnterpriseLibrary] Summary generation failed:', error)
    return heuristicSummary(input)
  }
}

