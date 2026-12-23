'use client'

import * as React from 'react'

export interface UseDeleteConfirmOptions {
    /** 执行删除的回调 */
    onConfirm: () => Promise<void>
    /** 延迟显示确认框的时间（毫秒），用于等待菜单关闭 */
    delay?: number
}

export interface UseDeleteConfirmReturn {
    /** 是否显示删除确认 */
    showConfirm: boolean
    /** 设置是否显示删除确认 */
    setShowConfirm: (show: boolean) => void
    /** 是否正在删除 */
    isDeleting: boolean
    /** 触发删除（显示确认框） */
    triggerDelete: () => void
    /** 确认删除 */
    confirmDelete: () => Promise<void>
    /** 取消删除 */
    cancelDelete: () => void
}

/**
 * 删除确认 Hook
 * 提供删除确认对话框的状态管理
 * 
 * @example
 * ```tsx
 * const deleteConfirm = useDeleteConfirm({
 *   onConfirm: async () => {
 *     await deleteItem(item.id)
 *   }
 * })
 * 
 * // 在右键菜单中
 * <MenuItem onClick={deleteConfirm.triggerDelete}>删除</MenuItem>
 * 
 * // 确认对话框
 * <Popover open={deleteConfirm.showConfirm} onOpenChange={deleteConfirm.setShowConfirm}>
 *   <Button onClick={deleteConfirm.cancelDelete}>取消</Button>
 *   <Button onClick={deleteConfirm.confirmDelete} disabled={deleteConfirm.isDeleting}>
 *     {deleteConfirm.isDeleting ? '删除中...' : '删除'}
 *   </Button>
 * </Popover>
 * ```
 */
export function useDeleteConfirm({
    onConfirm,
    delay = 100,
}: UseDeleteConfirmOptions): UseDeleteConfirmReturn {
    const [showConfirm, setShowConfirm] = React.useState(false)
    const [isDeleting, setIsDeleting] = React.useState(false)

    const triggerDelete = React.useCallback(() => {
        // 使用 setTimeout 延迟显示确认框，等待菜单完全关闭
        // 避免菜单关闭时的焦点变化导致 Popover 立即关闭
        setTimeout(() => {
            setShowConfirm(true)
        }, delay)
    }, [delay])

    const confirmDelete = React.useCallback(async () => {
        setIsDeleting(true)
        try {
            await onConfirm()
        } finally {
            setIsDeleting(false)
            setShowConfirm(false)
        }
    }, [onConfirm])

    const cancelDelete = React.useCallback(() => {
        setShowConfirm(false)
    }, [])

    return {
        showConfirm,
        setShowConfirm,
        isDeleting,
        triggerDelete,
        confirmDelete,
        cancelDelete,
    }
}
