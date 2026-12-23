'use client'

import * as React from 'react'

export interface UseInlineRenameOptions {
    /** 初始值 */
    initialValue: string
    /** 确认重命名的回调 */
    onConfirm: (newName: string) => Promise<void>
    /** 可选的取消回调 */
    onCancel?: () => void
}

export interface UseInlineRenameReturn {
    /** 是否处于重命名状态 */
    isRenaming: boolean
    /** 当前输入值 */
    renameValue: string
    /** 更新输入值 */
    setRenameValue: (value: string) => void
    /** 输入框 ref */
    inputRef: React.RefObject<HTMLInputElement | null>
    /** 开始重命名 */
    startRename: () => void
    /** 确认重命名 */
    confirmRename: () => Promise<void>
    /** 取消重命名 */
    cancelRename: () => void
    /** 键盘事件处理器 */
    handleKeyDown: (e: React.KeyboardEvent) => void
    /** 失焦事件处理器 */
    handleBlur: () => void
}

/**
 * 内联重命名 Hook
 * 提供重命名状态管理、输入框焦点控制、确认/取消逻辑
 * 
 * @example
 * ```tsx
 * const rename = useInlineRename({
 *   initialValue: item.name,
 *   onConfirm: async (newName) => {
 *     await updateName(item.id, newName)
 *   }
 * })
 * 
 * // 在右键菜单中
 * <MenuItem onClick={rename.startRename}>重命名</MenuItem>
 * 
 * // 输入框
 * {rename.isRenaming && (
 *   <input
 *     ref={rename.inputRef}
 *     value={rename.renameValue}
 *     onChange={(e) => rename.setRenameValue(e.target.value)}
 *     onKeyDown={rename.handleKeyDown}
 *     onBlur={rename.handleBlur}
 *   />
 * )}
 * ```
 */
export function useInlineRename({
    initialValue,
    onConfirm,
    onCancel,
}: UseInlineRenameOptions): UseInlineRenameReturn {
    const [isRenaming, setIsRenaming] = React.useState(false)
    const [renameValue, setRenameValue] = React.useState('')
    const inputRef = React.useRef<HTMLInputElement>(null)

    // 开始重命名时自动聚焦并选中
    React.useEffect(() => {
        if (isRenaming && inputRef.current) {
            inputRef.current.focus()
            // 使用 setTimeout 确保 focus 后再 select
            setTimeout(() => {
                inputRef.current?.select()
            }, 0)
        }
    }, [isRenaming])

    const startRename = React.useCallback(() => {
        setRenameValue(initialValue)
        setIsRenaming(true)
    }, [initialValue])

    const confirmRename = React.useCallback(async () => {
        const newName = renameValue.trim()
        if (!newName || newName === initialValue) {
            setIsRenaming(false)
            setRenameValue('')
            return
        }
        try {
            await onConfirm(newName)
        } catch (error) {
            console.error('Rename failed:', error)
        }
        setIsRenaming(false)
        setRenameValue('')
    }, [renameValue, initialValue, onConfirm])

    const cancelRename = React.useCallback(() => {
        setIsRenaming(false)
        setRenameValue('')
        onCancel?.()
    }, [onCancel])

    const handleKeyDown = React.useCallback((e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            confirmRename()
        } else if (e.key === 'Escape') {
            cancelRename()
        }
    }, [confirmRename, cancelRename])

    const handleBlur = React.useCallback(() => {
        // 延迟处理以支持按钮点击
        setTimeout(() => {
            if (renameValue.trim() && renameValue.trim() !== initialValue) {
                confirmRename()
            } else {
                cancelRename()
            }
        }, 100)
    }, [renameValue, initialValue, confirmRename, cancelRename])

    return {
        isRenaming,
        renameValue,
        setRenameValue,
        inputRef,
        startRename,
        confirmRename,
        cancelRename,
        handleKeyDown,
        handleBlur,
    }
}
