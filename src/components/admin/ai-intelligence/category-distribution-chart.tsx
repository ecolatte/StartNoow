"use client"

import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from "recharts"

interface CategoryDistributionChartProps {
  data: Array<{
    category: string
    count: number
    avgConfidence: number
  }>
}

const COLORS = [
  "hsl(var(--primary))",
  "hsl(217, 91%, 60%)",
  "hsl(142, 76%, 46%)",
  "hsl(45, 93%, 47%)",
]

const CATEGORY_LABELS: Record<string, string> = {
  priority: '优先级',
  complexity: '复杂度',
  time_estimate: '时间估算',
  task_type: '任务类型',
}

export function CategoryDistributionChart({ data }: CategoryDistributionChartProps) {
  if (data.length === 0 || data.every(d => d.count === 0)) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无类别数据
      </div>
    )
  }

  const chartData = data.map(item => ({
    name: CATEGORY_LABELS[item.category] || item.category,
    value: item.count,
    avgConfidence: item.avgConfidence,
  }))

  return (
    <ResponsiveContainer width="100%" height={220} initialDimension={{ width: 1, height: 220 }}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={40}
          outerRadius={70}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }) =>
            (percent ?? 0) > 0.1 ? `${name}` : ''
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
          formatter={(value, name, props) => {
            const item = props.payload
            return [
              `${value ?? 0} 个权重 (平均置信度: ${((item.avgConfidence ?? 0) * 100).toFixed(1)}%)`,
              name
            ]
          }}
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
