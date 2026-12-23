'use client'

import * as React from 'react'
import { FileText, FolderKanban, FileSignature } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getDocReferences, type ReferenceItem, type DocReferences } from '@/app/actions/doc'

interface DocReferencesSectionProps {
    docId: string
    className?: string
    /** 用于触发刷新的 key，每次保存后增加此值 */
    refreshKey?: number
}

export function DocReferencesSection({ docId, className, refreshKey = 0 }: DocReferencesSectionProps) {
    const [references, setReferences] = React.useState<DocReferences | null>(null)
    const [isLoading, setIsLoading] = React.useState(true)

    // 加载引用关系 - 当 docId 或 refreshKey 变化时重新加载
    React.useEffect(() => {
        async function loadReferences() {
            // 首次加载显示 loading，后续刷新不显示（避免闪烁）
            if (!references) {
                setIsLoading(true)
            }
            const result = await getDocReferences(docId)
            if (result.success && result.data) {
                setReferences(result.data)
            }
            setIsLoading(false)
        }

        loadReferences()
    }, [docId, refreshKey])

    // 点击引用项，在新窗口中打开
    const handleReferenceClick = React.useCallback((item: ReferenceItem) => {
        const viewType = item.type === 'document' ? 'doc' : 'project'
        const url = `/dashboard?view=${viewType}&id=${item.id}`
        window.open(url, '_blank')
    }, [])

    // 计算总数（文档 + 合同）
    const totalReferences = references?.references.length || 0
    const totalReferencedBy = references?.referencedBy.length || 0
    const contractReferences = references?.references.filter(r => r.docType === 'CONTRACT').length || 0
    const contractReferencedBy = references?.referencedBy.filter(r => r.docType === 'CONTRACT').length || 0

    // 始终显示组件（调试用）
    if (isLoading) {
        return (
            <div className="mt-8 pt-6 pb-10 border-t border-border/40">
                <div className="text-sm text-muted-foreground">加载引用关系...</div>
            </div>
        )
    }

    // 如果没有引用关系，显示空状态
    if (!references || (totalReferences === 0 && totalReferencedBy === 0)) {
        return null
    }

    // 渲染引用项
    const renderReferenceItem = (item: ReferenceItem) => {
        const Icon = item.type === 'project' ? FolderKanban :
            item.docType === 'CONTRACT' ? FileSignature : FileText

        return (
            <button
                key={item.id}
                onClick={() => handleReferenceClick(item)}
                className="flex items-center gap-2 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors group w-full text-left"
            >
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground/70" />
                <span className="truncate group-hover:underline">{item.title}</span>
            </button>
        )
    }

    // 生成总结文字
    const getSummaryText = () => {
        const parts: string[] = []

        if (totalReferences > 0) {
            const docCount = totalReferences - contractReferences
            const items: string[] = []
            if (docCount > 0) items.push(`${docCount} 篇文档`)
            if (contractReferences > 0) items.push(`${contractReferences} 份合同`)
            parts.push(`引用 ${items.join('、')}`)
        }

        if (totalReferencedBy > 0) {
            const docCount = totalReferencedBy - contractReferencedBy
            const items: string[] = []
            if (docCount > 0) items.push(`${docCount} 篇文档`)
            if (contractReferencedBy > 0) items.push(`${contractReferencedBy} 份合同`)
            parts.push(`被引用 ${items.join('、')}`)
        }

        return parts.join(' · ')
    }

    return (
        <div className={cn('mt-8 px-4 pb-10 select-none', className)}>
            {/* 分割线 - 与文档内容宽度一致 */}
            <div className="mb-6">
                <div className="w-full h-px bg-border/40" />
            </div>

            <div className="space-y-4">
                {/* 总结文字 */}
                <div className="text-sm text-muted-foreground">
                    {getSummaryText()}
                </div>

                {/* 引用列表 */}
                {totalReferences > 0 && (
                    <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground/70 uppercase tracking-wider mb-2">
                            引用
                        </div>
                        {references?.references.map(renderReferenceItem)}
                    </div>
                )}

                {/* 被引用列表 */}
                {totalReferencedBy > 0 && (
                    <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground/70 uppercase tracking-wider mb-2">
                            被引用
                        </div>
                        {references?.referencedBy.map(renderReferenceItem)}
                    </div>
                )}
            </div>
        </div>
    )
}
