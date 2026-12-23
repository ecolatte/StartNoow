import { Suspense } from "react"
import { Activity, TrendingUp, CheckCircle, Bot, Search } from "lucide-react"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { BehaviorTrendChart } from "@/components/admin/ai-intelligence/behavior-trend-chart"

interface PageProps {
  searchParams: Promise<{
    type?: string
    page?: string
  }>
}

const PAGE_SIZE = 30

const BEHAVIOR_TYPES = [
  { value: 'all', label: '全部类型' },
  { value: 'task_created', label: '任务创建' },
  { value: 'task_completed', label: '任务完成' },
  { value: 'task_updated', label: '任务更新' },
  { value: 'task_deleted', label: '任务删除' },
  { value: 'ai_interaction', label: 'AI 交互' },
  { value: 'project_created', label: '项目创建' },
  { value: 'project_updated', label: '项目更新' },
  { value: 'document_created', label: '文档创建' },
  { value: 'document_updated', label: '文档更新' },
  { value: 'preference_set', label: '偏好设置' },
]

async function getBehaviorStats() {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const [todayCount, weekCount, taskCreatedCount, aiInteractionCount] = await Promise.all([
    prisma.userBehaviorLog.count({
      where: { createdAt: { gte: todayStart } },
    }),
    prisma.userBehaviorLog.count({
      where: { createdAt: { gte: weekAgo } },
    }),
    prisma.userBehaviorLog.count({
      where: { type: 'task_created', createdAt: { gte: weekAgo } },
    }),
    prisma.userBehaviorLog.count({
      where: { type: 'ai_interaction', createdAt: { gte: weekAgo } },
    }),
  ])

  return { todayCount, weekCount, taskCreatedCount, aiInteractionCount }
}

async function getBehaviorLogs(type?: string, page: number = 1) {
  const where = type && type !== 'all' ? { type } : {}

  const [logs, total] = await Promise.all([
    prisma.userBehaviorLog.findMany({
      where,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      orderBy: { createdAt: 'desc' },
      include: {
        profile: true,
      },
    }),
    prisma.userBehaviorLog.count({ where }),
  ])

  // 获取用户信息
  const userIds = logs.map(log => log.profile?.userId).filter(Boolean) as string[]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true }
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  const logsWithUsers = logs.map(log => ({
    ...log,
    user: log.profile?.userId ? userMap.get(log.profile.userId) : null
  }))

  return { logs: logsWithUsers, total, totalPages: Math.ceil(total / PAGE_SIZE) }
}

async function getBehaviorTrend() {
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const logs = await prisma.userBehaviorLog.groupBy({
    by: ['type'],
    where: { createdAt: { gte: sevenDaysAgo } },
    _count: true,
  })

  // 按日期分组
  const dailyLogs = await prisma.$queryRaw<Array<{ date: string; type: string; count: bigint }>>`
    SELECT
      DATE("createdAt") as date,
      type,
      COUNT(*) as count
    FROM user_behavior_logs
    WHERE "createdAt" >= ${sevenDaysAgo}
    GROUP BY DATE("createdAt"), type
    ORDER BY date ASC
  `

  // 转换为图表数据格式
  const dateMap = new Map<string, { date: string; task_created: number; task_completed: number; ai_interaction: number; other: number }>()

  for (let i = 6; i >= 0; i--) {
    const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000)
    const dateStr = date.toISOString().split('T')[0]
    dateMap.set(dateStr, {
      date: `${date.getMonth() + 1}/${date.getDate()}`,
      task_created: 0,
      task_completed: 0,
      ai_interaction: 0,
      other: 0,
    })
  }

  for (const log of dailyLogs) {
    const dateStr = typeof log.date === 'string' ? log.date : new Date(log.date).toISOString().split('T')[0]
    const entry = dateMap.get(dateStr)
    if (entry) {
      const count = Number(log.count)
      if (log.type === 'task_created' || log.type === 'task_completed' || log.type === 'ai_interaction') {
        entry[log.type] = count
      } else {
        entry.other = (entry.other || 0) + count
      }
    }
  }

  return Array.from(dateMap.values())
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
  if (type === 'task_completed') return 'default'
  if (type.startsWith('task_')) return 'secondary'
  if (type === 'ai_interaction') return 'default'
  return 'outline'
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
    </div>
  )
}

