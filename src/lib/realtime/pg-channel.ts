/**
 * PostgreSQL LISTEN/NOTIFY 实时事件通道
 * 
 * 工作原理：
 * 1. SSE 端点建立 PostgreSQL LISTEN 连接，监听特定频道
 * 2. Server Action 执行后通过 NOTIFY 发送事件
 * 3. 监听连接收到通知后推送给对应的 SSE 客户端
 * 
 * 优点：
 * - 真正的推送机制，无需轮询
 * - 利用现有数据库，无需额外的 Redis 等服务
 * - 低延迟，高效率
 */

import { Pool, PoolClient, Notification } from 'pg'

// 事件处理器类型
export type EventHandler = (channel: string, payload: any) => void
export type NotifyDbClient = {
    $queryRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>
}

// 订阅者信息
interface Subscriber {
    userId: string
    workspaceId?: string
    handler: EventHandler
}

// 全局状态
let listenerClient: PoolClient | null = null
let listenerPool: Pool | null = null
let isListening = false
const subscribers = new Map<string, Subscriber>()

// 数据库连接配置
function getPool(): Pool {
    if (!listenerPool) {
        listenerPool = new Pool({
            connectionString: process.env.DATABASE_URL,
            max: 1, // 监听连接只需要一个
        })
    }
    return listenerPool
}

/**
 * 初始化 PostgreSQL LISTEN 连接
 */
async function initListener(): Promise<void> {
    if (isListening) return

    try {
        const pool = getPool()
        listenerClient = await pool.connect()

        // 监听实时事件频道
        await listenerClient.query('LISTEN realtime_events')

        // 处理通知
        listenerClient.on('notification', (msg: Notification) => {
            if (msg.channel === 'realtime_events' && msg.payload) {
                try {
                    const data = JSON.parse(msg.payload)
                    console.log('[Realtime] Received notification:', data.eventType, 'for', data.targetUserIds?.length, 'users')

                    // 分发给对应的订阅者
                    subscribers.forEach((subscriber, id) => {
                        if (data.targetUserIds?.includes(subscriber.userId)) {
                            try {
                                subscriber.handler('realtime_events', data.event)
                            } catch (err) {
                                console.error('[Realtime] Handler error for subscriber:', id, err)
                            }
                        }
                    })
                } catch (err) {
                    console.error('[Realtime] Failed to parse notification:', err)
                }
            }
        })

        // 处理错误
        listenerClient.on('error', (err: Error) => {
            console.error('[Realtime] Listener connection error:', err)
            cleanup()
            // 自动重连
            setTimeout(initListener, 5000)
        })

        isListening = true
        console.log('[Realtime] PostgreSQL LISTEN initialized')
    } catch (err) {
        console.error('[Realtime] Failed to init listener:', err)
        cleanup()
    }
}

/**
 * 清理连接
 */
function cleanup(): void {
    isListening = false
    if (listenerClient) {
        listenerClient.release()
        listenerClient = null
    }
}

/**
 * 添加订阅者
 */
export function subscribe(
    subscriberId: string,
    userId: string,
    handler: EventHandler,
    workspaceId?: string
): () => void {
    // 确保监听器已启动
    if (!isListening) {
        initListener().catch(console.error)
    }

    subscribers.set(subscriberId, { userId, workspaceId, handler })
    console.log(`[Realtime] Subscriber added: ${subscriberId}, total: ${subscribers.size}`)

    // 返回取消订阅函数
    return () => {
        subscribers.delete(subscriberId)
        console.log(`[Realtime] Subscriber removed: ${subscriberId}, remaining: ${subscribers.size}`)
    }
}

/**
 * 发送 NOTIFY（由 Server Action 调用）
 */
export async function notify(
    targetUserIds: string[],
    event: any,
    db?: NotifyDbClient
): Promise<void> {
    if (targetUserIds.length === 0) return

    try {
        const payload = JSON.stringify({
            targetUserIds,
            event,
            eventType: event.type,
            timestamp: Date.now(),
        })

        // PostgreSQL NOTIFY 有 8000 字节限制
        if (payload.length > 7500) {
            console.warn('[Realtime] Payload too large, truncating')
            // 对于大的 payload，只发送事件类型，让客户端自己拉取
            const minimalPayload = JSON.stringify({
                targetUserIds,
                event: { type: event.type, payload: { ...event.payload, _truncated: true } },
                eventType: event.type,
                timestamp: Date.now(),
            })
            if (db) {
                await db.$queryRawUnsafe("SELECT pg_notify('realtime_events', $1)", minimalPayload)
            } else {
                const pool = getPool()
                const client = await pool.connect()
                try {
                    await client.query('SELECT pg_notify($1, $2)', ['realtime_events', minimalPayload])
                } finally {
                    client.release()
                }
            }
        } else {
            if (db) {
                await db.$queryRawUnsafe("SELECT pg_notify('realtime_events', $1)", payload)
            } else {
                const pool = getPool()
                const client = await pool.connect()
                try {
                    await client.query('SELECT pg_notify($1, $2)', ['realtime_events', payload])
                } finally {
                    client.release()
                }
            }
        }

        console.log(`[Realtime] NOTIFY sent for ${targetUserIds.length} users:`, event.type)
    } catch (err) {
        console.error('[Realtime] NOTIFY failed:', err)
    }
}

/**
 * 获取当前订阅者数量
 */
export function getSubscriberCount(): number {
    return subscribers.size
}

/**
 * 检查监听器是否运行中
 */
export function isListenerActive(): boolean {
    return isListening
}
