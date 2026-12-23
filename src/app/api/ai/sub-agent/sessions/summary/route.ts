/**
 * Sub-Agent Session Summary API
 * 使用 AI 生成会话摘要
 */

import { NextResponse } from 'next/server'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { auth } from '@/auth'
import { getSession, updateSession } from '@/lib/ai/agents'
import { generateText } from 'ai'
import { getModelInfo, getModelProviderOptions, resolveModelForRole } from '@/lib/ai/config'

export const runtime = 'nodejs'

/**
 * 获取用于摘要生成的模型
 * 使用 router 角色的模型（快速、低成本）
 */
function getSummaryModel() {
  const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
  const modelName = resolveModelForRole(stack, 'router')
  const modelInfo = getModelInfo(modelName)

  if (!modelInfo) {
    throw new Error(`Model info not found: ${modelName}`)
  }

  const apiKey = process.env[modelInfo.apiKeyEnv]
  if (!apiKey) {
    throw new Error(`API key not configured: ${modelInfo.apiKeyEnv}`)
  }

  const client = createOpenAICompatible({
    name: modelInfo.provider,
    baseURL: modelInfo.baseURL,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  })

  return {
    instance: client.chatModel(modelInfo.apiModelName || modelName),
    modelName,
  }
}

/**
 * POST /api/ai/sub-agent/sessions/summary
 * 为会话生成 AI 摘要
 */
export async function POST(req: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: '请先登录' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const { sessionId } = body

    if (!sessionId) {
      return NextResponse.json(
        { error: '会话 ID 不能为空' },
        { status: 400 }
      )
    }

    // 获取会话
    const targetSession = await getSession(sessionId)
    if (!targetSession) {
      return NextResponse.json(
        { error: '会话不存在' },
        { status: 404 }
      )
    }

    if (targetSession.userId !== session.user.id) {
      return NextResponse.json(
        { error: '无权操作此会话' },
        { status: 403 }
      )
    }

    // 获取对话内容 (排除 system 消息)
    const conversationMessages = targetSession.messages
      .filter(m => m.role !== 'system')
      .slice(0, 20) // 最多取前 20 条消息

    if (conversationMessages.length === 0) {
      return NextResponse.json({
        success: true,
        summary: '新对话',
      })
    }

    // 构建对话文本
    const conversationText = conversationMessages
      .map(m => `${m.role === 'user' ? '用户' : 'AI'}: ${m.content.slice(0, 500)}`)
      .join('\n')

    // 使用 AI 生成摘要
    const model = getSummaryModel()

    const { text: summary } = await generateText({
      model: model.instance,
      system: `你是一个对话摘要生成器。请根据以下对话内容，生成一个简短的标题（不超过30个字符）。
要求：
1. 标题要简洁明了，概括对话的主要主题
2. 使用中文
3. 不要使用引号或其他标点符号包裹
4. 直接输出标题文本，不要有任何前缀或解释`,
      prompt: `对话内容：\n${conversationText}\n\n请生成标题：`,
      providerOptions: getModelProviderOptions(model.modelName, 'router'),
    })

    // 清理摘要文本
    const cleanSummary = summary
      .trim()
      .replace(/^["'「『]|["'」』]$/g, '') // 移除引号
      .slice(0, 50) // 限制长度

    // 更新会话摘要和标题
    await updateSession(sessionId, {
      title: cleanSummary,
      summary: cleanSummary,
    })

    console.log('[Session Summary API] Generated summary:', {
      sessionId,
      summary: cleanSummary,
    })

    return NextResponse.json({
      success: true,
      summary: cleanSummary,
    })
  } catch (error) {
    console.error('[Session Summary API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '生成摘要失败' },
      { status: 500 }
    )
  }
}
