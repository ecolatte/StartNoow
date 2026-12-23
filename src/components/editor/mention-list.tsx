'use client'

import * as React from 'react'
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
    MENTION_TYPE_ICONS,
    MENTION_TYPE_TEXT_COLORS,
    MENTION_TYPE_LABELS,
    type MentionMenuRef,
} from '@/components/mention'

// Mention 实体类型 (文档编辑器中只支持 project/document)
export interface MentionItem {
    id: string
    label: string
    type: 'project' | 'document'
}

export interface MentionListRef {
    onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

interface MentionListProps {
    items: MentionItem[]
    command: (item: MentionItem) => void
    isLoading?: boolean
}

export const MentionList = forwardRef<MentionListRef, MentionListProps>(
    function MentionList({ items, command, isLoading }, ref) {
        const [selectedIndex, setSelectedIndex] = useState(0)

        // 重置选中索引
        useEffect(() => {
            setSelectedIndex(0)
        }, [items])

        // 暴露键盘处理方法
        useImperativeHandle(ref, () => ({
            onKeyDown: ({ event }) => {
                if (event.key === 'ArrowUp') {
                    setSelectedIndex((prev) => (prev + items.length - 1) % items.length)
                    return true
                }

                if (event.key === 'ArrowDown') {
                    setSelectedIndex((prev) => (prev + 1) % items.length)
                    return true
                }

                if (event.key === 'Enter') {
                    const item = items[selectedIndex]
                    if (item) {
                        command(item)
                    }
                    return true
                }

                return false
            },
        }))

        if (isLoading) {
            return (
                <div className="flex items-center justify-center p-3 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    搜索中...
                </div>
            )
        }

        if (items.length === 0) {
            return (
                <div className="p-3 text-sm text-muted-foreground text-center">
                    未找到匹配项
                </div>
            )
        }

        return (
            <div className="flex flex-col gap-0.5 p-1">
                {items.map((item, index) => {
                    const Icon = MENTION_TYPE_ICONS[item.type]
                    const color = MENTION_TYPE_TEXT_COLORS[item.type] || 'text-gray-500'

                    return (
                        <button
                            key={item.id}
                            onClick={() => command(item)}
                            className={cn(
                                'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm w-full text-left',
                                'transition-colors',
                                index === selectedIndex
                                    ? 'bg-primary/10 text-primary'
                                    : 'hover:bg-muted'
                            )}
                        >
                            <Icon className={cn('h-4 w-4 shrink-0', color)} />
                            <span className="truncate">{item.label}</span>
                            <span className="ml-auto text-xs text-muted-foreground">
                                {MENTION_TYPE_LABELS[item.type] || item.type}
                            </span>
                        </button>
                    )
                })}
            </div>
        )
    }
)
