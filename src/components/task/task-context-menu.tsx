'use client'

import * as React from 'react'
import { Check, Pencil, Sparkles, Trash2 } from 'lucide-react'
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu'

export interface TaskContextMenuProps {
    children: React.ReactNode
    taskId: string
    taskTitle: string
    isCompleted: boolean
    onToggleStatus: (taskId: string, currentStatus: string) => void
    onEdit?: (taskId: string) => void
    onDelete?: (taskId: string) => void
    onAskAI?: (prompt: string) => void
    /** 是否禁用右键菜单（例如拖拽时） */
    disabled?: boolean
}

/**
 * 任务右键菜单公共组件
 * 提供统一的右键菜单功能：编辑、标记完成/未完成、AI拆解、删除
 */
export function TaskContextMenu({
    children,
    taskId,
    taskTitle,
    isCompleted,
    onToggleStatus,
    onEdit,
    onDelete,
    onAskAI,
    disabled = false,
}: TaskContextMenuProps) {
    if (disabled) {
        return <>{children}</>
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                {children}
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                {/* 编辑操作 */}
                {onEdit && (
                    <ContextMenuItem onClick={() => onEdit(taskId)}>
                        <Pencil className="mr-2 h-4 w-4" />
                        编辑任务
                    </ContextMenuItem>
                )}

                {/* 状态操作 */}
                <ContextMenuItem onClick={() => onToggleStatus(taskId, isCompleted ? 'DONE' : 'TODO')}>
                    <Check className="mr-2 h-4 w-4" />
                    {isCompleted ? '标记为未完成' : '标记为完成'}
                </ContextMenuItem>

                {onAskAI && (
                    <>
                        <ContextMenuSeparator />

                        {/* AI 操作 */}
                        <ContextMenuItem
                            onClick={() => onAskAI(`帮我把任务"${taskTitle}"拆解成可执行的子任务`)}
                            className="text-violet-600"
                        >
                            <Sparkles className="mr-2 h-4 w-4" />
                            让 AI 拆解此任务
                        </ContextMenuItem>
                        <ContextMenuItem
                            onClick={() => onAskAI(`关于任务"${taskTitle}"，有什么建议？`)}
                            className="text-violet-600"
                        >
                            <Sparkles className="mr-2 h-4 w-4" />
                            询问 AI 建议
                        </ContextMenuItem>
                    </>
                )}

                {onDelete && (
                    <>
                        <ContextMenuSeparator />

                        {/* 危险操作 */}
                        <ContextMenuItem
                            onClick={() => onDelete(taskId)}
                            className="text-destructive focus:text-destructive"
                        >
                            <Trash2 className="mr-2 h-4 w-4" />
                            删除任务
                        </ContextMenuItem>
                    </>
                )}
            </ContextMenuContent>
        </ContextMenu>
    )
}
