'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { format, formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
    MoreHorizontal,
    Trash2,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    MessageCircle,
    Pencil,
    ChevronDown,
    ChevronRight,
    Activity,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AiEditor } from '@/components/editor/ai-editor'
import {
    createProjectUpdate,
    getProjectTimeline,
    deleteProjectUpdate,
    updateProjectUpdate,
    createProjectUpdateComment,
    updateProjectUpdateComment,
    deleteProjectUpdateComment,
    type ProjectTimelineActivitySummaryItem,
    type ProjectTimelineItem,
    type ProjectTimelineProjectUpdateItem,
    type ProjectUpdateData,
} from '@/app/actions/project-update'
import type { ProjectHealth } from '@prisma/client'
import { useProjectRealtimeUpdates, useRealtimeRefresh } from '@/hooks/use-realtime'
import { createAiInterventionIdentity } from '@/lib/ai/chat-agent-identity'
import { getActivityDescription } from '@/lib/utils/activity-utils'
import { useUIStore } from '@/stores/ui-store'

const HEALTH_CONFIG: Record<ProjectHealth, { label: string; icon: React.ElementType; color: string }> = {
    ON_TRACK: { label: '正常', icon: CheckCircle2, color: 'text-green-600' },
    AT_RISK: { label: '有风险', icon: AlertTriangle, color: 'text-yellow-600' },
    OFF_TRACK: { label: '偏离', icon: XCircle, color: 'text-red-600' },
}

const ACTIVITY_STAT_LABELS = {
    project: '项目属性',
    task: '任务',
    phase: '阶段',
    member: '成员',
    other: '其他',
} as const

function UpdateHealthMarker({ health }: { health: ProjectHealth }) {
    if (health === 'AT_RISK') {
        return (
            <span className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-yellow-500 bg-yellow-500/10 shadow-[0_0_0_1px_rgba(234,179,8,0.08)] dark:border-yellow-400 dark:bg-yellow-500/15">
                <span className="flex flex-col items-center justify-center gap-px">
                    <span className="block h-[5px] w-[2px] rounded-full bg-yellow-500 dark:bg-yellow-400" />
                    <span className="block h-[2px] w-[2px] rounded-full bg-yellow-500 dark:bg-yellow-400" />
                </span>
            </span>
        )
    }

    if (health === 'OFF_TRACK') {
        return (
            <span className="block h-3.5 w-3.5 rounded-full border-2 border-red-500 bg-red-500/10 shadow-[0_0_0_1px_rgba(239,68,68,0.08)] dark:border-red-400 dark:bg-red-500/15" />
        )
    }

    return (
        <span className="block h-3.5 w-3.5 rounded-full border-2 border-zinc-900 bg-background shadow-sm dark:border-zinc-100" />
    )
}

function ActivitySummaryMarker() {
    return (
        <span className="flex h-4 w-4 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
            <Activity className="h-2.5 w-2.5" />
        </span>
    )
}

interface ProjectUpdatesProps {
    projectId: string
    currentHealth?: ProjectHealth
    currentUserId?: string
    isProjectOwner?: boolean
    refreshKey?: number
    onActivityChange?: () => void
}

function isProjectUpdateItem(item: ProjectTimelineItem): item is ProjectTimelineProjectUpdateItem {
    return item.type === 'project_update'
}

function buildActivityStatsText(item: ProjectTimelineActivitySummaryItem) {
    const detailParts: string[] = []

    for (const key of ['project', 'task', 'phase', 'member', 'other'] as const) {
        if (item.stats[key] > 0) {
            detailParts.push(`${ACTIVITY_STAT_LABELS[key]} ${item.stats[key]}`)
        }
    }

    return detailParts.length > 0
        ? `共 ${item.totalCount} 条活动，${detailParts.join(' · ')}`
        : `共 ${item.totalCount} 条活动`
}

