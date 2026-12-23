import { Suspense } from "react"
import Link from "next/link"
import { ArrowLeft, ScrollText, User, Building2, Shield } from "lucide-react"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"

interface SearchParams {
  action?: string
  page?: string
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  LOGIN_AS: { label: "上帝视角登录", color: "text-blue-600 border-blue-600" },
  FREEZE_WORKSPACE: { label: "冻结团队", color: "text-red-600 border-red-600" },
  UNFREEZE_WORKSPACE: { label: "解冻团队", color: "text-green-600 border-green-600" },
  BAN_USER: { label: "封禁用户", color: "text-red-600 border-red-600" },
  UNBAN_USER: { label: "解封用户", color: "text-green-600 border-green-600" },
  UPDATE_USER_PLAN: { label: "修改用户订阅", color: "text-purple-600 border-purple-600" },
  UPDATE_WORKSPACE_PLAN: { label: "修改团队订阅", color: "text-purple-600 border-purple-600" },
  SET_SUPER_ADMIN: { label: "设为管理员", color: "text-orange-600 border-orange-600" },
  REMOVE_SUPER_ADMIN: { label: "取消管理员", color: "text-orange-600 border-orange-600" },
}

async function getAuditLogs(searchParams: SearchParams) {
  const { action, page = "1" } = searchParams
  const pageSize = 20
  const skip = (parseInt(page) - 1) * pageSize

  const where: Record<string, unknown> = {}

  if (action && action !== "all") {
    where.action = action
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        admin: { select: { name: true, email: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ])

  return {
    logs,
    total,
    pageSize,
    currentPage: parseInt(page),
    totalPages: Math.ceil(total / pageSize),
  }
}

function TableSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

function getTargetIcon(targetType: string) {
  switch (targetType) {
    case "USER":
      return <User className="h-4 w-4" />
    case "WORKSPACE":
      return <Building2 className="h-4 w-4" />
    default:
      return <Shield className="h-4 w-4" />
  }
}

async function AuditLogsTable({ searchParams }: { searchParams: SearchParams }) {
  const { logs, total, currentPage, totalPages } = await getAuditLogs(searchParams)

  if (logs.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground">
        暂无审计日志
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>操作</TableHead>
            <TableHead>管理员</TableHead>
            <TableHead>目标类型</TableHead>
            <TableHead>详情</TableHead>
            <TableHead>IP 地址</TableHead>
            <TableHead>时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.map((log) => {
            const actionInfo = ACTION_LABELS[log.action] || { label: log.action, color: "text-gray-600 border-gray-400" }
            const details = log.details as Record<string, unknown> | null
            return (
              <TableRow key={log.id}>
                <TableCell>
                  <Badge variant="outline" className={actionInfo.color}>
                    {actionInfo.label}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div>
                    <p className="font-medium">{log.admin.name || "未设置"}</p>
                    <p className="text-xs text-muted-foreground">{log.admin.email}</p>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    {getTargetIcon(log.targetType)}
                    <span className="text-sm">{log.targetType}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="max-w-[200px] text-sm text-muted-foreground truncate">
                    {details ? (
                      <>
                        {details.targetUserEmail && <span>用户: {String(details.targetUserEmail)}</span>}
                        {details.workspaceName && <span>团队: {String(details.workspaceName)}</span>}
                        {details.newPlan && <span>新计划: {String(details.newPlan)}</span>}
                      </>
                    ) : (
                      <span>ID: {log.targetId}</span>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <code className="text-xs bg-muted px-1 py-0.5 rounded">
                    {log.ipAddress || "未知"}
                  </code>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(log.createdAt).toLocaleString("zh-CN")}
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
                <Link href={`/admin/system/audit-logs?page=${currentPage - 1}`}>
                  上一页
                </Link>
              </Button>
            )}
            {currentPage < totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/system/audit-logs?page=${currentPage + 1}`}>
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

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams

  return (
    <div className="space-y-6">
      {/* 返回按钮 */}
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/system">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回系统设置
        </Link>
      </Button>

      <div>
        <h2 className="text-2xl font-bold tracking-tight">审计日志</h2>
        <p className="text-muted-foreground">
          查看管理员的所有操作记录
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ScrollText className="h-5 w-5" />
                操作记录
              </CardTitle>
              <CardDescription>
                所有管理员操作的详细日志
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <form className="flex gap-2">
                <Select name="action" defaultValue={params.action || "all"}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="操作类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部操作</SelectItem>
                    <SelectItem value="LOGIN_AS">上帝视角登录</SelectItem>
                    <SelectItem value="FREEZE_WORKSPACE">冻结团队</SelectItem>
                    <SelectItem value="UNFREEZE_WORKSPACE">解冻团队</SelectItem>
                    <SelectItem value="BAN_USER">封禁用户</SelectItem>
                    <SelectItem value="UNBAN_USER">解封用户</SelectItem>
                    <SelectItem value="UPDATE_USER_PLAN">修改用户订阅</SelectItem>
                    <SelectItem value="UPDATE_WORKSPACE_PLAN">修改团队订阅</SelectItem>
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
          <Suspense fallback={<TableSkeleton />}>
            <AuditLogsTable searchParams={params} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
