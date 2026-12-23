'use client'

import * as React from 'react'
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ProjectHealth } from '@prisma/client'

const HEALTH_CONFIG: Record<ProjectHealth, {
    label: string
    icon: React.ElementType
    color: string
    bgColor: string
}> = {
    ON_TRACK: { label: '正常', icon: CheckCircle2, color: 'text-green-600', bgColor: '' },
    AT_RISK: { label: '有风险', icon: AlertTriangle, color: 'text-yellow-600', bgColor: 'bg-yellow-500/10' },
    OFF_TRACK: { label: '偏离', icon: XCircle, color: 'text-red-600', bgColor: 'bg-red-500/10' },
}

interface ProjectHealthSelectorProps {
    value: ProjectHealth | null | undefined
    onChange?: (health: ProjectHealth) => void
    disabled?: boolean
    size?: 'sm' | 'default'
}

export function ProjectHealthSelector({
    value,
    onChange,
    disabled,
    size = 'default',
}: ProjectHealthSelectorProps) {
    // 防御性检查：如果 value 不存在或无效，使用默认值
    const safeValue = value && value in HEALTH_CONFIG ? value : 'ON_TRACK'
    const config = HEALTH_CONFIG[safeValue]
    const Icon = config.icon
    const triggerIconClassName = size === 'sm' ? 'h-4 w-4' : 'h-[1.05rem] w-[1.05rem]'

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={disabled}>
                <button
                    className={cn(
                        'flex items-center gap-1.5 rounded-md transition-colors',
                        'hover:bg-muted/50',
                        config.bgColor,
                        size === 'sm' ? 'h-7 px-2 text-xs' : 'h-9 px-2.5 text-sm'
                    )}
                >
                    <Icon
                        className={cn('shrink-0', triggerIconClassName, config.color)}
                        strokeWidth={2.25}
                    />
                    <span className={config.color}>{config.label}</span>
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
                {(Object.keys(HEALTH_CONFIG) as ProjectHealth[]).map((health) => {
                    const c = HEALTH_CONFIG[health]
                    const ItemIcon = c.icon
                    return (
                        <DropdownMenuItem
                            key={health}
                            onClick={() => onChange?.(health)}
                            disabled={value === health}
                        >
                            <ItemIcon className={cn('h-4 w-4 mr-2', c.color)} />
                            {c.label}
                        </DropdownMenuItem>
                    )
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

export { HEALTH_CONFIG }
