"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Clock, MessageSquare, Trash2, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import type { ChatMessage } from "@/hooks/use-ai-chat"

// ============================================
// Chat History Popover
// 显示对话历史，点击可在 Workbench 中打开
// ============================================

interface ChatSession {
    id: string
    title: string
    preview: string
    timestamp: Date
    messageCount: number
}

interface HistoryPopoverProps {
    messages: ChatMessage[]
    onClear?: () => void
    className?: string
    iconOnly?: boolean
}

// 将消息按日期分组
function groupMessagesByDate(messages: ChatMessage[]): {
    today: ChatSession[]
    yesterday: ChatSession[]
    older: ChatSession[]
} {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)

    // 从当前消息生成会话（简化版：整个对话作为一个会话）
    const sessions: ChatSession[] = []

    if (messages.length > 0) {
        // 找到第一条用户消息作为标题
        const firstUserMessage = messages.find(m => m.role === 'user')
        const title = firstUserMessage?.content.slice(0, 30) || '新对话'

        // 找到最后一条 AI 消息作为预览
        const lastAssistantMessage = [...messages].reverse().find(m => m.role === 'assistant')
        const preview = lastAssistantMessage?.content.slice(0, 50) || ''

        sessions.push({
            id: 'current',
            title: title + (title.length >= 30 ? '...' : ''),
            preview: preview + (preview.length >= 50 ? '...' : ''),
            timestamp: new Date(),
            messageCount: messages.length,
        })
    }

    // 分组
    const result = {
        today: [] as ChatSession[],
        yesterday: [] as ChatSession[],
        older: [] as ChatSession[],
    }

    sessions.forEach(session => {
        const sessionDate = new Date(session.timestamp)
        if (sessionDate >= today) {
            result.today.push(session)
        } else if (sessionDate >= yesterday) {
            result.yesterday.push(session)
        } else {
            result.older.push(session)
        }
    })

    return result
}

export function HistoryPopover({ messages, onClear, className, iconOnly }: HistoryPopoverProps) {
    const [open, setOpen] = React.useState(false)
    const router = useRouter()

    const groupedSessions = React.useMemo(() => groupMessagesByDate(messages), [messages])
    const hasHistory = messages.length > 0

    const handleOpenFullHistory = () => {
        // 导航到通知页面（暂时承载对话历史）
        router.push('/dashboard?view=notifications')
        setOpen(false)
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    className={cn(
                        iconOnly
                            ? "shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                            : "flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-md hover:bg-muted/50",
                        className
                    )}
                    title="对话记录"
                >
                    <Clock className={iconOnly ? "h-4 w-4" : "h-3 w-3"} />
                    {!iconOnly && (
                        <>
                            <span>对话记录</span>
                            {hasHistory && (
                                <span className="px-1 py-0.5 rounded bg-muted text-[10px] font-medium">
                                    {messages.length}
                                </span>
                            )}
                        </>
                    )}
                </button>
            </PopoverTrigger>

            <PopoverContent
                side="top"
                align="end"
                className="w-72 p-0"
                sideOffset={8}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-3 py-2 border-b">
                    <span className="text-sm font-medium">对话记录</span>
                    {hasHistory && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                            onClick={() => {
                                onClear?.()
                                setOpen(false)
                            }}
                        >
                            <Trash2 className="h-3 w-3 mr-1" />
                            清空
                        </Button>
                    )}
                </div>

                {/* Content */}
                <div className="max-h-[300px] overflow-y-auto">
                    {!hasHistory ? (
                        <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                            <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
                            <p>暂无对话记录</p>
                        </div>
                    ) : (
                        <div className="p-2 space-y-3">
                            {/* 今天 */}
                            {groupedSessions.today.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-medium text-muted-foreground uppercase px-2 mb-1">
                                        今天
                                    </p>
                                    {groupedSessions.today.map(session => (
                                        <SessionItem
                                            key={session.id}
                                            session={session}
                                            onClick={handleOpenFullHistory}
                                        />
                                    ))}
                                </div>
                            )}

                            {/* 昨天 */}
                            {groupedSessions.yesterday.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-medium text-muted-foreground uppercase px-2 mb-1">
                                        昨天
                                    </p>
                                    {groupedSessions.yesterday.map(session => (
                                        <SessionItem
                                            key={session.id}
                                            session={session}
                                            onClick={handleOpenFullHistory}
                                        />
                                    ))}
                                </div>
                            )}

                            {/* 更早 */}
                            {groupedSessions.older.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-medium text-muted-foreground uppercase px-2 mb-1">
                                        更早
                                    </p>
                                    {groupedSessions.older.map(session => (
                                        <SessionItem
                                            key={session.id}
                                            session={session}
                                            onClick={handleOpenFullHistory}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                {hasHistory && (
                    <div className="border-t px-2 py-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            className="w-full justify-between text-xs"
                            onClick={handleOpenFullHistory}
                        >
                            <span>查看完整对话</span>
                            <ChevronRight className="h-3 w-3" />
                        </Button>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    )
}

// 会话项组件
function SessionItem({ session, onClick }: { session: ChatSession; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            className={cn(
                "w-full text-left px-2 py-1.5 rounded-md",
                "hover:bg-muted/50 transition-colors",
                "group"
            )}
        >
            <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                {session.title}
            </p>
            {session.preview && (
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {session.preview}
                </p>
            )}
            <p className="text-[10px] text-muted-foreground/60 mt-1">
                {session.messageCount} 条消息
            </p>
        </button>
    )
}

export default HistoryPopover
