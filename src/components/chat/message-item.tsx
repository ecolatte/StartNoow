'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { ThinkingProcess } from './thinking-process'
import { ExecutionSteps } from './execution-steps'
import { MentionChip, parseMentionUrl } from './mention-chip'
import { MarkdownRenderer } from './markdown-renderer'
import { HumanInteractionCard } from './human-interaction-card'
import { SubAgentExecutor } from './skill-executor'
import { PlannerSteps, type ExecutionPlan } from './planner-steps'
import { ProjectManagerAlertCard } from './project-manager-alert-card'
import type { ProjectAiPanelAction, ProjectManagerAlertCardData } from '@/lib/ai/project-manager-ui'

import { CheckCircle, Copy, RotateCcw, X } from 'lucide-react'

// 工具调用类型
interface ToolInvocation {
    toolCallId?: string
    toolName: string
    args: Record<string, any>
    result?: any
    state: 'pending' | 'result' | 'error'
}

// 解析后的消息结构
interface ParsedMessage {
    thought?: string | null
    answer: string
    isThinking?: boolean
}

interface MessageItemProps {
    /** 消息角色 */
    role: 'user' | 'assistant'
    /** 原始消息内容 */
    content: string
    /** 解析后的消息（仅 assistant） */
    parsed?: ParsedMessage | null
    /** 工具调用列表 */
    toolInvocations?: ToolInvocation[]
    /** 执行计划（Planner Agent 生成） */
    executionPlan?: ExecutionPlan
    /** 项目经理结构化卡片 */
    projectManagerCard?: ProjectManagerAlertCardData
    /** 是否正在加载 */
    isLoading?: boolean
    /** 是否是最后一条消息 */
    isLastMessage?: boolean
    /** 思考开始时间 */
    thinkingStartTime?: number
    /** 快捷操作按钮 */
    suggestedActions?: Array<{
        label: string
        action: () => void
    }>
    /** 模板选择回调 */
    onTemplateSelect?: (templateId: string) => void
    /** 确认操作回调 */
    onConfirmAction?: (action: string, toolCallId?: string) => void
    /** 取消操作回调 */
    onCancelAction?: (toolCallId?: string) => void
    /** Human-in-the-Loop 回调 */
    onHumanResponse?: (toolCallId: string, result: string) => void
    /** 下一步建议点击回调 */
    onNextStepClick?: (prompt: string) => void
    /** 用户消息复制 */
    onCopyUserMessage?: (content: string) => void
    /** 用户消息撤回 */
    onRollbackUserMessage?: (content: string) => void
    /** 是否允许撤回该用户消息 */
    canRollback?: boolean
    /** 是否正在撤回该消息 */
    isRollingBack?: boolean
    /** 项目经理卡片动作回调 */
    onProjectManagerAction?: (action: ProjectAiPanelAction) => void
    /** 自定义类名 */
    className?: string
    /** 🆕 智能体 ID */
    agentId?: string
    /** 🆕 智能体名称（显示名） */
    agentName?: string
    /** 🆕 智能体图标 */
    agentIcon?: string
    /** 🆕 是否显示当前介入的智能成员身份 */
    showAgentIdentity?: boolean
    /** 🆕 是否启用文字出现动画 */
    enableAnimation?: boolean
    /** 🆕 AI 思考过程（Qwen Thinking Mode） */
    reasoning?: string
}

/**
 * 清洗消息内容 - 移除系统标签和隐式上下文
 */
function cleanMessageContent(content: string): string {
    if (!content) return ''
    let cleaned = content

    // 移除 <system_context>...</system_context>
    cleaned = cleaned.replace(/<system_context>[\s\S]*?<\/system_context>/g, '')
    cleaned = cleaned.replace(/<system_context>[\s\S]*/g, '')

    // 移除 <editor_context>...</editor_context>
    cleaned = cleaned.replace(/<editor_context>[\s\S]*?<\/editor_context>/g, '')
    cleaned = cleaned.replace(/<editor_context>[\s\S]*/g, '')

    // 移除 <active_context ... />
    cleaned = cleaned.replace(/<active_context[^>]*\/>/g, '')

    // 移除 <thought>...</thought>
    cleaned = cleaned.replace(/<thought>[\s\S]*?<\/thought>/g, '')
    cleaned = cleaned.replace(/<thought>[\s\S]*/g, '')

    // 移除 [User is referring to ...] 格式的隐式上下文提示
    cleaned = cleaned.replace(/\[User is referring to[^\]]*\]\s*/gi, '')

    // 移除 [Active context: ...] 格式
    cleaned = cleaned.replace(/\[Active context:[^\]]*\]\s*/gi, '')

    // 移除附件标记 [附件: ...]
    cleaned = cleaned.replace(/\[附件:[^\]]*\]\s*/gi, '')

    // 移除残留标签
    cleaned = cleaned.replace(/<\/?t(?:h(?:o(?:u(?:g(?:ht?)?)?)?)?)?>?$/g, '')

    // 清理多余的空行
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n')

    return cleaned.trim()
}

