'use client'

import * as React from 'react'
import { Send, Plus, Square, AtSign, ImageIcon, FileUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/stores/ui-store'
import TextareaAutosize from 'react-textarea-autosize'
import { CategorizedMentionMenu, type CategorizedMentionMenuRef } from '@/components/layout/categorized-mention-menu'
import { detectMentionTrigger, insertMention } from '@/components/layout/mention-menu'
import type { MentionEntity } from '@/lib/ai/mentions'
import type { MentionItem } from '@/app/actions/mentions'
import { processFile, type ProcessedFile } from '@/lib/utils/file-utils'
import { FileChipsContainer } from '@/components/layout/file-chips'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface ChatPanelInputProps {
    /** 发送消息回调 */
    onSend: (message: string, options?: {
        mentionedEntities?: MentionEntity[]
        attachedFiles?: ProcessedFile[]
    }) => void
    /** 是否正在加载 */
    isLoading?: boolean
    /** 停止生成回调 */
    onStop?: () => void
    /** 外部回填输入内容 */
    draftValue?: string
    /** 回填内容已应用 */
    onDraftApplied?: () => void
    /** 自定义类名 */
    className?: string
}

/**
 * ChatPanel 输入组件
 * - 支持 @mention
 * - 支持文件附件
 * - 简化版输入框
 */
export function ChatPanelInput({
    onSend,
    isLoading,
    onStop,
    draftValue,
    onDraftApplied,
    className,
}: ChatPanelInputProps) {
    const chatPanelOpen = useUIStore(state => state.chatPanelOpen)
    const [inputValue, setInputValue] = React.useState('')
    const [isFocused, setIsFocused] = React.useState(false)
    const inputRef = React.useRef<HTMLTextAreaElement>(null)

    // @ Mention 状态
    const [mentionMenuState, setMentionMenuState] = React.useState<{
        isOpen: boolean
        query: string
        startIndex: number
    }>({ isOpen: false, query: '', startIndex: -1 })
    const [mentionSelectedIndex, setMentionSelectedIndex] = React.useState(0)
    const [mentionedEntities, setMentionedEntities] = React.useState<MentionEntity[]>([])
    const mentionMenuRef = React.useRef<CategorizedMentionMenuRef>(null)

    // 文件附件状态
    const [attachedFiles, setAttachedFiles] = React.useState<ProcessedFile[]>([])
    const fileInputRef = React.useRef<HTMLInputElement>(null)

    // 监听聚焦事件（用于 Cmd+K 打开面板后自动聚焦）
    React.useEffect(() => {
        const handleFocusInput = () => {
            // 使用 setTimeout 确保面板已经渲染完成
            setTimeout(() => {
                inputRef.current?.focus()
            }, 50)
        }
        window.addEventListener('focus-chat-input', handleFocusInput)
        return () => window.removeEventListener('focus-chat-input', handleFocusInput)
    }, [])

    React.useEffect(() => {
        if (!chatPanelOpen) return

        const frameId = window.requestAnimationFrame(() => {
            inputRef.current?.focus()
        })

        return () => window.cancelAnimationFrame(frameId)
    }, [chatPanelOpen])

    React.useEffect(() => {
        if (draftValue === undefined) return
        setInputValue(draftValue)
        setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })
        setMentionedEntities([])
        setAttachedFiles([])
        onDraftApplied?.()

        window.requestAnimationFrame(() => {
            inputRef.current?.focus()
            const length = draftValue.length
            inputRef.current?.setSelectionRange(length, length)
        })
    }, [draftValue, onDraftApplied])

    // 处理输入变化，检测 @ 触发
    const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const value = e.target.value
        const cursorPos = e.target.selectionStart || 0
        setInputValue(value)

        // 检测 @ 触发
        const mentionTrigger = detectMentionTrigger(value, cursorPos)
        if (mentionTrigger.isTriggered) {
            setMentionMenuState({
                isOpen: true,
                query: mentionTrigger.query,
                startIndex: mentionTrigger.startIndex
            })
            setMentionSelectedIndex(0)
        } else {
            setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })
        }
    }

    // 处理 Mention 选中
    const handleMentionSelect = (item: MentionItem) => {
        if (!inputRef.current) return

        const entity: MentionEntity = {
            id: item.id,
            type: item.type as MentionEntity['type'],
            name: item.name,
            description: item.meta,
            metadata: item.metadata,
        }

        const cursorPos = inputRef.current.selectionStart || inputValue.length
        const { newText, newCursorPosition } = insertMention(
            inputValue,
            cursorPos,
            entity,
            mentionMenuState.startIndex
        )

        setInputValue(newText)
        setMentionedEntities(prev => [...prev, entity])
        setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })

        setTimeout(() => {
            if (inputRef.current) {
                inputRef.current.focus()
                inputRef.current.setSelectionRange(newCursorPosition, newCursorPosition)
            }
        }, 0)
    }

    // 处理文件选择
    const handleFileSelect = async (files: FileList | null) => {
        if (!files || files.length === 0) return

        for (const file of Array.from(files)) {
            try {
                const processed = await processFile(file)
                setAttachedFiles(prev => [...prev, processed])
            } catch (error) {
                console.error('[ChatPanelInput] Failed to process file:', error)
            }
        }
    }

    // 移除附件
    const handleRemoveFile = (fileId: string) => {
        setAttachedFiles(prev => prev.filter(f => f.id !== fileId))
    }

    const handleSubmit = async () => {
        if ((!inputValue.trim() && attachedFiles.length === 0) || isLoading) return
        onSend(inputValue, { mentionedEntities, attachedFiles })
        setInputValue('')
        setMentionedEntities([])
        setAttachedFiles([])

        // 保持输入框焦点
        setTimeout(() => {
            inputRef.current?.focus()
        }, 0)
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        // 如果 mention 菜单打开，优先处理菜单导航
        if (mentionMenuState.isOpen && mentionMenuRef.current) {
            const handled = mentionMenuRef.current.onKeyDown({ event: e.nativeEvent as KeyboardEvent })
            if (handled) {
                e.preventDefault()
                e.stopPropagation()
                return
            }
        }

        if (mentionMenuState.isOpen && (e.key === 'Enter' || e.key === 'Tab')) {
            e.preventDefault()
            e.stopPropagation()
            return
        }

        // Escape 关闭菜单
        if (e.key === 'Escape' && mentionMenuState.isOpen) {
            setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })
            e.preventDefault()
            return
        }

        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSubmit()
        }
    }

    return (
        <div className={cn('p-4', className)}>
            {/* 文件芯片显示 */}
            {attachedFiles.length > 0 && (
                <div className="mb-2">
                    <FileChipsContainer
                        files={attachedFiles}
                        onRemove={handleRemoveFile}
                    />
                </div>
            )}

            {/* @ Mention 菜单 */}
            <div className="relative">
                {mentionMenuState.isOpen && (
                    <CategorizedMentionMenu
                        ref={mentionMenuRef}
                        query={mentionMenuState.query}
                        onSelect={handleMentionSelect}
                        onClose={() => setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })}
                        selectedIndex={mentionSelectedIndex}
                        onSelectedIndexChange={setMentionSelectedIndex}
                        className="absolute bottom-full left-0 right-0 mb-2 z-50"
                    />
                )}

                {/* 输入框 */}
                <div className={cn(
                    'flex flex-col gap-0 px-3 py-2',
                    'bg-muted/30 rounded-xl',
                    'border border-border/50',
                    'transition-all duration-200',
                    isFocused && 'border-primary/30 bg-muted/50'
                )}>
                    {/* 隐藏的文件输入 */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        multiple
                        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.md,.csv"
                        onChange={(e) => handleFileSelect(e.target.files)}
                    />

                    {/* 输入框 */}
                    <TextareaAutosize
                        ref={inputRef}
                        value={inputValue}
                        onChange={handleInputChange}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        onKeyDown={handleKeyDown}
                        placeholder="输入消息..."
                        className={cn(
                            'w-full resize-none bg-transparent',
                            'text-sm placeholder:text-muted-foreground/60',
                            'focus:outline-none',
                            'min-h-[24px] max-h-[160px] leading-5'
                        )}
                        minRows={1}
                        maxRows={5}
                    />

                    <div className="flex items-center justify-between gap-2">
                        {/* + 按钮下拉菜单 */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    className="shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                                    title="添加附件"
                                >
                                    <Plus className="h-4 w-4" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-48">
                                <DropdownMenuItem onClick={() => {
                                    setInputValue(prev => prev + '@')
                                    inputRef.current?.focus()
                                }}>
                                    <AtSign className="mr-2 h-4 w-4" />
                                    <span>Mentions</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                                    <ImageIcon className="mr-2 h-4 w-4" />
                                    <span>上传图片</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                                    <FileUp className="mr-2 h-4 w-4" />
                                    <span>上传文件</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        {/* 发送/停止按钮 */}
                        {isLoading ? (
                            <button
                                type="button"
                                onClick={onStop}
                                className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-all duration-200"
                                title="停止生成"
                            >
                                <Square className="h-4 w-4" />
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleSubmit}
                                disabled={!inputValue.trim() && attachedFiles.length === 0}
                                className={cn(
                                    'shrink-0 flex h-8 w-8 items-center justify-center rounded-full transition-all duration-200',
                                    (inputValue.trim() || attachedFiles.length > 0)
                                        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                                        : 'text-muted-foreground/50 cursor-not-allowed'
                                )}
                            >
                                <Send className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
