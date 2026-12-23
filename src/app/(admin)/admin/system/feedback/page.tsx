"use client"

import { useDeferredValue, useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Eye,
  Loader2,
  MessageSquareText,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES, getFeedbackCategoryLabel, getFeedbackStatusLabel } from "@/lib/feedback"
import { StatCard } from "@/components/admin/stat-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

interface FeedbackItem {
  id: string
  category: string
  content: string
  contactEmail: string | null
  status: string
  source: string
  userNameSnapshot: string | null
  userEmailSnapshot: string | null
  workspaceNameSnapshot: string | null
  adminReply: string | null
  processedAt: string | null
  processedBy: string | null
  createdAt: string
  updatedAt: string
  processor: {
    id: string
    name: string | null
    email: string
  } | null
}

interface FeedbackResponse {
  items: FeedbackItem[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  counts: {
    all: number
    byStatus: Record<string, number>
  }
}

async function fetchFeedbackPage(params: {
  page: number
  pageSize?: number
  status: string
  category: string
  search: string
}) {
  const query = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize || 20),
  })

  if (params.status !== "all") {
    query.set("status", params.status)
  }

  if (params.category !== "all") {
    query.set("category", params.category)
  }

  if (params.search) {
    query.set("search", params.search)
  }

  const res = await fetch(`/api/admin/feedback?${query.toString()}`)
  const data = (await res.json()) as FeedbackResponse & { error?: string }

  if (!res.ok) {
    throw new Error(data.error || "加载反馈失败")
  }

  return data
}

const statusBadgeClassName: Record<string, string> = {
  NEW: "border-blue-200 text-blue-700",
  PROCESSING: "border-amber-200 text-amber-700",
  RESOLVED: "border-green-200 text-green-700",
  CLOSED: "border-slate-200 text-slate-700",
}

