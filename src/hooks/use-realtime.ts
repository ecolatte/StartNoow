'use client'

import { useEffect, useRef, useCallback } from 'react'
import { eventBus } from '@/lib/realtime/event-bus'
import type {
    RealtimeEventType,
    RealtimeEventCallback,
    SubscriptionOptions,
} from '@/lib/realtime/types'

type RealtimeEventEnvelope<TPayload = unknown> = {
    type: RealtimeEventType
    payload: TPayload
    alert?: string
}

const PROJECT_REALTIME_EVENT_TYPES: RealtimeEventType[] = [
    'PROJECT_UPDATED',
    'PROJECT_UPDATE_POSTED',
    'PROJECT_UPDATE_COMMENT_ADDED',
    'TASK_CREATED',
    'TASK_UPDATED',
    'TASK_DELETED',
    'TASK_STATUS_CHANGED',
    'TASK_COMMENT_ADDED',
    'DOC_CREATED',
    'DOC_UPDATED',
    'DOC_DELETED',
    'PHASE_CREATED',
    'PHASE_UPDATED',
    'PHASE_DELETED',
    'PHASE_REORDERED',
    'MEMBER_ADDED',
    'MEMBER_REMOVED',
    'MEMBER_ROLE_CHANGED',
]

const TASK_REALTIME_EVENT_TYPES: RealtimeEventType[] = [
    'TASK_UPDATED',
    'TASK_STATUS_CHANGED',
    'TASK_COMMENT_ADDED',
]

/**
 * 订阅单个实时事件类型
 * @param eventType 事件类型
 * @param callback 回调函数
 * @param options 订阅选项
 */
export function useRealtimeEvent<T extends RealtimeEventType>(
    eventType: T,
    callback: RealtimeEventCallback<T>,
    options?: SubscriptionOptions
) {
    // 使用 ref 保存最新的 callback，避免重新订阅
    const callbackRef = useRef(callback)
    const optionsRef = useRef(options)

    useEffect(() => {
        callbackRef.current = callback
        optionsRef.current = options
    }, [callback, options])

    useEffect(() => {
        const stableCallback: RealtimeEventCallback<T> = (event) => {
            callbackRef.current(event)
        }

        return eventBus.subscribe(eventType, stableCallback, optionsRef.current)
    }, [eventType])
}

/**
 * 订阅多个实时事件类型
 * @param eventTypes 事件类型数组
 * @param callback 回调函数
 * @param options 订阅选项
 */
export function useRealtimeEvents(
    eventTypes: RealtimeEventType[],
    callback: (event: RealtimeEventEnvelope) => void,
    options?: SubscriptionOptions
) {
    const callbackRef = useRef(callback)
    const optionsRef = useRef(options)
    const eventTypesRef = useRef(eventTypes)
    const eventTypesKey = eventTypes.join('|')

    useEffect(() => {
        callbackRef.current = callback
        optionsRef.current = options
        eventTypesRef.current = eventTypes
    }, [callback, eventTypes, eventTypesKey, options])

    useEffect(() => {
        const stableCallback = (event: RealtimeEventEnvelope) => {
            callbackRef.current(event)
        }

        return eventBus.subscribeMultiple(
            eventTypesRef.current,
            stableCallback,
            optionsRef.current
        )
    }, [eventTypesKey])
}

/**
 * 订阅项目相关的所有事件
 * @param projectId 项目 ID
 * @param onUpdate 更新回调
 */
export function useProjectRealtimeUpdates(
    projectId: string,
    onUpdate: (eventType: RealtimeEventType, payload: unknown) => void
) {
    useRealtimeEvents(
        PROJECT_REALTIME_EVENT_TYPES,
        (event) => {
            // 检查事件是否与当前项目相关
            const payload = event.payload as { projectId?: string }
            if (payload.projectId === projectId) {
                onUpdate(event.type, event.payload)
            }
        }
    )
}

/**
 * 订阅任务相关的实时事件
 * @param taskId 任务 ID
 * @param onUpdate 更新回调
 */
export function useTaskRealtimeUpdates(
    taskId: string,
    onUpdate: (eventType: RealtimeEventType, payload: unknown) => void
) {
    useRealtimeEvents(
        TASK_REALTIME_EVENT_TYPES,
        (event) => {
            const payload = event.payload as { taskId?: string }
            if (payload.taskId === taskId) {
                onUpdate(event.type, event.payload)
            }
        },
        { ignoreSelf: true }
    )
}

/**
 * 获取自动刷新函数
 * 返回一个可以触发数据刷新的回调
 */
export function useRealtimeRefresh(
    refreshFn: () => void | Promise<void>,
    debounceMs: number = 500
) {
    const timeoutRef = useRef<NodeJS.Timeout | null>(null)
    const refreshFnRef = useRef(refreshFn)

    useEffect(() => {
        refreshFnRef.current = refreshFn
    }, [refreshFn])

    const triggerRefresh = useCallback(() => {
        // 防抖处理：避免短时间内多次刷新
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current)
        }
        timeoutRef.current = setTimeout(() => {
            refreshFnRef.current()
        }, debounceMs)
    }, [debounceMs])

    // 清理 timeout
    useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current)
            }
        }
    }, [])

    return triggerRefresh
}
