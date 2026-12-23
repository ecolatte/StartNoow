"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useUIStore } from "@/stores/ui-store"
import { useSharedAiChat } from "@/contexts/ai-chat-context"
import { getProjectAiPanelState, type ProjectAiPanelState } from "@/app/actions/project-ai-panel"
import type { ChatMessage } from "@/hooks/use-ai-chat"
import {
    buildProjectManagerIntroMessageContent,
    PROJECT_MANAGER_CHAT_IDENTITY,
    buildProjectManagerStreamUpdate,
    getProjectManagerPanelFingerprint,
    type ProjectAiPanelAction,
} from "@/lib/ai/project-manager-ui"
import { ChatPanelHeader } from "./chat-panel-header"
import { ChatPanelMessages } from "./chat-panel-messages"
import { ChatPanelInput } from "./chat-panel-input"
import { HistorySelector, type SessionItem } from "./history-selector"

// ============================================
// Chat Panel - 右侧对话面板
// ============================================

interface ChatPanelProps {
    className?: string
}

export function ChatPanel({ className }: ChatPanelProps) {
    const router = useRouter()
    const {
        closeChatPanel,
        getCurrentWorkspaceId,
        pendingAiMessage,
        pendingAiIdentity,
        pendingRequestedAgentId,
        setPendingAiMessage,
        setPendingAiIdentity,
        setPendingRequestedAgentId,
        chatPanelOpen,
        aiContext,
        contextId,
        contextData,
        activeContext,
    } = useUIStore()
    const workspaceId = getCurrentWorkspaceId()
    const [projectPanelState, setProjectPanelState] = React.useState<ProjectAiPanelState | null>(null)
    const [, startProjectPanelTransition] = React.useTransition()

    // 使用共享的 AI Chat 状态
    const {
        messages,
        isLoading,
        isThinking,
        thinkingContent,
        thinkingSteps,
        sendMessage,
        stopGeneration,
        clearMessages,
        rollbackTurn,
        handleHumanResponse,
        setMessages,
        // 会话管理
        activeSessionId,
        setActiveSessionId,
        loadSession,
        startNewSession,
        generateSessionSummary,
    } = useSharedAiChat()

    // 当前会话标题
    const [sessionTitle, setSessionTitle] = React.useState<string | null>(null)
    const [inputDraft, setInputDraft] = React.useState<string | undefined>(undefined)
    const [rollingBackTurnId, setRollingBackTurnId] = React.useState<string | null>(null)
    const projectContextId = React.useMemo(() => {
        if (aiContext === 'project') {
            return (typeof contextData?.projectId === 'string' && contextData.projectId.trim().length > 0
                ? contextData.projectId
                : contextId) || null
        }

        if (activeContext?.type === 'project') {
            return activeContext.id
        }

        return null
    }, [activeContext, aiContext, contextData, contextId])

    const loadProjectPanelState = React.useCallback(async (targetProjectId: string | null = projectContextId) => {
        if (!targetProjectId) {
            setProjectPanelState(null)
            return
        }

        try {
            const result = await getProjectAiPanelState(targetProjectId)
            startProjectPanelTransition(() => {
                if (result.success) {
                    setProjectPanelState(result)
                    return
                }

                setProjectPanelState(null)
            })
        } catch {
            startProjectPanelTransition(() => {
                setProjectPanelState(null)
            })
        }
    }, [projectContextId])

    // 选择会话
    const handleSelectSession = React.useCallback(async (session: SessionItem) => {
        await loadSession(session)
        setSessionTitle(session.title || session.summary || null)

        // 如果没有标题，生成摘要
        if (!session.title && !session.summary && session.turnCount > 0) {
            const summary = await generateSessionSummary(session.id)
            if (summary) {
                setSessionTitle(summary)
            }
        }
    }, [loadSession, generateSessionSummary])

    // 新建会话
    const handleNewSession = React.useCallback(() => {
        startNewSession()
        setSessionTitle(null)
    }, [startNewSession])

    // 清空对话时重置标题
    const handleClear = React.useCallback(() => {
        clearMessages()
        setSessionTitle(null)
    }, [clearMessages])

    React.useEffect(() => {
        if (!chatPanelOpen || !pendingAiMessage) {
            return
        }

        const messageToSend = pendingAiMessage
        const identityToUse = pendingAiIdentity
        const requestedAgentIdToUse = pendingRequestedAgentId
        setPendingAiMessage(null)
        setPendingAiIdentity(null)
        setPendingRequestedAgentId(null)

        void sendMessage(messageToSend, {
            agentIdentity: identityToUse,
            requestedAgentId: requestedAgentIdToUse,
        })
    }, [
        chatPanelOpen,
        pendingAiIdentity,
        pendingAiMessage,
        pendingRequestedAgentId,
        sendMessage,
        setPendingAiIdentity,
        setPendingAiMessage,
        setPendingRequestedAgentId,
    ])

    React.useEffect(() => {
        if (!chatPanelOpen) {
            return
        }

        void loadProjectPanelState()
    }, [chatPanelOpen, loadProjectPanelState])

    const previousLoadingRef = React.useRef(false)
    React.useEffect(() => {
        if (chatPanelOpen && previousLoadingRef.current && !isLoading && projectContextId) {
            void loadProjectPanelState(projectContextId)
        }

        previousLoadingRef.current = isLoading
    }, [chatPanelOpen, isLoading, loadProjectPanelState, projectContextId])

    React.useEffect(() => {
        if (!chatPanelOpen || !projectContextId) {
            return
        }

        const handleRefresh = (event: Event) => {
            const detail = 'detail' in event ? (event as CustomEvent<{ projectId?: string }>).detail : undefined
            if (detail?.projectId && detail.projectId !== projectContextId) {
                return
            }
            void loadProjectPanelState(projectContextId)
        }

        window.addEventListener('ai-refresh-project', handleRefresh)
        window.addEventListener('ai-refresh-task', handleRefresh)

        return () => {
            window.removeEventListener('ai-refresh-project', handleRefresh)
            window.removeEventListener('ai-refresh-task', handleRefresh)
        }
    }, [chatPanelOpen, loadProjectPanelState, projectContextId])

    const handleProjectPanelAction = React.useCallback((action: ProjectAiPanelAction) => {
        if (action.type === 'link') {
            router.push(action.href)
            return
        }

        void sendMessage(action.prompt, {
            agentIdentity: PROJECT_MANAGER_CHAT_IDENTITY,
            requestedAgentId: 'project-manager',
        })
    }, [router, sendMessage])

    const handleCopyUserMessage = React.useCallback(async (content: string) => {
        try {
            await navigator.clipboard.writeText(content)
            toast.success('已复制到剪贴板')
        } catch {
            toast.error('复制失败')
        }
    }, [])

    const handleRollbackUserMessage = React.useCallback(async (message: ChatMessage) => {
        if (!activeSessionId || !message.turnId) {
            toast.error('当前消息不能撤回')
            return
        }

        setRollingBackTurnId(message.turnId)
        try {
            const result = await rollbackTurn({
                sessionId: activeSessionId,
                turnId: message.turnId,
                content: message.content,
            })
            setInputDraft(message.content)
            toast.success(result.undoneCount > 0 ? '已撤回这条指令引起的更改' : '已撤回这条指令')
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '撤回失败')
        } finally {
            setRollingBackTurnId(null)
        }
    }, [activeSessionId, rollbackTurn])

    const projectPanelFingerprintRef = React.useRef<string | null>(null)
    const previousProjectPanelStateRef = React.useRef<ProjectAiPanelState | null>(null)
    const projectManagerIntroMessage = React.useMemo<ChatMessage | null>(() => {
        if (!projectPanelState) {
            return null
        }

        return {
            id: `pm-intro-${projectPanelState.header.projectName}-${projectPanelState.header.statusLabel}-${projectPanelState.header.metaLabel}`,
            role: 'assistant',
            content: buildProjectManagerIntroMessageContent(projectPanelState),
            ...PROJECT_MANAGER_CHAT_IDENTITY,
            agentName: `${projectPanelState.header.roleLabel} · ${projectPanelState.header.projectName}`,
        }
    }, [projectPanelState])

    React.useEffect(() => {
        projectPanelFingerprintRef.current = null
        previousProjectPanelStateRef.current = null
    }, [projectContextId])

    React.useEffect(() => {
        if (!chatPanelOpen || !projectPanelState) {
            return
        }

        const nextFingerprint = getProjectManagerPanelFingerprint(projectPanelState)
        if (!nextFingerprint) {
            previousProjectPanelStateRef.current = projectPanelState
            return
        }

        const previousState = previousProjectPanelStateRef.current
        const previousFingerprint = projectPanelFingerprintRef.current

        if (!previousState || !previousFingerprint) {
            previousProjectPanelStateRef.current = projectPanelState
            projectPanelFingerprintRef.current = nextFingerprint
            return
        }

        if (previousFingerprint === nextFingerprint) {
            previousProjectPanelStateRef.current = projectPanelState
            return
        }

        const streamUpdate = buildProjectManagerStreamUpdate(projectPanelState, previousState)

        previousProjectPanelStateRef.current = projectPanelState
        projectPanelFingerprintRef.current = nextFingerprint

        if (!streamUpdate) {
            return
        }

        const projectManagerMessage: ChatMessage = {
            id: `pm-stream-${Date.now()}`,
            role: 'assistant',
            content: streamUpdate.content,
            projectManagerCard: streamUpdate.card,
            ...PROJECT_MANAGER_CHAT_IDENTITY,
        }

        setMessages((previousMessages) => [...previousMessages, projectManagerMessage])
    }, [chatPanelOpen, projectPanelState, setMessages])

    return (
        <div className={cn("flex flex-col h-full", className)}>
            {/* 头部 */}
            <ChatPanelHeader
                onClose={closeChatPanel}
                onClear={handleClear}
                onNewSession={handleNewSession}
                messageCount={messages.length}
                sessionTitle={sessionTitle}
                historySelector={
                    <HistorySelector
                        workspaceId={workspaceId || ''}
                        activeSessionId={activeSessionId}
                        onSelectSession={handleSelectSession}
                        onDeleteSession={(sessionId) => {
                            if (sessionId === activeSessionId) {
                                setActiveSessionId(null)
                                setSessionTitle(null)
                            }
                        }}
                    />
                }
            />

            {/* 内容区域 */}
            {/* 消息列表 */}
            <ChatPanelMessages
                messages={messages}
                contextIntroMessage={projectManagerIntroMessage}
                contextIntroState={projectPanelState}
                isLoading={isLoading}
                isThinking={isThinking}
                thinkingContent={thinkingContent}
                thinkingSteps={thinkingSteps}
                onHumanResponse={handleHumanResponse}
                onNextStepClick={sendMessage}
                onCopyUserMessage={handleCopyUserMessage}
                onRollbackUserMessage={handleRollbackUserMessage}
                rollingBackTurnId={rollingBackTurnId}
                emptyStateTitle={projectPanelState ? `继续推进 ${projectPanelState.header.projectName}` : undefined}
                emptyStateDescription={projectPanelState
                    ? (projectPanelState.decisionCard
                        ? '项目经理会在对话流里同步新的待确认项，你也可以继续追问为什么卡住。'
                        : '项目经理已经整理了当前状态，你可以继续追问风险、阶段拆解或下一步动作。')
                    : undefined}
                onProjectManagerAction={handleProjectPanelAction}
            />

            {/* 输入区域 */}
            <ChatPanelInput
                onSend={sendMessage}
                onStop={stopGeneration}
                isLoading={isLoading}
                draftValue={inputDraft}
                onDraftApplied={() => setInputDraft(undefined)}
            />
        </div>
    )
}
