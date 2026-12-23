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
    addDays,
    subMonths,
    subWeeks,
    subYears,
    subDays,
    differenceInDays,
    differenceInWeeks,
    differenceInMonths,
    isBefore,
    isAfter,
    min,
    max,
} from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { FolderKanban, ChevronLeft, ChevronRight, Calendar } from 'lucide-react'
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
import type { ProjectListItem } from './linear-project-list'
import { preloadProjectData } from '@/hooks/use-project-data'

type ViewMode = 'day' | 'week' | 'month' | 'year'

interface ProjectTimelineViewProps {
    projects: ProjectListItem[]
    onProjectClick?: (project: ProjectListItem) => void
}

const VIEW_MODE_CONFIG: Record<ViewMode, { label: string; shortLabel: string }> = {
    day: { label: '日', shortLabel: '日' },
    week: { label: '周', shortLabel: '周' },
    month: { label: '月', shortLabel: '月' },
    year: { label: '年', shortLabel: '年' },
}

export function ProjectTimelineView({ projects, onProjectClick }: ProjectTimelineViewProps) {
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

    // 筛选有日期的项目
    const projectsWithDates = projects.filter(p => p.startDate || p.endDate)

    // 根据视图模式获取时间范围
    const getTimeRange = React.useCallback(() => {
        const today = currentDate
        switch (viewMode) {
            case 'day':
                // 日视图：显示当前月的所有天
                return {
                    start: startOfMonth(today),
                    end: endOfMonth(today),
                }
            case 'week':
                // 周视图：显示前后各6周（共约3个月）
                return {
                    start: startOfWeek(subWeeks(today, 6), { locale: zhCN }),
                    end: endOfWeek(addWeeks(today, 6), { locale: zhCN }),
                }
            case 'month':
                // 月视图：显示当前年的所有月份
                return {
                    start: startOfYear(today),
                    end: endOfYear(today),
                }
            case 'year':
                // 年视图：显示前后各2年（共5年）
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
                // 年视图按季度显示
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

    // 获取顶部分组标签（年/月）
    const getGroupLabels = () => {
        switch (viewMode) {
            case 'day':
                // 按月分组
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
                // 按月分组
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
                // 按年分组
                return [{
                    label: format(currentDate, 'yyyy年', { locale: zhCN }),
                    span: totalUnits,
                    start: 0,
                }]
            case 'year':
                return null // 年视图不需要分组
        }
    }

    const groupLabels = getGroupLabels()

    // 计算项目条的位置和宽度
    const getBarStyle = (project: ProjectListItem) => {
        const projectStart = project.startDate ? startOfDay(new Date(project.startDate)) : null
        const projectEnd = project.endDate ? endOfDay(new Date(project.endDate)) : null

        // 如果没有任何日期，不显示
        if (!projectStart && !projectEnd) return null

        // 如果只有结束日期，显示为一个点
        if (!projectStart && projectEnd) {
            if (isBefore(projectEnd, timeRange.start) || isAfter(projectEnd, timeRange.end)) {
                return null
            }
            const position = getPositionForDate(projectEnd)
            return { left: `${position}px`, width: '8px', isPoint: true }
        }

        // 如果只有开始日期，从开始日期延伸到时间范围末尾
        if (projectStart && !projectEnd) {
            if (isAfter(projectStart, timeRange.end)) return null
            const barStart = isBefore(projectStart, timeRange.start) ? timeRange.start : projectStart
            const barEnd = timeRange.end

            const startPos = getPositionForDate(barStart)
            const endPos = getPositionForDate(barEnd)
            const width = endPos - startPos

            return {
                left: `${startPos}px`,
                width: `${Math.max(width, 8)}px`,
                isPoint: false,
                extendsLeft: isBefore(projectStart, timeRange.start),
                extendsRight: true,
            }
        }

        // 有开始和结束日期
        if (projectStart && projectEnd) {
            // 项目完全在时间范围之外
            if (isAfter(projectStart, timeRange.end) || isBefore(projectEnd, timeRange.start)) {
                return null
            }

            const barStart = isBefore(projectStart, timeRange.start) ? timeRange.start : projectStart
            const barEnd = isAfter(projectEnd, timeRange.end) ? timeRange.end : projectEnd

            const startPos = getPositionForDate(barStart)
            const endPos = getPositionForDate(barEnd)
            const width = endPos - startPos

            return {
                left: `${startPos}px`,
                width: `${Math.max(width, 4)}px`,
                isPoint: false,
                extendsLeft: isBefore(projectStart, timeRange.start),
                extendsRight: isAfter(projectEnd, timeRange.end),
            }
        }

        return null
    }

    // 获取项目状态颜色
    const getStatusColor = (project: ProjectListItem) => {
        const endDate = project.endDate ? new Date(project.endDate) : null
        const isPast = endDate && endDate < new Date() && project.status !== 'COMPLETED'

        if (project.status === 'COMPLETED') {
            return { bg: 'bg-green-500', useProjectColor: false }
        }
        if (isPast) {
            return { bg: 'bg-red-500', useProjectColor: false }
        }
        return { bg: '', useProjectColor: true }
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

    // 判断是否是周末（仅日视图）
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
                return 'min-w-[120px]' // 加宽以显示日期刻度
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

    // 月视图中获取每个月内的日期刻度（每隔几天显示一个刻度）
    const getMonthDayTicks = (monthDate: Date) => {
        const monthStart = startOfMonth(monthDate)
        const monthEnd = endOfMonth(monthDate)
        const daysInMonth = monthEnd.getDate()

        // 根据月份天数决定显示哪些日期刻度
        // 显示 1, 8, 15, 22 (每周一个刻度)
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
                    <div className="w-52 shrink-0 px-3 py-2 border-r text-xs font-medium text-muted-foreground bg-background z-20">
                        项目
                    </div>
                    <div className="flex-1 overflow-hidden" ref={headerRef}>
                        <div className="flex flex-col" style={{ width: totalWidth, minWidth: '100%' }}>
                            {/* 分组标签行（年/月） */}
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
                                            {/* 月视图中显示日期刻度 */}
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

                {/* 项目行 */}
                <div
                    className="flex-1 overflow-auto"
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                >
                    {projectsWithDates.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                            暂无设置日期的项目
                        </div>
                    ) : (
                        projectsWithDates.map(project => {
                            const barStyle = getBarStyle(project)
                            const statusColor = getStatusColor(project)
                            const startDate = project.startDate ? new Date(project.startDate) : null
                            const endDate = project.endDate ? new Date(project.endDate) : null

                            return (
                                <div
                                    key={project.id}
                                    className="flex border-b hover:bg-muted/30 cursor-pointer group"
                                    onClick={() => onProjectClick?.(project)}
                                    onMouseEnter={() => preloadProjectData(project.id)}
                                >
                                    {/* 项目名称 */}
                                    <div className="w-52 shrink-0 px-3 py-2 border-r flex items-center gap-2 sticky left-0 z-10 bg-background group-hover:bg-muted/30 transition-colors">
                                        <div
                                            className="flex items-center justify-center w-5 h-5 rounded text-sm shrink-0"
                                            style={{ backgroundColor: `${project.color || '#3B82F6'}20` }}
                                        >
                                            <FolderKanban
                                                className="w-3 h-3"
                                                style={{ color: project.color || '#3B82F6' }}
                                            />
                                        </div>
                                        <span className="text-sm truncate flex-1">{project.name}</span>
                                        {project.lead && (
                                            <Avatar className="h-5 w-5 shrink-0">
                                                <AvatarImage src={project.lead.avatarUrl || undefined} />
                                                <AvatarFallback className="text-[10px]">
                                                    {(project.lead.name || '?').slice(0, 1).toUpperCase()}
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
                                                        {/* 月视图中显示日期刻度线 */}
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
                                                style={{ left: `${todayPosition}px` }}
                                            />
                                        )}

                                        {/* 项目时间条 */}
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
                                                            !barStyle.extendsLeft && barStyle.extendsRight && "rounded-l",
                                                            !statusColor.useProjectColor && statusColor.bg
                                                        )}
                                                        style={{
                                                            left: barStyle.left,
                                                            width: barStyle.isPoint ? '8px' : barStyle.width,
                                                            backgroundColor: statusColor.useProjectColor
                                                                ? (project.color || '#3B82F6')
                                                                : undefined,
                                                        }}
                                                    >
                                                        {/* 项目名称（如果条足够宽） */}
                                                        {!barStyle.isPoint && (
                                                            <span className="text-[10px] text-white truncate px-1 font-medium">
                                                                {project.name}
                                                            </span>
                                                        )}
                                                    </div>
                                                </TooltipTrigger>
                                                <TooltipContent side="top" className="text-xs">
                                                    <div className="font-medium">{project.name}</div>
                                                    <div className="text-muted-foreground">
                                                        {startDate && format(startDate, 'yyyy/M/d', { locale: zhCN })}
                                                        {startDate && endDate && ' - '}
                                                        {endDate && format(endDate, 'yyyy/M/d', { locale: zhCN })}
                                                        {!startDate && endDate && `截止: ${format(endDate, 'yyyy/M/d', { locale: zhCN })}`}
                                                        {startDate && !endDate && `开始: ${format(startDate, 'yyyy/M/d', { locale: zhCN })}`}
                                                    </div>
                                                    {startDate && endDate && (
                                                        <div className="text-muted-foreground">
                                                            共 {differenceInDays(endDate, startDate) + 1} 天
                                                        </div>
                                                    )}
                                                </TooltipContent>
                                            </Tooltip>
                                        ) : (
                                            // 不在当前时间范围的提示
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
