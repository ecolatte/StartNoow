"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Eye, X, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { scheduleAfterFirstPaint } from "@/lib/startup-performance"

interface ImpersonateState {
  impersonating: boolean
  targetUser?: {
    id: string
    name: string | null
    email: string
    plan: string
  }
}

export function ImpersonateBanner() {
  const router = useRouter()
  const [state, setState] = useState<ImpersonateState>({ impersonating: false })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    return scheduleAfterFirstPaint(checkImpersonateStatus, { delayMs: 1500, timeoutMs: 5000 })
  }, [])

  const checkImpersonateStatus = async () => {
    try {
      const res = await fetch("/api/admin/login-as")
      if (res.ok) {
        const data = await res.json()
        setState(data)
      }
    } catch {
      // 忽略错误
    }
  }

  const handleExit = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/login-as", { method: "DELETE" })
      if (res.ok) {
        setState({ impersonating: false })
        toast.success("已退出模拟模式")
        router.push("/admin/users")
        router.refresh()
      }
    } catch {
      toast.error("退出失败")
    } finally {
      setLoading(false)
    }
  }

  const handleBackToAdmin = () => {
    router.push("/admin/users")
  }

  if (!state.impersonating || !state.targetUser) {
    return null
  }

  return (
    <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-lg">
      <div className="container mx-auto px-4 py-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Eye className="h-5 w-5" />
          <span className="font-medium">
            上帝视角模式：正在以 <strong>{state.targetUser.name || state.targetUser.email}</strong> 的身份查看
          </span>
          <span className="text-amber-100 text-sm">
            ({state.targetUser.email} · {state.targetUser.plan})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleBackToAdmin}
            className="text-white hover:bg-white/20"
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            返回后台
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExit}
            disabled={loading}
            className="text-white hover:bg-white/20"
          >
            <X className="mr-1 h-4 w-4" />
            退出模拟
          </Button>
        </div>
      </div>
    </div>
  )
}
