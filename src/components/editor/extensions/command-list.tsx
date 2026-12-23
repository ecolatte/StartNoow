'use client'

import {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useState,
    useCallback,
    useRef,
} from 'react'
import { cn } from '@/lib/utils'
import type { CommandItem } from './slash-command'
import type { Editor } from '@tiptap/core'
import { ScrollArea } from '@/components/ui/scroll-area'

export interface CommandListRef {
    onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

interface CommandListProps {
    items: CommandItem[]
    command: (item: CommandItem) => void
    editor: Editor
}

export const CommandList = forwardRef<CommandListRef, CommandListProps>(
    ({ items, command }, ref) => {
        const [selectedIndex, setSelectedIndex] = useState(0)
        const scrollContainerRef = useRef<HTMLDivElement>(null)

        // Group items by category
        const groupedItems = items.reduce((acc, item) => {
            const category = item.category || 'Basic'
            if (!acc[category]) {
                acc[category] = []
            }
            acc[category].push(item)
            return acc
        }, {} as Record<string, CommandItem[]>)

        // Create a flat list that matches the visual order (by category)
        // This ensures the selectedIndex matches the item being rendered and selected
        const flatList = Object.entries(groupedItems).flatMap(([, groupItems]) => groupItems)

        const selectItem = useCallback(
            (index: number) => {
                const item = flatList[index]
                if (item) {
                    command(item)
                }
            },
            [flatList, command]
        )

        useImperativeHandle(ref, () => ({
            onKeyDown: ({ event }: { event: KeyboardEvent }) => {
                if (event.key === 'ArrowUp') {
                    setSelectedIndex((prev) => (prev + flatList.length - 1) % flatList.length)
                    return true
                }

                if (event.key === 'ArrowDown') {
                    setSelectedIndex((prev) => (prev + 1) % flatList.length)
                    return true
                }

                if (event.key === 'Enter') {
                    selectItem(selectedIndex)
                    return true
                }

                return false
            },
        }))

        useEffect(() => {
            setSelectedIndex(0)
        }, [items])

        // Auto scroll to selected item
        useEffect(() => {
            const container = scrollContainerRef.current
            if (!container) return

            const selectedElement = container.querySelector(`[data-index="${selectedIndex}"]`) as HTMLElement
            if (selectedElement) {
                const containerRect = container.getBoundingClientRect()
                const elementRect = selectedElement.getBoundingClientRect()

                // Check if element is out of view
                if (elementRect.top < containerRect.top) {
                    selectedElement.scrollIntoView({ block: 'start' })
                } else if (elementRect.bottom > containerRect.bottom) {
                    selectedElement.scrollIntoView({ block: 'end' })
                }
            }
        }, [selectedIndex])

        if (items.length === 0) {
            return (
                <div className="rounded-[20px] border border-border/40 bg-popover/95 p-2 shadow-[0_18px_50px_rgba(15,23,42,0.12)] backdrop-blur-sm">
                    <p className="px-2 py-1 text-xs text-muted-foreground">没有找到匹配的命令</p>
                </div>
            )
        }

        // Helper to find the flat index for rendering
        let renderIndex = 0

        return (
            <div className="z-50 min-w-[320px] overflow-hidden rounded-[20px] border border-border/40 bg-popover/95 shadow-[0_18px_50px_rgba(15,23,42,0.12)] backdrop-blur-md animate-in fade-in zoom-in-95 duration-100">
                <ScrollArea
                    ref={scrollContainerRef}
                    className="h-[340px] pl-1.5 pr-1.5 pt-1.5 pb-1.5 [&_[data-slot=scroll-area-scrollbar][data-orientation=vertical]]:w-1.5 [&_[data-slot=scroll-area-scrollbar][data-orientation=vertical]]:p-0 [&_[data-slot=scroll-area-thumb]]:bg-foreground/10 [&_[data-slot=scroll-area-thumb]]:rounded-full"
                >
                    {Object.entries(groupedItems).map(([category, categoryItems], groupIndex) => (
                        <div key={category}>
                            <div className={cn(
                                "px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70 select-none",
                                groupIndex !== 0 && "mt-1.5 border-t border-border/35 pt-2.5"
                            )}>
                                {category}
                            </div>
                            <div className="space-y-0.5">
                                {categoryItems.map((item) => {
                                    const itemIndex = renderIndex++
                                    const isSelected = itemIndex === selectedIndex

                                    return (
                                        <button
                                            key={item.title + item.category}
                                            data-index={itemIndex}
                                            onClick={() => selectItem(itemIndex)}
                                            className={cn(
                                                'group flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-sm transition-all duration-150',
                                                isSelected
                                                    ? 'bg-foreground/[0.045] text-foreground'
                                                    : 'text-foreground hover:bg-foreground/[0.03]'
                                            )}
                                        >
                                            <div className="flex min-w-0 items-center gap-2.5">
                                                <div
                                                    className={cn(
                                                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[10px] font-semibold transition-colors',
                                                        isSelected
                                                            ? 'border-foreground/8 bg-background text-foreground'
                                                            : 'border-transparent bg-foreground/[0.04] text-muted-foreground'
                                                    )}
                                                >
                                                    {item.icon}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="truncate text-[13px] font-medium leading-tight">
                                                        {item.title}
                                                    </div>
                                                    <div
                                                        className={cn(
                                                            'truncate text-[11px] leading-tight text-muted-foreground/90',
                                                            isSelected ? 'mt-0.5 block' : 'hidden'
                                                        )}
                                                    >
                                                        {item.description}
                                                    </div>
                                                </div>
                                            </div>
                                            {item.shortcut && (
                                                <span
                                                    className={cn(
                                                        'ml-3 rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground transition-colors',
                                                        isSelected
                                                            ? 'border-foreground/8 bg-background/90'
                                                            : 'border-transparent bg-transparent opacity-70'
                                                    )}
                                                >
                                                    {item.shortcut}
                                                </span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </ScrollArea>
            </div>
        )
    }
)

CommandList.displayName = 'CommandList'
