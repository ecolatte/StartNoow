"use client"

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts"

interface LearningProgressChartProps {
  data: Array<{
    category: string
    avgConfidence: number
    avgWeight: number
    count: number
    totalSamples: number
  }>
}

const CATEGORY_LABELS: Record<string, string> = {
  priority: '优先级',
  complexity: '复杂度',
  time_estimate: '时间估算',
  task_type: '任务类型',
}

function getConfidenceColor(confidence: number): string {
  if (confidence >= 0.7) return "hsl(142, 76%, 36%)" // green
  if (confidence >= 0.5) return "hsl(217, 91%, 60%)" // blue
  if (confidence >= 0.3) return "hsl(45, 93%, 47%)" // yellow
  return "hsl(0, 0%, 63%)" // gray
}

export function LearningProgressChart({ data }: LearningProgressChartProps) {
  const chartData = data.map(item => ({
    name: CATEGORY_LABELS[item.category] || item.category,
    confidence: Math.round(item.avgConfidence * 100),
    count: item.count,
    samples: item.totalSamples,
    rawConfidence: item.avgConfidence,
  }))

  return (
    <ResponsiveContainer width="100%" height={250} initialDimension={{ width: 1, height: 250 }}>
      <BarChart data={chartData} layout="vertical">
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
        <XAxis
          type="number"
          domain={[0, 100]}
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value) => `${value}%`}
        />
        <YAxis
          type="category"
          dataKey="name"
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={80}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "8px",
          }}
          formatter={(value, _name, props) => {
            const item = props.payload
            return [
              `${value ?? 0}% (权重数: ${item.count}, 样本数: ${item.samples})`,
              '置信度'
            ]
          }}
          labelFormatter={(label) => label}
        />
        <Bar
          dataKey="confidence"
          radius={[0, 4, 4, 0]}
          maxBarSize={30}
        >
          {chartData.map((entry, index) => (
            <Cell
              key={`cell-${index}`}
              fill={getConfidenceColor(entry.rawConfidence)}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
