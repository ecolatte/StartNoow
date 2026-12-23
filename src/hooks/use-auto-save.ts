'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useDebounce } from './use-debounce'

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'

interface UseAutoSaveOptions<T> {
    /** 需要保存的数据 */
    data: T
    /** 保存函数 */
    onSave: (data: T) => Promise<void>
    /** 防抖延迟（毫秒），默认 1000ms */
    delay?: number
    /** 是否启用自动保存，默认 true */
    enabled?: boolean
}

interface UseAutoSaveReturn {
    /** 当前保存状态 */
    status: SaveStatus
    /** 手动触发保存 */
    save: () => Promise<void>
    /** 标记为已修改 */
    markDirty: () => void
    /** 上次保存时间 */
    lastSavedAt: Date | null
}

/**
 * 自动保存 Hook
 */
export function useAutoSave<T>({
    data,
    onSave,
    delay = 1000,
    enabled = true,
}: UseAutoSaveOptions<T>): UseAutoSaveReturn {
    const [status, setStatus] = useState<SaveStatus>('saved')
    const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
    const [isDirty, setIsDirty] = useState(false)

    // 使用 ref 保存最新的数据，避免闭包问题
    const dataRef = useRef(data)
    const onSaveRef = useRef(onSave)
    const isSavingRef = useRef(false)

    // 更新 refs
    useEffect(() => {
        dataRef.current = data
    }, [data])

    useEffect(() => {
        onSaveRef.current = onSave
    }, [onSave])

    // 防抖后的数据
    const debouncedData = useDebounce(data, delay)

    // 执行保存
    const performSave = useCallback(async () => {
        if (isSavingRef.current) return

        isSavingRef.current = true
        setStatus('saving')

        try {
            await onSaveRef.current(dataRef.current)
            setStatus('saved')
            setLastSavedAt(new Date())
            setIsDirty(false)
        } catch (error) {
            console.error('Auto save error:', error)
            setStatus('error')
        } finally {
            isSavingRef.current = false
        }
    }, [])

    // 手动保存
    const save = useCallback(async () => {
        await performSave()
    }, [performSave])

    // 标记为已修改
    const markDirty = useCallback(() => {
        setIsDirty(true)
        setStatus('unsaved')
    }, [])

    // 监听数据变化，自动保存
    useEffect(() => {
        if (!enabled || !isDirty) return

        performSave()
    }, [debouncedData, enabled, isDirty, performSave])

    return {
        status,
        save,
        markDirty,
        lastSavedAt,
    }
}
