"use client"

import { useState, useEffect } from "react"
import { Bot, Plus, Pencil, Trash2, Loader2, Globe, Home, Archive } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"

// 模型分组类型
type ModelGroup = "DOMESTIC" | "INTERNATIONAL" | "BACKUP"

// 模型配置类型
interface ModelConfig {
  id: string
  name: string
  provider: string
  modelId: string
  group: ModelGroup
  enabled: boolean
  inputPrice: number
  outputPrice: number
  maxTokens: number
  description: string | null
  priority: number
}

const providers = ["OpenAI", "Anthropic", "DeepSeek", "Alibaba", "Google", "Moonshot", "Zhipu", "其他"]

const groupLabels: Record<ModelGroup, { label: string; icon: React.ReactNode; color: string }> = {
  DOMESTIC: { label: "国内组", icon: <Home className="h-4 w-4" />, color: "text-orange-600" },
  INTERNATIONAL: { label: "国际组", icon: <Globe className="h-4 w-4" />, color: "text-blue-600" },
  BACKUP: { label: "备用组", icon: <Archive className="h-4 w-4" />, color: "text-gray-500" },
}

export default function ModelsPage() {
  const [models, setModels] = useState<ModelConfig[]>([])
  const [editingModel, setEditingModel] = useState<ModelConfig | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [activeTab, setActiveTab] = useState<ModelGroup | "ALL">("ALL")

  // 表单状态
  const [formData, setFormData] = useState<Partial<ModelConfig>>({
    name: "",
    provider: "OpenAI",
    modelId: "",
    group: "INTERNATIONAL",
    enabled: true,
    inputPrice: 0,
    outputPrice: 0,
    maxTokens: 128000,
    description: "",
    priority: 0,
  })

  // 加载模型列表
  useEffect(() => {
    fetchModels()
  }, [])

  const fetchModels = async () => {
    try {
      setFetching(true)
      const res = await fetch("/api/admin/ai-models")
      if (res.ok) {
        const data = await res.json()
        setModels(data)
      } else {
        toast.error("加载模型列表失败")
      }
    } catch {
      toast.error("加载模型列表失败")
    } finally {
      setFetching(false)
    }
  }

  // 根据 tab 过滤模型
  const filteredModels = activeTab === "ALL" 
    ? models 
    : models.filter(m => m.group === activeTab)

  const handleOpenDialog = (model?: ModelConfig) => {
    if (model) {
      setEditingModel(model)
      setFormData({ ...model, description: model.description || "" })
    } else {
      setEditingModel(null)
      setFormData({
        name: "",
        provider: "OpenAI",
        modelId: "",
        group: "INTERNATIONAL",
        enabled: true,
        inputPrice: 0,
        outputPrice: 0,
        maxTokens: 128000,
        description: "",
      })
    }
    setIsDialogOpen(true)
  }

  const handleSave = async () => {
    if (!formData.name || !formData.modelId || !formData.provider) {
      toast.error("请填写模型名称、提供商和模型 ID")
      return
    }

    setLoading(true)
    try {
      if (editingModel) {
        const res = await fetch("/api/admin/ai-models", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingModel.id, ...formData }),
        })
        if (!res.ok) throw new Error()
        toast.success("模型配置已更新")
      } else {
        const res = await fetch("/api/admin/ai-models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        })
        if (!res.ok) throw new Error()
        toast.success("模型已添加")
      }
      setIsDialogOpen(false)
      fetchModels()
    } catch {
      toast.error("操作失败")
    } finally {
      setLoading(false)
    }
  }

  const handleToggleEnabled = async (model: ModelConfig) => {
    try {
      const res = await fetch("/api/admin/ai-models", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: model.id, enabled: !model.enabled }),
      })
      if (!res.ok) throw new Error()
      setModels(models.map((m) =>
        m.id === model.id ? { ...m, enabled: !m.enabled } : m
      ))
      toast.success(model.enabled ? "模型已禁用" : "模型已启用")
    } catch {
      toast.error("操作失败")
    }
  }

  const handleDelete = async (model: ModelConfig) => {
    if (!confirm(`确定要删除模型 "${model.name}" 吗？`)) return
    
    try {
      const res = await fetch(`/api/admin/ai-models?id=${model.id}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error()
      setModels(models.filter((m) => m.id !== model.id))
      toast.success("模型已删除")
    } catch {
      toast.error("删除失败")
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">模型配置</h2>
          <p className="text-muted-foreground">
            管理 AI 模型的启用状态和价格配置
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              添加模型
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingModel ? "编辑模型" : "添加模型"}
              </DialogTitle>
              <DialogDescription>
                配置 AI 模型的基本信息和价格
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>模型名称</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="如：GPT-4o"
                />
              </div>
              <div className="space-y-2">
                <Label>提供商</Label>
                <Select
                  value={formData.provider}
                  onValueChange={(v) => setFormData({ ...formData, provider: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>模型 ID</Label>
                <Input
                  value={formData.modelId}
                  onChange={(e) => setFormData({ ...formData, modelId: e.target.value })}
                  placeholder="如：gpt-4o"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>输入价格 ($/1M tokens)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={formData.inputPrice}
                    onChange={(e) => setFormData({ ...formData, inputPrice: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>输出价格 ($/1M tokens)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={formData.outputPrice}
                    onChange={(e) => setFormData({ ...formData, outputPrice: parseFloat(e.target.value) || 0 })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>最大 Token 数</Label>
                <Input
                  type="number"
                  value={formData.maxTokens}
                  onChange={(e) => setFormData({ ...formData, maxTokens: parseInt(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <Label>分组</Label>
                <Select
                  value={formData.group}
                  onValueChange={(v) => setFormData({ ...formData, group: v as ModelGroup })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DOMESTIC">
                      <span className="flex items-center gap-2">
                        <Home className="h-4 w-4 text-orange-600" />
                        国内组
                      </span>
                    </SelectItem>
                    <SelectItem value="INTERNATIONAL">
                      <span className="flex items-center gap-2">
                        <Globe className="h-4 w-4 text-blue-600" />
                        国际组
                      </span>
                    </SelectItem>
                    <SelectItem value="BACKUP">
                      <span className="flex items-center gap-2">
                        <Archive className="h-4 w-4 text-gray-500" />
                        备用组
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>描述</Label>
                <Input
                  value={formData.description || ""}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="模型简介"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>优先级</Label>
                  <Input
                    type="number"
                    value={formData.priority || 0}
                    onChange={(e) => setFormData({ ...formData, priority: parseInt(e.target.value) || 0 })}
                    placeholder="数字越大优先级越高"
                  />
                </div>
                <div className="flex items-center justify-between pt-6">
                  <Label>启用状态</Label>
                  <Switch
                    checked={formData.enabled}
                    onCheckedChange={(v) => setFormData({ ...formData, enabled: v })}
                  />
                </div>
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

      {/* 模型统计 */}
      <div className="grid gap-4 md:grid-cols-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">总模型数</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{models.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">已启用</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {models.filter((m) => m.enabled).length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-1">
              <Home className="h-4 w-4 text-orange-600" />
              国内组
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {models.filter((m) => m.group === "DOMESTIC").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-1">
              <Globe className="h-4 w-4 text-blue-600" />
              国际组
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {models.filter((m) => m.group === "INTERNATIONAL").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-1">
              <Archive className="h-4 w-4 text-gray-500" />
              备用组
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-muted-foreground">
              {models.filter((m) => m.group === "BACKUP").length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 分组筛选 */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ModelGroup | "ALL")}>
        <TabsList>
          <TabsTrigger value="ALL">全部</TabsTrigger>
          <TabsTrigger value="DOMESTIC" className="flex items-center gap-1">
            <Home className="h-4 w-4" />
            国内组
          </TabsTrigger>
          <TabsTrigger value="INTERNATIONAL" className="flex items-center gap-1">
            <Globe className="h-4 w-4" />
            国际组
          </TabsTrigger>
          <TabsTrigger value="BACKUP" className="flex items-center gap-1">
            <Archive className="h-4 w-4" />
            备用组
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* 模型列表 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5" />
            模型列表
          </CardTitle>
          <CardDescription>
            配置系统可用的 AI 模型，支持分组管理
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fetching ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredModels.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              暂无模型配置
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>模型名称</TableHead>
                  <TableHead>分组</TableHead>
                  <TableHead>提供商</TableHead>
                  <TableHead>模型 ID</TableHead>
                  <TableHead className="text-right">输入价格</TableHead>
                  <TableHead className="text-right">输出价格</TableHead>
                  <TableHead className="text-center">状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredModels.map((model) => (
                  <TableRow key={model.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium">{model.name}</p>
                        <p className="text-xs text-muted-foreground">{model.description}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant="outline" 
                        className={groupLabels[model.group].color}
                      >
                        {groupLabels[model.group].icon}
                        <span className="ml-1">{groupLabels[model.group].label}</span>
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{model.provider}</Badge>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                        {model.modelId}
                      </code>
                    </TableCell>
                    <TableCell className="text-right">
                      ${model.inputPrice}/1M
                    </TableCell>
                    <TableCell className="text-right">
                      ${model.outputPrice}/1M
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={model.enabled}
                        onCheckedChange={() => handleToggleEnabled(model)}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenDialog(model)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(model)}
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
    </div>
  )
}
