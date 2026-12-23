'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import ReactMarkdown, { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'
import { MentionChip, createPlainMentionUrl, parseMentionUrl, parsePlainMentionUrl } from './mention-chip'

interface MarkdownRendererProps {
    /** Markdown 内容 */
    content: string
    /** 自定义类名 */
    className?: string
}

type MarkdownAstNode = {
    type: string
    value?: string
    url?: string
    title?: string | null
    children?: MarkdownAstNode[]
}

const PLAIN_MENTION_PATTERN = /(^|[\s([{>（【])(@[^\s@,，。！？；:：)）\]}】]+)/g

function createMentionTextNodes(value: string) {
    const nodes: MarkdownAstNode[] = []
    let lastIndex = 0
    let match: RegExpExecArray | null
    PLAIN_MENTION_PATTERN.lastIndex = 0

    while ((match = PLAIN_MENTION_PATTERN.exec(value)) !== null) {
        const [fullMatch, prefix, mentionText] = match
        const mentionStart = match.index + prefix.length

        if (match.index > lastIndex) {
            nodes.push({
                type: 'text',
                value: value.slice(lastIndex, match.index),
            })
        }

        if (prefix) {
            nodes.push({
                type: 'text',
                value: prefix,
            })
        }

        nodes.push({
            type: 'link',
            url: createPlainMentionUrl(mentionText),
            title: null,
            children: [
                {
                    type: 'text',
                    value: mentionText,
                },
            ],
        })

        lastIndex = match.index + fullMatch.length
        if (lastIndex < mentionStart + mentionText.length) {
            lastIndex = mentionStart + mentionText.length
        }
    }

    if (lastIndex < value.length) {
        nodes.push({
            type: 'text',
            value: value.slice(lastIndex),
        })
    }

    return nodes.length > 0 ? nodes : null
}

function transformPlainMentions(node: MarkdownAstNode | null | undefined) {
    if (!node || !Array.isArray(node.children)) {
        return
    }

    node.children = node.children.flatMap((child) => {
        if (child.type === 'link' || child.type === 'image' || child.type === 'inlineCode' || child.type === 'code' || child.type === 'html') {
            return [child]
        }

        if (child.type === 'text' && typeof child.value === 'string') {
            return createMentionTextNodes(child.value) ?? [child]
        }

        transformPlainMentions(child)
        return [child]
    })
}

function remarkPlainMentions() {
    return (tree: MarkdownAstNode) => {
        transformPlainMentions(tree)
    }
}

function getRelativeInternalRoute(href: string): string | null {
    if (href.startsWith('/')) {
        return href
    }

    return null
}

function getClientInternalRoute(href: string): string | null {
    const relativeRoute = getRelativeInternalRoute(href)
    if (relativeRoute) {
        return relativeRoute
    }

    try {
        const url = new URL(href, window.location.origin)
        if (url.origin === window.location.origin && url.pathname.startsWith('/dashboard')) {
            return `${url.pathname}${url.search}${url.hash}`
        }
    } catch {
        return null
    }

    return null
}

/**
 * 聊天消息专用 Markdown 渲染组件
 * - 紧凑排版，适合对话流
 * - 支持 GFM（表格、任务列表、删除线等）
 * - 保留 Mention 链接解析能力
 */
