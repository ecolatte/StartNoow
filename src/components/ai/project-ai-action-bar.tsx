'use client'

import type { ElementType } from 'react'
import { ArrowUpRight, Loader2, MessageSquareText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'

type PanelAction = NonNullable<ProjectAiPanelState['primaryAction']>

interface ProjectAiActionBarProps {
    state: ProjectAiPanelState | null
    isLoading?: boolean
    onAction: (action: PanelAction) => void
}

export function ProjectAiActionBar({
    state,
    isLoading = false,
    onAction,
}: ProjectAiActionBarProps) {
    if (!state || (!state.primaryAction && !state.secondaryAction)) {
        return null
    }

    return (
        <div className="px-3.5 pb-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-[18px] border border-border/60 bg-gradient-to-r from-orange-50/80 via-background to-background px-2 py-1.5 dark:from-orange-950/20">
                {state.primaryAction ? (
                    <ActionButton
                        action={state.primaryAction}
                        disabled={isLoading}
                        icon={state.primaryAction.type === 'prompt' ? MessageSquareText : ArrowUpRight}
                        onAction={onAction}
                    />
                ) : null}
                {state.secondaryAction ? (
                    <ActionButton
                        action={state.secondaryAction}
                        disabled={isLoading}
                        icon={state.secondaryAction.type === 'prompt' ? MessageSquareText : ArrowUpRight}
                        onAction={onAction}
                        variant="outline"
                    />
                ) : null}
                {isLoading ? (
                    <div className="ml-auto inline-flex items-center gap-1.5 pr-1 text-[10px] text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        更新中
                    </div>
                ) : null}
            </div>
        </div>
    )
}

function ActionButton({
    action,
    disabled,
    icon: Icon,
    onAction,
    variant = 'secondary',
}: {
    action: PanelAction
    disabled?: boolean
    icon: ElementType
    onAction: (action: PanelAction) => void
    variant?: 'secondary' | 'outline'
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={variant}
            className="h-7 rounded-full px-2.5 text-[12px]"
            disabled={disabled}
            onClick={() => onAction(action)}
        >
            <Icon className="h-3.5 w-3.5" />
            {action.label}
        </Button>
    )
}
