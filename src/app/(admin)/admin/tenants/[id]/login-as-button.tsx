"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { UserCog, Loader2 } from "lucide-react"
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

interface LoginAsButtonProps {
  workspaceId: string
  ownerId: string
  ownerName: string
}

export function LoginAsButton({ workspaceId, ownerId, ownerName }: LoginAsButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  const handleLoginAs = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/login-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, targetUserId: ownerId }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || "登录失败")
      }

      toast.success(`已切换到 ${ownerName} 的视角`)
      // 跳转到前台 dashboard
      router.push("/dashboard")
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "登录失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserCog className="mr-2 h-4 w-4" />
          上帝视角登录
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认以该用户身份登录？</AlertDialogTitle>
          <AlertDialogDescription>
            你将以 <strong>{ownerName}</strong> 的身份登录前台系统。
            此操作会被记录在审计日志中。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={handleLoginAs} disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            确认登录
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
