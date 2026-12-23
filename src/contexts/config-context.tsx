"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react"
import { markStartup, measureStartup } from "@/lib/startup-performance"

interface AppConfig {
  siteName: string
  supportEmail: string
  supportPhone: string
  tokenLimitFree: number
  tokenLimitPro: number
  tokenLimitTeam: number
  registrationOpen: boolean
  maintenanceMode: boolean
}

const defaultConfig: AppConfig = {
  siteName: "StartNoow",
  supportEmail: "",
  supportPhone: "",
  tokenLimitFree: 10000,
  tokenLimitPro: 1000000,
  tokenLimitTeam: 5000000,
  registrationOpen: true,
  maintenanceMode: false,
}

interface ConfigContextType {
  config: AppConfig
  loading: boolean
  error: boolean
  refresh: () => Promise<boolean>
}

const ConfigContext = createContext<ConfigContextType>({
  config: defaultConfig,
  loading: true,
  error: false,
  refresh: async () => false,
})

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(defaultConfig)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const fetchConfig = useCallback(async () => {
    markStartup('config:fetch:start')
    try {
      // 添加时间戳避免浏览器缓存
      const res = await fetch(`/api/config?_t=${Date.now()}`, {
        cache: "no-store",
      })

      if (!res.ok) {
        throw new Error(`Config request failed: ${res.status}`)
      }

      const data = await res.json()
      const configs = data.configs || {}

      setConfig({
        siteName: configs["general.site_name"] || "StartNoow",
        supportEmail: configs["general.support_email"] || "",
        supportPhone: configs["general.support_phone"] || "",
        tokenLimitFree: parseInt(configs["plan.free.token_limit"] || configs["ai.token_limit_free"]) || 10000,
        tokenLimitPro: parseInt(configs["plan.pro.token_limit"] || configs["ai.token_limit_pro"]) || 1000000,
        tokenLimitTeam: parseInt(configs["plan.team.token_limit"] || configs["ai.token_limit_team"]) || 5000000,
        registrationOpen: configs["registration.open"] !== "false",
        maintenanceMode: configs["feature.maintenance_mode"] === "true",
      })
      setError(false)
      return true
    } catch {
      // 使用默认配置
      setError(true)
      return false
    } finally {
      setLoading(false)
      markStartup('config:fetch:end')
      measureStartup('config:fetch', 'config:fetch:start', 'config:fetch:end')
    }
  }, [])

  useEffect(() => {
    void fetchConfig()
  }, [fetchConfig])

  const value = useMemo(() => ({
    config,
    loading,
    error,
    refresh: fetchConfig,
  }), [config, error, fetchConfig, loading])

  return (
    <ConfigContext.Provider value={value}>
      {children}
    </ConfigContext.Provider>
  )
}

export function useConfig() {
  return useContext(ConfigContext)
}

export function useSiteName() {
  const { config } = useConfig()
  return config.siteName
}

export function useTokenLimit(plan: string) {
  const { config } = useConfig()
  switch (plan) {
    case "PRO":
      return config.tokenLimitPro
    case "TEAM":
      return config.tokenLimitTeam
    case "CUSTOM":
      return Number.MAX_SAFE_INTEGER
    default:
      return config.tokenLimitFree
  }
}
