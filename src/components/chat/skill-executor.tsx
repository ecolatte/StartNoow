'use client'

/**
 * SubAgentExecutor - 子智能体执行组件
 * 
 * 当 Skill 返回 requiresSubAgent: true 时，此组件负责：
 * 1. 显示子智能体执行状态
 * 2. 启动新的 chat stream（使用 Skill 的 System Prompt）
 * 3. 显示子智能体的工具调用和输出
 * 
 * 参考 Anthropic Agent Skills 规范设计
 */

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    Bot,
    Loader2,
    CheckCircle2,
    XCircle,
    ChevronDown,
    ChevronRight,
    Sparkles,
    Zap,
    Clock,
    Brain,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ExecutionSteps } from './execution-steps'
import { useUIStore } from '@/stores/ui-store'
import {
    getScopeDocumentId,
    getScopeEntity,
    getScopeProjectId,
} from '@/lib/ai/operation-scope'

import { ThinkingProcess } from './thinking-process'

// ============================================
// Types
// ============================================

interface SkillExecutionData {
    skillId: string
    skillName: string
    subAgentPrompt: string
    subAgentTools: string[]
    modelRole?: 'router' | 'reasoning' | 'vision'
    artifacts?: Array<{
        type: string
        displayName?: string
        schema?: Record<string, unknown>
    }>
    knowledge?: {
        context?: string[]
        searchScope?: 'restricted' | 'global'
    }
    parameters?: Record<string, unknown>
    estimatedDuration?: number
}

interface SubAgentExecutorProps {
    skillData: SkillExecutionData
    userMessage: string
    onComplete?: (result: unknown) => void
    onError?: (error: Error) => void
    className?: string
}

type ExecutionPhase = 'initializing' | 'executing' | 'completed' | 'error'

interface ToolInvocation {
    toolCallId: string
    toolName: string
    args: Record<string, unknown>
    result?: unknown
    state: 'pending' | 'result' | 'error'
}

// ============================================
// Sub-Components
// ============================================

function PhaseIndicator({ phase, skillName }: { phase: ExecutionPhase; skillName: string }) {
    const config = {
        initializing: {
            icon: Zap,
            text: `正在启动 ${skillName}...`,
            colorClass: 'text-blue-500',
            bgClass: 'bg-blue-50 dark:bg-blue-950/30',
        },
        executing: {
            icon: Brain,
            text: `${skillName} 执行中...`,
            colorClass: 'text-purple-500',
            bgClass: 'bg-purple-50 dark:bg-purple-950/30',
        },
        completed: {
            icon: CheckCircle2,
            text: `${skillName} 已完成`,
            colorClass: 'text-green-500',
            bgClass: 'bg-green-50 dark:bg-green-950/30',
        },
        error: {
            icon: XCircle,
            text: `${skillName} 执行失败`,
            colorClass: 'text-red-500',
            bgClass: 'bg-red-50 dark:bg-red-950/30',
        },
    }

    const { icon: Icon, text, colorClass, bgClass } = config[phase]

    return (
        <div className={cn("flex items-center gap-2 px-3 py-2 rounded-lg", bgClass)}>
            {phase === 'initializing' || phase === 'executing' ? (
                <Loader2 className={cn("h-4 w-4 animate-spin", colorClass)} />
            ) : (
                <Icon className={cn("h-4 w-4", colorClass)} />
            )}
            <span className={cn("text-sm font-medium", colorClass)}>{text}</span>
        </div>
    )
}

function SkillInfoBadge({
    modelRole,
    estimatedDuration,
    toolCount,
}: {
    modelRole?: string
    estimatedDuration?: number
    toolCount: number
}) {
    return (
        <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            {modelRole && (
                <span className="flex items-center gap-1">
                    <Bot className="h-3 w-3" />
                    {modelRole === 'reasoning' ? '深度推理' : modelRole === 'vision' ? '多模态' : '快速响应'}
                </span>
            )}
            {estimatedDuration && (
                <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    ~{estimatedDuration}s
                </span>
            )}
            <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                {toolCount} 工具
            </span>
        </div>
    )
}

// ============================================
// Main Component
// ============================================

