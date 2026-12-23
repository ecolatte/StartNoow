import { Suspense } from "react"
import { Scale, TrendingUp, CheckCircle, Users, Search } from "lucide-react"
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
import Link from "next/link"
import { WeightProgressBadge } from "@/components/admin/ai-intelligence/weight-progress-badge"
import { ConfidenceHistogram } from "@/components/admin/ai-intelligence/confidence-histogram"
import { CategoryDistributionChart } from "@/components/admin/ai-intelligence/category-distribution-chart"

interface PageProps {
  searchParams: Promise<{
    category?: string
    page?: string
  }>
}

const PAGE_SIZE = 30

const CATEGORIES = [
  { value: 'all', label: '全部类别' },
  { value: 'priority', label: '优先级' },
  { value: 'complexity', label: '复杂度' },
  { value: 'time_estimate', label: '时间估算' },
  { value: 'task_type', label: '任务类型' },
]

async function getWeightStats() {
  const [totalWeights, stableWeights, avgConfidence, activeUsers] = await Promise.all([
    prisma.taskWeightPreference.count(),
    prisma.taskWeightPreference.count({
      where: { confidence: { gte: 0.7 }, sampleCount: { gte: 10 } },
    }),
    prisma.taskWeightPreference.aggregate({
      _avg: { confidence: true },
    }),
    prisma.taskWeightPreference.groupBy({
      by: ['profileId'],
      _count: true,
    }).then(result => result.length),
  ])

  return {
    totalWeights,
    stableWeights,
    avgConfidence: avgConfidence._avg.confidence || 0,
    activeUsers,
  }
}

async function getConfidenceDistribution() {
  const weights = await prisma.taskWeightPreference.findMany({
    select: { confidence: true },
  })

  const distribution = [
    { range: '0-30%', count: 0 },
    { range: '30-50%', count: 0 },
    { range: '50-70%', count: 0 },
    { range: '70-90%', count: 0 },
    { range: '90-100%', count: 0 },
  ]

  for (const w of weights) {
    const conf = w.confidence * 100
    if (conf < 30) distribution[0].count++
    else if (conf < 50) distribution[1].count++
    else if (conf < 70) distribution[2].count++
    else if (conf < 90) distribution[3].count++
    else distribution[4].count++
  }

  return distribution
}

async function getCategoryDistribution() {
  const stats = await prisma.taskWeightPreference.groupBy({
    by: ['category'],
    _count: true,
    _avg: { confidence: true },
  })

  return stats.map(item => ({
    category: item.category,
    count: item._count,
    avgConfidence: item._avg.confidence || 0,
  }))
}

async function getLearningProgressByUser() {
  // 获取每个用户在各类别的学习进度
  const weights = await prisma.taskWeightPreference.findMany({
    include: {
      profile: true,
    },
    orderBy: [{ profileId: 'asc' }, { category: 'asc' }],
  })

  // 获取用户信息
  const userIds = weights.map(w => w.profile?.userId).filter(Boolean) as string[]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true }
  })
  const userInfoMap = new Map(users.map(u => [u.id, u]))

  // 按用户分组
  const userMap = new Map<string, {
    userId: string
    userName: string
    userEmail: string
    categories: Record<string, { avgConfidence: number; count: number; totalSamples: number }>
  }>()

  for (const w of weights) {
    const userId = w.profile?.userId || w.profileId
    const userInfo = userInfoMap.get(userId)
    if (!userMap.has(userId)) {
      userMap.set(userId, {
        userId,
        userName: userInfo?.name || '未知',
        userEmail: userInfo?.email || '',
        categories: {},
      })
    }

    const user = userMap.get(userId)!
    if (!user.categories[w.category]) {
      user.categories[w.category] = { avgConfidence: 0, count: 0, totalSamples: 0 }
    }

    const cat = user.categories[w.category]
    cat.avgConfidence = (cat.avgConfidence * cat.count + w.confidence) / (cat.count + 1)
    cat.count++
    cat.totalSamples += w.sampleCount
  }

  return Array.from(userMap.values()).slice(0, 20)
}

async function getWeightDetails(category?: string, page: number = 1) {
  const where = category && category !== 'all' ? { category } : {}

  const [weights, total] = await Promise.all([
    prisma.taskWeightPreference.findMany({
      where,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      orderBy: [{ confidence: 'desc' }, { sampleCount: 'desc' }],
      include: {
        profile: true,
      },
    }),
    prisma.taskWeightPreference.count({ where }),
  ])

  // 获取用户信息
  const userIds = weights.map(w => w.profile?.userId).filter(Boolean) as string[]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true }
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  const weightsWithUsers = weights.map(w => ({
    ...w,
    user: w.profile?.userId ? userMap.get(w.profile.userId) : null
  }))

  return { weights: weightsWithUsers, total, totalPages: Math.ceil(total / PAGE_SIZE) }
}

function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    priority: '优先级',
    complexity: '复杂度',
    time_estimate: '时间估算',
    task_type: '任务类型',
  }
  return labels[category] || category
}

