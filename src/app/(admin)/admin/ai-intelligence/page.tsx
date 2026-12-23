import { Suspense } from "react"

export const dynamic = 'force-dynamic'
import { Brain, Users, Activity, Scale, TrendingUp } from "lucide-react"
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
import { BehaviorTypeChart } from "@/components/admin/ai-intelligence/behavior-type-chart"
import { LearningProgressChart } from "@/components/admin/ai-intelligence/learning-progress-chart"

async function getIntelligenceStats() {
  const now = new Date()
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const [
    totalProfiles,
    activeProfiles,
    totalBehaviorLogs,
    todayBehaviorLogs,
    totalWeights,
    stableWeights,
    avgConfidence,
    behaviorTypeDistribution,
  ] = await Promise.all([
    prisma.userAIProfile.count(),
    prisma.userAIProfile.count({
      where: {
        behaviorLogs: {
          some: { createdAt: { gte: weekAgo } }
        }
      }
    }),
    prisma.userBehaviorLog.count(),
    prisma.userBehaviorLog.count({
      where: { createdAt: { gte: todayStart } }
    }),
    prisma.taskWeightPreference.count(),
    prisma.taskWeightPreference.count({
      where: { confidence: { gte: 0.7 }, sampleCount: { gte: 10 } }
    }),
    prisma.taskWeightPreference.aggregate({
      _avg: { confidence: true }
    }),
    prisma.userBehaviorLog.groupBy({
      by: ['type'],
      _count: true,
      orderBy: { _count: { type: 'desc' } }
    }),
  ])

  return {
    totalProfiles,
    activeProfiles,
    totalBehaviorLogs,
    todayBehaviorLogs,
    totalWeights,
    stableWeights,
    avgConfidence: avgConfidence._avg.confidence || 0,
    behaviorTypeDistribution: behaviorTypeDistribution.map(item => ({
      type: item.type,
      count: item._count,
    })),
  }
}

async function getRecentBehaviorLogs() {
  const logs = await prisma.userBehaviorLog.findMany({
    take: 10,
    orderBy: { createdAt: 'desc' },
    include: {
      profile: true
    }
  })

  // 获取用户信息
  const userIds = logs.map(log => log.profile?.userId).filter(Boolean) as string[]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true }
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  return logs.map(log => ({
    ...log,
    user: log.profile?.userId ? userMap.get(log.profile.userId) : null
  }))
}

async function getLearningProgressByCategory() {
  const stats = await prisma.taskWeightPreference.groupBy({
    by: ['category'],
    _avg: { confidence: true, weight: true },
    _count: true,
    _sum: { sampleCount: true },
  })

  return stats.map(item => ({
    category: item.category,
    avgConfidence: item._avg.confidence || 0,
    avgWeight: item._avg.weight || 1,
    count: item._count,
    totalSamples: item._sum.sampleCount || 0,
  }))
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
    </div>
  )
}

async function StatsCards() {
  const stats = await getIntelligenceStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="用户画像数"
        value={stats.totalProfiles}
        description={`${stats.activeProfiles} 个活跃用户`}
        icon={Users}
      />
      <StatCard
        title="行为日志"
        value={stats.totalBehaviorLogs.toLocaleString()}
        description={`今日 ${stats.todayBehaviorLogs} 条`}
        icon={Activity}
      />
      <StatCard
        title="权重记录"
        value={stats.totalWeights}
        description={`${stats.stableWeights} 个已稳定`}
        icon={Scale}
      />
      <StatCard
        title="平均置信度"
        value={`${(stats.avgConfidence * 100).toFixed(1)}%`}
        description="权重学习置信度"
        icon={TrendingUp}
      />
    </div>
  )
}

function getBehaviorTypeLabel(type: string): string {
  const labels: Record<string, string> = {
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
  return labels[type] || type
}

function getBehaviorTypeBadgeVariant(type: string): "default" | "secondary" | "outline" | "destructive" {
  if (type.startsWith('task_')) return 'default'
  if (type.startsWith('project_') || type.startsWith('document_')) return 'secondary'
  if (type === 'ai_interaction') return 'default'
  return 'outline'
}

async function BehaviorDistribution() {
  const stats = await getIntelligenceStats()

  if (stats.behaviorTypeDistribution.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无行为数据
      </div>
    )
  }

  return <BehaviorTypeChart data={stats.behaviorTypeDistribution} />
}

async function LearningProgress() {
  const stats = await getLearningProgressByCategory()

  if (stats.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无学习数据
      </div>
    )
  }

  return <LearningProgressChart data={stats} />
}

async function RecentBehaviorLogs() {
  const logs = await getRecentBehaviorLogs()

  if (logs.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无行为日志
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>时间</TableHead>
          <TableHead>用户</TableHead>
          <TableHead>类型</TableHead>
          <TableHead>动作</TableHead>
          <TableHead>实体</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {logs.map((log) => (
          <TableRow key={log.id}>
            <TableCell className="text-sm text-muted-foreground">
              {new Date(log.createdAt).toLocaleString("zh-CN")}
            </TableCell>
            <TableCell>
              <span className="text-sm">
                {log.user?.name || log.user?.email || '未知用户'}
              </span>
            </TableCell>
            <TableCell>
              <Badge variant={getBehaviorTypeBadgeVariant(log.type)}>
                {getBehaviorTypeLabel(log.type)}
              </Badge>
            </TableCell>
            <TableCell className="text-sm">{log.action}</TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {log.entityType && log.entityId ? (
                <span>{log.entityType}: {log.entityId.slice(0, 8)}...</span>
              ) : (
                '-'
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function AIIntelligencePage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">AI 智能分析</h2>
        <p className="text-muted-foreground">
          监控用户画像、行为追踪和权重学习系统
        </p>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 行为类型分布 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              行为类型分布
            </CardTitle>
            <CardDescription>
              用户行为事件类型统计
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <BehaviorDistribution />
            </Suspense>
          </CardContent>
        </Card>

        {/* 学习进度概览 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5" />
              学习进度概览
            </CardTitle>
            <CardDescription>
              各类别权重学习平均置信度
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <LearningProgress />
            </Suspense>
          </CardContent>
        </Card>
      </div>

      {/* 最近行为日志 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="h-5 w-5" />
            最近行为日志
          </CardTitle>
          <CardDescription>
            最近 10 条用户行为记录
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64" />}>
            <RecentBehaviorLogs />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
