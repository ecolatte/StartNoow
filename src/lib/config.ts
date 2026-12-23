import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

// 配置缓存（避免频繁查询数据库）
const configCache = new Map<string, { value: string; expiry: number }>()
const CACHE_TTL = 60 * 1000 // 1分钟缓存

function isBuildTimeConfigFallback() {
  return process.env.NEXT_PHASE === "phase-production-build" || process.env.npm_lifecycle_event === "build"
}

function shouldLogConfigError(error: unknown) {
  if (!isBuildTimeConfigFallback()) {
    return true
  }

  return !(error instanceof Prisma.PrismaClientInitializationError)
}

/**
 * 获取单个配置值
 */
export async function getConfig(key: string, defaultValue: string = ""): Promise<string> {
  // 检查缓存
  const cached = configCache.get(key)
  if (cached && cached.expiry > Date.now()) {
    return cached.value
  }

  try {
    const config = await prisma.systemConfig.findUnique({
      where: { key },
      select: { value: true },
    })

    const value = config?.value ?? defaultValue

    // 更新缓存
    configCache.set(key, { value, expiry: Date.now() + CACHE_TTL })

    return value
  } catch (error) {
    if (shouldLogConfigError(error)) {
      console.error(`获取配置 ${key} 失败:`, error)
    }
    return defaultValue
  }
}

/**
 * 获取布尔类型配置
 */
export async function getConfigBool(key: string, defaultValue: boolean = false): Promise<boolean> {
  const value = await getConfig(key, String(defaultValue))
  return value === "true" || value === "1"
}

/**
 * 获取数字类型配置
 */
export async function getConfigNumber(key: string, defaultValue: number = 0): Promise<number> {
  const value = await getConfig(key, String(defaultValue))
  const num = parseInt(value, 10)
  return isNaN(num) ? defaultValue : num
}

/**
 * 获取多个配置值
 */
export async function getConfigs(keys: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {}

  // 先从缓存获取
  const uncachedKeys: string[] = []
  for (const key of keys) {
    const cached = configCache.get(key)
    if (cached && cached.expiry > Date.now()) {
      result[key] = cached.value
    } else {
      uncachedKeys.push(key)
    }
  }

  // 查询未缓存的
  if (uncachedKeys.length > 0) {
    try {
      const configs = await prisma.systemConfig.findMany({
        where: { key: { in: uncachedKeys } },
        select: { key: true, value: true },
      })

      for (const config of configs) {
        result[config.key] = config.value
        configCache.set(config.key, { value: config.value, expiry: Date.now() + CACHE_TTL })
      }

      // 设置未找到的配置为空字符串
      for (const key of uncachedKeys) {
        if (!(key in result)) {
          result[key] = ""
          configCache.set(key, { value: "", expiry: Date.now() + CACHE_TTL })
        }
      }
    } catch (error) {
      if (shouldLogConfigError(error)) {
        console.error("获取配置失败:", error)
      }
    }
  }

  return result
}

/**
 * 获取公开配置（可在前端使用）
 */
export async function getPublicConfigs(): Promise<Record<string, string>> {
  try {
    const configs = await prisma.systemConfig.findMany({
      where: {
        OR: [
          { isPublic: true },
          { category: "plan" },
        ],
      },
      select: { key: true, value: true },
    })

    const result: Record<string, string> = {}
    for (const config of configs) {
      result[config.key] = config.value
    }
    return result
  } catch (error) {
    if (shouldLogConfigError(error)) {
      console.error("获取公开配置失败:", error)
    }
    return {}
  }
}

/**
 * 清除配置缓存
 */
export function clearConfigCache(key?: string) {
  if (key) {
    configCache.delete(key)
  } else {
    configCache.clear()
  }
}

// ============================================
// 常用配置快捷方法
// ============================================

/**
 * 获取 AI 相关配置
 */
export async function getAIConfig() {
  const defaultModel = await getConfig("ai.default_model", "gpt-4o-mini")

  // 优先读取套餐配置，兼容旧版 ai.token_limit_* 配置键
  const tokenLimitFree =
    (await getConfig("plan.free.token_limit")) ||
    (await getConfig("ai.token_limit_free", "10000"))
  const tokenLimitPro =
    (await getConfig("plan.pro.token_limit")) ||
    (await getConfig("ai.token_limit_pro", "1000000"))
  const tokenLimitTeam =
    (await getConfig("plan.team.token_limit")) ||
    (await getConfig("ai.token_limit_team", "5000000"))

  return {
    defaultModel,
    tokenLimitFree: parseInt(tokenLimitFree) || 10000,
    tokenLimitPro: parseInt(tokenLimitPro) || 1000000,
    tokenLimitTeam: parseInt(tokenLimitTeam) || 5000000,
  }
}

/**
 * 根据用户计划获取 Token 限额
 */
export async function getTokenLimitByPlan(plan: string): Promise<number> {
  const planKey = plan.toLowerCase()
  const tokenLimit =
    (await getConfig(`plan.${planKey}.token_limit`)) ||
    (await getConfig(`ai.token_limit_${planKey}`, "10000"))
  const limit = parseInt(tokenLimit)

  // -1 表示无限制
  if (limit < 0) {
    return Number.MAX_SAFE_INTEGER
  }

  return limit || 10000
}

/**
 * 获取注册相关配置
 */
export async function getRegistrationConfig() {
  const configs = await getConfigs([
    "registration.open",
    "registration.require_invite",
  ])

  return {
    isOpen: configs["registration.open"] === "true",
    requireInvite: configs["registration.require_invite"] === "true",
  }
}

/**
 * 获取功能开关配置
 */
export async function getFeatureConfig() {
  const configs = await getConfigs([
    "feature.maintenance_mode",
    "feature.new_feature_enabled",
  ])

  return {
    maintenanceMode: configs["feature.maintenance_mode"] === "true",
    newFeatureEnabled: configs["feature.new_feature_enabled"] === "true",
  }
}

/**
 * 获取通知配置
 */
export async function getNotificationConfig() {
  const configs = await getConfigs([
    "notification.email_enabled",
    "notification.sms_enabled",
  ])

  return {
    emailEnabled: configs["notification.email_enabled"] !== "false", // 默认开启
    smsEnabled: configs["notification.sms_enabled"] !== "false", // 默认开启
  }
}

/**
 * 获取通用配置
 */
export async function getGeneralConfig() {
  const configs = await getConfigs([
    "general.site_name",
    "general.support_email",
    "general.support_phone",
  ])

  return {
    siteName: configs["general.site_name"] || "StartNoow",
    supportEmail: configs["general.support_email"] || "",
    supportPhone: configs["general.support_phone"] || "",
  }
}

/**
 * 检查是否处于维护模式
 */
export async function isMaintenanceMode(): Promise<boolean> {
  return await getConfigBool("feature.maintenance_mode", false)
}

/**
 * 检查注册是否开放
 */
export async function isRegistrationOpen(): Promise<boolean> {
  return await getConfigBool("registration.open", true)
}
