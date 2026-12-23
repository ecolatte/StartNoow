'use client'

import * as React from 'react'
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    startOfYear,
    endOfYear,
    startOfDay,
    endOfDay,
    eachDayOfInterval,
    eachWeekOfInterval,
    eachMonthOfInterval,
    isToday,
    isSameMonth,
    isSameWeek,
    isSameYear,
    addMonths,
    addWeeks,
    addYears,
    subMonths,
    subWeeks,
    subYears,
    differenceInDays,
    isBefore,
    isAfter,
} from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { ChevronLeft, ChevronRight, Calendar, Circle, CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { formatTaskCode } from '@/lib/identifier'
import { findAssignedMember } from '@/lib/assignable-members'

type ViewMode = 'day' | 'week' | 'month' | 'year'

// 任务数据类型
export interface TimelineTask {
    id: string
    number?: number
    title: string
    status: string
    priority: TaskPriority
    startTime?: Date | string | null
    endTime?: Date | string | null
    dueDate?: Date | string | null
    assigneeId?: string | null
    assignedAiEmployeeId?: string | null
    assignee?: {
        id: string
        name: string | null
        email: string
        avatarUrl?: string | null
    } | null
    project?: {
        id: string
        name: string
        color: string | null
    } | null
}

// 里程碑数据类型
export interface ProjectPhase {
    id: string
    name: string
    startDate?: Date | string | null
    endDate?: Date | string | null
    tasks: TimelineTask[]
}

// 成员数据类型
export interface Member {
    id: string
    name: string | null
    email: string
    avatarUrl?: string | null
}

interface ProjectTaskTimelineViewProps {
    phases: ProjectPhase[]
    backlog: TimelineTask[]
    projectId: string
    workspaceId: string
    members: Member[]
    onTaskClick?: (task: TimelineTask) => void
}

const VIEW_MODE_CONFIG: Record<ViewMode, { label: string; shortLabel: string }> = {
    day: { label: '日', shortLabel: '日' },
    week: { label: '周', shortLabel: '周' },
    month: { label: '月', shortLabel: '月' },
    year: { label: '年', shortLabel: '年' },
}

// 状态颜色
const STATUS_COLORS: Record<string, string> = {
    TODO: '#6B7280',
    IN_PROGRESS: '#3B82F6',
    DONE: '#22C55E',
    BACKLOG: '#9CA3AF',
    ARCHIVED: '#EF4444',
    DELETED: '#EF4444',
}

export function ProjectTaskTimelineView({
    phases,
    backlog,
    projectId,
    workspaceId,
    members,
    onTaskClick,
}: ProjectTaskTimelineViewProps) {
    const [viewMode, setViewMode] = React.useState<ViewMode>('month')
    const [currentDate, setCurrentDate] = React.useState(new Date())
    const scrollContainerRef = React.useRef<HTMLDivElement>(null)
    const headerRef = React.useRef<HTMLDivElement>(null)

    // 同步滚动
    const handleScroll = React.useCallback(() => {
        if (scrollContainerRef.current && headerRef.current) {
            headerRef.current.scrollLeft = scrollContainerRef.current.scrollLeft
        }
    }, [])

    // 根据视图模式获取时间范围
    const getTimeRange = React.useCallback(() => {
        const today = currentDate
        switch (viewMode) {
            case 'day':
                return {
                    start: startOfMonth(today),
                    end: endOfMonth(today),
                }
            case 'week':
                return {
                    start: startOfWeek(subWeeks(today, 6), { locale: zhCN }),
                    end: endOfWeek(addWeeks(today, 6), { locale: zhCN }),
                }
            case 'month':
                return {
                    start: startOfYear(today),
                    end: endOfYear(today),
                }
            case 'year':
                return {
                    start: startOfYear(subYears(today, 2)),
                    end: endOfYear(addYears(today, 2)),
                }
        }
    }, [viewMode, currentDate])

    const timeRange = getTimeRange()

    // 生成时间刻度
    const getTimeUnits = React.useCallback(() => {
        switch (viewMode) {
            case 'day':
                return eachDayOfInterval({ start: timeRange.start, end: timeRange.end })
            case 'week':
                return eachWeekOfInterval({ start: timeRange.start, end: timeRange.end }, { locale: zhCN })
            case 'month':
                return eachMonthOfInterval({ start: timeRange.start, end: timeRange.end })
            case 'year':
                const years: Date[] = []
                let current = startOfYear(timeRange.start)
                while (isBefore(current, timeRange.end) || current.getTime() === timeRange.end.getTime()) {
                    years.push(current)
                    current = addYears(current, 1)
                }
                return years
        }
    }, [viewMode, timeRange])

    const timeUnits = getTimeUnits()
    const totalUnits = timeUnits.length

    // 格式化时间刻度标签
    const formatTimeLabel = (date: Date, index: number) => {
        switch (viewMode) {
            case 'day':
                const isFirstOfMonth = date.getDate() === 1
                if (isFirstOfMonth || index === 0) {
                    return format(date, 'M月d日', { locale: zhCN })
                }
                return format(date, 'd', { locale: zhCN })
            case 'week':
                const weekStart = startOfWeek(date, { locale: zhCN })
                return format(weekStart, 'M/d', { locale: zhCN })
            case 'month':
                return format(date, 'M月', { locale: zhCN })
            case 'year':
                return format(date, 'yyyy', { locale: zhCN })
        }
    }

    // 获取顶部分组标签
    const getGroupLabels = () => {
        switch (viewMode) {
            case 'day':
                const months: { label: string; span: number; start: number }[] = []
                let currentMonth = -1
                timeUnits.forEach((date, index) => {
                    const month = date.getMonth()
                    if (month !== currentMonth) {
                        months.push({
                            label: format(date, 'yyyy年M月', { locale: zhCN }),
                            span: 1,
                            start: index,
                        })
                        currentMonth = month
                    } else {
                        months[months.length - 1].span++
                    }
                })
                return months
            case 'week':
                const weekMonths: { label: string; span: number; start: number }[] = []
                let currentWeekMonth = -1
                timeUnits.forEach((date, index) => {
                    const month = date.getMonth()
                    if (month !== currentWeekMonth) {
                        weekMonths.push({
                            label: format(date, 'yyyy年M月', { locale: zhCN }),
                            span: 1,
                            start: index,
                        })
                        currentWeekMonth = month
                    } else {
                        weekMonths[weekMonths.length - 1].span++
                    }
                })
                return weekMonths
            case 'month':
                return [{
                    label: format(currentDate, 'yyyy年', { locale: zhCN }),
                    span: totalUnits,
                    start: 0,
                }]
            case 'year':
                return null
        }
    }

    const groupLabels = getGroupLabels()

    // 根据日期计算在时间轴上的位置
    const getPositionForDate = (date: Date) => {
        const totalMs = timeRange.end.getTime() - timeRange.start.getTime()
        const dateMs = date.getTime() - timeRange.start.getTime()
        return (dateMs / totalMs) * 100
    }

    // 获取今天的位置
    const getTodayPosition = () => {
        const today = new Date()
        if (isBefore(today, timeRange.start) || isAfter(today, timeRange.end)) {
            return null
        }
        return getPositionForDate(today)
    }

    const todayPosition = getTodayPosition()

    // 计算里程碑背景区域的位置和宽度
    const getPhaseBarStyle = (phase: ProjectPhase) => {
        if (!phase.startDate || !phase.endDate) return null

        const phaseStart = startOfDay(new Date(phase.startDate))
        const phaseEnd = endOfDay(new Date(phase.endDate))

        // 完全在时间范围外，不显示
        if (isAfter(phaseStart, timeRange.end) || isBefore(phaseEnd, timeRange.start)) {
            return null
        }

        // 裁剪到可见范围
        const barStart = isBefore(phaseStart, timeRange.start) ? timeRange.start : phaseStart
        const barEnd = isAfter(phaseEnd, timeRange.end) ? timeRange.end : phaseEnd

        const startPos = getPositionForDate(barStart)
        const endPos = getPositionForDate(barEnd)
        const width = endPos - startPos

        return {
            left: `${startPos}%`,
            width: `${Math.max(width, 1)}%`,
            extendsLeft: isBefore(phaseStart, timeRange.start),
            extendsRight: isAfter(phaseEnd, timeRange.end),
        }
    }

    // 计算任务条的位置和宽度
    const getTaskBarStyle = (task: TimelineTask) => {
        const taskStart = task.startTime ? new Date(task.startTime) : null
        let taskEnd: Date | null = null
        if (task.endTime) {
            taskEnd = new Date(task.endTime)
        } else if (task.dueDate) {
            taskEnd = endOfDay(new Date(task.dueDate))
        }

        if (!taskStart && !taskEnd) return null

        // 只有结束日期 (视为里程碑点)
        if (!taskStart && taskEnd) {
            if (isBefore(taskEnd, timeRange.start) || isAfter(taskEnd, timeRange.end)) {
                return null
            }
            const position = getPositionForDate(taskEnd)
            return { left: `${position}%`, width: '8px', isPoint: true }
        }

        // 只有开始日期
        if (taskStart && !taskEnd) {
            if (isAfter(taskStart, timeRange.end)) return null

            const barStart = isBefore(taskStart, timeRange.start) ? timeRange.start : taskStart
            const barEnd = timeRange.end
            const startPos = getPositionForDate(barStart)
            const endPos = getPositionForDate(barEnd)
            const width = endPos - startPos
            return {
                left: `${startPos}%`,
                width: `${Math.max(width, 1)}%`,
                isPoint: false,
                extendsLeft: isBefore(taskStart, timeRange.start),
                extendsRight: true,
            }
        }

        // 有开始和结束日期
        if (taskStart && taskEnd) {
            if (isAfter(taskStart, timeRange.end) || isBefore(taskEnd, timeRange.start)) {
                return null
            }

            const barStart = isBefore(taskStart, timeRange.start) ? timeRange.start : taskStart
            const barEnd = isAfter(taskEnd, timeRange.end) ? timeRange.end : taskEnd

            const startPos = getPositionForDate(barStart)
            const endPos = getPositionForDate(barEnd)
            const width = endPos - startPos

            return {
                left: `${startPos}%`,
                width: `${Math.max(width, 0.5)}%`,
                isPoint: false,
                extendsLeft: isBefore(taskStart, timeRange.start),
                extendsRight: isAfter(taskEnd, timeRange.end),
            }
        }

        return null
    }

    // 获取任务颜色
    const getTaskColor = (task: TimelineTask) => {
        if (task.status === 'DONE') {
            return '#22C55E'
        }
        let endDate = task.endTime ? new Date(task.endTime) : null
        if (!endDate && task.dueDate) {
            endDate = new Date(task.dueDate)
            endDate.setHours(23, 59, 59, 999)
        }

        if (endDate && endDate < new Date() && task.status !== 'DONE' && task.status !== 'ARCHIVED') {
            return '#EF4444'
        }
        return task.project?.color || '#3B82F6'
    }

    // 导航函数
    const navigatePrev = () => {
        switch (viewMode) {
            case 'day':
                setCurrentDate(subMonths(currentDate, 1))
                break
            case 'week':
                setCurrentDate(subWeeks(currentDate, 4))
                break
            case 'month':
                setCurrentDate(subYears(currentDate, 1))
                break
            case 'year':
                setCurrentDate(subYears(currentDate, 5))
                break
        }
    }

    const navigateNext = () => {
        switch (viewMode) {
            case 'day':
                setCurrentDate(addMonths(currentDate, 1))
                break
            case 'week':
                setCurrentDate(addWeeks(currentDate, 4))
                break
            case 'month':
                setCurrentDate(addYears(currentDate, 1))
                break
            case 'year':
                setCurrentDate(addYears(currentDate, 5))
                break
        }
    }

    const navigateToToday = () => {
        setCurrentDate(new Date())
    }

    // 获取当前显示的时间范围标题
    const getNavigationTitle = () => {
        switch (viewMode) {
            case 'day':
                return format(currentDate, 'yyyy年 M月', { locale: zhCN })
            case 'week':
                return format(currentDate, 'yyyy年', { locale: zhCN })
            case 'month':
                return format(currentDate, 'yyyy年', { locale: zhCN })
            case 'year':
                const startYear = currentDate.getFullYear() - 2
                const endYear = currentDate.getFullYear() + 2
                return `${startYear} - ${endYear}`
        }
    }

    // 判断时间单元是否是今天/本周/本月/本年
    const isCurrentUnit = (date: Date) => {
        const today = new Date()
        switch (viewMode) {
            case 'day':
                return isToday(date)
            case 'week':
                return isSameWeek(date, today, { locale: zhCN })
            case 'month':
                return isSameMonth(date, today)
            case 'year':
                return isSameYear(date, today)
        }
    }

    // 判断是否是周末
    const isWeekend = (date: Date) => {
        if (viewMode !== 'day') return false
        const day = date.getDay()
        return day === 0 || day === 6
    }

    // 获取单元格宽度
    const getUnitWidth = () => {
        switch (viewMode) {
            case 'day':
                return 'min-w-[28px]'
            case 'week':
                return 'min-w-[60px]'
            case 'month':
                return 'min-w-[120px]'
            case 'year':
                return 'min-w-[100px]'
        }
    }

    const getUnitPixelWidth = () => {
        switch (viewMode) {
            case 'day': return 28
            case 'week': return 60
            case 'month': return 120
            case 'year': return 100
        }
    }

    const unitWidth = getUnitWidth()
    const totalWidth = totalUnits * getUnitPixelWidth()

    // 月视图中获取每个月内的日期刻度
    const getMonthDayTicks = (monthDate: Date) => {
        const monthEnd = endOfMonth(monthDate)
        const daysInMonth = monthEnd.getDate()
        const ticks = [1, 8, 15, 22]
        if (daysInMonth >= 29) ticks.push(29)

        return ticks.map(day => ({
            day,
            position: ((day - 1) / daysInMonth) * 100
        }))
    }

    return (
        <TooltipProvider>
            <div className="h-full flex flex-col">
                {/* 顶部导航栏 */}
                <div className="flex items-center justify-between px-4 py-2 border-b">
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={navigatePrev}
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <h3 className="text-sm font-medium min-w-[100px] text-center">
                            {getNavigationTitle()}
                        </h3>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={navigateNext}
                        >
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-6 text-xs ml-2"
                            onClick={navigateToToday}
                        >
                            今天
                        </Button>
                    </div>

                    {/* 视图模式切换 */}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm" className="h-7 gap-1.5">
                                <Calendar className="h-3.5 w-3.5" />
                                <span className="text-xs">{VIEW_MODE_CONFIG[viewMode].label}</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {(Object.keys(VIEW_MODE_CONFIG) as ViewMode[]).map((mode) => (
                                <DropdownMenuItem
                                    key={mode}
                                    onClick={() => setViewMode(mode)}
                                    className={cn(viewMode === mode && 'bg-accent')}
                                >
                                    {VIEW_MODE_CONFIG[mode].label}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                {/* 时间轴头部 */}
                <div className="flex border-b bg-muted/30">
                    <div className="w-64 shrink-0 px-3 py-2 border-r text-xs font-medium text-muted-foreground bg-background z-20">
                        阶段 / 任务
                    </div>
                    <div className="flex-1 overflow-hidden" ref={headerRef}>
                        <div className="flex flex-col" style={{ width: totalWidth, minWidth: '100%' }}>
                            {/* 分组标签行 */}
                            {groupLabels && (
                                <div className="flex border-b border-border/30">
                                    {groupLabels.map((group, index) => (
                                        <div
                                            key={index}
                                            className={cn(
                                                "text-center py-1 text-[10px] font-medium text-muted-foreground border-r border-border/30",
                                                unitWidth
                                            )}
                                            style={{ flex: group.span }}
                                        >
                                            {group.label}
                                        </div>
                                    ))}
                                </div>
                            )}
                            {/* 时间刻度行 */}
                            <div className="flex">
                                {timeUnits.map((date, index) => {
                                    const isCurrent = isCurrentUnit(date)
                                    const weekend = isWeekend(date)
                                    const monthDayTicks = viewMode === 'month' ? getMonthDayTicks(date) : null
                                    return (
                                        <div
                                            key={index}
                                            className={cn(
                                                "flex-1 text-center border-r border-border/30 relative",
                                                viewMode === 'month' ? 'py-1 pb-4' : 'py-1',
                                                unitWidth,
                                                weekend && "bg-muted/50",
                                                isCurrent && "bg-primary/10"
                                            )}
                                        >
                                            <div className={cn(
                                                "text-[10px] text-muted-foreground",
                                                isCurrent && "text-primary font-medium"
                                            )}>
                                                {formatTimeLabel(date, index)}
                                            </div>
                                            {monthDayTicks && (
                                                <div className="absolute bottom-1 left-0 right-0 h-3 flex">
                                                    {monthDayTicks.map((tick, tickIndex) => (
                                                        <div
                                                            key={tickIndex}
                                                            className="absolute bottom-0 flex flex-col items-center"
                                                            style={{ left: `${tick.position}%` }}
                                                        >
                                                            <div className="w-px h-1.5 bg-border/40 mb-0.5" />
                                                            <span className="text-[8px] text-muted-foreground/70 -translate-x-1/2">
                                                                {tick.day}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 里程碑和任务区域 */}
                <div
                    className="flex-1 overflow-auto"
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                >
                    {phases.length === 0 && backlog.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                            暂无阶段和任务
                        </div>
                    ) : (
                        <>
                            {/* 渲染里程碑 */}
                            {phases.map(phase => {
                                const phaseBarStyle = getPhaseBarStyle(phase)
                                const tasksWithDates = phase.tasks.filter(t => t.startTime || t.dueDate || t.endTime)

                                return (
                                    <div key={phase.id} className="border-b">
                                        {/* 里程碑标题栏 */}
                                        <div className="flex">
                                            <div
                                                className="w-64 shrink-0 px-3 py-2 border-r flex items-center gap-2 sticky left-0 z-10 bg-muted/50"
                                            >
                                                <span className="text-sm font-medium truncate flex-1">
                                                    {phase.name}
                                                </span>
                                                <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                                                    {phase.tasks.length}
                                                </Badge>
                                            </div>

                                            {/* 里程碑时间线区域 */}
                                            <div className="relative h-10" style={{ width: totalWidth, minWidth: '100%' }}>
                                                {/* 日期网格背景 */}
                                                <div className="absolute inset-0 flex">
                                                    {timeUnits.map((date, index) => {
                                                        const isCurrent = isCurrentUnit(date)
                                                        const weekend = isWeekend(date)
                                                        const monthDayTicks = viewMode === 'month' ? getMonthDayTicks(date) : null
                                                        return (
                                                            <div
                                                                key={index}
                                                                className={cn(
                                                                    "flex-1 border-r border-border/30 relative",
                                                                    unitWidth,
                                                                    weekend && "bg-muted/30",
                                                                    isCurrent && "bg-primary/5"
                                                                )}
                                                            >
                                                                {monthDayTicks && monthDayTicks.slice(1).map((tick, tickIndex) => (
                                                                    <div
                                                                        key={tickIndex}
                                                                        className="absolute top-0 bottom-0 w-px bg-border/20"
                                                                        style={{ left: `${tick.position}%` }}
                                                                    />
                                                                ))}
                                                            </div>
                                                        )
                                                    })}
                                                </div>

                                                {/* 今天的指示线 */}
                                                {todayPosition !== null && (
                                                    <div
                                                        className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                                                        style={{ left: `${todayPosition}%` }}
                                                    />
                                                )}

                                                {/* 里程碑背景区域 */}
                                                {phaseBarStyle && (
                                                    <div
                                                        className={cn(
                                                            "absolute top-0 bottom-0 bg-muted/20 border-l-2 border-r-2 border-dashed border-muted-foreground/30",
                                                            phaseBarStyle.extendsLeft && "border-l-0",
                                                            phaseBarStyle.extendsRight && "border-r-0"
                                                        )}
                                                        style={{
                                                            left: phaseBarStyle.left,
                                                            width: phaseBarStyle.width,
                                                        }}
                                                    />
                                                )}
                                            </div>
                                        </div>

                                        {/* 里程碑内的任务 */}
                                        {tasksWithDates.length > 0 && tasksWithDates.map(task => {
                                            const barStyle = getTaskBarStyle(task)
                                            const taskColor = getTaskColor(task)
                                            const startDate = task.startTime ? new Date(task.startTime) : null
                                            const endDate = task.endTime
                                                ? new Date(task.endTime)
                                                : (task.dueDate ? new Date(task.dueDate) : null)

                                            const formatDate = (d: Date) => {
                                                return format(d, 'yyyy/M/d HH:mm', { locale: zhCN })
                                            }
                                            const taskAssignee = findAssignedMember(members, task) ?? task.assignee

                                            return (
                                                <div
                                                    key={task.id}
                                                    className="flex border-t hover:bg-muted/30 cursor-pointer group"
                                                    onClick={() => onTaskClick?.(task)}
                                                >
                                                    {/* 任务信息 */}
                                                    <div className="w-64 shrink-0 px-3 py-2 border-r flex items-center gap-2 sticky left-0 z-10 bg-background group-hover:bg-muted/30 transition-colors pl-10">
                                                        <div className="shrink-0">
                                                            {task.status === 'DONE' ? (
                                                                <CheckCircle2 className="w-4 h-4 text-green-500" />
                                                            ) : (
                                                                <Circle className="w-4 h-4" style={{ color: STATUS_COLORS[task.status] }} />
                                                            )}
                                                        </div>
                                                        <span className="text-sm truncate flex-1">{task.title}</span>
                                                        {taskAssignee && (
                                                            <Avatar className="h-5 w-5 shrink-0">
                                                                <AvatarImage src={taskAssignee.avatarUrl || undefined} />
                                                                <AvatarFallback className="text-[10px]">
                                                                    {(taskAssignee.name || '?').slice(0, 1).toUpperCase()}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                        )}
                                                    </div>

                                                    {/* 时间线区域 */}
                                                    <div className="relative h-10" style={{ width: totalWidth, minWidth: '100%' }}>
                                                        {/* 日期网格背景 */}
                                                        <div className="absolute inset-0 flex">
                                                            {timeUnits.map((date, index) => {
                                                                const isCurrent = isCurrentUnit(date)
                                                                const weekend = isWeekend(date)
                                                                const monthDayTicks = viewMode === 'month' ? getMonthDayTicks(date) : null
                                                                return (
                                                                    <div
                                                                        key={index}
                                                                        className={cn(
                                                                            "flex-1 border-r border-border/30 relative",
                                                                            unitWidth,
                                                                            weekend && "bg-muted/30",
                                                                            isCurrent && "bg-primary/5"
                                                                        )}
                                                                    >
                                                                        {monthDayTicks && monthDayTicks.slice(1).map((tick, tickIndex) => (
                                                                            <div
                                                                                key={tickIndex}
                                                                                className="absolute top-0 bottom-0 w-px bg-border/20"
                                                                                style={{ left: `${tick.position}%` }}
                                                                            />
                                                                        ))}
                                                                    </div>
                                                                )
                                                            })}
                                                        </div>

                                                        {/* 今天的指示线 */}
                                                        {todayPosition !== null && (
                                                            <div
                                                                className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                                                                style={{ left: `${todayPosition}%` }}
                                                            />
                                                        )}

                                                        {/* 任务时间条 */}
                                                        {barStyle ? (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <div
                                                                        className={cn(
                                                                            "absolute top-1/2 -translate-y-1/2 h-6 flex items-center justify-center",
                                                                            barStyle.isPoint ? "w-2" : "min-w-[8px]",
                                                                            barStyle.extendsLeft && "rounded-l-none",
                                                                            barStyle.extendsRight && "rounded-r-none",
                                                                            !barStyle.extendsLeft && !barStyle.extendsRight && "rounded",
                                                                            barStyle.extendsLeft && !barStyle.extendsRight && "rounded-r",
                                                                            !barStyle.extendsLeft && barStyle.extendsRight && "rounded-l"
                                                                        )}
                                                                        style={{
                                                                            left: barStyle.left,
                                                                            width: barStyle.isPoint ? '8px' : barStyle.width,
                                                                            backgroundColor: taskColor,
                                                                        }}
                                                                    >
                                                                        {!barStyle.isPoint && (
                                                                            <span className="text-[10px] text-white truncate px-1 font-medium">
                                                                                {task.title}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </TooltipTrigger>
                                                                <TooltipContent side="top" className="text-xs">
                                                                    <div className="font-medium">{task.title}</div>
                                                                    {task.number ? (
                                                                        <div className="text-muted-foreground font-mono">{formatTaskCode(task.number)}</div>
                                                                    ) : null}
                                                                    <div className="text-muted-foreground">
                                                                        {startDate && formatDate(startDate)}
                                                                        {startDate && endDate && ' - '}
                                                                        {endDate && formatDate(endDate)}
                                                                        {!startDate && endDate && `截止: ${formatDate(endDate)}`}
                                                                        {startDate && !endDate && `开始: ${formatDate(startDate)}`}
                                                                    </div>
                                                                    {startDate && endDate && (
                                                                        <div className="text-muted-foreground">
                                                                            共 {Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))} 天
                                                                        </div>
                                                                    )}
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            )
                                        })}

                                        {/* 无日期任务提示 */}
                                        {tasksWithDates.length === 0 && phase.tasks.length > 0 && (
                                            <div className="flex border-t">
                                                <div className="w-64 shrink-0 px-3 py-2 border-r pl-10">
                                                    <span className="text-xs text-muted-foreground">
                                                        该阶段的任务未设置日期
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}

                            {/* Backlog 区域 */}
                            {backlog.length > 0 && (
                                <div className="border-b">
                                    {/* Backlog 标题栏 */}
                                    <div className="flex">
                                        <div
                                            className="w-64 shrink-0 px-3 py-2 border-r flex items-center gap-2 sticky left-0 z-10 bg-muted/50"
                                        >
                                            <span className="text-sm font-medium truncate flex-1">
                                                未分配任务
                                            </span>
                                            <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                                                {backlog.length}
                                            </Badge>
                                        </div>
                                        <div className="relative h-10" style={{ width: totalWidth, minWidth: '100%' }}>
                                            {/* 日期网格背景 */}
                                            <div className="absolute inset-0 flex">
                                                {timeUnits.map((date, index) => {
                                                    const isCurrent = isCurrentUnit(date)
                                                    const weekend = isWeekend(date)
                                                    return (
                                                        <div
                                                            key={index}
                                                            className={cn(
                                                                "flex-1 border-r border-border/30",
                                                                unitWidth,
                                                                weekend && "bg-muted/30",
                                                                isCurrent && "bg-primary/5"
                                                            )}
                                                        />
                                                    )
                                                })}
                                            </div>
                                            {todayPosition !== null && (
                                                <div
                                                    className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                                                    style={{ left: `${todayPosition}%` }}
                                                />
                                            )}
                                        </div>
                                    </div>

                                    {/* Backlog 任务 */}
                                    {backlog.filter(t => t.startTime || t.dueDate || t.endTime).map(task => {
                                        const barStyle = getTaskBarStyle(task)
                                        const taskColor = getTaskColor(task)
                                        const startDate = task.startTime ? new Date(task.startTime) : null
                                        const endDate = task.endTime
                                            ? new Date(task.endTime)
                                            : (task.dueDate ? new Date(task.dueDate) : null)

                                        const formatDate = (d: Date) => {
                                            return format(d, 'yyyy/M/d HH:mm', { locale: zhCN })
                                        }
                                        const taskAssignee = findAssignedMember(members, task) ?? task.assignee

                                        return (
                                            <div
                                                key={task.id}
                                                className="flex border-t hover:bg-muted/30 cursor-pointer group"
                                                onClick={() => onTaskClick?.(task)}
                                            >
                                                <div className="w-64 shrink-0 px-3 py-2 border-r flex items-center gap-2 sticky left-0 z-10 bg-background group-hover:bg-muted/30 transition-colors pl-10">
                                                    <div className="shrink-0">
                                                        {task.status === 'DONE' ? (
                                                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                                                        ) : (
                                                            <Circle className="w-4 h-4" style={{ color: STATUS_COLORS[task.status] }} />
                                                        )}
                                                    </div>
                                                    <span className="text-sm truncate flex-1">{task.title}</span>
                                                    {taskAssignee && (
                                                        <Avatar className="h-5 w-5 shrink-0">
                                                            <AvatarImage src={taskAssignee.avatarUrl || undefined} />
                                                            <AvatarFallback className="text-[10px]">
                                                                {(taskAssignee.name || '?').slice(0, 1).toUpperCase()}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                    )}
                                                </div>

                                                <div className="relative h-10" style={{ width: totalWidth, minWidth: '100%' }}>
                                                    <div className="absolute inset-0 flex">
                                                        {timeUnits.map((date, index) => {
                                                            const isCurrent = isCurrentUnit(date)
                                                            const weekend = isWeekend(date)
                                                            const monthDayTicks = viewMode === 'month' ? getMonthDayTicks(date) : null
                                                            return (
                                                                <div
                                                                    key={index}
                                                                    className={cn(
                                                                        "flex-1 border-r border-border/30 relative",
                                                                        unitWidth,
                                                                        weekend && "bg-muted/30",
                                                                        isCurrent && "bg-primary/5"
                                                                    )}
                                                                >
                                                                    {monthDayTicks && monthDayTicks.slice(1).map((tick, tickIndex) => (
                                                                        <div
                                                                            key={tickIndex}
                                                                            className="absolute top-0 bottom-0 w-px bg-border/20"
                                                                            style={{ left: `${tick.position}%` }}
                                                                        />
                                                                    ))}
                                                                </div>
                                                            )
                                                        })}
                                                    </div>

                                                    {todayPosition !== null && (
                                                        <div
                                                            className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                                                            style={{ left: `${todayPosition}%` }}
                                                        />
                                                    )}

                                                    {barStyle ? (
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <div
                                                                    className={cn(
                                                                        "absolute top-1/2 -translate-y-1/2 h-6 flex items-center justify-center",
                                                                        barStyle.isPoint ? "w-2" : "min-w-[8px]",
                                                                        barStyle.extendsLeft && "rounded-l-none",
                                                                        barStyle.extendsRight && "rounded-r-none",
                                                                        !barStyle.extendsLeft && !barStyle.extendsRight && "rounded",
                                                                        barStyle.extendsLeft && !barStyle.extendsRight && "rounded-r",
                                                                        !barStyle.extendsLeft && barStyle.extendsRight && "rounded-l"
                                                                    )}
                                                                    style={{
                                                                        left: barStyle.left,
                                                                        width: barStyle.isPoint ? '8px' : barStyle.width,
                                                                        backgroundColor: taskColor,
                                                                    }}
                                                                >
                                                                    {!barStyle.isPoint && (
                                                                        <span className="text-[10px] text-white truncate px-1 font-medium">
                                                                            {task.title}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </TooltipTrigger>
                                                            <TooltipContent side="top" className="text-xs">
                                                                <div className="font-medium">{task.title}</div>
                                                                {task.number ? (
                                                                    <div className="text-muted-foreground font-mono">{formatTaskCode(task.number)}</div>
                                                                ) : null}
                                                                <div className="text-muted-foreground">
                                                                    {startDate && formatDate(startDate)}
                                                                    {startDate && endDate && ' - '}
                                                                    {endDate && formatDate(endDate)}
                                                                    {!startDate && endDate && `截止: ${formatDate(endDate)}`}
                                                                    {startDate && !endDate && `开始: ${formatDate(startDate)}`}
                                                                </div>
                                                                {startDate && endDate && (
                                                                    <div className="text-muted-foreground">
                                                                        共 {Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))} 天
                                                                    </div>
                                                                )}
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    ) : null}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </TooltipProvider>
    )
}
