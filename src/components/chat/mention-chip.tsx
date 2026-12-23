'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { FileText } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MENTION_CHIP_ICONS, type MentionChipType } from '@/components/mention'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'

export type MentionType = MentionChipType

interface MentionChipProps {
    type?: MentionType
    label: string
    id?: string
    className?: string
    onClick?: () => void
    interactive?: boolean
}

// 路由映射函数 - 返回 dashboard 视图路由
function getMentionRoute(type: MentionType, id?: string): string {
    switch (type) {
        case 'project':
            return id ? `/dashboard?view=project&id=${id}` : '/dashboard'
        case 'doc':
            return id ? `/dashboard?view=doc&id=${id}` : '/dashboard'
        case 'client':
            // 客户需要 workspaceId，暂时导航到 dashboard
            return '/dashboard'
        case 'member':
            return '/dashboard?view=settings'
        case 'task':
            return id ? buildTaskDetailUrl({ taskId: id }) : '/dashboard'
        case 'agent':
            return id
                ? `/dashboard?view=settings&tab=ai_members&aiMemberId=${id}`
                : '/dashboard?view=settings&tab=ai_members'
        default:
            return '/dashboard'
    }
}

function normalizeMentionChipType(type: string): MentionType {
    if (type === 'document') return 'doc'
    if (type === 'user') return 'member'
    return type as MentionType
}

/**
 * IDE 风格的 Mention 胶囊组件
 * 文档风格的 Mention 胶囊组件，支持点击跳转
 */
export function MentionChip({
    type,
    label,
    id,
    className,
    onClick,
    interactive = true,
}: MentionChipProps) {
    const router = useRouter()
    const Icon = type ? (MENTION_CHIP_ICONS[type] || FileText) : null

    const handleClick = (e: React.MouseEvent) => {
        if (!interactive) {
            return
        }

        e.preventDefault()
        e.stopPropagation()

        if (onClick) {
            onClick()
            return
        }

        // 默认跳转行为
        const route = getMentionRoute(type!, id)
        router.push(route)
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLSpanElement>) => {
        if (!interactive) {
            return
        }

        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()

            const route = getMentionRoute(type!, id)
            if (onClick) {
                onClick()
                return
            }
            router.push(route)
        }
    }

    return (
        <span
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            onClick={interactive ? handleClick : undefined}
            onKeyDown={interactive ? handleKeyDown : undefined}
            className={cn(
                'inline-flex items-center gap-1.5 align-middle',
                'px-2 py-0.5 rounded-md border border-transparent',
                'text-[13px] font-medium leading-[1.35]',
                'bg-zinc-100 text-zinc-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]',
                'dark:bg-white/10 dark:text-zinc-300 dark:shadow-none',
                interactive
                    ? 'cursor-pointer transition-colors duration-150 hover:bg-zinc-200 dark:hover:bg-white/15'
                    : 'cursor-default',
                className
            )}
        >
            {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" /> : null}
            <span className="truncate max-w-[180px]">{label}</span>
        </span>
    )
}

/**
 * 解析 mention URL
 * 格式: mention://type/id/label
 */
export function parseMentionUrl(href: string): {
    type: MentionType
    id: string
    label: string
} | null {
    if (!href.startsWith('mention://')) return null

    try {
        const path = href.replace('mention://', '')
        const parts = path.split('/')

        if (parts.length < 3) return null

        const [type, id, ...labelParts] = parts
        const label = decodeURIComponent(labelParts.join('/'))

        return {
            type: normalizeMentionChipType(decodeURIComponent(type)),
            id: decodeURIComponent(id),
            label,
        }
    } catch {
        return null
    }
}

export function createPlainMentionUrl(label: string): string {
    return `mention-text://${encodeURIComponent(label)}`
}

export function parsePlainMentionUrl(href: string): { label: string } | null {
    if (!href.startsWith('mention-text://')) return null

    try {
        return {
            label: decodeURIComponent(href.replace('mention-text://', '')),
        }
    } catch {
        return null
    }
}

/**
 * 生成 mention URL
 * 用于在消息中创建可解析的 mention 链接
 */
export function createMentionUrl(type: MentionType, id: string, label: string): string {
    return `mention://${type}/${id}/${encodeURIComponent(label)}`
}

/**
 * 生成 Markdown 格式的 mention 链接
 */
export function createMentionMarkdown(type: MentionType, id: string, label: string): string {
    const url = createMentionUrl(type, id, label)
    return `[${label}](${url})`
}
