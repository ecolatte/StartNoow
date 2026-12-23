"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Snowflake, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { toast } from "sonner"

interface FreezeButtonProps {
  workspaceId: string
  isFrozen: boolean
}

export function FreezeButton({ workspaceId, isFrozen }: FreezeButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  const handleFreeze = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/freeze-workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          workspaceId, 
          action: isFrozen ? "unfreeze" : "freeze" 
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || "操作失败")
      }

      toast.success(isFrozen ? "团队已解冻" : "团队已冻结")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button 
          variant={isFrozen ? "outline" : "destructive"} 
          size="sm"
        >
          <Snowflake className="mr-2 h-4 w-4" />
          {isFrozen ? "解冻团队" : "冻结团队"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isFrozen ? "确认解冻该团队？" : "确认冻结该团队？"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isFrozen 
              ? "解冻后，该团队的所有成员将恢复正常访问权限。"
              : "冻结后，该团队的所有成员将无法访问系统。此操作会被记录在审计日志中。"
            }
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleFreeze} 
            disabled={loading}
            className={isFrozen ? "" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isFrozen ? "确认解冻" : "确认冻结"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
