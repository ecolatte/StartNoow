"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Crown, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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

interface PlanButtonProps {
  workspaceId: string
  workspaceName: string
  currentPlan: string
}

export function PlanButton({ workspaceId, workspaceName, currentPlan }: PlanButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState(currentPlan)
  const [expiresAt, setExpiresAt] = useState("")

  const handleUpdatePlan = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/update-workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          action: "updatePlan",
          data: {
            plan: selectedPlan,
            expiresAt: expiresAt || null,
          },
        }),
      })

      if (!res.ok) {
        const result = await res.json()
        throw new Error(result.error || "操作失败")
      }

      toast.success("订阅计划已更新")
      setOpen(false)
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Crown className="mr-2 h-4 w-4" />
          修改订阅
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>修改订阅计划</DialogTitle>
          <DialogDescription>
            修改团队 <strong>{workspaceName}</strong> 的订阅计划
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
                <SelectItem value="TEAM">{getPlanName("TEAM", "cn")}</SelectItem>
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
          <Button variant="outline" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button onClick={handleUpdatePlan} disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            确认修改
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
