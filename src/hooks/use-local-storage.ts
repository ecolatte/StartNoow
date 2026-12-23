'use client'

import * as React from 'react'

/**
 * 持久化 Set 到 localStorage 的 Hook
 * 
 * @example
 * ```tsx
 * const [expandedFolders, setExpandedFolders] = useLocalStorageSet<string>(
 *   'sme_expanded_folders',
 *   new Set()
 * )
 * 
 * // 添加元素
 * setExpandedFolders(prev => {
 *   const next = new Set(prev)
 *   next.add('folder-id')
 *   return next
 * })
 * ```
 */
export function useLocalStorageSet<T>(
    key: string,
    initialValue: Set<T> = new Set()
): [Set<T>, React.Dispatch<React.SetStateAction<Set<T>>>] {
    // 初始化时从 localStorage 读取
    const [value, setValue] = React.useState<Set<T>>(() => {
        if (typeof window === 'undefined') return initialValue

        try {
            const stored = localStorage.getItem(key)
            if (stored) {
                const parsed = JSON.parse(stored)
                if (Array.isArray(parsed)) {
                    return new Set(parsed as T[])
                }
            }
        } catch (e) {
            console.error(`Failed to parse localStorage key "${key}":`, e)
        }
        return initialValue
    })

    // 值变化时保存到 localStorage
    React.useEffect(() => {
        try {
            localStorage.setItem(key, JSON.stringify(Array.from(value)))
        } catch (e) {
            console.error(`Failed to save to localStorage key "${key}":`, e)
        }
    }, [key, value])

    return [value, setValue]
}

/**
 * 持久化布尔值到 localStorage 的 Hook
 * 
 * @example
 * ```tsx
 * const [isExpanded, setIsExpanded] = useLocalStorageBoolean(
 *   'sme_expanded_projects',
 *   true // 默认展开
 * )
 * ```
 */
export function useLocalStorageBoolean(
    key: string,
    initialValue: boolean = false
): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
    const [value, setValue] = React.useState<boolean>(() => {
        if (typeof window === 'undefined') return initialValue

        try {
            const stored = localStorage.getItem(key)
            if (stored !== null) {
                return JSON.parse(stored) === true
            }
        } catch (e) {
            console.error(`Failed to parse localStorage key "${key}":`, e)
        }
        return initialValue
    })

    React.useEffect(() => {
        try {
            localStorage.setItem(key, JSON.stringify(value))
        } catch (e) {
            console.error(`Failed to save to localStorage key "${key}":`, e)
        }
    }, [key, value])

    return [value, setValue]
}

/**
 * 通用的 localStorage 持久化 Hook
 * 
 * @example
 * ```tsx
 * const [settings, setSettings] = useLocalStorage<Settings>(
 *   'user_settings',
 *   { theme: 'light', fontSize: 14 }
 * )
 * ```
 */
export function useLocalStorage<T>(
    key: string,
    initialValue: T
): [T, React.Dispatch<React.SetStateAction<T>>] {
    const [value, setValue] = React.useState<T>(() => {
        if (typeof window === 'undefined') return initialValue

        try {
            const stored = localStorage.getItem(key)
            if (stored !== null) {
                return JSON.parse(stored) as T
            }
        } catch (e) {
            console.error(`Failed to parse localStorage key "${key}":`, e)
        }
        return initialValue
    })

    React.useEffect(() => {
        try {
            localStorage.setItem(key, JSON.stringify(value))
        } catch (e) {
            console.error(`Failed to save to localStorage key "${key}":`, e)
        }
    }, [key, value])

    return [value, setValue]
}
