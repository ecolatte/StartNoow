'use client'

import * as React from 'react'
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'
import { MeasuredChartContainer } from '@/components/ui/measured-chart-container'
import { cn } from '@/lib/utils'
import { RISK_THRESHOLDS, OVERLOAD_THRESHOLD } from '@/lib/math/irs-engine'

interface IRSHistoryChartProps {
    data: {
        label: string
        irsScore: number
        prsScore?: number
    }[]
    className?: string
}

/**
 * IRS/PRS 历史趋势图表
 * 组合折线图显示 IRS 压力值和 PRS 效能值的变化趋势
 */
export function IRSHistoryChart({ data, className }: IRSHistoryChartProps) {
    return (
        <MeasuredChartContainer className={cn('w-full h-[300px]', className)}>
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
                <LineChart
                    data={data}
                    margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                >
                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        opacity={0.5}
                    />
                    <XAxis
                        dataKey="label"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                    />
                    <YAxis
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: 'var(--popover)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                        }}
                        labelStyle={{ color: 'var(--foreground)' }}
                        formatter={(value, name) => {
                            const numValue = typeof value === 'number' ? value : 0
                            return [
                                `${numValue.toFixed(1)}%`,
                                name === 'irsScore' ? 'IRS 压力值' : 'PRS 效能值',
                            ]
                        }}
                    />
                    <Legend
                        formatter={(value) =>
                            value === 'irsScore' ? 'IRS 压力值' : 'PRS 效能值'
                        }
                    />

                    {/* 过载阈值参考线 */}
                    <Line
                        type="monotone"
                        dataKey={() => OVERLOAD_THRESHOLD}
                        stroke="var(--destructive)"
                        strokeDasharray="5 5"
                        strokeWidth={1}
                        dot={false}
                        name="threshold"
                        legendType="none"
                    />

                    {/* IRS 曲线 */}
                    <Line
                        type="monotone"
                        dataKey="irsScore"
                        stroke="hsl(var(--chart-1))"
                        strokeWidth={2}
                        dot={{ fill: 'hsl(var(--chart-1))', r: 4 }}
                        activeDot={{ r: 6, stroke: 'hsl(var(--background))', strokeWidth: 2 }}
                    />

                    {/* PRS 曲线 */}
                    <Line
                        type="monotone"
                        dataKey="prsScore"
                        stroke="hsl(var(--chart-2))"
                        strokeWidth={2}
                        dot={{ fill: 'hsl(var(--chart-2))', r: 4 }}
                        activeDot={{ r: 6, stroke: 'hsl(var(--background))', strokeWidth: 2 }}
                    />
                </LineChart>
            </ResponsiveContainer>
        </MeasuredChartContainer>
    )
}

interface BurnUpChartProps {
    data: {
        day: string
        completed: number
        total: number
        irsAccumulated?: number
    }[]
    className?: string
}

/**
 * Burn-up 图表
 * 显示周期内任务完成进度和累计 IRS
 */
export function BurnUpChart({ data, className }: BurnUpChartProps) {
    return (
        <MeasuredChartContainer className={cn('w-full h-[300px]', className)}>
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
                <AreaChart
                    data={data}
                    margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                >
                    <defs>
                        <linearGradient id="irsGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--chart-3))" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="hsl(var(--chart-3))" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="completedGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--chart-2))" stopOpacity={0.4} />
                            <stop offset="95%" stopColor="hsl(var(--chart-2))" stopOpacity={0} />
                        </linearGradient>
                    </defs>

                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        opacity={0.5}
                    />
                    <XAxis
                        dataKey="day"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                    />
                    <YAxis
                        yAxisId="left"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                    />
                    <YAxis
                        yAxisId="right"
                        orientation="right"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, 'auto']}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: 'var(--popover)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                        }}
                        labelStyle={{ color: 'var(--foreground)' }}
                    />
                    <Legend />

                    {/* IRS 累计值背景 */}
                    <Area
                        yAxisId="right"
                        type="monotone"
                        dataKey="irsAccumulated"
                        name="累计 IRS"
                        stroke="hsl(var(--chart-3))"
                        fill="url(#irsGradient)"
                        strokeWidth={1}
                    />

                    {/* 总任务数线 */}
                    <Line
                        yAxisId="left"
                        type="stepAfter"
                        dataKey="total"
                        name="总任务"
                        stroke="hsl(var(--muted-foreground))"
                        strokeWidth={2}
                        strokeDasharray="5 5"
                        dot={false}
                    />

                    {/* 已完成任务区域 */}
                    <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="completed"
                        name="已完成"
                        stroke="hsl(var(--chart-2))"
                        fill="url(#completedGradient)"
                        strokeWidth={2}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </MeasuredChartContainer>
    )
}

interface CycleComparisonChartProps {
    data: {
        name: string
        irsScore: number
        prsScore: number
        taskCount: number
    }[]
    className?: string
}

/**
 * 周期对比柱状图
 */
export function CycleComparisonChart({ data, className }: CycleComparisonChartProps) {
    return (
        <MeasuredChartContainer className={cn('w-full h-[200px]', className)}>
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
                <BarChart
                    data={data}
                    margin={{ top: 10, right: 30, left: 20, bottom: 5 }}
                >
                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                        opacity={0.5}
                    />
                    <XAxis
                        dataKey="name"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                    />
                    <YAxis
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, 100]}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: 'var(--popover)',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                        }}
                        labelStyle={{ color: 'var(--foreground)' }}
                        formatter={(value, name) => {
                            const numValue = typeof value === 'number' ? value : 0
                            return [
                                `${numValue.toFixed(1)}%`,
                                name === 'irsScore' ? 'IRS 压力值' : 'PRS 效能值',
                            ]
                        }}
                    />
                    <Legend
                        formatter={(value) =>
                            value === 'irsScore' ? 'IRS 压力' : 'PRS 效能'
                        }
                    />
                    <Bar
                        dataKey="irsScore"
                        fill="hsl(var(--chart-1))"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={40}
                    />
                    <Bar
                        dataKey="prsScore"
                        fill="hsl(var(--chart-2))"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={40}
                    />
                </BarChart>
            </ResponsiveContainer>
        </MeasuredChartContainer>
    )
}
