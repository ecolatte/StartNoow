import { Suspense } from "react"
import Link from "next/link"
import { Users, Eye, Search } from "lucide-react"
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
import { Input } from "@/components/ui/input"

interface PageProps {
  searchParams: Promise<{
    search?: string
    page?: string
  }>
}

const PAGE_SIZE = 20

async function getProfiles(search?: string, page: number = 1) {
  // 如果有搜索条件，先搜索用户
  let userIds: string[] | undefined
  if (search) {
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    })
    userIds = users.map(u => u.id)
  }

  const where = userIds ? { userId: { in: userIds } } : {}

  const [profiles, total] = await Promise.all([
    prisma.userAIProfile.findMany({
      where,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        _count: { select: { taskWeights: true, behaviorLogs: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.userAIProfile.count({ where }),
  ])

  // 获取用户信息
  const profileUserIds = profiles.map(p => p.userId)
  const users = await prisma.user.findMany({
    where: { id: { in: profileUserIds } },
    select: { id: true, name: true, email: true }
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  const profilesWithUsers = profiles.map(p => ({
    ...p,
    user: userMap.get(p.userId)
  }))

  return { profiles: profilesWithUsers, total, totalPages: Math.ceil(total / PAGE_SIZE) }
}

function getCommunicationStyleLabel(style: string | null): string {
  const labels: Record<string, string> = {
    concise: '简洁',
    detailed: '详细',
    structured: '结构化',
  }
  return style ? labels[style] || style : '-'
}

function getPriorityLabel(priority: string | null): string {
  const labels: Record<string, string> = {
    urgent: '紧急',
    high: '高',
    medium: '中',
    low: '低',
  }
  return priority ? labels[priority] || priority : '-'
}

function getPriorityBadgeVariant(priority: string | null): "default" | "secondary" | "outline" | "destructive" {
  if (priority === 'urgent') return 'destructive'
  if (priority === 'high') return 'default'
  if (priority === 'medium') return 'secondary'
  return 'outline'
}

async function ProfilesTable({ search, page }: { search?: string; page: number }) {
  const { profiles, total, totalPages } = await getProfiles(search, page)

  if (profiles.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        {search ? `未找到匹配 "${search}" 的用户画像` : '暂无用户画像数据'}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>角色</TableHead>
            <TableHead>行业</TableHead>
            <TableHead>沟通风格</TableHead>
            <TableHead>偏好优先级</TableHead>
            <TableHead className="text-right">权重数</TableHead>
            <TableHead className="text-right">行为数</TableHead>
            <TableHead>操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {profiles.map((profile) => (
            <TableRow key={profile.id}>
              <TableCell>
                <div>
                  <p className="font-medium">{profile.user?.name || '未设置'}</p>
                  <p className="text-xs text-muted-foreground">{profile.user?.email}</p>
                </div>
              </TableCell>
              <TableCell>{profile.role || '-'}</TableCell>
              <TableCell>{profile.industry || '-'}</TableCell>
              <TableCell>{getCommunicationStyleLabel(profile.communicationStyle)}</TableCell>
              <TableCell>
                {profile.preferredPriority ? (
                  <Badge variant={getPriorityBadgeVariant(profile.preferredPriority)}>
                    {getPriorityLabel(profile.preferredPriority)}
                  </Badge>
                ) : (
                  '-'
                )}
              </TableCell>
              <TableCell className="text-right">{profile._count.taskWeights}</TableCell>
              <TableCell className="text-right">{profile._count.behaviorLogs}</TableCell>
              <TableCell>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/admin/ai-intelligence/profiles/${profile.userId}`}>
                    <Eye className="mr-1 h-4 w-4" />
                    详情
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* 分页信息 */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>共 {total} 条记录</span>
        <div className="flex items-center gap-2">
          {page > 1 && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/ai-intelligence/profiles?page=${page - 1}${search ? `&search=${search}` : ''}`}>
                上一页
              </Link>
            </Button>
          )}
          <span>第 {page} / {totalPages} 页</span>
          {page < totalPages && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/ai-intelligence/profiles?page=${page + 1}${search ? `&search=${search}` : ''}`}>
                下一页
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default async function ProfilesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const search = params.search
  const page = parseInt(params.page || '1', 10)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">用户画像管理</h2>
        <p className="text-muted-foreground">
          查看和管理用户的 AI 画像数据
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            用户画像列表
          </CardTitle>
          <CardDescription>
            显式设置和隐式推断的用户画像信息
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* 搜索框 */}
          <form className="mb-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="search"
                placeholder="搜索用户名或邮箱..."
                defaultValue={search}
                className="pl-9"
              />
            </div>
          </form>

          <Suspense fallback={<Skeleton className="h-96" />}>
            <ProfilesTable search={search} page={page} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
