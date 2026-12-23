'use client'

import * as React from 'react'
import { Bell } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import { PrioritySignal } from './priority-signal'
import { StatusToggle } from './status-toggle'
import { AssigneeSelector, type Member } from './assignee-selector'
import { MultiAssigneeSelector } from './multi-assignee-selector'
import { PhaseSelector, type PhaseData } from './phase-selector'

import type { TaskStatus, TaskPriority } from '@prisma/client'

export interface TaskPropertiesBarProps {
    // 状态
    status: TaskStatus
    onStatusChange: (status: TaskStatus) => void
    // 优先级
    priority: TaskPriority
    onPriorityChange: (priority: TaskPriority) => void
    // 指派人 - 支持单人或多人模式
    assigneeMode?: 'single' | 'multi'
    assigneeId?: string | null
    onAssigneeChange?: (id: string | null) => void
    assigneeIds?: string[]
    onAssigneeIdsChange?: (ids: string[]) => void
    members?: Member[]
    // 里程碑
    phaseId?: string | null
    onPhaseChange?: (id: string | null) => void
    phases?: PhaseData[]
    // 日期
    startDate?: Date
    onStartDateChange?: (date: Date | undefined) => void
    dueDate?: Date
    onDueDateChange?: (date: Date | undefined) => void
    // 提醒
    enableReminder?: boolean
    onEnableReminderChange?: (enabled: boolean) => void
    reminderMinutes?: string
    onReminderMinutesChange?: (minutes: string) => void
    // 显示控制
    showStatus?: boolean
    showPriority?: boolean
    showAssignee?: boolean
    showPhase?: boolean
    showStartDate?: boolean
    showDueDate?: boolean
    showReminder?: boolean
    // 子任务标识 - 子任务不显示里程碑选择器
    isSubtask?: boolean
    // 样式
    className?: string
    size?: 'sm' | 'default'
    portalContainer?: HTMLElement | null
}

export function TaskPropertiesBar({
    status,
    onStatusChange,
    priority,
    onPriorityChange,
    assigneeMode = 'multi',
    assigneeId,
    onAssigneeChange,
    assigneeIds = [],
    onAssigneeIdsChange,
    members = [],
    phaseId,
    onPhaseChange,
    phases = [],
    startDate,
    onStartDateChange,
    dueDate,
    onDueDateChange,
    enableReminder = false,
    onEnableReminderChange,
    reminderMinutes = '15',
    onReminderMinutesChange,
    showStatus = true,
    showPriority = true,
    showAssignee = true,
    showPhase = true,
    showStartDate = true,
    showDueDate = true,
    showReminder = true,
    isSubtask = false,
    className,
    size = 'sm',
    portalContainer,
}: TaskPropertiesBarProps) {
    return (
        <div className={cn("flex flex-wrap items-center gap-2", className)}>
            {/* 状态 */}
            {showStatus && (
                <StatusToggle status={status} onChange={onStatusChange} showLabel />
            )}

            {/* 优先级 */}
            {showPriority && (
                <PrioritySignal priority={priority} onChange={onPriorityChange} showLabel />
            )}

            {/* 指派人 */}
            {showAssignee && (
                assigneeMode === 'multi' ? (
                    <MultiAssigneeSelector
                        value={assigneeIds}
                        onChange={onAssigneeIdsChange || (() => {})}
                        members={members}
                        size={size}
                        portalContainer={portalContainer}
                    />
                ) : (
                    <AssigneeSelector
                        value={assigneeId || null}
                        onChange={onAssigneeChange || (() => {})}
                        members={members}
                        size={size}
                        portalContainer={portalContainer}
                    />
                )
            )}

            {/* 里程碑 - 子任务不显示里程碑选择器 */}
            {showPhase && phases.length > 0 && !isSubtask && (
                <PhaseSelector
                    value={phaseId || null}
                    onChange={onPhaseChange || (() => {})}
                    phases={phases}
                    size={size}
                />
            )}

            {/* 时间范围 */}
            {showStartDate && showDueDate && onStartDateChange && onDueDateChange && (
                <DateTimeRangePicker
                    value={{ start: startDate ?? null, end: dueDate ?? null }}
                    onChange={({ start, end }) => {
                        onStartDateChange(start ?? undefined)
                        onDueDateChange(end ?? undefined)
                    }}
                    showTime
                    requireEndAfterStart
                    minEndOffsetMs={60_000}
                    placeholder="日期"
                    startLabel="开始"
                    endLabel="结束"
                    buttonVariant="outline"
                    buttonSize={size}
                    buttonClassName={cn(
                        "border-dashed gap-1.5 font-normal",
                        size === 'sm' ? "h-7 text-xs" : "h-8 text-sm"
                    )}
                />
            )}

            {/* 提醒 */}
            {showReminder && onEnableReminderChange && onReminderMinutesChange && (
                <Popover>
                    <PopoverTrigger asChild>
                        <Button
                            variant="outline"
                            size={size}
                            className={cn(
                                "border-dashed gap-1.5 font-normal",
                                size === 'sm' ? "h-7 text-xs" : "h-8 text-sm",
                                enableReminder && "text-primary border-primary/50"
                            )}
                        >
                            <Bell className={cn("h-3.5 w-3.5", enableReminder && "fill-current")} />
                            {enableReminder ? `提前${reminderMinutes}分钟` : '提醒'}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56 p-3" align="start">
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <label className="text-sm font-medium">开启提醒</label>
                                <input
                                    type="checkbox"
                                    checked={enableReminder}
                                    onChange={(e) => onEnableReminderChange(e.target.checked)}
                                    className="h-4 w-4 rounded border-border"
                                    disabled={!startDate}
                                />
                            </div>
                            {enableReminder && (
                                <div className="space-y-2">
                                    <label className="text-xs text-muted-foreground">提前提醒时间</label>
                                    <select
                                        value={reminderMinutes}
                                        onChange={(e) => onReminderMinutesChange(e.target.value)}
                                        className="w-full bg-background border rounded px-2 py-1.5 text-sm"
                                        disabled={!startDate}
                                    >
                                        <option value="5">5分钟前</option>
                                        <option value="10">10分钟前</option>
                                        <option value="15">15分钟前</option>
                                        <option value="30">30分钟前</option>
                                        <option value="60">1小时前</option>
                                        <option value="1440">1天前</option>
                                    </select>
                                </div>
                            )}
                            {!startDate && (
                                <p className="text-xs text-muted-foreground">先设置开始时间才能开启提醒</p>
                            )}
                        </div>
                    </PopoverContent>
                </Popover>
            )}
        </div>
    )
}

export default TaskPropertiesBar