/**
 * 去重相邻重复文本并清理多余换行
 * 🔧 注意：只对中文内容进行去重，避免误伤任务编号等数字序列
 */
function deduplicateText(text: string): string {
    if (!text || text.length < 5) return text

    let result = text

    // 1. 移除重复的字符序列（如 "啊啊啊啊" -> "啊啊"）- 仅中文字符
    result = result.replace(/([\u4e00-\u9fa5])\1{3,}/g, '$1$1') // 连续4个以上相同中文字符 -> 2个

    // 🔧 FIX: 移除了对任意字符的去重规则，避免误伤数字序列如 "t234234234"
    // 原规则: result = result.replace(/(.{2,8})\1{2,}/g, '$1') 会把 t234234234 变成 t234

    // 2. 移除重复的词组（如 "本月本月本月" -> "本月"）- 仅中文
    result = result.replace(/([\u4e00-\u9fa5]{2,6})\1+/g, '$1')

    // 3. 移除重复的短语（如 "盈亏情况盈亏情况" -> "盈亏情况"）- 仅中文
    result = result.replace(/([\u4e00-\u9fa5]{2,12})\1+/g, '$1')

    // 4. 清理多余的换行（3个以上换行 -> 2个）
    result = result.replace(/\n{3,}/g, '\n\n')

    // 5. 清理行首行尾多余空格
    result = result.split('\n').map(line => line.trim()).join('\n')

    // 6. 移除开头的多余换行
    result = result.replace(/^\n+/, '')

    // 7. 检测并移除相邻重复的句子
    const sentences = result.split(/([。！？])/g)
    const dedupedSentences: string[] = []
    let prevSentence = ''

    for (let i = 0; i < sentences.length; i++) {
        const current = sentences[i]
        // 标点符号直接保留
        if (/^[。！？]$/.test(current)) {
            dedupedSentences.push(current)
            continue
        }
        // 非空且不重复的句子才保留
        if (current.trim() && current !== prevSentence) {
            dedupedSentences.push(current)
            prevSentence = current
        }
    }

    return dedupedSentences.join('').trim()
}

/**
 * 检测内容是否疑似文档全文（需要拦截）
 * - 包含多个 Markdown 标题
 * - 超过阈值字数
 * - 包含大段代码块
 */
