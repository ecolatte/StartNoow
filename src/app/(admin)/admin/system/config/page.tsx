"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { ArrowLeft, Settings, Plus, Pencil, Trash2, Loader2, Save, RefreshCw } from "lucide-react"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"

interface SystemConfig {
  id: string
  key: string
  value: string
  description: string | null
  category: string
  isPublic: boolean
  createdAt: string
  updatedAt: string
}

const CATEGORY_OPTIONS = [
  { value: "general", label: "通用", icon: "⚙️" },
  { value: "ai", label: "AI 配置", icon: "🤖" },
  { value: "registration", label: "注册配置", icon: "📝" },
  { value: "feature", label: "功能开关", icon: "🔧" },
  { value: "notification", label: "通知配置", icon: "🔔" },
]

// 预设配置项（套餐相关配置已移至 订单与账单 > 套餐配置）
const PRESET_CONFIGS = [
  { key: "ai.default_model", description: "默认 AI 模型", category: "ai", defaultValue: "gpt-4o-mini" },
  { key: "registration.open", description: "是否开放注册", category: "registration", defaultValue: "true" },
  { key: "registration.require_invite", description: "是否需要邀请码", category: "registration", defaultValue: "false" },
  { key: "feature.maintenance_mode", description: "维护模式", category: "feature", defaultValue: "false" },
  { key: "feature.new_feature_enabled", description: "新功能开关", category: "feature", defaultValue: "false" },
  { key: "notification.email_enabled", description: "邮件通知开关", category: "notification", defaultValue: "true" },
  { key: "notification.sms_enabled", description: "短信通知开关", category: "notification", defaultValue: "true" },
  { key: "general.site_name", description: "网站名称", category: "general", defaultValue: "StartNoow" },
  { key: "general.support_email", description: "客服邮箱", category: "general", defaultValue: "" },
]

