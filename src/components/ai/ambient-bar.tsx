"use client"

import * as React from "react"
import { Send, Plus, Square, Loader2, AtSign, ImageIcon, FileUp, PanelRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { useUIStore } from "@/stores/ui-store"
import { useSharedAiChat } from "@/contexts/ai-chat-context"

import TextareaAutosize from 'react-textarea-autosize'
import { useClientToolExecutor } from "@/components/layout/client-tool-executor"
import { CategorizedMentionMenu, type CategorizedMentionMenuRef } from "@/components/layout/categorized-mention-menu"
import { detectMentionTrigger, insertMention } from "@/components/layout/mention-menu"
import type { MentionEntity } from "@/lib/ai/mentions"
import type { MentionItem } from "@/app/actions/mentions"
import { processFile, type ProcessedFile } from "@/lib/utils/file-utils"
import { FileChipsContainer } from "@/components/layout/file-chips"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

// ============================================
// Ambient AI Bar - 底部悬浮输入框
// 参考 Linear 风格的渐变光晕效果
// 整合 AI 聊天功能
// 当右侧面板打开时隐藏，输入框移至面板中
// ============================================

interface AmbientBarProps {
    className?: string
}

export function AmbientBar({ className }: AmbientBarProps) {
    const [inputValue, setInputValue] = React.useState("")
    const [isFocused, setIsFocused] = React.useState(false)
    const [isWritingToDoc, setIsWritingToDoc] = React.useState(false)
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

    const {
        pendingAiMessage,
        setPendingAiMessage,
        setPendingAiIdentity,
        chatPanelOpen,
        openChatPanel,
    } = useUIStore()

    // 使用共享的 AI Chat 状态
    const {
        messages,
        setMessages,
        isLoading,
        isThinking,
        sendMessage,
        stopGeneration,
    } = useSharedAiChat()

    // 🔗 集成客户端工具执行器 (Use existing Hook)
    // 这将自动监听 messages 中的工具调用并执行前端逻辑（如 manipulateDocument）
    // 传入 setMessages 以便工具执行后更新状态
    useClientToolExecutor(messages, (toolName, result) => {
        // 工具执行后的回调
        if (toolName === 'updateDocumentContent' || toolName === 'manipulateDocument') {
            // 显示正在写入状态
            setIsWritingToDoc(true)
            setTimeout(() => setIsWritingToDoc(false), 2000)
        }
    }, setMessages)

    // 自动升级逻辑：当产生对话后自动展开右侧面板
    // 阈值为1：用户发送第1条消息即打开
    const AUTO_UPGRADE_THRESHOLD = 1
    const prevMessageCountRef = React.useRef(messages.length)

    React.useEffect(() => {
        // 只有当消息数量增加，并且达到或超过阈值时才自动打开
        if (messages.length > prevMessageCountRef.current &&
            messages.length >= AUTO_UPGRADE_THRESHOLD &&
            !chatPanelOpen) {
            openChatPanel()
        }
        prevMessageCountRef.current = messages.length
    }, [messages.length, chatPanelOpen, openChatPanel])

    // 处理 pending 消息
    React.useEffect(() => {
        if (pendingAiMessage && !chatPanelOpen) {
            setInputValue(pendingAiMessage)
            setPendingAiMessage(null)
            setPendingAiIdentity(null)
            inputRef.current?.focus()
        }
    }, [chatPanelOpen, pendingAiMessage, setPendingAiIdentity, setPendingAiMessage])

    // 全局快捷键 Cmd/Ctrl + K 打开右侧对话框
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault()
                // 打开右侧对话框并聚焦输入框
                openChatPanel()
                window.dispatchEvent(new CustomEvent('focus-chat-input'))
            }
            // Escape 取消聚焦（仅在底部输入框聚焦时生效）
            if (e.key === 'Escape' && isFocused && !chatPanelOpen) {
                inputRef.current?.blur()
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [isFocused, chatPanelOpen, openChatPanel])

    // 监听 AI 发送消息事件
    React.useEffect(() => {
        const handleAiSendMessage = (event: CustomEvent<{ message: string }>) => {
            const { message } = event.detail
            sendMessage(message)
        }

        window.addEventListener('ai-send-message', handleAiSendMessage as EventListener)
        return () => {
            window.removeEventListener('ai-send-message', handleAiSendMessage as EventListener)
        }
    }, [sendMessage])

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

        // 转换 MentionItem 为 MentionEntity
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

        // 恢复焦点并设置光标位置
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
                console.error('[AmbientBar] Failed to process file:', error)
            }
        }
    }

    // 移除附件
    const handleRemoveFile = (fileId: string) => {
        setAttachedFiles(prev => prev.filter(f => f.id !== fileId))
    }

    const handleSubmit = async () => {
        const trimmedVal = inputValue.trim()
        if ((!trimmedVal && attachedFiles.length === 0) || isLoading) return

        // 🔹 检查是否是显式的打开面板指令
        const openCommands = ['展开对话框', '打开对话框', '打开右侧对话框', '展开右侧', '打开面板', '展开面板']
        if (openCommands.some(cmd => trimmedVal === cmd || trimmedVal === cmd + '。')) {
            openChatPanel()
            setInputValue("")
            return
        }

        // 保存当前输入值（用于发送消息）
        const messageToSend = inputValue
        const entitiesToSend = mentionedEntities
        const filesToSend = attachedFiles

        // 立即打开右侧对话面板并清空输入状态
        openChatPanel()
        setInputValue("")
        setMentionedEntities([])
        setAttachedFiles([])

        // 发送消息（使用保存的值）
        await sendMessage(messageToSend, { mentionedEntities: entitiesToSend, attachedFiles: filesToSend })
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

    const handleStop = () => {
        stopGeneration()
    }

    // 是否显示增强的光晕效果
    const showGlow = isFocused || isThinking || isLoading

    // 当面板打开时，不渲染 AmbientBar（输入框移至面板中）
    if (chatPanelOpen) {
        return null
    }

    return (
        <>



            <div className={cn(
                // 绝对定位在父容器（圆角卡片）底部居中
                // 提高 z-index 确保在渐变层之上
                "absolute bottom-2 left-1/2 -translate-x-1/2 z-40",
                "w-full max-w-[520px] px-4",
                className
            )}>


                {/* 输入框容器 */}
                <div className="relative">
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
                    {/* 渐变光晕背景层 */}
                    <div
                        className={cn(
                            "absolute inset-0 -z-10 rounded-2xl transition-all duration-500",
                            showGlow ? "opacity-100" : "opacity-60"
                        )}
                        style={{
                            background: 'linear-gradient(90deg, rgba(168,85,247,0.15) 0%, rgba(59,130,246,0.15) 50%, rgba(236,72,153,0.15) 100%)',
                            filter: showGlow ? 'blur(20px)' : 'blur(12px)',
                            transform: 'scale(1.05)',
                        }}
                    />

                    {/* 动态渐变边框 */}
                    <div
                        className={cn(
                            "absolute inset-0 -z-10 rounded-2xl transition-opacity duration-300",
                            showGlow ? "opacity-100" : "opacity-0"
                        )}
                        style={{
                            background: 'linear-gradient(90deg, #A855F7, #3B82F6, #EC4899, #A855F7)',
                            backgroundSize: '300% 100%',
                            animation: showGlow ? 'gradient-shift 3s ease infinite' : 'none',
                            padding: '1px',
                            borderRadius: '1rem',
                        }}
                    >
                        <div className="w-full h-full bg-background rounded-2xl" />
                    </div>

                    {/* 主输入框 */}
                    <div className={cn(
                        "relative flex items-end gap-2 px-4 py-3",
                        "bg-background/95 backdrop-blur-sm",
                        "rounded-2xl border border-border/50",
                        "shadow-lg shadow-black/5 dark:shadow-black/20",
                        "transition-all duration-200",
                        isFocused && "border-primary/30"
                    )}>
                        {/* + 按钮下拉菜单 */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    className="shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                                    title="添加附件"
                                    disabled={isLoading}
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
                            placeholder="直接输入消息，@引用任务或项目 (⌘K 唤起)"
                            disabled={isLoading}
                            className={cn(
                                "flex-1 resize-none bg-transparent",
                                "text-sm placeholder:text-muted-foreground/60",
                                "focus:outline-none",
                                "min-h-[24px] max-h-[120px]",
                                isLoading && "opacity-50"
                            )}
                            minRows={1}
                            maxRows={5}
                        />

                        {/* 发送/停止/展开按钮 */}
                        {isLoading ? (
                            <button
                                onClick={handleStop}
                                className="shrink-0 p-1.5 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-all duration-200"
                                title="停止生成"
                            >
                                <Square className="h-4 w-4" />
                            </button>
                        ) : inputValue.trim() || attachedFiles.length > 0 ? (
                            <button
                                onClick={handleSubmit}
                                className={cn(
                                    "shrink-0 p-1.5 rounded-lg transition-all duration-200",
                                    "bg-primary text-primary-foreground hover:bg-primary/90"
                                )}
                                title="发送消息"
                            >
                                <Send className="h-4 w-4" />
                            </button>
                        ) : (
                            <button
                                onClick={openChatPanel}
                                className={cn(
                                    "shrink-0 p-1.5 rounded-lg transition-all duration-200",
                                    "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                                )}
                                title="展开对话"
                            >
                                <PanelRight className="h-4 w-4" />
                            </button>
                        )}
                    </div>

                </div>



                {/* CSS 动画 */}
                <style jsx global>{`
                @keyframes gradient-shift {
                    0% { background-position: 0% 50%; }
                    50% { background-position: 100% 50%; }
                    100% { background-position: 0% 50%; }
                }
                `}</style>
            </div>
        </>
    )
}
