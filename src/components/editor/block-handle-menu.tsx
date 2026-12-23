'use client'

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { onOpenBlockMenu, type OpenBlockMenuEvent } from '@/lib/events'
import { cn } from '@/lib/utils'
import { getSuggestionItems, type CommandItem } from './extensions/slash-command'

interface BlockHandleMenuProps {
    editor: any
    enableImageGeneration?: boolean
}

export function BlockHandleMenu({ editor, enableImageGeneration = true }: BlockHandleMenuProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [position, setPosition] = useState({ x: 0, y: 0 })
    const [targetPos, setTargetPos] = useState<number | null>(null)
    const [selectedIndex, setSelectedIndex] = useState(0)
    const [searchQuery, setSearchQuery] = useState('')
    const menuRef = useRef<HTMLDivElement>(null)
    const scrollContainerRef = useRef<HTMLDivElement>(null)

    // 获取过滤后的命令项（排除表格操作类）
    const items = getSuggestionItems({ query: searchQuery, enableImageGeneration }).filter(
        item => item.category !== '表格操作'
    )

    // Group items by category
    const groupedItems = items.reduce((acc, item) => {
        const category = item.category || 'Basic'
        if (!acc[category]) {
            acc[category] = []
        }
        acc[category].push(item)
        return acc
    }, {} as Record<string, CommandItem[]>)

    // Create a flat list that matches the visual order
    const flatList = Object.entries(groupedItems).flatMap(([, groupItems]) => groupItems)

    useEffect(() => {
        const unsubscribe = onOpenBlockMenu((event: OpenBlockMenuEvent) => {
            if (!editor) return
            if (event.pos === null || event.pos === undefined) return

            setTargetPos(event.pos)
            setPosition({ x: event.mouseX, y: event.mouseY })
            setSelectedIndex(0)
            setSearchQuery('')
            setIsOpen(true)
        })

        return unsubscribe
    }, [editor])

    // 点击外部关闭菜单
    useEffect(() => {
        if (!isOpen) return

        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setIsOpen(false)
            }
        }

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsOpen(false)
            }
        }

        document.addEventListener('mousedown', handleClickOutside)
        document.addEventListener('keydown', handleEscape)

        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            document.removeEventListener('keydown', handleEscape)
        }
    }, [isOpen])

    // 键盘导航
    useEffect(() => {
        if (!isOpen) return

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSelectedIndex((prev) => (prev + flatList.length - 1) % flatList.length)
            } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSelectedIndex((prev) => (prev + 1) % flatList.length)
            } else if (e.key === 'Enter') {
                e.preventDefault()
                selectItem(selectedIndex)
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [isOpen, flatList.length, selectedIndex])

    // 自动滚动到选中项
    useEffect(() => {
        const container = scrollContainerRef.current
        if (!container || !isOpen) return

        const selectedElement = container.querySelector(`[data-index="${selectedIndex}"]`) as HTMLElement
        if (selectedElement) {
            const containerRect = container.getBoundingClientRect()
            const elementRect = selectedElement.getBoundingClientRect()

            if (elementRect.top < containerRect.top) {
                selectedElement.scrollIntoView({ block: 'start' })
            } else if (elementRect.bottom > containerRect.bottom) {
                selectedElement.scrollIntoView({ block: 'end' })
            }
        }
    }, [selectedIndex, isOpen])

    const selectItem = useCallback(
        (index: number) => {
            if (!editor || targetPos === null) return

            const item = flatList[index]
            if (!item) return

            // 获取当前节点
            const { state } = editor
            const node = state.doc.nodeAt(targetPos)
            if (!node) return

            setIsOpen(false)

            // 先将光标移动到目标块的开头
            editor.chain().focus().setTextSelection(targetPos + 1).run()

            // 创建一个空 range（不删除任何内容，只是定位）
            const range = {
                from: targetPos + 1,
                to: targetPos + 1
            }

            // 执行命令 - 命令会调用 deleteRange，但因为 from===to，不会删除任何内容
            item.command({ editor, range })
        },
        [editor, targetPos, flatList]
    )

    // 计算菜单位置，确保不超出视口
    const getMenuStyle = useCallback(() => {
        const menuWidth = 280
        const menuHeight = 360
        const padding = 8

        let left = position.x
        let top = position.y

        // 防止超出右边界
        if (left + menuWidth > window.innerWidth - padding) {
            left = window.innerWidth - menuWidth - padding
        }

        // 防止超出下边界
        if (top + menuHeight > window.innerHeight - padding) {
            top = position.y - menuHeight
            if (top < padding) {
                top = padding
            }
        }

        return {
            position: 'fixed' as const,
            left: `${left}px`,
            top: `${top}px`,
            zIndex: 9999
        }
    }, [position])

    if (!isOpen) return null

    let renderIndex = 0

    return (
        <div
            ref={menuRef}
            style={getMenuStyle()}
            className="z-50 min-w-[280px] overflow-hidden rounded-lg border border-border bg-popover shadow-xl animate-in fade-in zoom-in-95 duration-100"
        >
            <div
                ref={scrollContainerRef}
                className="max-h-[320px] overflow-y-auto p-1 scrollbar-thin scrollbar-thumb-secondary scrollbar-track-transparent"
            >
                {Object.entries(groupedItems).map(([category, categoryItems], groupIndex) => (
                    <div key={category}>
                        <div className={cn(
                            "px-2 py-1.5 text-[10px] font-medium text-muted-foreground select-none",
                            groupIndex !== 0 && "mt-2 border-t border-border/40 pt-2"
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
                                        onMouseEnter={() => setSelectedIndex(itemIndex)}
                                        className={cn(
                                            'group flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm transition-colors',
                                            isSelected ? 'bg-secondary text-secondary-foreground' : 'hover:bg-secondary/50 text-foreground'
                                        )}
                                    >
                                        <div className="flex items-center gap-2">
                                            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border/50 bg-background shadow-sm text-[10px]">
                                                {item.icon}
                                            </div>
                                            <span className="font-medium text-xs">{item.title}</span>
                                        </div>
                                        {item.shortcut && (
                                            <span className="text-[10px] font-mono text-muted-foreground opacity-50">
                                                {item.shortcut}
                                            </span>
                                        )}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
