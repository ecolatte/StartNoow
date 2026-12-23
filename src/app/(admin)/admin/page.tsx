import { Suspense } from "react"
import { Users, Building2, Bot, TrendingUp, Activity, AlertCircle, Zap, DollarSign } from "lucide-react"
import { StatCard } from "@/components/admin"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { prisma } from "@/lib/prisma"
import { TokenTrendChart } from "@/components/admin/token-trend-chart"

async function getStats() {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  const [
    totalUsers,
    totalWorkspaces,
    todayUsers,
    yesterdayUsers,
    recentWorkspaces,
    todayTokenStats,
    yesterdayTokenStats,
    monthTokenStats,
    todayErrorCount,
    todayTotalCalls,
    recentAiCalls,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.workspace.count(),
    prisma.user.count({
      where: { createdAt: { gte: startOfToday } },
    }),
    prisma.user.count({
      where: {
        createdAt: {
          gte: startOfYesterday,
          lt: startOfToday,
        },
      },
    }),
    prisma.workspace.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      include: {
        owner: {
          select: { name: true, email: true },
        },
        _count: {
          select: { members: true },
        },
      },
    }),
    // 今日 Token 统计
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: startOfToday } },
      _sum: { totalTokens: true, cost: true },
    }),
    // 昨日 Token 统计
    prisma.aiUsageLog.aggregate({
      where: {
        createdAt: { gte: startOfYesterday, lt: startOfToday },
      },
      _sum: { totalTokens: true },
    }),
    // 本月 Token 统计
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: startOfMonth } },
      _sum: { cost: true },
    }),
    // 今日错误数
    prisma.aiUsageLog.count({
      where: { createdAt: { gte: startOfToday }, error: true },
    }),
    // 今日总调用数
    prisma.aiUsageLog.count({
      where: { createdAt: { gte: startOfToday } },
    }),
    // 最近 AI 调用
    prisma.aiUsageLog.findMany({
      take: 10,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true, email: true } },
        workspace: { select: { name: true } },
      },
    }),
  ])

  // 计算用户增长率
  const userGrowth = yesterdayUsers > 0
    ? Math.round(((todayUsers - yesterdayUsers) / yesterdayUsers) * 100)
    : todayUsers > 0 ? 100 : 0

  // Token 统计
  const todayTokens = todayTokenStats._sum.totalTokens || 0
  const yesterdayTokens = yesterdayTokenStats._sum.totalTokens || 0
  const todayCost = todayTokenStats._sum.cost || 0
  const monthCost = monthTokenStats._sum.cost || 0
  
  // Token 增长率
  const tokenGrowth = yesterdayTokens > 0
    ? Math.round(((todayTokens - yesterdayTokens) / yesterdayTokens) * 100)
    : todayTokens > 0 ? 100 : 0

  // 错误率
  const errorRate = todayTotalCalls > 0
    ? ((todayErrorCount / todayTotalCalls) * 100).toFixed(1)
    : "0.0"

  return {
    totalUsers,
    totalWorkspaces,
    todayUsers,
    userGrowth,
    recentWorkspaces,
    todayTokens,
    tokenGrowth,
    todayCost,
    monthCost,
    errorRate,
    todayTotalCalls,
    recentAiCalls,
  }
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => (
        <Card key={i}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-4" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-8 w-16" />
            <Skeleton className="mt-1 h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function formatTokens(tokens: number): string {
  if (tokens >= 1000000) {
    return `${(tokens / 1000000).toFixed(1)}M`
  }
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}K`
  }
  return tokens.toString()
}

function formatCost(cost: number): string {
  // 假设 cost 是 USD，转换为 CNY (汇率约 7.2)
  const cny = cost * 7.2
  if (cny >= 1000) {
    return `¥${(cny / 1000).toFixed(1)}K`
  }
  return `¥${cny.toFixed(2)}`
}

async function StatsCards() {
  const stats = await getStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
      <StatCard
        title="总用户数"
        value={stats.totalUsers}
        description="平台注册用户"
        icon={Users}
      />
      <StatCard
        title="总团队数"
        value={stats.totalWorkspaces}
        description="活跃团队"
        icon={Building2}
      />
      <StatCard
        title="今日新增用户"
        value={stats.todayUsers}
        description="较昨日"
        icon={TrendingUp}
        trend={{
          value: stats.userGrowth,
          isPositive: stats.userGrowth >= 0,
        }}
      />
      <StatCard
        title="今日 Token 消耗"
        value={formatTokens(stats.todayTokens)}
        description={`今日成本 ${formatCost(stats.todayCost)}`}
        icon={Bot}
        trend={{
          value: stats.tokenGrowth,
          isPositive: stats.tokenGrowth <= 0, // Token 消耗减少是好事
        }}
      />
      <StatCard
        title="API 错误率"
        value={`${stats.errorRate}%`}
        description={`今日 ${stats.todayTotalCalls} 次调用`}
        icon={AlertCircle}
        trend={{
          value: parseFloat(stats.errorRate),
          isPositive: parseFloat(stats.errorRate) < 1, // 错误率低于 1% 是好的
        }}
      />
    </div>
  )
}

async function RecentWorkspaces() {
  const stats = await getStats()

  return (
    <Card>
      <CardHeader>
        <CardTitle>最新注册团队</CardTitle>
        <CardDescription>最近创建的团队</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {stats.recentWorkspaces.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无数据</p>
          ) : (
            stats.recentWorkspaces.map((workspace) => (
              <div
                key={workspace.id}
                className="flex items-center justify-between rounded-lg border p-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {workspace.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {workspace.owner.name || workspace.owner.email}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium">
                    {workspace._count.members} 成员
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(workspace.createdAt).toLocaleDateString("zh-CN")}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}

async function RecentAiCalls() {
  const stats = await getStats()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Zap className="h-4 w-4" />
          最新 AI 调用
        </CardTitle>
        <CardDescription>实时 AI 请求动态</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {stats.recentAiCalls.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无 AI 调用记录</p>
          ) : (
            stats.recentAiCalls.map((call) => (
              <div
                key={call.id}
                className="flex items-center justify-between rounded-lg border p-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={call.error ? "destructive" : "secondary"} className="text-xs">
                      {call.model}
                    </Badge>
                    {call.error && (
                      <Badge variant="destructive" className="text-xs">错误</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {call.user.name || call.user.email} · {call.workspace?.name || "个人"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium">
                    {formatTokens(call.totalTokens)} tokens
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(call.createdAt).toLocaleTimeString("zh-CN")}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}

async function CostSummary() {
  const stats = await getStats()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <DollarSign className="h-4 w-4" />
          成本概览
        </CardTitle>
        <CardDescription>AI 调用成本统计</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">今日成本</span>
            <span className="text-lg font-semibold">{formatCost(stats.todayCost)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">本月累计</span>
            <span className="text-lg font-semibold">{formatCost(stats.monthCost)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">预估月成本</span>
            <span className="text-lg font-semibold text-orange-600">
              {formatCost(stats.monthCost * (30 / new Date().getDate()))}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

async function SystemStatus() {
  // 检测数据库连接
  let dbStatus = "正常"
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    dbStatus = "异常"
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>系统状态</CardTitle>
        <CardDescription>服务健康度监控</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className={`h-4 w-4 ${dbStatus === "正常" ? "text-green-500" : "text-red-500"}`} />
              <span className="text-sm">数据库连接</span>
            </div>
            <span className={`text-sm font-medium ${dbStatus === "正常" ? "text-green-600" : "text-red-600"}`}>
              {dbStatus}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-green-500" />
              <span className="text-sm">AI 服务</span>
            </div>
            <span className="text-sm font-medium text-green-600">正常</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-green-500" />
              <span className="text-sm">Token 监控</span>
            </div>
            <span className="text-sm font-medium text-green-600">已启用</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">运营数据</h2>
        <p className="text-muted-foreground">
          平台整体运营数据概览
        </p>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards />
      </Suspense>

      {/* Token 趋势图 */}
      <Suspense fallback={<Skeleton className="h-[300px]" />}>
        <TokenTrendChart />
      </Suspense>

      {/* 内容区域 */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Suspense fallback={<Skeleton className="h-[300px]" />}>
          <RecentWorkspaces />
        </Suspense>

        <Suspense fallback={<Skeleton className="h-[300px]" />}>
          <RecentAiCalls />
        </Suspense>

        <div className="space-y-4">
          <Suspense fallback={<Skeleton className="h-[140px]" />}>
            <CostSummary />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-[140px]" />}>
            <SystemStatus />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
