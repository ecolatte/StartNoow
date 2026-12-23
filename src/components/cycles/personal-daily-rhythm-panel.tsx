'use client'

import * as React from 'react'
import { Activity, Flame, ShieldAlert, Waves } from 'lucide-react'
import type { PersonalDailyRhythmPanelData } from '@/app/actions/rhythm'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface PersonalDailyRhythmPanelProps {
    data: PersonalDailyRhythmPanelData | null
    loading?: boolean
    className?: string
}

interface DailyOffsetTrajectoryProps {
    data: PersonalDailyRhythmPanelData | null
    loading?: boolean
    className?: string
    onOpenDetail?: () => void
}

export function DailyOffsetTrajectory({
    data,
    loading = false,
    className,
    onOpenDetail,
}: DailyOffsetTrajectoryProps) {
    const series = React.useMemo(() => buildSeries(data), [data])
    const latest = data?.latestPoint ?? null
    const summary7d = data?.summary7d ?? null
    const activeCooldown = data?.activeCooldown ?? null
    const displaySeries = series.length > 0
        ? series
        : Array.from({ length: 14 }, (_, index) => ({
            date: null,
            point: null,
            key: `empty-${index}`,
        }))

    const handleKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLElement>) => {
        if (!onOpenDetail) return
        if (event.key !== 'Enter' && event.key !== ' ') return

        event.preventDefault()
        onOpenDetail()
    }, [onOpenDetail])

    return (
        <section
            role={onOpenDetail ? 'button' : undefined}
            tabIndex={onOpenDetail ? 0 : undefined}
            aria-label={onOpenDetail ? '打开 IRS 详情' : undefined}
            onClick={onOpenDetail}
            onKeyDown={handleKeyDown}
            className={cn(
                'rounded-md border border-border/70 bg-background/95 px-4 py-3 shadow-[0_8px_24px_rgba(15,23,42,0.04)]',
                onOpenDetail && 'cursor-pointer transition-colors hover:border-foreground/20 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                className,
            )}
        >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">14天偏移轨迹</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                            <span>截至 {data ? formatCompactDate(data.anchorDate) : '--'}</span>
                            {activeCooldown ? <span className="text-amber-700 dark:text-amber-300">Cooldown</span> : null}
                        </div>
                    </div>
                    <div className="hidden h-9 w-px bg-border/70 sm:block" />
                    <div className="flex items-baseline gap-2 tabular-nums">
                        <span className={cn('text-xl font-semibold tracking-[-0.04em]', latest ? getScoreToneTextClass(getScoreTone(latest.offsetScore)) : 'text-muted-foreground')}>
                            {latest ? formatSignedScore(latest.offsetScore) : '--'}
                        </span>
                        <span className="text-[11px] text-muted-foreground">今日</span>
                    </div>
                    <div className="hidden items-baseline gap-2 tabular-nums sm:flex">
                        <span className="text-sm font-medium text-foreground">
                            {summary7d ? formatSignedScore(summary7d.averageOffsetScore) : '--'}
                        </span>
                        <span className="text-[11px] text-muted-foreground">7d 均值</span>
                    </div>
                </div>

                <div className="min-w-0 flex-1 lg:max-w-[620px] lg:translate-y-1">
                    {loading ? (
                        <div className="grid h-11 grid-cols-[repeat(14,minmax(0,1fr))] items-center gap-1.5">
                            {displaySeries.map((item, index) => (
                                <div
                                    key={'key' in item ? item.key : item.date?.toISOString() ?? index}
                                    className="h-8 animate-pulse rounded-sm bg-muted/70"
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="grid h-12 grid-cols-[repeat(14,minmax(0,1fr))] items-stretch gap-1.5">
                            {displaySeries.map((item, index) => {
                                const point = item.point
                                const isToday = index === displaySeries.length - 1
                                const key = 'key' in item ? item.key : item.date?.toISOString() ?? index

                                return (
                                    <div key={key} className="flex min-w-0 flex-col items-center gap-1">
                                        <div className="relative flex h-8 w-full items-center justify-center overflow-hidden rounded-sm border border-border/60 bg-muted/25">
                                            <div className="absolute inset-x-1 top-1/2 h-px bg-border/80" />
                                            {point ? (
                                                <div
                                                    className={cn(
                                                        'absolute w-1.5 rounded-full',
                                                        getBarClass(point.offsetScore),
                                                        point.offsetScore >= 0 ? 'bottom-1/2' : 'top-1/2',
                                                    )}
                                                    style={{
                                                        height: `${Math.max(5, Math.round((Math.abs(point.offsetScore) / 100) * 15))}px`,
                                                    }}
                                                    title={`${formatCompactDate(item.date as Date)} ${formatSignedScore(point.offsetScore)}`}
                                                />
                                            ) : (
                                                <div className="h-1.5 w-1.5 rounded-full bg-border" />
                                            )}
                                        </div>
                                        <div className={cn('text-[9px] leading-none tabular-nums text-muted-foreground', isToday && 'font-medium text-foreground')}>
                                            {isToday ? '今' : item.date ? item.date.getUTCDate() : '--'}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}

export function PersonalDailyRhythmPanel({
    data,
    loading = false,
    className,
}: PersonalDailyRhythmPanelProps) {
    const series = React.useMemo(() => buildSeries(data), [data])
    const latest = data?.latestPoint ?? null
    const summary7d = data?.summary7d ?? null
    const activeCooldown = data?.activeCooldown ?? null
    const latestTone = latest ? getScoreTone(latest.offsetScore) : 'balanced'
    const shouldShowActiveCooldownBadge = Boolean(activeCooldown && latest?.contextType !== 'COOLDOWN')

    return (
        <div className={cn('space-y-5', className)}>
            {loading ? (
                <div className="space-y-4">
                    <div className="h-16 animate-pulse rounded-2xl bg-muted/60" />
                    <div className="grid gap-2 sm:grid-cols-2">
                        <div className="h-24 animate-pulse rounded-2xl bg-muted/50" />
                        <div className="h-24 animate-pulse rounded-2xl bg-muted/50" />
                    </div>
                </div>
            ) : latest && summary7d ? (
                <>
                    <section>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <div className={cn('text-[11px] uppercase tracking-[0.18em]', getScoreToneTextClass(latestTone))}>
                                    {getZoneLabel(latest.effectiveZone)}
                                </div>
                                <div className="mt-2 text-[34px] font-semibold tracking-[-0.04em] text-foreground">
                                    {formatSignedScore(latest.offsetScore)}
                                </div>
                                <div className="mt-2 text-sm text-muted-foreground">
                                    负载 {latest.rawLoad.toFixed(1)} / 14d 基线 {latest.baselineLoad14d.toFixed(1)}
                                </div>
                            </div>
                            <div className="flex flex-col items-end gap-2">
                                <Badge variant="outline" className={cn('border-current/15 bg-background/85', getContextToneClass(latest.contextType))}>
                                    {getContextLabel(latest.contextType)}
                                </Badge>
                                {shouldShowActiveCooldownBadge ? (
                                    <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                        Cooldown
                                    </Badge>
                                ) : null}
                            </div>
                        </div>

                        {latest.reasonTags.length > 0 ? (
                            <div className="mt-4 flex flex-wrap gap-2">
                                {latest.reasonTags.map((tag) => (
                                    <span
                                        key={tag}
                                        className="inline-flex items-center rounded-full border border-border/70 bg-muted/45 px-2.5 py-1 text-[11px] font-medium text-foreground/85"
                                    >
                                        {tag}
                                    </span>
                                ))}
                            </div>
                        ) : null}

                        {latest.actionSummary ? (
                            <div className={cn('mt-4 rounded-2xl px-3.5 py-3 text-sm', getActionToneClass(latest.actionPriority))}>
                                {latest.actionSummary}
                            </div>
                        ) : null}
                    </section>

                    <section>
                        <div className="flex items-center justify-between gap-4">
                            <div className="text-sm font-medium text-foreground">近 14 天偏移轨迹</div>
                            <div className="text-[11px] text-muted-foreground">红区偏高，蓝区偏低</div>
                        </div>

                        <div className="mt-4 grid grid-cols-14 gap-2">
                            {series.map((item, index) => (
                                <div key={item.date.toISOString()} className="flex flex-col items-center gap-2">
                                    <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-[14px] border border-border/60 bg-[linear-gradient(180deg,rgba(148,163,184,0.06),rgba(148,163,184,0.02))]">
                                        <div className="absolute inset-x-2 top-1/2 h-px bg-border/70" />
                                        {item.point ? (
                                            <div
                                                className={cn(
                                                    'absolute w-2.5 rounded-full',
                                                    getBarClass(item.point.offsetScore),
                                                    item.point.offsetScore >= 0 ? 'bottom-1/2' : 'top-1/2',
                                                )}
                                                style={{
                                                    height: `${Math.max(10, Math.round((Math.abs(item.point.offsetScore) / 100) * 32))}px`,
                                                }}
                                            />
                                        ) : (
                                            <div className="h-2 w-2 rounded-full bg-border/80" />
                                        )}
                                        {index === series.length - 1 ? (
                                            <div className="absolute inset-x-1 bottom-1 rounded-full border border-foreground/10 bg-foreground/6 px-1 py-0.5 text-center text-[9px] font-medium text-foreground/70">
                                                今天
                                            </div>
                                        ) : null}
                                    </div>
                                    <div className="text-[10px] tabular-nums text-muted-foreground">
                                        {item.date.getUTCDate()}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="grid gap-3 sm:grid-cols-2">
                        <StatTile
                            icon={Activity}
                            label="7d 平均偏移"
                            value={formatSignedScore(summary7d.averageOffsetScore)}
                            description={summary7d.hasRecoveryDay ? '最近 7 天包含恢复日' : '最近 7 天未识别到恢复日'}
                        />
                        <StatTile
                            icon={Waves}
                            label="7d 波动幅度"
                            value={summary7d.volatility7d.toFixed(1)}
                            description={`${summary7d.crossZoneCount7d} 次跨区切换`}
                        />
                        <StatTile
                            icon={Flame}
                            label="高压连续"
                            value={`${summary7d.highPressureStreak} 天`}
                            description={summary7d.highPressureStreak >= 3 ? '已接近或进入连续高压段' : '连续高压仍在可控范围'}
                        />
                        <StatTile
                            icon={ShieldAlert}
                            label="恢复侵占"
                            value={summary7d.recoveryWindowIntruded ? '已发生' : '正常'}
                            description={activeCooldown ? `Cooldown 至 ${formatCompactDate(activeCooldown.endDate)}` : '当前未处于 Cooldown'}
                        />
                    </section>
                </>
            ) : (
                <div className="rounded-[22px] border border-dashed border-border/70 bg-background/60 px-4 py-8 text-center">
                    <div className="text-sm font-medium text-foreground">还没有可展示的日级 IRS 数据</div>
                    <div className="mt-2 text-sm text-muted-foreground">
                        任务排期、执行和活动日志开始累计后，这里会展示最近 14 天的节律偏移。
                    </div>
                </div>
            )}
        </div>
    )
}

function StatTile({
    icon: Icon,
    label,
    value,
    description,
}: {
    icon: React.ComponentType<{ className?: string }>
    label: string
    value: string
    description: string
}) {
    return (
        <div className="rounded-[18px] border border-border/70 bg-background/75 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
                <div className="text-[12px] text-muted-foreground">{label}</div>
                <Icon className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="mt-3 text-xl font-semibold tracking-[-0.03em] text-foreground">{value}</div>
            <div className="mt-1.5 text-[12px] leading-5 text-muted-foreground">{description}</div>
        </div>
    )
}

function buildSeries(data: PersonalDailyRhythmPanelData | null) {
    if (!data) return []

    const pointMap = new Map(data.points.map((point) => [toDayKey(point.date), point]))
    const series = []

    for (let index = 13; index >= 0; index -= 1) {
        const date = new Date(data.anchorDate)
        date.setUTCDate(date.getUTCDate() - index)
        const key = toDayKey(date)
        series.push({
            date,
            point: pointMap.get(key) ?? null,
        })
    }

    return series
}

function toDayKey(date: Date) {
    return date.toISOString().slice(0, 10)
}

function formatCompactDate(date: Date) {
    return `${date.getMonth() + 1}/${date.getDate()}`
}

function formatSignedScore(score: number) {
    if (score > 0) return `+${score.toFixed(1)}`
    if (score < 0) return score.toFixed(1)
    return '0.0'
}

function getZoneLabel(zone: PersonalDailyRhythmPanelData['latestPoint'] extends infer T
    ? T extends { effectiveZone: infer Z } ? Z : never
    : never) {
    switch (zone) {
        case 'OVERLOAD':
            return '过载预警'
        case 'HIGH_PRESSURE':
            return '高压可控'
        case 'HEALTHY':
            return '健康适配'
        case 'RECOVERY':
            return '回落恢复'
        case 'UNDER_RHYTHM':
            return '低节律失衡'
        default:
            return '节律未知'
    }
}

function getContextLabel(contextType: PersonalDailyRhythmPanelData['latestPoint'] extends infer T
    ? T extends { contextType: infer C } ? C : never
    : never) {
    switch (contextType) {
        case 'NATURAL_RECOVERY_DAY':
            return '自然恢复日'
        case 'COOLDOWN':
            return 'Cooldown'
        case 'SPRINT_WINDOW':
            return '冲刺窗口'
        case 'ANOMALOUS_DATA':
            return '异常数据'
        default:
            return '标准工作日'
    }
}

function getScoreTone(score: number) {
    if (score >= 60) return 'overload'
    if (score >= 20) return 'pressure'
    if (score <= -60) return 'under'
    if (score <= -20) return 'recovery'
    return 'balanced'
}

function getScoreToneTextClass(tone: ReturnType<typeof getScoreTone>) {
    switch (tone) {
        case 'overload':
            return 'text-rose-700 dark:text-rose-300'
        case 'pressure':
            return 'text-amber-700 dark:text-amber-300'
        case 'recovery':
            return 'text-sky-700 dark:text-sky-300'
        case 'under':
            return 'text-blue-700 dark:text-blue-300'
        default:
            return 'text-emerald-700 dark:text-emerald-300'
    }
}

function getContextToneClass(contextType: NonNullable<PersonalDailyRhythmPanelData['latestPoint']>['contextType']) {
    switch (contextType) {
        case 'COOLDOWN':
            return 'text-amber-700 dark:text-amber-300'
        case 'NATURAL_RECOVERY_DAY':
            return 'text-sky-700 dark:text-sky-300'
        case 'SPRINT_WINDOW':
            return 'text-violet-700 dark:text-violet-300'
        case 'ANOMALOUS_DATA':
            return 'text-rose-700 dark:text-rose-300'
        default:
            return 'text-emerald-700 dark:text-emerald-300'
    }
}

function getActionToneClass(priority: NonNullable<PersonalDailyRhythmPanelData['latestPoint']>['actionPriority']) {
    switch (priority) {
        case 'high':
            return 'border border-rose-500/20 bg-rose-500/10 text-rose-800 dark:text-rose-200'
        case 'medium':
            return 'border border-amber-500/20 bg-amber-500/10 text-amber-800 dark:text-amber-200'
        default:
            return 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
    }
}

function getBarClass(score: number) {
    if (score >= 60) return 'bg-rose-500'
    if (score >= 20) return 'bg-amber-500'
    if (score <= -60) return 'bg-blue-600'
    if (score <= -20) return 'bg-sky-500'
    return 'bg-emerald-500'
}
