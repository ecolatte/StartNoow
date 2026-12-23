/**
 * 实时事件总线
 * 提供事件订阅、发布和分发功能
 */

import type {
    RealtimeEventType,
    RealtimeEvent,
    RealtimeEventMap,
    RealtimeEventCallback,
    SubscriptionOptions,
    BaseEventPayload,
} from './types'

type Subscription = {
    callback: RealtimeEventCallback<any>
    options?: SubscriptionOptions
}

class RealtimeEventBus {
    private subscribers: Map<RealtimeEventType, Set<Subscription>> = new Map()
    private currentUserId: string | null = null
    private currentWorkspaceId: string | null = null

    /**
     * 设置当前用户 ID（用于忽略自己触发的事件）
     */
    setCurrentUserId(userId: string | null) {
        this.currentUserId = userId
    }

    /**
     * 设置当前工作空间 ID（用于筛选事件）
     */
    setCurrentWorkspaceId(workspaceId: string | null) {
        this.currentWorkspaceId = workspaceId
    }

    /**
     * 订阅事件
     * @returns 取消订阅的函数
     */
    subscribe<T extends RealtimeEventType>(
        eventType: T,
        callback: RealtimeEventCallback<T>,
        options?: SubscriptionOptions
    ): () => void {
        if (!this.subscribers.has(eventType)) {
            this.subscribers.set(eventType, new Set())
        }

        const subscription: Subscription = { callback, options }
        this.subscribers.get(eventType)!.add(subscription)

        // 返回取消订阅函数
        return () => {
            this.subscribers.get(eventType)?.delete(subscription)
        }
    }

    /**
     * 订阅多个事件类型
     */
    subscribeMultiple(
        eventTypes: RealtimeEventType[],
        callback: (event: RealtimeEvent<any>) => void,
        options?: SubscriptionOptions
    ): () => void {
        const unsubscribers = eventTypes.map(type =>
            this.subscribe(type, callback as any, options)
        )
        return () => {
            unsubscribers.forEach(unsub => unsub())
        }
    }

    /**
     * 发布事件（分发给订阅者）
     */
    publish<T extends RealtimeEventType>(
        eventType: T,
        event: RealtimeEvent<RealtimeEventMap[T]>
    ) {
        const subscribers = this.subscribers.get(eventType)
        if (!subscribers || subscribers.size === 0) return

        const payload = event.payload as BaseEventPayload

        subscribers.forEach(({ callback, options }) => {
            // 检查是否应该忽略自己触发的事件
            if (options?.ignoreSelf && payload.actorId === this.currentUserId) {
                return
            }

            // 检查工作空间筛选
            if (options?.workspaceId && payload.workspaceId !== options.workspaceId) {
                return
            }

            // 检查项目筛选
            if (options?.projectId && 'projectId' in payload) {
                const projectPayload = payload as { projectId?: string }
                if (projectPayload.projectId !== options.projectId) {
                    return
                }
            }

            try {
                callback(event)
            } catch (error) {
                console.error(`[EventBus] Error in subscriber for ${eventType}:`, error)
            }
        })
    }

    /**
     * 处理来自 SSE 的原始消息
     */
    handleSSEMessage(data: string) {
        try {
            const event = JSON.parse(data) as RealtimeEvent<any>
            if (event.type) {
                this.publish(event.type, event)
            }
        } catch (error) {
            // 尝试解析旧格式（仅 count）
            try {
                const legacy = JSON.parse(data)
                if (typeof legacy.count === 'number') {
                    this.publish('NOTIFICATION_COUNT' as RealtimeEventType, {
                        type: 'NOTIFICATION_COUNT' as RealtimeEventType,
                        payload: { count: legacy.count },
                    })
                }
            } catch {
                console.error('[EventBus] Failed to parse SSE message:', data)
            }
        }
    }

    /**
     * 清除所有订阅
     */
    clear() {
        this.subscribers.clear()
    }

    /**
     * 获取订阅者数量（用于调试）
     */
    getSubscriberCount(eventType?: RealtimeEventType): number {
        if (eventType) {
            return this.subscribers.get(eventType)?.size || 0
        }
        let total = 0
        this.subscribers.forEach(subs => {
            total += subs.size
        })
        return total
    }
}

// 单例实例
export const eventBus = new RealtimeEventBus()

// 导出类型供外部使用
export type { RealtimeEventBus }
