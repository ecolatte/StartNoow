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

interface ConfidenceHistogramProps {
  data: Array<{
    range: string
    count: number
  }>
}

const COLORS = [
  "hsl(0, 0%, 63%)",      // gray - 0-30%
  "hsl(45, 93%, 47%)",    // yellow - 30-50%
  "hsl(217, 91%, 60%)",   // blue - 50-70%
  "hsl(142, 76%, 46%)",   // green - 70-90%
  "hsl(142, 76%, 36%)",   // dark green - 90-100%
]

export function ConfidenceHistogram({ data }: ConfidenceHistogramProps) {
  if (data.every(d => d.count === 0)) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无置信度数据
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={220} initialDimension={{ width: 1, height: 220 }}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
        <XAxis
          dataKey="range"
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
          formatter={(value) => [`${value ?? 0} 个权重`, '数量']}
        />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={50}>
          {data.map((_, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[index]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