export default function AdminFeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchInput, setSearchInput] = useState("")
  const deferredSearch = useDeferredValue(searchInput.trim())
  const [statusFilter, setStatusFilter] = useState("all")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  })
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [selectedItem, setSelectedItem] = useState<FeedbackItem | null>(null)
  const [dialogStatus, setDialogStatus] = useState("NEW")
  const [dialogReply, setDialogReply] = useState("")

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      try {
        setLoading(true)
        const data = await fetchFeedbackPage({
          page,
          status: statusFilter,
          category: categoryFilter,
          search: deferredSearch,
        })

        if (cancelled) {
          return
        }

        setItems(data.items || [])
        setPagination(data.pagination)
        setCounts({
          all: data.counts?.all || 0,
          ...(data.counts?.byStatus || {}),
        })
      } catch {
        if (!cancelled) {
          toast.error("加载反馈失败")
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void run()

    return () => {
      cancelled = true
    }
  }, [statusFilter, categoryFilter, deferredSearch, page])

  const openDialog = (item: FeedbackItem) => {
    setSelectedItem(item)
    setDialogStatus(item.status)
    setDialogReply(item.adminReply || "")
  }

  const handleSave = async () => {
    if (!selectedItem) return

    setSaving(true)
    try {
      const res = await fetch("/api/admin/feedback", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: selectedItem.id,
          status: dialogStatus,
          adminReply: dialogReply,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "保存失败")
        return
      }

      toast.success("反馈状态已更新")
      setSelectedItem(null)
      const refreshed = await fetchFeedbackPage({
        page,
        status: statusFilter,
        category: categoryFilter,
        search: deferredSearch,
      })

      setItems(refreshed.items || [])
      setPagination(refreshed.pagination)
      setCounts({
        all: refreshed.counts?.all || 0,
        ...(refreshed.counts?.byStatus || {}),
      })
    } catch {
      toast.error("保存失败")
    } finally {
      setSaving(false)
    }
  }

  const emptyState = !loading && items.length === 0

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/system">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回系统设置
        </Link>
      </Button>

      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">反馈管理</h2>
        <p className="text-muted-foreground">查看用户反馈、跟进处理进度，并记录处理备注。</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="反馈总数"
          value={counts.all || 0}
          description="全部反馈记录"
          icon={MessageSquareText}
        />
        <StatCard
          title="待处理"
          value={counts.NEW || 0}
          description="尚未开始处理"
          icon={Clock3}
        />
        <StatCard
          title="处理中"
          value={counts.PROCESSING || 0}
          description="正在跟进"
          icon={Search}
        />
        <StatCard
          title="已解决"
          value={counts.RESOLVED || 0}
          description="已标记为解决"
          icon={CheckCircle2}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>筛选条件</CardTitle>
          <CardDescription>支持按状态、类型和关键词过滤反馈。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="feedback-search">关键词</Label>
            <Input
              id="feedback-search"
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value)
                setPage(1)
              }}
              placeholder="搜索用户、邮箱、内容"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="feedback-status">状态</Label>
            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value)
                setPage(1)
              }}
            >
              <SelectTrigger id="feedback-status">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {FEEDBACK_STATUSES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="feedback-category">类型</Label>
            <Select
              value={categoryFilter}
              onValueChange={(value) => {
                setCategoryFilter(value)
                setPage(1)
              }}
            >
              <SelectTrigger id="feedback-category">
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                {FEEDBACK_CATEGORIES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>反馈列表</CardTitle>
          <CardDescription>
            共 {pagination.total} 条记录，第 {pagination.page} / {pagination.totalPages} 页
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              加载中...
            </div>
          ) : emptyState ? (
            <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
              暂无符合条件的反馈
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>用户</TableHead>
                    <TableHead>反馈内容</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>团队</TableHead>
                    <TableHead>提交时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="align-top">
                        <div>
                          <div className="font-medium">
                            {item.userNameSnapshot || "未命名用户"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {item.contactEmail || item.userEmailSnapshot || "-"}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="max-w-md">
                          <div className="truncate text-sm">{item.content}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            ID: {item.id}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge variant="outline">
                          {getFeedbackCategoryLabel(item.category)}
                        </Badge>
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge
                          variant="outline"
                          className={statusBadgeClassName[item.status] || ""}
                        >
                          {getFeedbackStatusLabel(item.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">
                        {item.workspaceNameSnapshot || "-"}
                      </TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString("zh-CN")}
                      </TableCell>
                      <TableCell className="text-right align-top">
                        <Button variant="outline" size="sm" onClick={() => openDialog(item)}>
                          <Eye className="mr-2 h-4 w-4" />
                          查看
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex items-center justify-between">
                <div className="text-sm text-muted-foreground">
                  当前显示 {items.length} / {pagination.total} 条
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(current - 1, 1))}
                  >
                    上一页
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pagination.totalPages}
                    onClick={() =>
                      setPage((current) => Math.min(current + 1, pagination.totalPages))
                    }
                  >
                    下一页
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!selectedItem}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedItem(null)
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>反馈详情</DialogTitle>
            <DialogDescription>
              查看反馈原文并更新处理状态。
            </DialogDescription>
          </DialogHeader>

          {selectedItem ? (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <div className="text-sm font-medium">提交用户</div>
                  <div className="text-sm text-muted-foreground">
                    {selectedItem.userNameSnapshot || "未命名用户"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {selectedItem.contactEmail || selectedItem.userEmailSnapshot || "-"}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">关联团队</div>
                  <div className="text-sm text-muted-foreground">
                    {selectedItem.workspaceNameSnapshot || "-"}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">反馈类型</div>
                  <div className="text-sm text-muted-foreground">
                    {getFeedbackCategoryLabel(selectedItem.category)}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-medium">提交时间</div>
                  <div className="text-sm text-muted-foreground">
                    {new Date(selectedItem.createdAt).toLocaleString("zh-CN")}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>反馈内容</Label>
                <div className="rounded-lg border bg-muted/30 p-4 text-sm whitespace-pre-wrap break-words">
                  {selectedItem.content}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dialog-status">处理状态</Label>
                <Select value={dialogStatus} onValueChange={setDialogStatus}>
                  <SelectTrigger id="dialog-status">
                    <SelectValue placeholder="请选择状态" />
                  </SelectTrigger>
                  <SelectContent>
                    {FEEDBACK_STATUSES.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dialog-reply">处理备注</Label>
                <Textarea
                  id="dialog-reply"
                  value={dialogReply}
                  onChange={(event) => setDialogReply(event.target.value)}
                  className="min-h-32"
                  placeholder="记录处理思路、原因判断或后续动作。"
                />
              </div>

              <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
                最近处理人：
                {selectedItem.processor
                  ? ` ${selectedItem.processor.name || selectedItem.processor.email}`
                  : " 暂无"}
                {selectedItem.processedAt
                  ? `，处理时间 ${new Date(selectedItem.processedAt).toLocaleString("zh-CN")}`
                  : ""}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedItem(null)}>
              关闭
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              保存处理结果
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
