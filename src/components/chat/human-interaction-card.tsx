'use client'

import * as React from 'react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { AlertTriangle, CheckCircle, Send, X } from 'lucide-react'
import { TaskCreatedCard } from './task-created-card'

type ConfirmationSubject = {
    kind: 'task'
    task: {
        taskId?: string | null
        title: string
        projectId?: string | null
        startTime?: string | Date | null
        endTime?: string | Date | null
        dueDate?: string | Date | null
        assigneeName?: string | null
        assigneeNames?: string[] | null
        projectName?: string | null
        projectColor?: string | null
    }
}

export interface HumanInteractionCardProps {
    toolCallId: string
    type: 'text' | 'confirmation' | 'choice'
    question: string
    options?: string[]
    riskLevel?: 'low' | 'high'
    context?: string
    onSubmit: (toolCallId: string, result: string) => void
    disabled?: boolean
    /** 自定义确认按钮文字，默认为"确认" */
    confirmLabel?: string
    /** 自定义取消按钮文字，默认为"取消" */
    cancelLabel?: string
    /** 需要用户确认的业务对象 */
    subject?: ConfirmationSubject
}

export function HumanInteractionCard({
    toolCallId,
    type,
    question,
    options = [],
    riskLevel = 'low',
    context,
    onSubmit,
    disabled = false,
    confirmLabel = '确认',
    cancelLabel = '取消',
    subject,
}: HumanInteractionCardProps) {
    const [textInput, setTextInput] = useState('')
    const [submitted, setSubmitted] = useState(false)
    const [selectedValue, setSelectedValue] = useState<string | null>(null)

    const isHighRisk = riskLevel === 'high'

    const handleSubmit = (value: string) => {
        if (disabled || submitted) return
        setSubmitted(true)
        setSelectedValue(value)
        onSubmit(toolCallId, value)
    }

    const handleTextSubmit = () => {
        if (!textInput.trim()) return
        handleSubmit(textInput.trim())
    }

    // 已提交状态
    if (submitted) {
        const isConfirmed = selectedValue === 'confirmed'
        const isCancelled = selectedValue === 'cancelled'

        return (
            <div className="my-1 px-1">
                <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
                    {isConfirmed ? (
                        <span>已确认</span>
                    ) : isCancelled ? (
                        <span>已取消</span>
                    ) : (
                        <>
                            <span>已回复: </span>
                            <span className="font-medium text-foreground">{selectedValue}</span>
                        </>
                    )}
                </div>
            </div>
        )
    }

    return (
        <div
            className={cn(
                'rounded-lg transition-all',
                isHighRisk
                    ? 'bg-red-500/5'
                    : 'bg-primary/5'
            )}
        >
            {/* Content */}
            <div className="p-3 space-y-2">
                <div className="flex items-start gap-3">
                    {isHighRisk && (
                        <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-2 flex-1">
                        {/* Question */}
                        <p className="text-sm leading-normal">
                            {question.split(/(\*\*.*?\*\*)/g).map((part, index) =>
                                part.startsWith('**') && part.endsWith('**') ? (
                                    <span key={index} className="font-bold">{part.slice(2, -2)}</span>
                                ) : (
                                    part
                                )
                            )}
                        </p>

                        {/* Subject */}
                        {type === 'confirmation' && subject?.kind === 'task' && (
                            <TaskCreatedCard
                                taskId={subject.task.taskId}
                                title={subject.task.title}
                                projectId={subject.task.projectId}
                                startTime={subject.task.startTime}
                                endTime={subject.task.endTime}
                                dueDate={subject.task.dueDate}
                                assigneeName={subject.task.assigneeName}
                                assigneeNames={subject.task.assigneeNames}
                                projectName={subject.task.projectName}
                                projectColor={subject.task.projectColor}
                                className="bg-background/70"
                                interactive={false}
                            />
                        )}

                        {/* Context */}
                        {context && !subject && (
                            <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                                {context}
                            </p>
                        )}
                    </div>
                </div>

                {/* Input variants */}
                {type === 'confirmation' && (
                    <div className="flex items-center gap-2 pt-1">
                        <Button
                            size="sm"
                            variant={isHighRisk ? 'destructive' : 'default'}
                            onClick={() => handleSubmit('confirmed')}
                            disabled={disabled}
                            className="flex-1 h-8"
                        >
                            <CheckCircle className="w-3.5 h-3.5 mr-1.5" />
                            {confirmLabel}
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleSubmit('cancelled')}
                            disabled={disabled}
                            className="flex-1 h-8 bg-background/50 hover:bg-background/80"
                        >
                            <X className="w-3.5 h-3.5 mr-1.5" />
                            {cancelLabel}
                        </Button>
                    </div>
                )}

                {type === 'choice' && options.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                        {options.map((option, index) => (
                            <Button
                                key={index}
                                size="sm"
                                variant="outline"
                                onClick={() => handleSubmit(option)}
                                disabled={disabled}
                                className="hover:bg-primary hover:text-primary-foreground h-8"
                            >
                                {option}
                            </Button>
                        ))}
                    </div>
                )}

                {type === 'text' && (
                    <div className="flex items-center gap-2 pt-1">
                        <Input
                            value={textInput}
                            onChange={(e) => setTextInput(e.target.value)}
                            placeholder="输入您的回复..."
                            disabled={disabled}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault()
                                    handleTextSubmit()
                                }
                            }}
                            className="flex-1 h-8"
                        />
                        <Button
                            size="sm"
                            onClick={handleTextSubmit}
                            disabled={disabled || !textInput.trim()}
                            className="h-8"
                        >
                            <Send className="w-4 h-4" />
                        </Button>
                    </div>
                )}
            </div>
        </div>
    )
}
