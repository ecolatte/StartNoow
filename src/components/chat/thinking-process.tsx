'use client'

/**
 * 思考过程组件 - Windsurf 风格
 * 单行日志样式，深色主题
 */

import * as React from 'react'
import { ChevronRight, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ThinkingProcessProps {
    /** 思考内容 */
    content: string
    /** 是否正在思考中 */
    isThinking?: boolean
    /** 思考开始时间戳 */
    startTime?: number
    /** 思考结束时间戳 */
    endTime?: number
    /** 自定义类名 */
    className?: string
}

/**
 * 思考过程 - Windsurf 风格单行
 */
export function ThinkingProcess({
    content,
    isThinking = false,
    startTime,
    endTime,
    className,
}: ThinkingProcessProps) {
    const [isExpanded, setIsExpanded] = React.useState(true)

    // 计算时长
    const duration = React.useMemo(() => {
        if (!startTime) return null
        const end = endTime || Date.now()
        return Math.round((end - startTime) / 1000)
    }, [startTime, endTime])

    if (!content && !isThinking) return null

    const durationText = duration ? `${duration}s` : isThinking ? '...' : ''

    return (
        <div className={cn('group', className)}>
            {/* 单行标题 */}
            <button
                onClick={() => content && setIsExpanded(!isExpanded)}
                className={cn(
                    'flex items-center gap-1.5 w-full text-left',
                    'py-0.5 px-1 -mx-1 rounded',
                    content && 'hover:bg-zinc-800/50 dark:hover:bg-zinc-800/50',
                    'transition-colors'
                )}
            >
                {isThinking ? (
                    <Loader2 className="h-3 w-3 animate-spin text-zinc-500 shrink-0" />
                ) : (
                    <ChevronRight className={cn(
                        "h-3 w-3 text-zinc-600 shrink-0 transition-transform",
                        isExpanded && "rotate-90"
                    )} />
                )}
                <span className="text-[11px] text-zinc-400">
                    Thought{durationText && ` for ${durationText}`}
                </span>
                {content && !isExpanded && (
                    <ChevronRight className="h-2.5 w-2.5 text-zinc-600 shrink-0 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
            </button>

            {/* 展开内容 */}
            {isExpanded && content && (
                <div className={cn(
                    'ml-4 mt-1 mb-2',
                    'text-[10px] font-mono text-zinc-500',
                    'bg-zinc-900/50 rounded px-2 py-1.5',
                    'leading-tight max-h-20 overflow-y-auto',
                    'whitespace-pre-wrap break-words'
                )}>
                    {content}
                </div>
            )}
        </div>
    )
}
