"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useUIStore } from "@/stores/ui-store"
import { emitAiTaskMutationRefresh, getEditorState } from "@/lib/events"
import type { MentionEntity } from "@/lib/ai/mentions"
import type { ProcessedFile } from "@/lib/utils/file-utils"
import type { ProjectManagerAlertCardData } from "@/lib/ai/project-manager-ui"
import { convertMentionsToMarkdown } from "@/components/layout/mention-menu"
import {
    type ChatAgentIdentity,
    getActiveRoleIdentity,
    getMentionedAiMemberIdentity,
    preferChatAgentIdentity,
    resolveAiMemberRoleId,
} from "@/lib/ai/chat-agent-identity"
import {
    buildFullPath,
    hasSameScopeRoot,
    inferOperationSurface,
    type OperationScope,
} from "@/lib/ai/operation-scope"
import {
    aggregateTaskScheduleDisplayTools,
    getTaskMutationSummary,
    type TaskMutationSummary,
} from "@/components/chat/task-mutation-summary"

// ============================================
// AI Chat Hook - 共享的聊天逻辑
// 可被 AmbientBar 和其他组件使用
// ============================================

export interface ChatMessage {
    id: string
    turnId?: string
    role: 'user' | 'assistant'
    content: string
    toolInvocations?: ToolInvocation[]
    projectManagerCard?: ProjectManagerAlertCardData
    agentId?: string
    agentName?: string
    agentIcon?: string
    showAgentIdentity?: boolean
    /** 执行计划（Planner Agent 生成） */
    executionPlan?: ExecutionPlanData
}

/** 执行计划数据（前端显示用） */
export interface ExecutionPlanData {
    id: string
    goal: string
    steps: ExecutionPlanStep[]
    estimatedDuration: number
    confidence: number
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
}

/** 执行计划步骤 */
export interface ExecutionPlanStep {
    id: string
    order: number
    type: 'skill' | 'tool' | 'sub_plan'
    target: string
    description: string
    status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
    result?: string | { error?: string }
    estimatedDuration?: number
}

export interface ToolInvocation {
    toolCallId?: string
    toolName: string
    args: Record<string, any>
    result?: any
    state: 'pending' | 'result'
}

export interface ThinkingStep {
    id: string
    type: 'thinking' | 'tool_call' | 'tool_result'
    status: 'pending' | 'running' | 'completed' | 'error'
    title: string
    detail?: string
    timestamp: number
    toolName?: string
    mutationSummary?: TaskMutationSummary
}

export interface UseAiChatOptions {
    onToolCall?: (toolName: string, result: any) => void
    onThinkingChange?: (steps: ThinkingStep[]) => void
    onSessionIdChange?: (sessionId: string) => void
}

