'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { ChevronRight } from 'lucide-react'

/**
 * 单个建议项的数据结构
 */
export interface Suggestion {
    /** 建议文本 */
    text: string
    /** 点击后执行的动作类型 */
    action?: string
    /** 动作参数 */
    actionParams?: Record<string, any>
    /** 优先级：high / medium / low */
    priority?: 'high' | 'medium' | 'low'
    /** 分类：time / task / resource / risk */
    category?: 'time' | 'task' | 'resource' | 'risk'
}

/**
 * 建议卡片组属性
 */
interface SuggestionCardsProps {
    /** 建议列表 */
    suggestions: Suggestion[]
    /** 点击建议时的回调 */
    onSuggestionClick?: (suggestion: Suggestion) => void
    /** 自定义类名 */
    className?: string
    /** 是否禁用交互 */
    disabled?: boolean
}

/**
 * 单个建议卡片组件
 * 浅灰色圆角矩形样式
 */
function SuggestionCard({
    suggestion,
    onClick,
    disabled,
}: {
    suggestion: Suggestion
    onClick?: () => void
    disabled?: boolean
}) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={cn(
                // 布局
                'flex items-center justify-between gap-3 w-full',
                // 尺寸
                'px-4 py-3',
                // 样式 - 浅灰色圆角矩形
                'rounded-xl',
                'bg-zinc-100/80 dark:bg-zinc-800/60',
                // 边框 - 细微边框增加层次感
                'border border-zinc-200/60 dark:border-zinc-700/50',
                // 文字
                'text-sm text-zinc-700 dark:text-zinc-300',
                'text-left',
                // 交互效果
                'transition-all duration-150',
                !disabled && [
                    'hover:bg-zinc-200/80 dark:hover:bg-zinc-700/60',
                    'hover:border-zinc-300 dark:hover:border-zinc-600',
                    'cursor-pointer',
                    'active:scale-[0.99]',
                ],
                // 禁用状态
                disabled && 'opacity-50 cursor-not-allowed'
            )}
        >
            <span className="flex-1 leading-relaxed">{suggestion.text}</span>
            <ChevronRight
                className={cn(
                    'w-4 h-4 shrink-0',
                    'text-zinc-400 dark:text-zinc-500',
                    !disabled && 'group-hover:text-zinc-600 dark:group-hover:text-zinc-400'
                )}
            />
        </button>
    )
}

/**
 * 建议卡片组组件
 * 用于展示 AI 生成的下一步建议，用户可点击执行
 */
export function SuggestionCards({
    suggestions,
    onSuggestionClick,
    className,
    disabled = false,
}: SuggestionCardsProps) {
    if (!suggestions || suggestions.length === 0) {
        return null
    }

    const handleClick = (suggestion: Suggestion) => {
        if (disabled) return
        onSuggestionClick?.(suggestion)
    }

    return (
        <div className={cn('flex flex-col gap-2 mt-4', className)}>
            {suggestions.map((suggestion, index) => (
                <SuggestionCard
                    key={index}
                    suggestion={suggestion}
                    onClick={() => handleClick(suggestion)}
                    disabled={disabled}
                />
            ))}
        </div>
    )
}

/**
 * 从 AI 输出解析建议数据
 * 支持 JSON 格式和自然语言格式
 */
export function parseSuggestions(content: string): Suggestion[] {
    // 尝试解析 JSON 格式
    try {
        const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/)
        if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[1])
            if (parsed.suggestions && Array.isArray(parsed.suggestions)) {
                return parsed.suggestions
            }
        }
    } catch {
        // JSON 解析失败，尝试其他格式
    }

    // 尝试从有序列表中提取
    const listItems: Suggestion[] = []
    const listPattern = /^\d+\.\s*\*\*(.+?)\*\*\s*[-–—]\s*(.+)$/gm
    let match

    while ((match = listPattern.exec(content)) !== null) {
        listItems.push({
            text: `${match[1]} — ${match[2]}`,
            priority: 'medium',
        })
    }

    if (listItems.length > 0) {
        return listItems
    }

    // 尝试从简单列表中提取
    const simpleListPattern = /^[-•]\s*(.+)$/gm
    while ((match = simpleListPattern.exec(content)) !== null) {
        listItems.push({
            text: match[1].trim(),
            priority: 'medium',
        })
    }

    return listItems
}
