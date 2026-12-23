"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Clock } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

// 中文月份名称
const MONTH_NAMES = [
    "一月", "二月", "三月", "四月", "五月", "六月",
    "七月", "八月", "九月", "十月", "十一月", "十二月"
]

// 中文星期名称
const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"]
const HOURS = Array.from({ length: 24 }, (_, i) => i)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)

type CalendarView = "days" | "months" | "years"

export interface CalendarProps {
    mode?: "single" | "range"
    selected?: Date
    onSelect?: (date: Date | undefined) => void
    selectedRange?: { start?: Date; end?: Date }
    onSelectRange?: (range: { start?: Date; end?: Date }) => void
    className?: string
    disabled?: (date: Date) => boolean
    fromDate?: Date
    toDate?: Date
    showTime?: boolean // 是否显示时间选择
}

function Calendar({
    mode = "single",
    selected,
    onSelect,
    selectedRange,
    onSelectRange,
    className,
    disabled,
    fromDate,
    toDate,
    showTime = false,
}: CalendarProps) {
    const today = React.useMemo(() => {
        const date = new Date()
        date.setHours(0, 0, 0, 0)
        return date
    }, [])
    const todayTime = today.getTime()
    const selectedTime = selected?.getTime() ?? null
    const selectedDayTime = selected
        ? new Date(selected.getFullYear(), selected.getMonth(), selected.getDate()).getTime()
        : null
    const rangeStartTime = selectedRange?.start
        ? new Date(selectedRange.start.getFullYear(), selectedRange.start.getMonth(), selectedRange.start.getDate()).getTime()
        : null
    const rangeEndTime = selectedRange?.end
        ? new Date(selectedRange.end.getFullYear(), selectedRange.end.getMonth(), selectedRange.end.getDate()).getTime()
        : null
    const displayAnchorTime = mode === "range"
        ? (rangeStartTime ?? rangeEndTime)
        : selectedTime
    const displayAnchorDate = displayAnchorTime !== null ? new Date(displayAnchorTime) : null

    // 初始化显示年月
    const [displayMonth, setDisplayMonth] = React.useState(
        displayAnchorDate ? displayAnchorDate.getMonth() : today.getMonth()
    )
    const [displayYear, setDisplayYear] = React.useState(
        displayAnchorDate ? displayAnchorDate.getFullYear() : today.getFullYear()
    )

    // 时间状态 (默认为 09:00 或 当前选中的时间)
    const [timeHour, setTimeHour] = React.useState(
        selected ? selected.getHours() : 9
    )
    const [timeMinute, setTimeMinute] = React.useState(
        selected ? selected.getMinutes() : 0
    )

    // 监听外部 selected 变化同步时间
    React.useEffect(() => {
        if (displayAnchorTime === null) return

        const nextDisplayAnchorDate = new Date(displayAnchorTime)

        setDisplayMonth(nextDisplayAnchorDate.getMonth())
        setDisplayYear(nextDisplayAnchorDate.getFullYear())

        if (mode !== "range" && selectedTime !== null) {
            const nextSelectedDate = new Date(selectedTime)
            setTimeHour(nextSelectedDate.getHours())
            setTimeMinute(nextSelectedDate.getMinutes())
        }
    }, [displayAnchorTime, mode, selectedTime])

    // 当前视图：日期、月份、年份
    const [view, setView] = React.useState<CalendarView>("days")

    // 年份选择器的起始年份
    const [yearRangeStart, setYearRangeStart] = React.useState(
        Math.floor(displayYear / 12) * 12
    )

    // 获取某月的天数
    const getDaysInMonth = (year: number, month: number) => {
        return new Date(year, month + 1, 0).getDate()
    }

    // 获取某月第一天是星期几
    const getFirstDayOfMonth = (year: number, month: number) => {
        return new Date(year, month, 1).getDay()
    }

    // 检查日期是否被禁用
    const isDateDisabled = React.useCallback((date: Date) => {
        if (disabled?.(date)) return true
        if (fromDate && date < fromDate) return true
        if (toDate && date > toDate) return true
        return false
    }, [disabled, fromDate, toDate])

    // 切换月份
    const navigateMonth = (direction: number) => {
        let newMonth = displayMonth + direction
        let newYear = displayYear

        if (newMonth < 0) {
            newMonth = 11
            newYear--
        } else if (newMonth > 11) {
            newMonth = 0
            newYear++
        }

        setDisplayMonth(newMonth)
        setDisplayYear(newYear)
    }

    // 切换年份范围
    const navigateYearRange = (direction: number) => {
        setYearRangeStart(yearRangeStart + direction * 12)
    }

    // 更新选中日期（包含时间）
    const updateSelectedDate = (newDate: Date | undefined) => {
        if (!newDate) {
            onSelect?.(undefined)
            return
        }

        // 合并当前选择的日期和设置的时间
        const finalDate = new Date(newDate)
        if (showTime) {
            finalDate.setHours(timeHour)
            finalDate.setMinutes(timeMinute)
        } else {
            // 如果不显示时间，保持原样(或者设为00:00，视需求而定，这里保留原样可能带的时间或默认时间)
            // 通常只有日期的情况，保持 Date 对象即可，业务层决定是否忽略时间
        }
        onSelect?.(finalDate)
    }

    // 选择日期
    const handleSelectDate = (date: Date) => {
        if (isDateDisabled(date)) return
        setDisplayMonth(date.getMonth())
        setDisplayYear(date.getFullYear())
        updateSelectedDate(date)
    }

    const handleSelectRangeDate = (date: Date) => {
        if (isDateDisabled(date)) return
        setDisplayMonth(date.getMonth())
        setDisplayYear(date.getFullYear())

        const currentStart = selectedRange?.start
        const currentEnd = selectedRange?.end

        if (!currentStart || (currentStart && currentEnd)) {
            onSelectRange?.({ start: date, end: undefined })
            return
        }

        if (date < currentStart) {
            onSelectRange?.({ start: date, end: currentStart })
            return
        }
        onSelectRange?.({ start: currentStart, end: date })
    }

    // 选择月份
    const handleSelectMonth = (month: number) => {
        setDisplayMonth(month)
        setView("days")
    }

    // 选择年份
    const handleSelectYear = (year: number) => {
        setDisplayYear(year)
        setYearRangeStart(Math.floor(year / 12) * 12)
        setView("days") // 修改：直接返回日期视图
    }

    // 处理时间改变
    const handleTimeChange = (type: 'hour' | 'minute', val: number) => {
        let newHour = timeHour
        let newMinute = timeMinute

        if (type === 'hour') {
            setTimeHour(val)
            newHour = val
        } else {
            setTimeMinute(val)
            newMinute = val
        }

        // 如果已经选中了日期，实时更新 Date 对象
        if (selected) {
            const newDate = new Date(selected)
            newDate.setHours(newHour)
            newDate.setMinutes(newMinute)
            onSelect?.(newDate)
        }
    }

    // 生成日历网格数据
    const calendarDays = React.useMemo(() => {
        const daysInMonth = getDaysInMonth(displayYear, displayMonth)
        const firstDay = getFirstDayOfMonth(displayYear, displayMonth)
        const daysInPrevMonth = getDaysInMonth(displayYear, displayMonth - 1)

        const days: {
            date: Date
            isCurrentMonth: boolean
            isToday: boolean
            isSelected: boolean
            isDisabled: boolean
            isRangeStart: boolean
            isRangeEnd: boolean
            isInRange: boolean
        }[] = []

        // 上个月
        for (let i = firstDay - 1; i >= 0; i--) {
            const date = new Date(displayYear, displayMonth - 1, daysInPrevMonth - i)
            const dayTime = date.getTime()
            const isRangeStart = Boolean(rangeStartTime !== null && dayTime === rangeStartTime)
            const isRangeEnd = Boolean(rangeEndTime !== null && dayTime === rangeEndTime)
            const isInRange = Boolean(rangeStartTime !== null && rangeEndTime !== null && dayTime >= rangeStartTime && dayTime <= rangeEndTime)
            days.push({
                date,
                isCurrentMonth: false,
                isToday: false,
                isSelected: false, // 通常只高亮当月选中的
                isDisabled: isDateDisabled(date),
                isRangeStart,
                isRangeEnd,
                isInRange,
            })
        }

        // 当前月
        for (let i = 1; i <= daysInMonth; i++) {
            const date = new Date(displayYear, displayMonth, i)
            const dayTime = date.getTime()
            const isToday = dayTime === todayTime
            // 判断是否选中：只比较年月日
            const isSelected = selectedDayTime !== null && dayTime === selectedDayTime
            const isRangeStart = Boolean(rangeStartTime !== null && dayTime === rangeStartTime)
            const isRangeEnd = Boolean(rangeEndTime !== null && dayTime === rangeEndTime)
            const isInRange = Boolean(rangeStartTime !== null && rangeEndTime !== null && dayTime >= rangeStartTime && dayTime <= rangeEndTime)
            days.push({
                date,
                isCurrentMonth: true,
                isToday,
                isSelected,
                isDisabled: isDateDisabled(date),
                isRangeStart,
                isRangeEnd,
                isInRange,
            })
        }

        // 下个月 (补满6行)
        const remainingDays = 42 - days.length
        for (let i = 1; i <= remainingDays; i++) {
            const date = new Date(displayYear, displayMonth + 1, i)
            const dayTime = date.getTime()
            const isRangeStart = Boolean(rangeStartTime !== null && dayTime === rangeStartTime)
            const isRangeEnd = Boolean(rangeEndTime !== null && dayTime === rangeEndTime)
            const isInRange = Boolean(rangeStartTime !== null && rangeEndTime !== null && dayTime >= rangeStartTime && dayTime <= rangeEndTime)
            days.push({
                date,
                isCurrentMonth: false,
                isToday: false,
                isSelected: false,
                isDisabled: isDateDisabled(date),
                isRangeStart,
                isRangeEnd,
                isInRange,
            })
        }

        return days
    }, [displayMonth, displayYear, isDateDisabled, rangeEndTime, rangeStartTime, selectedDayTime, todayTime])

    // 渲染日期视图
    const renderDaysView = () => {
        return (
            <>
                {/* 星期标题 */}
                <div className="grid grid-cols-7 mb-1 gap-1">
                    {WEEKDAY_NAMES.map((name) => (
                        <div
                            key={name}
                            className="h-8 w-8 flex items-center justify-center text-xs text-muted-foreground font-medium"
                        >
                            {name}
                        </div>
                    ))}
                </div>

                {/* 日期网格 */}
                <div className="grid grid-cols-7 gap-1 row-gap-1">
                    {calendarDays.map((day, index) => (
                        <button
                            key={index}
                            onClick={() => (mode === "range" ? handleSelectRangeDate(day.date) : handleSelectDate(day.date))}
                            disabled={day.isDisabled}
                            className={cn(
                                "h-8 w-8 flex items-center justify-center text-sm transition-all relative",
                                mode === "range"
                                    ? (day.isRangeStart || day.isRangeEnd ? "rounded-full" : "rounded-md")
                                    : "rounded-full",
                                "hover:bg-accent hover:text-accent-foreground",
                                "focus:outline-none",
                                day.isCurrentMonth ? "text-foreground" : "text-muted-foreground/40",
                                // 今天样式 (空心圆环或特殊背景)
                                day.isToday && !day.isSelected && !day.isInRange && "bg-accent/30 text-accent-foreground font-bold border border-accent",
                                // 选中样式 (实心背景)
                                day.isSelected && "bg-primary text-primary-foreground font-medium shadow-sm hover:bg-primary hover:text-primary-foreground",
                                mode === "range" && day.isInRange && "bg-primary/10 text-foreground hover:bg-primary/20",
                                mode === "range" && (day.isRangeStart || day.isRangeEnd) && "bg-primary text-primary-foreground font-medium shadow-sm hover:bg-primary hover:text-primary-foreground",
                                day.isDisabled && "opacity-50 cursor-not-allowed hover:bg-transparent"
                            )}
                        >
                            {day.date.getDate()}
                            {/* 选中且显示的如果是今天，可以加个小点或其他标记，这里暂不加 */}
                        </button>
                    ))}
                </div>
            </>
        )
    }

    // 渲染月份视图
    const renderMonthsView = () => (
        <div className="grid grid-cols-3 gap-3 py-4">
            {MONTH_NAMES.map((name, index) => {
                const isCurrentMonth = index === today.getMonth() && displayYear === today.getFullYear()
                const isSelected = index === displayMonth
                return (
                    <button
                        key={name}
                        onClick={() => handleSelectMonth(index)}
                        className={cn(
                            "h-10 rounded-md text-sm transition-colors border border-transparent",
                            "hover:bg-accent hover:text-accent-foreground",
                            isCurrentMonth && !isSelected && "bg-accent/40 font-medium",
                            isSelected && "bg-primary text-primary-foreground font-medium shadow-sm"
                        )}
                    >
                        {name}
                    </button>
                )
            })}
        </div>
    )

    // 渲染年份视图
    const renderYearsView = () => {
        const years = Array.from({ length: 12 }, (_, i) => yearRangeStart + i)
        return (
            <div className="grid grid-cols-3 gap-3 py-4">
                {years.map((year) => {
                    const isCurrentYear = year === today.getFullYear()
                    const isSelected = year === displayYear
                    return (
                        <button
                            key={year}
                            onClick={() => handleSelectYear(year)}
                            className={cn(
                                "h-10 rounded-md text-sm transition-colors border border-transparent",
                                "hover:bg-accent hover:text-accent-foreground",
                                isCurrentYear && !isSelected && "bg-accent/40 font-medium",
                                isSelected && "bg-primary text-primary-foreground font-medium shadow-sm"
                            )}
                        >
                            {year}
                        </button>
                    )
                })}
            </div>
        )
    }

    // 渲染头部
    const renderHeader = () => {
        if (view === "days") {
            return (
                <div className="flex items-center justify-between px-1 mb-4 select-none">
                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-accent" onClick={() => navigateMonth(-1)}>
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="flex items-center gap-1 group">
                        <button
                            onClick={() => setView("months")}
                            className="text-sm font-semibold hover:bg-accent/50 px-2 py-1 rounded transition-colors"
                        >
                            {MONTH_NAMES[displayMonth]}
                        </button>
                        <button
                            onClick={() => {
                                setYearRangeStart(Math.floor(displayYear / 12) * 12)
                                setView("years")
                            }}
                            className="text-sm font-semibold hover:bg-accent/50 px-2 py-1 rounded transition-colors"
                        >
                            {displayYear}
                        </button>
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-accent" onClick={() => navigateMonth(1)}>
                        <ChevronRight className="h-4 w-4" />
                    </Button>
                </div>
            )
        }
        // Months/Years Header (简化版，只需返回或上下翻页)
        const isYearView = view === "years"
        return (
            <div className="flex items-center justify-between px-1 mb-4 select-none">
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => isYearView ? navigateYearRange(-1) : setDisplayYear(displayYear - 1)}
                >
                    <ChevronLeft className="h-4 w-4" />
                </Button>

                <span className="text-sm font-semibold">
                    {isYearView ? `${yearRangeStart} - ${yearRangeStart + 11}` : `${displayYear}年`}
                </span>

                <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => isYearView ? navigateYearRange(1) : setDisplayYear(displayYear + 1)}
                >
                    <ChevronRight className="h-4 w-4" />
                </Button>
            </div>
        )
    }

    // 渲染时间选择器
    const renderTimePicker = () => {
        if (!showTime || mode === "range") return null

        return (
            <div className="border-t mt-3 pt-3 flex items-center justify-between select-none">
                <div className="flex items-center text-xs text-muted-foreground gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>时间</span>
                </div>
                <div className="flex items-center gap-1">
                    {/* 小时选择 */}
                    <div className="relative group">
                        <select
                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-4 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring"
                            value={timeHour}
                            onChange={(e) => handleTimeChange('hour', parseInt(e.target.value))}
                        >
                            {HOURS.map(h => (
                                <option key={h} value={h}>{h.toString().padStart(2, '0')}</option>
                            ))}
                        </select>
                        {/* 隐式箭头可以用 CSS 优化，这里暂不处理，依赖 display:none 或者原声样式 */}
                    </div>
                    <span className="text-muted-foreground">:</span>
                    {/* 分钟选择 */}
                    <div className="relative group">
                        <select
                            className="appearance-none bg-transparent border rounded-md text-xs font-medium h-7 pl-2 pr-4 hover:bg-accent cursor-pointer outline-none focus:ring-1 focus:ring-ring"
                            value={timeMinute}
                            onChange={(e) => handleTimeChange('minute', parseInt(e.target.value))}
                        >
                            {MINUTES.map(m => (
                                <option key={m} value={m}>{m.toString().padStart(2, '0')}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className={cn("p-3 w-[280px] bg-popover rounded-md", className)}>
            {renderHeader()}

            <div className="min-h-[240px]">
                {view === "days" && renderDaysView()}
                {view === "months" && renderMonthsView()}
                {view === "years" && renderYearsView()}
            </div>

            {view === "days" && renderTimePicker()}
        </div>
    )
}

Calendar.displayName = "Calendar"

export { Calendar }
