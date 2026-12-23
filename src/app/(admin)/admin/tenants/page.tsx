import { Suspense } from "react"
import Link from "next/link"
import { MoreHorizontal, Eye, UserCog, Snowflake, Search, Building2, Bot, Users, FileText, FolderKanban } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { StatCard } from "@/components/admin"

interface SearchParams {
  search?: string
  status?: string
  sort?: string
  page?: string
}

async function getEnterpriseStats() {
  const [totalWorkspaces, totalMembers, totalProjects, totalDocs] = await Promise.all([
    prisma.workspace.count(),
    prisma.workspaceMember.count(),
    prisma.project.count(),
    prisma.document.count(),
  ])

  return {
    totalWorkspaces,
    totalMembers,
    totalProjects,
    totalDocs,
  }
}

async function getEnterprises(searchParams: SearchParams) {
  const { search, status, sort = "newest", page = "1" } = searchParams
  const pageSize = 20
  const skip = (parseInt(page) - 1) * pageSize

  // 构建查询条件
  const where: Record<string, unknown> = {}
  
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
      { owner: { email: { contains: search, mode: "insensitive" } } },
    ]
  }

  if (status === "frozen") {
    where.wsStatus = "FROZEN"
  } else if (status === "active") {
    where.wsStatus = { not: "FROZEN" }
  }

  // 排序
  let orderBy: Record<string, string> = { createdAt: "desc" }
  if (sort === "oldest") orderBy = { createdAt: "asc" }
  if (sort === "name") orderBy = { name: "asc" }
  if (sort === "members") orderBy = { createdAt: "desc" } // 暂时用创建时间

  const [workspaces, total] = await Promise.all([
    prisma.workspace.findMany({
      where,
      orderBy,
      skip,
      take: pageSize,
      include: {
        owner: {
          select: { id: true, name: true, email: true },
        },
        _count: {
          select: {
            members: true,
            projects: true,
            documents: true,
          },
        },
      },
    }),
    prisma.workspace.count({ where }),
  ])

  // 获取每个工作区的 Token 消耗
  const workspaceIds = workspaces.map(w => w.id)
  const tokenStats = await prisma.aiUsageLog.groupBy({
    by: ["workspaceId"],
    where: {
      workspaceId: { in: workspaceIds },
    },
    _sum: {
      totalTokens: true,
      cost: true,
    },
  })

  const tokenMap = new Map(tokenStats.map(t => [t.workspaceId, t._sum]))

  const enterprisesWithTokens = workspaces.map(w => ({
    ...w,
    tokenUsage: tokenMap.get(w.id)?.totalTokens || 0,
    tokenCost: tokenMap.get(w.id)?.cost || 0,
  }))

  return {
    enterprises: enterprisesWithTokens,
    total,
    pageSize,
    currentPage: parseInt(page),
    totalPages: Math.ceil(total / pageSize),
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

function EnterprisesTableSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

async function StatsCards() {
  const stats = await getEnterpriseStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="总团队数"
        value={stats.totalWorkspaces}
        description="平台注册团队"
        icon={Building2}
      />
      <StatCard
        title="总成员数"
        value={stats.totalMembers}
        description="所有团队成员"
        icon={Users}
      />
      <StatCard
        title="总项目数"
        value={stats.totalProjects}
        description="所有团队项目"
        icon={FolderKanban}
      />
      <StatCard
        title="总文档数"
        value={stats.totalDocs}
        description="所有团队文档"
        icon={FileText}
      />
    </div>
  )
}

