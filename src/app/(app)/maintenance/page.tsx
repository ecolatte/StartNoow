"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Wrench, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function MaintenancePage() {
  const router = useRouter()
  const [checking, setChecking] = useState(false)

  const checkMaintenance = async () => {
    setChecking(true)
    try {
      const res = await fetch("/api/config")
      if (res.ok) {
        const data = await res.json()
        const maintenanceMode = data.configs?.["feature.maintenance_mode"] === "true"
        if (!maintenanceMode) {
          router.push("/dashboard")
        }
      }
    } catch {
      // 忽略错误
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    // 每 30 秒检查一次维护状态
    const interval = setInterval(checkMaintenance, 30000)
    return () => clearInterval(interval)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center space-y-6 max-w-md px-4">
        <div className="mx-auto w-20 h-20 rounded-full bg-orange-500/10 flex items-center justify-center">
          <Wrench className="h-10 w-10 text-orange-500" />
        </div>
        <h1 className="text-3xl font-bold">系统维护中</h1>
        <p className="text-muted-foreground">
          我们正在进行系统维护升级，请稍后再试。
          <br />
          给您带来的不便，敬请谅解。
        </p>
        <Button onClick={checkMaintenance} disabled={checking}>
          {checking ? (
            <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          检查状态
        </Button>
      </div>
    </div>
  )
}
