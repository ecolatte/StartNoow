'use client'

import * as React from 'react'
import { Plus, Check, X, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShortcutKeycap } from '@/components/ui/shortcut-keycap'
import { PrioritySelector } from './priority-selector'
import { StatusSelector } from './status-selector'
import { AssigneeSelector, type Member } from './assignee-selector'
import type { TaskStatus, TaskPriority } from '@prisma/client'

interface InlineTaskCreatorProps {
    onSubmit: (data: {
        title: string
        status: TaskStatus
        priority: TaskPriority
        assigneeId: string | null
    }) => Promise<void>
    members?: Member[]
    defaultStatus?: TaskStatus
    placeholder?: string
    className?: string
    currentUserId?: string | null
}

export function InlineTaskCreator({
    onSubmit,
    members = [],
    defaultStatus = 'TODO',
    placeholder = '新建任务...',
    className,
    currentUserId,
}: InlineTaskCreatorProps) {
    const [isActive, setIsActive] = React.useState(false)
    const [title, setTitle] = React.useState('')
    const [status, setStatus] = React.useState<TaskStatus>(defaultStatus)
    const [priority, setPriority] = React.useState<TaskPriority>('NONE')
    const [assigneeId, setAssigneeId] = React.useState<string | null>(currentUserId ?? null)
    const [submitting, setSubmitting] = React.useState(false)
    const inputRef = React.useRef<HTMLInputElement>(null)
    const submittingRef = React.useRef(false)

    const reset = () => {
        setTitle('')
        setStatus(defaultStatus)
        setPriority('NONE')
        setAssigneeId(currentUserId ?? null)
        setIsActive(false)
    }

    const handleSubmit = async () => {
        if (!title.trim() || submittingRef.current) return

        submittingRef.current = true
        setSubmitting(true)
        try {
            await onSubmit({
                title: title.trim(),
                status,
                priority,
                assigneeId,
            })
            setTitle('')
            // 保持激活状态以便连续创建
            inputRef.current?.focus()
        } catch (error) {
            console.error('Create task failed:', error)
        } finally {
            submittingRef.current = false
            setSubmitting(false)
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSubmit()
        }
        if (e.key === 'Escape') {
            reset()
        }
    }

    // 快捷键 c 激活
    React.useEffect(() => {
        const handleGlobalKeyDown = (e: KeyboardEvent) => {
            // 忽略输入框内的按键
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return

            // 检查是否有对话框打开（Radix UI Dialog / AlertDialog 等）
            const hasOpenDialog = document.querySelector('[role="dialog"]')
            if (hasOpenDialog) return

            if (e.key === 'c' && !e.metaKey && !e.ctrlKey) {
                e.preventDefault()
                setIsActive(true)
                setTimeout(() => inputRef.current?.focus(), 0)
            }
        }

        document.addEventListener('keydown', handleGlobalKeyDown)
        return () => document.removeEventListener('keydown', handleGlobalKeyDown)
    }, [])

    if (!isActive) {
        return (
            <button
                onClick={() => {
                    setIsActive(true)
                    setTimeout(() => inputRef.current?.focus(), 0)
                }}
                className={cn(
                    'w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-muted-foreground',
                    'border border-dashed border-border rounded-lg',
                    'hover:border-primary/50 hover:text-foreground transition-colors',
                    className
                )}
            >
                <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4" />
                    <span>{placeholder}</span>
                </div>
                <ShortcutKeycap shortcut="C" />
            </button>
        )
    }

    return (
        <div className={cn(
            'border border-border rounded-lg bg-background shadow-sm',
            className
        )}>
            <div className="flex items-center gap-2 p-2">
                <Input
                    ref={inputRef}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="任务标题..."
                    className="flex-1 border-0 focus-visible:ring-0 h-8"
                    autoFocus
                />
            </div>

            {/* 属性行 */}
            <div className="flex items-center gap-1 px-2 pb-2 border-t pt-2">
                <StatusSelector value={status} onChange={setStatus} size="sm" />
                <PrioritySelector value={priority} onChange={setPriority} size="sm" />
                {members.length > 0 && (
                    <AssigneeSelector value={assigneeId} onChange={setAssigneeId} members={members} size="sm" />
                )}

                <div className="flex-1" />

                <Button
                    variant="ghost"
                    size="sm"
                    onClick={reset}
                    className="h-7 px-2"
                >
                    <X className="h-4 w-4" />
                </Button>
                <Button
                    size="sm"
                    onClick={handleSubmit}
                    disabled={!title.trim() || submitting}
                    className="h-7 px-3"
                >
                    {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <Check className="h-4 w-4" />
                    )}
                </Button>
            </div>
        </div>
    )
}
