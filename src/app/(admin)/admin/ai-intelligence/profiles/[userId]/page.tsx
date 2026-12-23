import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, User, Brain, Scale, Activity, Clock } from "lucide-react"
import { prisma } from "@/lib/prisma"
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
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { WeightProgressBadge } from "@/components/admin/ai-intelligence/weight-progress-badge"

interface PageProps {
  params: Promise<{
    userId: string
  }>
}

async function getProfile(userId: string) {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId },
    include: {
      taskWeights: {
        orderBy: [{ category: 'asc' }, { dimension: 'asc' }],
      },
    },
  })

  if (!profile) return null

  // 获取用户信息
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, createdAt: true }
  })

  return { ...profile, user }
}

async function getRecentBehaviorLogs(profileId: string) {
  const logs = await prisma.userBehaviorLog.findMany({
    where: { profileId },
    take: 20,
    orderBy: { createdAt: 'desc' },
  })

  return logs
}

function getCommunicationStyleLabel(style: string | null): string {
  const labels: Record<string, string> = {
    concise: '简洁',
    detailed: '详细',
    structured: '结构化',
  }
  return style ? labels[style] || style : '未设置'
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
    bug: 'Bug 修复',
    feature: '新功能',
    improvement: '优化改进',
    documentation: '文档',
    design: '设计',
    research: '调研',
  }
  return labels[dimension] || dimension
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

async function ProfileDetail({ userId }: { userId: string }) {
  const profile = await getProfile(userId)

  if (!profile) {
    notFound()
  }

  // 按类别分组权重
  const weightsByCategory = profile.taskWeights.reduce((acc, weight) => {
    if (!acc[weight.category]) {
      acc[weight.category] = []
    }
    acc[weight.category].push(weight)
    return acc
  }, {} as Record<string, typeof profile.taskWeights>)

  // 计算每个类别的统计
  const categoryStats = Object.entries(weightsByCategory).map(([category, weights]) => {
    const avgConfidence = weights.reduce((sum, w) => sum + w.confidence, 0) / weights.length
    const totalSamples = weights.reduce((sum, w) => sum + w.sampleCount, 0)
    return {
      category,
      count: weights.length,
      avgConfidence,
      totalSamples,
    }
  })

  return (
    <div className="space-y-6">
      {/* 返回按钮和标题 */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/ai-intelligence/profiles">
            <ArrowLeft className="mr-1 h-4 w-4" />
            返回列表
          </Link>
        </Button>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {profile.user?.name || '未知用户'}
          </h2>
          <p className="text-muted-foreground">{profile.user?.email}</p>
        </div>
      </div>

      {/* 显式画像和隐式画像 */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 显式画像 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              显式画像
            </CardTitle>
            <CardDescription>用户主动设置的信息</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">角色</dt>
                <dd className="font-medium">{profile.role || '未设置'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">行业</dt>
                <dd className="font-medium">{profile.industry || '未设置'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">沟通风格</dt>
                <dd className="font-medium">{getCommunicationStyleLabel(profile.communicationStyle)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">工作时间</dt>
                <dd className="font-medium">
                  {profile.workingHoursStart && profile.workingHoursEnd
                    ? `${profile.workingHoursStart} - ${profile.workingHoursEnd}`
                    : '未设置'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">时区</dt>
                <dd className="font-medium">{profile.timezone || '未设置'}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* 隐式画像 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              隐式画像
            </CardTitle>
            <CardDescription>从行为数据推断的信息</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">偏好优先级</dt>
                <dd className="font-medium">
                  {profile.preferredPriority ? (
                    <Badge variant="secondary">{profile.preferredPriority}</Badge>
                  ) : (
                    '未推断'
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">平均任务时长</dt>
                <dd className="font-medium">
                  {profile.avgTaskDuration
                    ? `${Math.round(profile.avgTaskDuration)} 分钟`
                    : '未推断'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">高效时段</dt>
                <dd className="font-medium">
                  {profile.peakProductivityHours && profile.peakProductivityHours.length > 0
                    ? profile.peakProductivityHours.map(h => `${h}:00`).join(', ')
                    : '未推断'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">常用任务类型</dt>
                <dd className="font-medium">
                  {profile.commonTaskTypes && profile.commonTaskTypes.length > 0 ? (
                    <div className="flex flex-wrap gap-1 justify-end">
                      {profile.commonTaskTypes.slice(0, 3).map(type => (
                        <Badge key={type} variant="outline">{type}</Badge>
                      ))}
                    </div>
                  ) : (
                    '未推断'
                  )}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      {/* 权重学习进度 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Scale className="h-5 w-5" />
            权重学习进度
          </CardTitle>
          <CardDescription>各类别的 EMA 权重学习状态</CardDescription>
        </CardHeader>
        <CardContent>
          {categoryStats.length === 0 ? (
            <div className="flex h-24 items-center justify-center text-muted-foreground">
              暂无权重学习数据
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>类别</TableHead>
                  <TableHead className="text-right">权重数</TableHead>
                  <TableHead className="text-right">总样本数</TableHead>
                  <TableHead className="text-right">平均置信度</TableHead>
                  <TableHead>状态</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categoryStats.map((stat) => (
                  <TableRow key={stat.category}>
                    <TableCell className="font-medium">
                      {getCategoryLabel(stat.category)}
                    </TableCell>
                    <TableCell className="text-right">{stat.count}</TableCell>
                    <TableCell className="text-right">{stat.totalSamples}</TableCell>
                    <TableCell className="text-right">
                      {(stat.avgConfidence * 100).toFixed(1)}%
                    </TableCell>
                    <TableCell>
                      <WeightProgressBadge
                        confidence={stat.avgConfidence}
                        sampleCount={stat.totalSamples / stat.count}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 权重详情 */}
      {profile.taskWeights.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>权重详情</CardTitle>
            <CardDescription>所有权重偏好的详细数据</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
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
                {profile.taskWeights.map((weight) => (
                  <TableRow key={weight.id}>
                    <TableCell>{getCategoryLabel(weight.category)}</TableCell>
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
          </CardContent>
        </Card>
      )}

      {/* 最近行为日志 */}
      <Suspense fallback={<Skeleton className="h-64" />}>
        <RecentBehaviorLogsCard profileId={profile.id} />
      </Suspense>
    </div>
  )
}

async function RecentBehaviorLogsCard({ profileId }: { profileId: string }) {
  const logs = await getRecentBehaviorLogs(profileId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5" />
          最近行为日志
        </CardTitle>
        <CardDescription>最近 20 条行为记录</CardDescription>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <div className="flex h-24 items-center justify-center text-muted-foreground">
            暂无行为日志
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>时间</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>动作</TableHead>
                <TableHead>实体</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(log.createdAt).toLocaleString("zh-CN")}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {getBehaviorTypeLabel(log.type)}
                    </Badge>
                  </TableCell>
                  <TableCell>{log.action}</TableCell>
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
        )}
      </CardContent>
    </Card>
  )
}

export default async function ProfileDetailPage({ params }: PageProps) {
  const { userId } = await params

  return (
    <Suspense fallback={<ProfileDetailSkeleton />}>
      <ProfileDetail userId={userId} />
    </Suspense>
  )
}

function ProfileDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Skeleton className="h-9 w-24" />
        <div>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-1 h-4 w-32" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
      <Skeleton className="h-48" />
      <Skeleton className="h-64" />
    </div>
  )
}