export function useAiChat(hookOptions: UseAiChatOptions = {}) {
    const pathname = usePathname()
    const searchParams = useSearchParams()

    // 保存回调到 ref 以避免依赖问题
    const hookOptionsRef = React.useRef(hookOptions)
    hookOptionsRef.current = hookOptions

    // UI Store
    const {
        operationScope,
        selectedRegion,
        selectedModel,
        activeAgent,
        getAgentDisplayName,
        getCurrentWorkspaceId,
    } = useUIStore()

    // State
    const [messages, setMessages] = React.useState<ChatMessage[]>([])
    const [isLoading, setIsLoading] = React.useState(false)
    const [isThinking, setIsThinking] = React.useState(false)
    const [thinkingContent, setThinkingContent] = React.useState("")
    const [thinkingSteps, setThinkingSteps] = React.useState<ThinkingStep[]>([])
    const [error, setError] = React.useState<Error | null>(null)

    // 操作域变化追踪 - 用于上下文边界检测
    const lastOperationScopeRef = React.useRef<OperationScope | null>(null)

    // AbortController
    const abortControllerRef = React.useRef<AbortController | null>(null)

    // 停止生成
    const stopGeneration = React.useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort()
        }
    }, [])

    const dispatchRefreshHint = React.useCallback((refresh: any) => {
        if (!refresh || typeof window === 'undefined') return

        if (refresh.type === 'tasks') {
            window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
                detail: { projectId: refresh.projectId, taskId: refresh.taskId },
            }))
            return
        }

        if (refresh.type === 'task' && refresh.taskId) {
            emitAiTaskMutationRefresh({
                taskId: refresh.taskId,
                projectId: refresh.projectId,
            })
            return
        }

        if (refresh.type === 'project' && refresh.projectId) {
            window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                detail: { projectId: refresh.projectId },
            }))
            return
        }

        if (refresh.type === 'document') {
            window.dispatchEvent(new CustomEvent('ai-refresh-documents', {
                detail: { projectId: refresh.projectId },
            }))
            return
        }

        window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
            detail: { projectId: refresh.projectId, taskId: refresh.taskId },
        }))
        if (refresh.projectId) {
            window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                detail: { projectId: refresh.projectId },
            }))
        }
    }, [])

    // 清空对话
    const clearMessages = React.useCallback(() => {
        setMessages([])
        setThinkingSteps([])
        setThinkingContent("")
        lastOperationScopeRef.current = null
    }, [])

    // 发送消息
    const sendMessage = React.useCallback(async (
        messageContent: string,
        options: {
            isHidden?: boolean
            attachedFiles?: ProcessedFile[]
            mentionedEntities?: MentionEntity[]
            agentIdentity?: ChatAgentIdentity | null
            requestedAgentId?: string | null
            sessionId?: string | null
            turnId?: string | null
            hitlConfirmPlan?: any  // 🆕 HITL 确认后的执行计划
        } = {}
    ) => {
        const {
            isHidden = false,
            attachedFiles = [],
            mentionedEntities = [],
            agentIdentity = null,
            requestedAgentId = null,
            hitlConfirmPlan,
        } = options

        if ((!messageContent.trim() && attachedFiles.length === 0) || isLoading) return

        let fullContent = messageContent.trim()
        const imageAttachments: { type: 'image'; url: string }[] = []
        const displayContent = mentionedEntities.length > 0
            ? convertMentionsToMarkdown(fullContent, mentionedEntities)
            : fullContent
        const explicitAiMember = mentionedEntities.find(entity => entity.type === 'agent')
        const explicitAiMemberIdentity = getMentionedAiMemberIdentity(mentionedEntities)
        const initialAgentIdentity = preferChatAgentIdentity(explicitAiMemberIdentity, agentIdentity)
        const resolvedRequestedAgentId = requestedAgentId || resolveAiMemberRoleId(explicitAiMember)
        const workspaceId = getCurrentWorkspaceId()
        const currentFullPath = buildFullPath(pathname, searchParams)
        const currentOperationScope: OperationScope | null = operationScope || (workspaceId
            ? {
                workspaceId,
                surface: inferOperationSurface(pathname, Object.fromEntries(searchParams.entries())),
                fullPath: currentFullPath,
                rootEntity: { type: 'workspace', id: workspaceId },
                revision: Date.now(),
            }
            : null)

        if (!currentOperationScope) {
            throw new Error('无法确定当前操作范围，请刷新页面重试')
        }

        // 处理附件
        for (const file of attachedFiles) {
            if (file.type === 'image') {
                imageAttachments.push({ type: 'image', url: file.content })
            } else if (file.type === 'excel' || file.type === 'csv') {
                fullContent += `\n\n[附件: ${file.name}]\n表格数据:\n${file.content}`
            } else if (file.type === 'text' || file.type === 'word') {
                fullContent += `\n\n[附件: ${file.name}]\n${file.content}`
            }
        }

        const turnId = options.turnId?.trim() || `turn_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

        // 用户消息
        const userMessage: ChatMessage = {
            id: Date.now().toString(),
            turnId,
            role: 'user',
            content: displayContent || '请分析这些文件',
        }
        const assistantMessage: ChatMessage = {
            id: `${turnId}_assistant`,
            turnId,
            role: 'assistant',
            content: '',
            toolInvocations: [],
            ...initialAgentIdentity,
        }

        setMessages(prev => isHidden
            ? [...prev, assistantMessage]
            : [...prev, userMessage, assistantMessage]
        )

        setIsLoading(true)
        setIsThinking(true)
        setThinkingContent("")
        setThinkingSteps([])
        setError(null)

        abortControllerRef.current = new AbortController()

        try {
            const editorState = getEditorState()
            const activeDocContent = editorState?.plainText?.slice(0, 2000) || undefined

            const messagesForAI = [
                ...messages.map(m => ({ role: m.role, content: m.content })),
                { role: 'user' as const, content: fullContent }
            ]
            const previousOperationScope = lastOperationScopeRef.current
            const operationScopeChanged =
                previousOperationScope !== null &&
                !hasSameScopeRoot(previousOperationScope, currentOperationScope)

            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                signal: abortControllerRef.current?.signal,
                body: JSON.stringify({
                    messages: messagesForAI,
                    operationScope: currentOperationScope,
                    previousOperationScope,
                    operationScopeChanged,
                    turnExplicitTargets: mentionedEntities,
                    turnId,
                    region: selectedRegion,
                    agentId: resolvedRequestedAgentId || undefined,
                    model: selectedModel,
                    agentType: activeAgent,
                    agentName: getAgentDisplayName(activeAgent),
                    attachments: imageAttachments.length > 0 ? imageAttachments : undefined,
                    activeDocContent,
                    sessionId: options.sessionId,
                    // 🆕 HITL 确认后的执行计划，让后端直接执行而不是重新路由
                    hitlConfirmPlan: hitlConfirmPlan || undefined,
                }),
            })

            lastOperationScopeRef.current = currentOperationScope

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`)
            }

            // 🆕 处理 HITL 类型的 JSON 响应（删除确认等高风险操作）
            const contentType = response.headers.get('content-type')
            if (contentType?.includes('application/json')) {
                const jsonData = await response.json()

                if (jsonData.type === 'hitl' && jsonData.hitlStep) {
                    const hitlStep = jsonData.hitlStep
                    // 🆕 保存 sessionId，用于 HITL 确认后继续在同一 session
                    const hitlSessionId = jsonData.sessionId
                    if (hitlSessionId) {
                        hookOptionsRef.current.onSessionIdChange?.(hitlSessionId)
                    }

                    // 🔍 DEBUG: 输出收到的 HITL 响应
                    console.log('[use-ai-chat] 🔍 HITL response received:', {
                        onConfirmType: hitlStep.onConfirm?.type,
                        onConfirmAtomicSteps: hitlStep.onConfirm?.atomicSteps?.map((s: any) => ({ tool: s.tool, params: s.params })),
                        fullOnConfirm: JSON.stringify(hitlStep.onConfirm).slice(0, 500),
                    })

                    // 生成一个带有 askHuman 工具调用的 AI 消息
                    const toolCallId = `hitl-${Date.now()}`

                    const hitlMessage: ChatMessage = {
                        id: assistantMessage.id,
                        turnId,
                        role: 'assistant',
                        content: '',
                        toolInvocations: [{
                            toolCallId,
                            toolName: 'askHuman',
                            args: {
                                type: hitlStep.askHuman?.type || 'confirmation',
                                question: hitlStep.askHuman?.question || '确定要执行此操作吗？',
                                context: hitlStep.askHuman?.context,
                                riskLevel: hitlStep.askHuman?.riskLevel || 'high',
                                subject: hitlStep.askHuman?.subject,
                                confirmLabel: hitlStep.askHuman?.confirmLabel || '确认',
                                cancelLabel: hitlStep.askHuman?.cancelLabel || '取消',
                                // 保存 onConfirm 计划用于后续执行
                                _onConfirmPlan: hitlStep.onConfirm,
                                // 🆕 保存 sessionId 用于 HITL 确认后继续
                                _sessionId: hitlSessionId,
                                _turnId: turnId,
                            },
                            state: 'pending' as const,
                        }],
                        ...initialAgentIdentity,
                    }

                    setMessages(prev => prev.map(m =>
                        m.id === assistantMessage.id ? hitlMessage : m
                    ))
                    setIsLoading(false)
                    setIsThinking(false)
                    return // 停止处理，等待用户响应
                }
            }

            // 流式处理响应
            const reader = response.body?.getReader()
            const decoder = new TextDecoder()
            let assistantContent = ''
            let currentThought = ''
            const toolInvocations: ToolInvocation[] = []
            let currentPlan: ExecutionPlanData | undefined = undefined
            // 🆕 标志：是否已使用工具结果作为最终响应（用于阻止后续 AI 文本追加）
            let usedToolResultAsResponse = false

            let streamBuffer = ''

            while (reader) {
                const { done, value } = await reader.read()
                if (done) break

                const chunk = decoder.decode(value, { stream: true })
                streamBuffer += chunk
                const lines = streamBuffer.split('\n')
                // 保留最后一个不完整分片，等待下一个 chunk 拼接
                streamBuffer = lines.pop() || ''

                for (const line of lines) {
                    // 支持的消息类型：0: 文本, 9: 工具调用, a: 工具结果, d: 完成, e: 错误, p: 执行计划
                    if (!line.startsWith('0:') && !line.startsWith('9:') && !line.startsWith('a:') && !line.startsWith('d:') && !line.startsWith('e:') && !line.startsWith('p:')) continue

                    try {
                        if (line.startsWith('0:')) {
                            // 文本内容
                            // 🆕 如果已使用工具结果作为响应，忽略后续 AI 生成的文本
                            if (usedToolResultAsResponse) continue

                            const text = JSON.parse(line.slice(2))
                            assistantContent += text

                            // 提取思考内容
                            const thoughtMatch = assistantContent.match(/<thought>([\s\S]*?)(<\/thought>|$)/)
                            if (thoughtMatch) {
                                currentThought = thoughtMatch[1]
                                setThinkingContent(currentThought)
                            }

                            // 更新消息
                            setMessages(prev => prev.map(m =>
                                m.id === assistantMessage.id
                                    ? { ...m, content: cleanContent(assistantContent) }
                                    : m
                            ))
                        } else if (line.startsWith('9:')) {
                            // 工具调用开始
                            const toolData = JSON.parse(line.slice(2))
                            const existingIndex = toolInvocations.findIndex(t => t.toolCallId === toolData.toolCallId)

                            if (existingIndex >= 0) {
                                toolInvocations[existingIndex] = { ...toolInvocations[existingIndex], ...toolData, state: 'pending' }
                            } else {
                                toolInvocations.push({ ...toolData, state: 'pending' })
                            }

                            // 更新思考步骤
                            const steps = buildThinkingSteps(toolInvocations)
                            setThinkingSteps(steps)

                            // 更新消息
                            setMessages(prev => prev.map(m =>
                                m.id === assistantMessage.id
                                    ? { ...m, toolInvocations: [...toolInvocations] }
                                    : m
                            ))
                        } else if (line.startsWith('a:')) {
                            // 工具调用结果
                            const resultData = JSON.parse(line.slice(2))
                            const existingIndex = toolInvocations.findIndex(t => t.toolCallId === resultData.toolCallId)

                            if (existingIndex >= 0) {
                                toolInvocations[existingIndex] = {
                                    ...toolInvocations[existingIndex],
                                    result: resultData.result,
                                    state: 'result'
                                }
                            }

                            // 获取工具名称
                            const toolName = existingIndex >= 0
                                ? toolInvocations[existingIndex]?.toolName
                                : resultData.toolName || 'unknown'

                            // 🆕 彻底解决幻觉：关键操作直接使用工具结果作为响应
                            // 只对删除操作强制使用工具消息（高风险操作，不能有幻觉）
                            const criticalTools = ['deleteTask', 'deleteProject']
                            const toolResult = resultData.result

                            // 🔍 DEBUG: 打印工具结果
                            console.log('[use-ai-chat] 🔍 Tool result received:', {
                                toolName,
                                toolResult: JSON.stringify(toolResult).slice(0, 500),
                                isCritical: criticalTools.includes(toolName),
                            })

                            if (criticalTools.includes(toolName) && toolResult && typeof toolResult === 'object') {
                                // 直接使用工具返回的消息，不依赖 AI 生成
                                const resultMessage = toolResult.success
                                    ? (toolResult.successMessage || toolResult.message || '操作成功')
                                    : (toolResult.errorMessage || toolResult.message || '操作失败')

                                // 🔍 DEBUG: 打印最终消息
                                console.log('[use-ai-chat] 🔍 Critical tool result message:', resultMessage)

                                // 替换 AI 生成的内容，并标记已使用工具结果
                                assistantContent = resultMessage
                                usedToolResultAsResponse = true
                                setMessages(prev => prev.map(m =>
                                    m.id === assistantMessage.id
                                        ? { ...m, content: resultMessage, toolInvocations: [...toolInvocations] }
                                        : m
                                ))
                            } else {
                                // 非关键操作：保持原有逻辑，更新消息
                                setMessages(prev => prev.map(m =>
                                    m.id === assistantMessage.id
                                        ? { ...m, toolInvocations: [...toolInvocations] }
                                        : m
                                ))
                            }

                            // 更新思考步骤
                            const steps = buildThinkingSteps(toolInvocations)
                            setThinkingSteps(steps)

                            // 触发工具回调
                            hookOptionsRef.current.onToolCall?.(toolName, resultData.result)
                        } else if (line.startsWith('d:')) {
                            // 完成信号
                            const finishData = JSON.parse(line.slice(2))
                            const resolvedIdentity = preferChatAgentIdentity(
                                getActiveRoleIdentity(finishData.activeRole),
                                initialAgentIdentity
                            )
                            if (resolvedIdentity) {
                                setMessages(prev => prev.map(m =>
                                    m.id === assistantMessage.id
                                        ? { ...m, ...resolvedIdentity }
                                        : m
                                ))
                            }
                            if (finishData.sessionId) {
                                hookOptionsRef.current.onSessionIdChange?.(finishData.sessionId)
                            }
                        } else if (line.startsWith('p:')) {
                            // 执行计划数据
                            const planData = JSON.parse(line.slice(2)) as ExecutionPlanData
                            currentPlan = planData

                            // 更新消息中的执行计划
                            setMessages(prev => prev.map(m =>
                                m.id === assistantMessage.id
                                    ? { ...m, executionPlan: currentPlan }
                                    : m
                            ))
                        }
                    } catch (e) {
                        // 忽略解析错误
                    }
                }
            }

            // 处理流结束后可能残留的一行（没有以 '\n' 结束）
            if (streamBuffer.trim()) {
                const line = streamBuffer.trim()
                if (line.startsWith('0:') || line.startsWith('9:') || line.startsWith('a:') || line.startsWith('d:') || line.startsWith('e:') || line.startsWith('p:')) {
                    try {
                        if (line.startsWith('0:')) {
                            if (!usedToolResultAsResponse) {
                                const text = JSON.parse(line.slice(2))
                                assistantContent += text
                                setMessages(prev => prev.map(m =>
                                    m.id === assistantMessage.id
                                        ? { ...m, content: cleanContent(assistantContent) }
                                        : m
                                ))
                            }
                        } else if (line.startsWith('d:')) {
                            const finishData = JSON.parse(line.slice(2))
                            const resolvedIdentity = preferChatAgentIdentity(
                                getActiveRoleIdentity(finishData.activeRole),
                                initialAgentIdentity
                            )
                            if (resolvedIdentity) {
                                setMessages(prev => prev.map(m =>
                                    m.id === assistantMessage.id
                                        ? { ...m, ...resolvedIdentity }
                                        : m
                                ))
                            }
                            if (finishData.sessionId) {
                                hookOptionsRef.current.onSessionIdChange?.(finishData.sessionId)
                            }
                        } else if (line.startsWith('p:')) {
                            const planData = JSON.parse(line.slice(2)) as ExecutionPlanData
                            currentPlan = planData
                            setMessages(prev => prev.map(m =>
                                m.id === assistantMessage.id
                                    ? { ...m, executionPlan: currentPlan }
                                    : m
                            ))
                        }
                    } catch {
                        // 忽略尾部残片解析错误
                    }
                }
            }

            setIsThinking(false)
        } catch (err: any) {
            if (err.name !== 'AbortError') {
                console.error('[useAiChat] Error:', err)
                setError(err)
            }
            setMessages(prev => prev.filter(m =>
                m.id !== assistantMessage.id ||
                m.content ||
                (m.toolInvocations && m.toolInvocations.length > 0) ||
                m.executionPlan ||
                m.projectManagerCard
            ))
        } finally {
            setIsLoading(false)
            setIsThinking(false)
        }
    }, [messages, isLoading, operationScope, selectedRegion, selectedModel, activeAgent, getAgentDisplayName, pathname, searchParams, getCurrentWorkspaceId])

    const rollbackTurn = React.useCallback(async (params: {
        sessionId: string
        turnId: string
        content: string
    }) => {
        const response = await fetch('/api/ai/chat/turn-rollback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                sessionId: params.sessionId,
                turnId: params.turnId,
            }),
        })

        const result = await response.json().catch(() => ({}))

        if (!response.ok || !result.success) {
            throw new Error(result.error || result.message || '撤回失败')
        }

        setMessages(prev => {
            const targetIndex = prev.findIndex(message => message.turnId === params.turnId && message.role === 'user')
            if (targetIndex < 0) return prev
            return prev.slice(0, targetIndex)
        })

        dispatchRefreshHint(result.refresh)

        return result as {
            success: true
            message: string
            undoneCount: number
            deletedMessageCount: number
        }
    }, [dispatchRefreshHint])

    // 处理 Human-in-the-Loop 响应
    const handleHumanResponse = React.useCallback(async (toolCallId: string, response: string) => {
        // 🆕 从消息中查找对应的 HITL 工具调用，提取 sessionId 和 onConfirmPlan
        let hitlSessionId: string | null = null
        let hitlTurnId: string | null = null
        let onConfirmPlan: any = null
        for (const msg of messages) {
            if (msg.toolInvocations) {
                const hitlInvocation = msg.toolInvocations.find(
                    inv => inv.toolCallId === toolCallId && inv.toolName === 'askHuman'
                )
                if (hitlInvocation?.args) {
                    hitlSessionId = hitlInvocation.args._sessionId || null
                    hitlTurnId = hitlInvocation.args._turnId || null
                    onConfirmPlan = hitlInvocation.args._onConfirmPlan || null
                    // 🔍 DEBUG: 输出提取的 onConfirmPlan
                    console.log('[handleHumanResponse] 🔍 Extracted onConfirmPlan:', {
                        type: onConfirmPlan?.type,
                        atomicSteps: onConfirmPlan?.atomicSteps?.map((s: any) => ({ tool: s.tool, params: s.params })),
                        fullPlan: JSON.stringify(onConfirmPlan).slice(0, 500),
                    })
                    break
                }
            }
        }

        // 构建用户响应消息
        // 🔧 FIX: 如果是确认操作且有执行计划，传递计划给后端直接执行
        const isConfirmed = response === 'confirmed'
        const responseMessage = `[用户响应] ${response}`

        // 🔧 FIX: 传递 sessionId 和 onConfirmPlan，确保在同一 session 中继续并执行预定操作
        await sendMessage(responseMessage, {
            isHidden: false,
            sessionId: hitlSessionId,
            turnId: hitlTurnId,
            // 🆕 传递执行计划，让后端直接执行而不是重新路由
            hitlConfirmPlan: isConfirmed ? onConfirmPlan : null,
        })
    }, [sendMessage, messages])

    return {
        messages,
        setMessages,
        isLoading,
        isThinking,
        thinkingContent,
        thinkingSteps,
        error,
        sendMessage,
        stopGeneration,
        clearMessages,
        rollbackTurn,
        handleHumanResponse,
    }
}

