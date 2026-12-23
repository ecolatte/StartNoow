'use client'

import * as React from 'react'
import { Calendar, X } from 'lucide-react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { Calendar as CalendarComponent } from '@/components/ui/calendar'
import { cn } from '@/lib/utils'
import { ProjectStatusSelector } from './project-status-selector'
import { LabelSelector } from '@/components/task/label-selector'
import { AssigneeSelector, type Member as TaskMember } from '@/components/task/assignee-selector'
import { MultiAssigneeSelector } from '@/components/task/multi-assignee-selector'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'

import type { ProjectStatus } from '@prisma/client'
import type { LabelData } from '@/lib/constants/label-constants'

export type Member = TaskMember

export interface ProjectPropertiesBarProps {
    // 状态
    status: ProjectStatus
    onStatusChange: (status: ProjectStatus) => void
    statusDisabled?: boolean
    // 负责人
    leadId?: string | null
    onLeadChange?: (id: string | null) => void
    // 成员
    memberIds?: string[]
    onMemberIdsChange?: (ids: string[]) => void
    members?: Member[]
    // 标签
    labelIds?: string[]
    onLabelIdsChange?: (ids: string[]) => void
    labels?: LabelData[]
    workspaceId?: string
    onLabelsChange?: () => void
    // 日期
    startDate?: Date
    onStartDateChange?: (date: Date | undefined) => void
    endDate?: Date
    onEndDateChange?: (date: Date | undefined) => void
    // 显示控制
    showStatus?: boolean
    showLead?: boolean
    showMembers?: boolean
    showLabels?: boolean
    showStartDate?: boolean
    showEndDate?: boolean
    // 样式
    className?: string
    size?: 'sm' | 'default'
}

export function ProjectPropertiesBar({
    status,
    onStatusChange,
    statusDisabled = false,
    leadId,
    onLeadChange,
    memberIds = [],
    onMemberIdsChange,
    members = [],
    labelIds = [],
    onLabelIdsChange,
    labels = [],
    workspaceId,
    onLabelsChange,
    startDate,
    onStartDateChange,
    endDate,
    onEndDateChange,
    showStatus = true,
    showLead = true,
    showMembers = true,
    showLabels = true,
    showStartDate = true,
    showEndDate = true,
    className,
    size = 'sm',
}: ProjectPropertiesBarProps) {
    return (
        <div className={cn("flex flex-wrap items-center gap-2", className)}>
            {/* 状态 */}
            {showStatus && (
                <ProjectStatusSelector
                    value={status}
                    onChange={onStatusChange}
                    size={size}
                    disabled={statusDisabled}
                />
            )}

            {/* 负责人 */}
            {showLead && onLeadChange && (
                <AssigneeSelector
                    value={leadId || null}
                    onChange={onLeadChange}
                    members={members}
                    size={size}
                    emptyLabel="负责人"
                    className="font-normal text-muted-foreground hover:text-foreground"
                />
            )}

            {/* 成员 */}
            {showMembers && onMemberIdsChange && (
                <MultiAssigneeSelector
                    value={memberIds}
                    onChange={onMemberIdsChange}
                    members={members}
                    size={size}
                    emptyLabel="成员"
                    className="font-normal text-muted-foreground hover:text-foreground"
                />
            )}

            {/* 标签 */}
            {showLabels && workspaceId && (
                <LabelSelector
                    value={labelIds}
                    onChange={onLabelIdsChange || (() => { })}
                    labels={labels}
                    workspaceId={workspaceId}
                    onLabelsChange={onLabelsChange}
                    size={size}
                />
            )}

            {/* 日期范围 */}
            {showStartDate && showEndDate && onStartDateChange && onEndDateChange ? (
                <DateTimeRangePicker
                    value={{ start: startDate ?? null, end: endDate ?? null }}
                    onChange={({ start, end }) => {
                        onStartDateChange(start ?? undefined)
                        onEndDateChange(end ?? undefined)
                    }}
                    showTime={false}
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
            ) : (
                <>
                    {/* 开始日期 */}
                    {showStartDate && onStartDateChange && (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    size={size}
                                    className={cn(
                                        "border-dashed gap-1.5 font-normal",
                                        size === 'sm' ? "h-7 text-xs" : "h-8 text-sm"
                                    )}
                                >
                                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                                    {startDate ? (
                                        <span>{format(startDate, "M/d", { locale: zhCN })}</span>
                                    ) : (
                                        <span className="text-muted-foreground">开始日期</span>
                                    )}
                                    {startDate && (
                                        <div
                                            role="button"
                                            className="ml-0.5 rounded-full hover:bg-muted p-0.5"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                onStartDateChange(undefined)
                                            }}
                                        >
                                            <X className="h-3 w-3" />
                                        </div>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <CalendarComponent
                                    selected={startDate}
                                    onSelect={onStartDateChange}
                                />
                            </PopoverContent>
                        </Popover>
                    )}

                    {/* 结束日期 */}
                    {showEndDate && onEndDateChange && (
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    size={size}
                                    className={cn(
                                        "border-dashed gap-1.5 font-normal",
                                        size === 'sm' ? "h-7 text-xs" : "h-8 text-sm"
                                    )}
                                >
                                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                                    {endDate ? (
                                        <span>{format(endDate, "M/d", { locale: zhCN })}</span>
                                    ) : (
                                        <span className="text-muted-foreground">结束日期</span>
                                    )}
                                    {endDate && (
                                        <div
                                            role="button"
                                            className="ml-0.5 rounded-full hover:bg-muted p-0.5"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                onEndDateChange(undefined)
                                            }}
                                        >
                                            <X className="h-3 w-3" />
                                        </div>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <CalendarComponent
                                    selected={endDate}
                                    onSelect={onEndDateChange}
                                />
                            </PopoverContent>
                        </Popover>
                    )}
                </>
            )}
        </div>
    )
}

export default ProjectPropertiesBar
