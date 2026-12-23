'use client'

import * as React from 'react'
import {
    LayoutGrid,
    List,
    Columns3,
    ArrowUpDown,
    SlidersHorizontal,
    GanttChart,
    Clock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

// 视图模式
export type ViewMode = 'list' | 'board' | 'timeline' | 'schedule'

// 看板列分组方式（泳道）
export type GroupBy = 'status' | 'priority' | 'assignee' | 'project'

// 排序方式
export type OrderBy = 'startTime' | 'createdAt' | 'updatedAt' | 'dueDate' | 'priority' | 'status'

// 排序方向
export type OrderDirection = 'asc' | 'desc'

export interface DisplayOptions {
    viewMode: ViewMode
    groupBy: GroupBy          // 看板泳道分组字段
    orderBy: OrderBy
    orderDirection: OrderDirection
}

export const DEFAULT_DISPLAY_OPTIONS: DisplayOptions = {
    viewMode: 'list',
    groupBy: 'status',
    orderBy: 'startTime',
    orderDirection: 'desc',
}

// 视图模式选项
const VIEW_OPTIONS: { value: ViewMode; label: string; icon: React.ElementType }[] = [
    { value: 'list', label: '列表', icon: List },
    { value: 'board', label: '看板', icon: LayoutGrid },
    { value: 'timeline', label: '时间线', icon: GanttChart },
    { value: 'schedule', label: '日程', icon: Clock },
]

// 看板列分组选项（泳道）
const COLUMN_OPTIONS: { value: GroupBy; label: string }[] = [
    { value: 'status', label: '状态' },
    { value: 'priority', label: '优先级' },
    { value: 'assignee', label: '负责人' },
    { value: 'project', label: '项目' },
]

// 排序选项配置
const ORDER_OPTIONS: { value: OrderBy; label: string }[] = [
    { value: 'startTime', label: '开始时间' },
    { value: 'createdAt', label: '创建时间' },
    { value: 'updatedAt', label: '更新时间' },
    { value: 'dueDate', label: '结束日期' },
    { value: 'priority', label: '优先级' },
    { value: 'status', label: '状态' },
]

interface TaskDisplayOptionsProps {
    options: DisplayOptions
    onOptionsChange: (options: DisplayOptions) => void
}

export function TaskDisplayOptions({
    options,
    onOptionsChange,
}: TaskDisplayOptionsProps) {
    const supportsSorting = options.viewMode === 'list' || options.viewMode === 'board'

    // 计算非默认设置数量。视图模式切换本身不计入角标，避免切换列表/看板/时间线/日程后显示数字。
    const customCount = React.useMemo(() => {
        let count = 0
        if (supportsSorting && options.orderBy !== DEFAULT_DISPLAY_OPTIONS.orderBy) count++
        if (supportsSorting && options.orderDirection !== DEFAULT_DISPLAY_OPTIONS.orderDirection) count++
        if (options.groupBy !== DEFAULT_DISPLAY_OPTIONS.groupBy && options.viewMode === 'board') count++
        return count
    }, [supportsSorting, options])

    // 设置视图模式
    const setViewMode = (viewMode: ViewMode) => {
        onOptionsChange({
            ...options,
            viewMode,
        })
    }

    // 设置看板列分组
    const setGroupBy = (groupBy: GroupBy) => {
        onOptionsChange({
            ...options,
            groupBy,
        })
    }

    // 设置排序（点击相同选项切换方向）
    const setOrderBy = (orderBy: OrderBy) => {
        if (options.orderBy === orderBy) {
            // 相同选项：切换排序方向
            onOptionsChange({
                ...options,
                orderDirection: options.orderDirection === 'asc' ? 'desc' : 'asc',
            })
        } else {
            // 不同选项：设置新排序，默认降序
            onOptionsChange({
                ...options,
                orderBy,
                orderDirection: 'desc',
            })
        }
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                        "h-7 w-7 text-muted-foreground hover:text-foreground transition-colors relative",
                        customCount > 0 && "text-primary"
                    )}
                >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {customCount > 0 && (
                        <span className="absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-primary text-[9px] text-primary-foreground flex items-center justify-center font-medium">
                            {customCount}
                        </span>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-xs">显示选项</DropdownMenuLabel>
                <DropdownMenuSeparator />

                {/* 视图模式 - 网格显示 (2列) */}
                <div className="grid grid-cols-2 gap-1 px-2 py-1.5">
                    {VIEW_OPTIONS.map(option => {
                        const Icon = option.icon
                        const isActive = options.viewMode === option.value
                        return (
                            <button
                                key={option.value}
                                onClick={() => setViewMode(option.value)}
                                className={cn(
                                    "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors w-full justify-center",
                                    isActive
                                        ? "bg-primary text-primary-foreground"
                                        : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                {option.label}
                            </button>
                        )
                    })}
                </div>

                {/* 看板列设置（泳道分组） - 只在看板模式显示 */}
                {options.viewMode === 'board' && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <Columns3 className="h-4 w-4 mr-2" />
                                <span>列</span>
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {COLUMN_OPTIONS.find(o => o.value === options.groupBy)?.label}
                                </span>
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent className="w-48">
                                <DropdownMenuRadioGroup value={options.groupBy} onValueChange={(v) => setGroupBy(v as GroupBy)}>
                                    {COLUMN_OPTIONS.map(option => (
                                        <DropdownMenuRadioItem key={option.value} value={option.value}>
                                            {option.label}
                                        </DropdownMenuRadioItem>
                                    ))}
                                </DropdownMenuRadioGroup>
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    </>
                )}

                {/* 排序设置 - 只在列表和看板视图显示 */}
                {supportsSorting && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <ArrowUpDown className="h-4 w-4 mr-2" />
                                <span>{options.viewMode === 'board' ? '列内排序' : '排序'}</span>
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {ORDER_OPTIONS.find(o => o.value === options.orderBy)?.label}
                                    {options.orderDirection === 'asc' ? ' ↑' : ' ↓'}
                                </span>
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent className="w-48">
                                {ORDER_OPTIONS.map(option => {
                                    const isSelected = options.orderBy === option.value
                                    return (
                                        <DropdownMenuItem
                                            key={option.value}
                                            onClick={() => setOrderBy(option.value)}
                                            className="flex items-center justify-between"
                                        >
                                            <span>{option.label}</span>
                                            {isSelected && (
                                                <span className="text-xs text-muted-foreground">
                                                    {options.orderDirection === 'asc' ? '↑ 升序' : '↓ 降序'}
                                                </span>
                                            )}
                                        </DropdownMenuItem>
                                    )
                                })}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