export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
    const router = useRouter()

    // 🔍 DEBUG: 打印传入的内容
    React.useEffect(() => {
        if (content && content.includes('未找到')) {
            console.log('[MarkdownRenderer] 🔍 Content received:', content)
        }
    }, [content])

    // 自定义组件渲染器
    const components: Components = {
        // 链接：检测 mention:// 协议
        a: ({ href, children, ...props }) => {
            if (href) {
                const mentionData = parseMentionUrl(href)
                if (mentionData) {
                    return (
                        <MentionChip
                            type={mentionData.type}
                            id={mentionData.id}
                            label={mentionData.label}
                        />
                    )
                }

                const plainMentionData = parsePlainMentionUrl(href)
                if (plainMentionData) {
                    return (
                        <MentionChip
                            label={plainMentionData.label}
                            interactive={false}
                        />
                    )
                }
            }
            // 普通链接
            const relativeInternalRoute = href ? getRelativeInternalRoute(href) : null
            if (href && relativeInternalRoute) {
                return (
                    <a
                        href={href}
                        className="text-blue-500 hover:text-blue-600 hover:underline"
                        onClick={(event) => {
                            event.preventDefault()
                            router.push(relativeInternalRoute)
                        }}
                        {...props}
                    >
                        {children}
                    </a>
                )
            }

            return (
                <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-500 hover:text-blue-600 hover:underline"
                    onClick={(event) => {
                        if (!href) return
                        const internalRoute = getClientInternalRoute(href)
                        if (!internalRoute) return

                        event.preventDefault()
                        router.push(internalRoute)
                    }}
                    {...props}
                >
                    {children}
                </a>
            )
        },
        // 代码块
        code: ({ className: codeClassName, children, ...props }) => {
            const isInline = !codeClassName
            if (isInline) {
                return (
                    <code
                        className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-xs font-mono text-pink-600 dark:text-pink-400"
                        {...props}
                    >
                        {children}
                    </code>
                )
            }
            // 代码块
            return (
                <code
                    className={cn(
                        "block overflow-x-auto p-3 rounded-md",
                        "bg-zinc-900 dark:bg-zinc-950 text-zinc-100",
                        "text-xs font-mono leading-relaxed",
                        codeClassName
                    )}
                    {...props}
                >
                    {children}
                </code>
            )
        },
        // 预格式化
        pre: ({ children, ...props }) => (
            <pre
                className="rounded-md overflow-hidden"
                {...props}
            >
                {children}
            </pre>
        ),
        // 段落
        p: ({ children, ...props }) => (
            <p className="leading-relaxed" {...props}>
                {children}
            </p>
        ),
        // 标题
        h1: ({ children, ...props }) => (
            <h1 className="text-lg font-semibold text-foreground" {...props}>
                {children}
            </h1>
        ),
        h2: ({ children, ...props }) => (
            <h2 className="text-base font-semibold text-foreground" {...props}>
                {children}
            </h2>
        ),
        h3: ({ children, ...props }) => (
            <h3 className="text-sm font-semibold text-foreground" {...props}>
                {children}
            </h3>
        ),
        h4: ({ children, ...props }) => (
            <h4 className="text-sm font-medium text-foreground" {...props}>
                {children}
            </h4>
        ),
        // 列表
        ul: ({ children, ...props }) => (
            <ul className="pl-4 list-disc space-y-0.5" {...props}>
                {children}
            </ul>
        ),
        ol: ({ children, ...props }) => (
            <ol className="pl-4 list-decimal space-y-0.5" {...props}>
                {children}
            </ol>
        ),
        li: ({ children, ...props }) => (
            <li className="leading-relaxed" {...props}>
                {children}
            </li>
        ),
        // 引用块
        blockquote: ({ children, ...props }) => (
            <blockquote
                className="pl-3 border-l-2 border-zinc-300 text-zinc-600 italic dark:border-zinc-600 dark:text-zinc-400"
                {...props}
            >
                {children}
            </blockquote>
        ),
        // 表格
        table: ({ children, ...props }) => (
            <div className="overflow-x-auto">
                <table
                    className="min-w-full border border-zinc-200 dark:border-zinc-700 rounded text-xs"
                    {...props}
                >
                    {children}
                </table>
            </div>
        ),
        thead: ({ children, ...props }) => (
            <thead className="bg-zinc-50 dark:bg-zinc-800" {...props}>
                {children}
            </thead>
        ),
        th: ({ children, ...props }) => (
            <th
                className="px-2 py-1.5 text-left font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700"
                {...props}
            >
                {children}
            </th>
        ),
        td: ({ children, ...props }) => (
            <td
                className="px-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800"
                {...props}
            >
                {children}
            </td>
        ),
        // 水平线
        hr: ({ ...props }) => (
            <hr className="border-zinc-200 dark:border-zinc-700" {...props} />
        ),
        // 强调
        strong: ({ children, ...props }) => (
            <strong className="font-semibold text-foreground" {...props}>
                {children}
            </strong>
        ),
        em: ({ children, ...props }) => (
            <em className="italic" {...props}>
                {children}
            </em>
        ),
        // 删除线
        del: ({ children, ...props }) => (
            <del className="line-through text-zinc-500" {...props}>
                {children}
            </del>
        ),
    }

    return (
        <div
            className={cn(
                'markdown-content',
                'space-y-3 text-sm leading-6',
                'text-zinc-700 dark:text-zinc-300',
                className
            )}
        >
            <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkPlainMentions]}
                components={components}
            >
                {content}
            </ReactMarkdown>
        </div>
    )
}
