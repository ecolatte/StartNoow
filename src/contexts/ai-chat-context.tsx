"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useAiChat, type ChatMessage, type ThinkingStep } from "@/hooks/use-ai-chat"
import type { MentionEntity } from "@/lib/ai/mentions"
import type { ChatAgentIdentity } from "@/lib/ai/chat-agent-identity"
import type { ProcessedFile } from "@/lib/utils/file-utils"
import type { SessionItem } from "@/components/ai/session-list"
import { emitAiTaskMutationRefresh } from "@/lib/events"

// ============================================
// AI Chat Context - 共享的聊天状态
// 让 AmbientBar 和 ChatPanel 共享同一个聊天实例
// ============================================

interface AiChatContextValue {
    messages: ChatMessage[]
    setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>
    isLoading: boolean
    isThinking: boolean
    thinkingContent: string
    thinkingSteps: ThinkingStep[]
    error: Error | null
    sendMessage: (message: string, options?: {
        isHidden?: boolean
        attachedFiles?: ProcessedFile[]
        mentionedEntities?: MentionEntity[]
        agentIdentity?: ChatAgentIdentity | null
        requestedAgentId?: string | null
        turnId?: string | null
    }) => Promise<void>
    stopGeneration: () => void
    clearMessages: () => void
    rollbackTurn: (params: {
        sessionId: string
        turnId: string
        content: string
    }) => Promise<{
        success: true
        message: string
        undoneCount: number
        deletedMessageCount: number
    }>
    handleHumanResponse: (toolCallId: string, response: string) => Promise<void>
    // 会话管理
    activeSessionId: string | null
    setActiveSessionId: (id: string | null) => void
    showSessionList: boolean
    setShowSessionList: (show: boolean) => void
    loadSession: (session: SessionItem) => Promise<void>
    startNewSession: () => void
    generateSessionSummary: (sessionId: string) => Promise<string | null>
}

const AiChatContext = React.createContext<AiChatContextValue | null>(null)

