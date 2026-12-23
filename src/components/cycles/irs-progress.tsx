'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    getIRSProgressColor,
    getIRSRiskLabel,
    formatIRSScore,
    RISK_THRESHOLDS,
} from '@/lib/math/irs-engine'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface IRSProgressBarProps {
    score: number
    showLabel?: boolean
    size?: 'sm' | 'md' | 'lg'
    className?: string
    animated?: boolean
}

/**
 * IRS 进度条组件
 * 根据分数显示不同颜色，表示压力/风险等级
 */
export function IRSProgressBar({
    score,
    showLabel = true,
    size = 'md',
    className,
    animated = true,
}: IRSProgressBarProps) {
    const progressColor = getIRSProgressColor(score)
    const riskLevel = getRiskLevel(score)
    const riskLabel = getIRSRiskLabel(riskLevel)

    const heightClass = {
        sm: 'h-1.5',
        md: 'h-2.5',
        lg: 'h-4',
    }[size]

    return (
        <div className={cn('w-full', className)}>
            {showLabel && (
                <div className="flex items-center justify-between mb-1.5 text-sm">
                    <span className="text-muted-foreground">IRS 压力值</span>
                    <span className={cn(
                        'font-medium',
                        score < RISK_THRESHOLDS.low && 'text-green-500',
                        score >= RISK_THRESHOLDS.low && score < RISK_THRESHOLDS.moderate && 'text-yellow-500',
                        score >= RISK_THRESHOLDS.moderate && score < RISK_THRESHOLDS.high && 'text-orange-500',
                        score >= RISK_THRESHOLDS.high && 'text-red-500',
                    )}>
                        {formatIRSScore(score)} · {riskLabel}
                    </span>
                </div>
            )}
            <div className={cn(
                'w-full bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden',
                heightClass
            )}>
                <div
                    className={cn(
                        'h-full rounded-full transition-all duration-500',
                        progressColor,
                        animated && 'animate-in slide-in-from-left-full'
                    )}
                    style={{ width: `${Math.min(score, 100)}%` }}
                />
            </div>
        </div>
    )
}

interface IRSBadgeProps {
    score: number
    className?: string
}

/**
 * IRS 徽章组件 - 紧凑的分数显示
 */
export function IRSBadge({ score, className }: IRSBadgeProps) {
    const riskLevel = getRiskLevel(score)
    const riskLabel = getIRSRiskLabel(riskLevel)

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium',
                    score < RISK_THRESHOLDS.low && 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
                    score >= RISK_THRESHOLDS.low && score < RISK_THRESHOLDS.moderate && 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
                    score >= RISK_THRESHOLDS.moderate && score < RISK_THRESHOLDS.high && 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
                    score >= RISK_THRESHOLDS.high && 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
                    className
                )}>
                    {formatIRSScore(score)}
                </span>
            </TooltipTrigger>
            <TooltipContent>
                <p>IRS 压力值: {riskLabel}</p>
            </TooltipContent>
        </Tooltip>
    )
}

interface TaskLoadBadgeProps {
    load: number
    className?: string
}

/**
 * 任务负载徽章 - 显示单个任务的负载分数
 */
export function TaskLoadBadge({ load, className }: TaskLoadBadgeProps) {
    // 任务负载范围约 0.6 - 4.7
    const normalizedLoad = Math.min(load / 4, 1) * 100
    const riskLevel = getRiskLevel(normalizedLoad)

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span className={cn(
                    'inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono',
                    normalizedLoad < 40 && 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
                    normalizedLoad >= 40 && normalizedLoad < 60 && 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
                    normalizedLoad >= 60 && normalizedLoad < 80 && 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
                    normalizedLoad >= 80 && 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
                    className
                )}>
                    {load.toFixed(1)}
                </span>
            </TooltipTrigger>
            <TooltipContent>
                <p>任务负载分数</p>
            </TooltipContent>
        </Tooltip>
    )
}

function getRiskLevel(score: number): 'low' | 'moderate' | 'high' | 'critical' {
    if (score < RISK_THRESHOLDS.low) return 'low'
    if (score < RISK_THRESHOLDS.moderate) return 'moderate'
    if (score < RISK_THRESHOLDS.high) return 'high'
    return 'critical'
}
