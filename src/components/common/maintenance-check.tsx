"use client"

import { useEffect, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { Terminal, Loader2, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useConfig } from "@/contexts/config-context"

export function MaintenanceCheck() {
  const router = useRouter()
  const pathname = usePathname()
  const { config, loading, error, refresh } = useConfig()
  const [isSystemError, setIsSystemError] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)

  const checkMaintenance = async () => {
    if (isRetrying) return
    setIsRetrying(true)
    try {
      const ok = await refresh()
      if (!ok) {
        throw new Error("System check failed")
      }
      setIsSystemError(false)
    } catch (error) {
      console.error("System startup check failed:", error)
      setIsSystemError(true)
    } finally {
      setIsRetrying(false)
    }
  }

  useEffect(() => {
    if (loading) return

    if (error) {
      setIsSystemError(true)
      return
    }

    setIsSystemError(false)

    // 如果处于维护模式且不在维护页面，则跳转
    if (config.maintenanceMode && pathname !== "/maintenance") {
      router.push("/maintenance")
    }
    // 如果不处于维护模式但在维护页面，则跳转到 dashboard
    if (!config.maintenanceMode && pathname === "/maintenance") {
      router.push("/dashboard")
    }
  }, [config.maintenanceMode, error, loading, pathname, router])

  if (isSystemError) {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background/80 backdrop-blur-md">
        <div className="flex flex-col items-center space-y-6 max-w-md p-8 rounded-2xl bg-card/50 border border-border/50 shadow-xl animate-in fade-in zoom-in duration-300">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full" />
            <div className="relative h-16 w-16 rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5 border border-primary/20 flex items-center justify-center shadow-inner">
              <Terminal className="h-8 w-8 text-primary animate-pulse" />
            </div>
          </div>

          <div className="space-y-2 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              系统启动中
            </h2>
            <p className="text-muted-foreground text-sm">
              StartNoow 正在调试中，请稍后重试......
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={checkMaintenance}
            disabled={isRetrying}
            className="min-w-[120px] transition-all hover:bg-primary hover:text-primary-foreground hover:border-primary"
          >
            {isRetrying ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                正在连接...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                重试连接
              </>
            )}
          </Button>
        </div>

        <div className="absolute bottom-8 text-center text-xs text-muted-foreground/50">
          <p>Error Code: SYSTEM_STARTUP_FAILURE</p>
        </div>
      </div>
    )
  }

  return null
}
