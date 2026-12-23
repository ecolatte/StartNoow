"use client"

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts"

interface BehaviorTrendChartProps {
  data: Array<{
    date: string
    task_created: number
    task_completed: number
    ai_interaction: number
    other: number
  }>
}

export function BehaviorTrendChart({ data }: BehaviorTrendChartProps) {
  return (
    <ResponsiveContainer width="100%" height={280} initialDimension={{ width: 1, height: 280 }}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "8px",
          }}
          formatter={(value, name) => {
            const labels: Record<string, string> = {
              task_created: '任务创建',
              task_completed: '任务完成',
              ai_interaction: 'AI 交互',
              other: '其他',
            }
            return [value ?? 0, labels[name as string] || name]
          }}
        />
        <Legend
          formatter={(value) => {
            const labels: Record<string, string> = {
              task_created: '任务创建',
              task_completed: '任务完成',
              ai_interaction: 'AI 交互',
              other: '其他',
            }
            return labels[value] || value
          }}
        />
        <Line
          type="monotone"
          dataKey="task_created"
          name="task_created"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
        <Line
          type="monotone"
          dataKey="task_completed"
          name="task_completed"
          stroke="hsl(142, 76%, 36%)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
        <Line
          type="monotone"
          dataKey="ai_interaction"
          name="ai_interaction"
          stroke="hsl(217, 91%, 60%)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
        <Line
          type="monotone"
          dataKey="other"
          name="other"
          stroke="hsl(var(--muted-foreground))"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
