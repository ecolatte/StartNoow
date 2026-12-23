'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
    AlertTriangle,
    ArrowUpRight,
    Activity,
    CircleCheck,
    Loader2,
    MessageSquareText,
    SquareCheckBig,
} from 'lucide-react'
import { getProjectAiPanelState, type ProjectAiPanelState } from '@/app/actions/project-ai-panel'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/stores/ui-store'
import { cn } from '@/lib/utils'
import {
    PROJECT_MANAGER_CHAT_IDENTITY,
    type ProjectAiPanelAction,
    formatProjectManagerTime,
    getProjectManagerToneStyle,
} from '@/lib/ai/project-manager-ui'

interface ProjectManagerOverviewModuleProps {
    projectId: string
    className?: string
}

function OverviewActionButton({
    action,
    onAction,
    variant = 'secondary',
}: {
    action: ProjectAiPanelAction
    onAction: (action: ProjectAiPanelAction) => void
    variant?: 'secondary' | 'outline'
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={variant}
            className="h-8 rounded-full px-3 text-[12px]"
            onClick={() => onAction(action)}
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

function Metric({
    label,
    value,
    accent = false,
}: {
    label: string
    value: number
    accent?: boolean
}) {
    return (
        <div className="inline-flex min-w-0 items-baseline gap-2">
            <div className="min-w-0 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                {label}
            </div>
            <div className={cn('shrink-0 text-lg font-semibold leading-none text-foreground', accent && 'text-amber-600 dark:text-amber-300')}>
                {value}
            </div>
        </div>
    )
}

function OverviewSkeleton({ className }: { className?: string }) {
    return (
        <div className={cn('space-y-4 pt-6', className)}>
            <div className="grid gap-8 xl:grid-cols-[1.35fr_1fr_1.08fr]">
                {[0, 1, 2].map((column) => (
                    <div key={column} className="space-y-4">
                        <div className="h-4 w-20 animate-pulse rounded bg-muted" />
                        <div className="h-5 w-3/4 animate-pulse rounded bg-muted" />
                        <div className="h-4 w-full animate-pulse rounded bg-muted" />
                        <div className="grid grid-cols-2 gap-3">
                            <div className="h-12 animate-pulse rounded bg-muted/90" />
                            <div className="h-12 animate-pulse rounded bg-muted/90" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}

export function ProjectManagerOverviewModule({
    projectId,
    className,
}: ProjectManagerOverviewModuleProps) {
    const router = useRouter()
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const setActiveAgent = useUIStore((state) => state.setActiveAgent)
    const [panelState, setPanelState] = React.useState<ProjectAiPanelState | null>(null)
    const [error, setError] = React.useState<string | null>(null)
    const [isLoading, setIsLoading] = React.useState(false)
    const [, startTransition] = React.useTransition()
    const latestLoadRef = React.useRef(0)

    const loadPanelState = React.useCallback(async () => {
        const loadId = latestLoadRef.current + 1
        latestLoadRef.current = loadId

        if (!projectId) {
            setPanelState(null)
            setError(null)
            return
        }

        setIsLoading(true)

        try {
            const result = await getProjectAiPanelState(projectId)
            if (latestLoadRef.current !== loadId) return

            startTransition(() => {
                if (result.success) {
                    setPanelState(result)
                    setError(null)
                    return
                }

                setPanelState(null)
                setError(result.message)
            })
        } catch (loadError) {
            if (latestLoadRef.current !== loadId) return

            const message = loadError instanceof Error ? loadError.message : '读取项目经理状态失败'
            startTransition(() => {
                setPanelState(null)
                setError(message)
            })
        } finally {
            if (latestLoadRef.current === loadId) {
                setIsLoading(false)
            }
        }
    }, [projectId])

    React.useEffect(() => {
        void loadPanelState()
    }, [loadPanelState])

    React.useEffect(() => {
        const handleRefresh = (event: Event) => {
            const detail = 'detail' in event ? (event as CustomEvent<{ projectId?: string }>).detail : undefined
            if (detail?.projectId && detail.projectId !== projectId) {
                return
            }

            void loadPanelState()
        }

        window.addEventListener('ai-refresh-project', handleRefresh)
        window.addEventListener('ai-refresh-task', handleRefresh)

        return () => {
            window.removeEventListener('ai-refresh-project', handleRefresh)
            window.removeEventListener('ai-refresh-task', handleRefresh)
        }
    }, [loadPanelState, projectId])

    const handleAction = React.useCallback((action: ProjectAiPanelAction) => {
        if (action.type === 'link') {
            router.push(action.href)
            return
        }

        setActiveAgent('project')
        triggerAiMessage(action.prompt, PROJECT_MANAGER_CHAT_IDENTITY, 'project-manager')
    }, [router, setActiveAgent, triggerAiMessage])

    if (!panelState && isLoading) {
        return <OverviewSkeleton className={className} />
    }

    if (!panelState && error) {
        return (
            <div className={cn('pt-6', className)}>
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <p className="text-sm font-medium text-foreground">项目经理</p>
                        <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                    </div>
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
                </div>
            </div>
        )
    }

    if (!panelState) {
        return null
    }

    const toneStyle = getProjectManagerToneStyle(panelState.pulseCard.tone)
    const decisionCard = panelState.decisionCard
    const recovery = panelState.pulseCard.recovery
    const focusTask = panelState.pulseCard.focusTask
    const latestRecoveryTime = formatProjectManagerTime(recovery?.latestAction?.createdAt)
    const visiblePrimaryAction = panelState.primaryAction?.label === '继续推进项目' ? null : panelState.primaryAction
    const visibleSecondaryAction = panelState.secondaryAction
    const shouldShowSecondaryAction = panelState.secondaryAction?.label !== '查看重点任务'
    const actionGroup = visiblePrimaryAction || (visibleSecondaryAction && shouldShowSecondaryAction) ? (
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
            {visiblePrimaryAction ? (
                <OverviewActionButton action={visiblePrimaryAction} onAction={handleAction} />
            ) : null}
            {visibleSecondaryAction && shouldShowSecondaryAction ? (
                <OverviewActionButton
                    action={visibleSecondaryAction}
                    onAction={handleAction}
                    variant="outline"
                />
            ) : null}
        </div>
    ) : null

    return (
        <div className={cn('pt-6', className)}>
            {isLoading ? (
                <div className="mb-4 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    刷新中
                </div>
            ) : null}

            <div className="space-y-6">
                <div className="grid gap-6 lg:grid-cols-2">
                    <section>
                        <div className="space-y-4">
                            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                                状态概览
                            </p>

                            <div className="space-y-4">
                                <p className="text-sm leading-6 text-foreground">
                                    {panelState.pulseCard.summary}
                                </p>

                                <div className="space-y-2 text-sm">
                                    {panelState.pulseCard.topRiskSummary ? (
                                        <div className={cn('flex items-start gap-2 leading-6', toneStyle.muted)}>
                                            <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                                            <p>当前风险：{panelState.pulseCard.topRiskSummary}</p>
                                        </div>
                                    ) : (
                                        <div className="flex items-start gap-2 leading-6 text-muted-foreground">
                                            <CircleCheck className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" />
                                            <p>当前没有额外高风险提醒，项目经理正在按阶段盯进度。</p>
                                        </div>
                                    )}

                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="border-t border-border/40 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                        <div className="space-y-4">
                            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                                {decisionCard ? '当前待确认' : recovery ? '当前介入点' : '当前盯办'}
                            </p>

                            <div className="space-y-4">
                                {decisionCard ? (
                                    <div className="space-y-3">
                                        <div className="flex items-start gap-2">
                                            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600 dark:text-amber-300" />
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-foreground">
                                                    {decisionCard.title}
                                                </p>
                                                <p className="mt-1 text-sm leading-6 text-foreground">
                                                    {decisionCard.question}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                ) : focusTask ? (
                                    <button
                                        type="button"
                                        className="group flex w-full min-w-0 items-start gap-2 rounded-md text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                        onClick={() => router.push(focusTask.href)}
                                    >
                                        <SquareCheckBig className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="inline-flex max-w-full items-start gap-2">
                                                <p className="min-w-0 text-sm font-semibold text-foreground">
                                                    {focusTask.title}
                                                </p>
                                                <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                                            </div>
                                            <p className="text-sm leading-6 text-muted-foreground">
                                                {focusTask.reason}
                                            </p>
                                        </div>
                                    </button>
                                ) : (
                                    <p className="text-sm leading-6 text-muted-foreground">
                                        当前没有单独置顶的待确认项，项目经理会继续按整体状态进行盯办。
                                    </p>
                                )}

                                {decisionCard || focusTask?.dueDate ? (
                                    <div className="space-y-2 text-sm text-muted-foreground">
                                        {decisionCard ? (
                                            <>
                                                <p>关联任务：{decisionCard.taskTitle}</p>
                                                {decisionCard.recommendedOptionLabel ? (
                                                    <p>建议：{decisionCard.recommendedOptionLabel}</p>
                                                ) : null}
                                                {decisionCard.impactSummary ? (
                                                    <p className="leading-6">影响：{decisionCard.impactSummary}</p>
                                                ) : null}
                                            </>
                                        ) : focusTask ? (
                                            <p>截止：{formatProjectManagerTime(focusTask.dueDate) || '待定'}</p>
                                        ) : (
                                            null
                                        )}
                                    </div>
                                ) : null}

                            </div>
                        </div>
                    </section>
                </div>

                <section className="border-t border-border/40 pt-5">
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 xl:grid-cols-4">
                            <Metric label="进行中" value={panelState.pulseCard.metrics.inProgressTasks} accent={panelState.pulseCard.metrics.inProgressTasks > 0} />
                            <Metric label="未完成" value={panelState.pulseCard.metrics.openTasks} />
                            <Metric label="逾期" value={panelState.pulseCard.metrics.overdueTasks} accent={panelState.pulseCard.metrics.overdueTasks > 0} />
                            <Metric label="待确认" value={panelState.pulseCard.metrics.pendingDecisions} accent={panelState.pulseCard.metrics.pendingDecisions > 0} />
                        </div>

                        <div className={cn(
                            'flex flex-col gap-4 sm:flex-row sm:justify-between',
                            recovery ? 'sm:items-start' : 'sm:items-center'
                        )}>
                            {recovery ? (
                                <div className="space-y-2 text-sm text-muted-foreground">
                                    <p className="font-medium text-foreground">恢复链路</p>
                                    <p className="leading-6">{recovery.summary}</p>
                                    {recovery.latestAction ? (
                                        <p className="leading-6">
                                            最近恢复：{recovery.latestAction.taskTitle}
                                            {latestRecoveryTime ? ` · ${latestRecoveryTime}` : ''}
                                        </p>
                                    ) : null}
                                    {recovery.escalatedTasks[0] ? (
                                        <p className="leading-6 text-amber-700 dark:text-amber-300">
                                            待处理：{recovery.escalatedTasks[0].taskTitle}
                                        </p>
                                    ) : null}
                                </div>
                            ) : (
                                <div className="min-w-0 text-sm text-muted-foreground">
                                    <div className="flex items-start gap-2 leading-6">
                                        <Activity className="mt-1 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-300" />
                                        <p>
                                            {panelState.pulseCard.metrics.inProgressTasks > 0
                                                ? '项目存在明确推进中的任务，项目经理会继续盯关键路径。'
                                                : '当前推进节奏偏静止，适合用项目经理继续拆下一步动作。'}
                                        </p>
                                    </div>
                                </div>
                            )}
                            {actionGroup}
                        </div>
                    </div>
                </section>

            </div>
        </div>
    )
}
