'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface BreadcrumbItem {
    label: string
    href?: string
    onClick?: () => void
    description?: string
    /** 是否可编辑（点击后变为输入框） */
    editable?: boolean
    /** 编辑完成后的回调 */
    onEdit?: (newValue: string) => void
}

interface WorkspaceBreadcrumbProps {
    /** 面包屑项列表 - 使用此属性可完全自定义面包屑 */
    items?: BreadcrumbItem[]
    /** 项目名称（可选，如果有） - 兼容旧 API */
    projectName?: string | null
    /** 页面名称 - 兼容旧 API */
    pageName?: string
    /** 工作区名称（已废弃，不再显示） */
    workspaceName?: string | null
    /** 二级页面名称（可选） - 兼容旧 API */
    subPageName?: string
    /** 额外的面包屑项 - 兼容旧 API */
    extraItems?: BreadcrumbItem[]
    /** 右侧内容（如保存状态等） */
    rightContent?: React.ReactNode
    /** 自定义类名 */
    className?: string
}

// 截断文本的辅助函数
const truncateText = (text: string, maxLength: number = 25): string => {
    return text.length > maxLength ? text.slice(0, maxLength) + '...' : text
}

/**
 * 工作区面包屑组件
 *
 * 新用法：通过 items 属性直接指定面包屑
 * 旧用法：通过 projectName / pageName 等属性自动构建
 */
export function WorkspaceBreadcrumb({
    items: customItems,
    projectName,
    pageName,
    subPageName,
    extraItems,
    rightContent,
    className,
}: WorkspaceBreadcrumbProps) {
    const router = useRouter()

    // 构建面包屑项
    const items: BreadcrumbItem[] = React.useMemo(() => {
        // 如果提供了自定义 items，直接使用
        if (customItems && customItems.length > 0) {
            return customItems
        }

        // 兼容旧 API：自动构建面包屑
        const result: BreadcrumbItem[] = []

        // 注意：不再显示工作区名称

        // 项目
        if (projectName) {
            result.push({ label: projectName })
        }

        // 页面
        if (pageName) {
            result.push({ label: pageName })
        }

        // 二级页面
        if (subPageName) {
            result.push({ label: subPageName })
        }

        // 额外项
        if (extraItems) {
            result.push(...extraItems)
        }

        return result
    }, [customItems, projectName, pageName, subPageName, extraItems])

    // 可编辑项的状态
    const [editingIndex, setEditingIndex] = React.useState<number | null>(null)
    const [editingValue, setEditingValue] = React.useState('')
    const inputRef = React.useRef<HTMLInputElement>(null)

    // 开始编辑
    const handleStartEdit = (index: number, label: string) => {
        setEditingIndex(index)
        setEditingValue(label)
    }

    // 保存编辑
    const handleSaveEdit = (item: BreadcrumbItem) => {
        if (editingValue.trim() && editingValue !== item.label && item.onEdit) {
            item.onEdit(editingValue.trim())
        }
        setEditingIndex(null)
        setEditingValue('')
    }

    // 取消编辑
    const handleCancelEdit = () => {
        setEditingIndex(null)
        setEditingValue('')
    }

    // 自动聚焦输入框
    React.useEffect(() => {
        if (editingIndex !== null && inputRef.current) {
            inputRef.current.focus()
            inputRef.current.select()
        }
    }, [editingIndex])

    return (
        <div data-testid="workspace-breadcrumb" className={cn("flex min-w-0 w-full items-center gap-3", className)}>
            <nav className="flex min-w-0 flex-1 items-center gap-1 text-sm">
                {items.map((item, index) => (
                    <React.Fragment key={index}>
                        {index > 0 && (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                        )}
                        {editingIndex === index ? (
                            <input
                                ref={inputRef}
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                onBlur={() => handleSaveEdit(item)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveEdit(item)
                                    if (e.key === 'Escape') handleCancelEdit()
                                }}
                                className="h-6 w-48 text-sm font-medium px-1 py-0 border border-border rounded bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
                            />
                        ) : item.onClick || item.href ? (
                            <div className="flex items-baseline gap-2 min-w-0">
                                <button
                                    onClick={() => {
                                        if (item.onClick) {
                                            item.onClick()
                                            return
                                        }
                                        if (item.href) {
                                            router.push(item.href)
                                        }
                                    }}
                                    className={cn(
                                        "hover:text-foreground transition-colors cursor-pointer max-w-[200px] truncate",
                                        index === items.length - 1
                                            ? "text-foreground font-medium"
                                            : "text-muted-foreground hover:underline"
                                    )}
                                    title={item.label}
                                >
                                    {truncateText(item.label)}
                                </button>
                                {item.description && (
                                    <span className="text-xs text-muted-foreground font-normal truncate">
                                        {item.description}
                                    </span>
                                )}
                            </div>
                        ) : item.editable ? (
                            <span
                                onClick={() => handleStartEdit(index, item.label)}
                                className={cn(
                                    "max-w-[200px] truncate cursor-text hover:bg-accent hover:text-accent-foreground rounded px-1.5 -ml-1.5 transition-colors",
                                    index === items.length - 1
                                        ? "text-foreground font-medium"
                                        : "text-muted-foreground"
                                )}
                                title={item.label}
                            >
                                {truncateText(item.label)}
                            </span>
                        ) : (
                            <div className="flex items-baseline gap-2 min-w-0">
                                <span
                                    className={cn(
                                        "max-w-[200px] truncate",
                                        index === items.length - 1
                                            ? "text-foreground font-medium"
                                            : "text-muted-foreground"
                                    )}
                                    title={item.label}
                                >
                                    {truncateText(item.label)}
                                </span>
                                {item.description && (
                                    <span className="text-xs text-muted-foreground font-normal truncate">
                                        {item.description}
                                    </span>
                                )}
                            </div>
                        )}
                    </React.Fragment>
                ))}
                <div id="workbench-header-inline" className="flex shrink-0 items-center" />
            </nav>
            {rightContent && (
                <div className="ml-auto flex min-w-0 items-center gap-2">
                    {rightContent}
                </div>
            )}
        </div>
    )
}

export default WorkspaceBreadcrumb
