'use client'

import * as React from 'react'
import { formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Edit2, Trash2, MessageSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import {
    getTaskComments,
    addTaskComment,
    updateTaskComment,
    deleteTaskComment,
    type TaskCommentData,
} from '@/app/actions/task-comment'
import type { MentionEntity } from '@/lib/ai/mentions'
import { decodeMentionMarkdown, encodeMentionMarkdown } from '@/lib/mention-markdown'
import { TaskCommentInput } from './task-comment-input'
import { TaskCommentContent } from './task-comment-content'

interface TaskCommentsProps {
    taskId: string
    className?: string
}

export function TaskComments({ taskId, className }: TaskCommentsProps) {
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

    React.useEffect(() => {
        loadComments()
    }, [taskId])

    const loadComments = async () => {
        setLoading(true)
        const result = await getTaskComments(taskId)
        setComments(result)
        setLoading(false)
    }

    const handleSubmit = async () => {
        const content = newComment.trim()
        if (!content) return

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
                await loadComments()
            } else {
                toast.error(result.message || '评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '评论失败')
        } finally {
            setSubmitting(false)
        }
    }

    const handleUpdate = async (commentId: string) => {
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
                await loadComments()
            } else {
                toast.error(result.message || '更新评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '更新评论失败')
        }
    }

    const handleDelete = async (commentId: string) => {
        if (!confirm('确定要删除这条评论吗？')) return

        try {
            const result = await deleteTaskComment(commentId)
            if (result.success) {
                await loadComments()
            } else {
                toast.error(result.message || '删除评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除评论失败')
        }
    }

    const startEdit = (comment: TaskCommentData) => {
        const decoded = decodeMentionMarkdown(comment.content)
        setEditingId(comment.id)
        setEditContent(decoded.text)
        setEditMentions(decoded.mentionedEntities)
        editMentionsRef.current = decoded.mentionedEntities
    }

    return (
        <div className={cn('space-y-4', className)}>
            <h3 className="font-medium flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                评论
                <span className="text-xs text-muted-foreground">({comments.length})</span>
            </h3>

            {/* 评论列表 */}
            {loading ? (
                <div className="text-center text-muted-foreground py-4">加载中...</div>
            ) : comments.length === 0 ? (
                <div className="text-center text-muted-foreground py-4 text-sm">
                    暂无评论
                </div>
            ) : (
                <div className="space-y-3">
                    {comments.map(comment => (
                        <div key={comment.id} className="flex gap-3">
                            {/* 头像 */}
                            <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs shrink-0">
                                {(comment.author?.name || 'U').slice(0, 2)}
                            </div>

                            {/* 内容 */}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-sm font-medium">
                                        {comment.author?.name || '未知用户'}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        {formatDistanceToNow(new Date(comment.createdAt), {
                                            addSuffix: true,
                                            locale: zhCN,
                                        })}
                                    </span>
                                </div>

                                {editingId === comment.id ? (
                                    <div className="space-y-2">
                                        <TaskCommentInput
                                            value={editContent}
                                            onChange={setEditContent}
                                            mentionedEntities={editMentions}
                                            onMentionedEntitiesChange={(entities) => {
                                                editMentionsRef.current = entities
                                                setEditMentions(entities)
                                            }}
                                            onSubmit={() => handleUpdate(comment.id)}
                                            submitDisabled={!editContent.trim()}
                                            minHeightClassName="min-h-[60px]"
                                            compact
                                        />
                                        <div className="flex gap-2">
                                            <Button
                                                size="sm"
                                                onClick={() => handleUpdate(comment.id)}
                                            >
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
                                    <div className="group">
                                        <TaskCommentContent content={comment.content} className="text-sm whitespace-pre-wrap" />
                                        <div className="flex gap-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 px-2 text-xs"
                                                onClick={() => startEdit(comment)}
                                            >
                                                <Edit2 className="h-3 w-3 mr-1" />
                                                编辑
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 px-2 text-xs text-destructive hover:text-destructive"
                                                onClick={() => handleDelete(comment.id)}
                                            >
                                                <Trash2 className="h-3 w-3 mr-1" />
                                                删除
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* 添加评论 */}
            <TaskCommentInput
                value={newComment}
                onChange={setNewComment}
                mentionedEntities={newCommentMentions}
                onMentionedEntitiesChange={(entities) => {
                    newCommentMentionsRef.current = entities
                    setNewCommentMentions(entities)
                }}
                onSubmit={handleSubmit}
                submitDisabled={!newComment.trim() || submitting}
                minHeightClassName="min-h-[60px]"
            />
        </div>
    )
}