function getDimensionLabel(dimension: string): string {
  const labels: Record<string, string> = {
    urgent: '紧急',
    high: '高',
    medium: '中',
    low: '低',
    bug: 'Bug',
    feature: '功能',
    improvement: '优化',
    documentation: '文档',
    design: '设计',
    research: '调研',
  }
  return labels[dimension] || dimension
}

function StatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
    </div>
  )
}

async function StatsCards() {
  const stats = await getWeightStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="总权重记录"
        value={stats.totalWeights}
        description="所有用户的权重偏好"
        icon={Scale}
      />
      <StatCard
        title="稳定权重数"
        value={stats.stableWeights}
        description="置信度 ≥ 70%"
        icon={CheckCircle}
      />
      <StatCard
        title="平均置信度"
        value={`${(stats.avgConfidence * 100).toFixed(1)}%`}
        description="所有权重的平均值"
        icon={TrendingUp}
      />
      <StatCard
        title="活跃学习用户"
        value={stats.activeUsers}
        description="有权重记录的用户"
        icon={Users}
      />
    </div>
  )
}

async function ConfidenceDistributionCard() {
  const data = await getConfidenceDistribution()

  return <ConfidenceHistogram data={data} />
}

async function CategoryDistributionCard() {
  const data = await getCategoryDistribution()

  return <CategoryDistributionChart data={data} />
}

async function LearningProgressTable() {
  const users = await getLearningProgressByUser()

  if (users.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无学习进度数据
      </div>
    )
  }

  const categories = ['priority', 'complexity', 'time_estimate', 'task_type']

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>用户</TableHead>
          {categories.map(cat => (
            <TableHead key={cat} className="text-center">
              {getCategoryLabel(cat)}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.userId}>
            <TableCell>
              <div>
                <p className="font-medium">{user.userName}</p>
                <p className="text-xs text-muted-foreground">{user.userEmail}</p>
              </div>
            </TableCell>
            {categories.map(cat => {
              const catData = user.categories[cat]
              return (
                <TableCell key={cat} className="text-center">
                  {catData ? (
                    <WeightProgressBadge
                      confidence={catData.avgConfidence}
                      sampleCount={catData.totalSamples / catData.count}
                    />
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

async function WeightDetailsTable({ category, page }: { category?: string; page: number }) {
  const { weights, total, totalPages } = await getWeightDetails(category, page)

  if (weights.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        暂无权重数据
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>类别</TableHead>
            <TableHead>维度</TableHead>
            <TableHead className="text-right">权重值</TableHead>
            <TableHead className="text-right">置信度</TableHead>
            <TableHead className="text-right">样本数</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>更新时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {weights.map((weight) => (
            <TableRow key={weight.id}>
              <TableCell>
                <span className="text-sm">
                  {weight.user?.name || weight.user?.email || '未知'}
                </span>
              </TableCell>
              <TableCell>
                <Badge variant="outline">{getCategoryLabel(weight.category)}</Badge>
              </TableCell>
              <TableCell>{getDimensionLabel(weight.dimension)}</TableCell>
              <TableCell className="text-right font-mono">
                {weight.weight.toFixed(3)}
              </TableCell>
              <TableCell className="text-right">
                {(weight.confidence * 100).toFixed(1)}%
              </TableCell>
              <TableCell className="text-right">{weight.sampleCount}</TableCell>
              <TableCell>
                <WeightProgressBadge
                  confidence={weight.confidence}
                  sampleCount={weight.sampleCount}
                  showValue={false}
                />
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {new Date(weight.updatedAt).toLocaleString("zh-CN")}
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
              <Link href={`/admin/ai-intelligence/weights?page=${page - 1}${category ? `&category=${category}` : ''}`}>
                上一页
              </Link>
            </Button>
          )}
          <span>第 {page} / {totalPages} 页</span>
          {page < totalPages && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/ai-intelligence/weights?page=${page + 1}${category ? `&category=${category}` : ''}`}>
                下一页
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default async function WeightsPage({ searchParams }: PageProps) {
  const params = await searchParams
  const category = params.category
  const page = parseInt(params.page || '1', 10)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">权重学习监控</h2>
        <p className="text-muted-foreground">
          EMA 算法学习进度和权重分布
        </p>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 置信度分布 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              置信度分布
            </CardTitle>
            <CardDescription>权重置信度区间分布</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <ConfidenceDistributionCard />
            </Suspense>
          </CardContent>
        </Card>

        {/* 类别分布 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5" />
              类别分布
            </CardTitle>
            <CardDescription>各类别权重数量和平均置信度</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <CategoryDistributionCard />
            </Suspense>
          </CardContent>
        </Card>
      </div>

      {/* 学习进度排行 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            学习进度排行
          </CardTitle>
          <CardDescription>用户在各类别的学习状态</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64" />}>
            <LearningProgressTable />
          </Suspense>
        </CardContent>
      </Card>

      {/* 权重详情表 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale className="h-5 w-5" />
            权重详情
          </CardTitle>
          <CardDescription>所有权重偏好的详细数据</CardDescription>
        </CardHeader>
        <CardContent>
          {/* 筛选器 */}
          <form className="mb-4 flex gap-4">
            <Select name="category" defaultValue={category || 'all'}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="选择类别" />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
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
            <WeightDetailsTable category={category} page={page} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
