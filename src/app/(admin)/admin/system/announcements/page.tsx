"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { ArrowLeft, Bell, Plus, Pencil, Trash2, Loader2, Pin, Eye, EyeOff, Bold, Italic, List, Link2, Code } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { toast } from "sonner"

interface Announcement {
  id: string
  title: string
  content: string
  type: string
  priority: number
  isActive: boolean
  isPinned: boolean
  targetPlan: string | null
  startAt: string | null
  endAt: string | null
  createdAt: string
  _count: {
    readRecords: number
  }
}

const TYPE_OPTIONS = [
  { value: "INFO", label: "通知", color: "bg-blue-500" },
  { value: "WARNING", label: "警告", color: "bg-yellow-500" },
  { value: "MAINTENANCE", label: "维护", color: "bg-red-500" },
  { value: "UPDATE", label: "更新", color: "bg-green-500" },
  { value: "PROMOTION", label: "促销", color: "bg-purple-500" },
]

const PLAN_OPTIONS = [
  { value: "ALL", label: "所有用户" },
  { value: "FREE", label: "免费版用户" },
  { value: "PRO", label: "专业版用户" },
  { value: "TEAM", label: "团队版用户" },
]

// 时间快捷选项
const DURATION_OPTIONS = [
  { label: "1天", days: 1 },
  { label: "2天", days: 2 },
  { label: "3天", days: 3 },
  { label: "1周", days: 7 },
  { label: "1个月", days: 30 },
  { label: "3个月", days: 90 },
]