export function ProjectUpdates({
    projectId,
    currentHealth = 'ON_TRACK',
    currentUserId,
    isProjectOwner = false,
    refreshKey,
    onActivityChange,
}: ProjectUpdatesProps) {
    const searchParams = useSearchParams()
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const [timelineItems, setTimelineItems] = React.useState<ProjectTimelineItem[]>([])
    const [loading, setLoading] = React.useState(true)
    const [timezone, setTimezone] = React.useState<string | null>(null)
    const [adding, setAdding] = React.useState(false)
    const [health, setHealth] = React.useState<ProjectHealth>(currentHealth)
    const [content, setContent] = React.useState('')
    const [submitting, setSubmitting] = React.useState(false)
    const [commentInputs, setCommentInputs] = React.useState<Record<string, string>>({})
    const [commentSubmitting, setCommentSubmitting] = React.useState<Record<string, boolean>>({})
    const [commentEditorKeys, setCommentEditorKeys] = React.useState<Record<string, number>>({})
    const [expandedComments, setExpandedComments] = React.useState<Record<string, boolean>>({})
    const [expandedActivitySummaries, setExpandedActivitySummaries] = React.useState<Record<string, boolean>>({})
    const [editingUpdateId, setEditingUpdateId] = React.useState<string | null>(null)
    const [editUpdateContent, setEditUpdateContent] = React.useState('')
    const [editUpdateHealth, setEditUpdateHealth] = React.useState<ProjectHealth>('ON_TRACK')
    const [editingCommentId, setEditingCommentId] = React.useState<string | null>(null)
    const [editCommentContent, setEditCommentContent] = React.useState('')
    const [highlightedUpdateId, setHighlightedUpdateId] = React.useState<string | null>(null)
    const [highlightedCommentId, setHighlightedCommentId] = React.useState<string | null>(null)
    const addUpdateFormRef = React.useRef<HTMLDivElement>(null)
    const hasLoadedRef = React.useRef(false)
    const latestLoadRef = React.useRef(0)
    const previousRefreshKeyRef = React.useRef<number | undefined>(undefined)
    const focusedUpdateId = searchParams.get('updateId')
    const focusedCommentId = searchParams.get('commentId')

    const compactRichText = React.useCallback((html: string) => {
        if (!html) return ''
        return html
            .replace(/(<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*)+$/gi, '')
            .replace(/(<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>\s*){2,}/gi, '<p><br></p>')
    }, [])

    const getPlainText = React.useCallback((html: string) => {
        return html.replace(/<[^>]*>/g, '').trim()
    }, [])

    React.useEffect(() => {
        setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
    }, [])

    const loadTimeline = React.useCallback(async () => {
        if (!timezone) return

        const loadId = latestLoadRef.current + 1
        latestLoadRef.current = loadId

        if (!hasLoadedRef.current) {
            setLoading(true)
        }

        try {
            const result = await getProjectTimeline(projectId, { timezone })
            if (latestLoadRef.current !== loadId) return

            if (result.success) {
                setTimelineItems(result.items)
                hasLoadedRef.current = true
            } else {
                toast.error('加载项目时间轴失败')
            }
        } catch (error) {
            if (latestLoadRef.current !== loadId) return
            toast.error(error instanceof Error ? error.message : '加载项目时间轴失败')
        } finally {
            if (latestLoadRef.current === loadId) {
                setLoading(false)
            }
        }
    }, [projectId, timezone])

    React.useEffect(() => {
        if (!timezone) return
        loadTimeline()
    }, [loadTimeline, timezone])

    React.useEffect(() => {
        if (!timezone || refreshKey === undefined) return
        if (previousRefreshKeyRef.current === undefined) {
            previousRefreshKeyRef.current = refreshKey
            return
        }
        if (previousRefreshKeyRef.current === refreshKey) return

        previousRefreshKeyRef.current = refreshKey
        loadTimeline()
    }, [loadTimeline, refreshKey, timezone])

    React.useEffect(() => {
        if (!focusedUpdateId || !focusedCommentId) return
        setExpandedComments(prev => ({ ...prev, [focusedUpdateId]: true }))
    }, [focusedCommentId, focusedUpdateId])

    React.useEffect(() => {
        if (!focusedUpdateId && !focusedCommentId) {
            setHighlightedUpdateId(null)
            setHighlightedCommentId(null)
            return
        }

        setHighlightedUpdateId(focusedUpdateId)
        setHighlightedCommentId(focusedCommentId)

        const timer = window.setTimeout(() => {
            setHighlightedUpdateId(null)
            setHighlightedCommentId(null)
        }, 2500)

        return () => {
            window.clearTimeout(timer)
        }
    }, [focusedCommentId, focusedUpdateId])

    React.useEffect(() => {
        if (loading) return

        const targetElementId = focusedCommentId
            ? `project-update-comment-${focusedCommentId}`
            : focusedUpdateId
                ? `project-update-${focusedUpdateId}`
                : null

        if (!targetElementId) {
            return
        }

        const timer = window.setTimeout(() => {
            document.getElementById(targetElementId)?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
            })
        }, 120)

        return () => {
            window.clearTimeout(timer)
        }
    }, [expandedComments, focusedCommentId, focusedUpdateId, loading, timelineItems])

    const resetAddUpdateForm = React.useCallback(() => {
        setContent('')
        setHealth(currentHealth)
        setAdding(false)
    }, [currentHealth])

    React.useEffect(() => {
        if (!adding) return

        const handlePointerDownOutside = (event: PointerEvent) => {
            if (submitting) return

            const textContent = getPlainText(content)
            if (textContent) return

            const target = event.target
            if (!(target instanceof Node)) return

            if (addUpdateFormRef.current?.contains(target)) return
            if (target instanceof Element && target.closest('[data-radix-popper-content-wrapper]')) return

            resetAddUpdateForm()
        }

        document.addEventListener('pointerdown', handlePointerDownOutside)
        return () => {
            document.removeEventListener('pointerdown', handlePointerDownOutside)
        }
    }, [adding, content, getPlainText, resetAddUpdateForm, submitting])

    const resetCommentForm = React.useCallback((updateId: string) => {
        setCommentInputs(prev => ({ ...prev, [updateId]: '' }))
        setCommentEditorKeys(prev => ({ ...prev, [updateId]: (prev[updateId] || 0) + 1 }))
        setExpandedComments(prev => ({ ...prev, [updateId]: false }))
    }, [])

    const triggerTimelineRefresh = useRealtimeRefresh(loadTimeline)

    useProjectRealtimeUpdates(projectId, () => {
        triggerTimelineRefresh()
    })

    const handleCommentSubmit = async (updateId: string) => {
        const value = commentInputs[updateId] || ''
        const textContent = getPlainText(value)
        if (!textContent) return

        setCommentSubmitting(prev => ({ ...prev, [updateId]: true }))
        try {
            const result = await createProjectUpdateComment(updateId, value)
            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                resetCommentForm(updateId)
                await loadTimeline()
            } else {
                toast.error(result.message || '评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '评论失败')
        } finally {
            setCommentSubmitting(prev => ({ ...prev, [updateId]: false }))
        }
    }

    const handleSubmit = async () => {
        const textContent = getPlainText(content)
        if (!textContent) return

        setSubmitting(true)
        try {
            const result = await createProjectUpdate({
                projectId,
                health,
                content,
            })

            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setContent('')
                setAdding(false)
                await loadTimeline()
                onActivityChange?.()
            } else {
                toast.error(result.message || '发布更新失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '发布更新失败')
        } finally {
            setSubmitting(false)
        }
    }

    const handleDeleteUpdate = async (updateId: string) => {
        if (!confirm('确定要删除这条更新吗？')) return

        try {
            const result = await deleteProjectUpdate(updateId)
            if (result.success) {
                await loadTimeline()
                onActivityChange?.()
            } else {
                toast.error(result.message || '删除更新失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除更新失败')
        }
    }

    const handleEditUpdate = (update: ProjectUpdateData) => {
        setEditingUpdateId(update.id)
        setEditUpdateContent(update.content)
        setEditUpdateHealth(update.health)
    }

    const handleSaveUpdate = async () => {
        if (!editingUpdateId) return
        const textContent = getPlainText(editUpdateContent)
        if (!textContent) return

        try {
            const result = await updateProjectUpdate(editingUpdateId, {
                content: editUpdateContent,
                health: editUpdateHealth,
            })

            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setEditingUpdateId(null)
                setEditUpdateContent('')
                await loadTimeline()
                onActivityChange?.()
            } else {
                toast.error(result.message || '更新失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '更新失败')
        }
    }

    const handleDeleteComment = async (commentId: string) => {
        if (!confirm('确定要删除这条评论吗？')) return

        try {
            const result = await deleteProjectUpdateComment(commentId)
            if (result.success) {
                await loadTimeline()
            } else {
                toast.error(result.message || '删除评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '删除评论失败')
        }
    }

    const handleEditComment = (comment: { id: string; content: string }) => {
        setEditingCommentId(comment.id)
        setEditCommentContent(comment.content)
    }

    const handleSaveComment = async () => {
        if (!editingCommentId) return
        const textContent = getPlainText(editCommentContent)
        if (!textContent) return

        try {
            const result = await updateProjectUpdateComment(editingCommentId, editCommentContent)
            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入项目`)
                }
                setEditingCommentId(null)
                setEditCommentContent('')
                await loadTimeline()
            } else {
                toast.error(result.message || '更新评论失败')
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : '更新评论失败')
        }
    }

    if (loading) {
        return (
            <div className="animate-pulse space-y-3">
                {[1, 2].map(index => <div key={index} className="h-24 rounded-lg bg-muted" />)}
            </div>
        )
    }

    return (
        <div className="space-y-3">
            {adding ? (
                <div ref={addUpdateFormRef} className="relative rounded-lg border bg-card pb-2 pt-4 text-card-foreground shadow-sm">
                    <div className="space-y-4 pb-0">
                        <div className="px-4">
                            <Select value={health} onValueChange={(value) => setHealth(value as ProjectHealth)}>
                                <SelectTrigger className="!h-7 w-auto gap-1.5 rounded-lg border-0 bg-muted/50 px-2.5 text-xs shadow-none transition-colors hover:bg-muted focus:ring-0">
                                    <SelectValue>
                                        {(() => {
                                            const config = HEALTH_CONFIG[health]
                                            const Icon = config.icon
                                            return (
                                                <div className="flex items-center gap-2">
                                                    <Icon className={cn('h-3 w-3', config.color)} />
                                                    <span>{config.label}</span>
                                                </div>
                                            )
                                        })()}
                                    </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                    {(Object.keys(HEALTH_CONFIG) as ProjectHealth[]).map(value => {
                                        const config = HEALTH_CONFIG[value]
                                        const Icon = config.icon
                                        return (
                                            <SelectItem key={value} value={value}>
                                                <div className="flex items-center gap-2">
                                                    <Icon className={cn('h-3 w-3', config.color)} />
                                                    {config.label}
                                                </div>
                                            </SelectItem>
                                        )
                                    })}
                                </SelectContent>
                            </Select>
                        </div>
                        <AiEditor
                            content={content}
                            onChange={(html) => setContent(html)}
                            placeholder="撰写项目更新..."
                            minHeight="80px"
                            enableAI={true}
                            showToolbar={false}
                            className="bg-transparent p-0"
                            onKeyDown={(event) => {
                                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                    event.preventDefault()
                                    handleSubmit()
                                    return true
                                }
                                return false
                            }}
                        />
                    </div>
                    <div className="flex items-center justify-between px-4 pb-0 pt-2">
                        <div className="flex items-center gap-2" />
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" className="h-8 px-3 text-xs" onClick={resetAddUpdateForm}>
                                取消
                            </Button>
                            <Button size="sm" className="h-8 px-3 text-xs" onClick={handleSubmit} disabled={!getPlainText(content) || submitting}>
                                {submitting ? '发布中...' : (
                                    <>
                                        发布更新
                                        <span className="ml-2 text-xs text-muted-foreground/60">⌘↵</span>
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            ) : (
                <div
                    onClick={() => setAdding(true)}
                    className="cursor-text rounded-lg border bg-card p-4 transition-colors hover:border-primary/50"
                >
                    <div className="mb-3">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-400">
                            <CheckCircle2 className="h-3 w-3" />
                            正常
                        </span>
                    </div>
                    <p className="text-sm text-muted-foreground">撰写项目更新...</p>
                </div>
            )}

            {timelineItems.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                    暂无更新或活动，点击上方发布第一条更新
                </div>
            ) : (
                <div className="space-y-1">
                    {timelineItems.map((item, index) => {
                        const isFirst = index === 0
                        const isLast = index === timelineItems.length - 1

                        return (
                            <div key={item.id} className="relative pl-8">
                                <div
                                    className={cn(
                                        'absolute left-4 w-px',
                                        isFirst ? '-top-3 h-7 border-l border-dashed border-border/70' : '-top-3 h-7 bg-border/70'
                                    )}
                                />
                                {!isLast && (
                                    <div className="absolute left-4 top-4 bottom-0 w-px bg-border/60" />
                                )}

                                {isProjectUpdateItem(item) ? (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div
                                                className="absolute left-2 top-4 z-10 flex h-4 w-4 cursor-help items-center justify-center"
                                                aria-label={`健康度：${HEALTH_CONFIG[(editingUpdateId === item.update.id ? editUpdateHealth : item.update.health)].label}`}
                                            >
                                                <UpdateHealthMarker health={editingUpdateId === item.update.id ? editUpdateHealth : item.update.health} />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent side="left" sideOffset={8} className="px-2 py-1 text-xs">
                                            健康度：{HEALTH_CONFIG[(editingUpdateId === item.update.id ? editUpdateHealth : item.update.health)].label}
                                        </TooltipContent>
                                    </Tooltip>
                                ) : (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div className="absolute left-2 top-4 z-10 flex h-4 w-4 items-center justify-center">
                                                <ActivitySummaryMarker />
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent side="left" sideOffset={8} className="px-2 py-1 text-xs">
                                            每日活动汇总
                                        </TooltipContent>
                                    </Tooltip>
                                )}

                                {isProjectUpdateItem(item) ? (
                                    <div
                                        id={`project-update-${item.update.id}`}
                                        className={cn(
                                            'group overflow-hidden rounded-xl bg-card/85 transition-colors hover:bg-card',
                                            highlightedUpdateId === item.update.id && 'ring-2 ring-primary/50 ring-offset-2 ring-offset-background'
                                        )}
                                    >
                                        {(() => {
                                            const update = item.update
                                            const isExpanded = expandedComments[update.id] || false
                                            const commentCount = update.comments.length
                                            const isEditing = editingUpdateId === update.id

                                            return (
                                                <>
                                                    <div className="space-y-1.5 px-3 py-1.5">
                                                        <div className="flex items-center gap-2">
                                                            <span className="shrink-0 text-xs text-muted-foreground">
                                                                {formatDistanceToNow(new Date(update.createdAt), { addSuffix: true, locale: zhCN })}
                                                            </span>
                                                            {isEditing ? (
                                                                <Select value={editUpdateHealth} onValueChange={(value) => setEditUpdateHealth(value as ProjectHealth)}>
                                                                    <SelectTrigger className="h-7 w-fit border-0 bg-transparent px-2 hover:bg-muted">
                                                                        <SelectValue>
                                                                            {(() => {
                                                                                const config = HEALTH_CONFIG[editUpdateHealth]
                                                                                const Icon = config.icon
                                                                                return (
                                                                                    <span className={cn(
                                                                                        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium',
                                                                                        editUpdateHealth === 'ON_TRACK' && 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-400',
                                                                                        editUpdateHealth === 'AT_RISK' && 'border-yellow-200 bg-yellow-50 text-yellow-700 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-400',
                                                                                        editUpdateHealth === 'OFF_TRACK' && 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-400',
                                                                                    )}>
                                                                                        <Icon className="h-3 w-3" />
                                                                                        {config.label}
                                                                                    </span>
                                                                                )
                                                                            })()}
                                                                        </SelectValue>
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {(Object.keys(HEALTH_CONFIG) as ProjectHealth[]).map(value => {
                                                                            const config = HEALTH_CONFIG[value]
                                                                            const Icon = config.icon
                                                                            return (
                                                                                <SelectItem key={value} value={value}>
                                                                                    <div className="flex items-center gap-2">
                                                                                        <Icon className={cn('h-4 w-4', config.color)} />
                                                                                        {config.label}
                                                                                    </div>
                                                                                </SelectItem>
                                                                            )
                                                                        })}
                                                                    </SelectContent>
                                                                </Select>
                                                            ) : null}
                                                            {update.author && (
                                                                <>
                                                                    <Avatar className="h-5 w-5">
                                                                        <AvatarImage src={update.author.avatarUrl || undefined} />
                                                                        <AvatarFallback className="text-[10px]">
                                                                            {getAvatarInitials(update.author.name)}
                                                                        </AvatarFallback>
                                                                    </Avatar>
                                                                    <span className="text-xs text-muted-foreground">{update.author.name}</span>
                                                                </>
                                                            )}
                                                            <div className="flex-1" />
                                                            {!isEditing && (
                                                                <div className="flex items-center gap-1">
                                                                    {currentUserId && (update.author?.id === currentUserId || isProjectOwner) && (
                                                                        <DropdownMenu>
                                                                            <DropdownMenuTrigger asChild>
                                                                                <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 hover:opacity-100">
                                                                                    <MoreHorizontal className="h-4 w-4" />
                                                                                </Button>
                                                                            </DropdownMenuTrigger>
                                                                            <DropdownMenuContent align="end">
                                                                                {update.author?.id === currentUserId && (
                                                                                    <>
                                                                                        <DropdownMenuItem onClick={() => handleEditUpdate(update)}>
                                                                                            <Pencil className="mr-2 h-4 w-4" />
                                                                                            编辑
                                                                                        </DropdownMenuItem>
                                                                                        <DropdownMenuSeparator />
                                                                                    </>
                                                                                )}
                                                                                <DropdownMenuItem onClick={() => handleDeleteUpdate(update.id)} className="text-destructive">
                                                                                    <Trash2 className="mr-2 h-4 w-4" />
                                                                                    删除
                                                                                </DropdownMenuItem>
                                                                            </DropdownMenuContent>
                                                                        </DropdownMenu>
                                                                    )}
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        onClick={() => setExpandedComments(prev => ({ ...prev, [update.id]: !prev[update.id] }))}
                                                                        className={cn(
                                                                            'relative h-[22px] w-[22px] text-muted-foreground hover:text-foreground',
                                                                            commentCount > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 hover:opacity-100',
                                                                            isExpanded && 'bg-muted text-foreground'
                                                                        )}
                                                                    >
                                                                        <MessageCircle className="h-3.5 w-3.5" />
                                                                        {commentCount > 0 && (
                                                                            <span className="absolute -right-1 -top-1 h-3.5 min-w-3.5 rounded-full bg-primary px-1 text-[10px] leading-3.5 text-primary-foreground">
                                                                                {commentCount > 99 ? '99+' : commentCount}
                                                                            </span>
                                                                        )}
                                                                    </Button>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {isEditing ? (
                                                            <div className="space-y-3">
                                                                <AiEditor
                                                                    content={editUpdateContent}
                                                                    onChange={(html) => setEditUpdateContent(html)}
                                                                    placeholder="编辑更新内容..."
                                                                    minHeight="100px"
                                                                    enableAI={true}
                                                                    showToolbar={true}
                                                                />
                                                                <div className="flex justify-end gap-2">
                                                                    <Button variant="ghost" size="sm" onClick={() => setEditingUpdateId(null)}>
                                                                        取消
                                                                    </Button>
                                                                    <Button size="sm" onClick={handleSaveUpdate} disabled={!getPlainText(editUpdateContent)}>
                                                                        保存
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <div
                                                                className="prose prose-sm max-w-none text-[14px] prose-p:my-0.5 prose-p:text-[14px] prose-headings:my-0.5 prose-headings:text-[14px] prose-ul:my-0.5 prose-ol:my-0.5 prose-li:text-[14px] dark:prose-invert"
                                                                dangerouslySetInnerHTML={{ __html: compactRichText(update.content) }}
                                                            />
                                                        )}
                                                    </div>

                                                    {isExpanded && !isEditing && (
                                                        <div className="pt-0">
                                                            {update.comments.map(comment => {
                                                                const isEditingThisComment = editingCommentId === comment.id

                                                                return (
                                                                    <div
                                                                        key={comment.id}
                                                                        id={`project-update-comment-${comment.id}`}
                                                                        className={cn(
                                                                            'group/comment px-4 py-1.5',
                                                                            highlightedCommentId === comment.id && 'bg-primary/5'
                                                                        )}
                                                                    >
                                                                        <div className="flex items-start gap-2.5">
                                                                            <div className="min-w-0 flex-1">
                                                                                <div className="flex items-center gap-2">
                                                                                    <span className="shrink-0 text-xs text-muted-foreground">
                                                                                        {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true, locale: zhCN })}
                                                                                    </span>
                                                                                    <Avatar className="h-5 w-5 shrink-0">
                                                                                        <AvatarImage src={comment.author?.avatarUrl || undefined} />
                                                                                        <AvatarFallback className="text-[10px]">
                                                                                            {getAvatarInitials(comment.author?.name)}
                                                                                        </AvatarFallback>
                                                                                    </Avatar>
                                                                                    <span className="text-xs text-muted-foreground">{comment.author?.name || '未命名'}</span>
                                                                                    <div className="flex-1" />
                                                                                    {!isEditingThisComment && currentUserId && (comment.author?.id === currentUserId || isProjectOwner) && (
                                                                                        <DropdownMenu>
                                                                                            <DropdownMenuTrigger asChild>
                                                                                                <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover/comment:opacity-100 hover:opacity-100">
                                                                                                    <MoreHorizontal className="h-4 w-4" />
                                                                                                </Button>
                                                                                            </DropdownMenuTrigger>
                                                                                            <DropdownMenuContent align="end">
                                                                                                {comment.author?.id === currentUserId && (
                                                                                                    <>
                                                                                                        <DropdownMenuItem onClick={() => handleEditComment(comment)}>
                                                                                                            <Pencil className="mr-2 h-4 w-4" />
                                                                                                            编辑
                                                                                                        </DropdownMenuItem>
                                                                                                        <DropdownMenuSeparator />
                                                                                                    </>
                                                                                                )}
                                                                                                <DropdownMenuItem onClick={() => handleDeleteComment(comment.id)} className="text-destructive">
                                                                                                    <Trash2 className="mr-2 h-4 w-4" />
                                                                                                    删除
                                                                                                </DropdownMenuItem>
                                                                                            </DropdownMenuContent>
                                                                                        </DropdownMenu>
                                                                                    )}
                                                                                </div>
                                                                                {isEditingThisComment ? (
                                                                                    <div className="mt-2 space-y-2">
                                                                                        <AiEditor
                                                                                            content={editCommentContent}
                                                                                            onChange={(html) => setEditCommentContent(html)}
                                                                                            placeholder="编辑评论..."
                                                                                            minHeight="60px"
                                                                                            enableAI={false}
                                                                                            showToolbar={false}
                                                                                        />
                                                                                        <div className="flex justify-end gap-2">
                                                                                            <Button variant="ghost" size="sm" className="h-8 px-3 text-xs" onClick={() => setEditingCommentId(null)}>
                                                                                                取消
                                                                                            </Button>
                                                                                            <Button size="sm" className="h-8 px-3 text-xs" onClick={handleSaveComment} disabled={!getPlainText(editCommentContent)}>
                                                                                                保存
                                                                                            </Button>
                                                                                        </div>
                                                                                    </div>
                                                                                ) : (
                                                                                    <div
                                                                                        className="prose prose-sm mt-0 max-w-none text-[14px] prose-p:my-0.5 prose-p:text-[14px] prose-headings:my-0.5 prose-headings:text-[14px] prose-ul:my-0.5 prose-ol:my-0.5 prose-li:text-[14px] dark:prose-invert"
                                                                                        dangerouslySetInnerHTML={{ __html: compactRichText(comment.content) }}
                                                                                    />
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                )
                                                            })}

                                                            <div className="px-4 pb-6 pt-2">
                                                                <div className="relative rounded-lg border bg-card pb-2 pt-2 text-card-foreground shadow-sm">
                                                                    <AiEditor
                                                                        key={`comment-editor-${update.id}-${commentEditorKeys[update.id] || 0}`}
                                                                        content={commentInputs[update.id] || ''}
                                                                        onChange={(html) => setCommentInputs(prev => ({ ...prev, [update.id]: html }))}
                                                                        placeholder="留下评论..."
                                                                        minHeight="80px"
                                                                        enableAI={false}
                                                                        showToolbar={false}
                                                                        className="bg-transparent p-0"
                                                                        onKeyDown={(event) => {
                                                                            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                                                                event.preventDefault()
                                                                                handleCommentSubmit(update.id)
                                                                                return true
                                                                            }
                                                                            return false
                                                                        }}
                                                                    />
                                                                    <div className="flex items-center justify-between px-4 pb-0 pt-2">
                                                                        <div className="flex items-center gap-2" />
                                                                        <div className="flex items-center gap-2">
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="sm"
                                                                                className="h-8 px-3 text-xs"
                                                                                onClick={() => resetCommentForm(update.id)}
                                                                            >
                                                                                取消
                                                                            </Button>
                                                                            <Button
                                                                                size="sm"
                                                                                className="h-8 px-3 text-xs"
                                                                                onClick={() => handleCommentSubmit(update.id)}
                                                                                disabled={commentSubmitting[update.id] || !getPlainText(commentInputs[update.id] || '')}
                                                                            >
                                                                                {commentSubmitting[update.id] ? '评论中...' : (
                                                                                    <>
                                                                                        评论
                                                                                        <span className="ml-2 text-xs text-muted-foreground/60">⌘↵</span>
                                                                                    </>
                                                                                )}
                                                                            </Button>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </>
                                            )
                                        })()}
                                    </div>
                                ) : (
                                    <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20">
                                        <button
                                            type="button"
                                            onClick={() => setExpandedActivitySummaries(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                                            className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/20"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex min-w-0 flex-col justify-center gap-1 sm:flex-row sm:items-center sm:justify-between">
                                                    <span className="truncate text-sm text-foreground">{item.dayLabel} · 活动汇总</span>
                                                    <p className="pr-1 text-xs text-muted-foreground sm:shrink-0 sm:text-right">
                                                        {buildActivityStatsText(item)}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground">
                                                {expandedActivitySummaries[item.id] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                            </span>
                                        </button>

                                        {expandedActivitySummaries[item.id] && (
                                            <div className="border-t border-border/60 px-4 py-3">
                                                <div className="space-y-4">
                                                    {item.activities.map(activity => (
                                                        <div key={activity.id} className="flex gap-3">
                                                            <Avatar className="mt-0.5 h-5 w-5 shrink-0 border border-background">
                                                                <AvatarImage src={activity.user?.avatarUrl || undefined} />
                                                                <AvatarFallback className="text-[8px]">
                                                                    {getAvatarInitials(activity.user?.name)}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                                    <span>{format(new Date(activity.createdAt), 'HH:mm')}</span>
                                                                    <span>{activity.user?.name || '未命名'}</span>
                                                                </div>
                                                                <p className="mt-1 text-sm text-foreground/90">
                                                                    {getActivityDescription(activity)}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
