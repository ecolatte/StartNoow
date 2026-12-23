'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { formatDistanceToNow } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
    Check,
    CheckCircle,
    Inbox,
    UserPlus,
    Bell,
    MessageSquare,
    Calendar,
    X,
    Loader2
} from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'

import {
    getNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead
} from '@/app/actions/notification'
import {
    acceptInvitation,
    rejectInvitation
} from '@/app/actions/invitation'
import { useUIStore, type TeamInfo } from '@/stores/ui-store'
import { useRealtimeEvent } from '@/hooks/use-realtime'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { RealtimeEventType } from '@/lib/realtime/types'
import { getNotificationSettings } from '@/app/actions/notification-settings'
import { type NotificationSettings, type NotificationType } from '@/lib/notification-config'

interface NotificationItem {
    id: string
    type: 'TASK_ASSIGNED' | 'TEAM_INVITE' | 'SYSTEM_ANNOUNCEMENT' | 'MENTION' | 'OTHER'
    title: string
    content: string | null
    link?: string | null
    isRead: boolean
    createdAt: Date
    data: any
    user: {
        name: string | null
        avatarUrl: string | null
    }
}

export function NotificationsView() {
    const router = useRouter()
    const [notifications, setNotifications] = React.useState<NotificationItem[]>([])
    const [loading, setLoading] = React.useState(true)
    // 通知设置（用于根据用户偏好过滤列表）
    const [notificationSettings, setNotificationSettings] = React.useState<NotificationSettings | null>(null)
    // 使用持久化的 Tab 状态
    const setPageTab = useUIStore((state) => state.setPageTab)
    const getPageTab = useUIStore((state) => state.getPageTab)
    const [activeTab, setActiveTab] = React.useState(() => getPageTab('notifications', 'all'))
    const handleTabChange = React.useCallback((tab: string) => {
        setActiveTab(tab)
        setPageTab('notifications', tab)
    }, [setPageTab])
    const [processingId, setProcessingId] = React.useState<string | null>(null)
    const unreadCount = notifications.filter(n => !n.isRead).length

    // 获取 UI store 中的 availableTeams 和 setAvailableTeams
    const availableTeams = useUIStore((state) => state.availableTeams)
    const currentContext = useUIStore((state) => state.currentContext)
    const setAvailableTeams = useUIStore((state) => state.setAvailableTeams)
    const workspaceId = currentContext.workspaceId

    useOperationScope({
        workspaceId,
        surface: 'notifications',
        subView: activeTab,
        rootEntity: workspaceId ? {
            type: 'workspace',
            id: workspaceId,
        } : undefined,
        surfaceState: {
            unreadCount,
        },
        enabled: Boolean(workspaceId),
    })

    const fetchNotifications = async () => {
        setLoading(true)
        try {
            // 同时获取通知和设置
            const [notificationsResult, settingsResult] = await Promise.all([
                getNotifications({ limit: 50 }),
                getNotificationSettings(),
            ])
            if (notificationsResult.success && notificationsResult.data) {
                setNotifications(notificationsResult.data.notifications as any)
            }
            if (settingsResult.success) {
                setNotificationSettings(settingsResult.settings)
            }
        } catch (error) {
            console.error('Failed to load notifications', error)
        } finally {
            setLoading(false)
        }
    }

    React.useEffect(() => {
        fetchNotifications()
    }, [])

    // Expose refresh function to window for other components to trigger
    React.useEffect(() => {
        const handleRefresh = () => fetchNotifications()
        window.addEventListener('notification-update', handleRefresh)
        return () => window.removeEventListener('notification-update', handleRefresh)
    }, [])

    // 监听 SSE 邀请事件，自动刷新通知
    useRealtimeEvent(
        RealtimeEventType.WORKSPACE_INVITATION_RECEIVED,
        () => {
            fetchNotifications()
        }
    )

    useRealtimeEvent(
        RealtimeEventType.NOTIFICATION_NEW,
        () => {
            fetchNotifications()
        }
    )

    const handleMarkRead = async (id: string) => {
        // Optimistic update
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n))

        await markNotificationAsRead(id)
        // Trigger global update for sidebar badge
        window.dispatchEvent(new Event('notification-update'))
    }

    const handleMarkAllRead = async () => {
        // Optimistic update
        setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))

        await markAllNotificationsAsRead()
        window.dispatchEvent(new Event('notification-update'))
    }

    const handleAcceptInvite = async (notification: NotificationItem) => {
        const inviteId = notification.data?.invitationId
        if (!inviteId) return

        setProcessingId(inviteId)
        try {
            const result = await acceptInvitation(inviteId)
            if (result.success) {
                // 1. 标记通知为已读（让按钮立即消失）
                handleMarkRead(notification.id)

                // 2. 从通知列表中删除该通知
                setNotifications(prev => prev.filter(n => n.id !== notification.id))
                // Trigger global update for sidebar badge
                window.dispatchEvent(new Event('notification-update'))

                // 2. 更新 availableTeams 以刷新 Workspace 选择器
                if (result.workspace) {
                    const newTeam: TeamInfo = {
                        id: result.workspace.id,
                        name: result.workspace.name,
                        role: result.workspace.role,
                        avatar: result.workspace.avatar ?? undefined,
                    }
                    // 检查是否已存在，避免重复添加
                    if (!availableTeams.some(t => t.id === newTeam.id)) {
                        setAvailableTeams([...availableTeams, newTeam])
                    }
                }
            } else {
                toast.error(result.error || '加入失败')
            }
        } finally {
            setProcessingId(null)
        }
    }

    const handleRejectInvite = async (notification: NotificationItem) => {
        const inviteId = notification.data?.invitationId
        if (!inviteId) return

        setProcessingId(inviteId)
        try {
            const result = await rejectInvitation(inviteId)
            if (result.success) {
                handleMarkRead(notification.id)
            } else {
                toast.error(result.error || '操作失败')
            }
        } finally {
            setProcessingId(null)
        }
    }

    const filteredNotifications = React.useMemo(() => {
        // 首先根据用户设置的 list 开关过滤
        let filtered = notifications
        if (notificationSettings) {
            filtered = notifications.filter(n => {
                const type = n.type as NotificationType
                // 如果类型在设置中且 list 开关关闭，则不显示
                if (notificationSettings[type] && !notificationSettings[type].list) {
                    return false
                }
                return true
            })
        }

        // 然后根据 Tab 过滤
        if (activeTab === 'all') return filtered
        if (activeTab === 'tasks') return filtered.filter(n => n.type === 'TASK_ASSIGNED')
        if (activeTab === 'team') return filtered.filter(n =>
            ['TEAM_INVITE', 'SYSTEM_ANNOUNCEMENT'].includes(n.type) || n.data?.category === 'team'
        )
        if (activeTab === 'messages') return filtered.filter(n =>
            n.type === 'MENTION' || (n.type === 'OTHER' && n.data?.category !== 'team')
        )
        return filtered
    }, [notifications, activeTab, notificationSettings])

    return (
        <div className="flex flex-col h-full bg-background">
            <Tabs value={activeTab} onValueChange={handleTabChange} className="flex-1 flex flex-col min-h-0">
                <div className="flex h-10 items-center justify-between pl-9 pr-7 shrink-0 border-b border-border/40 bg-background">
                    <div className="flex items-center gap-4">
                        <h2 className="text-sm font-normal text-foreground">通知</h2>
                        <TabsList>
                            <TabsTrigger value="all">
                                全部
                            </TabsTrigger>
                            <TabsTrigger value="tasks">
                                任务
                            </TabsTrigger>
                            <TabsTrigger value="team">
                                团队
                            </TabsTrigger>
                            <TabsTrigger value="messages">
                                消息
                            </TabsTrigger>
                        </TabsList>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={handleMarkAllRead}
                            disabled={unreadCount === 0}
                        >
                            <CheckCircle className="w-3.5 h-3.5 mr-1" />
                            全部已读
                        </Button>
                    </div>
                </div>

                <TabsContent value={activeTab} className="flex-1 flex flex-col min-h-0 m-0">
                    <ScrollArea className="flex-1">
                        {loading ? (
                            <div className="p-4 space-y-4">
                                {[1, 2, 3].map(i => (
                                    <div key={i} className="flex gap-3">
                                        <Skeleton className="w-10 h-10 rounded-full" />
                                        <div className="space-y-2 flex-1">
                                            <Skeleton className="h-4 w-3/4" />
                                            <Skeleton className="h-3 w-1/2" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : filteredNotifications.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                                <Inbox className="w-12 h-12 mb-2 opacity-20" />
                                <p className="text-sm">没有通知</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-border/50">
                                {filteredNotifications.map(notification => (
                                    <NotificationItemView
                                        key={notification.id}
                                        notification={notification}
                                        onMarkRead={() => handleMarkRead(notification.id)}
                                        onAcceptInvite={() => handleAcceptInvite(notification)}
                                        onRejectInvite={() => handleRejectInvite(notification)}
                                        processingId={processingId}
                                        router={router}
                                    />
                                ))}
                            </div>
                        )}
                    </ScrollArea>
                </TabsContent>
            </Tabs>
        </div>
    )
}

function NotificationItemView({
    notification,
    onMarkRead,
    onAcceptInvite,
    onRejectInvite,
    processingId,
    router,
}: {
    notification: NotificationItem
    onMarkRead: () => void
    onAcceptInvite: () => void
    onRejectInvite: () => void
    processingId: string | null
    router: ReturnType<typeof useRouter>
}) {

    const isProcessing = processingId === notification.data?.invitationId
    const targetLink = notification.link || (notification.data?.projectId ? `/dashboard?view=project&id=${notification.data.projectId}` : null)
    const isClickable = notification.type !== 'TEAM_INVITE' && !!targetLink
    const isProjectStartedNotification = notification.data?.event === 'PROJECT_STARTED'
    const projectName = notification.data?.projectName as string | undefined

    const handleOpen = async () => {
        if (!targetLink) return
        if (!notification.isRead) {
            await onMarkRead()
        }
        router.push(targetLink)
    }

    return (
        <div className={cn(
            "flex gap-4 py-4 pr-4 pl-6 hover:bg-accent/30 transition-colors group relative",
            !notification.isRead && "bg-accent/10",
            isClickable && "cursor-pointer"
        )}
            onClick={isClickable ? handleOpen : undefined}
        >
            <div className="shrink-0 mt-0.5 relative">
                <Avatar className="w-9 h-9">
                    <AvatarFallback className="text-xs">{notification.type[0]}</AvatarFallback>
                </Avatar>
            </div>

            <div className="flex-1 space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                    <p className={cn("text-sm font-medium leading-none", !notification.isRead && "text-foreground")}>
                        {notification.title}
                    </p>
                    <span className="text-muted-foreground/30 text-sm">|</span>
                    <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
                        {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true, locale: zhCN })}
                    </span>
                </div>

                {isProjectStartedNotification && projectName ? (
                    <p className="text-sm line-clamp-2">
                        <span className="font-semibold text-foreground">{projectName}</span>
                        <span className="text-muted-foreground"> 已启动</span>
                    </p>
                ) : (
                    <p className="text-sm text-muted-foreground line-clamp-2">
                        {notification.content}
                    </p>
                )}
            </div>

            {/* Action Buttons for Actions - Moved to Right */}
            {notification.type === 'TEAM_INVITE' && notification.data?.invitationId && !notification.isRead && (
                <div className="flex items-center gap-2 self-center shrink-0 ml-2">
                    <Button
                        size="sm"
                        className="h-7 text-xs px-3"
                        onClick={(e) => {
                            e.stopPropagation()
                            onAcceptInvite()
                        }}
                        disabled={isProcessing}
                    >
                        {isProcessing ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Check className="w-3 h-3 mr-1" />}
                        接受
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs px-3"
                        onClick={(e) => {
                            e.stopPropagation()
                            onRejectInvite()
                        }}
                        disabled={isProcessing}
                    >
                        <X className="w-3 h-3 mr-1" />
                        拒绝
                    </Button>
                </div>
            )}

            {!notification.isRead && notification.type !== 'TEAM_INVITE' && (
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => {
                        e.stopPropagation()
                        onMarkRead()
                    }}
                    title="标记为已读"
                >
                    <CheckCircle className="w-3.5 h-3.5 text-muted-foreground hover:text-primary" />
                </Button>
            )}

            {!notification.isRead && notification.type !== 'TEAM_INVITE' && (
                <div className="absolute top-1/2 -translate-y-1/2 right-8 w-1.5 h-1.5 rounded-full bg-blue-500 transition-opacity group-hover:opacity-0" />
            )}
        </div>
    )
}
