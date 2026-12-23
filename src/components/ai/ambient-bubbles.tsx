"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, CheckCircle, Globe, FileText, Zap, Sparkles, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ThinkingStep } from "@/hooks/use-ai-chat"
import { TaskMutationCounts } from "@/components/chat/task-mutation-summary"

// ============================================
// Ephemeral Thinking Bubbles
// 思考步骤气泡，显示在输入框上方
// 完成后 3 秒自动消失
// ============================================

interface AmbientBubblesProps {
    steps: ThinkingStep[]
    isThinking: boolean
    thinkingContent?: string
    className?: string
}

// 工具图标映射
const TOOL_ICONS: Record<string, React.ElementType> = {
    webSearch: Globe,
    searchDocuments: Search,
    readDocumentContent: FileText,
    patchDocument: FileText,
    manipulateDocument: FileText,
    updateDocumentContent: FileText,
    generateImage: Sparkles,
    default: Zap,
}

export function AmbientBubbles({ steps, isThinking, thinkingContent, className }: AmbientBubblesProps) {
    const [visibleSteps, setVisibleSteps] = React.useState<ThinkingStep[]>([])
    const dismissTimeoutRef = React.useRef<NodeJS.Timeout | null>(null)

    // 当有新步骤时，更新可见步骤
    React.useEffect(() => {
        if (steps.length > 0) {
            // 只显示最后 3 个步骤
            setVisibleSteps(steps.slice(-3))

            // 清除之前的定时器
            if (dismissTimeoutRef.current) {
                clearTimeout(dismissTimeoutRef.current)
            }
        }
    }, [steps])

    // 当思考完成后，3 秒后清除气泡
    React.useEffect(() => {
        if (!isThinking && visibleSteps.length > 0) {
            dismissTimeoutRef.current = setTimeout(() => {
                setVisibleSteps([])
            }, 3000)

            return () => {
                if (dismissTimeoutRef.current) {
                    clearTimeout(dismissTimeoutRef.current)
                }
            }
        }
    }, [isThinking, visibleSteps.length])

    // 没有可见步骤且不在思考中，不显示
    if (visibleSteps.length === 0 && !isThinking) return null

    return (
        <div className={cn(
            "absolute bottom-full left-1/2 -translate-x-1/2 mb-3",
            "w-full max-w-[500px] px-4",
            "pointer-events-none",
            className
        )}>
            <AnimatePresence mode="popLayout">
                {/* 思考内容气泡 */}
                {isThinking && thinkingContent && (
                    <motion.div
                        key="thinking-content"
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        className="mb-2"
                    >
                        <div className={cn(
                            "px-3 py-2 rounded-lg",
                            "bg-background/95 backdrop-blur-sm",
                            "border border-primary/20",
                            "shadow-lg shadow-primary/5"
                        )}>
                            <div className="flex items-start gap-2">
                                <Loader2 className="h-3.5 w-3.5 shrink-0 mt-0.5 animate-spin text-primary" />
                                <p className="text-xs text-muted-foreground line-clamp-2">
                                    {thinkingContent.slice(0, 100)}
                                    {thinkingContent.length > 100 && '...'}
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* 工具调用步骤 */}
                {visibleSteps.map((step, index) => {
                    const IconComponent = TOOL_ICONS[step.toolName || ''] || TOOL_ICONS.default
                    const isCompleted = step.status === 'completed'

                    return (
                        <motion.div
                            key={step.id}
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -10, scale: 0.95 }}
                            transition={{ duration: 0.2, delay: index * 0.05 }}
                            className="mb-2"
                        >
                            <div className={cn(
                                "inline-flex items-center gap-2 px-3 py-1.5 rounded-full",
                                "bg-background/95 backdrop-blur-sm",
                                "border shadow-sm",
                                isCompleted
                                    ? "border-green-500/30 shadow-green-500/5"
                                    : "border-primary/20 shadow-primary/5"
                            )}>
                                {/* 状态图标 */}
                                {step.status === 'running' ? (
                                    <Loader2 className="h-3 w-3 animate-spin text-primary" />
                                ) : step.status === 'completed' ? (
                                    <CheckCircle className="h-3 w-3 text-green-500" />
                                ) : (
                                    <IconComponent className="h-3 w-3 text-muted-foreground" />
                                )}

                                {/* 步骤标题 */}
                                <span className={cn(
                                    "text-xs font-medium",
                                    isCompleted ? "text-green-600 dark:text-green-400" : "text-foreground"
                                )}>
                                    {step.title}
                                </span>

                                {step.mutationSummary && (
                                    <TaskMutationCounts summary={step.mutationSummary} />
                                )}

                                {/* 详情 */}
                                {step.detail && (
                                    <span className="text-xs text-muted-foreground">
                                        {step.detail}
                                    </span>
                                )}
                            </div>
                        </motion.div>
                    )
                })}
            </AnimatePresence>
        </div>
    )
}

export default AmbientBubbles
