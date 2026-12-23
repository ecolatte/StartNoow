'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Editor } from '@tiptap/react'
import { Sparkles, Languages, FileText, Scissors, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type AICommand = 'polish' | 'translate' | 'expand' | 'shorten'

interface AiBubbleMenuProps {
    editor: Editor | null
    onAICommand?: (command: AICommand, selectedText: string) => Promise<string>
}

const AI_COMMANDS = [
    { id: 'polish' as AICommand, label: '润色', icon: Sparkles },
    { id: 'translate' as AICommand, label: '翻译', icon: Languages },
    { id: 'expand' as AICommand, label: '扩写', icon: FileText },
    { id: 'shorten' as AICommand, label: '精简', icon: Scissors },
]

export function AiBubbleMenu({ editor, onAICommand }: AiBubbleMenuProps) {
    const menuRef = useRef<HTMLDivElement>(null)
    const [isVisible, setIsVisible] = useState(false)
    const [position, setPosition] = useState({ top: 0, left: 0 })
    const [isProcessing, setIsProcessing] = useState(false)
    const [activeCommand, setActiveCommand] = useState<AICommand | null>(null)

    // 监听选区变化
    useEffect(() => {
        if (!editor) return

        const updateMenu = () => {
            const { from, to } = editor.state.selection
            const text = editor.state.doc.textBetween(from, to, ' ')

            if (text.length > 0 && !isProcessing) {
                // 获取选区的 DOM 位置
                const { view } = editor
                const start = view.coordsAtPos(from)
                const end = view.coordsAtPos(to)

                // 计算菜单位置（选区上方居中）
                const menuWidth = 280 // 估算菜单宽度
                const left = (start.left + end.left) / 2 - menuWidth / 2
                const top = start.top - 50 // 在选区上方

                setPosition({
                    top: Math.max(10, top),
                    left: Math.max(10, left),
                })
                setIsVisible(true)
            } else {
                setIsVisible(false)
            }
        }

        editor.on('selectionUpdate', updateMenu)
        editor.on('blur', () => {
            // 延迟隐藏，允许点击菜单按钮
            setTimeout(() => {
                if (!menuRef.current?.contains(document.activeElement)) {
                    setIsVisible(false)
                }
            }, 200)
        })

        return () => {
            editor.off('selectionUpdate', updateMenu)
        }
    }, [editor, isProcessing])

    const handleCommand = useCallback(async (command: AICommand) => {
        if (!editor || !onAICommand || isProcessing) return

        const { from, to } = editor.state.selection
        const selectedText = editor.state.doc.textBetween(from, to, ' ')

        if (!selectedText.trim()) return

        setIsProcessing(true)
        setActiveCommand(command)
        setIsVisible(false) // 隐藏菜单

        try {
            // 调用 AI 处理
            const result = await onAICommand(command, selectedText)

            if (result) {
                // 替换选中的文本
                editor
                    .chain()
                    .focus()
                    .deleteRange({ from, to })
                    .insertContentAt(from, result)
                    .run()
            }
        } catch (error) {
            console.error('AI command failed:', error)
        } finally {
            setIsProcessing(false)
            setActiveCommand(null)
        }
    }, [editor, onAICommand, isProcessing])

    if (!isVisible || !editor) return null

    return (
        <div
            ref={menuRef}
            className={cn(
                'fixed z-50 flex items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1.5 shadow-xl',
                'border border-zinc-700',
                'animate-in fade-in-0 zoom-in-95 duration-100'
            )}
            style={{
                top: position.top,
                left: position.left,
            }}
        >
            {AI_COMMANDS.map((cmd) => {
                const Icon = cmd.icon
                const isActive = activeCommand === cmd.id

                return (
                    <button
                        key={cmd.id}
                        onClick={() => handleCommand(cmd.id)}
                        disabled={isProcessing}
                        className={cn(
                            'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium',
                            'text-zinc-300 transition-colors',
                            'hover:bg-zinc-800 hover:text-white',
                            'disabled:opacity-50 disabled:cursor-not-allowed',
                            isActive && 'bg-zinc-800 text-white'
                        )}
                    >
                        {isActive ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <Icon className="h-3.5 w-3.5" />
                        )}
                        <span>{cmd.label}</span>
                    </button>
                )
            })}
        </div>
    )
}
