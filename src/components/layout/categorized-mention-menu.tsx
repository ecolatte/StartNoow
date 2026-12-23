'use client'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import * as React from 'react'
import {
    Bot,
    Wallet,
    ClipboardList,
    Scale,
    TrendingUp,
    Megaphone,
    ChevronRight,
    Plus,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { GLOBAL_ICONS } from '@/lib/icons'
import { getCategorizedMentions, type MentionItem, type CategorizedMentions } from '@/app/actions/mentions'
import { useUIStore } from '@/stores/ui-store'
import { PROJECT_STATUS_CONFIG } from '@/components/project/project-status-selector'
import type { ProjectStatus } from '@prisma/client'

export interface CategorizedMentionMenuRef {
    onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

interface CategorizedMentionMenuProps {
    query: string
    onSelect: (item: MentionItem) => void
    onClose: () => void
    selectedIndex: number
    onSelectedIndexChange: (index: number) => void
    onItemsCountChange?: (count: number) => void
    excludedCategories?: CategoryKey[]
    className?: string
}

// 虚拟员工专用图标映射
const AGENT_ICONS: Record<string, React.ElementType> = {
    'my-assistant': Bot,
    'project': ClipboardList,
    'legal': Scale,
    'operations': TrendingUp,
}

// 分组配置 - 使用全局图标
// 分组配置 - 使用全局图标
const CATEGORY_CONFIG = {
    tasks: {
        label: '任务',
        icon: GLOBAL_ICONS.tasks,
        desc: '待办事项'
    },
    projects: {
        label: '项目',
        icon: GLOBAL_ICONS.projects,
        desc: '项目管理'
    },
    documents: {
        label: '文档',
        icon: GLOBAL_ICONS.documents,
        desc: '知识库与文件'
    },
    members: {
        label: '成员',
        icon: GLOBAL_ICONS.members,
        desc: '团队成员'
    },
    clients: {
        label: '客户',
        icon: GLOBAL_ICONS.clients,
        desc: '客户与合作伙伴'
    },
    agents: {
        label: '智能成员',
        icon: GLOBAL_ICONS.agents,
        desc: '团队中的智能成员'
    },
} as const

type CategoryKey = keyof typeof CATEGORY_CONFIG

/**
 * 分类引用菜单组件
 * 支持两级导航：分类列表 -> 具体项列表
 */
export const CategorizedMentionMenu = React.forwardRef<CategorizedMentionMenuRef, CategorizedMentionMenuProps>(
    function CategorizedMentionMenu({
        query,
        onSelect,
        onClose,
        selectedIndex,
        onSelectedIndexChange,
        onItemsCountChange,
        excludedCategories = [],
        className,
    }, ref) {
        const [data, setData] = React.useState<CategorizedMentions | null>(null)
        const [isLoading, setIsLoading] = React.useState(true)
        const [activeCategory, setActiveCategory] = React.useState<CategoryKey | null>(null)
        const menuRef = React.useRef<HTMLDivElement>(null)
        const currentContext = useUIStore(state => state.currentContext)

        // 当 query 变化时，重置分类状态（如果有输入，直接显示搜索结果；无输入显示分类表）
        React.useEffect(() => {
            if (query) {
                setActiveCategory(null)
            }
        }, [query])

        // 获取数据
        React.useEffect(() => {
            let isMounted = true
            const fetchData = async () => {
                setIsLoading(true)
                try {
                    // Add 5s timeout to prevent infinite loading
                    const timeoutPromise = new Promise<never>((_, reject) =>
                        setTimeout(() => reject(new Error('Fetch timeout')), 5000)
                    )

                    const result = await Promise.race([
                        getCategorizedMentions(query, currentContext?.workspaceId),
                        timeoutPromise
                    ]) as CategorizedMentions

                    if (isMounted) {
                        setData(result)
                    }
                } catch (error) {
                    console.error('[CategorizedMentionMenu] Failed to fetch:', error)
                    // Keep data null on error
                } finally {
                    if (isMounted) {
                        setIsLoading(false)
                    }
                }
            }
            fetchData()

            return () => {
                isMounted = false
            }
        }, [query, currentContext?.workspaceId])

        // 计算当前显示的列表项
        const currentItems = React.useMemo(() => {
            if (!data) return []

            const allCategories: CategoryKey[] = ['tasks', 'projects', 'documents', 'members', 'clients', 'agents']
            const availableCategories = allCategories.filter(category =>
                !excludedCategories.includes(category) && (optionalFeaturesEnabled || category !== 'clients')
            )

            // 模式 1: 有搜索词 -> 显示所有匹配项
            if (query) {
                const items: MentionItem[] = []

                // 如果搜索词包含"新建"或"任务"，添加"新建任务"选项
                const lowerQuery = query.toLowerCase()
                if (lowerQuery.includes('新建') || lowerQuery.includes('任务') ||
                    lowerQuery.includes('create') || lowerQuery.includes('task')) {
                    items.push({
                        id: 'create-task',
                        type: 'create-task' as unknown as MentionItem['type'],
                        name: '新建任务',
                        meta: '创建一个新任务...',
                    } as MentionItem)
                }

                for (const cat of availableCategories) {
                    if (data[cat as keyof CategorizedMentions]) {
                        items.push(...data[cat as keyof CategorizedMentions])
                    }
                }
                return items
            }

            // 模式 2: 无搜索词，且选中了分类 -> 显示该分类下的项
            if (activeCategory) {
                const items = data[activeCategory] || []

                // 如果在任务分类下，添加"新建任务"选项
                if (activeCategory === 'tasks') {
                    return [
                        {
                            id: 'create-task',
                            type: 'create-task', // 自定义类型
                            name: '新建任务',
                            meta: '创建一个新任务...',
                        } as unknown as MentionItem,
                        ...items
                    ]
                }

                return items
            }

            // 模式 3: 无搜索词，未选分类 -> 显示分类列表 (作为伪 MentionItem)
            return Object.entries(CATEGORY_CONFIG)
                .filter(([key]) => availableCategories.includes(key as CategoryKey))
                .map(([key, config]) => ({
                    id: key,
                    type: 'category', // 伪类型
                    name: config.label,
                    meta: config.desc
                } as unknown as MentionItem))

        }, [data, query, activeCategory, excludedCategories])

        // 通知父组件项目数量变化
        React.useEffect(() => {
            onItemsCountChange?.(currentItems.length)
        }, [currentItems.length, onItemsCountChange])

        // 索引越界保护
        React.useEffect(() => {
            if (selectedIndex >= currentItems.length && currentItems.length > 0) {
                onSelectedIndexChange(0)
            }
        }, [currentItems.length, selectedIndex, onSelectedIndexChange])

        // 滚动跟随
        React.useEffect(() => {
            if (menuRef.current && currentItems.length > 0) {
                const selectedElement = menuRef.current.querySelector(`[data-index="${selectedIndex}"]`)
                selectedElement?.scrollIntoView({ block: 'nearest' })
            }
        }, [selectedIndex, currentItems.length])

        // 暴露键盘处理方法
        React.useImperativeHandle(ref, () => ({
            onKeyDown: ({ event }) => {
                const isSelectionKey = event.key === 'Enter' || event.key === 'Tab'

                if (currentItems.length === 0) {
                    return isSelectionKey
                }

                if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    onSelectedIndexChange((selectedIndex + currentItems.length - 1) % currentItems.length)
                    return true
                }

                if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    onSelectedIndexChange((selectedIndex + 1) % currentItems.length)
                    return true
                }

                if (isSelectionKey) {
                    event.preventDefault()
                    event.stopPropagation()

                    const item = currentItems[selectedIndex]
                    if (item) {
                        // 如果点击的是分类（在根菜单模式下）
                        if (!query && !activeCategory && (item.type as string) === 'category') {
                            const categoryId = item.id as CategoryKey
                            if (categoryId in CATEGORY_CONFIG) {
                                setActiveCategory(categoryId)
                                onSelectedIndexChange(0)
                            }
                            return true
                        }

                        onSelect(item)
                        // onClose call might be redundant if onSelect handles it, but keeps it safe
                        onClose()
                    }
                    return true
                }

                if (event.key === 'Backspace' && !query && activeCategory) {
                    setActiveCategory(null)
                    onSelectedIndexChange(0)
                    return true
                }

                return false
            },
        }))

        // 处理点击/选择
        const handleItemClick = (item: MentionItem) => {
            // 如果点击的是分类（在根菜单模式下）
            if (!query && !activeCategory) {
                const categoryId = item.id as CategoryKey
                // 使用 in 操作符检查 key 是否存在
                if (categoryId in CATEGORY_CONFIG) {
                    setActiveCategory(categoryId)
                    onSelectedIndexChange(0) // 重置索引
                }
                return
            }

            // 如果点击的是具体项
            onSelect(item)
            onClose()
        }

        const containerClass = className || "absolute bottom-full left-0 right-0 mb-1 z-20"

        if (isLoading) {
            return (
                <div className={containerClass}>
                    <div className="bg-popover border border-border rounded-lg shadow-lg p-3">
                        <div className="text-xs text-muted-foreground animate-pulse">加载中...</div>
                    </div>
                </div>
            )
        }

        if (!data || currentItems.length === 0) {
            return (
                <div className={containerClass}>
                    <div className="bg-popover border border-border rounded-lg shadow-lg p-3">
                        <div className="text-xs text-muted-foreground">无匹配结果</div>
                    </div>
                </div>
            )
        }

        return (
            <div className={containerClass}>
                <div
                    ref={menuRef}
                    className="bg-popover border border-border rounded-lg shadow-lg overflow-hidden max-h-[320px] overflow-y-auto py-1"
                >
                    {/* 标题栏 (仅在二级菜单显示) */}
                    {!query && activeCategory && (
                        <div className="flex items-center gap-1.5 px-2 py-1.5 mb-1 border-b text-xs font-medium text-muted-foreground bg-muted/30">
                            <button
                                onClick={() => setActiveCategory(null)}
                                className="hover:text-foreground transition-colors"
                            >
                                ← 返回
                            </button>
                            <span className="opacity-20">|</span>
                            <span>{CATEGORY_CONFIG[activeCategory].label}</span>
                        </div>
                    )}

                    {currentItems.map((item, index) => {
                        const isSelected = index === selectedIndex

                        // 图标逻辑
                        let ItemIcon: React.ElementType = GLOBAL_ICONS.documents

                        // 1. 分类列表视图
                        if (!query && !activeCategory && (item.type as string) === 'category') {
                            // Cast item.id to ensure type safety for indexing
                            const categoryId = item.id as CategoryKey
                            ItemIcon = CATEGORY_CONFIG[categoryId]?.icon || GLOBAL_ICONS.documents
                        }
                        // 2. 具体项视图
                        else {
                            if (item.type === 'agent') {
                                ItemIcon = AGENT_ICONS[item.id] || Bot
                            } else if ((item.type as string) === 'create-task') {
                                ItemIcon = Plus
                            } else if (item.type === 'project') {
                                ItemIcon = GLOBAL_ICONS.projects
                            } else if (item.type === 'task') {
                                ItemIcon = GLOBAL_ICONS.tasks
                            } else if (item.type === 'member') {
                                ItemIcon = item.id === 'all' ? Megaphone : GLOBAL_ICONS.member
                            } else if (item.type === 'client') {
                                ItemIcon = GLOBAL_ICONS.clients
                            } else {
                                // 文档或其他
                                ItemIcon = GLOBAL_ICONS.documents
                            }
                        }

                        const projectStatus = item.type === 'project' && typeof item.metadata?.status === 'string'
                            ? item.metadata.status as ProjectStatus
                            : null
                        const statusConfig = projectStatus ? PROJECT_STATUS_CONFIG[projectStatus] : null
                        const itemCode = typeof item.metadata?.code === 'string' || typeof item.metadata?.code === 'number'
                            ? String(item.metadata.code)
                            : null

                        return (
                            <button
                                key={`${item.type}-${item.id}`}
                                data-index={index}
                                onClick={() => handleItemClick(item)}
                                className={cn(
                                    "w-full flex items-center gap-2.5 px-3 py-1.5 text-left group",
                                    "transition-colors cursor-pointer",
                                    isSelected ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted/50"
                                )}
                            >
                                {/* Icon */}
                                {item.icon && item.type !== 'member' && (item.type as string) !== 'category' ? (
                                    <span className="text-sm shrink-0">{item.icon}</span>
                                ) : (
                                    <div className={cn(
                                        "flex items-center justify-center w-5 h-5 rounded-md",
                                        isSelected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                                    )}>
                                        {item.type === 'member' && item.icon ? (
                                            // User Avatar Image
                                            <img src={item.icon} className="w-full h-full rounded-md object-cover" alt="" />
                                        ) : (
                                            <ItemIcon className="w-3.5 h-3.5" />
                                        )}
                                    </div>
                                )}

                                {/* Info */}
                                <div className="flex-1 min-w-0 flex flex-col justify-center">
                                    <div className="text-xs font-medium truncate leading-none mb-0.5">
                                        {item.name}
                                    </div>
                                    {!query && !activeCategory && item.meta ? null : (
                                        statusConfig ? (
                                                    <div className={cn("flex items-center gap-1.5 mt-0.5", statusConfig.color)}>
                                                        <div className="[&>svg]:w-3 [&>svg]:h-3">{statusConfig.icon}</div>
                                                        <div className="text-[10px] leading-none opacity-90 font-medium">
                                                            {statusConfig.label}
                                                        </div>
                                                    </div>
                                        ) : (
                                            item.meta && (
                                                <div className="text-[10px] text-muted-foreground truncate leading-none opacity-80">
                                                    {item.meta}
                                                </div>
                                            )
                                        )
                                    )}
                                </div>

                                {/* Task/Project Code */}
                                {(item.type === 'task' || item.type === 'project') && itemCode && (
                                    <div className="text-xs text-muted-foreground font-mono ml-2 shrink-0">
                                        {itemCode}
                                    </div>
                                )}

                                {/* Arrow for categories - Only show on root level */}
                                {!query && !activeCategory && (
                                    <ChevronRight className={cn(
                                        "h-3.5 w-3.5 text-muted-foreground/50 transition-opacity",
                                        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                                    )} />
                                )}
                            </button>
                        )
                    })}
                </div>
            </div>
        )
    }
)