// 格式化日期为 datetime-local 格式
const formatDateTimeLocal = (date: Date) => {
  const pad = (n: number) => n.toString().padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// 获取默认时间范围（今天到1个月后）
const getDefaultTimeRange = () => {
  const now = new Date()
  const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  return {
    startAt: formatDateTimeLocal(now),
    endAt: formatDateTimeLocal(endDate),
  }
}

export default function AnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [saving, setSaving] = useState(false)

  const [formData, setFormData] = useState({
    title: "",
    content: "",
    type: "INFO",
    priority: 0,
    isActive: true,
    isPinned: false,
    targetPlan: "ALL",
    startAt: "",
    endAt: "",
  })

  useEffect(() => {
    fetchAnnouncements()
  }, [])

  const fetchAnnouncements = async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/admin/announcements")
      if (res.ok) {
        const data = await res.json()
        setAnnouncements(data.announcements || [])
      }
    } catch {
      toast.error("加载失败")
    } finally {
      setLoading(false)
    }
  }

  const openCreateDialog = () => {
    setEditing(null)
    const defaultTime = getDefaultTimeRange()
    setFormData({
      title: "",
      content: "",
      type: "INFO",
      priority: 0,
      isActive: true,
      isPinned: false,
      targetPlan: "ALL",
      startAt: defaultTime.startAt,
      endAt: defaultTime.endAt,
    })
    setIsDialogOpen(true)
  }

  // 设置快捷时间范围
  const setDuration = (days: number) => {
    const now = new Date()
    const endDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)
    setFormData({
      ...formData,
      startAt: formatDateTimeLocal(now),
      endAt: formatDateTimeLocal(endDate),
    })
  }

  // Markdown 快捷插入
  const insertMarkdown = (prefix: string, suffix: string = "") => {
    const textarea = document.getElementById("content") as HTMLTextAreaElement
    if (!textarea) return
    
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const text = formData.content
    const selectedText = text.substring(start, end)
    const newText = text.substring(0, start) + prefix + selectedText + suffix + text.substring(end)
    
    setFormData({ ...formData, content: newText })
    
    // 恢复光标位置
    setTimeout(() => {
      textarea.focus()
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length)
    }, 0)
  }

  const openEditDialog = (announcement: Announcement) => {
    setEditing(announcement)
    setFormData({
      title: announcement.title,
      content: announcement.content,
      type: announcement.type,
      priority: announcement.priority,
      isActive: announcement.isActive,
      isPinned: announcement.isPinned,
      targetPlan: announcement.targetPlan || "ALL",
      startAt: announcement.startAt ? announcement.startAt.slice(0, 16) : "",
      endAt: announcement.endAt ? announcement.endAt.slice(0, 16) : "",
    })
    setIsDialogOpen(true)
  }

  const handleSave = async () => {
    if (!formData.title.trim() || !formData.content.trim()) {
      toast.error("标题和内容不能为空")
      return
    }

    setSaving(true)
    try {
      const url = "/api/admin/announcements"
      const method = editing ? "PUT" : "POST"
      const body = editing ? { id: editing.id, ...formData } : formData

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })

      if (res.ok) {
        toast.success(editing ? "公告已更新" : "公告已创建")
        setIsDialogOpen(false)
        fetchAnnouncements()
      } else {
        const data = await res.json()
        toast.error(data.error || "保存失败")
      }
    } catch {
      toast.error("保存失败")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (announcement: Announcement) => {
    if (!confirm(`确定要删除公告 "${announcement.title}" 吗？`)) return

    try {
      const res = await fetch(`/api/admin/announcements?id=${announcement.id}`, {
        method: "DELETE",
      })
      if (res.ok) {
        toast.success("公告已删除")
        fetchAnnouncements()
      } else {
        toast.error("删除失败")
      }
    } catch {
      toast.error("删除失败")
    }
  }

  const toggleActive = async (announcement: Announcement) => {
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: announcement.id,
          isActive: !announcement.isActive,
        }),
      })
      if (res.ok) {
        toast.success(announcement.isActive ? "公告已停用" : "公告已启用")
        fetchAnnouncements()
      }
    } catch {
      toast.error("操作失败")
    }
  }

  const getTypeInfo = (type: string) => {
    return TYPE_OPTIONS.find((t) => t.value === type) || TYPE_OPTIONS[0]
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/system">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回系统设置
        </Link>
      </Button>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">公告管理</h2>
          <p className="text-muted-foreground">发布系统公告和维护通知</p>
        </div>
        <Button onClick={openCreateDialog}>
          <Plus className="mr-2 h-4 w-4" />
          发布公告
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            公告列表
          </CardTitle>
          <CardDescription>管理所有系统公告</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : announcements.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              暂无公告
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>标题</TableHead>
                  <TableHead>类型</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>目标用户</TableHead>
                  <TableHead>已读数</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {announcements.map((announcement) => {
                  const typeInfo = getTypeInfo(announcement.type)
                  return (
                    <TableRow key={announcement.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {announcement.isPinned && (
                            <Pin className="h-3 w-3 text-orange-500" />
                          )}
                          <span className="font-medium">{announcement.title}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className={typeInfo.color}>{typeInfo.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={announcement.isActive ? "default" : "secondary"}>
                          {announcement.isActive ? "启用" : "停用"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {announcement.targetPlan
                          ? PLAN_OPTIONS.find((p) => p.value === announcement.targetPlan)?.label
                          : "所有用户"}
                      </TableCell>
                      <TableCell>{announcement._count.readRecords}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(announcement.createdAt).toLocaleDateString("zh-CN")}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => toggleActive(announcement)}
                            title={announcement.isActive ? "停用" : "启用"}
                          >
                            {announcement.isActive ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditDialog(announcement)}
                            title="编辑"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(announcement)}
                            title="删除"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 创建/编辑对话框 */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "编辑公告" : "发布公告"}</DialogTitle>
            <DialogDescription>
              {editing ? "修改公告内容" : "创建新的系统公告"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="title">标题</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="公告标题"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="content">内容（支持 Markdown）</Label>
              {/* Markdown 工具栏 */}
              <div className="flex items-center gap-1 p-1 border rounded-t-md bg-muted/30">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => insertMarkdown("**", "**")}
                  title="粗体"
                >
                  <Bold className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => insertMarkdown("*", "*")}
                  title="斜体"
                >
                  <Italic className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => insertMarkdown("- ")}
                  title="列表"
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => insertMarkdown("[", "](url)")}
                  title="链接"
                >
                  <Link2 className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => insertMarkdown("`", "`")}
                  title="代码"
                >
                  <Code className="h-4 w-4" />
                </Button>
                <div className="h-4 w-px bg-border mx-1" />
                <span className="text-xs text-muted-foreground">Markdown</span>
              </div>
              <Tabs defaultValue="edit" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="edit">编辑</TabsTrigger>
                  <TabsTrigger value="preview">预览</TabsTrigger>
                </TabsList>
                <TabsContent value="edit" className="mt-0">
                  <Textarea
                    id="content"
                    value={formData.content}
                    onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                    placeholder="公告内容..."
                    rows={6}
                    className="rounded-t-none border-t-0"
                  />
                </TabsContent>
                <TabsContent value="preview" className="mt-0">
                  <div className="min-h-[150px] p-3 border rounded-md bg-muted/20 prose prose-sm dark:prose-invert max-w-none">
                    {formData.content ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {formData.content}
                      </ReactMarkdown>
                    ) : (
                      <span className="text-muted-foreground">预览区域</span>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>类型</Label>
                <Select
                  value={formData.type}
                  onValueChange={(value) => setFormData({ ...formData, type: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>目标用户</Label>
                <Select
                  value={formData.targetPlan}
                  onValueChange={(value) => setFormData({ ...formData, targetPlan: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PLAN_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>有效期</Label>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground mr-1">快捷：</span>
                  {DURATION_OPTIONS.map((option) => (
                    <Button
                      key={option.days}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => setDuration(option.days)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="startAt" className="text-xs">开始时间</Label>
                  <Input
                    id="startAt"
                    type="datetime-local"
                    value={formData.startAt}
                    onChange={(e) => setFormData({ ...formData, startAt: e.target.value })}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="endAt" className="text-xs">结束时间</Label>
                  <Input
                    id="endAt"
                    type="datetime-local"
                    value={formData.endAt}
                    onChange={(e) => setFormData({ ...formData, endAt: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="priority">优先级</Label>
                <Input
                  id="priority"
                  type="number"
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: parseInt(e.target.value) || 0 })}
                  min={0}
                  max={100}
                />
              </div>

              <div className="flex items-center gap-6 pt-6">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={formData.isActive}
                    onCheckedChange={(checked) => setFormData({ ...formData, isActive: checked })}
                  />
                  <Label>启用</Label>
                </div>

                <div className="flex items-center gap-2">
                  <Switch
                    checked={formData.isPinned}
                    onCheckedChange={(checked) => setFormData({ ...formData, isPinned: checked })}
                  />
                  <Label>置顶</Label>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? "保存" : "发布"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