// 辅助函数
function cleanContent(content: string): string {
    if (!content) return ''
    let cleaned = content
    // 清理 system_context 标签
    cleaned = cleaned.replace(/<system_context>[\s\S]*?<\/system_context>/g, '')
    cleaned = cleaned.replace(/<system_context>[\s\S]*/g, '')
    // 清理 thought 标签
    cleaned = cleaned.replace(/<thought>[\s\S]*?<\/thought>/g, '')
    cleaned = cleaned.replace(/<thought>[\s\S]*/g, '')
    // 清理 tool_call 标签（某些模型可能会生成这些标签）
    cleaned = cleaned.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, '')
    cleaned = cleaned.replace(/<tool_call>[\s\S]*/g, '')
    cleaned = cleaned.replace(/<\/tool_call>/g, '')
    // 清理 function_call 标签（另一种可能的格式）
    cleaned = cleaned.replace(/<function_call>[\s\S]*?<\/function_call>/g, '')
    cleaned = cleaned.replace(/<function_call>[\s\S]*/g, '')
    cleaned = cleaned.replace(/<\/function_call>/g, '')
    // 清理 function/parameter 标签（Qwen 等模型可能输出）
    cleaned = cleaned.replace(/<function=[^>]*>[\s\S]*?<\/function>/g, '')
    cleaned = cleaned.replace(/<function=[^>]*>[\s\S]*$/g, '')
    cleaned = cleaned.replace(/<parameter=[^>]*>[\s\S]*?<\/parameter>/g, '')
    cleaned = cleaned.replace(/<parameter=[^>]*>[\s\S]*$/g, '')
    cleaned = cleaned.replace(/<\/?(?:function|parameter)[^>]*>/g, '')
    cleaned = cleaned.replace(/<(?:funct(?:ion(?:=[^>]*)?)?|param(?:eter(?:=[^>]*)?)?|\/funct(?:ion)?|\/param(?:eter)?)$/g, '')
    // 清理残留的 JSON 片段（如 ")}"）开头的内容
    cleaned = cleaned.replace(/^[\s]*[)}\]]+[\s]*/g, '')
    // 清理可能的其他内部标签
    cleaned = cleaned.replace(/<\/?(?:tool_result|function_result|invoke|parameters)>/g, '')
    return cleaned.trim()
}

