'use client'

import * as React from 'react'
import { useEffect, useState } from 'react'
import { Editor } from '@tiptap/react'
import {
    Trash2,
    Plus,
    Minus,
    RowsIcon,
    ColumnsIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface TableMenuProps {
    editor: Editor | null
    onVisibilityChange?: (visible: boolean) => void
}

/**
 * 表格操作浮动菜单
 * 当光标在表格中时显示，提供表格操作功能
 */
export function TableMenu({ editor, onVisibilityChange }: TableMenuProps) {
    const [isInTable, setIsInTable] = useState(false)

    useEffect(() => {
        if (!editor) {
            onVisibilityChange?.(false)
            return
        }

        const updateState = () => {
            const visible = editor.isActive('table') && editor.isFocused
            setIsInTable(visible)
            onVisibilityChange?.(visible)
        }

        updateState()
        editor.on('selectionUpdate', updateState)
        editor.on('transaction', updateState)
        editor.on('focus', updateState)
        editor.on('blur', updateState)

        return () => {
            editor.off('selectionUpdate', updateState)
            editor.off('transaction', updateState)
            editor.off('focus', updateState)
            editor.off('blur', updateState)
            onVisibilityChange?.(false)
        }
    }, [editor, onVisibilityChange])

    if (!editor || !isInTable) return null

    return (
        <div
            className={cn(
                'absolute bottom-3 left-1/2 -translate-x-1/2 z-20',
                'flex items-center gap-0.5 p-1.5',
                'rounded-xl border border-border/50',
                'bg-popover/95 backdrop-blur-sm shadow-lg',
                'animate-in fade-in slide-in-from-bottom-2 duration-200',
            )}
            onMouseDown={(event) => {
                // 保持编辑器焦点，避免点击菜单按钮时先触发 blur 导致菜单消失
                event.preventDefault()
            }}
        >
            {/* 添加行 */}
            <button
                onClick={() => editor.chain().focus().addRowAfter().run()}
                className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs',
                    'hover:bg-muted transition-colors',
                    'text-muted-foreground hover:text-foreground'
                )}
                title="添加行"
            >
                <RowsIcon className="h-3.5 w-3.5" />
                <Plus className="h-3 w-3" />
            </button>

            {/* 删除行 */}
            <button
                onClick={() => editor.chain().focus().deleteRow().run()}
                className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs',
                    'hover:bg-muted transition-colors',
                    'text-muted-foreground hover:text-foreground'
                )}
                title="删除行"
            >
                <RowsIcon className="h-3.5 w-3.5" />
                <Minus className="h-3 w-3" />
            </button>

            <div className="w-px h-5 bg-border mx-1" />

            {/* 添加列 */}
            <button
                onClick={() => editor.chain().focus().addColumnAfter().run()}
                className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs',
                    'hover:bg-muted transition-colors',
                    'text-muted-foreground hover:text-foreground'
                )}
                title="添加列"
            >
                <ColumnsIcon className="h-3.5 w-3.5" />
                <Plus className="h-3 w-3" />
            </button>

            {/* 删除列 */}
            <button
                onClick={() => editor.chain().focus().deleteColumn().run()}
                className={cn(
                    'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs',
                    'hover:bg-muted transition-colors',
                    'text-muted-foreground hover:text-foreground'
                )}
                title="删除列"
            >
                <ColumnsIcon className="h-3.5 w-3.5" />
                <Minus className="h-3 w-3" />
            </button>

            <div className="w-px h-5 bg-border mx-1" />

            {/* 删除表格 */}
            <button
                onClick={() => editor.chain().focus().deleteTable().run()}
                className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium',
                    'bg-red-50 dark:bg-red-900/20',
                    'hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors',
                    'text-red-600 dark:text-red-400'
                )}
                title="删除表格"
            >
                <Trash2 className="h-3.5 w-3.5" />
                <span>删除表格</span>
            </button>
        </div>
    )
}