export function AiChatProvider({ children }: { children: React.ReactNode }) {
    // 会话管理状态
    const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null)
    const [showSessionList, setShowSessionList] = React.useState(false)
    const router = useRouter()

    const chatState = useAiChat({
        onToolCall: (toolName, result) => {
            // 🧭 处理导航指令
            const navigation = result?.navigation
            const navigate = result?.navigate

            // 🔧 收集需要导航的 URL（延迟执行，避免打断流式传输和页面加载）
            let pendingNavUrl = ''

            if (navigation?.action === 'navigate' && navigation.target) {
                const { view, id, projectId } = navigation.target

                switch (view) {
                    case 'project':
                        if (projectId || id) pendingNavUrl = `/dashboard?view=project&id=${projectId || id}`
                        break
                    case 'task-detail':
                        if (id) pendingNavUrl = `/dashboard?view=task-detail&id=${id}`
                        break
                    case 'my-tasks':
                        pendingNavUrl = `/dashboard?view=my-tasks`
                        break
                    case 'doc':
                        if (id) pendingNavUrl = `/dashboard?view=doc&id=${id}`
                        break
                }
            } else if (navigate?.destination) {
                pendingNavUrl = navigate.destination
            }

            // 🔧 延迟导航：等待流式传输和当前渲染周期稳定后再跳转
            // 避免 AI 流式 setMessages 更新与 router.push 导航产生竞争
            if (pendingNavUrl) {
                const navUrl = pendingNavUrl
                console.log('[AiChatProvider] 🧭 Scheduling navigation to:', navUrl)
                setTimeout(() => {
                    router.push(navUrl)
                }, 800)
            }

            // 🔧 收集刷新事件，延迟到导航完成后再触发
            // 确保目标组件已挂载并能接收这些事件
            const refreshInfo = result?.data?._refresh
            const pendingRefreshEvents: Array<{ name: string; detail: any }> = []

            // 触发任务列表刷新事件
            if (result?.refreshTasks) {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-tasks',
                    detail: { projectId: result.projectId, taskId: result.taskId }
                })
            }
            // 触发单个任务刷新事件（用于任务详情页）
            if (result?.refreshTask && result?.taskId) {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-task',
                    detail: { taskId: result.taskId, projectId: result.projectId }
                })
            }
            // 触发项目刷新事件
            if (result?.refreshProject && result?.projectId) {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-project',
                    detail: { projectId: result.projectId }
                })
            }

            if (refreshInfo?.type === 'tasks') {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-tasks',
                    detail: { projectId: refreshInfo.projectId, taskId: refreshInfo.taskId }
                })
            }

            if (refreshInfo?.type === 'task' && refreshInfo.taskId) {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-task',
                    detail: { taskId: refreshInfo.taskId, projectId: refreshInfo.projectId }
                })
            }

            if (refreshInfo?.type === 'project' && refreshInfo.projectId) {
                pendingRefreshEvents.push({
                    name: 'ai-refresh-project',
                    detail: { projectId: refreshInfo.projectId }
                })
            }

            // 🔧 触发刷新事件
            // 有导航时跳过：目标页面挂载后 SWR 会自动获取最新数据，无需额外刷新
            // 无导航时立即触发：当前页面需要感知 AI 对数据的修改
            if (pendingRefreshEvents.length > 0 && !pendingNavUrl) {
                pendingRefreshEvents.forEach(event => {
                    console.log(`[AiChatProvider] 🔄 Dispatching ${event.name}`)
                    if (event.name === 'ai-refresh-task') {
                        emitAiTaskMutationRefresh({
                            taskId: event.detail.taskId,
                            projectId: event.detail.projectId,
                        })
                        return
                    }
                    window.dispatchEvent(new CustomEvent(event.name, { detail: event.detail }))
                })
            }
        },
        onThinkingChange: () => {
            // Thinking steps changed
        },
        onSessionIdChange: (id) => {
            setActiveSessionId(id)
        }
    })

    // 包装 sendMessage 以自动注入 activeSessionId
    const sendMessage = React.useCallback(async (message: string, options: any = {}) => {
        return chatState.sendMessage(message, {
            ...options,
            sessionId: activeSessionId
        })
    }, [chatState, activeSessionId])

    // 加载会话
    const loadSession = React.useCallback(async (session: SessionItem) => {
        try {
            // 获取会话详情（包含消息）
            const response = await fetch('/api/ai/sub-agent/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'get', sessionId: session.id }),
            })

            if (!response.ok) {
                throw new Error('加载会话失败')
            }

            const data = await response.json()
            const sessionData = data.session

            // 转换消息格式
            const messages: ChatMessage[] = sessionData.messages
                .filter((m: { role: string }) => m.role !== 'system')
                .map((m: any) => ({
                    id: m.id,
                    turnId: m.turnId || undefined,
                    role: m.role as 'user' | 'assistant',
                    content: m.content,
                    // 尝试恢复工具调用状态（如果有）
                    toolInvocations: m.toolCalls ? m.toolCalls.map((tc: any, idx: number) => ({
                        toolCallId: tc.id,
                        toolName: tc.function?.name || tc.name,
                        args: typeof tc.function?.arguments === 'string'
                            ? JSON.parse(tc.function.arguments)
                            : (tc.arguments || {}),
                        result: m.toolResults?.find((tr: any) => tr.toolCallId === tc.id || tr.callId === tc.id)?.result,
                        state: 'result'
                    })) : undefined
                }))

            // 更新状态
            chatState.setMessages(messages)
            setActiveSessionId(session.id)
            setShowSessionList(false)
        } catch (error) {
            console.error('[AiChatProvider] Load session error:', error)
        }
    }, [chatState])

    // 开始新会话
    const startNewSession = React.useCallback(() => {
        chatState.clearMessages()
        setActiveSessionId(null)
        setShowSessionList(false)
    }, [chatState])

    // 生成会话摘要
    const generateSessionSummary = React.useCallback(async (sessionId: string): Promise<string | null> => {
        try {
            const response = await fetch('/api/ai/sub-agent/sessions/summary', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId }),
            })

            if (!response.ok) {
                throw new Error('生成摘要失败')
            }

            const data = await response.json()
            return data.summary
        } catch (error) {
            console.error('[AiChatProvider] Generate summary error:', error)
            return null
        }
    }, [])

    const value = React.useMemo(() => ({
        ...chatState,
        sendMessage, // 使用包装后的 sendMessage
        activeSessionId,
        setActiveSessionId,
        showSessionList,
        setShowSessionList,
        loadSession,
        startNewSession,
        generateSessionSummary,
    }), [
        chatState,
        sendMessage,
        activeSessionId,
        showSessionList,
        loadSession,
        startNewSession,
        generateSessionSummary,
    ])

    return (
        <AiChatContext.Provider value={value}>
            {children}
        </AiChatContext.Provider>
    )
}

export function useSharedAiChat() {
    const context = React.useContext(AiChatContext)
    if (!context) {
        throw new Error('useSharedAiChat must be used within an AiChatProvider')
    }
    return context
}
