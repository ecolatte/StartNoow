/**
 * Sub-Agent API Route
 * 
 * 专门用于执行 Skill 子智能体的 API
 * 与主 chat API 分离，使用独立的 System Prompt 和工具集
 * 
 * 参考 Anthropic Orchestrator-Workers 模式设计
 */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { streamText, stepCountIs } from 'ai'
import { auth } from '@/auth'
import {
    type RegionStack,
    type ModelRole,
    getModel,
    getModelInfo,
    getDefaultStack,
    getModelProviderOptions,
    resolveModelForRole,
    type ModelInfo
} from '@/lib/ai/config'
import { resolveEnterpriseLibraryAgentType } from '@/lib/enterprise-library/agent-access'
import type { OperationScope } from '@/lib/ai/operation-scope'
import { getAdaptedTools, type ToolExecutionContext } from '@/lib/ai/tools'
import { logUsageFromSDK } from '@/lib/ai/usage-logger'

// ============================================
// Model Instance Creation
// ============================================

function createModelFromInfo(modelInfo: ModelInfo, modelName: string) {
    const apiKey = process.env[modelInfo.apiKeyEnv]

    if (!apiKey) {
        throw new Error(`API key not configured: ${modelInfo.apiKeyEnv}`)
    }

    // 🆕 使用 apiModelName（如果设置）或配置键作为实际 API 调用的模型名称
    const actualModelName = modelInfo.apiModelName || modelName

    // 所有国内模型都使用 OpenAI 兼容接口
    const client = createOpenAICompatible({
        name: modelInfo.provider,
        baseURL: modelInfo.baseURL,
        headers: {
            Authorization: `Bearer ${apiKey}`,
        },
    })
    return client.chatModel(actualModelName)
}

// ============================================
// Request/Response Types
// ============================================

interface SubAgentRequest {
    skillId: string
    systemPrompt: string
    tools: string[]
    userMessage: string
    workspaceId: string
    modelRole?: ModelRole
    knowledge?: {
        context?: string[]
        searchScope?: 'restricted' | 'global'
    }
    context?: {
        type?: string
        projectId?: string
        docId?: string
        clientId?: string
        workspaceId?: string
        operationScope?: OperationScope
        extra?: any
    }
}

// ============================================
// Main Handler
// ============================================

export const maxDuration = 120  // 子智能体可能需要更长时间