export default function SystemConfigPage() {
  const [configs, setConfigs] = useState<SystemConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editing, setEditing] = useState<SystemConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const [refreshingHeroLogos, setRefreshingHeroLogos] = useState(false)
  const [activeCategory, setActiveCategory] = useState("all")

  const [formData, setFormData] = useState({
    key: "",
    value: "",
    description: "",
    category: "general",
    isPublic: false,
  })

  useEffect(() => {
    fetchConfigs()
  }, [])

  const fetchConfigs = async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/admin/system-config")
      if (res.ok) {
        const data = await res.json()
        setConfigs(data.configs || [])
      }
    } catch {
      toast.error("加载失败")
    } finally {
      setLoading(false)
    }
  }

  const openCreateDialog = () => {
    setEditing(null)
    setFormData({
      key: "",
      value: "",
      description: "",
      category: "general",
      isPublic: false,
    })
    setIsDialogOpen(true)
  }

  const openEditDialog = (config: SystemConfig) => {
    setEditing(config)
    setFormData({
      key: config.key,
      value: config.value,
      description: config.description || "",
      category: config.category,
      isPublic: config.isPublic,
    })
    setIsDialogOpen(true)
  }

  const handleSave = async () => {
    if (!formData.key.trim() || formData.value === "") {
      toast.error("配置键和值不能为空")
      return
    }

    setSaving(true)
    try {
      const res = await fetch("/api/admin/system-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (res.ok) {
        toast.success(editing ? "配置已更新" : "配置已创建")
        setIsDialogOpen(false)
        fetchConfigs()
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

  const handleDelete = async (config: SystemConfig) => {
    if (!confirm(`确定要删除配置 "${config.key}" 吗？`)) return

    try {
      const res = await fetch(`/api/admin/system-config?key=${encodeURIComponent(config.key)}`, {
        method: "DELETE",
      })
      if (res.ok) {
        toast.success("配置已删除")
        fetchConfigs()
      } else {
        toast.error("删除失败")
      }
    } catch {
      toast.error("删除失败")
    }
  }

  const initPresetConfigs = async () => {
    if (!confirm("确定要初始化预设配置吗？已存在的配置不会被覆盖。")) return

    setSaving(true)
    try {
      for (const preset of PRESET_CONFIGS) {
        // 检查是否已存在
        if (configs.some((c) => c.key === preset.key)) continue

        await fetch("/api/admin/system-config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: preset.key,
            value: preset.defaultValue,
            description: preset.description,
            category: preset.category,
            isPublic: false,
          }),
        })
      }
      toast.success("预设配置已初始化")
      fetchConfigs()
    } catch {
      toast.error("初始化失败")
    } finally {
      setSaving(false)
    }
  }

  const refreshHeroTeamLogos = async () => {
    setRefreshingHeroLogos(true)
    try {
      const res = await fetch("/api/admin/marketing/hero-team-logos/refresh", {
        method: "POST",
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "刷新失败")
        return
      }

      const logoCount = Array.isArray(data?.snapshot?.logos) ? data.snapshot.logos.length : 0
      const strategy = data?.snapshot?.strategy || "latest"
      toast.success(`首页团队 Logo 已刷新（${logoCount} 个，策略：${strategy}）`)
    } catch {
      toast.error("刷新失败")
    } finally {
      setRefreshingHeroLogos(false)
    }
  }

  const filteredConfigs = activeCategory === "all"
    ? configs
    : configs.filter((c) => c.category === activeCategory)

  const getCategoryInfo = (category: string) => {
    return CATEGORY_OPTIONS.find((c) => c.value === category) || CATEGORY_OPTIONS[0]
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
          <h2 className="text-2xl font-bold tracking-tight">全局配置</h2>
          <p className="text-muted-foreground">管理系统全局配置项</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={refreshHeroTeamLogos} disabled={refreshingHeroLogos}>
            {refreshingHeroLogos ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            刷新首页团队Logo
          </Button>
          <Button variant="outline" onClick={initPresetConfigs} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            初始化预设
          </Button>
          <Button onClick={openCreateDialog}>
            <Plus className="mr-2 h-4 w-4" />
            添加配置
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            配置列表
          </CardTitle>
          <CardDescription>管理所有系统配置项</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={activeCategory} onValueChange={setActiveCategory}>
            <TabsList className="mb-4">
              <TabsTrigger value="all">全部</TabsTrigger>
              {CATEGORY_OPTIONS.map((cat) => (
                <TabsTrigger key={cat.value} value={cat.value}>
                  {cat.icon} {cat.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value={activeCategory}>
              {loading ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : filteredConfigs.length === 0 ? (
                <div className="flex h-32 items-center justify-center text-muted-foreground">
                  暂无配置
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>配置键</TableHead>
                      <TableHead>值</TableHead>
                      <TableHead>描述</TableHead>
                      <TableHead>分类</TableHead>
                      <TableHead>公开</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredConfigs.map((config) => {
                      const categoryInfo = getCategoryInfo(config.category)
                      return (
                        <TableRow key={config.id}>
                          <TableCell>
                            <code className="text-sm bg-muted px-1.5 py-0.5 rounded">
                              {config.key}
                            </code>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm max-w-[200px] truncate block">
                              {config.value}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {config.description || "-"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {categoryInfo.icon} {categoryInfo.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={config.isPublic ? "default" : "secondary"}>
                              {config.isPublic ? "是" : "否"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditDialog(config)}
                                title="编辑"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(config)}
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
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* 创建/编辑对话框 */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "编辑配置" : "添加配置"}</DialogTitle>
            <DialogDescription>
              {editing ? "修改配置项" : "创建新的系统配置"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="key">配置键</Label>
              <Input
                id="key"
                value={formData.key}
                onChange={(e) => setFormData({ ...formData, key: e.target.value })}
                placeholder="如：ai.default_model"
                disabled={!!editing}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="value">配置值</Label>
              <Textarea
                id="value"
                value={formData.value}
                onChange={(e) => setFormData({ ...formData, value: e.target.value })}
                placeholder="配置值"
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">描述</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="配置描述"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>分类</Label>
                <Select
                  value={formData.category}
                  onValueChange={(value) => setFormData({ ...formData, category: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.icon} {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2 pt-6">
                <Switch
                  checked={formData.isPublic}
                  onCheckedChange={(checked) => setFormData({ ...formData, isPublic: checked })}
                />
                <Label>对前端公开</Label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <Save className="mr-2 h-4 w-4" />
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
