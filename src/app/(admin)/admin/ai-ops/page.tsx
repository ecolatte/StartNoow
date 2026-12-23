import { Suspense } from "react"
import { Bot, Zap, AlertTriangle, TrendingUp, DollarSign, Activity } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { StatCard } from "@/components/admin"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"

// 获取今日统计
async function getTodayStats() {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const [todayStats, totalStats, errorCount] = await Promise.all([
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: today } },
      _sum: { totalTokens: true, cost: true },
      _count: true,
    }),
    prisma.aiUsageLog.aggregate({
      _sum: { totalTokens: true, cost: true },
      _count: true,
    }),
    prisma.aiUsageLog.count({
      where: { error: true },
    }),
  ])

  const totalCount = totalStats._count || 0
  const errorRate = totalCount > 0 ? (errorCount / totalCount) * 100 : 0

  return {
    todayTokens: todayStats._sum.totalTokens || 0,
    todayCost: todayStats._sum.cost || 0,
    todayCalls: todayStats._count || 0,
    totalTokens: totalStats._sum.totalTokens || 0,
    totalCost: totalStats._sum.cost || 0,
    totalCalls: totalStats._count || 0,
    errorRate,
  }
}

// 获取模型使用统计
async function getModelStats() {
  const stats = await prisma.aiUsageLog.groupBy({
    by: ["model"],
    _sum: { totalTokens: true, cost: true },
    _count: true,
    orderBy: { _count: { model: "desc" } },
  })

  return stats
}

// 获取最近调用记录
async function getRecentCalls() {
  const calls = await prisma.aiUsageLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      user: { select: { name: true, email: true } },
      workspace: { select: { name: true } },
    },
  })

  return calls
}

// 获取企业 Token 消耗排行
async function getTopWorkspaces() {
  const stats = await prisma.aiUsageLog.groupBy({
    by: ["workspaceId"],
    _sum: { totalTokens: true, cost: true },
    _count: true,
    orderBy: { _sum: { totalTokens: "desc" } },
    take: 10,
  })

  // 获取工作区名称
  const workspaceIds = stats.map((s) => s.workspaceId).filter(Boolean) as string[]
  const workspaces = await prisma.workspace.findMany({
    where: { id: { in: workspaceIds } },
    select: { id: true, name: true },
  })

  const workspaceMap = new Map(workspaces.map((w) => [w.id, w.name]))

  return stats.map((s) => ({
    ...s,
    workspaceName: s.workspaceId ? workspaceMap.get(s.workspaceId) || "未知" : "个人",
  }))
}

function formatTokens(tokens: number): string {
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(2)}M`
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}K`
  return tokens.toString()
}

function formatCost(cost: number): string {
  const cny = cost * 7.2
  if (cny >= 1000) return `¥${(cny / 1000).toFixed(1)}K`
  return `¥${cny.toFixed(2)}`
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
    </div>
  )
}

async function StatsCards() {
  const stats = await getTodayStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="今日 Token 消耗"
        value={formatTokens(stats.todayTokens)}
        description={`${stats.todayCalls} 次调用`}
        icon={Bot}
      />
      <StatCard
        title="今日成本"
        value={formatCost(stats.todayCost)}
        description="预估 CNY"
        icon={DollarSign}
      />
      <StatCard
        title="累计 Token"
        value={formatTokens(stats.totalTokens)}
        description={`${stats.totalCalls} 次调用`}
        icon={TrendingUp}
      />
      <StatCard
        title="错误率"
        value={`${stats.errorRate.toFixed(1)}%`}
        description="历史错误率"
        icon={AlertTriangle}
        className={stats.errorRate > 5 ? "border-red-200" : ""}
      />
    </div>
  )
}

async function ModelStats() {
  const stats = await getModelStats()

  if (stats.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无模型使用数据
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {stats.map((stat) => (
        <div key={stat.model} className="flex items-center justify-between rounded-lg border p-4">
          <div className="flex items-center gap-4">
            <Bot className="h-8 w-8 text-blue-500" />
            <div>
              <p className="font-medium">{stat.model}</p>
              <p className="text-sm text-muted-foreground">{stat._count} 次调用</p>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <p className="text-sm font-medium">{formatTokens(stat._sum.totalTokens || 0)}</p>
              <p className="text-xs text-muted-foreground">Token 消耗</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium text-orange-600">{formatCost(stat._sum.cost || 0)}</p>
              <p className="text-xs text-muted-foreground">成本</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

async function TopWorkspaces() {
  const stats = await getTopWorkspaces()

  if (stats.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无团队消耗数据
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>排名</TableHead>
          <TableHead>团队</TableHead>
          <TableHead className="text-right">调用次数</TableHead>
          <TableHead className="text-right">Token 消耗</TableHead>
          <TableHead className="text-right">成本</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {stats.map((stat, index) => (
          <TableRow key={stat.workspaceId || "personal"}>
            <TableCell>
              <Badge variant={index < 3 ? "default" : "secondary"}>
                #{index + 1}
              </Badge>
            </TableCell>
            <TableCell className="font-medium">{stat.workspaceName}</TableCell>
            <TableCell className="text-right">{stat._count}</TableCell>
            <TableCell className="text-right">{formatTokens(stat._sum.totalTokens || 0)}</TableCell>
            <TableCell className="text-right text-orange-600">{formatCost(stat._sum.cost || 0)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

async function RecentCalls() {
  const calls = await getRecentCalls()

  if (calls.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无调用记录
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>模型</TableHead>
          <TableHead>用户</TableHead>
          <TableHead>团队</TableHead>
          <TableHead className="text-right">Token</TableHead>
          <TableHead className="text-right">成本</TableHead>
          <TableHead>时间</TableHead>
          <TableHead>状态</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {calls.map((call) => (
          <TableRow key={call.id}>
            <TableCell>
              <Badge variant="secondary">{call.model}</Badge>
            </TableCell>
            <TableCell>
              <span className="text-sm">{call.user.name || call.user.email}</span>
            </TableCell>
            <TableCell>
              <span className="text-sm text-muted-foreground">
                {call.workspace?.name || "个人"}
              </span>
            </TableCell>
            <TableCell className="text-right font-medium">
              {formatTokens(call.totalTokens)}
            </TableCell>
            <TableCell className="text-right text-orange-600">
              {formatCost(call.cost)}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {new Date(call.createdAt).toLocaleString("zh-CN")}
            </TableCell>
            <TableCell>
              {call.error ? (
                <Badge variant="destructive">错误</Badge>
              ) : (
                <Badge variant="outline" className="text-green-600 border-green-600">成功</Badge>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function AiOpsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">AI 运维</h2>
        <p className="text-muted-foreground">
          监控 AI 模型使用情况和成本
        </p>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 模型使用统计 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              模型使用统计
            </CardTitle>
            <CardDescription>
              各模型的调用次数和消耗
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <ModelStats />
            </Suspense>
          </CardContent>
        </Card>

        {/* 团队消耗排行 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              团队消耗排行
            </CardTitle>
            <CardDescription>
              Token 消耗 Top 10 团队
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <TopWorkspaces />
            </Suspense>
          </CardContent>
        </Card>
      </div>

      {/* 最近调用记录 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5" />
            最近调用记录
          </CardTitle>
          <CardDescription>
            最近 20 条 AI API 调用日志
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64" />}>
            <RecentCalls />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
