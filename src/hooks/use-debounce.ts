import { useState, useEffect, useRef, useCallback } from 'react'

/**
 * 防抖值 Hook
 * @param value - 需要防抖的值
 * @param delay - 延迟时间（毫秒）
 */
export function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value)

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedValue(value)
        }, delay)

        return () => {
            clearTimeout(timer)
        }
    }, [value, delay])

    return debouncedValue
}

/**
 * 防抖回调 Hook（带 flush 支持）
 * @param callback - 需要防抖的回调函数
 * @param delay - 延迟时间（毫秒）
 * @returns 带有 flush 和 cancel 方法的防抖函数
 */
export function useDebouncedCallback<T extends (...args: any[]) => any>(
    callback: T,
    delay: number
): T & { flush: () => void; cancel: () => void } {
    const timeoutRef = useRef<NodeJS.Timeout | null>(null)
    const callbackRef = useRef(callback)
    const pendingArgsRef = useRef<Parameters<T> | null>(null)

    // 保持 callback 引用最新
    useEffect(() => {
        callbackRef.current = callback
    }, [callback])

    // 立即执行待处理的回调
    const flush = useCallback(() => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current)
            timeoutRef.current = null
        }
        if (pendingArgsRef.current) {
            const args = pendingArgsRef.current
            pendingArgsRef.current = null
            callbackRef.current(...args)
        }
    }, [])

    // 取消待处理的回调
    const cancel = useCallback(() => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current)
            timeoutRef.current = null
        }
        pendingArgsRef.current = null
    }, [])

    const debouncedCallback = useCallback(
        (...args: Parameters<T>) => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current)
            }

            pendingArgsRef.current = args
            timeoutRef.current = setTimeout(() => {
                pendingArgsRef.current = null
                callbackRef.current(...args)
            }, delay)
        },
        [delay]
    ) as T & { flush: () => void; cancel: () => void }

    // 添加 flush 和 cancel 方法
    debouncedCallback.flush = flush
    debouncedCallback.cancel = cancel

    // 组件卸载时执行待处理的保存（而非取消）
    useEffect(() => {
        return () => {
            flush()
        }
    }, [flush])

    return debouncedCallback
}