function isLikelyFullDocument(content: string): boolean {
    if (!content) return false

    // 短文本（200字以内）直接放行
    if (content.length <= 200) return false

    // 检测 Markdown 标题数量 (## 或 ### 开头)
    const headingCount = (content.match(/^#{1,3}\s+/gm) || []).length
    if (headingCount >= 3) return true

    // 检测是否包含 HTML 标签结构（如 <h1>, <h2>, <p> 等）
    const htmlTagCount = (content.match(/<(h[1-6]|p|ul|li|div|section)[\s>]/gi) || []).length
    if (htmlTagCount >= 5) return true

    // 超长文本（500字以上）
    if (content.length > 500) return true

    return false
}

/**
 * 截断并格式化过长的内容
 */
function truncateContent(content: string, maxLength: number = 150): string {
    if (content.length <= maxLength) return content

    // 尝试在句子边界截断
    const truncated = content.slice(0, maxLength)
    const lastPunctuation = Math.max(
        truncated.lastIndexOf('。'),
        truncated.lastIndexOf('！'),
        truncated.lastIndexOf('？'),
        truncated.lastIndexOf('，'),
        truncated.lastIndexOf('.')
    )

    if (lastPunctuation > maxLength * 0.5) {
        return truncated.slice(0, lastPunctuation + 1)
    }

    return truncated + '...'
}

function isImageLikeAgentIcon(value: string): boolean {
    return value.startsWith('/') || value.startsWith('http://') || value.startsWith('https://')
}

/**
 * 渲染包含 Mention 链接的文本内容
 * 支持 Markdown 链接格式: [label](mention://type/id/label)
 */
function renderContentWithMentions(content: string): React.ReactNode {
    if (!content) return null

    // 正则匹配 Markdown 链接格式
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g
    const parts: React.ReactNode[] = []
    let lastIndex = 0
    let match: RegExpExecArray | null
    let key = 0

    while ((match = linkRegex.exec(content)) !== null) {
        // 添加链接前的文本
        if (match.index > lastIndex) {
            parts.push(content.slice(lastIndex, match.index))
        }

        const [, label, href] = match
        const mentionData = parseMentionUrl(href)

        if (mentionData) {
            // Mention 链接 -> 渲染为 MentionChip
            parts.push(
                <MentionChip
                    key={key++}
                    type={mentionData.type}
                    id={mentionData.id}
                    label={mentionData.label}
                />
            )
        } else {
            // 普通链接 -> 渲染为普通超链接
            parts.push(
                <a
                    key={key++}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-500 hover:underline"
                >
                    {label}
                </a>
            )
        }

        lastIndex = match.index + match[0].length
    }

    // 添加剩余文本
    if (lastIndex < content.length) {
        parts.push(content.slice(lastIndex))
    }

    return parts.length > 0 ? parts : content
}

/**
 * 消息项组件 - ChatGPT 风格优雅排版
 */
export function MessageItem({
    role,
    content,
    parsed,
    toolInvocations,
    executionPlan,
    projectManagerCard,
    isLoading,
    isLastMessage,
    thinkingStartTime,
    suggestedActions,
    onTemplateSelect,
    onConfirmAction,
    onCancelAction,
    onHumanResponse,
    onNextStepClick,
    onCopyUserMessage,
    onRollbackUserMessage,
    canRollback,
    isRollingBack,
    onProjectManagerAction,
    className,
    agentId,
    agentName,
    agentIcon,
    showAgentIdentity,
    enableAnimation,
    reasoning,
}: MessageItemProps) {
    // 用户消息
    if (role === 'user') {
        const cleanedContent = cleanMessageContent(content)

        // 🔧 过滤掉 HITL 相关的隐式消息，这些不应该显示给用户
        // 这些消息是用于 AI 继续执行操作的内部消息
        if (cleanedContent.startsWith('[用户响应]') || cleanedContent.startsWith('[HITL 确认]')) {
            return null
        }

        return (
            <div className={cn('w-full', className)}>
                <div
                    className={cn(
                        'w-full rounded-lg px-3 py-1.5',
                        'bg-muted/40 dark:bg-muted/20',
                        'border border-border/40',
                        'text-sm leading-3 text-foreground'
                    )}
                >
                    <p className="whitespace-pre-wrap leading-6">{renderContentWithMentions(cleanedContent)}</p>
                </div>
                <div className="mt-1.5 flex items-center justify-end gap-1 text-muted-foreground">
                    <button
                        type="button"
                        onClick={() => onCopyUserMessage?.(cleanedContent)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                        title="复制"
                        aria-label="复制"
                        disabled={!onCopyUserMessage}
                    >
                        <Copy className="h-3.5 w-3.5" />
                    </button>
                    {canRollback && (
                        <button
                            type="button"
                            onClick={() => onRollbackUserMessage?.(cleanedContent)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                            title="撤回"
                            aria-label="撤回"
                            disabled={!onRollbackUserMessage || isRollingBack}
                        >
                            <RotateCcw className={cn('h-3.5 w-3.5', isRollingBack && 'animate-spin')} />
                        </button>
                    )}
                </div>
            </div>
        )
    }

    // Assistant 消息
    const rawContent = deduplicateText(cleanMessageContent(parsed?.answer || content))
    const shouldShowAgentIdentity = !!showAgentIdentity && !!(agentName || agentIcon || agentId)
    const hasThought = !!parsed?.thought
    const hasToolCalls = toolInvocations && toolInvocations.length > 0
    const hasSuggestedActions = suggestedActions && suggestedActions.length > 0


    // 决定实际显示的内容
    // 🔧 修复：只有在工具调用进行中且没有文本内容时才隐藏
    // 如果有文本内容，应该显示出来（AI 的回复）
    const allToolsCompleted = !toolInvocations?.some(inv => inv.state === 'pending')
    const shouldHideContent = hasToolCalls && !allToolsCompleted && !rawContent
    const fullDisplayContent = (shouldHideContent)
        ? ''
        : rawContent

    // 🆕 前置确认语检测：将确认语句分离出来，在工具调用之前显示
    // 匹配模式：以常见确认词开头，到第一个句号/感叹号结束的短句
    const prefixConfirmationPattern = /^(好的|收到|明白|了解|我将|让我|正在|开始|我来|我会|我帮你|我帮您|我这就|好，我|好，让我|嗯，|OK，|OK!|好！)[^。！\n]{0,60}[。！]/
    const prefixMatch = hasToolCalls ? fullDisplayContent.match(prefixConfirmationPattern) : null

    // 如果检测到前置确认语，分离出来
    const prefixContent = prefixMatch ? prefixMatch[0] : ''
    const displayContent = prefixMatch
        ? fullDisplayContent.slice(prefixMatch[0].length).trim()
        : fullDisplayContent

    // 检测 askHuman 工具调用（需要用户交互）
    // 只显示有有效 question 的 pending 状态调用
    const askHumanInvocations = toolInvocations?.filter(inv =>
        inv.toolName === 'askHuman' && inv.state === 'pending' && inv.args?.question
    ) || []

    // 🔧 检测已完成的 askHuman 工具调用（显示用户响应结果）
    const completedAskHumanInvocations = toolInvocations?.filter(inv =>
        inv.toolName === 'askHuman' && inv.state === 'result' && inv.result?.responded
    ) || []

    // 检测 skill 工具调用（需要启动子智能体）
    const skillInvocations = toolInvocations?.filter(inv =>
        inv.toolName.startsWith('skill_') &&
        inv.state === 'result' &&
        inv.result?.requiresSubAgent === true
    ) || []

    // 过滤掉 askHuman 和 skill 工具，让其他工具正常显示在 ExecutionSteps 中
    const nonSpecialTools = toolInvocations?.filter(inv =>
        inv.toolName !== 'askHuman' &&
        !(inv.toolName.startsWith('skill_') && inv.result?.requiresSubAgent)
    )

    return (
        <div className={cn('w-full space-y-3', className)}>
            {shouldShowAgentIdentity && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <div className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border border-border/60 bg-muted/40 text-sm">
                        {agentIcon && isImageLikeAgentIcon(agentIcon) ? (
                            <img
                                src={agentIcon}
                                alt={agentName || '智能成员'}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <span>{agentIcon || '🤖'}</span>
                        )}
                    </div>
                    <span className="font-medium text-foreground">{agentName || agentId || '智能成员'}</span>
                    <span>已介入</span>
                </div>
            )}


            {/* 🆕 AI 思考过程 - Qwen Thinking Mode (优先显示) */}
            {reasoning && (
                <ThinkingProcess
                    content={reasoning}
                    isThinking={isLastMessage && isLoading && !content}
                    startTime={thinkingStartTime}
                    endTime={content ? Date.now() : undefined}
                />
            )}

            {/* 思考过程 - 旧格式（<thought>标签），如果没有 reasoning 才显示 */}
            {!reasoning && hasThought && (
                <ThinkingProcess
                    content={parsed!.thought!}
                    isThinking={parsed?.isThinking && isLastMessage && isLoading}
                    startTime={thinkingStartTime}
                    endTime={!parsed?.isThinking ? Date.now() : undefined}
                />
            )}

            {/* 执行计划 - Planner Agent 生成的步骤 */}
            {/* 🔧 FIX: 当有 skillInvocations 子代理执行时，不显示 PlannerSteps，避免重复展示 "执行技能" */}
            {executionPlan && skillInvocations.length === 0 && (
                <>
                    <PlannerSteps
                        plan={executionPlan}
                    />

                </>
            )}

            {/* 🆕 前置确认语 - 在工具调用之前显示 */}
            {prefixContent && (
                <div className="text-sm text-zinc-700 dark:text-zinc-300 leading-6">
                    <MarkdownRenderer content={prefixContent} />
                </div>
            )}

            {/* 工具执行状态 - 结构化步骤列表（排除特殊工具） */}
            {nonSpecialTools && nonSpecialTools.length > 0 && (
                <ExecutionSteps
                    tools={nonSpecialTools}
                    onConfirmAction={onConfirmAction}
                    onCancelAction={onCancelAction}
                    onNextStepClick={onNextStepClick}
                />
            )}

            {/* Sub-Agent 执行卡片 */}
            {skillInvocations.map(inv => (
                <SubAgentExecutor
                    key={inv.toolCallId}
                    skillData={{
                        skillId: inv.result.skillId,
                        skillName: inv.result.skillName,
                        subAgentPrompt: inv.result.subAgentPrompt,
                        subAgentTools: inv.result.subAgentTools || [],
                        modelRole: inv.result.modelRole,
                        artifacts: inv.result.artifacts,
                        knowledge: inv.result.knowledge,
                        parameters: inv.result.data?.parameters,
                        estimatedDuration: inv.result.data?.estimatedDuration,
                    }}
                    userMessage={content}
                />
            ))}

            {/* Human-in-the-Loop 交互卡片 */}
            {askHumanInvocations.map(inv => (
                <HumanInteractionCard
                    key={inv.toolCallId}
                    toolCallId={inv.toolCallId || ''}
                    type={inv.args.type as 'text' | 'confirmation' | 'choice'}
                    question={inv.args.question}
                    options={inv.args.options}
                    riskLevel={inv.args.riskLevel || inv.args.risk_level}
                    context={inv.args.context}
                    subject={inv.args.subject}
                    onSubmit={onHumanResponse || (() => { })}
                    disabled={!onHumanResponse}
                    confirmLabel={inv.args.confirmLabel || inv.args.confirm_label}
                    cancelLabel={inv.args.cancelLabel || inv.args.cancel_label}
                />
            ))}

            {/* 🔧 已完成的 Human-in-the-Loop 确认显示 */}
            {completedAskHumanInvocations.map(inv => {
                const response = inv.result?.userResponse
                const isConfirmed = response === 'confirmed'
                const isCancelled = response === 'cancelled'

                return (
                    <div
                        key={inv.toolCallId}
                        className="my-1 px-1"
                    >
                        <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
                            {isConfirmed ? (
                                <span>已确认</span>
                            ) : isCancelled ? (
                                <span>已取消</span>
                            ) : (
                                <>
                                    <span>已回复: </span>
                                    <span className="font-medium text-foreground">{response}</span>
                                </>
                            )}
                        </div>
                    </div>
                )
            })}

            {/* 主要内容 - Markdown 渲染 */}
            {displayContent && (
                <div
                    className={cn(
                        'w-full',
                        'text-sm leading-6',
                        'text-zinc-700 dark:text-zinc-300',
                        enableAnimation && 'ai-message-animated'
                    )}
                >
                    <MarkdownRenderer content={displayContent} />
                </div>
            )}

            {projectManagerCard ? (
                <ProjectManagerAlertCard
                    card={projectManagerCard}
                    onAction={onProjectManagerAction}
                />
            ) : null}

            {/* 正在生成中的占位 */}
            {!displayContent && isLoading && isLastMessage && !hasThought && (
                <div className="flex items-center gap-2 text-zinc-400 dark:text-zinc-500">
                    <div className="flex gap-1">
                        <span className="w-1 h-1 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-1 h-1 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-1 h-1 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                    <span className="text-xs">正在思考</span>
                </div>
            )}

            {/* 建议操作 - 仅在有操作时显示分割线 */}
            {hasSuggestedActions && (
                <>
                    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3 mt-4" />
                    <div className="flex flex-wrap gap-2">
                        {suggestedActions!.map((action, idx) => (
                            <button
                                key={idx}
                                onClick={action.action}
                                className={cn(
                                    'inline-flex items-center gap-1.5 px-3 py-1.5',
                                    'text-xs font-medium',
                                    'rounded-full border border-zinc-200 dark:border-zinc-700',
                                    'text-zinc-600 dark:text-zinc-400',
                                    'hover:bg-zinc-50 dark:hover:bg-zinc-800',
                                    'hover:border-zinc-300 dark:hover:border-zinc-600',
                                    'transition-colors duration-150'
                                )}
                            >
                                {action.label}
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    )
}
