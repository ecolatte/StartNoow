'use client'

import * as React from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

interface AdaptiveToolbarProps {
    children: React.ReactNode[]
    className?: string
}

export function AdaptiveToolbar({ children, className }: AdaptiveToolbarProps) {
    const containerRef = React.useRef<HTMLDivElement>(null)
    const items = React.Children.toArray(children)
    const [visibleCount, setVisibleCount] = React.useState(items.length)
    const [containerWidth, setContainerWidth] = React.useState(0)
    const [itemWidths, setItemWidths] = React.useState<number[]>([])

    // Measure container width
    React.useLayoutEffect(() => {
        const observer = new ResizeObserver((entries) => {
            for (const entry of entries) {
                setContainerWidth(entry.contentRect.width)
            }
        })

        if (containerRef.current) {
            observer.observe(containerRef.current)
        }

        return () => observer.disconnect()
    }, [])

    // Measure item widths
    // We render all items invisibly to measure them
    const hiddenContainerRef = React.useRef<HTMLDivElement>(null)

    React.useLayoutEffect(() => {
        if (!hiddenContainerRef.current) return

        const widths: number[] = []
        const childNodes = hiddenContainerRef.current.children
        for (let i = 0; i < childNodes.length; i++) {
            widths.push(childNodes[i].getBoundingClientRect().width)
        }
        setItemWidths(widths)
    }, [items.length, containerWidth]) // Recalculate when children change or container changes

    React.useLayoutEffect(() => {
        if (itemWidths.length === 0 || containerWidth === 0) {
            setVisibleCount(items.length)
            return
        }

        let currentWidth = 0
        const gap = 12 // gap-3 = 12px
        const moreBtnWidth = 32 // Approximate 'More' button width
        let count = 0

        for (let i = 0; i < itemWidths.length; i++) {
            const itemWidth = itemWidths[i]
            // If this is the last item, check if it fits without more button
            if (i === itemWidths.length - 1) {
                if (currentWidth + itemWidth <= containerWidth) {
                    count++
                }
            } else {
                // Check if adding this item + gap + more button would overflow
                if (currentWidth + itemWidth + gap + moreBtnWidth <= containerWidth) {
                    currentWidth += itemWidth + gap
                    count++
                } else {
                    break
                }
            }
        }

        setVisibleCount(count)
    }, [containerWidth, itemWidths, items.length])

    const visibleItems = items.slice(0, visibleCount)
    const overflowItems = items.slice(visibleCount)

    return (
        <div className={cn("relative min-w-0 w-full", className)} ref={containerRef}>
            {/* Visible Items */}
            <div className="flex items-center gap-3 w-full overflow-hidden">
                {visibleItems.map((child, index) => (
                    <div key={index} className="shrink-0">
                        {child}
                    </div>
                ))}

                {overflowItems.length > 0 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="p-2 gap-2 flex flex-col min-w-[200px]">
                            {overflowItems.map((child, index) => (
                                <div key={index} className="w-full justify-start [&>button]:w-full [&>button]:justify-start">
                                    {child}
                                </div>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>

            {/* Hidden Measurement Layer */}
            <div
                ref={hiddenContainerRef}
                className="absolute top-0 left-0 flex items-center gap-3 opacity-0 pointer-events-none -z-50"
                aria-hidden="true"
            >
                {items.map((child, index) => (
                    <div key={index} className="shrink-0">
                        {child}
                    </div>
                ))}
            </div>
        </div>
    )
}
