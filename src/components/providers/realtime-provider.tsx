'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { eventBus } from '@/lib/realtime/event-bus'
import { useUIStore } from '@/stores/ui-store'
import { toast } from 'sonner'
import { RealtimeEventType } from '@/lib/realtime/types'
import { Bell } from 'lucide-react'
import { getNotificationSettings } from '@/app/actions/notification-settings'
import { getNotifications, markNotificationAsRead } from '@/app/actions/notification'
import { type NotificationSettings, type NotificationType } from '@/lib/notification-config'
import { DEFAULT_TOAST_DURATION_MS } from '@/lib/toast'
import { markStartup, measureStartup, scheduleAfterFirstPaint } from '@/lib/startup-performance'

interface RealtimeProviderProps {
    children: React.ReactNode
    userId?: string
    enabled?: boolean
}

interface NotificationToastPayload {
    id?: string
    type?: string
    link?: string
}

/**
 * 实时更新 Provider
 * 负责建立和管理 SSE 连接，将事件分发到 EventBus
 */
export function RealtimeProvider({ children, userId, enabled = true }: RealtimeProviderProps) {
    const currentContext = useUIStore((state) => state.currentContext)
    const router = useRouter()
    const currentWorkspaceId = currentContext.type === 'TEAM' ? currentContext.workspaceId : null

    // 存储通知设置
    const settingsRef = React.useRef<NotificationSettings | null>(null)

    const handleNotificationToastClick = React.useCallback(async (notificationId?: string, link?: string | null) => {
        if (notificationId) {
            const result = await markNotificationAsRead(notificationId)
            if (result.success) {
                window.dispatchEvent(new Event('notification-update'))
            }
        }

        if (link) {
            router.push(link)
        }
    }, [router])

    // 初始化加载通知设置
    React.useEffect(() => {
        if (!userId || !enabled) return

        return scheduleAfterFirstPaint(() => {
            getNotificationSettings().then(result => {
                if (result.success) {
                    settingsRef.current = result.settings
                }
            })
        })
    }, [enabled, userId])

    React.useEffect(() => {
        if (!userId || !enabled) return

        const storageKey = 'startnoow-startup-toast-shown'

        const showPendingProjectStartedToasts = async () => {
            const result = await getNotifications({ limit: 20, unreadOnly: true })
            if (!result.success || !result.data) {
                return
            }

            const shownIds = new Set<string>(
                typeof window !== 'undefined'
                    ? JSON.parse(window.sessionStorage.getItem(storageKey) || '[]')
                    : []
            )

            const pending = (result.data.notifications as Array<{
                id: string
                content: string | null
                link?: string | null
                data?: { event?: string; projectName?: string }
            }>).filter(notification =>
                notification.data?.event === 'PROJECT_STARTED' && !shownIds.has(notification.id)
            )

            if (pending.length === 0) {
                return
            }

            pending.forEach(notification => {
                const projectName = notification.data?.projectName
                const toastContent = projectName ? (
                    <span>
                        <span>{projectName}</span>
                        <span className="text-foreground"> 已启动</span>
                    </span>
                ) : (
                    notification.content || '项目已启动'
                )

                toast.info(toastContent, {
                    duration: DEFAULT_TOAST_DURATION_MS,
                    position: 'bottom-left',
                    action: notification.link ? {
                        label: '查看',
                        onClick: async () => {
                            await handleNotificationToastClick(notification.id, notification.link)
                        },
                    } : undefined,
                })
                shownIds.add(notification.id)
            })

            window.sessionStorage.setItem(storageKey, JSON.stringify(Array.from(shownIds)))
        }

        return scheduleAfterFirstPaint(() => {
            showPendingProjectStartedToasts().catch(error => {
                console.error('[Realtime] Failed to show pending project-started toasts:', error)
            })
        })
    }, [enabled, handleNotificationToastClick, userId])

    React.useEffect(() => {
        if (!userId || !enabled) return

        // 设置 EventBus 的当前用户 ID
        eventBus.setCurrentUserId(userId)
        markStartup('realtime:connect:start')

        let eventSource: EventSource | null = null
        let reconnectTimeout: NodeJS.Timeout | null = null
        let reconnectAttempts = 0
        const MAX_RECONNECT_ATTEMPTS = 10
        const BASE_RECONNECT_DELAY = 1000

        const connect = () => {
            // 构建 SSE URL，包含工作空间信息
            const params = new URLSearchParams()
            if (currentContext.type === 'TEAM' && currentWorkspaceId) {
                params.set('workspaceId', currentWorkspaceId)
            }
            const url = `/api/realtime/stream${params.toString() ? '?' + params.toString() : ''}`

            eventSource = new EventSource(url)

            eventSource.onopen = () => {
                reconnectAttempts = 0 // 连接成功，重置重连计数
                markStartup('realtime:connect:open')
                measureStartup('realtime:connect', 'realtime:connect:start', 'realtime:connect:open')
            }

            eventSource.onmessage = (event) => {
                try {
                    // 让 EventBus 处理消息
                    eventBus.handleSSEMessage(event.data)

                    // 解析消息以检查是否需要显示 Toast
                    const data = JSON.parse(event.data)

                    // Helper to check if toast should be shown
                    const shouldShowToast = (eventType: string, payload: NotificationToastPayload) => {
                        if (!settingsRef.current) return true // 默认显示

                        let notificationType: NotificationType | null = null

                        if (eventType === RealtimeEventType.WORKSPACE_INVITATION_RECEIVED) {
                            notificationType = 'TEAM_INVITE'
                        } else if (eventType === RealtimeEventType.NOTIFICATION_NEW) {
                            // 尝试从 payload 中获取类型
                            if (payload.type && ['TASK_ASSIGNED', 'MENTION', 'SYSTEM_ANNOUNCEMENT'].includes(payload.type)) {
                                notificationType = payload.type as NotificationType
                            } else {
                                notificationType = 'SYSTEM_ANNOUNCEMENT' // 默认
                            }
                        }

                        // 如果能匹配到类型，检查设置
                        if (notificationType && settingsRef.current[notificationType]) {
                            return settingsRef.current[notificationType].toast
                        }

                        return true
                    }

                    if (data.alert && data.type !== RealtimeEventType.HEARTBEAT) {
                        if (data.type === RealtimeEventType.NOTIFICATION_NEW) {
                            window.dispatchEvent(new Event('notification-update'))
                        }

                        // 检查用户设置
                        if (!shouldShowToast(data.type, data.payload)) {
                            return
                        }

                        // 对于邀请类事件，显示可点击的 toast
                        if (data.type === RealtimeEventType.WORKSPACE_INVITATION_RECEIVED) {
                            toast.info(data.alert, {
                                duration: DEFAULT_TOAST_DURATION_MS,
                                position: 'bottom-left',
                                icon: <Bell className="h-4 w-4" />,
                                action: {
                                    label: '查看',
                                    onClick: () => {
                                        router.push('/dashboard?view=notifications')
                                    },
                                },
                            })
                        } else if (data.type === RealtimeEventType.NOTIFICATION_NEW && data.payload?.link) {
                            toast.info(data.alert, {
                                duration: DEFAULT_TOAST_DURATION_MS,
                                position: 'bottom-left',
                                action: {
                                    label: '查看',
                                    onClick: async () => {
                                        await handleNotificationToastClick(data.payload?.id, data.payload.link)
                                    },
                                },
                            })
                        } else {
                            // 其他事件显示普通 Toast
                            toast.info(data.alert, {
                                duration: DEFAULT_TOAST_DURATION_MS,
                                position: 'bottom-left',
                            })
                        }
                    }
                } catch (error) {
                    console.error('[Realtime] Failed to process message:', error)
                }
            }

            eventSource.onerror = () => {
                eventSource?.close()

                // 指数退避重连
                if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
                    const delay = Math.min(
                        BASE_RECONNECT_DELAY * Math.pow(2, reconnectAttempts),
                        30000
                    )
                    reconnectAttempts++
                    if (process.env.NODE_ENV === 'development') {
                        console.debug(`[Realtime] SSE disconnected; reconnecting in ${delay}ms (attempt ${reconnectAttempts})`)
                    }
                    reconnectTimeout = setTimeout(connect, delay)
                } else {
                    console.error('[Realtime] Max reconnect attempts reached')
                }
            }
        }

        connect()

        // 设置工作空间 ID
        if (currentContext.type === 'TEAM' && currentWorkspaceId) {
            eventBus.setCurrentWorkspaceId(currentWorkspaceId)
        } else {
            eventBus.setCurrentWorkspaceId(null)
        }

        return () => {
            eventSource?.close()
            if (reconnectTimeout) {
                clearTimeout(reconnectTimeout)
            }
        }
    }, [currentContext.type, currentWorkspaceId, enabled, handleNotificationToastClick, router, userId])

    return <>{children}</>
}
