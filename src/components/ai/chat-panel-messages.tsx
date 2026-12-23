'use client'

import * as React from 'react'
import { ArrowUpRight, MessageSquareText } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { MessageItem } from '@/components/chat/message-item'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'
import type { ChatMessage } from '@/hooks/use-ai-chat'
import {
    type ProjectAiPanelAction,
    getProjectManagerToneStyle,
} from '@/lib/ai/project-manager-ui'

interface ChatPanelMessagesProps {
    /** 消息列表 */
    messages: ChatMessage[]
    /** 不写入历史的项目上下文开场消息 */
    contextIntroMessage?: ChatMessage | null
    /** 项目上下文开场消息的结构化数据 */
    contextIntroState?: ProjectAiPanelState | null
    /** 是否正在加载 */
    isLoading?: boolean
    /** 是否正在思考 */
    isThinking?: boolean
    /** 思考内容 */
    thinkingContent?: string
    /** 思考步骤 */
    thinkingSteps?: Array<{
        id: string
        type: string
        status: string
        title: string
        toolName?: string
        timestamp: number
    }>
    /** Human-in-the-Loop 回调 */
    onHumanResponse?: (toolCallId: string, response: string) => void
    /** 下一步建议点击回调 */
    onNextStepClick?: (prompt: string) => void
    /** 复制用户消息 */
    onCopyUserMessage?: (content: string) => void
    /** 撤回用户消息 */
    onRollbackUserMessage?: (message: ChatMessage) => Promise<void>
    /** 正在撤回的 turnId */
    rollingBackTurnId?: string | null
    /** 项目经理卡片动作回调 */
    onProjectManagerAction?: (action: ProjectAiPanelAction) => void
    /** 空状态标题 */
    emptyStateTitle?: string
    /** 空状态描述 */
    emptyStateDescription?: string
    /** 自定义类名 */
    className?: string
}

/**
 * ChatPanel 消息列表组件
 * - 复用 MessageItem 组件
 * - 自动滚动到底部
 * - 空状态提示
 */
