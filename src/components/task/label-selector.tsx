'use client'

import * as React from 'react'
import { Tag, Check, Loader2, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { LABEL_COLORS, type LabelData } from '@/lib/constants/label-constants'
import { createLabel, deleteLabel } from '@/app/actions/label'

interface LabelSelectorProps {
    value: string[]
    onChange: (value: string[]) => void
    labels: LabelData[]
    workspaceId: string
    onLabelsChange?: () => void
    size?: 'sm' | 'default'
    className?: string
}

export function LabelSelector({
    value,
    onChange,
    labels,
    workspaceId,
    onLabelsChange,
    size = 'default',
    className
}: LabelSelectorProps) {
    const [open, setOpen] = React.useState(false)
    const [search, setSearch] = React.useState('')
    const [creating, setCreating] = React.useState(false)
    const [isComposing, setIsComposing] = React.useState(false)

    // 标签名称最大长度限制（8个字符）
    const MAX_LABEL_LENGTH = 8

    const selectedLabels = labels.filter(l => value.includes(l.id))

    const filteredLabels = labels.filter(l =>
        l.name.toLowerCase().includes(search.toLowerCase())
    )

    const toggleLabel = (labelId: string) => {
        if (value.includes(labelId)) {
            onChange(value.filter(id => id !== labelId))
        } else {
            onChange([...value, labelId])
        }
    }

    const createNewLabel = async (name: string) => {
        if (creating) return
        setCreating(true)
        try {
            // 优先使用未被占用的颜色
            const usedColors = labels.map(l => l.color)
            const availableColors = LABEL_COLORS.filter(c => !usedColors.includes(c))
            const randomColor = availableColors.length > 0
                ? availableColors[Math.floor(Math.random() * availableColors.length)]
                : LABEL_COLORS[Math.floor(Math.random() * LABEL_COLORS.length)]

            const result = await createLabel(workspaceId, name, randomColor)
            if (result.success && result.label) {
                onChange([...value, result.label.id])
                onLabelsChange?.()
                setSearch('')
            } else if (result.message === '标签名称已存在') {
                // 标签已存在，刷新列表以获取最新数据
                onLabelsChange?.()
                // 尝试在现有列表中查找并选中
                const existingLabel = labels.find(l => l.name.toLowerCase() === name.toLowerCase())
                if (existingLabel && !value.includes(existingLabel.id)) {
                    onChange([...value, existingLabel.id])
                }
                setSearch('')
            } else {
                console.error('Failed to create label:', result.message)
            }
        } catch (error) {
            console.error('Error creating label:', error)
        } finally {
            setCreating(false)
        }
    }

    const handleDeleteLabel = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation()
        e.preventDefault()
        // Optimistic update could be handled here if needed, but for now we rely on re-fetch
        try {
            const result = await deleteLabel(id)
            if (result.success) {
                onLabelsChange?.()
                if (value.includes(id)) {
                    onChange(value.filter(v => v !== id))
                }
            }
        } catch (error) {
            console.error('Failed to delete label', error)
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            // 如果正在输入法输入中，不处理
            if (isComposing || e.nativeEvent.isComposing) {
                return
            }

            e.preventDefault()
            e.stopPropagation()

            const trimmedSearch = search.trim()
            if (!trimmedSearch || creating) return

            // 1. Check strict match
            const exactMatch = labels.find(l => l.name.toLowerCase() === trimmedSearch.toLowerCase())
            if (exactMatch) {
                if (!value.includes(exactMatch.id)) {
                    toggleLabel(exactMatch.id)
                }
                setSearch('')
                return
            }

            // 2. Create new label
            void createNewLabel(trimmedSearch)
        }
    }

    // Reset search when closed
    React.useEffect(() => {
        if (!open) {
            setSearch('')
        }
    }, [open])

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size={size === 'sm' ? 'sm' : 'default'}
                    className={cn(
                        'gap-1.5 px-2 h-auto py-1',
                        size === 'sm' && 'min-h-7 text-xs',
                        className
                    )}
                >
                    {selectedLabels.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                            {selectedLabels.map(label => (
                                <span
                                    key={label.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
                                    style={{ backgroundColor: `${label.color}20`, color: label.color }}
                                >
                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: label.color }} />
                                    {label.name}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <>
                            <Tag className="h-4 w-4 text-muted-foreground rotate-90" />
                            <span className="hidden sm:inline text-muted-foreground">标签</span>
                        </>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-0" align="start">
                <div className="px-3 py-2 border-b">
                    <div className="relative">
                        <input
                            type="text"
                            placeholder="搜索或创建标签..."
                            value={search}
                            onChange={(e) => {
                                const newValue = e.target.value
                                // 输入法组合过程中不限制长度，允许拼音输入
                                if (isComposing) {
                                    setSearch(newValue)
                                } else {
                                    // 非输入法状态下限制长度
                                    if (newValue.length <= MAX_LABEL_LENGTH) {
                                        setSearch(newValue)
                                    }
                                }
                            }}
                            onKeyDown={handleKeyDown}
                            onCompositionStart={() => setIsComposing(true)}
                            onCompositionEnd={(e) => {
                                setIsComposing(false)
                                // 输入法结束时检查并截断超长内容
                                const target = e.target as HTMLInputElement
                                if (target.value.length > MAX_LABEL_LENGTH) {
                                    setSearch(target.value.slice(0, MAX_LABEL_LENGTH))
                                }
                            }}
                            autoFocus
                            className="w-full h-8 pr-8 text-sm bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 px-1.5 py-0.5 flex items-center justify-center">
                            {creating ? (
                                <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                            ) : (
                                <span className="border rounded text-[10px] text-muted-foreground px-1 pointer-events-none">↵</span>
                            )}
                        </div>
                    </div>
                    {search.length > 0 && (
                        <div className="text-[10px] text-muted-foreground mt-1 text-right">
                            {search.length}/{MAX_LABEL_LENGTH}
                        </div>
                    )}
                </div>

                <div className="max-h-60 overflow-y-auto p-0">
                    {filteredLabels.length === 0 && search && (
                        <button
                            className="flex w-full items-center gap-2 rounded-none px-3 py-2 text-sm hover:bg-accent transition-colors disabled:opacity-50"
                            onClick={() => createNewLabel(search.trim())}
                            disabled={creating}
                        >
                            {creating ? (
                                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" />
                            ) : (
                                <div className="w-3 h-3 shrink-0 rounded-full border border-dashed border-muted-foreground" />
                            )}
                            <span className="flex-1 text-left truncate">创建 &quot;{search}&quot;</span>
                            <span className="text-xs text-muted-foreground">↵</span>
                        </button>
                    )}

                    {filteredLabels.length === 0 && !search && (
                        <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                            无标签
                        </div>
                    )}

                    {filteredLabels.map((label) => (
                        <div
                            key={label.id}
                            onClick={() => toggleLabel(label.id)}
                            className={cn(
                                'group flex w-full items-center gap-2 rounded-none px-3 py-2 text-sm cursor-pointer',
                                'hover:bg-accent transition-colors'
                            )}
                        >
                            <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: label.color }}
                            />
                            <span className="flex-1 text-left truncate">{label.name}</span>
                            {value.includes(label.id) && (
                                <Check className="h-4 w-4 text-primary shrink-0" />
                            )}
                            <div
                                role="button"
                                className="opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/10 rounded transition-all ml-1"
                                onClick={(e) => handleDeleteLabel(e, label.id)}
                            >
                                <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                            </div>
                        </div>
                    ))}
                </div>
            </PopoverContent>
        </Popover>
    )
}