async function EnterprisesTable({ searchParams }: { searchParams: SearchParams }) {
  const { enterprises, total, currentPage, totalPages } = await getEnterprises(searchParams)

  if (enterprises.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无团队数据
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>团队名称</TableHead>
            <TableHead>所有者</TableHead>
            <TableHead className="text-center">成员</TableHead>
            <TableHead className="text-center">项目</TableHead>
            <TableHead className="text-center">文档</TableHead>
            <TableHead className="text-right">Token 消耗</TableHead>
            <TableHead className="text-right">成本</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {enterprises.map((enterprise) => (
            <TableRow key={enterprise.id}>
              <TableCell className="font-medium">
                <div>
                  <p>{enterprise.name}</p>
                  <p className="text-xs text-muted-foreground">{enterprise.slug}</p>
                </div>
              </TableCell>
              <TableCell>
                <div>
                  <p className="text-sm">{enterprise.owner.name || "未设置"}</p>
                  <p className="text-xs text-muted-foreground">
                    {enterprise.owner.email}
                  </p>
                </div>
              </TableCell>
              <TableCell className="text-center">{enterprise._count.members}</TableCell>
              <TableCell className="text-center">{enterprise._count.projects}</TableCell>
              <TableCell className="text-center">{enterprise._count.documents}</TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <Bot className="h-3 w-3 text-muted-foreground" />
                  <span className={enterprise.tokenUsage > 0 ? "font-medium" : "text-muted-foreground"}>
                    {formatTokens(enterprise.tokenUsage)}
                  </span>
                </div>
              </TableCell>
              <TableCell className="text-right">
                <span className={enterprise.tokenCost > 0 ? "font-medium text-orange-600" : "text-muted-foreground"}>
                  {formatCost(enterprise.tokenCost)}
                </span>
              </TableCell>
              <TableCell>
                {new Date(enterprise.createdAt).toLocaleDateString("zh-CN")}
              </TableCell>
              <TableCell>
                <Badge 
                  variant="outline" 
                  className={enterprise.wsStatus === "FROZEN" 
                    ? "text-blue-600 border-blue-600" 
                    : "text-green-600 border-green-600"
                  }
                >
                  {enterprise.wsStatus === "FROZEN" ? "已冻结" : "正常"}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="h-8 w-8 p-0">
                      <span className="sr-only">打开菜单</span>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>操作</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href={`/admin/tenants/${enterprise.id}`}>
                        <Eye className="mr-2 h-4 w-4" />
                        查看详情
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem>
                      <UserCog className="mr-2 h-4 w-4" />
                      上帝视角登录
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive">
                      <Snowflake className="mr-2 h-4 w-4" />
                      {enterprise.wsStatus === "FROZEN" ? "解冻团队" : "冻结团队"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            共 {total} 条记录，第 {currentPage}/{totalPages} 页
          </p>
          <div className="flex gap-2">
            {currentPage > 1 && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/tenants?page=${currentPage - 1}`}>
                  上一页
                </Link>
              </Button>
            )}
            {currentPage < totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/tenants?page=${currentPage + 1}`}>
                  下一页
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default async function EnterprisesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">团队管理</h2>
          <p className="text-muted-foreground">
            管理平台上的所有团队
          </p>
        </div>
      </div>

      {/* 统计卡片 */}
      <Suspense fallback={
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      }>
        <StatsCards />
      </Suspense>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>所有团队</CardTitle>
              <CardDescription>
                平台上注册的所有团队列表
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <form className="flex gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    name="search"
                    placeholder="搜索团队名称或邮箱..."
                    defaultValue={params.search}
                    className="pl-8 w-[200px]"
                  />
                </div>
                <Select name="status" defaultValue={params.status || "all"}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue placeholder="状态" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="active">正常</SelectItem>
                    <SelectItem value="frozen">已冻结</SelectItem>
                  </SelectContent>
                </Select>
                <Select name="sort" defaultValue={params.sort || "newest"}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue placeholder="排序" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">最新创建</SelectItem>
                    <SelectItem value="oldest">最早创建</SelectItem>
                    <SelectItem value="name">名称排序</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="submit" variant="secondary" size="sm">
                  筛选
                </Button>
              </form>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<EnterprisesTableSkeleton />}>
            <EnterprisesTable searchParams={params} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
