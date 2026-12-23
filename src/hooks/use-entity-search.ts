/**
 * useEntitySearch Hook
 * 
 * 用于 @ Mention 系统的实体搜索
 * 支持防抖、缓存和多类型搜索
 */

import * as React from 'react'
import type { MentionEntity, MentionType } from '@/lib/ai/mentions'

interface UseEntitySearchOptions {
    /** 搜索的实体类型 */
    types?: MentionType[]
    /** 防抖延迟（毫秒） */
    debounceMs?: number
    /** 最大返回数量 */
    limit?: number
    /** 工作区 ID */
    workspaceId?: string
    /** 是否启用 */
    enabled?: boolean
}

interface UseEntitySearchReturn {
    /** 搜索结果 */
    results: MentionEntity[]
    /** 是否正在加载 */
    isLoading: boolean
    /** 错误信息 */
    error: string | null
    /** 执行搜索 */
    search: (query: string) => void
    /** 清空结果 */
    clear: () => void
}

export function useEntitySearch(options: UseEntitySearchOptions = {}): UseEntitySearchReturn {
    const {
        types = ['project', 'document', 'user', 'task', 'agent'],
        debounceMs = 200,
        limit = 10,
        workspaceId,
        enabled = true
    } = options

    const [results, setResults] = React.useState<MentionEntity[]>([])
    const [isLoading, setIsLoading] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)

    // 防抖定时器
    const debounceTimerRef = React.useRef<NodeJS.Timeout | null>(null)
    // 缓存
    const cacheRef = React.useRef<Map<string, MentionEntity[]>>(new Map())
    // AbortController 用于取消请求
    const abortControllerRef = React.useRef<AbortController | null>(null)

    // 稳定引用，避免无限循环
    const typesRef = React.useRef(types)
    const limitRef = React.useRef(limit)
    const workspaceIdRef = React.useRef(workspaceId)
    const debounceMsRef = React.useRef(debounceMs)

    // 更新 refs
    React.useEffect(() => {
        typesRef.current = types
        limitRef.current = limit
        workspaceIdRef.current = workspaceId
        debounceMsRef.current = debounceMs
    }, [types, limit, workspaceId, debounceMs])

    const search = React.useCallback(async (query: string) => {
        if (!enabled) return

        // 清除之前的防抖定时器
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current)
        }

        // 空查询时返回空结果
        if (!query.trim()) {
            setResults([])
            setIsLoading(false)
            return
        }

        // 使用 refs 获取最新值
        const currentTypes = typesRef.current
        const currentLimit = limitRef.current
        const currentWorkspaceId = workspaceIdRef.current
        const currentDebounceMs = debounceMsRef.current

        // 检查缓存
        const cacheKey = `${query}-${currentTypes.join(',')}-${currentWorkspaceId || ''}`
        const cached = cacheRef.current.get(cacheKey)
        if (cached) {
            setResults(cached)
            return
        }

        // 设置防抖
        debounceTimerRef.current = setTimeout(async () => {
            // 取消之前的请求
            if (abortControllerRef.current) {
                abortControllerRef.current.abort()
            }
            abortControllerRef.current = new AbortController()

            setIsLoading(true)
            setError(null)

            try {
                const params = new URLSearchParams({
                    q: query,
                    types: currentTypes.join(','),
                    limit: currentLimit.toString()
                })

                if (currentWorkspaceId) {
                    params.set('workspaceId', currentWorkspaceId)
                }

                const response = await fetch(`/api/mentions/search?${params}`, {
                    signal: abortControllerRef.current.signal
                })

                if (!response.ok) {
                    throw new Error('搜索失败')
                }

                const data = await response.json()

                if (data.success) {
                    setResults(data.results)
                    // 存入缓存
                    cacheRef.current.set(cacheKey, data.results)
                    // 限制缓存大小
                    if (cacheRef.current.size > 50) {
                        const firstKey = cacheRef.current.keys().next().value
                        if (firstKey) cacheRef.current.delete(firstKey)
                    }
                } else {
                    throw new Error(data.error || '搜索失败')
                }
            } catch (err) {
                if (err instanceof Error && err.name === 'AbortError') {
                    // 请求被取消，忽略
                    return
                }
                setError(err instanceof Error ? err.message : '搜索失败')
                setResults([])
            } finally {
                setIsLoading(false)
            }
        }, currentDebounceMs)
    }, [enabled]) // 只依赖 enabled，其他用 refs

    const clear = React.useCallback(() => {
        setResults([])
        setError(null)
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current)
        }
        if (abortControllerRef.current) {
            abortControllerRef.current.abort()
        }
    }, [])

    // 清理
    React.useEffect(() => {
        return () => {
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current)
            }
            if (abortControllerRef.current) {
                abortControllerRef.current.abort()
            }
        }
    }, [])

    return {
        results,
        isLoading,
        error,
        search,
        clear
    }
}

/**
 * 按类型分组搜索结果
 */
export function groupResultsByType(results: MentionEntity[]): Record<MentionType, MentionEntity[]> {
    return results.reduce((groups, entity) => {
        if (!groups[entity.type]) {
            groups[entity.type] = []
        }
        groups[entity.type].push(entity)
        return groups
    }, {} as Record<MentionType, MentionEntity[]>)
}