export async function POST(req: Request) {
    // 记录请求开始时间
    const requestStartTime = Date.now()

    try {
        // 认证检查
        const session = await auth()
        if (!session?.user?.id) {
            return new Response(
                JSON.stringify({ error: 'Unauthorized' }),
                { status: 401, headers: { 'Content-Type': 'application/json' } }
            )
        }

        const body: SubAgentRequest = await req.json()
        const {
            skillId,
            systemPrompt,
            tools: allowedToolNames,
            userMessage,
            modelRole = 'thinking',  // 🆕 默认使用 thinking 模型
            knowledge,
            context,
        } = body

        // 兼容性处理：如果根级别没有 workspaceId，尝试从 context 中获取
        const workspaceId = body.workspaceId || context?.workspaceId || context?.extra?.workspaceId

        console.log('[Sub-Agent API] Starting execution:', {
            skillId,
            modelRole,
            toolCount: allowedToolNames.length,
            hasKnowledge: !!knowledge?.context?.length,
            hasContext: !!context
        })

        // ============================================
        // Step 1: 选择模型
        // ============================================

        const regionStack: RegionStack = getDefaultStack()
        const modelName = resolveModelForRole(regionStack, modelRole)
        const modelInfo = getModelInfo(modelName)

        if (!modelInfo) {
            return new Response(
                JSON.stringify({ error: `Model not found: ${modelName}` }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            )
        }

        const model = createModelFromInfo(modelInfo, modelName)

        // ============================================
        // Step 2: 构建工具集
        // ============================================

        // 构建工具执行上下文
        const toolContext: ToolExecutionContext = {
            userId: session.user.id,
            workspaceId: workspaceId,
            agentType: resolveEnterpriseLibraryAgentType(
                context?.extra?.enterpriseLibraryAgentType,
                context?.extra?.activeRoleId,
                context?.extra?.agentType,
                context?.extra?.legacyEnterpriseLibraryAgentType,
            ) ?? undefined,
            sessionId: skillId,
            metadata: {
                userMessage,
                operationScope: context?.operationScope,
                projectId: context?.projectId, // 传递项目上下文给工具
                activeSkillId: skillId,
                enterpriseLibraryAgentType: resolveEnterpriseLibraryAgentType(
                    context?.extra?.enterpriseLibraryAgentType,
                    context?.extra?.activeRoleId,
                    context?.extra?.agentType,
                    context?.extra?.legacyEnterpriseLibraryAgentType,
                ) ?? undefined,
            },
        }

        // 使用工具适配器获取 AI SDK 兼容的工具集
        const filteredTools = allowedToolNames.length > 0
            ? getAdaptedTools(allowedToolNames, toolContext)
            : {}

        console.log('[Sub-Agent API] Filtered tools:', Object.keys(filteredTools))

        // ============================================
        // Step 3: 构建增强的 System Prompt
        // ============================================

        let enhancedPrompt = systemPrompt

        // 3.1 注入业务上下文 (Context Injection)
        if (context && (context.projectId || context.docId || context.clientId)) {
            enhancedPrompt += `\n\n## 当前工作上下文\n`
            if (context.type) enhancedPrompt += `当前场景: ${context.type}\n`
            if (context.projectId) enhancedPrompt += `Project ID: ${context.projectId}\n`
            if (context.docId) enhancedPrompt += `Document ID: ${context.docId}\n`
            if (context.clientId) enhancedPrompt += `Client ID: ${context.clientId}\n`

            enhancedPrompt += `\n注意：你正在此上下文中工作。创建任务或文档时，除非用户明确指定其他位置，否则应默认使用上述 ID。\n`
        }

        // 3.2 添加知识库上下文信息
        if (knowledge?.context && knowledge.context.length > 0) {
            enhancedPrompt += `\n\n## 知识库绑定\n你可以访问以下知识库：${knowledge.context.join(', ')}\n`
            if (knowledge.searchScope === 'restricted') {
                enhancedPrompt += '注意：搜索范围仅限于上述知识库，不可使用全局搜索。\n'
            }
        }

        // 3.3 添加当前时间
        const now = new Date()
        const timeStr = now.toLocaleString('zh-CN', {
            timeZone: 'Asia/Shanghai',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        })
        enhancedPrompt += `\n\n## 当前时间\n${timeStr} (ISO: ${now.toISOString()})`

        // ============================================
        // Step 4: 执行流式推理
        // ============================================

        const hasToolCalls = Object.keys(filteredTools).length > 0
        const providerOptions = getModelProviderOptions(modelName, modelRole, hasToolCalls)

        console.log('[Sub-Agent API] Model config:', {
            configKey: modelName,
            actualModel: modelInfo.apiModelName || modelName,
            providerOptions,
        })

        const result = await streamText({
            model,
            system: enhancedPrompt,
            messages: [{ role: 'user', content: userMessage }],
            tools: filteredTools,
            toolChoice: 'auto',
            stopWhen: [stepCountIs(10)],  // 子智能体可以执行更多步骤
            temperature: 0.3,
            providerOptions,
            onStepFinish: (step) => {
                console.log('[Sub-Agent API] Step finished:', {
                    skillId,
                    text: step.text?.slice(0, 50),
                    toolCalls: step.toolCalls?.map(tc => tc.toolName),
                })
            },
        })

        // ============================================
        // Step 5: 构建流式响应
        // ============================================

        const encoder = new TextEncoder()

        // 🔧 FIX: 过滤模型泄露的函数调用标记（支持流式分片）
        const functionCallTagRegex = /<function=[^>]*>\s*(?:<parameter=[^>]*>\s*[\s\S]*?<\/parameter>\s*)*<\/function>/g
        const openFunctionCallRegex = /<function=[^>]*>[\s\S]*$/g
        const parameterTagRegex = /<parameter=[^>]*>\s*[\s\S]*?<\/parameter>/g
        const openParameterTagRegex = /<parameter=[^>]*>[\s\S]*$/g
        const orphanFunctionOrParameterTagsRegex = /<\/?function[^>]*>|<\/?parameter[^>]*>/g
        const trailingPartialTagRegex = /<(?:funct(?:ion(?:=[^>]*)?)?|param(?:eter(?:=[^>]*)?)?|\/funct(?:ion)?|\/param(?:eter)?)$/g
        let rawTextBuffer = ''
        let emittedSanitizedLength = 0

        function sanitizeAssistantText(text: string): string {
            let sanitized = text
            sanitized = sanitized.replace(functionCallTagRegex, '')
            sanitized = sanitized.replace(openFunctionCallRegex, '')
            sanitized = sanitized.replace(parameterTagRegex, '')
            sanitized = sanitized.replace(openParameterTagRegex, '')
            sanitized = sanitized.replace(orphanFunctionOrParameterTagsRegex, '')
            sanitized = sanitized.replace(trailingPartialTagRegex, '')
            return sanitized
        }

        const stream = new ReadableStream({
            async start(controller) {
                try {
                    for await (const part of result.fullStream) {
                        // 🔍 调试：打印非 text-delta 类型
                        if (part.type !== 'text-delta') {
                            console.log('[Sub-Agent API] 📦 Stream part type:', part.type)
                        }

                        // 🆕 处理 Qwen Thinking/Reasoning 内容
                        if (part.type === 'reasoning-delta') {
                            const reasoningPart = part as any
                            const reasoningText = reasoningPart.textDelta || reasoningPart.text || ''
                            if (reasoningText) {
                                controller.enqueue(encoder.encode(`r:${JSON.stringify(reasoningText)}\n`))
                            }
                        } else if (part.type === 'text-delta') {
                            const text = (part as any).text || (part as any).textDelta || ''
                            rawTextBuffer += text

                            const sanitizedText = sanitizeAssistantText(rawTextBuffer)
                            if (sanitizedText.length < emittedSanitizedLength) {
                                emittedSanitizedLength = sanitizedText.length
                            }

                            const safeDelta = sanitizedText.slice(emittedSanitizedLength)
                            if (!safeDelta) continue

                            emittedSanitizedLength = sanitizedText.length
                            controller.enqueue(encoder.encode(`0:${JSON.stringify(safeDelta)}\n`))
                        } else if (part.type === 'tool-call') {
                            const toolPart = part as any
                            controller.enqueue(encoder.encode(`9:${JSON.stringify({
                                toolCallId: toolPart.toolCallId,
                                toolName: toolPart.toolName,
                                args: toolPart.args || toolPart.input,
                            })}\n`))
                        } else if (part.type === 'tool-result') {
                            const resultPart = part as any
                            controller.enqueue(encoder.encode(`a:${JSON.stringify({
                                toolCallId: resultPart.toolCallId,
                                result: resultPart.result || resultPart.output,
                            })}\n`))
                        } else if (part.type === 'finish') {
                            const finishPart = part as any

                            // Token 使用量记录
                            if (finishPart.usage) {
                                logUsageFromSDK(finishPart.usage, {
                                    userId: session.user.id,
                                    workspaceId: workspaceId || undefined,
                                    model: modelName,
                                    provider: modelInfo.provider,
                                    latency: Date.now() - requestStartTime,
                                    source: 'skill_runner',
                                })
                            }

                            controller.enqueue(encoder.encode(`d:${JSON.stringify({
                                finishReason: finishPart.finishReason,
                                skillId,
                            })}\n`))
                        }
                    }
                    controller.close()
                } catch (error) {
                    console.error('[Sub-Agent API] Stream error:', error)
                    controller.error(error)
                }
            }
        })

        return new Response(stream, {
            headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Transfer-Encoding': 'chunked',
            },
        })
    } catch (error) {
        console.error('[Sub-Agent API] Error:', error)
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        return new Response(
            JSON.stringify({ error: `Sub-agent execution failed: ${errorMessage}` }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        )
    }
}