function getToolDisplayName(toolName: string): string {
    const names: Record<string, string> = {
        previewAiEngineeringTaskProposal: '预览 AI 研发提案',
        confirmAiEngineeringTaskProposal: '确认 AI 研发提案',
        createTask: '新建任务',
        updateTask: '更新任务',
        updateTaskSchedule: '更新任务排期',
        previewTaskScheduleShift: '预览级联排期',
        applyTaskScheduleShift: '应用级联排期',
        batchManageTasks: '批量管理任务',
        deleteTask: '删除任务',
        searchDocuments: '搜索文档',
        listProjects: '获取项目列表',
        updateDocumentContent: '更新文档',
        generateAndWrite: '生成内容',
        navigateTo: '页面跳转',
        webSearch: '联网搜索',
        readDocumentContent: '读取文档',
        patchDocument: '编辑文档',
        manipulateDocument: '编辑文档',
        generateImage: '生成图片',
        scheduleTask: '智能调度任务',
        scheduleDayTasks: '批量规划任务',
        getSchedulingPreferences: '获取调度偏好',
        updateSchedulingPreferences: '更新调度偏好',
        skill_daily_scheduler: '智能日程规划师',
        // Blueprint / Project Planning
        openBlueprint: '打开规划工作台',
        closeBlueprint: '更新规划状态',
        addBlueprintPhase: '添加阶段',
        updateBlueprintPhase: '更新阶段',
        addBlueprintTask: '添加任务',
        generateProjectPlan: '生成项目计划',
        updateBlueprintStructure: '更新项目结构',
        enterPlanningMode: '进入规划工作台',
    }
    return names[toolName] || toolName
}

function buildThinkingSteps(toolInvocations: ToolInvocation[]): ThinkingStep[] {
    const displayInvocations = aggregateTaskScheduleDisplayTools<ToolInvocation>(toolInvocations)
    return displayInvocations.map((inv, idx) => ({
        id: inv.toolCallId || `tool-${idx}`,
        type: inv.state === 'pending' ? 'tool_call' : 'tool_result',
        status: inv.state === 'pending' ? 'running' : 'completed',
        title: getToolDisplayName(inv.toolName),
        toolName: inv.toolName,
        mutationSummary: getTaskMutationSummary(inv) ?? undefined,
        timestamp: Date.now(),
    }))
}
