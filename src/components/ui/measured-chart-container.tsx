'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

interface MeasuredChartContainerProps {
    className?: string
    children: React.ReactNode
}

export function MeasuredChartContainer({
    className,
    children,
}: MeasuredChartContainerProps) {
    const containerRef = React.useRef<HTMLDivElement | null>(null)
    const [isReady, setIsReady] = React.useState(false)

    React.useLayoutEffect(() => {
        const node = containerRef.current
        if (!node) return

        const updateReadyState = (width: number, height: number) => {
            setIsReady(width > 0 && height > 0)
        }

        const rect = node.getBoundingClientRect()
        updateReadyState(rect.width, rect.height)

        const observer = new ResizeObserver(([entry]) => {
            updateReadyState(entry.contentRect.width, entry.contentRect.height)
        })

        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    return (
        <div ref={containerRef} className={cn('min-w-0', className)}>
            {isReady ? children : null}
        </div>
    )
}
