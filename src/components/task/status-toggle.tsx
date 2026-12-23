'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Check } from 'lucide-react'
import type { TaskStatus } from '@prisma/client'

// 状态配置
// Mapping CANCELED to ARCHIVED for now based on available schema, or assume we stick to schema
// If schema is strictly: BACKLOG, TODO, IN_PROGRESS, DONE, ARCHIVED
// User wants: Todo, InProgress, Done, Canceled, Deferred (Backlog)
// Map:
// Todo -> TODO
// In Progress -> IN_PROGRESS
// Done -> DONE
// Canceled -> ARCHIVED (Display as 取消)
// Deferred -> BACKLOG (Display as 延期)

export interface StatusConfig {
    label: string
    icon: React.ReactNode
    color: string
}

export function getStatusConfigs(forceBlack = false): Record<TaskStatus, StatusConfig> {
    const baseTextColor = forceBlack ? 'text-black' : 'text-muted-foreground'

    return {
        TODO: {
            label: '未启动',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className={forceBlack ? 'text-black' : 'text-muted-foreground/60'} />
                </svg>
            ),
            color: baseTextColor,
        },
        IN_PROGRESS: {
            label: '进行中',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className={forceBlack ? 'text-black' : 'text-blue-500'} />
                    <path d="M8 1A7 7 0 0 1 8 15V8Z" fill="currentColor" className={forceBlack ? 'text-black' : 'text-blue-500'} />
                </svg>
            ),
            color: forceBlack ? 'text-black' : 'text-blue-500',
        },
        DONE: {
            label: '完成',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="8" fill="currentColor" className={forceBlack ? 'text-black' : 'text-primary dark:text-gray-500'} />
                    <path d="M5 8.5L7 10.5L11 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={forceBlack ? 'text-white' : 'text-white dark:text-black'} />
                </svg>
            ),
            color: forceBlack ? 'text-black' : 'text-primary',
        },
        ARCHIVED: {
            label: '取消',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="8" fill="currentColor" className={forceBlack ? 'text-black' : 'text-muted-foreground/50'} />
                    <path d="M5.5 5.5L10.5 10.5M5.5 10.5L10.5 5.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            ),
            color: baseTextColor,
        },
        BACKLOG: {
            label: '延期',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className={forceBlack ? 'text-black' : 'text-red-500'} />
                    <path d="M5 8H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={forceBlack ? 'text-black' : 'text-red-500'} />
                </svg>
            ),
            color: forceBlack ? 'text-black' : 'text-red-500',
        },
        DELETED: {
            label: '已删除',
            icon: (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={forceBlack ? 'text-black' : 'text-destructive'} />
                </svg>
            ),
            color: forceBlack ? 'text-black' : 'text-destructive',
        },
    }
}

interface StatusToggleProps {
    status: TaskStatus
    onChange: (status: TaskStatus) => void
    className?: string
    showLabel?: boolean
    forceBlack?: boolean
}

export function StatusToggle({ status, onChange, className, showLabel = false, forceBlack = false }: StatusToggleProps) {
    const statusConfigs = React.useMemo(() => getStatusConfigs(forceBlack), [forceBlack])
    const config = statusConfigs[status] || statusConfigs.TODO

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <div
                    className={cn(
                        "flex items-center gap-2 cursor-pointer shrink-0 transition-opacity hover:opacity-80",
                        showLabel && "px-2 py-1.5 hover:bg-muted rounded-md", // 适配按钮样式
                        className
                    )}
                    onClick={(e) => e.stopPropagation()}
                >
                    {config.icon}
                    {showLabel && <span className={cn("text-xs", forceBlack ? "text-black" : "text-muted-foreground")}>{config.label}</span>}
                </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[140px]">
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onChange('TODO') }} className="gap-2">
                    {getStatusConfigs().TODO.icon}
                    <span className="text-xs">未启动</span>
                    {status === 'TODO' && <Check className="ml-auto w-3 h-3" />}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onChange('IN_PROGRESS') }} className="gap-2">
                    {getStatusConfigs().IN_PROGRESS.icon}
                    <span className="text-xs">进行中</span>
                    {status === 'IN_PROGRESS' && <Check className="ml-auto w-3 h-3" />}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onChange('DONE') }} className="gap-2">
                    {getStatusConfigs().DONE.icon}
                    <span className="text-xs">完成</span>
                    {status === 'DONE' && <Check className="ml-auto w-3 h-3" />}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onChange('ARCHIVED') }} className="gap-2">
                    {getStatusConfigs().ARCHIVED.icon}
                    <span className="text-xs">取消</span>
                    {status === 'ARCHIVED' && <Check className="ml-auto w-3 h-3" />}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onChange('BACKLOG') }} className="gap-2">
                    {getStatusConfigs().BACKLOG.icon}
                    <span className="text-xs">延期</span>
                    {status === 'BACKLOG' && <Check className="ml-auto w-3 h-3" />}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
