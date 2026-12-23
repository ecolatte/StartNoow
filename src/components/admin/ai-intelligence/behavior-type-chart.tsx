"use client"

import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from "recharts"

interface BehaviorTypeChartProps {
  data: Array<{
    type: string
    count: number
  }>
}

const COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(210, 70%, 60%)",
  "hsl(180, 60%, 50%)",
  "hsl(150, 60%, 50%)",
  "hsl(30, 70%, 55%)",
  "hsl(0, 60%, 55%)",
  "hsl(270, 60%, 60%)",
  "hsl(330, 60%, 55%)",
]

const TYPE_LABELS: Record<string, string> = {
  task_created: '任务创建',
  task_completed: '任务完成',
  task_updated: '任务更新',
  task_deleted: '任务删除',
  project_created: '项目创建',
  project_updated: '项目更新',
  document_created: '文档创建',
  document_updated: '文档更新',
  ai_interaction: 'AI 交互',
  navigation: '页面导航',
  search: '搜索',
  preference_set: '偏好设置',
}

export function BehaviorTypeChart({ data }: BehaviorTypeChartProps) {
  const chartData = data.map(item => ({
    name: TYPE_LABELS[item.type] || item.type,
    value: item.count,
    type: item.type,
  }))

  return (
    <ResponsiveContainer width="100%" height={250} initialDimension={{ width: 1, height: 250 }}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={50}
          outerRadius={80}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }) =>
            (percent ?? 0) > 0.05 ? `${name} ${((percent ?? 0) * 100).toFixed(0)}%` : ''
          }
          labelLine={false}
        >
          {chartData.map((_, index) => (
            <Cell
              key={`cell-${index}`}
              fill={COLORS[index % COLORS.length]}
              className="stroke-background"
              strokeWidth={2}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "8px",
          }}
          formatter={(value, name) => [
            `${(value ?? 0).toLocaleString()} 次`,
            name
          ]}
        />
        <Legend
          verticalAlign="bottom"
          height={36}
          formatter={(value) => (
            <span className="text-xs text-muted-foreground">{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}
