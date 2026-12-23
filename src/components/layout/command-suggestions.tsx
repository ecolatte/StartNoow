"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
    FilePlus, ListPlus, Wallet, FolderKanban, FileText, Upload, LayoutDashboard,
    type LucideIcon
} from "lucide-react"
import { cn } from "@/lib/utils"
import { matchCommands, type Command, type CommandAction } from "@/lib/ai/commands"

// Icon 映射
const ICON_MAP: Record<string, LucideIcon> = {
    FilePlus,
    ListPlus,
    Wallet,
    FolderKanban,
    FileText,
    Upload,
    LayoutDashboard,
}

interface CommandSuggestionsProps {
    inputValue: string
    onSelect: (command: Command) => void
    onClose: () => void
    selectedIndex: number
    onSelectedIndexChange: (index: number) => void
}

export function CommandSuggestions({
    inputValue,
    onSelect,
    onClose,
    selectedIndex,
    onSelectedIndexChange,
}: CommandSuggestionsProps) {
    const suggestions = React.useMemo(() => matchCommands(inputValue), [inputValue])

    // 当建议列表变化时，重置选中索引
    React.useEffect(() => {
        if (suggestions.length > 0 && selectedIndex >= suggestions.length) {
            onSelectedIndexChange(0)
        }
    }, [suggestions.length, selectedIndex, onSelectedIndexChange])

    if (suggestions.length === 0) {
        return null
    }

    return (
        <div className="absolute bottom-full left-0 right-0 mb-2 z-50">
            <div className={cn(
                "rounded-lg border border-border/60 bg-popover shadow-lg",
                "overflow-hidden"
            )}>
                <div className="px-2 py-1.5 border-b border-border/40">
                    <p className="text-[10px] text-muted-foreground">
                        快捷指令 · 按 <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Tab</kbd> 或 <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Enter</kbd> 选择
                    </p>
                </div>
                <div className="py-1">
                    {suggestions.map((cmd, index) => {
                        const Icon = ICON_MAP[cmd.icon] || FileText
                        const isSelected = index === selectedIndex

                        return (
                            <button
                                key={cmd.id}
                                type="button"
                                onClick={() => onSelect(cmd)}
                                onMouseEnter={() => onSelectedIndexChange(index)}
                                className={cn(
                                    "w-full flex items-center gap-2 px-2 py-1.5 text-left",
                                    "transition-colors",
                                    isSelected
                                        ? "bg-accent text-accent-foreground"
                                        : "hover:bg-accent/50"
                                )}
                            >
                                <div className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
                                    isSelected ? "bg-primary/10" : "bg-muted"
                                )}>
                                    <Icon className="h-3.5 w-3.5" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium truncate">{cmd.label}</p>
                                </div>
                            </button>
                        )
                    })}
                </div>
            </div>
        </div>
    )
}

// Hook: 处理指令执行
export function useCommandExecution() {
    const router = useRouter()
    const [dialogState, setDialogState] = React.useState<{
        createTask: boolean
        importFile: boolean
    }>({
        createTask: false,
        importFile: false,
    })

    const executeCommand = React.useCallback((action: CommandAction) => {
        switch (action.type) {
            case 'navigate':
                router.push(action.path)
                break
            case 'ai-message':
                // 触发 AI 消息发送事件
                window.dispatchEvent(new CustomEvent('ai-send-message', {
                    detail: { message: action.message }
                }))
                break
            case 'dialog':
                if (action.dialog === 'create-task') {
                    setDialogState(prev => ({ ...prev, createTask: true }))
                } else if (action.dialog === 'import-file') {
                    setDialogState(prev => ({ ...prev, importFile: true }))
                }
                break
            case 'custom':
                // 预留自定义处理
                console.log('Custom action:', action.handler)
                break
        }
    }, [router])

    const closeDialog = React.useCallback((dialog: 'createTask' | 'importFile') => {
        setDialogState(prev => ({ ...prev, [dialog]: false }))
    }, [])

    return {
        executeCommand,
        dialogState,
        closeDialog,
    }
}
