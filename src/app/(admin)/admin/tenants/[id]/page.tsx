import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { 
  ArrowLeft, 
  Building2, 
  Users, 
  FolderKanban, 
  FileText, 
  Bot, 
  User,
  DollarSign,
  Activity,
} from "lucide-react"
import { prisma } from "@/lib/prisma"
import { Button } from "@/components/ui/button"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StatCard } from "@/components/admin"
import { LoginAsButton } from "./login-as-button"
import { FreezeButton } from "./freeze-button"
import { PlanButton } from "./plan-button"

interface PageProps {
  params: Promise<{ id: string }>
}

async function getEnterpriseDetail(id: string) {
  const workspace = await prisma.workspace.findUnique({
    where: { id },
    include: {
      owner: {
        select: { 
          id: true, 
          name: true, 
          email: true, 
          phone: true,
          createdAt: true,
        },
      },
      members: {
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { joinedAt: "desc" },
      },
      projects: {
        select: { id: true, name: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      documents: {
        select: { id: true, title: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      _count: {
        select: {
          members: true,
          projects: true,
          documents: true,
        },
      },
    },
  })

  if (!workspace) return null

  // 获取 Token 消耗统计
  const tokenStats = await prisma.aiUsageLog.aggregate({
    where: { workspaceId: id },
    _sum: {
      totalTokens: true,
      inputTokens: true,
      outputTokens: true,
      cost: true,
    },
    _count: true,
  })

  // 获取最近 AI 调用
  const recentAiCalls = await prisma.aiUsageLog.findMany({
    where: { workspaceId: id },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: {
      user: { select: { name: true, email: true } },
    },
  })

  return {
    ...workspace,
    tokenStats: {
      totalTokens: tokenStats._sum.totalTokens || 0,
      inputTokens: tokenStats._sum.inputTokens || 0,
      outputTokens: tokenStats._sum.outputTokens || 0,
      cost: tokenStats._sum.cost || 0,
      callCount: tokenStats._count,
    },
    recentAiCalls,
  }
}

function formatTokens(tokens: number): string {
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}K`
  return tokens.toString()
}

function formatCost(cost: number): string {
  const cny = cost * 7.2
  if (cny >= 1000) return `¥${(cny / 1000).toFixed(1)}K`
  return `¥${cny.toFixed(2)}`
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <Skeleton className="h-[400px]" />
    </div>
  )
}

async function EnterpriseDetail({ id }: { id: string }) {
  const enterprise = await getEnterpriseDetail(id)

  if (!enterprise) {
    notFound()
  }

  return (
    <div className="space-y-6">
      {/* 头部信息 */}
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight">{enterprise.name}</h2>
            <Badge 
              variant="outline" 
              className={enterprise.wsStatus === "FROZEN" 
                ? "text-blue-600 border-blue-600" 
                : "text-green-600 border-green-600"
              }
            >
              {enterprise.wsStatus === "FROZEN" ? "已冻结" : "正常"}
            </Badge>
            <Badge variant="secondary">{enterprise.plan}</Badge>
          </div>
          <p className="text-muted-foreground">
            {enterprise.slug} · 创建于 {new Date(enterprise.createdAt).toLocaleDateString("zh-CN")}
          </p>
        </div>
        <div className="flex gap-2">
          <PlanButton
            workspaceId={enterprise.id}
            workspaceName={enterprise.name}
            currentPlan={enterprise.plan}
          />
          <LoginAsButton 
            workspaceId={enterprise.id} 
            ownerId={enterprise.owner.id}
            ownerName={enterprise.owner.name || enterprise.owner.email}
          />
          <FreezeButton 
            workspaceId={enterprise.id}
            isFrozen={enterprise.wsStatus === "FROZEN"}
          />
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="成员数"
          value={enterprise._count.members}
          description="团队成员"
          icon={Users}
        />
        <StatCard
          title="项目数"
          value={enterprise._count.projects}
          description="活跃项目"
          icon={FolderKanban}
        />
        <StatCard
          title="文档数"
          value={enterprise._count.documents}
          description="创建文档"
          icon={FileText}
        />
        <StatCard
          title="Token 消耗"
          value={formatTokens(enterprise.tokenStats.totalTokens)}
          description={`${enterprise.tokenStats.callCount} 次调用`}
          icon={Bot}
        />
        <StatCard
          title="AI 成本"
          value={formatCost(enterprise.tokenStats.cost)}
          description="累计消耗"
          icon={DollarSign}
        />
      </div>

      {/* 详细信息 Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">概览</TabsTrigger>
          <TabsTrigger value="members">成员 ({enterprise._count.members})</TabsTrigger>
          <TabsTrigger value="projects">项目 ({enterprise._count.projects})</TabsTrigger>
          <TabsTrigger value="ai-usage">AI 使用</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* 所有者信息 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  所有者信息
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">姓名</span>
                  <span className="font-medium">{enterprise.owner.name || "未设置"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">邮箱</span>
                  <span className="font-medium">{enterprise.owner.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">手机</span>
                  <span className="font-medium">{enterprise.owner.phone || "未绑定"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">注册时间</span>
                  <span className="font-medium">
                    {new Date(enterprise.owner.createdAt).toLocaleDateString("zh-CN")}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* 团队信息 */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  团队信息
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">团队 ID</span>
                  <code className="text-xs bg-muted px-2 py-1 rounded">{enterprise.id}</code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Slug</span>
                  <span className="font-medium">{enterprise.slug}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">订阅计划</span>
                  <Badge variant="secondary">{enterprise.plan}</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">初始余额</span>
                  <span className="font-medium">¥{enterprise.initialBalance.toFixed(2)}</span>
                </div>
                {enterprise.description && (
                  <div className="pt-2 border-t">
                    <span className="text-sm text-muted-foreground">描述</span>
                    <p className="mt-1 text-sm">{enterprise.description}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle>团队成员</CardTitle>
              <CardDescription>团队内所有成员列表</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>成员</TableHead>
                    <TableHead>角色</TableHead>
                    <TableHead>加入时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {enterprise.members.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{member.user.name || "未设置"}</p>
                          <p className="text-xs text-muted-foreground">{member.user.email}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={member.role === "OWNER" ? "default" : "secondary"}>
                          {member.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(member.joinedAt).toLocaleDateString("zh-CN")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardHeader>
              <CardTitle>项目列表</CardTitle>
              <CardDescription>最近创建的项目（最多显示 10 个）</CardDescription>
            </CardHeader>
            <CardContent>
              {enterprise.projects.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">暂无项目</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>项目名称</TableHead>
                      <TableHead>创建时间</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {enterprise.projects.map((project) => (
                      <TableRow key={project.id}>
                        <TableCell className="font-medium">{project.name}</TableCell>
                        <TableCell>
                          {new Date(project.createdAt).toLocaleDateString("zh-CN")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai-usage">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4" />
                AI 使用记录
              </CardTitle>
              <CardDescription>最近 10 次 AI 调用</CardDescription>
            </CardHeader>
            <CardContent>
              {enterprise.recentAiCalls.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">暂无 AI 调用记录</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>模型</TableHead>
                      <TableHead>用户</TableHead>
                      <TableHead className="text-right">Token</TableHead>
                      <TableHead className="text-right">成本</TableHead>
                      <TableHead>时间</TableHead>
                      <TableHead>状态</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {enterprise.recentAiCalls.map((call) => (
                      <TableRow key={call.id}>
                        <TableCell>
                          <Badge variant="secondary">{call.model}</Badge>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm">{call.user.name || call.user.email}</span>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatTokens(call.totalTokens)}
                        </TableCell>
                        <TableCell className="text-right text-orange-600">
                          {formatCost(call.cost)}
                        </TableCell>
                        <TableCell>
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
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default async function EnterpriseDetailPage({ params }: PageProps) {
  const { id } = await params

  return (
    <div className="space-y-6">
      {/* 返回按钮 */}
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/tenants">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回团队列表
        </Link>
      </Button>

      <Suspense fallback={<DetailSkeleton />}>
        <EnterpriseDetail id={id} />
      </Suspense>
    </div>
  )
}
