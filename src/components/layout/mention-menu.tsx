"use client"

/**
 * MentionMenu 组件
 * 
 * @ 触发的实体选择菜单
 * 支持键盘导航和分组显示
 */

import * as React from "react"
import { Loader2, FileText, FolderKanban, User, CheckSquare, Building2, Bot, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { useEntitySearch, groupResultsByType } from "@/hooks/use-entity-search"
import type { MentionEntity, MentionType } from "@/lib/ai/mentions"
import { MENTION_LABELS, createMentionMarkdown } from "@/lib/ai/mentions"

// 图标映射
const TYPE_ICONS: Record<MentionType, React.ElementType> = {
    project: FolderKanban,
    document: FileText,
    user: User,
    task: CheckSquare,
    client: Building2,
    agent: Bot,
    member: Users
}

// 类型颜色
const TYPE_COLORS: Record<MentionType, string> = {
    project: "text-blue-600 bg-blue-50 dark:bg-blue-950/30",
    document: "text-purple-600 bg-purple-50 dark:bg-purple-950/30",
    user: "text-green-600 bg-green-50 dark:bg-green-950/30",
    task: "text-amber-600 bg-amber-50 dark:bg-amber-950/30",
    client: "text-orange-600 bg-orange-50 dark:bg-orange-950/30",
    agent: "text-pink-600 bg-pink-50 dark:bg-pink-950/30",
    member: "text-cyan-600 bg-cyan-50 dark:bg-cyan-950/30"
}

interface MentionMenuProps {
    /** 搜索查询（@ 后的文本） */
    query: string
    /** 选择实体回调 */
    onSelect: (entity: MentionEntity) => void
    /** 关闭菜单回调 */
    onClose: () => void
    /** 当前选中索引 */
    selectedIndex: number
    /** 更新选中索引 */
    onSelectedIndexChange: (index: number) => void
    /** 搜索结果变化回调 */
    onResultsChange?: (results: MentionEntity[]) => void
    /** 菜单位置 */
    position?: { top: number; left: number }
    /** 工作区 ID */
    workspaceId?: string
}

export function MentionMenu({
    query,
    onSelect,
    onClose,
    selectedIndex,
    onSelectedIndexChange,
    onResultsChange,
    position,
    workspaceId
}: MentionMenuProps) {
    // 使用 useEntitySearch 进行搜索
    const { results: searchResults, isLoading: searching, search } = useEntitySearch({
        workspaceId,
        enabled: true
    })

    // 当 query 变化时触发搜索
    React.useEffect(() => {
        search(query)
    }, [query, search])

    // 扁平化结果用于键盘导航
    const flatResults = React.useMemo(() => {
        return searchResults || []
    }, [searchResults])

    // 通知父组件搜索结果变化
    React.useEffect(() => {
        onResultsChange?.(flatResults)
    }, [flatResults, onResultsChange])

    // 分组显示
    const groupedResults = React.useMemo(() => {
        return groupResultsByType(flatResults)
    }, [flatResults])

    // 确保选中索引在有效范围内
    React.useEffect(() => {
        if (flatResults.length > 0 && selectedIndex >= flatResults.length) {
            onSelectedIndexChange(0)
        }
    }, [flatResults.length, selectedIndex, onSelectedIndexChange])

    // 空状态
    if (!query) {
        return (
            <MentionMenuContainer position={position}>
                <div className="p-3 text-center text-sm text-muted-foreground">
                    输入关键词搜索项目、文档、成员或任务
                </div>
            </MentionMenuContainer>
        )
    }

    // 加载状态
    if (searching && flatResults.length === 0) {
        return (
            <MentionMenuContainer position={position}>
                <div className="p-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>搜索中...</span>
                </div>
            </MentionMenuContainer>
        )
    }

    // 无结果
    if (!searching && flatResults.length === 0) {
        return (
            <MentionMenuContainer position={position}>
                <div className="p-3 text-center text-sm text-muted-foreground">
                    未找到匹配的实体
                </div>
            </MentionMenuContainer>
        )
    }

    // 计算每个实体在扁平列表中的索引
    let currentFlatIndex = 0

    return (
        <MentionMenuContainer position={position}>
            <div className="py-1 max-h-64 overflow-y-auto">
                {(Object.keys(groupedResults) as MentionType[]).map((type) => {
                    const entities = groupedResults[type]
                    if (!entities || entities.length === 0) return null

                    const startIndex = currentFlatIndex
                    currentFlatIndex += entities.length

                    return (
                        <div key={type}>
                            {/* 分组标题 */}
                            <div className="px-3 py-1.5 text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                                {MENTION_LABELS[type]}
                            </div>

                            {/* 实体列表 */}
                            {entities.map((entity, idx) => {
                                const flatIndex = startIndex + idx
                                const isSelected = flatIndex === selectedIndex
                                const Icon = TYPE_ICONS[type]

                                return (
                                    <button
                                        key={entity.id}
                                        type="button"
                                        onClick={() => onSelect(entity)}
                                        onMouseEnter={() => onSelectedIndexChange(flatIndex)}
                                        className={cn(
                                            "w-full flex items-center gap-2.5 px-3 py-2 text-left",
                                            "transition-colors",
                                            isSelected
                                                ? "bg-accent text-accent-foreground"
                                                : "hover:bg-accent/50"
                                        )}
                                    >
                                        {/* 图标 */}
                                        <div className={cn(
                                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                                            TYPE_COLORS[type]
                                        )}>
                                            <Icon className="h-3.5 w-3.5" />
                                        </div>

                                        {/* 内容 */}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium truncate">
                                                {entity.name}
                                            </p>
                                            {entity.description && (
                                                <p className="text-xs text-muted-foreground truncate">
                                                    {entity.description}
                                                </p>
                                            )}
                                        </div>

                                        {/* 类型标签 */}
                                        <span className={cn(
                                            "text-[10px] px-1.5 py-0.5 rounded",
                                            TYPE_COLORS[type]
                                        )}>
                                            {entity.icon}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    )
                })}
            </div>

            {/* 底部提示 */}
            <div className="px-3 py-1.5 border-t border-border/40 bg-muted/30">
                <p className="text-[10px] text-muted-foreground">
                    <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">↑↓</kbd>
                    {' 导航 · '}
                    <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Enter</kbd>
                    {' 选择 · '}
                    <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Esc</kbd>
                    {' 关闭'}
                </p>
            </div>
        </MentionMenuContainer>
    )
}

// 菜单容器
function MentionMenuContainer({
    children,
    position
}: {
    children: React.ReactNode
    position?: { top: number; left: number }
}) {
    return (
        <div
            className={cn(
                "absolute z-50 w-72",
                "rounded-lg border border-border/60 bg-popover shadow-lg",
                "overflow-hidden"
            )}
            style={position ? {
                top: position.top,
                left: position.left
            } : {
                bottom: '100%',
                left: 0,
                marginBottom: '8px'
            }}
        >
            {children}
        </div>
    )
}

/**
 * 检测输入中的 @ 触发
 * 返回 @ 后的搜索词和 @ 的位置
 */
export function detectMentionTrigger(text: string, cursorPosition: number): {
    isTriggered: boolean
    query: string
    startIndex: number
} {
    // 从光标位置往前找 @
    const beforeCursor = text.slice(0, cursorPosition)
    const atIndex = beforeCursor.lastIndexOf('@')

    if (atIndex === -1) {
        return { isTriggered: false, query: '', startIndex: -1 }
    }

    // 检查 @ 是否在单词开头（前面是空格或开头）
    if (atIndex > 0 && !/\s/.test(beforeCursor[atIndex - 1])) {
        return { isTriggered: false, query: '', startIndex: -1 }
    }

    // 提取 @ 后的文本（到光标位置）
    const query = beforeCursor.slice(atIndex + 1)

    // 如果 query 中包含空格，说明 @ 已经结束
    if (query.includes(' ')) {
        return { isTriggered: false, query: '', startIndex: -1 }
    }

    return {
        isTriggered: true,
        query,
        startIndex: atIndex
    }
}

/**
 * 将选中的实体插入到文本中
 * 输入框显示: @Name（纯文本，用户友好）
 * 发送时会通过 mentionedEntities 注入上下文
 */
export function insertMention(
    text: string,
    cursorPosition: number,
    entity: MentionEntity,
    atStartIndex: number
): {
    newText: string
    newCursorPosition: number
} {
    // 只插入纯文本 @Name，不插入 Markdown 链接
    // 这样用户在输入框中看到的是友好的 @项目名 格式
    const mentionText = `@${entity.name}`
    const beforeAt = text.slice(0, atStartIndex)
    const afterCursor = text.slice(cursorPosition)

    const newText = beforeAt + mentionText + ' ' + afterCursor
    const newCursorPosition = beforeAt.length + mentionText.length + 1

    return { newText, newCursorPosition }
}

/**
 * 将消息中的 @Name 转换为 Markdown 链接格式（用于消息渲染）
 * 需要提供 mentionedEntities 列表来查找 ID
 */
export function convertMentionsToMarkdown(
    text: string,
    mentionedEntities: MentionEntity[]
): string {
    if (mentionedEntities.length === 0) return text

    let result = text
    for (const entity of mentionedEntities) {
        // 匹配 @Name 格式（确保是完整的单词）
        const regex = new RegExp(`@${escapeRegExp(entity.name)}(?=\\s|$|[，。！？、：；])`, 'g')
        const markdown = createMentionMarkdown(entity.type, entity.id, entity.name)
        result = result.replace(regex, markdown)
    }
    return result
}

// 转义正则特殊字符
function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
