
import { type ModelMessage, streamText, stepCountIs, Tool } from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { auth } from '@/auth'
import { getModel, getModelInfo, getModelProviderOptions, resolveModelForRole } from '@/lib/ai/config'
import { logUsageFromSDK } from '@/lib/ai/usage-logger'

export const maxDuration = 60 // 1 minute max duration

// Helper to create model instance based on configuration
function createModelInstance(modelRole: 'router' | 'reasoning' | 'vision' = 'reasoning') {
    // Determine stack - default to CN if not specified
    const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
    const modelName = resolveModelForRole(stack, modelRole)
    const info = getModelInfo(modelName)

    if (!info) {
        throw new Error(`Model configuration not found for ${modelName}`)
    }

    const openai = createOpenAICompatible({
        name: info.provider,
        apiKey: process.env[info.apiKeyEnv],
        baseURL: info.baseURL
    })

    return openai.chatModel(info.apiModelName || modelName)
}

export async function POST(req: Request) {
    // 记录请求开始时间
    const requestStartTime = Date.now()

    try {
        const session = await auth()
        if (!session?.user?.id) {
            return new Response('Unauthorized', { status: 401 })
        }

        const userId = session.user.id

        const {
            skillId,
            systemPrompt,
            tools: toolNames = [],
            userMessage,
            modelRole,
            firstName, // Optional context
            context // 新增：当前上下文信息
        } = await req.json()

        if (!userMessage) {
            return new Response('Missing userMessage', { status: 400 })
        }

        // 1. Select Model
        const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
        const modelName = resolveModelForRole(stack, modelRole || 'reasoning')
        const modelInfo = getModelInfo(modelName)

        if (!modelInfo) {
            throw new Error(`Model configuration not found for ${modelName}`)
        }

        const model = createModelInstance(modelRole || 'reasoning')

        // 2. Prepare Tools
        // 所有Tools已被移除，暂时使用空工具集
        const activeTools: Record<string, Tool> = {}

        // 3. Construct Context with Context Injection
        // 构建上下文注入指令
        let contextInstruction = ''
        if (context && (context.projectId || context.docId || context.clientId)) {
            contextInstruction = `
[CURRENT CONTEXT]
${context.type ? `Context Type: ${context.type}` : ''}
${context.projectId ? `Project ID: ${context.projectId}` : ''}
${context.docId ? `Document ID: ${context.docId}` : ''}
${context.clientId ? `Client ID: ${context.clientId}` : ''}

You are working within this context. Any creation actions (e.g., createTask, createDocument) should default to these IDs unless the user specifies otherwise.
If creating a task and no projectId is specified in the user's request, use the Project ID above.
If editing a document and no docId is specified, use the Document ID above.
`
        }

        // 合并 System Prompt 和上下文指令
        const enhancedSystemPrompt = contextInstruction
            ? `${systemPrompt || 'You are a helpful expert assistant.'}\n\n${contextInstruction}`
            : systemPrompt || 'You are a helpful expert assistant.'

        const contextMessages: ModelMessage[] = [
            {
                role: 'system',
                content: enhancedSystemPrompt
            },
            {
                role: 'user',
                content: userMessage
            }
        ]

        // 4. Stream Execution
        const result = streamText({
            model,
            messages: contextMessages,
            tools: activeTools,
            stopWhen: [stepCountIs(10)],
            temperature: 0.2,
            providerOptions: getModelProviderOptions(modelName, modelRole || 'reasoning', Object.keys(activeTools).length > 0),
            onFinish: async (event) => {
                // Token 使用量记录
                if (event.usage) {
                    logUsageFromSDK(event.usage, {
                        userId,
                        workspaceId: context?.workspaceId || undefined,
                        model: modelName,
                        provider: modelInfo.provider,
                        latency: Date.now() - requestStartTime,
                        source: 'sub_agent',
                    })
                }
            },
        })

        // 构建自定义流式响应，包含工具调用信息
        const encoder = new TextEncoder()
        const stream = new ReadableStream({
            async start(controller) {
                try {
                    for await (const part of result.fullStream) {
                        if (part.type === 'text-delta') {
                            const text = (part as any).text || (part as any).textDelta || ''
                            controller.enqueue(encoder.encode(`0:${JSON.stringify(text)}\n`))
                        } else if (part.type === 'tool-call') {
                            const toolPart = part as any
                            controller.enqueue(encoder.encode(`9:${JSON.stringify({
                                toolCallId: toolPart.toolCallId,
                                toolName: toolPart.toolName,
                                args: toolPart.args || toolPart.input,
                            })}\n`))
                        } else if (part.type === 'tool-result') {
                            const resultPart = part as any
                            const toolResult = resultPart.result || resultPart.output
                            controller.enqueue(encoder.encode(`a:${JSON.stringify({
                                toolCallId: resultPart.toolCallId,
                                result: toolResult,
                            })}\n`))
                        } else if (part.type === 'finish') {
                            const finishPart = part as any
                            controller.enqueue(encoder.encode(`d:${JSON.stringify({
                                finishReason: finishPart.finishReason,
                            })}\n`))
                        }
                    }
                    controller.close()
                } catch (error) {
                    console.error('[SubAgent] Stream processing error:', error)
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
        console.error('[SubAgent] Error:', error)
        return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : 'Internal Server Error' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        )
    }
}
