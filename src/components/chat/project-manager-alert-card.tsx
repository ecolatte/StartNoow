'use client'

import { AlertTriangle, ArrowUpRight, FolderKanban, MessageSquareText, RefreshCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
    type ProjectAiPanelAction,
    type ProjectManagerAlertCardData,
    getProjectManagerToneStyle,
} from '@/lib/ai/project-manager-ui'

interface ProjectManagerAlertCardProps {
    card: ProjectManagerAlertCardData
    onAction?: (action: ProjectAiPanelAction) => void
    className?: string
}

function ToneIcon({
    label,
    className,
}: {
    label: string
    className?: string
}) {
    if (label === '待确认' || label === '需介入') {
        return <AlertTriangle className={className} />
    }

    if (label === '恢复中') {
        return <RefreshCcw className={className} />
    }

    return <FolderKanban className={className} />
}

function ActionButton({
    action,
    onAction,
    variant = 'secondary',
}: {
    action: ProjectAiPanelAction
    onAction?: (action: ProjectAiPanelAction) => void
    variant?: 'secondary' | 'outline'
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={variant}
            className="h-7 rounded-full px-2.5 text-[12px]"
            onClick={() => onAction?.(action)}
        >
            {action.type === 'prompt' ? (
                <MessageSquareText className="h-3.5 w-3.5" />
            ) : (
                <ArrowUpRight className="h-3.5 w-3.5" />
            )}
            {action.label}
        </Button>
    )
}

export function ProjectManagerAlertCard({
    card,
    onAction,
    className,
}: ProjectManagerAlertCardProps) {
    const toneStyle = getProjectManagerToneStyle(card.tone)
    const detailRows = card.details.slice(0, 3)

    return (
        <div
            className={cn(
                'rounded-[18px] border p-3.5 shadow-sm backdrop-blur-sm',
                toneStyle.shell,
                className
            )}
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/50 bg-white/75 shadow-sm dark:border-white/10 dark:bg-white/5">
                            <ToneIcon label={card.label} className={cn('h-3.5 w-3.5', toneStyle.accent)} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                                项目经理提醒
                            </p>
                            <p className="truncate text-[13px] font-semibold text-foreground">
                                {card.title}
                            </p>
                        </div>
                    </div>
                </div>

                <Badge
                    variant="outline"
                    className={cn('shrink-0 border px-2 py-0.5 text-[10px] font-medium', toneStyle.badge)}
                >
                    {card.label}
                </Badge>
            </div>

            <p className="mt-3 text-[13px] leading-5 text-foreground">
                {card.summary}
            </p>

            {card.metrics.length > 0 ? (
                <div
                    className={cn(
                        'mt-3 grid gap-y-2',
                        card.metrics.length >= 4 ? 'grid-cols-4 gap-x-3' : 'grid-cols-2 gap-x-5'
                    )}
                >
                    {card.metrics.map((metric) => (
                        <div key={metric.label} className="min-w-0 space-y-0.5">
                            <div className="truncate text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                                {metric.label}
                            </div>
                            <div className={cn('text-sm font-semibold text-foreground', metric.emphasize && toneStyle.accent)}>
                                {metric.value}
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}

            {detailRows.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                    {detailRows.map((detail) => (
                        <p key={detail} className={cn('text-[12px] leading-5', toneStyle.muted)}>
                            {detail}
                        </p>
                    ))}
                </div>
            ) : null}

            {card.primaryAction || card.secondaryAction ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 dark:border-white/10">
                    {card.primaryAction ? (
                        <ActionButton action={card.primaryAction} onAction={onAction} />
                    ) : null}
                    {card.secondaryAction ? (
                        <ActionButton action={card.secondaryAction} onAction={onAction} variant="outline" />
                    ) : null}
                </div>
            ) : null}
        </div>
    )
}
