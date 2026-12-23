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
    isBefore,
    isAfter,
} from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react'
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
import type { TaskStatus, TaskPriority } from '@prisma/client'
import { formatTaskCode } from '@/lib/identifier'
import { StatusToggle } from '@/components/task/status-toggle'

type ViewMode = 'day' | 'week' | 'month' | 'year'

// 任务数据类型
export interface TimelineTask {
    id: string
    number?: number
    title: string
    status: string  // 使用 string 以兼容所有状态
    priority: TaskPriority
    startTime?: Date | string | null
    endTime?: Date | string | null
    dueDate?: Date | string | null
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

interface TaskTimelineViewProps {
    tasks: TimelineTask[]
    onTaskClick?: (task: TimelineTask) => void
    onTaskStatusChange?: (taskId: string, status: TaskStatus) => void
}

const VIEW_MODE_CONFIG: Record<ViewMode, { label: string; shortLabel: string }> = {
    day: { label: '日', shortLabel: '日' },
    week: { label: '周', shortLabel: '周' },
    month: { label: '月', shortLabel: '月' },
    year: { label: '年', shortLabel: '年' },
}

const TASK_TIMELINE_SIDEBAR_WIDTH_KEY = 'sme-task-timeline-sidebar-width'
const DEFAULT_TASK_COLUMN_WIDTH = 256
const MIN_TASK_COLUMN_WIDTH = 220
const MAX_TASK_COLUMN_WIDTH = 520
const VALID_TASK_STATUSES: TaskStatus[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED', 'DELETED']

type MinorTick = {
    position: number
    accent?: boolean
}

type MinorTickLayout = {
    lines: MinorTick[]
    labels?: { position: number; text: string }[]
}

function normalizeTaskStatus(status: string): TaskStatus {
    return VALID_TASK_STATUSES.includes(status as TaskStatus) ? status as TaskStatus : 'TODO'
}

export function TaskTimelineView({ tasks, onTaskClick, onTaskStatusChange }: TaskTimelineViewProps) {
    const [viewMode, setViewMode] = React.useState<ViewMode>('month')
    const [currentDate, setCurrentDate] = React.useState(new Date())
    const [taskColumnWidth, setTaskColumnWidth] = React.useState(DEFAULT_TASK_COLUMN_WIDTH)
    const scrollContainerRef = React.useRef<HTMLDivElement>(null)
    const headerRef = React.useRef<HTMLDivElement>(null)
    const resizeStateRef = React.useRef<{ startX: number; startWidth: number } | null>(null)

    // 同步滚动
    const handleScroll = React.useCallback(() => {
        if (scrollContainerRef.current && headerRef.current) {
            headerRef.current.scrollLeft = scrollContainerRef.current.scrollLeft
        }
    }, [])

    // 筛选有日期的任务
    const tasksWithDates = tasks.filter(t => t.startTime || t.dueDate || t.endTime)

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

    // 计算任务条的位置和宽度
    const getBarStyle = (task: TimelineTask) => {
        // 优先使用准确的开始时间和结束时间
        const taskStart = task.startTime ? new Date(task.startTime) : null

        // 结束时间：优先使用 endTime，如果没有则使用 dueDate (取当天结束)，如果都没有则 null
        let taskEnd: Date | null = null
        if (task.endTime) {
            taskEnd = new Date(task.endTime)
        } else if (task.dueDate) {
            taskEnd = endOfDay(new Date(task.dueDate))
        }

        // 调试日志（已禁用）
        // console.log('Task:', task.title, 'Start:', taskStart, 'End:', taskEnd)

        if (!taskStart && !taskEnd) return null

        // 只有结束日期 (视为里程碑点)
        if (!taskStart && taskEnd) {
            if (isBefore(taskEnd, timeRange.start) || isAfter(taskEnd, timeRange.end)) {
                return null
            }
            const position = getPositionForDate(taskEnd)
            return { left: `${position}px`, width: '8px', isPoint: true }
        }

        // 只有开始日期 (延伸到时间范围末尾 - 或者是单点?)
        // 这里假设如果只有开始时间，它是一个持续到现在的任务或者单点
        // 为了显示友好，如果只有开始时间，我们显示为一个点，或者短条
        if (taskStart && !taskEnd) {
            if (isAfter(taskStart, timeRange.end)) return null

            // 如果只有开始时间，显示为起始点
            if (isBefore(taskStart, timeRange.start) || isAfter(taskStart, timeRange.end)) {
                // 如果在范围外，不显示 (或者应该显示持续到末尾?)
                // 现有逻辑是: 只有开始 -> 起始点延伸到 rangeEnd?
                // 让我们保持原有逻辑: 只有 Start ->Start 到 RangeEnd
                const barStart = isBefore(taskStart, timeRange.start) ? timeRange.start : taskStart
                const barEnd = timeRange.end
                const startPos = getPositionForDate(barStart)
                const endPos = getPositionForDate(barEnd)
                const width = endPos - startPos
                return {
                    left: `${startPos}px`,
                    width: `${Math.max(width, 8)}px`,
                    isPoint: false,
                    extendsLeft: isBefore(taskStart, timeRange.start),
                    extendsRight: true,
                }
            } else {
                // 在范围内，显示点
                const position = getPositionForDate(taskStart)
                return { left: `${position}px`, width: '8px', isPoint: true }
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
                left: `${startPos}px`,
                width: `${Math.max(width, 4)}px`, // 最小宽度
                isPoint: false,
                extendsLeft: isBefore(taskStart, timeRange.start),
                extendsRight: isAfter(taskEnd, timeRange.end),
            }
        }

        return null
    }

    // 获取任务颜色
    const getTaskColor = (task: TimelineTask) => {
        // 已完成用绿色
        if (task.status === 'DONE') {
            return '#22C55E'
        }
        // 已逾期用红色
        let endDate = task.endTime ? new Date(task.endTime) : null
        if (!endDate && task.dueDate) {
            endDate = new Date(task.dueDate)
            // 如果只有 dueDate (日期)，通常意味着当天结束前都可以
            endDate.setHours(23, 59, 59, 999)
        }

        if (endDate && endDate < new Date() && task.status !== 'DONE' && task.status !== 'ARCHIVED') {
            return '#EF4444'
        }
        // 使用项目颜色或默认蓝色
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

    const getUnitPixelWidth = () => {
        switch (viewMode) {
            case 'day': return 28
            case 'week': return 60
            case 'month': return 120
            case 'year': return 100
        }
    }
    const unitPixelWidth = getUnitPixelWidth()
    const totalWidth = totalUnits * unitPixelWidth
    const timelineGridTemplate = `repeat(${Math.max(totalUnits, 1)}, ${unitPixelWidth}px)`

    React.useEffect(() => {
        if (typeof window === 'undefined') return

        const stored = window.localStorage.getItem(TASK_TIMELINE_SIDEBAR_WIDTH_KEY)
        if (!stored) return

        const width = Number(stored)
        if (!Number.isFinite(width)) return

        setTaskColumnWidth(Math.min(MAX_TASK_COLUMN_WIDTH, Math.max(MIN_TASK_COLUMN_WIDTH, width)))
    }, [])

    React.useEffect(() => {
        if (typeof window === 'undefined') return
        window.localStorage.setItem(TASK_TIMELINE_SIDEBAR_WIDTH_KEY, String(taskColumnWidth))
    }, [taskColumnWidth])

    React.useEffect(() => {
        const handleMouseMove = (event: MouseEvent) => {
            const resizeState = resizeStateRef.current
            if (!resizeState) return

            const nextWidth = resizeState.startWidth + (event.clientX - resizeState.startX)
            setTaskColumnWidth(Math.min(MAX_TASK_COLUMN_WIDTH, Math.max(MIN_TASK_COLUMN_WIDTH, nextWidth)))
        }

        const handleMouseUp = () => {
            resizeStateRef.current = null
            document.body.style.cursor = ''
            document.body.style.userSelect = ''
        }

        window.addEventListener('mousemove', handleMouseMove)
        window.addEventListener('mouseup', handleMouseUp)

        return () => {
            window.removeEventListener('mousemove', handleMouseMove)
            window.removeEventListener('mouseup', handleMouseUp)
        }
    }, [])

    // 根据日期计算在时间轴上的位置（返回像素值）
    const getPositionForDate = (date: Date): number => {
        const unitPixelWidth = getUnitPixelWidth()

        // 找到日期所在的单元格索引
        const unitIndex = timeUnits.findIndex((unit, idx) => {
            const nextUnit = timeUnits[idx + 1]
            if (!nextUnit) {
                return date >= unit
            }
            return date >= unit && date < nextUnit
        })

        if (unitIndex === -1) return 0

        const unit = timeUnits[unitIndex]
        const nextUnit = timeUnits[unitIndex + 1] || timeRange.end

        let positionInUnit: number

        if (viewMode === 'month') {
            // 月视图：使用天数比例，与刻度计算方式一致
            const daysInMonth = endOfMonth(date).getDate()
            const dayOfMonth = date.getDate()
            const hoursInDay = (date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600) / 24
            positionInUnit = (dayOfMonth - 1 + hoursInDay) / daysInMonth
        } else {
            // 其他视图：使用毫秒比例
            const unitMs = nextUnit.getTime() - unit.getTime()
            const dateMs = date.getTime() - unit.getTime()
            positionInUnit = dateMs / unitMs
        }

        positionInUnit = Math.max(0, Math.min(1, positionInUnit))

        // 返回像素位置
        return unitIndex * unitPixelWidth + positionInUnit * unitPixelWidth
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

    const getMinorTickLayout = React.useCallback((): MinorTickLayout => {
        switch (viewMode) {
            case 'day':
                return { lines: [] }
            case 'week':
                return {
                    lines: Array.from({ length: 6 }, (_, index) => ({
                        position: ((index + 1) / 7) * 100,
                    })),
                }
            case 'month':
                return {
                    lines: [
                        { position: 25 },
                        { position: 50 },
                        { position: 75 },
                    ],
                    labels: [
                        { position: 12.5, text: '8' },
                        { position: 37.5, text: '15' },
                        { position: 62.5, text: '22' },
                        { position: 87.5, text: '29' },
                    ],
                }
            case 'year':
                return {
                    lines: Array.from({ length: 11 }, (_, index) => ({
                        position: ((index + 1) / 12) * 100,
                        accent: (index + 1) % 3 === 0,
                    })),
                }
        }
    }, [viewMode])

    const handleResizeStart = React.useCallback((event: React.MouseEvent) => {
        resizeStateRef.current = {
            startX: event.clientX,
            startWidth: taskColumnWidth,
        }
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
    }, [taskColumnWidth])

    const renderHeaderUnit = (date: Date, index: number) => {
        const isCurrent = isCurrentUnit(date)
        const weekend = isWeekend(date)
        const minorTickLayout = getMinorTickLayout()

        return (
            <div
                key={`${viewMode}-${date.toISOString()}-${index}`}
                className={cn(
                    "relative shrink-0 border-r border-border/40",
                    viewMode === 'month' ? 'py-1 pb-4' : 'py-1',
                    weekend && "bg-muted/50",
                    isCurrent && "bg-primary/10"
                )}
            >
                <div className={cn(
                    "text-center text-[10px] text-muted-foreground",
                    isCurrent && "text-primary font-medium"
                )}>
                    {formatTimeLabel(date, index)}
                </div>
                {minorTickLayout.lines.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-0">
                        {minorTickLayout.lines.map((tick, tickIndex) => (
                            <div
                                key={tickIndex}
                                className={cn(
                                    "absolute top-0 bottom-0 w-px",
                                    tick.accent ? "bg-border/30" : "bg-border/20"
                                )}
                                style={{ left: `${tick.position}%` }}
                            />
                        ))}
                        {minorTickLayout.labels && (
                            <div className="absolute bottom-1 left-0 right-0 h-3">
                                {minorTickLayout.labels.map((tick, tickIndex) => (
                                    <div
                                        key={tickIndex}
                                        className="absolute bottom-0 -translate-x-1/2 text-[8px] text-muted-foreground/70"
                                        style={{ left: `${tick.position}%` }}
                                    >
                                        {tick.text}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        )
    }

    const renderTimelineGridUnit = (date: Date, index: number) => {
        const isCurrent = isCurrentUnit(date)
        const weekend = isWeekend(date)
        const minorTickLayout = getMinorTickLayout()

        return (
            <div
                key={`${viewMode}-grid-${date.toISOString()}-${index}`}
                className={cn(
                    "relative shrink-0 border-r border-border/40",
                    weekend && "bg-muted/30",
                    isCurrent && "bg-primary/5"
                )}
            >
                {minorTickLayout.lines.map((tick, tickIndex) => (
                    <div
                        key={tickIndex}
                        className={cn(
                            "absolute top-0 bottom-0 w-px",
                            tick.accent ? "bg-border/30" : "bg-border/20"
                        )}
                        style={{ left: `${tick.position}%` }}
                    />
                ))}
            </div>
        )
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
                    <div
                        className="relative shrink-0 border-r bg-background px-3 py-2 text-xs font-medium text-muted-foreground z-20"
                        style={{ width: taskColumnWidth }}
                    >
                        任务
                        <div
                            className="absolute inset-y-0 right-0 flex w-3 cursor-col-resize items-center justify-center bg-transparent"
                            onMouseDown={handleResizeStart}
                        >
                            <div className="h-8 w-px rounded-full bg-border/70 transition-colors hover:bg-primary/70" />
                        </div>
                    </div>
                    <div className="flex-1 overflow-hidden" ref={headerRef}>
                        <div className="flex min-w-full shrink-0 flex-col" style={{ width: totalWidth }}>
                            {/* 分组标签行 */}
                            {groupLabels && (
                                <div
                                    className="grid border-b border-border/30"
                                    style={{ gridTemplateColumns: timelineGridTemplate }}
                                >
                                    {groupLabels.map((group, index) => (
                                        <div
                                            key={index}
                                            className="border-r border-border/30 py-1 text-center text-[10px] font-medium text-muted-foreground"
                                            style={{ gridColumn: `${group.start + 1} / span ${group.span}` }}
                                        >
                                            {group.label}
                                        </div>
                                    ))}
                                </div>
                            )}
                            {/* 时间刻度行 */}
                            <div
                                className="grid"
                                style={{ gridTemplateColumns: timelineGridTemplate }}
                            >
                                {timeUnits.map((date, index) => renderHeaderUnit(date, index))}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 任务行 */}
                <div
                    className="flex-1 overflow-auto"
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                >
                    {tasksWithDates.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                            暂无设置日期的任务
                        </div>
                    ) : (
                        tasksWithDates.map(task => {
                            const barStyle = getBarStyle(task)
                            const taskColor = getTaskColor(task)
                            const taskStatus = normalizeTaskStatus(task.status)
                            const startDate = task.startTime ? new Date(task.startTime) : null
                            // 显示用的结束时间 (优先 endTime，其次 dueDate)
                            const endDate = task.endTime
                                ? new Date(task.endTime)
                                : (task.dueDate ? new Date(task.dueDate) : null)

                            // 格式化函数：如果有时间部分不仅仅是 00:00，显示时间
                            const formatDate = (d: Date) => {
                                // 简单起见，统一显示日期+时间，或者根据是否有时间显示
                                return format(d, 'yyyy/M/d HH:mm', { locale: zhCN })
                            }

                            return (
                                <div
                                    key={task.id}
                                    className="group flex min-w-full cursor-pointer hover:bg-muted/30"
                                    onClick={() => onTaskClick?.(task)}
                                >
                                    {/* 任务信息 */}
                                    <div
                                        className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-b border-r bg-background px-3 py-2 transition-colors group-hover:bg-muted/30"
                                        style={{ width: taskColumnWidth }}
                                    >
                                        {/* 状态图标 */}
                                        <StatusToggle
                                            status={taskStatus}
                                            onChange={(status) => onTaskStatusChange?.(task.id, status)}
                                            className="shrink-0"
                                        />
                                        {/* 任务标题 */}
                                        <span className="text-sm truncate flex-1">{task.title}</span>
                                        {/* 负责人 */}
                                        {task.assignee && (
                                            <Avatar className="h-5 w-5 shrink-0">
                                                <AvatarImage src={task.assignee.avatarUrl || undefined} />
                                                <AvatarFallback className="text-[10px]">
                                                    {(task.assignee.name || '?').slice(0, 1).toUpperCase()}
                                                </AvatarFallback>
                                            </Avatar>
                                        )}
                                    </div>

                                    {/* 时间线区域 */}
                                    <div
                                        className="relative h-10 min-w-full shrink-0 border-b border-border/40"
                                        style={{ width: totalWidth }}
                                    >
                                        {/* 日期网格背景 */}
                                        <div
                                            className="absolute inset-0 grid min-w-full"
                                            style={{ width: totalWidth, gridTemplateColumns: timelineGridTemplate }}
                                        >
                                            {timeUnits.map((date, index) => renderTimelineGridUnit(date, index))}
                                        </div>

                                        {/* 今天的指示线 */}
                                        {todayPosition !== null && (
                                            <div
                                                className="absolute top-0 bottom-0 w-0.5 bg-primary z-10"
                                                style={{ left: `${todayPosition}px` }}
                                            />
                                        )}

                                        <div className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-border/60" />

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
                                        ) : (
                                            <div className="absolute inset-0 flex items-center justify-center">
                                                <span className="text-[10px] text-muted-foreground">
                                                    {startDate && endDate && (
                                                        <>
                                                            {format(startDate, 'M/d')} - {format(endDate, 'M/d')}
                                                        </>
                                                    )}
                                                    {!startDate && endDate && `截止: ${format(endDate, 'M/d')}`}
                                                    {startDate && !endDate && `开始: ${format(startDate, 'M/d')}`}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )
                        })
                    )}
                </div>
            </div>
        </TooltipProvider>
    )
}
