'use client'

/**
 * 微卡片组件库 - IDE 风格 (Compact Micro-Cards)
 * 用于工具执行结果的紧凑显示
 */

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Check, X, AlertCircle, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'

// ============ 基础微卡片 ============

interface MicroCardProps {
    /** 左侧色条颜色: success, error, warning, info */
    variant?: 'success' | 'error' | 'warning' | 'info'
    /** 标题 */
    title: string
    /** 描述（可选） */
    description?: string
    /** 子内容 */
    children?: React.ReactNode
    /** 自定义类名 */
    className?: string
}

/**
 * 基础微卡片 - 左侧色条样式
 */
export function MicroCard({
    variant = 'info',
    title,
    description,
    children,
    className,
}: MicroCardProps) {
    const borderColors = {
        success: 'border-l-green-500',
        error: 'border-l-red-500',
        warning: 'border-l-amber-500',
        info: 'border-l-blue-500',
    }

    return (
        <div className={cn(
            'rounded-md border border-border bg-background',
            'border-l-[3px]',
            borderColors[variant],
            'px-2.5 py-1.5',
            className
        )}>
            <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">
                        {title}
                    </p>
                    {description && (
                        <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">
                            {description}
                        </p>
                    )}
                </div>
                {children}
            </div>
        </div>
    )
}

// ============ 具体卡片实现 ============

/**
 * 任务创建成功卡片
 */
export function TaskCreatedMicroCard({ data }: { data: any }) {
    const task = data?.task
    if (!task) return null

    return (
        <MicroCard
            variant="success"
            title={`✓ 任务已创建`}
            description={task.title}
        />
    )
}

/**
 * 任务删除成功卡片
 */
export function TaskDeletedMicroCard({ data }: { data: any }) {
    if (data?.error) {
        return (
            <MicroCard
                variant="error"
                title="✗ 删除失败"
                description={data.error}
            />
        )
    }

    return (
        <MicroCard
            variant="success"
            title="✓ 任务已删除"
            description={data?.deletedTask?.title}
        />
    )
}

/**
 * 知识库搜索结果卡片
 */
export function KnowledgeSearchMicroCard({ data }: { data: any }) {
    const count = data?.results?.length || 0

    return (
        <MicroCard
            variant="info"
            title="知识库检索"
            description={`找到 ${count} 条相关内容`}
        />
    )
}

/**
 * 联网搜索结果卡片
 */
export function WebSearchMicroCard({ data }: { data: any }) {
    const results = data?.results?.slice(0, 2) || []

    return (
        <div className={cn(
            'rounded-md border border-border bg-background',
            'border-l-[3px] border-l-blue-500',
            'px-2.5 py-1.5 space-y-1'
        )}>
            <p className="text-xs font-medium text-foreground">联网搜索完成</p>
            {results.map((item: any, idx: number) => (
                <a
                    key={idx}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[10px] text-blue-500 hover:underline truncate"
                >
                    <ExternalLink className="h-2 w-2 shrink-0" />
                    <span className="truncate">{item.title}</span>
                </a>
            ))}
        </div>
    )
}

/**
 * 文档操作卡片
 */
export function DocumentMicroCard({ operation, topic }: { operation?: string; topic?: string }) {
    const opText = {
        'append': '已追加',
        'prepend': '已前置',
        'replace': '已替换',
    }[operation || 'append'] || '已写入'

    return (
        <MicroCard
            variant="success"
            title={`✓ ${opText}文档`}
            description={topic}
        />
    )
}

/**
 * 确认操作卡片
 */
export function ConfirmationMicroCard({
    action,
    reason,
    onConfirm,
    onCancel,
}: {
    action: string
    reason?: string
    onConfirm: () => void
    onCancel: () => void
}) {
    return (
        <div className={cn(
            'rounded-md border border-border bg-background',
            'border-l-[3px] border-l-amber-500',
            'px-2.5 py-2'
        )}>
            <p className="text-xs font-medium text-foreground">{action}</p>
            {reason && (
                <p className="text-[10px] text-muted-foreground mt-0.5">{reason}</p>
            )}
            <div className="flex gap-1.5 mt-2">
                <Button
                    size="sm"
                    className="h-6 text-[10px] px-2"
                    onClick={onConfirm}
                >
                    确认
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[10px] px-2"
                    onClick={onCancel}
                >
                    取消
                </Button>
            </div>
        </div>
    )
}

/**
 * Handoff 转接卡片
 */
export function HandoffMicroCard({
    targetName,
    targetIcon,
    reason,
    isPending = false,
}: {
    targetName: string
    targetIcon: string
    reason?: string
    isPending?: boolean
}) {
    if (isPending) {
        return (
            <MicroCard
                variant="warning"
                title={`↝ 转接至 ${targetIcon} ${targetName}...`}
            />
        )
    }

    return (
        <MicroCard
            variant="success"
            title={`✓ 已转接至 ${targetIcon} ${targetName}`}
            description={reason}
        />
    )
}

/**
 * 项目草稿更新卡片
 */
export function ProjectDraftMicroCard({ field, value }: { field?: string; value?: string }) {
    const fieldNames: Record<string, string> = {
        name: '项目名称',
        description: '项目描述',
        clientName: '客户名称',
        startDate: '开始日期',
    }

    return (
        <MicroCard
            variant="success"
            title={`✓ 已填写 ${fieldNames[field || ''] || field}`}
            description={value ? String(value).slice(0, 30) : undefined}
        />
    )
}

/**
 * 通用加载卡片
 */
export function LoadingMicroCard({ message }: { message: string }) {
    return (
        <div className={cn(
            'rounded-md border border-border bg-muted/30',
            'px-2.5 py-1.5',
            'animate-pulse'
        )}>
            <p className="text-[10px] text-muted-foreground">{message}</p>
        </div>
    )
}

/**
 * 错误卡片
 */
export function ErrorMicroCard({ error }: { error: string }) {
    return (
        <MicroCard
            variant="error"
            title="✗ 执行失败"
            description={error}
        />
    )
}
