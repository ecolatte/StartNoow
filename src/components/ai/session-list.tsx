'use client'

import * as React from 'react'
import { formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
  Search,
  Plus,
  MessageSquare,
  Trash2,
  ChevronLeft,
  Loader2,
  User,
  Briefcase,
  Calculator,
  Scale,
  Code,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MoreHorizontal } from 'lucide-react'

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

interface SessionListProps {
  /** 当前工作区 ID */
  workspaceId: string
  /** 当前选中的会话 ID */
  activeSessionId?: string | null
  /** 选择会话回调 */
  onSelectSession: (session: SessionItem) => void
  /** 新建会话回调 */
  onNewSession: () => void
  /** 返回回调 */
  onBack?: () => void
  /** 自定义类名 */
  className?: string
}

// ============================================
// Role Icons
// ============================================

const ROLE_NAMES: Record<string, string> = {
  'project-manager': '项目经理',
  'operations-specialist': '运营专员',
  'legal-advisor': '法务顾问',
  'ai-rd-engineer': '智能研发工程师',
  'tech-architect': '智能研发工程师',
}

function SessionRoleIcon({ roleId, className }: { roleId: string; className?: string }) {
  switch (roleId) {
    case 'project-manager':
      return <Briefcase className={className} />
    case 'operations-specialist':
      return <User className={className} />
    case 'legal-advisor':
      return <Scale className={className} />
    case 'ai-rd-engineer':
    case 'tech-architect':
      return <Code className={className} />
    default:
      return <MessageSquare className={className} />
  }
}

function getRoleName(roleId: string) {
  return ROLE_NAMES[roleId] || '助手'
}

// ============================================
// Session List Component
// ============================================

