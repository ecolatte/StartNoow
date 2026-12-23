'use client'

import * as React from 'react'

export interface UseDropTargetOptions {
    /** 接受的数据类型 */
    acceptType?: string
    /** 放置完成时的回调 */
    onDrop: (data: string) => void | Promise<void>
}

export interface UseDropTargetReturn {
    /** 是否有元素悬浮在上方 */
    isDragOver: boolean
    /** 拖拽经过事件处理器 */
    handleDragOver: (e: React.DragEvent) => void
    /** 拖拽离开事件处理器 */
    handleDragLeave: (e: React.DragEvent) => void
    /** 放置事件处理器 */
    handleDrop: (e: React.DragEvent) => void
    /** 用于绑定到元素的 props */
    dropTargetProps: {
        onDragOver: (e: React.DragEvent) => void
        onDragLeave: (e: React.DragEvent) => void
        onDrop: (e: React.DragEvent) => void
    }
}

/**
 * 拖放目标 Hook
 * 管理拖放目标的悬浮状态和事件处理
 * 
 * @example
 * ```tsx
 * const dropTarget = useDropTarget({
 *   acceptType: 'application/x-doc-id',
 *   onDrop: async (docId) => {
 *     await moveDocToFolder(docId, folderId)
 *   }
 * })
 * 
 * <div 
 *   {...dropTarget.dropTargetProps}
 *   className={cn(dropTarget.isDragOver && "ring-2 ring-primary")}
 * >
 *   放置区域
 * </div>
 * ```
 */
export function useDropTarget({
    acceptType = 'application/x-doc-id',
    onDrop,
}: UseDropTargetOptions): UseDropTargetReturn {
    const [isDragOver, setIsDragOver] = React.useState(false)

    const handleDragOver = React.useCallback((e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (e.dataTransfer.types.includes(acceptType)) {
            setIsDragOver(true)
        }
    }, [acceptType])

    const handleDragLeave = React.useCallback((e: React.DragEvent) => {
        e.preventDefault()
        setIsDragOver(false)
    }, [])

    const handleDrop = React.useCallback(async (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setIsDragOver(false)

        const data = e.dataTransfer.getData(acceptType) || e.dataTransfer.getData('text/plain')
        if (data) {
            await onDrop(data)
        }
    }, [acceptType, onDrop])

    const dropTargetProps = React.useMemo(() => ({
        onDragOver: handleDragOver,
        onDragLeave: handleDragLeave,
        onDrop: handleDrop,
    }), [handleDragOver, handleDragLeave, handleDrop])

    return {
        isDragOver,
        handleDragOver,
        handleDragLeave,
        handleDrop,
        dropTargetProps,
    }
}
