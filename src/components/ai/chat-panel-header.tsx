'use client'

import * as React from 'react'
import { X, Trash2, History, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'

interface ChatPanelHeaderProps {
    /** 关闭面板回调 */
    onClose: () => void
    /** 清空对话回调 */
    onClear?: () => void
    /** 显示历史会话回调 */
    onShowHistory?: () => void
    /** 新建会话回调 */
    onNewSession?: () => void
    /** 消息数量 */
    messageCount?: number
    /** 是否显示历史会话列表 */
    showingHistory?: boolean
    /** 当前会话标题 */
    sessionTitle?: string | null
    /** 历史会话选择器组件 */
    historySelector?: React.ReactNode
    /** 自定义类名 */
    className?: string
}

/**
 * ChatPanel 头部组件
 * - 显示标题
 * - 关闭按钮
 * - 清空对话按钮
 * - 历史会话按钮
 */
export function ChatPanelHeader({
    onClose,
    onClear,
    onShowHistory,
    onNewSession,
    messageCount = 0,
    showingHistory = false,
    sessionTitle,
    historySelector,
    className,
}: ChatPanelHeaderProps) {
    return (
        <div
            className={cn(
                'flex items-start justify-between gap-2',
                'px-3.5',
                'py-2',
                'bg-background/80 backdrop-blur-sm',
                className
            )}
        >
            {/* 左侧：标题 */}
            <div className="min-w-0">
                <span className="block truncate text-[13px] font-semibold leading-5 text-foreground">
                    {sessionTitle || 'StartNoow AI'}
                </span>
            </div>

            {/* 右侧：操作按钮 */}
            <div className="flex items-center gap-1 shrink-0">
                {/* 新建会话 */}
                {onNewSession && !showingHistory && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={onNewSession}
                            >
                                <Plus className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                            新建会话
                        </TooltipContent>
                    </Tooltip>
                )}

                {/* 历史会话 */}
                {historySelector ? (
                    historySelector
                ) : onShowHistory && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant={showingHistory ? 'secondary' : 'ghost'}
                                size="icon"
                                className={cn(
                                    'h-7 w-7',
                                    showingHistory
                                        ? 'text-foreground'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                                onClick={onShowHistory}
                            >
                                <History className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                            {showingHistory ? '返回对话' : '历史会话'}
                        </TooltipContent>
                    </Tooltip>
                )}

                {/* 清空对话 */}
                {onClear && messageCount > 0 && !showingHistory && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={onClear}
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                            清空对话
                        </TooltipContent>
                    </Tooltip>
                )}

                {/* 关闭面板 */}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={onClose}
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                        关闭面板 (Esc)
                    </TooltipContent>
                </Tooltip>
            </div>
        </div>
    )
}
