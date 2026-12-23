'use client'

import { Loader2 } from 'lucide-react'
import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'
import { ProjectDecisionCard } from './project-ai-cards/project-decision-card'
import { ProjectPulseCard } from './project-ai-cards/project-pulse-card'

interface ProjectAiContextSlotProps {
    state: ProjectAiPanelState | null
    isLoading?: boolean
    error?: string | null
    onOpenHref?: (href: string) => void
}

export function ProjectAiContextSlot({
    state,
    isLoading = false,
    error,
    onOpenHref,
}: ProjectAiContextSlotProps) {
    if (!state && !isLoading && !error) {
        return null
    }

    return (
        <div className="border-b border-border/60 bg-background/65 px-3.5 pb-2.5 pt-2 backdrop-blur-sm">
            {state ? (
                <div className="space-y-2.5">
                    <ProjectPulseCard card={state.pulseCard} onOpenHref={onOpenHref} />
                    {state.decisionCard ? (
                        <ProjectDecisionCard card={state.decisionCard} onOpenHref={onOpenHref} />
                    ) : null}
                </div>
            ) : isLoading ? (
                <div className="space-y-2.5">
                    <SkeletonCard />
                    <SkeletonCard compact />
                </div>
            ) : error ? (
                <div className="rounded-[20px] border border-border/60 bg-muted/20 px-3.5 py-3 text-[13px] leading-5 text-muted-foreground">
                    {error}
                </div>
            ) : null}

            {state && isLoading ? (
                <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    正在刷新项目状态
                </div>
            ) : null}
        </div>
    )
}

function SkeletonCard({ compact = false }: { compact?: boolean }) {
    return (
        <div className="rounded-[20px] border border-border/60 bg-muted/20 p-3.5">
            <div className="h-2.5 w-24 animate-pulse rounded bg-muted" />
            <div className="mt-2.5 h-3.5 w-3/4 animate-pulse rounded bg-muted" />
            <div className="mt-1.5 h-3.5 w-full animate-pulse rounded bg-muted" />
            <div className="mt-3 grid grid-cols-2 gap-1.5">
                <div className="h-12 animate-pulse rounded-lg bg-muted" />
                <div className="h-12 animate-pulse rounded-lg bg-muted" />
            </div>
            {!compact ? (
                <div className="mt-3 h-14 animate-pulse rounded-lg bg-muted" />
            ) : null}
        </div>
    )
}
