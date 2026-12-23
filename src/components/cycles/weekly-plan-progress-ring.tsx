'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

interface WeeklyPlanProgressRingProps {
    percent: number
    size?: number
    strokeWidth?: number
    className?: string
}

export function WeeklyPlanProgressRing({
    percent,
    size = 36,
    strokeWidth = 3,
    className,
}: WeeklyPlanProgressRingProps) {
    const normalizedPercent = Math.max(0, Math.min(100, percent))
    const radius = (size - strokeWidth) / 2
    const circumference = 2 * Math.PI * radius
    const dashOffset = circumference - (normalizedPercent / 100) * circumference

    return (
        <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className={cn('shrink-0', className)}
            aria-hidden="true"
        >
            <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                className="text-border/60"
            />
            <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="text-[hsl(var(--foreground))]"
                style={{
                    transformOrigin: '50% 50%',
                    transform: 'rotate(-90deg)',
                    transition: 'stroke-dashoffset 240ms ease',
                }}
            />
        </svg>
    )
}
