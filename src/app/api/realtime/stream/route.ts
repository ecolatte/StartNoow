import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { NotificationType } from '@prisma/client'
import { subscribe } from '@/lib/realtime/pg-channel'
import { RealtimeEventType } from '@/lib/realtime/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// 心跳间隔（毫秒）
const HEARTBEAT_INTERVAL = 30000
// 通知计数轮询间隔（毫秒）- 只用于通知红点数量
const NOTIFICATION_POLL_INTERVAL = 10000

export async function GET(request: Request) {
    const session = await auth()
    if (!session?.user?.id) {
        return new Response('Unauthorized', { status: 401 })
    }

    const userId = session.user.id

    // 从 URL 获取工作空间 ID
    const url = new URL(request.url)
    const workspaceId = url.searchParams.get('workspaceId') || undefined

    // 生成唯一的订阅 ID
    const subscriberId = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2)}`

    let lastNotificationCount = -1
    let heartbeatInterval: ReturnType<typeof setInterval> | null = null
    let notificationInterval: ReturnType<typeof setInterval> | null = null
    let unsubscribe: (() => void) | null = null
    let isCleanedUp = false
    let controller: ReadableStreamDefaultController | null = null
    const encoder = new TextEncoder()

    // 发送事件到客户端的辅助函数
    const sendEvent = (data: any) => {
        if (isCleanedUp || !controller) return
        try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch (error) {
            console.error('[Realtime] Failed to send event:', error)
        }
    }

    const stream = new ReadableStream({
        async start(ctrl) {
            controller = ctrl

            // 发送连接成功事件
            sendEvent({
                type: RealtimeEventType.CONNECTED,
                payload: {
                    timestamp: Date.now(),
                    workspaceId,
                    subscriberId,
                },
            })

            // 订阅 PostgreSQL 通知
            unsubscribe = subscribe(subscriberId, userId, (channel, event) => {
                console.log(`[Realtime] Received event for ${userId}:`, event?.type)
                sendEvent(event)
            }, workspaceId)

            // 发送心跳
            const sendHeartbeat = () => {
                if (isCleanedUp) return
                sendEvent({
                    type: RealtimeEventType.HEARTBEAT,
                    payload: { serverTime: Date.now() },
                })
            }

            // 轮询通知数量（只用于通知红点）
            const pollNotifications = async () => {
                if (isCleanedUp) return
                try {
                    const count = await prisma.notification.count({
                        where: {
                            userId,
                            isRead: false,
                            type: { not: NotificationType.REALTIME_EVENT },
                        },
                    })

                    if (count !== lastNotificationCount) {
                        lastNotificationCount = count
                        sendEvent({
                            type: RealtimeEventType.NOTIFICATION_COUNT,
                            payload: { count },
                        })
                    }
                } catch (error) {
                    console.error('[Realtime] Notification poll error:', error)
                }
            }

            // 清理函数
            const cleanup = () => {
                if (isCleanedUp) return
                isCleanedUp = true

                console.log(`[Realtime] Cleaning up subscriber: ${subscriberId}`)

                if (heartbeatInterval) clearInterval(heartbeatInterval)
                if (notificationInterval) clearInterval(notificationInterval)
                if (unsubscribe) unsubscribe()

                try {
                    controller?.close()
                } catch {
                    // 忽略已关闭的 controller
                }
            }

            // 立即发送一次通知数量
            await pollNotifications()

            // 设置定时器
            heartbeatInterval = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL)
            notificationInterval = setInterval(pollNotifications, NOTIFICATION_POLL_INTERVAL)

            // 监听连接关闭
            request.signal.addEventListener('abort', cleanup)
        },

        cancel() {
            isCleanedUp = true
            if (unsubscribe) unsubscribe()
        },
    })

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    })
}
