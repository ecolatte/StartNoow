'use client'

import * as React from 'react'
import { formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
    Search,
    MessageSquare,
    Trash2,
    Loader2,
    History,
    MoreHorizontal,
    X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    Dialog,
    DialogContent,
    DialogTrigger,
} from '@/components/ui/dialog'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'

// ============================================
// Types
// ============================================

export interface SessionItem {
    id: string
    roleId: string
    title: string | null
    summary: string | null
    turnCount: number
    lastActiveAt: string
    createdAt: string
}

interface HistorySelectorProps {
    workspaceId: string
    activeSessionId?: string | null
    onSelectSession: (session: SessionItem) => void
    onDeleteSession?: (sessionId: string) => void
    className?: string
}

// ============================================
// Helper Functions
// ============================================

function cleanTitle(title: string | null, summary: string | null): string {
    // 优先使用 summary（通常是 AI 生成的摘要，更友好）
    let text = summary || title || '新对话'

    // 如果看起来像 XML 或技术内容，尝试清理
    if (text.startsWith('<')) {
        // 移除 XML 标签
        text = text.replace(/<[^>]*>?/g, ' ').trim()
        // 如果清理后仍然不佳，尝试使用另一个字段
        if (!text || text.startsWith('<') || text.length < 2) {
            const fallback = title || summary
            if (fallback && !fallback.startsWith('<')) {
                text = fallback
            } else {
                text = '新对话'
            }
        }
    }

    // 移除多余空格
    text = text.replace(/\s+/g, ' ').trim()
    // 截断过长的标题
    if (text.length > 50) {
        text = text.substring(0, 50) + '...'
    }
    return text || '新对话'
}

// ============================================
// History Selector Component
// ============================================

