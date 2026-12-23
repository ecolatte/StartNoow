"use client"

import { useState, useEffect } from "react"
import { FileText, Plus, Pencil, Trash2, Copy, Eye, Loader2 } from "lucide-react"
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
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"

// Prompt 配置类型
interface PromptConfig {
  id: string
  name: string
  displayName: string | null
  category: string
  systemPrompt: string
  description: string | null
  version: number
  isActive: boolean
  updatedAt: string
}

const categories = ["通用", "项目", "法务", "运营", "文档", "其他"]

export default function PromptsPage() {
  const [prompts, setPrompts] = useState<PromptConfig[]>([])
  const [editingPrompt, setEditingPrompt] = useState<PromptConfig | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [previewPrompt, setPreviewPrompt] = useState<PromptConfig | null>(null)
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)

  // 表单状态
  const [formData, setFormData] = useState<Partial<PromptConfig>>({
    name: "",
    displayName: "",
    category: "通用",
    systemPrompt: "",
    description: "",
  })

  // 加载 Prompt 列表
  useEffect(() => {
    fetchPrompts()
  }, [])

  const fetchPrompts = async () => {
    try {
      setFetching(true)
      const res = await fetch("/api/admin/prompts")
      if (res.ok) {
        const data = await res.json()
        setPrompts(data)
      } else {
        toast.error("加载 Prompt 列表失败")
      }
    } catch {
      toast.error("加载 Prompt 列表失败")
    } finally {
      setFetching(false)
    }
  }

  const handleOpenDialog = (prompt?: PromptConfig) => {
    if (prompt) {
      setEditingPrompt(prompt)
      setFormData({
        ...prompt,
        displayName: prompt.displayName || "",
        description: prompt.description || "",
      })
    } else {
      setEditingPrompt(null)
      setFormData({
        name: "",
        displayName: "",
        category: "通用",
        systemPrompt: "",
        description: "",
      })
    }
    setIsDialogOpen(true)
  }

  const handlePreview = (prompt: PromptConfig) => {
    setPreviewPrompt(prompt)
    setIsPreviewOpen(true)
  }

  // 从内容中提取变量
  const extractVariables = (content: string): string[] => {
    const matches = content.match(/\{\{(\w+)\}\}/g)
    if (!matches) return []
    return [...new Set(matches.map((m) => m.replace(/\{\{|\}\}/g, "")))]
  }

  const handleSave = async () => {
    if (!formData.name || !formData.systemPrompt) {
      toast.error("请填写 Key 和内容")
      return
    }

    setLoading(true)
    try {
      if (editingPrompt) {
        const res = await fetch("/api/admin/prompts", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingPrompt.id, ...formData }),
        })
        if (!res.ok) throw new Error()
        toast.success("Prompt 已更新")
      } else {
        const res = await fetch("/api/admin/prompts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        })
        if (!res.ok) throw new Error()
        toast.success("Prompt 已添加")
      }
      setIsDialogOpen(false)
      fetchPrompts()
    } catch {
      toast.error("操作失败")
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = (prompt: PromptConfig) => {
    navigator.clipboard.writeText(prompt.systemPrompt)
    toast.success("已复制到剪贴板")
  }

  const handleDelete = async (prompt: PromptConfig) => {
    if (!confirm(`确定要删除 Prompt "${prompt.displayName || prompt.name}" 吗？`)) return

    try {
      const res = await fetch(`/api/admin/prompts?id=${prompt.id}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error()
      setPrompts(prompts.filter((p) => p.id !== prompt.id))
      toast.success("Prompt 已删除")
    } catch {
      toast.error("删除失败")
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Prompt 管理</h2>
          <p className="text-muted-foreground">
            管理系统中使用的 AI 提示词模板
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              添加 Prompt
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {editingPrompt ? "编辑 Prompt" : "添加 Prompt"}
              </DialogTitle>
              <DialogDescription>
                配置 AI 提示词模板，使用 {"{{变量名}}"} 格式定义变量
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Key (唯一标识)</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="如：project"
                  />
                </div>
                <div className="space-y-2">
                  <Label>显示名称</Label>
                  <Input
                    value={formData.displayName || ""}
                    onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                    placeholder="如：项目助手"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>分类</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(v) => setFormData({ ...formData, category: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>描述</Label>
                  <Input
                    value={formData.description || ""}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="简要描述用途"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Prompt 内容</Label>
                <Textarea
                  value={formData.systemPrompt || ""}
                  onChange={(e) => setFormData({ ...formData, systemPrompt: e.target.value })}
                  placeholder="输入提示词内容，使用 {{变量名}} 定义变量"
                  rows={12}
                  className="font-mono text-sm"
                />
                {formData.systemPrompt && (
                  <p className="text-xs text-muted-foreground">
                    检测到变量：{extractVariables(formData.systemPrompt).join(", ") || "无"}
                  </p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                取消
              </Button>
              <Button onClick={handleSave} disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                保存
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* 统计卡片 */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">总 Prompt 数</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{prompts.length}</div>
          </CardContent>
        </Card>
        {categories.slice(0, 3).map((cat) => (
          <Card key={cat}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{cat}类</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {prompts.filter((p) => p.category === cat).length}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Prompt 列表 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Prompt 列表
          </CardTitle>
          <CardDescription>
            管理系统中的 AI 提示词模板
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fetching ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : prompts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              暂无 Prompt 配置
            </div>
          ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>名称</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>分类</TableHead>
                <TableHead className="text-center">版本</TableHead>
                <TableHead>更新时间</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prompts.map((prompt) => (
                <TableRow key={prompt.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{prompt.displayName || prompt.name}</p>
                      <p className="text-xs text-muted-foreground">{prompt.description}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                      {prompt.name}
                    </code>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{prompt.category}</Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge>v{prompt.version}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {new Date(prompt.updatedAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handlePreview(prompt)}
                        title="预览"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleCopy(prompt)}
                        title="复制"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenDialog(prompt)}
                        title="编辑"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(prompt)}
                        title="删除"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          )}
        </CardContent>
      </Card>

      {/* 预览对话框 */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewPrompt?.displayName || previewPrompt?.name}</DialogTitle>
            <DialogDescription>
              Key: {previewPrompt?.name} | 版本: v{previewPrompt?.version}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="rounded-lg bg-muted p-4 max-h-96 overflow-auto">
              <pre className="whitespace-pre-wrap text-sm font-mono">
                {previewPrompt?.systemPrompt}
              </pre>
            </div>
            {previewPrompt?.systemPrompt && (
              <div>
                <Label className="text-sm font-medium">检测到的变量</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {extractVariables(previewPrompt.systemPrompt).map((v) => (
                    <Badge key={v} variant="outline">
                      {`{{${v}}}`}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPreviewOpen(false)}>
              关闭
            </Button>
            <Button onClick={() => previewPrompt && handleCopy(previewPrompt)}>
              <Copy className="mr-2 h-4 w-4" />
              复制内容
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