async function StatsCards() {
  const stats = await getBehaviorStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="今日行为数"
        value={stats.todayCount}
        description="今日记录的行为事件"
        icon={Activity}
      />
      <StatCard
        title="本周行为数"
        value={stats.weekCount.toLocaleString()}
        description="最近 7 天"
        icon={TrendingUp}
      />
      <StatCard
        title="任务创建数"
        value={stats.taskCreatedCount}
        description="本周创建的任务"
        icon={CheckCircle}
      />
      <StatCard
        title="AI 交互数"
        value={stats.aiInteractionCount}
        description="本周 AI 对话"
        icon={Bot}
      />
    </div>
  )
}

async function BehaviorTrend() {
  const data = await getBehaviorTrend()

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        暂无趋势数据
      </div>
    )
  }

  return <BehaviorTrendChart data={data} />
}

async function BehaviorLogsTable({ type, page }: { type?: string; page: number }) {
  const { logs, total, totalPages } = await getBehaviorLogs(type, page)

  if (logs.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无行为日志
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>时间</TableHead>
            <TableHead>用户</TableHead>
            <TableHead>类型</TableHead>
            <TableHead>动作</TableHead>
            <TableHead>实体类型</TableHead>
            <TableHead>实体 ID</TableHead>
            <TableHead>元数据</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.map((log) => (
            <TableRow key={log.id}>
              <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                {new Date(log.createdAt).toLocaleString("zh-CN")}
              </TableCell>
              <TableCell>
                <span className="text-sm">
                  {log.user?.name || log.user?.email || '未知'}
                </span>
              </TableCell>
              <TableCell>
                <Badge variant={getBehaviorTypeBadgeVariant(log.type)}>
                  {getBehaviorTypeLabel(log.type)}
                </Badge>
              </TableCell>
              <TableCell className="text-sm">{log.action}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {log.entityType || '-'}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground font-mono">
                {log.entityId ? `${log.entityId.slice(0, 8)}...` : '-'}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground max-w-xs truncate">
                {log.metadata ? JSON.stringify(log.metadata).slice(0, 50) : '-'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* 分页 */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>共 {total.toLocaleString()} 条记录</span>
        <div className="flex items-center gap-2">
          {page > 1 && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/ai-intelligence/behaviors?page=${page - 1}${type ? `&type=${type}` : ''}`}>
                上一页
              </Link>
            </Button>
          )}
          <span>第 {page} / {totalPages} 页</span>
          {page < totalPages && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/ai-intelligence/behaviors?page=${page + 1}${type ? `&type=${type}` : ''}`}>
                下一页
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default async function BehaviorsPage({ searchParams }: PageProps) {
  const params = await searchParams
  const type = params.type
  const page = parseInt(params.page || '1', 10)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">行为追踪日志</h2>
        <p className="text-muted-foreground">
          查看用户行为数据和统计分析
        </p>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards />
      </Suspense>

      {/* 行为趋势图 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            行为趋势
          </CardTitle>
          <CardDescription>最近 7 天行为数量趋势</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64" />}>
            <BehaviorTrend />
          </Suspense>
        </CardContent>
      </Card>

      {/* 行为日志列表 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            行为日志列表
          </CardTitle>
          <CardDescription>所有用户行为记录</CardDescription>
        </CardHeader>
        <CardContent>
          {/* 筛选器 */}
          <form className="mb-4 flex gap-4">
            <Select name="type" defaultValue={type || 'all'}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="选择行为类型" />
              </SelectTrigger>
              <SelectContent>
                {BEHAVIOR_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary">
              <Search className="mr-1 h-4 w-4" />
              筛选
            </Button>
          </form>

          <Suspense fallback={<Skeleton className="h-96" />}>
            <BehaviorLogsTable type={type} page={page} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
