'use client'

import * as React from 'react'
import {
    Bar,
    CartesianGrid,
    ComposedChart,
    Line,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'
import { MeasuredChartContainer } from '@/components/ui/measured-chart-container'
import { cn } from '@/lib/utils'
import type { WeeklyPlanTrendWindow } from '@/app/actions/weekly-plan'

interface WeeklyPlanTrendChartProps {
    trendWindow: WeeklyPlanTrendWindow
    className?: string
    compact?: boolean
    showMetrics?: boolean
}

export function WeeklyPlanTrendChart({
    trendWindow,
    className,
    compact = false,
    showMetrics = true,
}: WeeklyPlanTrendChartProps) {
    const irsGradientId = React.useId().replace(/:/g, '')
    const focusPoint = trendWindow.points.find((point) => point.cycleId === trendWindow.focusCycleId) ?? trendWindow.points[trendWindow.points.length - 1]
    const maxTaskValue = getMaxTaskValue(trendWindow.points)
    const taskAxisMax = getTaskAxisMax(maxTaskValue)
    const maxBarWidth = compact ? 28 : 38
    const irsGradientStops = React.useMemo(() => buildIRSGradientStops(trendWindow.points), [trendWindow.points])
    const focusIRSColor = getIRSColor(focusPoint?.irsScore ?? 0)

    return (
        <div className={cn('grid items-stretch gap-5', showMetrics && 'lg:grid-cols-[minmax(0,1fr)_152px]', showMetrics && compact && 'lg:grid-cols-[minmax(0,1fr)_136px]', className)}>
            <MeasuredChartContainer className={cn('bg-transparent py-3 pr-1', compact ? 'h-[224px]' : 'h-[260px]')}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
                    <ComposedChart
                        data={trendWindow.points}
                        margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
                        barCategoryGap={compact ? '26%' : '20%'}
                        barGap={compact ? 2 : 3}
                    >
                        <defs>
                            <linearGradient id="weekly-plan-total" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#CBD5E1" stopOpacity={0.9} />
                                <stop offset="95%" stopColor="#E2E8F0" stopOpacity={0.35} />
                            </linearGradient>
                            <linearGradient id="weekly-plan-started" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#FBBF24" stopOpacity={0.95} />
                                <stop offset="95%" stopColor="#FDE68A" stopOpacity={0.4} />
                            </linearGradient>
                            <linearGradient id="weekly-plan-completed" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#6366F1" stopOpacity={0.95} />
                                <stop offset="95%" stopColor="#A5B4FC" stopOpacity={0.38} />
                            </linearGradient>
                            <linearGradient id={irsGradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                                {irsGradientStops.map((stop) => (
                                    <stop
                                        key={`${irsGradientId}-${stop.offset}`}
                                        offset={stop.offset}
                                        stopColor={stop.color}
                                    />
                                ))}
                            </linearGradient>
                        </defs>

                        <CartesianGrid vertical={false} horizontal={false} />
                        <XAxis
                            dataKey="label"
                            stroke="var(--border)"
                            fontSize={compact ? 11 : 12}
                            padding="no-gap"
                            tick={(props) => (
                                <WeeklyPlanXAxisTick
                                    {...props}
                                    focusCycleId={trendWindow.focusCycleId}
                                    compact={compact}
                                />
                            )}
                            tickLine={false}
                            axisLine={{ stroke: 'var(--border)', strokeOpacity: 0.75 }}
                            tickMargin={8}
                        />
                        <YAxis
                            yAxisId="tasks"
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                            width={compact ? 34 : 42}
                            allowDecimals
                            domain={[0, taskAxisMax]}
                            ticks={buildTaskTicks(taskAxisMax)}
                            tickFormatter={formatAxisTick}
                        />
                        <YAxis
                            yAxisId="irs"
                            orientation="right"
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                            width={compact ? 28 : 32}
                            domain={[-100, 100]}
                            ticks={buildIRSTicks()}
                            tickFormatter={formatAxisTick}
                        />
                        <ReferenceLine
                            yAxisId="irs"
                            y={0}
                            stroke="rgba(100, 116, 139, 0.5)"
                            strokeDasharray="5 5"
                            strokeWidth={1}
                        />
                        <Tooltip
                            cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                            payloadUniqBy={(entry) => String(entry.dataKey ?? entry.name ?? '')}
                            content={<WeeklyPlanTrendTooltip />}
                        />

                        <Bar
                            yAxisId="tasks"
                            dataKey="totalTasks"
                            fill="url(#weekly-plan-total)"
                            maxBarSize={maxBarWidth}
                            name="totalTasks"
                            shape={<SlantedStripedBar tone="total" />}
                        />
                        <Bar
                            yAxisId="tasks"
                            dataKey="startedTasks"
                            fill="url(#weekly-plan-started)"
                            maxBarSize={maxBarWidth}
                            name="startedTasks"
                            shape={<SlantedStripedBar tone="started" />}
                        />
                        <Bar
                            yAxisId="tasks"
                            dataKey="completedTasks"
                            fill="url(#weekly-plan-completed)"
                            maxBarSize={maxBarWidth}
                            name="completedTasks"
                            shape={<SlantedStripedBar tone="completed" />}
                        />

                        <Line
                            yAxisId="irs"
                            type="monotone"
                            dataKey="irsScore"
                            stroke={`url(#${irsGradientId})`}
                            strokeWidth={2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            dot={(props) => {
                                const { cx, cy, payload } = props
                                return (
                                    <circle
                                        cx={cx}
                                        cy={cy}
                                        r={payload.isPlaceholder ? 3 : 4.5}
                                        fill={getIRSColor(payload.irsScore)}
                                        fillOpacity={payload.isPlaceholder ? 0.45 : 1}
                                        stroke="var(--background)"
                                        strokeWidth={2}
                                    />
                                )
                            }}
                            activeDot={false}
                            connectNulls={false}
                            isAnimationActive={false}
                            name="irsScore"
                        />
                    </ComposedChart>
                </ResponsiveContainer>
            </MeasuredChartContainer>

            {showMetrics ? (
                <div className={cn('flex flex-col items-end justify-between divide-y divide-border py-3 text-right', compact ? 'h-[224px]' : 'h-[260px]')}>
                    <div className="w-full">
                        <Metric label="总任务数" value={focusPoint?.totalTasks ?? 0} tone="neutral" />
                    </div>
                    <div className="w-full">
                        <Metric label="开始任务数" value={focusPoint?.startedTasks ?? 0} tone="started" />
                    </div>
                    <div className="w-full">
                        <Metric label="完成任务数" value={focusPoint?.completedTasks ?? 0} tone="completed" />
                    </div>
                    <div className="w-full">
                        <Metric
                            label="周 IRS 偏移"
                            value={focusPoint ? formatOffsetScore(focusPoint.irsScore) : formatOffsetScore(0)}
                            tone="irs"
                            accentColor={focusIRSColor}
                        />
                    </div>
                </div>
            ) : null}
        </div>
    )
}

type SlantedTone = 'total' | 'started' | 'completed'

interface SlantedStripedBarProps {
    x?: number
    y?: number
    width?: number
    height?: number
    index?: number
    payload?: {
        cycleId?: string | null
        isPlaceholder?: boolean
    }
    tone?: SlantedTone
}

function SlantedStripedBar({
    x = 0,
    y = 0,
    width = 0,
    height = 0,
    index = 0,
    payload,
    tone = 'total',
}: SlantedStripedBarProps) {
    if (height <= 0 || width <= 0) return null

    const inset = Math.min(width * 0.18, 4)
    const top = y + 1
    const left = x + 0.5
    const right = x + width - 0.5
    const bottom = y + height
    const path = [
        `M ${left + inset} ${top}`,
        `L ${right} ${top}`,
        `L ${right - inset} ${bottom}`,
        `L ${left} ${bottom}`,
        'Z',
    ].join(' ')
    const cycleKey = payload?.cycleId ?? `placeholder-${index}`
    const safeKey = cycleKey.replace(/[^a-zA-Z0-9_-]/g, '_')
    const stripeId = `weekly-plan-bar-stripe-${tone}-${safeKey}-${index}`
    const placeholderOpacity = payload?.isPlaceholder ? 0.45 : 1

    return (
        <g opacity={placeholderOpacity}>
            <defs>
                <pattern
                    id={stripeId}
                    width="4"
                    height="4"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(30)"
                >
                    <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="4"
                        stroke={getStripeColor(tone)}
                        strokeWidth="0.95"
                        opacity="0.95"
                    />
                </pattern>
            </defs>

            <path d={path} fill="transparent" />
            <path d={path} fill={`url(#${stripeId})`} />
        </g>
    )
}

function Metric({
    label,
    value,
    tone,
    accentColor,
}: {
    label: string
    value: number | string
    tone: 'neutral' | 'started' | 'completed' | 'irs'
    accentColor?: string
}) {
    const legendColor = {
        neutral: 'bg-slate-300 dark:bg-slate-500',
        started: 'bg-amber-400 dark:bg-amber-300',
        completed: 'bg-indigo-500 dark:bg-indigo-300',
        irs: 'bg-green-600 dark:bg-green-400',
    }[tone]

    return (
        <div className="py-3">
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                    <span
                        className={cn('h-2.5 w-2.5 rounded-[4px]', !accentColor && legendColor)}
                        style={accentColor ? { backgroundColor: accentColor } : undefined}
                    />
                    <div className="text-[11px] text-muted-foreground">{label}</div>
                </div>
                <div className="text-base font-medium text-right text-foreground">{value}</div>
            </div>
        </div>
    )
}

function WeeklyPlanXAxisTick({
    x = 0,
    y = 0,
    payload,
    focusCycleId,
    compact,
}: {
    x?: number
    y?: number
    payload?: {
        value?: string
        payload?: {
            cycleId?: string | null
        }
    }
    focusCycleId: string
    compact: boolean
}) {
    const isFocus = payload?.payload?.cycleId === focusCycleId

    return (
        <text
            x={x}
            y={y}
            dy={16}
            textAnchor="middle"
            style={{
                fill: isFocus ? 'var(--foreground)' : 'var(--muted-foreground)',
            }}
            fontSize={compact ? 11 : 12}
            fontWeight={isFocus ? 500 : 400}
        >
            {payload?.value ?? ''}
        </text>
    )
}

function WeeklyPlanTrendTooltip({
    active,
    payload,
    label,
}: {
    active?: boolean
    payload?: Array<{
        dataKey?: string | number
        value?: string | number
        payload?: {
            label: string
            isPlaceholder?: boolean
        }
    }>
    label?: string | number
}) {
    const datum = payload?.[0]?.payload
    if (!active || !payload?.length || !datum) return null

    const rows = [
        { key: 'irsScore', label: '周 IRS 偏移', color: getIRSColor(getNumericTooltipValue(payload, 'irsScore')), value: formatTooltipValue(payload, 'irsScore', false, true) },
        { key: 'totalTasks', label: '总任务数', color: 'bg-slate-300 dark:bg-slate-500', value: formatTooltipValue(payload, 'totalTasks') },
        { key: 'startedTasks', label: '开始任务数', color: 'bg-amber-400 dark:bg-amber-300', value: formatTooltipValue(payload, 'startedTasks') },
        { key: 'completedTasks', label: '完成任务数', color: 'bg-indigo-500 dark:bg-indigo-300', value: formatTooltipValue(payload, 'completedTasks') },
    ]

    return (
        <div className="min-w-[220px] rounded-[10px] border border-border bg-background px-4 py-3 shadow-[0_10px_30px_rgba(15,23,42,0.1)]">
            <div className="text-[13px] font-medium text-foreground">
                {datum.isPlaceholder ? `${label} · 无周期` : label}
            </div>
            <div className="mt-3 space-y-2.5">
                {rows.map((row, index) => (
                    <React.Fragment key={row.key}>
                        <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-2">
                                <span
                                    className={cn('h-2.5 w-2.5 rounded-[4px]', typeof row.color === 'string' && row.color.startsWith('#') ? undefined : row.color)}
                                    style={typeof row.color === 'string' && row.color.startsWith('#') ? { backgroundColor: row.color } : undefined}
                                />
                                <span className="text-[13px] text-foreground">{row.label}</span>
                            </div>
                            <span className="text-[13px] font-medium text-foreground">{row.value}</span>
                        </div>
                        {index === 0 ? <div className="border-t border-border/70" /> : null}
                    </React.Fragment>
                ))}
            </div>
        </div>
    )
}

function formatTooltipValue(
    payload: Array<{
        dataKey?: string | number
        value?: string | number
    }>,
    key: string,
    isPercent = false,
    signed = false
) {
    const numericValue = getNumericTooltipValue(payload, key)
    if (isPercent) return `${numericValue.toFixed(1)}%`
    if (signed) return formatOffsetScore(numericValue)
    return numericValue
}

function getNumericTooltipValue(
    payload: Array<{
        dataKey?: string | number
        value?: string | number
    }>,
    key: string
) {
    const entry = payload.find((item) => item.dataKey === key)
    return typeof entry?.value === 'number' ? entry.value : Number(entry?.value || 0)
}

const IRS_COLOR_STOPS = [
    { score: -100, color: '#245C9A' },
    { score: -60, color: '#2F7FC1' },
    { score: -20, color: '#79BDE8' },
    { score: 0, color: '#6AAE7F' },
    { score: 20, color: '#D2A84C' },
    { score: 60, color: '#D57A45' },
    { score: 100, color: '#B95454' },
] as const

function getIRSColor(score: number) {
    const clampedScore = clamp(score, -100, 100)

    for (let index = 0; index < IRS_COLOR_STOPS.length - 1; index += 1) {
        const current = IRS_COLOR_STOPS[index]
        const next = IRS_COLOR_STOPS[index + 1]

        if (clampedScore <= next.score) {
            const progress = next.score === current.score
                ? 0
                : (clampedScore - current.score) / (next.score - current.score)

            return interpolateHexColor(current.color, next.color, progress)
        }
    }

    return IRS_COLOR_STOPS[IRS_COLOR_STOPS.length - 1].color
}

function buildIRSGradientStops(points: WeeklyPlanTrendWindow['points']) {
    if (points.length <= 1) {
        const color = getIRSColor(points[0]?.irsScore ?? 0)
        return [
            { offset: '0%', color },
            { offset: '100%', color },
        ]
    }

    return points.map((point, index) => ({
        offset: `${(index / (points.length - 1)) * 100}%`,
        color: getIRSColor(point.irsScore),
    }))
}

function clamp(value: number, min: number, max: number) {
    return Math.min(Math.max(value, min), max)
}

function interpolateHexColor(startHex: string, endHex: string, progress: number) {
    const start = hexToRgb(startHex)
    const end = hexToRgb(endHex)
    const ratio = clamp(progress, 0, 1)

    return rgbToHex({
        r: Math.round(start.r + (end.r - start.r) * ratio),
        g: Math.round(start.g + (end.g - start.g) * ratio),
        b: Math.round(start.b + (end.b - start.b) * ratio),
    })
}

function hexToRgb(hex: string) {
    const normalized = hex.replace('#', '')
    const value = Number.parseInt(normalized, 16)

    return {
        r: (value >> 16) & 255,
        g: (value >> 8) & 255,
        b: value & 255,
    }
}

function rgbToHex({
    r,
    g,
    b,
}: {
    r: number
    g: number
    b: number
}) {
    return `#${[r, g, b]
        .map((channel) => clamp(channel, 0, 255).toString(16).padStart(2, '0'))
        .join('')}`
}

function getStripeColor(tone: SlantedTone) {
    switch (tone) {
        case 'started':
            return '#FBBF24'
        case 'completed':
            return '#818CF8'
        default:
            return '#94A3B8'
    }
}

function getMaxTaskValue(points: WeeklyPlanTrendWindow['points']) {
    return points.reduce((max, point) => {
        return Math.max(max, point.totalTasks, point.startedTasks, point.completedTasks)
    }, 0)
}

function getTaskAxisMax(maxTaskValue: number) {
    if (maxTaskValue <= 0) return 4

    const targetRatio = 0.88
    const desiredMax = maxTaskValue / targetRatio
    const step = getNiceAxisStep(desiredMax / 4)

    return step * 4
}

function buildTaskTicks(max: number) {
    return buildQuartileTicks(max)
}

function buildIRSTicks() {
    return [-100, -50, 0, 50, 100]
}

function formatOffsetScore(score: number) {
    if (score > 0) return `+${score.toFixed(1)}`
    if (score < 0) return score.toFixed(1)
    return '0.0'
}

function buildQuartileTicks(max: number) {
    const step = max / 4
    return [0, step, step * 2, step * 3, step * 4]
}

function getNiceAxisStep(value: number) {
    if (value <= 0.5) return 0.5
    if (value <= 1) return 1
    if (value <= 1.25) return 1.25
    if (value <= 1.5) return 1.5
    if (value <= 1.75) return 1.75
    if (value <= 2) return 2
    if (value <= 2.5) return 2.5
    if (value <= 3) return 3
    if (value <= 3.5) return 3.5
    if (value <= 4) return 4
    if (value <= 5) return 5
    if (value <= 6) return 6
    if (value <= 7.5) return 7.5
    if (value <= 10) return 10

    const magnitude = 10 ** Math.floor(Math.log10(value))
    const normalized = value / magnitude

    if (normalized <= 1) return magnitude
    if (normalized <= 1.25) return 1.25 * magnitude
    if (normalized <= 1.5) return 1.5 * magnitude
    if (normalized <= 2) return 2 * magnitude
    if (normalized <= 2.5) return 2.5 * magnitude
    if (normalized <= 3) return 3 * magnitude
    if (normalized <= 4) return 4 * magnitude
    if (normalized <= 5) return 5 * magnitude
    if (normalized <= 6) return 6 * magnitude
    if (normalized <= 7.5) return 7.5 * magnitude

    return 10 * magnitude
}

function formatAxisTick(value: number) {
    if (Math.abs(value) >= 100 || Number.isInteger(value)) {
        return `${Math.round(value)}`
    }

    const rounded = Math.round(value * 10) / 10
    if (Number.isInteger(rounded)) {
        return `${rounded}`
    }

    return rounded.toFixed(1)
}