export function SubAgentExecutor({
    skillData,
    userMessage,
    onComplete,
    onError,
    className,
}: SubAgentExecutorProps) {
    const [phase, setPhase] = React.useState<ExecutionPhase>('initializing')
    const [isExpanded, setIsExpanded] = React.useState(true)
    const [tools, setTools] = React.useState<ToolInvocation[]>([])
    const [output, setOutput] = React.useState<string>('')
    const [reasoning, setReasoning] = React.useState<string>('')  // 🆕 AI 思考过程
    const [error, setError] = React.useState<string | null>(null)
    const abortControllerRef = React.useRef<AbortController | null>(null)
    const phaseRef = React.useRef<ExecutionPhase>('initializing')

    const operationScope = useUIStore((state) => state.operationScope)
    const projectId = getScopeProjectId(operationScope)
    const docId = getScopeDocumentId(operationScope)
    const clientId = getScopeEntity(operationScope, 'client')?.id
    const surfaceState = operationScope?.surfaceState as Record<string, unknown> | undefined

    React.useEffect(() => {
        phaseRef.current = phase
    }, [phase])

    // 执行子智能体
    React.useEffect(() => {
        const executeSubAgent = async () => {
            try {
                setPhase('executing')
                abortControllerRef.current = new AbortController()

                // 调用专门的子智能体 API
                const response = await fetch('/api/chat/skill-runner', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        skillId: skillData.skillId,
                        systemPrompt: skillData.subAgentPrompt,
                        tools: skillData.subAgentTools,
                        userMessage,
                        modelRole: skillData.modelRole,
                        knowledge: skillData.knowledge,
                        workspaceId: operationScope?.workspaceId,
                        context: {
                            type: operationScope?.surface,
                            projectId,
                            docId,
                            clientId,
                            workspaceId: operationScope?.workspaceId,
                            operationScope: operationScope || undefined,
                            extra: {
                                ...(surfaceState || {}),
                                workspaceId: operationScope?.workspaceId,
                                surface: operationScope?.surface,
                                subView: operationScope?.subView,
                            },
                        },
                    }),
                    signal: abortControllerRef.current.signal,
                })

                if (!response.ok) {
                    throw new Error(`Sub-agent API error: ${response.status}`)
                }

                // 处理流式响应
                const reader = response.body?.getReader()
                if (!reader) throw new Error('No response body')

                const decoder = new TextDecoder()
                let buffer = ''

                while (true) {
                    const { done, value } = await reader.read()
                    if (done) break

                    buffer += decoder.decode(value, { stream: true })
                    const lines = buffer.split('\n')
                    buffer = lines.pop() || ''

                    for (const line of lines) {
                        if (!line.trim()) continue

                        try {
                            // 解析 AI SDK 流格式
                            const colonIdx = line.indexOf(':')
                            if (colonIdx === -1) continue

                            const typeCode = line.slice(0, colonIdx)
                            const data = JSON.parse(line.slice(colonIdx + 1))

                            switch (typeCode) {
                                case 'r': // 🆕 reasoning-delta (Qwen Thinking Mode)
                                    setReasoning(prev => prev + data)
                                    break
                                case '0': // text-delta
                                    setOutput(prev => prev + data)
                                    break
                                case '9': // tool-call
                                    setTools(prev => [...prev, {
                                        toolCallId: data.toolCallId,
                                        toolName: data.toolName,
                                        args: data.args,
                                        state: 'pending',
                                    }])
                                    break
                                case 'a': // tool-result
                                    setTools(prev => prev.map(t =>
                                        t.toolCallId === data.toolCallId
                                            ? { ...t, result: data.result, state: 'result' }
                                            : t
                                    ))
                                    break
                                case 'd': // finish
                                    setPhase('completed')
                                    onComplete?.(data)
                                    break
                            }
                        } catch (e) {
                            console.warn('Failed to parse stream line:', line, e)
                        }
                    }
                }

                if (phaseRef.current !== 'completed') {
                    setPhase('completed')
                }
            } catch (err) {
                if ((err as Error).name === 'AbortError') {
                    console.log('[SubAgentExecutor] Execution aborted')
                    return
                }
                console.error('[SubAgentExecutor] Error:', err)
                setError(err instanceof Error ? err.message : 'Unknown error')
                setPhase('error')
                onError?.(err instanceof Error ? err : new Error('Unknown error'))
            }
        }

        executeSubAgent()

        return () => {
            abortControllerRef.current?.abort()
        }
    }, [skillData, userMessage, onComplete, onError, operationScope, projectId, docId, clientId, surfaceState])

    return (
        <div className={cn(
            "border rounded-lg overflow-hidden",
            "border-zinc-200 dark:border-zinc-800",
            "bg-white dark:bg-zinc-900",
            className
        )}>
            {/* Header */}
            <div
                className="flex items-center justify-between px-4 py-3 bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer"
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <div className="flex items-center gap-3">
                    <div className="p-1.5 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600">
                        <Bot className="h-4 w-4 text-white" />
                    </div>
                    <div>
                        <div className="font-medium text-sm text-zinc-900 dark:text-zinc-100">
                            {skillData.skillName}
                        </div>
                        <SkillInfoBadge
                            modelRole={skillData.modelRole}
                            estimatedDuration={skillData.estimatedDuration}
                            toolCount={skillData.subAgentTools.length}
                        />
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <PhaseIndicator phase={phase} skillName={skillData.skillName} />
                    <Button variant="ghost" size="icon" className="h-7 w-7">
                        {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                        ) : (
                            <ChevronRight className="h-4 w-4" />
                        )}
                    </Button>
                </div>
            </div>

            {/* Content */}
            {isExpanded && (
                <div className="px-4 py-3 space-y-3">


                    {/* Artifacts Info */}
                    {skillData.artifacts && skillData.artifacts.length > 0 && (
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="font-medium">输出 Artifact: </span>
                            {skillData.artifacts.map(a => a.displayName || a.type).join(', ')}
                        </div>
                    )}

                    {/* Knowledge Context */}
                    {skillData.knowledge?.context && skillData.knowledge.context.length > 0 && (
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="font-medium">知识库: </span>
                            {skillData.knowledge.context.join(', ')}
                        </div>
                    )}

                    {/* 🆕 AI 思考过程 - Qwen Thinking Mode */}
                    {reasoning && (
                        <ThinkingProcess
                            content={reasoning}
                            isThinking={phase === 'executing' && !output}
                        />
                    )}

                    {/* Tool Executions */}
                    {tools.length > 0 && (
                        <ExecutionSteps tools={tools} />
                    )}

                    {/* Output */}
                    {output && (
                        <div className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                            {output}
                        </div>
                    )}

                    {/* Error */}
                    {error && (
                        <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded">
                            {error}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