export function SessionList({
  workspaceId,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onBack,
  className,
}: SessionListProps) {
  const [sessions, setSessions] = React.useState<SessionItem[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)

  // 加载会话列表
  const loadSessions = React.useCallback(async () => {
    if (!workspaceId) return

    setIsLoading(true)
    setError(null)

    try {
      const response = await fetch(
        `/api/ai/sub-agent/sessions?workspaceId=${workspaceId}&limit=50`
      )
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || '加载失败')
      }

      setSessions(data.sessions || [])
    } catch (err) {
      console.error('[SessionList] Load error:', err)
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId])

  // 初始加载
  React.useEffect(() => {
    loadSessions()
  }, [loadSessions])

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
      }
    } catch (err) {
      console.error('[SessionList] Delete error:', err)
    }
  }

  // 过滤会话
  const filteredSessions = React.useMemo(() => {
    if (!searchQuery.trim()) return sessions

    const query = searchQuery.toLowerCase()
    return sessions.filter(session => {
      const title = session.title?.toLowerCase() || ''
      const summary = session.summary?.toLowerCase() || ''
      const roleName = getRoleName(session.roleId).toLowerCase()
      return title.includes(query) || summary.includes(query) || roleName.includes(query)
    })
  }, [sessions, searchQuery])

  // 按日期分组
  const groupedSessions = React.useMemo(() => {
    const groups: Record<string, SessionItem[]> = {
      today: [],
      yesterday: [],
      thisWeek: [],
      older: [],
    }

    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)

    filteredSessions.forEach(session => {
      const date = new Date(session.lastActiveAt)
      if (date >= today) {
        groups.today.push(session)
      } else if (date >= yesterday) {
        groups.yesterday.push(session)
      } else if (date >= weekAgo) {
        groups.thisWeek.push(session)
      } else {
        groups.older.push(session)
      }
    })

    return groups
  }, [filteredSessions])

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {/* 头部 */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onBack}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          )}
          <span className="text-sm font-medium">历史会话</span>
          <span className="text-xs text-muted-foreground">
            ({sessions.length})
          </span>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onNewSession}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>新建会话</TooltipContent>
        </Tooltip>
      </div>

      {/* 搜索框 */}
      <div className="px-4 py-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="搜索会话..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="h-8 pl-8 text-sm"
          />
        </div>
      </div>

      {/* 会话列表 */}
      <ScrollArea className="flex-1">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-8 px-4">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2"
              onClick={loadSessions}
            >
              重试
            </Button>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 px-4">
            <MessageSquare className="h-8 w-8 text-muted-foreground/50 mb-2" />
            <p className="text-sm text-muted-foreground">
              {searchQuery ? '没有找到匹配的会话' : '暂无历史会话'}
            </p>
            {!searchQuery && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={onNewSession}
              >
                开始新对话
              </Button>
            )}
          </div>
        ) : (
          <div className="px-2 pb-4">
            {/* 今天 */}
            {groupedSessions.today.length > 0 && (
              <SessionGroup
                title="今天"
                sessions={groupedSessions.today}
                activeSessionId={activeSessionId}
                onSelect={onSelectSession}
                onDelete={handleDelete}
              />
            )}

            {/* 昨天 */}
            {groupedSessions.yesterday.length > 0 && (
              <SessionGroup
                title="昨天"
                sessions={groupedSessions.yesterday}
                activeSessionId={activeSessionId}
                onSelect={onSelectSession}
                onDelete={handleDelete}
              />
            )}

            {/* 本周 */}
            {groupedSessions.thisWeek.length > 0 && (
              <SessionGroup
                title="本周"
                sessions={groupedSessions.thisWeek}
                activeSessionId={activeSessionId}
                onSelect={onSelectSession}
                onDelete={handleDelete}
              />
            )}

            {/* 更早 */}
            {groupedSessions.older.length > 0 && (
              <SessionGroup
                title="更早"
                sessions={groupedSessions.older}
                activeSessionId={activeSessionId}
                onSelect={onSelectSession}
                onDelete={handleDelete}
              />
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

// ============================================
// Session Group Component
// ============================================

interface SessionGroupProps {
  title: string
  sessions: SessionItem[]
  activeSessionId?: string | null
  onSelect: (session: SessionItem) => void
  onDelete: (sessionId: string, e: React.MouseEvent) => void
}

function SessionGroup({
  title,
  sessions,
  activeSessionId,
  onSelect,
  onDelete,
}: SessionGroupProps) {
  return (
    <div className="mb-4">
      <div className="px-2 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {title}
        </span>
      </div>
      <div className="space-y-0.5">
        {sessions.map(session => (
          <SessionItemCard
            key={session.id}
            session={session}
            isActive={session.id === activeSessionId}
            onSelect={() => onSelect(session)}
            onDelete={e => onDelete(session.id, e)}
          />
        ))}
      </div>
    </div>
  )
}

// ============================================
// Session Item Card Component
// ============================================

interface SessionItemCardProps {
  session: SessionItem
  isActive: boolean
  onSelect: () => void
  onDelete: (e: React.MouseEvent) => void
}

function SessionItemCard({
  session,
  isActive,
  onSelect,
  onDelete,
}: SessionItemCardProps) {
  const roleName = getRoleName(session.roleId)
  const displayTitle = session.title || session.summary || '新对话'

  return (
    <div
      className={cn(
        'group flex items-start gap-2 px-2 py-2 rounded-md cursor-pointer',
        'hover:bg-accent/50 transition-colors',
        isActive && 'bg-accent'
      )}
      onClick={onSelect}
    >
      {/* 角色图标 */}
      <div
        className={cn(
          'flex-shrink-0 w-7 h-7 rounded-md flex items-center justify-center',
          'bg-primary/10 text-primary'
        )}
      >
        <SessionRoleIcon roleId={session.roleId} className="h-3.5 w-3.5" />
      </div>

      {/* 内容 */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium truncate">{displayTitle}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  'h-6 w-6 opacity-0 group-hover:opacity-100',
                  'transition-opacity'
                )}
                onClick={e => e.stopPropagation()}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={onDelete}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5 mr-2" />
                删除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-muted-foreground">{roleName}</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(session.lastActiveAt), {
              addSuffix: true,
              locale: zhCN,
            })}
          </span>
          {session.turnCount > 0 && (
            <>
              <span className="text-xs text-muted-foreground">·</span>
              <span className="text-xs text-muted-foreground">
                {session.turnCount} 轮
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
