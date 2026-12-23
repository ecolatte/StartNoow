"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Key, Plus, Copy, Trash2, Loader2, Check, Gift, Mail } from "lucide-react"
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
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { getPlanName } from "@/lib/plans"

interface ActivationCode {
  id: string
  code: string
  plan: "PRO" | "TEAM" | "CUSTOM"
  duration: number
  maxUses: number
  usedCount: number
  note: string | null
  createdAt: string
  expiresAt: string | null
  usages: {
    id: string
    userId: string | null
    workspaceId: string | null
    activatedAt: string
    planBefore: string
    planAfter: string
  }[]
}

const planColors: Record<string, string> = {
  PRO: "bg-blue-500",
  TEAM: "bg-purple-500",
  CUSTOM: "bg-orange-500",
}

export default function ActivationCodesPage() {
  const [codes, setCodes] = useState<ActivationCode[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isSendDialogOpen, setIsSendDialogOpen] = useState(false)
  const [selectedCode, setSelectedCode] = useState<ActivationCode | null>(null)
  const [sendEmail, setSendEmail] = useState("")
  const [sending, setSending] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  
  // 邮箱自动补全
  const [emailSuggestions, setEmailSuggestions] = useState<{
    id: string
    email: string
    name: string | null
    plan: string
  }[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [searchingEmail, setSearchingEmail] = useState(false)
  const emailInputRef = useRef<HTMLInputElement>(null)
  const suggestionsRef = useRef<HTMLDivElement>(null)

  // 生成表单
  const [formData, setFormData] = useState({
    plan: "PRO" as "PRO" | "TEAM" | "CUSTOM",
    duration: 365,
    maxUses: 1,
    count: 1,
    note: "",
  })

  useEffect(() => {
    fetchCodes()
  }, [])

  const fetchCodes = async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/admin/activation-codes")
      if (res.ok) {
        const data = await res.json()
        setCodes(data)
      } else {
        toast.error("加载激活码列表失败")
      }
    } catch {
      toast.error("加载激活码列表失败")
    } finally {
      setLoading(false)
    }
  }

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const res = await fetch("/api/admin/activation-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(`成功生成 ${data.count} 个激活码`)
        setIsDialogOpen(false)
        fetchCodes()
        // 重置表单
        setFormData({
          plan: "PRO",
          duration: 365,
          maxUses: 1,
          count: 1,
          note: "",
        })
      } else {
        const error = await res.json()
        toast.error(error.error || "生成失败")
      }
    } catch {
      toast.error("生成失败")
    } finally {
      setGenerating(false)
    }
  }

  const handleCopy = async (code: string, id: string) => {
    await navigator.clipboard.writeText(code)
    setCopiedId(id)
    toast.success("已复制到剪贴板")
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleSendEmail = async () => {
    if (!selectedCode || !sendEmail.trim()) {
      toast.error("请输入邮箱地址")
      return
    }

    setSending(true)
    try {
      const res = await fetch("/api/admin/activation-codes/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codeId: selectedCode.id,
          email: sendEmail.trim(),
        }),
      })

      if (res.ok) {
        toast.success(`激活码已发送至 ${sendEmail}`)
        setIsSendDialogOpen(false)
        setSendEmail("")
        setSelectedCode(null)
        fetchCodes() // 刷新列表以更新备注
      } else {
        const error = await res.json()
        toast.error(error.error || "发送失败")
      }
    } catch {
      toast.error("发送失败")
    } finally {
      setSending(false)
    }
  }

  const openSendDialog = (code: ActivationCode) => {
    setSelectedCode(code)
    setSendEmail("")
    setEmailSuggestions([])
    setShowSuggestions(false)
    setIsSendDialogOpen(true)
  }

  // 搜索用户邮箱
  const searchEmails = useCallback(async (query: string) => {
    if (query.length < 2) {
      setEmailSuggestions([])
      setShowSuggestions(false)
      return
    }

    setSearchingEmail(true)
    try {
      const res = await fetch(`/api/admin/users/search?q=${encodeURIComponent(query)}&limit=8`)
      if (res.ok) {
        const data = await res.json()
        setEmailSuggestions(data.users || [])
        setShowSuggestions(data.users?.length > 0)
      }
    } catch {
      // 忽略错误
    } finally {
      setSearchingEmail(false)
    }
  }, [])

  // 防抖搜索
  useEffect(() => {
    const timer = setTimeout(() => {
      if (sendEmail) {
        searchEmails(sendEmail)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [sendEmail, searchEmails])

  const selectEmailSuggestion = (email: string) => {
    setSendEmail(email)
    setShowSuggestions(false)
    emailInputRef.current?.focus()
  }

  const handleDelete = async (code: ActivationCode) => {
    if (!confirm(`确定要删除激活码 "${code.code}" 吗？`)) return

    try {
      const res = await fetch(`/api/admin/activation-codes?id=${code.id}`, {
        method: "DELETE",
      })
      if (res.ok) {
        setCodes(codes.filter((c) => c.id !== code.id))
        toast.success("激活码已删除")
      } else {
        toast.error("删除失败")
      }
    } catch {
      toast.error("删除失败")
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
  }

  const formatDuration = (days: number) => {
    if (days === 0) return "永久"
    if (days >= 365) return `${Math.floor(days / 365)} 年`
    if (days >= 30) return `${Math.floor(days / 30)} 个月`
    return `${days} 天`
  }

  // 统计数据
  const stats = {
    total: codes.length,
    unused: codes.filter((c) => c.usedCount === 0).length,
    pro: codes.filter((c) => c.plan === "PRO").length,
    team: codes.filter((c) => c.plan === "TEAM").length,
  }

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Key className="h-6 w-6" />
            激活码管理
          </h1>
          <p className="text-muted-foreground">
            生成和管理用户升级激活码
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              生成激活码
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>生成激活码</DialogTitle>
              <DialogDescription>
                创建新的激活码，用户可以使用激活码升级订阅计划
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>计划类型</Label>
                  <Select
                    value={formData.plan}
                    onValueChange={(v) => setFormData({ ...formData, plan: v as "PRO" | "TEAM" | "CUSTOM" })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PRO">{getPlanName("PRO", "cn")} (个人)</SelectItem>
                      <SelectItem value="TEAM">{getPlanName("TEAM", "cn")}</SelectItem>
                      <SelectItem value="CUSTOM">{getPlanName("CUSTOM", "cn")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>有效期 (天)</Label>
                  <Select
                    value={formData.duration.toString()}
                    onValueChange={(v) => setFormData({ ...formData, duration: parseInt(v) })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30">30 天</SelectItem>
                      <SelectItem value="90">90 天</SelectItem>
                      <SelectItem value="180">180 天</SelectItem>
                      <SelectItem value="365">1 年</SelectItem>
                      <SelectItem value="730">2 年</SelectItem>
                      <SelectItem value="0">永久</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>使用次数</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={formData.maxUses}
                    onChange={(e) => setFormData({ ...formData, maxUses: parseInt(e.target.value) || 1 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>生成数量</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={formData.count}
                    onChange={(e) => setFormData({ ...formData, count: parseInt(e.target.value) || 1 })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>备注 (可选)</Label>
                <Input
                  value={formData.note}
                  onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  placeholder="如：发给 xxx 测试"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                取消
              </Button>
              <Button onClick={handleGenerate} disabled={generating}>
                {generating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                生成
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* 统计卡片 */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">总激活码</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">未使用</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{stats.unused}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{getPlanName("PRO", "cn")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{stats.pro}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{getPlanName("TEAM", "cn")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">{stats.team}</div>
          </CardContent>
        </Card>
      </div>

      {/* 激活码列表 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gift className="h-5 w-5" />
            激活码列表
          </CardTitle>
          <CardDescription>
            管理所有激活码，点击复制按钮复制激活码
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : codes.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              暂无激活码，点击上方按钮生成
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>激活码</TableHead>
                  <TableHead>计划</TableHead>
                  <TableHead>有效期</TableHead>
                  <TableHead className="text-center">使用情况</TableHead>
                  <TableHead>备注</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {codes.map((code) => (
                  <TableRow key={code.id}>
                    <TableCell>
                      <code className="text-sm bg-muted px-2 py-1 rounded font-mono">
                        {code.code}
                      </code>
                    </TableCell>
                    <TableCell>
                      <Badge className={planColors[code.plan]}>
                        {getPlanName(code.plan, "cn")}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatDuration(code.duration)}</TableCell>
                    <TableCell className="text-center">
                      <span className={code.usedCount >= code.maxUses ? "text-red-500" : "text-green-500"}>
                        {code.usedCount} / {code.maxUses}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-32 truncate">
                      {code.note || "-"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(code.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleCopy(code.code, code.id)}
                          title="复制"
                        >
                          {copiedId === code.id ? (
                            <Check className="h-4 w-4 text-green-500" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openSendDialog(code)}
                          title="发送邮件"
                          disabled={code.usedCount >= code.maxUses}
                        >
                          <Mail className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(code)}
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

      {/* 发送邮件对话框 */}
      <Dialog open={isSendDialogOpen} onOpenChange={setIsSendDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>发送激活码邮件</DialogTitle>
            <DialogDescription>
              将激活码发送到用户邮箱
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedCode && (
              <div className="rounded-lg bg-muted p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">激活码</span>
                  <code className="font-mono">{selectedCode.code}</code>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">计划类型</span>
                  <span>{getPlanName(selectedCode.plan, "cn")}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">有效期</span>
                  <span>{formatDuration(selectedCode.duration)}</span>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">收件人邮箱</Label>
              <div className="relative">
                <Input
                  ref={emailInputRef}
                  id="email"
                  type="email"
                  value={sendEmail}
                  onChange={(e) => setSendEmail(e.target.value)}
                  onFocus={() => emailSuggestions.length > 0 && setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                  placeholder="输入邮箱或搜索用户..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !showSuggestions) {
                      handleSendEmail()
                    } else if (e.key === "Escape") {
                      setShowSuggestions(false)
                    }
                  }}
                  autoComplete="off"
                />
                {searchingEmail && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                )}
                {showSuggestions && emailSuggestions.length > 0 && (
                  <div
                    ref={suggestionsRef}
                    className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg max-h-48 overflow-auto"
                  >
                    {emailSuggestions.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        className="w-full px-3 py-2 text-left hover:bg-accent flex items-center justify-between gap-2"
                        onClick={() => selectEmailSuggestion(user.email)}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{user.email}</div>
                          {user.name && (
                            <div className="text-xs text-muted-foreground truncate">{user.name}</div>
                          )}
                        </div>
                        <Badge variant="outline" className="text-xs shrink-0">
                          {getPlanName(user.plan, "cn")}
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                输入 2 个字符开始搜索系统用户，也可以直接输入新邮箱
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsSendDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSendEmail} disabled={sending || !sendEmail.trim()}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <Mail className="mr-2 h-4 w-4" />
              发送
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
