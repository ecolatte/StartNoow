'use client'

import * as React from 'react'
import { AlertTriangle, ArrowUpRight, Clock3, FolderKanban, Layers3, ListTodo, PlayCircle, RefreshCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'

interface ProjectPulseCardProps {
    card: ProjectAiPanelState['pulseCard']
    onOpenHref?: (href: string) => void
}

const TONE_STYLES: Record<ProjectAiPanelState['pulseCard']['tone'], { shell: string; badge: string }> = {
    neutral: {
        shell: 'border-border/60 bg-gradient-to-br from-zinc-50 via-background to-zinc-50/70 dark:from-zinc-900 dark:to-zinc-950',
        badge: 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200',
    },
    info: {
        shell: 'border-sky-200/70 bg-gradient-to-br from-sky-50 via-background to-cyan-50/70 dark:border-sky-900 dark:from-sky-950/40 dark:to-cyan-950/20',
        badge: 'border-sky-200 bg-sky-100 text-sky-700 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200',
    },
    warning: {
        shell: 'border-orange-200/70 bg-gradient-to-br from-orange-50 via-background to-amber-50/80 dark:border-orange-900 dark:from-orange-950/40 dark:to-amber-950/20',
        badge: 'border-orange-200 bg-orange-100 text-orange-700 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-200',
    },
    positive: {
        shell: 'border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-background to-lime-50/80 dark:border-emerald-900 dark:from-emerald-950/40 dark:to-lime-950/20',
        badge: 'border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
    },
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

export function ProjectPulseCard({ card, onOpenHref }: ProjectPulseCardProps) {
    const toneStyle = TONE_STYLES[card.tone]
    const focusTask = card.focusTask
    const recoveryToneStyles = card.recovery?.tone === 'warning'
        ? {
            shell: 'border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-background to-orange-50/60 dark:border-amber-900 dark:from-amber-950/30 dark:to-orange-950/10',
            badge: 'border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
            icon: 'text-amber-600 dark:text-amber-300',
        }
        : {
            shell: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-background to-cyan-50/50 dark:border-emerald-900 dark:from-emerald-950/25 dark:to-cyan-950/10',
            badge: 'border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
            icon: 'text-emerald-600 dark:text-emerald-300',
        }

    return (
        <div className={cn('rounded-[20px] border p-3.5 shadow-sm', toneStyle.shell)}>
            <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-background/80 shadow-sm ring-1 ring-black/5 dark:ring-white/10">
                            <FolderKanban className="h-3.5 w-3.5 text-orange-600 dark:text-orange-300" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                Project Pulse
                            </p>
                            <p className="text-[13px] font-semibold leading-5 text-foreground break-words">
                                {card.phaseLabel ? `当前阶段 · ${card.phaseLabel}` : '项目结构概览'}
                            </p>
                        </div>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-5 text-foreground">
                        {card.summary}
                    </p>
                </div>

                <Badge variant="outline" className={cn('shrink-0 border px-2 py-0.5 text-[10px] font-medium', toneStyle.badge)}>
                    {card.statusLabel}
                </Badge>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-1.5">
                <MetricChip
                    icon={ListTodo}
                    label="未完成"
                    value={card.metrics.openTasks}
                />
                <MetricChip
                    icon={PlayCircle}
                    label="进行中"
                    value={card.metrics.inProgressTasks}
                />
                <MetricChip
                    icon={AlertTriangle}
                    label="逾期"
                    value={card.metrics.overdueTasks}
                    danger={card.metrics.overdueTasks > 0}
                />
                <MetricChip
                    icon={Layers3}
                    label="待确认"
                    value={card.metrics.pendingDecisions}
                    danger={card.metrics.pendingDecisions > 0}
                />
            </div>

            {card.topRiskSummary ? (
                <div className="mt-3 rounded-lg border border-orange-200/70 bg-background/75 px-2.5 py-2 text-[11px] leading-[18px] text-muted-foreground dark:border-orange-900/60">
                    <span className="font-medium text-foreground">当前风险：</span>
                    {card.topRiskSummary}
                </div>
            ) : null}

            {card.recovery ? (
                <div className={cn('mt-3 rounded-[18px] border p-2.5 shadow-sm', recoveryToneStyles.shell)}>
                    <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-background/85 shadow-sm ring-1 ring-black/5 dark:ring-white/10">
                                    <RefreshCcw className={cn('h-3.5 w-3.5', recoveryToneStyles.icon)} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                        Runtime Recovery
                                    </p>
                                    <p className="text-[13px] font-semibold leading-5 text-foreground break-words">
                                        {card.recovery.summary}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap justify-end gap-1.5">
                            {card.recovery.autoRetryCount > 0 ? (
                                <Badge variant="outline" className={cn('text-[10px] font-medium', recoveryToneStyles.badge)}>
                                    自动恢复 {card.recovery.autoRetryCount}
                                </Badge>
                            ) : null}
                            {card.recovery.escalatedCount > 0 ? (
                                <Badge variant="outline" className="border-amber-200 bg-amber-100 text-[10px] font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                                    已升级 {card.recovery.escalatedCount}
                                </Badge>
                            ) : null}
                        </div>
                    </div>

                    {card.recovery.latestAction ? (
                        <div className="mt-2.5 rounded-lg border border-border/60 bg-background/85 p-2.5">
                            <div className="flex items-start justify-between gap-2.5">
                                <div className="min-w-0">
                                    <p className="text-[11px] font-medium text-muted-foreground">
                                        最近恢复任务
                                    </p>
                                    <p className="mt-1 text-[13px] font-semibold leading-5 text-foreground break-words">
                                        {card.recovery.latestAction.taskTitle}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        <Badge variant="secondary" className="text-[10px] font-normal">
                                            {card.recovery.latestAction.actionLabel}
                                        </Badge>
                                        <Badge variant="outline" className="text-[10px] font-normal">
                                            {card.recovery.latestAction.recoveryKindLabel}
                                        </Badge>
                                        {card.recovery.latestAction.retryProgressLabel ? (
                                            <Badge variant="outline" className="text-[10px] font-normal">
                                                第 {card.recovery.latestAction.retryProgressLabel} 次
                                            </Badge>
                                        ) : null}
                                    </div>
                                    {card.recovery.latestAction.summary ? (
                                        <p className="mt-2 text-[11px] leading-[18px] text-muted-foreground">
                                            {card.recovery.latestAction.summary}
                                        </p>
                                    ) : null}
                                    <p className="mt-1.5 text-[10px] text-muted-foreground">
                                        {formatCompactTime(card.recovery.latestAction.createdAt) ?? '刚刚'}
                                    </p>
                                </div>

                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 shrink-0 rounded-full px-2 text-[12px]"
                                    onClick={() => {
                                        if (onOpenHref) {
                                            onOpenHref(card.recovery?.latestAction?.href ?? '')
                                        }
                                    }}
                                >
                                    打开
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </div>
                    ) : null}

                    {card.recovery.escalatedTasks.length > 0 ? (
                        <div className="mt-2.5 rounded-lg border border-amber-200/70 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/15">
                            <div className="flex items-center justify-between gap-2.5">
                                <div>
                                    <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                                        待项目经理跟进
                                    </p>
                                    <p className="mt-1 text-[10px] leading-4 text-amber-800/80 dark:text-amber-200/80">
                                        以下任务已经停止继续自动恢复，等待你明确决策或补充信息。
                                    </p>
                                </div>
                                <Badge variant="outline" className="border-amber-300 bg-background/80 text-[10px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                                    {card.recovery.escalatedTasks.length} 项
                                </Badge>
                            </div>

                            <div className="mt-3 space-y-2">
                                {card.recovery.escalatedTasks.map((task) => (
                                    <div
                                        key={`${task.taskId}-${task.createdAt}`}
                                        className="rounded-lg border border-amber-200/70 bg-background/85 px-2.5 py-2 dark:border-amber-900/60 dark:bg-background/80"
                                    >
                                        <div className="flex items-start justify-between gap-2.5">
                                            <div className="min-w-0">
                                                <p className="text-[13px] font-semibold leading-5 text-foreground break-words">
                                                    {task.taskTitle}
                                                </p>
                                                <p className="mt-1 text-[11px] leading-[18px] text-muted-foreground">
                                                    {task.requestTitle}
                                                </p>
                                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                                    {task.blockerCode ? (
                                                        <Badge variant="outline" className="text-[10px] font-normal">
                                                            {task.blockerCode}
                                                        </Badge>
                                                    ) : null}
                                                    <span className="text-[11px] text-muted-foreground">
                                                        {formatCompactTime(task.createdAt) ?? '刚刚'}
                                                    </span>
                                                </div>
                                            </div>

                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 shrink-0 rounded-full px-2 text-[12px]"
                                                onClick={() => {
                                                    if (onOpenHref) {
                                                        onOpenHref(task.href)
                                                    }
                                                }}
                                            >
                                                去处理
                                                <ArrowUpRight className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : null}

            {focusTask ? (
                <div className="mt-3 rounded-lg border border-border/60 bg-background/80 p-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                            <p className="text-[11px] font-medium text-muted-foreground">
                                重点任务
                            </p>
                            <p className="mt-1 text-[13px] font-semibold leading-5 text-foreground break-words">
                                {focusTask.title}
                            </p>
                            <p className="mt-1 text-[11px] leading-[18px] text-muted-foreground">
                                {focusTask.reason}
                            </p>
                            {focusTask.dueDate ? (
                                <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                                    <Clock3 className="h-3 w-3" />
                                    {formatCompactTime(focusTask.dueDate)}
                                </p>
                            ) : null}
                        </div>

                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 shrink-0 rounded-full px-2 text-[12px]"
                            onClick={() => {
                                if (onOpenHref) {
                                    onOpenHref(focusTask.href)
                                }
                            }}
                        >
                            打开
                            <ArrowUpRight className="h-3.5 w-3.5" />
                        </Button>
                    </div>
                </div>
            ) : null}

            {card.latestActivity ? (
                <div className="mt-3 border-t border-border/50 pt-2.5 text-[11px] leading-[18px] text-muted-foreground">
                    <span className="font-medium text-foreground">最近动作：</span>
                    {card.latestActivity.summary}
                    <span className="ml-1">
                        {formatCompactTime(card.latestActivity.createdAt)}
                    </span>
                </div>
            ) : null}
        </div>
    )
}

function MetricChip({
    icon: Icon,
    label,
    value,
    danger = false,
}: {
    icon: React.ElementType
    label: string
    value: number
    danger?: boolean
}) {
    return (
        <div className={cn(
            'rounded-lg border px-2.5 py-2',
            danger
                ? 'border-orange-200/70 bg-orange-50/70 dark:border-orange-900/60 dark:bg-orange-950/20'
                : 'border-border/60 bg-background/75'
        )}>
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Icon className={cn('h-3 w-3', danger ? 'text-orange-600 dark:text-orange-300' : 'text-muted-foreground')} />
                {label}
            </div>
            <div className={cn('mt-1 text-sm font-semibold', danger ? 'text-orange-700 dark:text-orange-200' : 'text-foreground')}>
                {value}
            </div>
        </div>
    )
}
