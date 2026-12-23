'use client'

import * as React from 'react'
import {
    Folder,
    Calendar,
    ListFilter,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

// 筛选条件类型
export interface DocFilterValues {
    projectId?: string[] | null  // null 表示只看非项目文档
    datePreset?: 'today' | 'week' | 'month' | 'all'
}

// 项目类型
interface Project {
    id: string
    name: string
    color?: string | null
}

interface DocFilterProps {
    filters: DocFilterValues
    onFiltersChange: (filters: DocFilterValues) => void
    projects?: Project[]
}

// 日期预设选项
const DATE_OPTIONS: { value: DocFilterValues['datePreset']; label: string }[] = [
    { value: 'today', label: '今天' },
    { value: 'week', label: '本周' },
    { value: 'month', label: '本月' },
    { value: 'all', label: '全部时间' },
]

export function DocFilter({
    filters,
    onFiltersChange,
    projects = [],
}: DocFilterProps) {
    // 计算当前激活的筛选数量
    const activeCount = React.useMemo(() => {
        let count = 0
        if (filters.projectId?.length) count++
        if (filters.datePreset && filters.datePreset !== 'all') count++
        return count
    }, [filters])

    // 切换项目筛选
    const toggleProject = (projectId: string) => {
        const current = filters.projectId || []
        const newProjects = current.includes(projectId)
            ? current.filter(p => p !== projectId)
            : [...current, projectId]
        onFiltersChange({
            ...filters,
            projectId: newProjects.length > 0 ? newProjects : undefined,
        })
    }

    // 设置日期筛选
    const setDatePreset = (preset: DocFilterValues['datePreset']) => {
        onFiltersChange({
            ...filters,
            datePreset: filters.datePreset === preset ? undefined : preset,
        })
    }

    // 清除所有筛选
    const clearAll = () => {
        onFiltersChange({})
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                        "h-7 w-7 text-muted-foreground hover:text-foreground transition-colors relative",
                        activeCount > 0 && "text-primary"
                    )}
                >
                    <ListFilter className="h-3.5 w-3.5" />
                    {activeCount > 0 && (
                        <span className="absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-primary text-[9px] text-primary-foreground flex items-center justify-center font-medium">
                            {activeCount}
                        </span>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="flex items-center justify-between">
                    <span className="text-xs">筛选</span>
                    {activeCount > 0 && (
                        <button
                            onClick={clearAll}
                            className="text-xs text-muted-foreground hover:text-foreground"
                        >
                            清除
                        </button>
                    )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                {/* 项目筛选 */}
                {projects.length > 0 && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <Folder className="h-4 w-4 mr-2" />
                            <span>项目</span>
                            {filters.projectId?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.projectId.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            {projects.map(project => (
                                <DropdownMenuCheckboxItem
                                    key={project.id}
                                    checked={filters.projectId?.includes(project.id)}
                                    onCheckedChange={() => toggleProject(project.id)}
                                >
                                    <span
                                        className="w-3 h-3 rounded-sm mr-2 shrink-0"
                                        style={{ backgroundColor: project.color || '#6366F1' }}
                                    />
                                    <span className="truncate">{project.name}</span>
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 日期筛选 */}
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                        <Calendar className="h-4 w-4 mr-2" />
                        <span>创建时间</span>
                        {filters.datePreset && filters.datePreset !== 'all' && (
                            <span className="ml-auto text-xs text-muted-foreground">
                                1
                            </span>
                        )}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                        {DATE_OPTIONS.map(option => (
                            <DropdownMenuCheckboxItem
                                key={option.value}
                                checked={filters.datePreset === option.value}
                                onCheckedChange={() => setDatePreset(option.value)}
                            >
                                {option.label}
                            </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuSubContent>
                </DropdownMenuSub>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
