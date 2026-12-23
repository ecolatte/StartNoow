"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Crown, Shield, Ban, MoreHorizontal, Loader2, UserCog } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { toast } from "sonner"
import { getPlanName } from "@/lib/plans"

interface UserActionsProps {
  userId: string
  userName: string
  userEmail: string
  currentPlan: string
  currentStatus: string
  isAdmin: boolean
}

export function UserActions({
  userId,
  userName,
  userEmail,
  currentPlan,
  currentStatus,
  isAdmin,
}: UserActionsProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [planDialogOpen, setPlanDialogOpen] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState(currentPlan)
  const [expiresAt, setExpiresAt] = useState("")

  const handleAction = async (action: string, data?: Record<string, unknown>) => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/update-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action, data }),
      })

      if (!res.ok) {
        const result = await res.json()
        throw new Error(result.error || "操作失败")
      }

      toast.success("操作成功")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败")
    } finally {
      setLoading(false)
    }
  }

  const handleUpdatePlan = async () => {
    await handleAction("updatePlan", {
      plan: selectedPlan,
      expiresAt: expiresAt || null,
    })
    setPlanDialogOpen(false)
  }

  const handleLoginAs = async () => {
    if (!confirm(`确定要以 ${userName || userEmail} 的身份登录吗？此操作会被记录在审计日志中。`)) {
      return
    }
    
    setLoading(true)
    try {
      const res = await fetch("/api/admin/login-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: userId }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || "登录失败")
      }

      toast.success(`已切换到 ${userName || userEmail} 的视角`)
      router.push("/dashboard")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "登录失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0" disabled={loading}>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MoreHorizontal className="h-4 w-4" />
            )}
            <span className="sr-only">打开菜单</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>操作</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => handleLoginAs()}>
            <UserCog className="mr-2 h-4 w-4" />
            上帝视角登录
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setPlanDialogOpen(true)}>
            <Crown className="mr-2 h-4 w-4" />
            修改订阅计划
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleAction(isAdmin ? "removeAdmin" : "setAdmin")}>
            <Shield className="mr-2 h-4 w-4" />
            {isAdmin ? "取消管理员" : "设为管理员"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onClick={() => handleAction(currentStatus === "BANNED" ? "unban" : "ban")}
          >
            <Ban className="mr-2 h-4 w-4" />
            {currentStatus === "BANNED" ? "解除封禁" : "封禁用户"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* 修改订阅计划对话框 */}
      <Dialog open={planDialogOpen} onOpenChange={setPlanDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>修改订阅计划</DialogTitle>
            <DialogDescription>
              修改用户 <strong>{userName || userEmail}</strong> 的订阅计划
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>订阅计划</Label>
              <Select value={selectedPlan} onValueChange={setSelectedPlan}>
                <SelectTrigger>
                  <SelectValue placeholder="选择计划" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FREE">{getPlanName("FREE", "cn")}</SelectItem>
                  <SelectItem value="PRO">{getPlanName("PRO", "cn")}（个人）</SelectItem>
                  <SelectItem value="CUSTOM">{getPlanName("CUSTOM", "cn")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {selectedPlan !== "FREE" && (
              <div className="space-y-2">
                <Label>过期时间（可选）</Label>
                <Input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  min={new Date().toISOString().split("T")[0]}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleUpdatePlan} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              确认修改
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