export function HistorySelector({
    workspaceId,
    activeSessionId,
    onSelectSession,
    onDeleteSession,
    className,
}: HistorySelectorProps) {
    const [open, setOpen] = React.useState(false)
    const [sessions, setSessions] = React.useState<SessionItem[]>([])
    const [isLoading, setIsLoading] = React.useState(false)
    const [isClearingAll, setIsClearingAll] = React.useState(false)
    const [clearAllConfirmOpen, setClearAllConfirmOpen] = React.useState(false)
    const [searchQuery, setSearchQuery] = React.useState('')
    const searchInputRef = React.useRef<HTMLInputElement>(null)

    // 加载会话列表
    const loadSessions = React.useCallback(async (showLoading = true) => {
        if (!workspaceId) return

        // 只有在没有缓存数据时才显示 loading
        if (showLoading && sessions.length === 0) {
            setIsLoading(true)
        }
        try {
            const response = await fetch(
                `/api/ai/sub-agent/sessions?workspaceId=${workspaceId}&limit=50`
            )
            const data = await response.json()

            if (response.ok) {
                setSessions(data.sessions || [])
            }
        } catch (err) {
            console.error('[HistorySelector] Load error:', err)
        } finally {
            setIsLoading(false)
        }
    }, [workspaceId, sessions.length])

    // 打开时加载（有缓存时静默刷新）
    React.useEffect(() => {
        if (open) {
            // 有缓存数据时静默刷新，无缓存时显示 loading
            loadSessions(sessions.length === 0)
            // 自动聚焦搜索框
            setTimeout(() => {
                searchInputRef.current?.focus()
            }, 100)
        }
    }, [open, loadSessions, sessions.length])

    // 删除会话
    const handleDelete = async (sessionId: string, e: React.MouseEvent) => {
        e.stopPropagation()
        try {
            const response = await fetch('/api/ai/sub-agent/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'delete', sessionId }),
            })

            if (response.ok) {
                setSessions(prev => prev.filter(s => s.id !== sessionId))
                onDeleteSession?.(sessionId)
            }
        } catch (err) {
            console.error('[HistorySelector] Delete error:', err)
        }
    }

    const handleClearAll = async () => {
        setIsClearingAll(true)
        try {
            const response = await fetch('/api/ai/sub-agent/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'clear-all', workspaceId }),
            })

            if (response.ok) {
                setSessions([])
                setClearAllConfirmOpen(false)
            }
        } catch (err) {
            console.error('[HistorySelector] Clear all error:', err)
        } finally {
            setIsClearingAll(false)
        }
    }

    // 过滤和分组
    const { current, recent, older } = React.useMemo(() => {
        let filtered = sessions
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase()
            filtered = sessions.filter(session => {
                const title = cleanTitle(session.title, session.summary).toLowerCase()
                return title.includes(query)
            })
        }

        const currentSession = activeSessionId ? filtered.find(s => s.id === activeSessionId) : null
        const otherSessions = activeSessionId ? filtered.filter(s => s.id !== activeSessionId) : filtered

        const now = new Date()
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const recentList: SessionItem[] = []
        const olderList: SessionItem[] = []

        otherSessions.forEach(session => {
            const date = new Date(session.lastActiveAt)
            if (date >= today) {
                recentList.push(session)
            } else {
                olderList.push(session)
            }
        })

        return {
            current: currentSession,
            recent: recentList,
            older: olderList
        }
    }, [sessions, searchQuery, activeSessionId])

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <DialogTrigger asChild>
                        <Button
                            variant={open ? 'secondary' : 'ghost'}
                            size="icon"
                            className={cn("h-7 w-7 text-muted-foreground hover:text-foreground", className)}
                        >
                            <History className="h-3.5 w-3.5" />
                        </Button>
                    </DialogTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">历史会话</TooltipContent>
            </Tooltip>

            <DialogContent
                showCloseButton={false}
                className="sm:max-w-[720px] h-[560px] p-0 gap-0 flex flex-col overflow-hidden transition-all duration-200"
                aria-describedby={undefined}
            >
                {/* Header */}
                <div className="flex items-center justify-between pl-6 pr-4 h-12 shrink-0">
                    <span className="text-base font-medium">历史记录</span>

                    <div className="flex items-center gap-1">
                        {sessions.length > 0 && (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                        onClick={() => setClearAllConfirmOpen(true)}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom">清空全部</TooltipContent>
                            </Tooltip>
                        )}
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => setOpen(false)}
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                {/* Search */}
                <div className="px-4 py-2 shrink-0">
                    <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            ref={searchInputRef}
                            placeholder="搜索会话..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            className="h-10 pl-9 pr-2 text-sm border-0 bg-transparent shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/50"
                        />
                    </div>
                </div>

                {/* List - Scrollable */}
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pr-3 space-y-6 scrollbar-thin">
                        {isLoading && sessions.length === 0 ? (
                            <div className="flex justify-center py-12">
                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                            </div>
                        ) : sessions.length === 0 ? (
                            <div className="text-center py-12 text-sm text-muted-foreground">
                                <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-20" />
                                暂无历史会话
                            </div>
                        ) : (
                            <>
                                {/* Current Session */}
                                {current && !searchQuery && (
                                    <div className="space-y-2">
                                        <div className="px-2 text-xs font-medium text-muted-foreground/60 uppercase tracking-wider">
                                            当前会话
                                        </div>
                                        <SessionItemRow
                                            session={current}
                                            isActive={true}
                                            onClick={() => {
                                                setOpen(false)
                                            }}
                                            onDelete={handleDelete}
                                        />
                                    </div>
                                )}

                                {/* Recent (Today) */}
                                {recent.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="px-2 text-xs font-medium text-muted-foreground/60 uppercase tracking-wider">
                                            今天
                                        </div>
                                        <div className="space-y-1">
                                            {recent.map(session => (
                                                <SessionItemRow
                                                    key={session.id}
                                                    session={session}
                                                    isActive={false}
                                                    onClick={() => {
                                                        onSelectSession(session)
                                                        setOpen(false)
                                                    }}
                                                    onDelete={handleDelete}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Older */}
                                {older.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="px-2 text-xs font-medium text-muted-foreground/60 uppercase tracking-wider">
                                            更早之前
                                        </div>
                                        <div className="space-y-1">
                                            {older.map(session => (
                                                <SessionItemRow
                                                    key={session.id}
                                                    session={session}
                                                    isActive={false}
                                                    onClick={() => {
                                                        onSelectSession(session)
                                                        setOpen(false)
                                                    }}
                                                    onDelete={handleDelete}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                </div>
            </DialogContent>

            <AlertDialog open={clearAllConfirmOpen} onOpenChange={setClearAllConfirmOpen}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>清空全部历史记录</AlertDialogTitle>
                        <AlertDialogDescription>
                            确定要清空所有对话历史吗？此操作无法撤销。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isClearingAll}>取消</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isClearingAll}
                            className="bg-destructive text-white hover:bg-destructive/90 hover:text-white"
                            onClick={(e) => {
                                e.preventDefault()
                                void handleClearAll()
                            }}
                        >
                            {isClearingAll ? '处理中...' : '清空全部'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Dialog>
    )
}

// ============================================
// Session Item Row Component
// ============================================

interface SessionItemRowProps {
    session: SessionItem
    isActive: boolean
    onClick: () => void
    onDelete: (id: string, e: React.MouseEvent) => void
}

function SessionItemRow({ session, isActive, onClick, onDelete }: SessionItemRowProps) {
    const [isMenuOpen, setIsMenuOpen] = React.useState(false)
    // 用于在菜单关闭动画期间保持 Trigger 可见，防止锚点丢失导致的内容跳动
    const [isClosing, setIsClosing] = React.useState(false)

    const handleOpenChange = (open: boolean) => {
        setIsMenuOpen(open)
        if (!open) {
            setIsClosing(true)
            // 假设关闭动画约 200ms，稍微延长以确保安全
            setTimeout(() => setIsClosing(false), 300)
        }
    }

    const showActions = isMenuOpen || isClosing

    return (
        <div
            onClick={onClick}
            className={cn(
                "group flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer",
                "hover:bg-accent/50 transition-colors",
                isActive && "bg-accent text-accent-foreground"
            )}
        >
            <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className={cn(
                    "shrink-0 w-1.5 h-1.5 rounded-full",
                    isActive ? "bg-primary" : "bg-transparent"
                )} />
                <span className="text-sm truncate opacity-90">
                    {cleanTitle(session.title, session.summary)}
                </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-2 h-6">
                <span className={cn(
                    "text-[10px] text-muted-foreground/60 whitespace-nowrap",
                    showActions ? "hidden" : "group-hover:hidden"
                )}>
                    {formatDistanceToNow(new Date(session.lastActiveAt), {
                        addSuffix: true,
                        locale: zhCN,
                    })}
                </span>

                {/* Actions */}
                <div className={cn(
                    "items-center gap-1",
                    showActions ? "flex" : "hidden group-hover:flex"
                )}>
                    <DropdownMenu modal={false} open={isMenuOpen} onOpenChange={handleOpenChange}>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={e => e.stopPropagation()}
                            >
                                <MoreHorizontal className="h-3 w-3" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem
                                onClick={e => onDelete(session.id, e)}
                                className="text-destructive focus:text-destructive"
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-2" />
                                删除
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </div>
    )
}
