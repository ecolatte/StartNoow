'use client'

import * as React from 'react'
import {
    CircleDot,
    Calendar,
    ListFilter,
    User,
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
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import type { ProjectStatus } from '@prisma/client'
import { getAvatarInitials } from '@/lib/identifier'
import { PROJECT_STATUS_CONFIG } from './project-status-selector'

// 筛选条件类型
export interface ProjectFilterValues {
    status?: ProjectStatus[]
    dueDatePreset?: 'today' | 'week' | 'month' | 'overdue' | 'none'
    leadIds?: string[]
}

interface ProjectFilterProps {
    filters: ProjectFilterValues
    onFiltersChange: (filters: ProjectFilterValues) => void
    members?: { id: string; name: string | null; avatarUrl: string | null }[]
}

// 状态选项
const STATUS_OPTIONS: ProjectStatus[] = [
    'PLANNED',
    'STARTED',
    'PAUSED',
    'COMPLETED',
    'CANCELED',
    'BACKLOG',
]

// 日期预设选项
const DATE_OPTIONS: { value: ProjectFilterValues['dueDatePreset']; label: string }[] = [
    { value: 'today', label: '今天' },
    { value: 'week', label: '本周' },
    { value: 'month', label: '本月' },
    { value: 'overdue', label: '已过期' },
    { value: 'none', label: '无结束日期' },
]

export function ProjectFilter({
    filters,
    onFiltersChange,
    members = [],
}: ProjectFilterProps) {
    // 计算当前激活的筛选数量
    const activeCount = React.useMemo(() => {
        let count = 0
        if (filters.status?.length) count++
        if (filters.dueDatePreset) count++
        if (filters.leadIds?.length) count++
        return count
    }, [filters])

    // 切换状态筛选
    const toggleStatus = (status: ProjectStatus) => {
        const current = filters.status || []
        const newStatus = current.includes(status)
            ? current.filter(s => s !== status)
            : [...current, status]
        onFiltersChange({
            ...filters,
            status: newStatus.length > 0 ? newStatus : undefined,
        })
    }

    // 切换负责人筛选
    const toggleLead = (leadId: string) => {
        const current = filters.leadIds || []
        const newLeadIds = current.includes(leadId)
            ? current.filter(id => id !== leadId)
            : [...current, leadId]
        onFiltersChange({
            ...filters,
            leadIds: newLeadIds.length > 0 ? newLeadIds : undefined,
        })
    }

    // 设置日期筛选
    const setDatePreset = (preset: ProjectFilterValues['dueDatePreset']) => {
        onFiltersChange({
            ...filters,
            dueDatePreset: filters.dueDatePreset === preset ? undefined : preset,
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

                {/* 状态筛选 */}
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                        <CircleDot className="h-4 w-4 mr-2" />
                        <span>状态</span>
                        {filters.status?.length ? (
                            <span className="ml-auto text-xs text-muted-foreground">
                                {filters.status.length}
                            </span>
                        ) : null}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                        {STATUS_OPTIONS.map((status) => {
                            const statusConfig = PROJECT_STATUS_CONFIG[status]

                            return (
                                <DropdownMenuCheckboxItem
                                    key={status}
                                    checked={filters.status?.includes(status)}
                                    onCheckedChange={() => toggleStatus(status)}
                                >
                                    <span className="mr-2 shrink-0">{statusConfig.icon}</span>
                                    {statusConfig.label}
                                </DropdownMenuCheckboxItem>
                            )
                        })}
                    </DropdownMenuSubContent>
                </DropdownMenuSub>

                {/* 负责人筛选 */}
                {members && members.length > 0 && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <User className="h-4 w-4 mr-2" />
                            <span>负责人</span>
                            {filters.leadIds?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.leadIds.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-56 max-h-[300px] overflow-y-auto">
                            {members.map(member => (
                                <DropdownMenuCheckboxItem
                                    key={member.id}
                                    checked={filters.leadIds?.includes(member.id)}
                                    onCheckedChange={() => toggleLead(member.id)}
                                    className="py-1.5"
                                >
                                    <Avatar className="h-5 w-5 mr-2">
                                        <AvatarImage src={member.avatarUrl || undefined} />
                                        <AvatarFallback className="text-[9px]">
                                            {getAvatarInitials(member.name)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <span className="truncate">{member.name || '未命名用戶'}</span>
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 日期筛选 */}
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                        <Calendar className="h-4 w-4 mr-2" />
                        <span>结束日期</span>
                        {filters.dueDatePreset && (
                            <span className="ml-auto text-xs text-muted-foreground">
                                1
                            </span>
                        )}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-48">
                        {DATE_OPTIONS.map(option => (
                            <DropdownMenuCheckboxItem
                                key={option.value}
                                checked={filters.dueDatePreset === option.value}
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
