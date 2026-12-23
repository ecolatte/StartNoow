'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { formatDistanceToNow, format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
  Trash2,
  Pencil,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { toast } from 'sonner'
import {
  getTaskActivities,
  type TaskActivityData,
} from '@/app/actions/task-activity'
import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import {
  getTaskComments,
  addTaskComment,
  updateTaskComment,
  deleteTaskComment,
  getTaskCommentPermissions,
  type TaskCommentData,
  type CommentPermissions,
} from '@/app/actions/task-comment'
import { useTaskRealtimeUpdates, useRealtimeRefresh } from '@/hooks/use-realtime'
import { RealtimeEventType } from '@/lib/realtime/types'
import type { MentionEntity } from '@/lib/ai/mentions'
import { decodeMentionMarkdown, encodeMentionMarkdown } from '@/lib/mention-markdown'
import { TaskCommentInput } from '@/components/task/task-comment-input'
import { TaskCommentContent } from '@/components/task/task-comment-content'

interface ActivityTimelineProps {
  taskId: string
  className?: string
}

export function ActivityTimeline({ taskId, className }: ActivityTimelineProps) {
  const searchParams = useSearchParams()
  const [activities, setActivities] = React.useState<TaskActivityData[]>([])
  const [comments, setComments] = React.useState<TaskCommentData[]>([])
  const [loading, setLoading] = React.useState(true)
  const [newComment, setNewComment] = React.useState('')
  const [newCommentMentions, setNewCommentMentions] = React.useState<MentionEntity[]>([])
  const newCommentMentionsRef = React.useRef<MentionEntity[]>([])
  const [submitting, setSubmitting] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editContent, setEditContent] = React.useState('')
  const [editMentions, setEditMentions] = React.useState<MentionEntity[]>([])
  const editMentionsRef = React.useRef<MentionEntity[]>([])
  const [permissions, setPermissions] = React.useState<CommentPermissions>({
    currentUserId: null,
    isProjectOwner: false,
  })
  const [highlightedCommentId, setHighlightedCommentId] = React.useState<string | null>(null)
  const focusedCommentId = searchParams.get('commentId')

  // 加载数据
  const loadData = React.useCallback(async () => {
    setLoading(true)
    try {
      const [activitiesData, commentsData, permissionsData] = await Promise.all([
        getTaskActivities(taskId),
        getTaskComments(taskId),
        getTaskCommentPermissions(taskId),
      ])
      setActivities(activitiesData)
      setComments(commentsData)
      setPermissions(permissionsData)
    } finally {
      setLoading(false)
    }
  }, [taskId])

  React.useEffect(() => {
    loadData()
  }, [loadData])

  React.useEffect(() => {
    if (!focusedCommentId) {
      setHighlightedCommentId(null)
      return
    }

    setHighlightedCommentId(focusedCommentId)

    const timer = window.setTimeout(() => {
      setHighlightedCommentId(null)
    }, 2500)

    return () => {
      window.clearTimeout(timer)
    }
  }, [focusedCommentId])

  React.useEffect(() => {
    if (!focusedCommentId || comments.length === 0) return

    const timer = window.setTimeout(() => {
      document.getElementById(`task-comment-${focusedCommentId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }, 120)

    return () => {
      window.clearTimeout(timer)
    }
  }, [comments, focusedCommentId])

  // 实时更新：监听任务相关的实时事件
  const triggerRefresh = useRealtimeRefresh(loadData)
  useTaskRealtimeUpdates(taskId, (eventType) => {
    // 收到评论或任务更新事件时刷新数据
    if (
      eventType === RealtimeEventType.TASK_COMMENT_ADDED ||
      eventType === RealtimeEventType.TASK_UPDATED
    ) {
      triggerRefresh()
    }
  })

  // 添加评论
  const handleAddComment = async () => {
    const content = newComment.trim()
    if (!content || submitting) return

    setSubmitting(true)
    try {
      const result = await addTaskComment(taskId, encodeMentionMarkdown(content, newCommentMentionsRef.current))
      if (result.success) {
        setNewComment('')
        setNewCommentMentions([])
        newCommentMentionsRef.current = []
        if (result.aiIntervention?.triggered) {
          toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入任务`)
        }
        loadData()
      } else {
        toast.error(result.message || '评论失败')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '评论失败')
    } finally {
      setSubmitting(false)
    }
  }

  // 更新评论
  const handleUpdateComment = async (commentId: string) => {
    const content = editContent.trim()
    if (!content) return

    try {
      const result = await updateTaskComment(commentId, encodeMentionMarkdown(content, editMentionsRef.current))
      if (result.success) {
        setEditingId(null)
        setEditContent('')
        setEditMentions([])
        editMentionsRef.current = []
        if (result.aiIntervention?.triggered) {
          toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入任务`)
        }
        loadData()
      } else {
        toast.error(result.message || '更新评论失败')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新评论失败')
    }
  }

  // 删除评论
  const handleDeleteComment = async (commentId: string) => {
    if (!confirm('确定要删除这条评论吗？')) return

    try {
      const result = await deleteTaskComment(commentId)
      if (result.success) {
        loadData()
      } else {
        toast.error(result.message || '删除评论失败')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除评论失败')
    }
  }

  // 渲染活动描述
  const renderActivityDescription = (activity: TaskActivityData) => {
    const userName = activity.user?.name || '未知用户'

    switch (activity.action) {
      case ACTIVITY_ACTIONS.CREATED:
        return <><strong>{userName}</strong> 创建了此任务</>
      case ACTIVITY_ACTIONS.STATUS_CHANGED:
        return (
          <>
            <strong>{userName}</strong> 将状态从{' '}
            <span className="font-medium">{activity.oldValue}</span> 改为{' '}
            <span className="font-medium">{activity.newValue}</span>
          </>
        )
      case ACTIVITY_ACTIONS.PRIORITY_CHANGED:
        return (
          <>
            <strong>{userName}</strong> 将优先级从{' '}
            <span className="font-medium">{activity.oldValue}</span> 改为{' '}
            <span className="font-medium">{activity.newValue}</span>
          </>
        )
      case ACTIVITY_ACTIONS.ASSIGNED:
        return <><strong>{userName}</strong> 指派了负责人</>
      case ACTIVITY_ACTIONS.UNASSIGNED:
        return <><strong>{userName}</strong> 移除了负责人</>
      case ACTIVITY_ACTIONS.TITLE_CHANGED:
        return (
          <>
            <strong>{userName}</strong> 修改了标题
          </>
        )
      case ACTIVITY_ACTIONS.COMMENT_ADDED:
        return <><strong>{userName}</strong> 添加了评论</>
      case ACTIVITY_ACTIONS.COMMENT_DELETED:
        return <><strong>{userName}</strong> 删除了评论</>
      case ACTIVITY_ACTIONS.AI_INTERVENTION_REQUESTED:
        return (
          <>
            <strong>{userName}</strong> 呼叫了智能成员{' '}
            <span className="font-medium">{activity.newValue || '未命名成员'}</span> 介入任务
          </>
        )
      case ACTIVITY_ACTIONS.ASK_HUMAN_RESOLVED:
        return <><strong>{userName}</strong> 已提交 Ask Human 答复</>
      case ACTIVITY_ACTIONS.AI_EXECUTION_RESTARTED:
        return <><strong>{userName}</strong> 已重新派发 AI 执行，任务重新进入待执行</>
      case ACTIVITY_ACTIONS.AI_EXECUTION_RESTART_FAILED:
        return (
          <>
            <strong>{userName}</strong> 尝试重新派发 AI 执行失败
            {activity.newValue ? <>：<span className="font-medium">{activity.newValue}</span></> : null}
          </>
        )
      default:
        return <><strong>{userName}</strong> 更新了任务</>
    }
  }

  if (loading) {
    return (
      <div className={cn('p-4 text-center text-sm text-muted-foreground', className)}>
        加载中...
      </div>
    )
  }

  // 过滤掉评论相关的活动记录
  const filteredActivities = activities.filter(
    (a) => a.action !== ACTIVITY_ACTIONS.COMMENT_ADDED && a.action !== ACTIVITY_ACTIONS.COMMENT_DELETED
  )

  return (
    <div className={cn('space-y-4', className)}>
      {/* 评论输入框 */}
      <TaskCommentInput
        value={newComment}
        onChange={setNewComment}
        mentionedEntities={newCommentMentions}
        onMentionedEntitiesChange={(entities) => {
          newCommentMentionsRef.current = entities
          setNewCommentMentions(entities)
        }}
        onSubmit={handleAddComment}
        submitDisabled={!newComment.trim() || submitting}
      />

      {/* 评论列表 - 显示在输入框下方 */}
      {comments.length > 0 && (
        <div className="space-y-3">
          {comments
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .map((comment) => (
              <CommentCard
                key={comment.id}
                comment={comment}
                editingId={editingId}
                editContent={editContent}
                editMentions={editMentions}
                editMentionsRef={editMentionsRef}
                setEditingId={setEditingId}
                setEditContent={setEditContent}
                setEditMentions={setEditMentions}
                onUpdate={handleUpdateComment}
                onDelete={handleDeleteComment}
                currentUserId={permissions.currentUserId}
                isProjectOwner={permissions.isProjectOwner}
                isHighlighted={highlightedCommentId === comment.id}
              />
            ))}
        </div>
      )}

      {/* 活动记录时间线 - 与评论区域有更大间距 */}
      <div className="mt-12 pt-6 border-t border-border/30">
        <div className="text-sm font-semibold mb-4 text-muted-foreground/80">活动记录</div>
        {renderActivityTimeline(filteredActivities, renderActivityDescription)}
      </div>
    </div>
  )
}

// 只渲染活动记录的时间线
function renderActivityTimeline(
  activities: TaskActivityData[],
  renderDescription: (activity: TaskActivityData) => React.ReactNode
) {
  if (activities.length === 0) {
    return (
      <div className="text-center text-sm text-muted-foreground py-4">
        暂无活动记录
      </div>
    )
  }

  return activities.map((activity, index) => {
    const isFirst = index === 0
    const isLast = index === activities.length - 1

    return (
      <ActivityItem
        key={`activity-${activity.id}`}
        activity={activity}
        renderDescription={renderDescription}
        isFirst={isFirst}
        isLast={isLast}
      />
    )
  })
}

// 评论卡片组件 - 新样式
function CommentCard({
  comment,
  editingId,
  editContent,
  editMentions,
  editMentionsRef,
  setEditingId,
  setEditContent,
  setEditMentions,
  onUpdate,
  onDelete,
  currentUserId,
  isProjectOwner,
  isHighlighted,
}: {
  comment: TaskCommentData
  editingId: string | null
  editContent: string
  editMentions: MentionEntity[]
  editMentionsRef: React.MutableRefObject<MentionEntity[]>
  setEditingId: (id: string | null) => void
  setEditContent: (content: string) => void
  setEditMentions: (entities: MentionEntity[]) => void
  onUpdate: (id: string) => void
  onDelete: (id: string) => void
  currentUserId: string | null
  isProjectOwner: boolean
  isHighlighted: boolean
}) {
  const isEditing = editingId === comment.id
  const isAuthor = currentUserId === comment.authorId

  // 权限判断：
  // - 自己的评论：可以编辑和删除
  // - 项目 Owner 且不是自己的评论：只能删除
  // - 项目 Member 且不是自己的评论：不能编辑也不能删除
  const canEdit = isAuthor
  const canDelete = isAuthor || isProjectOwner
  const showActions = canEdit || canDelete

  // 格式化相对时间
  const formatRelativeTime = (date: Date) => {
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return '刚刚'
    if (diffMins < 60) return `${diffMins}min ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return format(date, 'M/d')
  }

  return (
    <div
      id={`task-comment-${comment.id}`}
      className={cn(
        'group relative rounded-xl bg-muted/40 p-4 transition-colors hover:bg-muted/60',
        isHighlighted && 'ring-2 ring-primary/50 ring-offset-2 ring-offset-background'
      )}
    >
      {/* 顶部：头像 + 用户名 + 时间 */}
      <div className="flex items-center gap-2 mb-2">
        <Avatar className="h-6 w-6">
          <AvatarImage src={comment.author?.avatarUrl || undefined} />
          <AvatarFallback className="text-[10px]">
            {getAvatarInitials(comment.author?.name)}
          </AvatarFallback>
        </Avatar>
        <span className="text-sm font-medium text-foreground">
          {comment.author?.name || '未知用户'}
        </span>
        <span className="text-xs text-muted-foreground">
          {formatRelativeTime(new Date(comment.createdAt))}
        </span>
      </div>

      {/* 评论内容 */}
      {isEditing ? (
        <div className="space-y-2">
          <TaskCommentInput
            value={editContent}
            onChange={setEditContent}
            mentionedEntities={editMentions}
            onMentionedEntitiesChange={(entities) => {
              editMentionsRef.current = entities
              setEditMentions(entities)
            }}
            onSubmit={() => onUpdate(comment.id)}
            submitDisabled={!editContent.trim()}
            minHeightClassName="min-h-[60px]"
            compact
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => onUpdate(comment.id)}>
              保存
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingId(null)
                setEditContent('')
                setEditMentions([])
                editMentionsRef.current = []
              }}
            >
              取消
            </Button>
          </div>
        </div>
      ) : (
        <div className="pl-8 text-sm text-foreground">
          <TaskCommentContent content={comment.content} className="whitespace-pre-wrap" />
        </div>
      )}

      {/* 右上角操作按钮 - hover 时显示，根据权限控制 */}
      {!isEditing && showActions && (
        <div className="absolute right-3 top-3 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={() => {
                const decoded = decodeMentionMarkdown(comment.content)
                setEditingId(comment.id)
                setEditContent(decoded.text)
                setEditMentions(decoded.mentionedEntities)
                editMentionsRef.current = decoded.mentionedEntities
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-destructive"
              onClick={() => onDelete(comment.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// 活动项组件
function ActivityItem({
  activity,
  renderDescription,
  isFirst,
  isLast,
}: {
  activity: TaskActivityData
  renderDescription: (activity: TaskActivityData) => React.ReactNode
  isFirst: boolean
  isLast: boolean
}) {
  return (
    <div className="flex gap-3 relative group">
      <div className="relative flex flex-col items-center px-1">
        <div
          className={cn(
            "absolute w-px bg-border/40 left-1/2 -translate-x-1/2",
            isFirst ? "top-2.5" : "top-0",
            isLast ? "h-2.5" : "bottom-0"
          )}
        />
        <Avatar className="h-5 w-5 z-10 border border-background">
          <AvatarImage src={activity.user?.avatarUrl || undefined} />
          <AvatarFallback className="text-[8px]">
            {getAvatarInitials(activity.user?.name)}
          </AvatarFallback>
        </Avatar>
      </div>
      <div className="flex-1 pb-6 text-xs min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-muted-foreground flex items-center gap-2">
            {renderDescription(activity)}
          </span>
          <span className="text-muted-foreground font-mono">
            {format(new Date(activity.createdAt), 'HH:mm')}
          </span>
        </div>
      </div>
    </div>
  )
}
