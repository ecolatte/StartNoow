'use client'

import { ArrowUpRight, CircleAlert, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'

interface ProjectDecisionCardProps {
    card: NonNullable<ProjectAiPanelState['decisionCard']>
    onOpenHref?: (href: string) => void
}

function formatCompactTime(value: string) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return null
    }

    return new Intl.DateTimeFormat('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

export function ProjectDecisionCard({ card, onOpenHref }: ProjectDecisionCardProps) {
    return (
        <div className="rounded-[20px] border border-amber-200/80 bg-gradient-to-br from-amber-50 via-background to-rose-50/60 p-3.5 shadow-sm dark:border-amber-900 dark:from-amber-950/35 dark:to-rose-950/15">
            <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-background/80 shadow-sm ring-1 ring-black/5 dark:ring-white/10">
                            <CircleAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                Decision
                            </p>
                            <p className="text-[13px] font-semibold leading-5 text-foreground break-words">
                                {card.title}
                            </p>
                        </div>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-5 text-foreground">
                        {card.question}
                    </p>
                </div>

                <Badge variant="outline" className="shrink-0 border-amber-200 bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    待确认
                </Badge>
            </div>

            {card.contextSummary ? (
                <p className="mt-2.5 text-[11px] leading-[18px] text-muted-foreground">
                    背景：{card.contextSummary}
                </p>
            ) : null}

            {card.impactSummary ? (
                <p className="mt-1.5 text-[11px] leading-[18px] text-muted-foreground">
                    影响：{card.impactSummary}
                </p>
            ) : null}

            <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Badge variant="outline" className="text-[10px] font-normal">
                    关联任务 · {card.taskTitle}
                </Badge>
                {card.blockerCode ? (
                    <Badge variant="outline" className="text-[10px] font-normal">
                        {card.blockerCode}
                    </Badge>
                ) : null}
                {card.recommendedOptionLabel ? (
                    <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-[10px] font-normal text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <Sparkles className="h-3 w-3" />
                        建议：{card.recommendedOptionLabel}
                    </Badge>
                ) : null}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                <div className="text-[10px] leading-4 text-muted-foreground">
                    {formatCompactTime(card.createdAt) || '刚刚'}
                    {card.remainingCount > 0 ? ` · 另有 ${card.remainingCount} 个待确认项` : ''}
                </div>

                <Button
                    type="button"
                    size="sm"
                    className="h-7 rounded-full px-2.5 text-[12px]"
                    onClick={() => {
                        if (onOpenHref) {
                            onOpenHref(card.href)
                        }
                    }}
                >
                    去处理
                    <ArrowUpRight className="h-3 w-3" />
                </Button>
            </div>
        </div>
    )
}