export function ChatPanelMessages({
    messages,
    contextIntroMessage,
    contextIntroState,
    isLoading,
    isThinking,
    thinkingContent,
    thinkingSteps,
    onHumanResponse,
    onNextStepClick,
    onCopyUserMessage,
    onRollbackUserMessage,
    rollingBackTurnId,
    onProjectManagerAction,
    emptyStateTitle,
    emptyStateDescription,
    className,
}: ChatPanelMessagesProps) {
    const scrollRef = React.useRef<HTMLDivElement>(null)
    const bottomRef = React.useRef<HTMLDivElement>(null)
    const shouldFollowOutputRef = React.useRef(true)
    const lastMessageCountRef = React.useRef(messages.length)
    const [pendingRollbackMessage, setPendingRollbackMessage] = React.useState<ChatMessage | null>(null)

    const isNearBottom = React.useCallback((element: HTMLDivElement) => {
        const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight
        return distanceFromBottom <= 32
    }, [])

    const scrollToBottom = React.useCallback((behavior: ScrollBehavior = 'smooth') => {
        bottomRef.current?.scrollIntoView({ behavior })
    }, [])

    const handleScroll = React.useCallback(() => {
        const scrollElement = scrollRef.current
        if (!scrollElement) {
            return
        }

        shouldFollowOutputRef.current = isNearBottom(scrollElement)
    }, [isNearBottom])

    const pauseFollowingOutput = React.useCallback(() => {
        if (isLoading) {
            shouldFollowOutputRef.current = false
        }
    }, [isLoading])

    const handleKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
        if (
            event.key === 'ArrowUp' ||
            event.key === 'ArrowDown' ||
            event.key === 'PageUp' ||
            event.key === 'PageDown' ||
            event.key === 'Home' ||
            event.key === 'End' ||
            event.key === ' '
        ) {
            pauseFollowingOutput()
        }
    }, [pauseFollowingOutput])

    // 自动滚动到底部
    React.useEffect(() => {
        const hasNewMessage = messages.length > lastMessageCountRef.current
        lastMessageCountRef.current = messages.length

        if (hasNewMessage) {
            shouldFollowOutputRef.current = true
        }

        if (shouldFollowOutputRef.current) {
            requestAnimationFrame(() => {
                if (shouldFollowOutputRef.current) {
                    scrollToBottom('auto')
                }
            })
        }
    }, [messages, isLoading, scrollToBottom])

    const visibleMessages = contextIntroMessage
        ? [contextIntroMessage, ...messages]
        : messages

    const handleCopyUserMessage = React.useCallback(async (content: string) => {
        if (onCopyUserMessage) {
            onCopyUserMessage(content)
            return
        }

        try {
            await navigator.clipboard.writeText(content)
            toast.success('已复制到剪贴板')
        } catch {
            toast.error('复制失败')
        }
    }, [onCopyUserMessage])

    // 空状态
    if (visibleMessages.length === 0) {
        return (
            <div
                className={cn(
                    'flex-1 flex flex-col items-center justify-center',
                    'text-muted-foreground',
                    'p-8',
                    className
                )}
            >
                <div className="flex flex-col items-center gap-3">
                    <div className="p-3 rounded-full">
                        <img src="/startnoow-logo.svg" alt="StartNoow" className="h-16 w-16" />
                    </div>
                    <div className="text-center space-y-1">
                        <p className="text-sm font-medium text-foreground">
                            {emptyStateTitle || '开始与 AI 对话'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {emptyStateDescription || '在下方输入框中输入消息，或使用 @引用内容'}
                        </p>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <>
            <div
                ref={scrollRef}
                onScroll={handleScroll}
                onWheel={pauseFollowingOutput}
                onTouchMove={pauseFollowingOutput}
                onKeyDown={handleKeyDown}
                className={cn(
                    'flex-1 overflow-y-auto',
                    'px-4 py-4',
                    'space-y-4',
                    className
                )}
            >
                {visibleMessages.map((message, index) => (
                    contextIntroMessage && message.id === contextIntroMessage.id ? (
                        <ProjectContextIntroMessage
                            key={message.id}
                            message={message}
                            state={contextIntroState}
                            onAction={onProjectManagerAction}
                        />
                    ) : (
                        <MessageItem
                            key={message.id}
                            role={message.role}
                            content={message.content}
                            toolInvocations={message.toolInvocations}
                            projectManagerCard={message.projectManagerCard}
                            executionPlan={message.executionPlan}
                            isLoading={isLoading}
                            isLastMessage={index === visibleMessages.length - 1}
                            onHumanResponse={onHumanResponse}
                            onNextStepClick={onNextStepClick}
                            onCopyUserMessage={message.role === 'user' ? handleCopyUserMessage : undefined}
                            onRollbackUserMessage={message.role === 'user' && message.turnId ? () => setPendingRollbackMessage(message) : undefined}
                            canRollback={message.role === 'user' && !!message.turnId && !!onRollbackUserMessage}
                            isRollingBack={!!message.turnId && rollingBackTurnId === message.turnId}
                            onProjectManagerAction={onProjectManagerAction}
                            agentId={message.agentId}
                            agentName={message.agentName}
                            agentIcon={message.agentIcon}
                            showAgentIdentity={message.showAgentIdentity}
                        />
                    )
                ))}

                {/* 滚动锚点 */}
                <div ref={bottomRef} />
            </div>

            <AlertDialog open={!!pendingRollbackMessage} onOpenChange={(open) => !open && setPendingRollbackMessage(null)}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>撤回这条指令？</AlertDialogTitle>
                        <AlertDialogDescription>
                            将撤回这条指令及其之后由 AI 产生的更改，并把指令回填到输入框。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={!!rollingBackTurnId}>取消</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-white hover:bg-destructive/90"
                            disabled={!!rollingBackTurnId}
                            onClick={(event) => {
                                event.preventDefault()
                                const target = pendingRollbackMessage
                                if (!target || !onRollbackUserMessage) return

                                void onRollbackUserMessage(target).finally(() => {
                                    setPendingRollbackMessage(null)
                                })
                            }}
                        >
                            确认撤回
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    )
}

function ProjectContextIntroMessage({
    message,
    state,
    onAction,
}: {
    message: ChatMessage
    state?: ProjectAiPanelState | null
    onAction?: (action: ProjectAiPanelAction) => void
}) {
    if (!state) {
        return (
            <div className="w-full space-y-3">
                <ProjectContextIntroIdentity message={message} />
                <p className="text-sm leading-6 text-zinc-700 dark:text-zinc-300">
                    {message.content}
                </p>
            </div>
        )
    }

    const toneStyle = getProjectManagerToneStyle(state.pulseCard.tone)
    const phaseLabel = state.pulseCard.phaseLabel ?? state.header.metaLabel
    const decisionCard = state.decisionCard
    const topRiskSummary = state.pulseCard.topRiskSummary
    const summary = state.pulseCard.summary
    const riskOrDecision = decisionCard
        ? {
            label: '待确认',
            title: decisionCard.title,
            description: decisionCard.question,
            toneClass: 'border-amber-200/80 bg-amber-50/70 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200',
        }
        : topRiskSummary
            ? {
                label: '当前风险',
                title: state.pulseCard.statusLabel,
                description: topRiskSummary,
                toneClass: 'border-orange-200/80 bg-orange-50/70 text-orange-800 dark:border-orange-900/60 dark:bg-orange-950/20 dark:text-orange-200',
            }
            : {
                label: '当前判断',
                title: state.pulseCard.statusLabel,
                description: summary,
                toneClass: 'border-border/70 bg-muted/25 text-muted-foreground',
            }

    return (
        <div className="w-full space-y-3">
            <ProjectContextIntroIdentity message={message} />

            <div className={cn('rounded-[18px] border p-3.5 shadow-sm backdrop-blur-sm', toneStyle.shell)}>
                <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                            项目状态
                        </p>
                        <p className="text-[13px] font-semibold leading-5 text-foreground">
                            我已经整理了当前项目状态
                        </p>
                    </div>

                    <Badge
                        variant="outline"
                        className={cn('shrink-0 border px-2 py-0.5 text-[10px] font-medium', toneStyle.badge)}
                    >
                        {state.pulseCard.statusLabel}
                    </Badge>
                </div>

                <div className="mt-3 grid gap-2">
                    <ProjectContextRow
                        label="当前阶段"
                        title={phaseLabel}
                        description={`${state.pulseCard.metrics.openTasks} 个未完成任务，${state.pulseCard.metrics.inProgressTasks} 个正在推进`}
                    />

                    <ProjectContextRow
                        label={riskOrDecision.label}
                        title={riskOrDecision.title}
                        description={riskOrDecision.description}
                        className={riskOrDecision.toneClass}
                    />

                    <ProjectContextRow
                        label="可以继续追问"
                        title="风险、阶段拆解或下一步动作"
                        description="我会基于当前项目状态继续推进。"
                    />
                </div>

                {state.primaryAction || state.secondaryAction ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 dark:border-white/10">
                        {state.primaryAction ? (
                            <ProjectIntroActionButton action={state.primaryAction} onAction={onAction} />
                        ) : null}
                        {state.secondaryAction ? (
                            <ProjectIntroActionButton action={state.secondaryAction} onAction={onAction} variant="outline" />
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    )
}

function ProjectContextIntroIdentity({ message }: { message: ChatMessage }) {
    return (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border border-border/60 bg-muted/40 text-sm">
                <span>{message.agentIcon || '🤖'}</span>
            </div>
            <span className="font-medium text-foreground">
                {message.agentName || message.agentId || '智能成员'}
            </span>
        </div>
    )
}

function ProjectContextRow({
    label,
    title,
    description,
    className,
}: {
    label: string
    title: string
    description: string
    className?: string
}) {
    return (
        <div className={cn('rounded-lg border border-border/60 bg-background/75 px-2.5 py-2', className)}>
            <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    {label}
                </p>
                <p className="mt-0.5 text-[13px] font-semibold leading-5 text-foreground break-words">
                    {title}
                </p>
                <p className="mt-0.5 text-[11px] leading-[18px] text-muted-foreground">
                    {description}
                </p>
            </div>
        </div>
    )
}

function ProjectIntroActionButton({
    action,
    onAction,
    variant = 'secondary',
}: {
    action: ProjectAiPanelAction
    onAction?: (action: ProjectAiPanelAction) => void
    variant?: 'secondary' | 'outline'
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={variant}
            className="h-7 rounded-full px-2.5 text-[12px]"
            onClick={() => onAction?.(action)}
        >
            {action.type === 'prompt' ? (
                <MessageSquareText className="h-3.5 w-3.5" />
            ) : (
                <ArrowUpRight className="h-3.5 w-3.5" />
            )}
            {action.label}
        </Button>
    )
}
