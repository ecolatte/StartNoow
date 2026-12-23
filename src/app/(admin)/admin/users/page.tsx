import { Suspense } from "react"
import Link from "next/link"
import { Search, Users, Crown, Star } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { Button } from "@/components/ui/button"
import { UserActions } from "./user-actions"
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
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { StatCard } from "@/components/admin"
import { getPlanName } from "@/lib/plans"

interface SearchParams {
  search?: string
  plan?: string
  status?: string
  page?: string
}

const PLAN_LABELS: Record<string, { label: string; color: string }> = {
  FREE: { label: getPlanName("FREE"), color: "text-gray-600 border-gray-400" },
  PRO: { label: getPlanName("PRO"), color: "text-blue-600 border-blue-600" },
  TEAM: { label: getPlanName("TEAM"), color: "text-purple-600 border-purple-600" },
  CUSTOM: { label: getPlanName("CUSTOM"), color: "text-orange-600 border-orange-600" },
}

async function getUserStats() {
  const [total, freeCount, proCount, customCount, bannedCount] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { plan: "FREE" } }),
    prisma.user.count({ where: { plan: "PRO" } }),
    prisma.user.count({ where: { plan: "CUSTOM" } }),
    prisma.user.count({ where: { status: "BANNED" } }),
  ])

  return { total, freeCount, proCount, customCount, bannedCount }
}

async function getUsers(searchParams: SearchParams) {
  const { search, plan, status, page = "1" } = searchParams
  const pageSize = 20
  const skip = (parseInt(page) - 1) * pageSize

  const where: Record<string, unknown> = {}

  if (search) {
    where.OR = [
      { email: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
      { phone: { contains: search } },
    ]
  }

  if (plan && plan !== "all") {
    where.plan = plan
  }

  if (status === "banned") {
    where.status = "BANNED"
  } else if (status === "active") {
    where.status = "ACTIVE"
  }

  const [users, total, adminEmails] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        ownedWorkspaces: {
          select: { id: true, name: true },
          take: 1,
        },
        memberships: {
          select: {
            workspace: {
              select: { id: true, name: true },
            },
          },
          take: 3,
        },
        _count: {
          select: {
            memberships: true,
            ownedWorkspaces: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
    // 获取所有管理员的邮箱列表
    prisma.adminUser.findMany({
      select: { email: true },
    }),
  ])

  // 创建管理员邮箱集合用于快速查找
  const adminEmailSet = new Set(adminEmails.map((a) => a.email))

  // 为每个用户添加 isAdmin 标记
  const usersWithAdminStatus = users.map((user) => ({
    ...user,
    isAdmin: adminEmailSet.has(user.email),
  }))

  return {
    users: usersWithAdminStatus,
    total,
    pageSize,
    currentPage: parseInt(page),
    totalPages: Math.ceil(total / pageSize),
  }
}

function UsersTableSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

async function StatsCards() {
  const stats = await getUserStats()

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="总用户数"
        value={stats.total}
        description="平台注册用户"
        icon={Users}
      />
      <StatCard
        title="免费用户"
        value={stats.freeCount}
        description="免费版用户"
        icon={Users}
      />
      <StatCard
        title="专业版用户"
        value={stats.proCount}
        description="个人付费用户"
        icon={Crown}
      />
      <StatCard
        title="定制版用户"
        value={stats.customCount}
        description="特殊定价用户"
        icon={Star}
      />
    </div>
  )
}

async function UsersTable({ searchParams }: { searchParams: SearchParams }) {
  const { users, total, currentPage, totalPages } = await getUsers(searchParams)

  if (users.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无用户数据
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>手机号</TableHead>
            <TableHead>订阅计划</TableHead>
            <TableHead className="text-center">拥有团队</TableHead>
            <TableHead className="text-center">加入团队</TableHead>
            <TableHead>注册时间</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => {
            const planInfo = PLAN_LABELS[user.plan] || PLAN_LABELS.FREE
            return (
              <TableRow key={user.id}>
                <TableCell className="font-medium">
                  <div>
                    <div className="flex items-center gap-2">
                      <p>{user.name || "未设置"}</p>
                      {user.isAdmin && (
                        <Badge variant="default" className="text-xs">管理员</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </div>
                </TableCell>
                <TableCell>{user.phone || "-"}</TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Badge variant="outline" className={planInfo.color}>
                      {planInfo.label}
                    </Badge>
                    {user.planExpiresAt && (
                      <span className="text-xs text-muted-foreground">
                        {new Date(user.planExpiresAt) > new Date() 
                          ? `到期: ${new Date(user.planExpiresAt).toLocaleDateString("zh-CN")}`
                          : "已过期"
                        }
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-center">
                  {user._count.ownedWorkspaces > 0 ? (
                    <Badge variant="secondary" className="text-green-600">是</Badge>
                  ) : (
                    <span className="text-muted-foreground">否</span>
                  )}
                </TableCell>
                <TableCell>
                  {user.memberships.length > 0 ? (
                    <div className="flex flex-col gap-1">
                      {user.memberships.map((m) => (
                        <span key={m.workspace.id} className="text-sm">
                          {m.workspace.name}
                        </span>
                      ))}
                      {user._count.memberships > 3 && (
                        <span className="text-xs text-muted-foreground">
                          +{user._count.memberships - 3} 个团队
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </TableCell>
                <TableCell>
                  {new Date(user.createdAt).toLocaleDateString("zh-CN")}
                </TableCell>
                <TableCell>
                  <Badge 
                    variant="outline" 
                    className={user.status === "BANNED" 
                      ? "text-red-600 border-red-600" 
                      : "text-green-600 border-green-600"
                    }
                  >
                    {user.status === "BANNED" ? "已封禁" : "正常"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <UserActions
                    userId={user.id}
                    userName={user.name || ""}
                    userEmail={user.email}
                    currentPlan={user.plan}
                    currentStatus={user.status}
                    isAdmin={user.isAdmin}
                  />
                </TableCell>
              </TableRow>
            )
          })}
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
                <Link href={`/admin/users?page=${currentPage - 1}`}>
                  上一页
                </Link>
              </Button>
            )}
            {currentPage < totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/users?page=${currentPage + 1}`}>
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

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">用户管理</h2>
          <p className="text-muted-foreground">
            管理平台上的所有注册用户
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
              <CardTitle>所有用户</CardTitle>
              <CardDescription>
                平台上注册的所有用户列表
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <form className="flex gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    name="search"
                    placeholder="搜索用户..."
                    defaultValue={params.search}
                    className="pl-8 w-[180px]"
                  />
                </div>
                <Select name="plan" defaultValue={params.plan || "all"}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue placeholder="订阅计划" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部计划</SelectItem>
                    <SelectItem value="FREE">{getPlanName("FREE", "cn")}</SelectItem>
                    <SelectItem value="PRO">{getPlanName("PRO", "cn")}</SelectItem>
                    <SelectItem value="CUSTOM">{getPlanName("CUSTOM", "cn")}</SelectItem>
                  </SelectContent>
                </Select>
                <Select name="status" defaultValue={params.status || "all"}>
                  <SelectTrigger className="w-[100px]">
                    <SelectValue placeholder="状态" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部</SelectItem>
                    <SelectItem value="active">正常</SelectItem>
                    <SelectItem value="banned">已封禁</SelectItem>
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
          <Suspense fallback={<UsersTableSkeleton />}>
            <UsersTable searchParams={params} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
