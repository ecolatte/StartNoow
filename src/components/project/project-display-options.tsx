'use client'

import * as React from 'react'
import { List, LayoutGrid, GanttChart, ArrowUpDown, SlidersHorizontal } from 'lucide-react'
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
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

// 视图模式
export type ViewMode = 'list' | 'board' | 'timeline'

// 排序方式
export type OrderBy = 'createdAt' | 'updatedAt' | 'endDate' | 'status' | 'name'

// 排序方向
export type OrderDirection = 'asc' | 'desc'

export interface ProjectDisplayOptions {
    viewMode: ViewMode
    orderBy: OrderBy
    orderDirection: OrderDirection
}

export const DEFAULT_DISPLAY_OPTIONS: ProjectDisplayOptions = {
    viewMode: 'list',
    orderBy: 'createdAt',
    orderDirection: 'desc',
}

// 视图模式选项
const VIEW_OPTIONS: { value: ViewMode; label: string; icon: React.ElementType }[] = [
    { value: 'list', label: '列表', icon: List },
    { value: 'board', label: '看板', icon: LayoutGrid },
    { value: 'timeline', label: '时间线', icon: GanttChart },
]

// 排序选项配置
const ORDER_OPTIONS: { value: OrderBy; label: string }[] = [
    { value: 'createdAt', label: '创建时间' },
    { value: 'updatedAt', label: '更新时间' },
    { value: 'endDate', label: '结束日期' },
    { value: 'status', label: '状态' },
    { value: 'name', label: '名称' },
]

interface ProjectDisplayOptionsProps {
    options: ProjectDisplayOptions
    onOptionsChange: (options: ProjectDisplayOptions) => void
}

export function ProjectDisplayOptionsMenu({
    options,
    onOptionsChange,
}: ProjectDisplayOptionsProps) {
    // 计算非默认设置数量
    const customCount = React.useMemo(() => {
        let count = 0
        if (options.viewMode !== DEFAULT_DISPLAY_OPTIONS.viewMode) count++
        if (options.orderBy !== DEFAULT_DISPLAY_OPTIONS.orderBy) count++
        if (options.orderDirection !== DEFAULT_DISPLAY_OPTIONS.orderDirection) count++
        return count
    }, [options])

    // 设置视图模式
    const setViewMode = (viewMode: ViewMode) => {
        onOptionsChange({
            ...options,
            viewMode,
        })
    }

    // 设置排序（点击相同选项切换方向）
    const setOrderBy = (orderBy: OrderBy) => {
        if (options.orderBy === orderBy) {
            onOptionsChange({
                ...options,
                orderDirection: options.orderDirection === 'asc' ? 'desc' : 'asc',
            })
        } else {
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

                {/* 视图模式 - 一行显示 */}
                <div className="flex items-center gap-1 px-2 py-1.5">
                    {VIEW_OPTIONS.map(option => {
                        const Icon = option.icon
                        const isActive = options.viewMode === option.value
                        return (
                            <button
                                key={option.value}
                                onClick={() => setViewMode(option.value)}
                                className={cn(
                                    "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors flex-1 justify-center",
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

                <DropdownMenuSeparator />

                {/* 排序设置 */}
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                        <ArrowUpDown className="h-4 w-4 mr-2" />
                        <span>排序</span>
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
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
