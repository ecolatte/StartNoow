export type PlanCode = "FREE" | "PRO" | "TEAM" | "CUSTOM"
export type PlanLocale = "cn" | "en"

interface LocalizedPlanCopy {
  name: string
  description: string
  cta: string
}

interface PlanDefinition {
  code: PlanCode
  priceMonthly: number | null
  priceYearlyMonthlyEquivalent: number | null
  workspaceLimit: number
  memberLimit: number
  tokenLimit: number
  copy: Record<PlanLocale, LocalizedPlanCopy>
}

export interface PricingPlan {
  code: PlanCode
  name: string
  price: string
  priceAnnual: string
  period: string
  description: string
  features: string[]
  cta: string
}

export interface PlanConfigOverride {
  price?: number | null
  workspaceLimit?: number
  memberLimit?: number
  tokenLimit?: number
  features?: string[]
}

type PlanOverrideMap = Partial<Record<PlanCode, PlanConfigOverride>>

export const PLAN_ORDER: PlanCode[] = ["FREE", "PRO", "TEAM", "CUSTOM"]

const PLAN_DEFINITIONS: Record<PlanCode, PlanDefinition> = {
  FREE: {
    code: "FREE",
    priceMonthly: 0,
    priceYearlyMonthlyEquivalent: 0,
    workspaceLimit: 1,
    memberLimit: 1,
    tokenLimit: 10_000,
    copy: {
      cn: {
        name: "免费版",
        description: "适合个人先跑通工作流，低成本体验 StartNoow。",
        cta: "免费开始",
      },
      en: {
        name: "Free",
        description: "For individuals who want to validate a workflow before upgrading.",
        cta: "Start for Free",
      },
    },
  },
  PRO: {
    code: "PRO",
    priceMonthly: 199,
    priceYearlyMonthlyEquivalent: 155,
    workspaceLimit: 3,
    memberLimit: 1,
    tokenLimit: 1_000_000,
    copy: {
      cn: {
        name: "专业版",
        description: "适合超级个体、自由职业者和需要稳定 AI 产能的业务负责人。",
        cta: "立即升级",
      },
      en: {
        name: "Pro",
        description: "For solo operators and founders who need reliable AI throughput every month.",
        cta: "Upgrade Now",
      },
    },
  },
  TEAM: {
    code: "TEAM",
    priceMonthly: 399,
    priceYearlyMonthlyEquivalent: 311,
    workspaceLimit: 15,
    memberLimit: 5,
    tokenLimit: 5_000_000,
    copy: {
      cn: {
        name: "团队版",
        description: "适合需要协作、共享上下文和统一流程的成长型团队。",
        cta: "立即升级",
      },
      en: {
        name: "Team",
        description: "For growing teams that need shared context, collaboration, and higher limits.",
        cta: "Upgrade Now",
      },
    },
  },
  CUSTOM: {
    code: "CUSTOM",
    priceMonthly: null,
    priceYearlyMonthlyEquivalent: null,
    workspaceLimit: -1,
    memberLimit: -1,
    tokenLimit: -1,
    copy: {
      cn: {
        name: "定制版",
        description: "适合对部署、安全、额度和交付方式有定制要求的团队。",
        cta: "联系销售",
      },
      en: {
        name: "Custom",
        description: "For teams that need custom deployment, security, and service terms.",
        cta: "Contact Sales",
      },
    },
  },
}

function formatCount(value: number, unitCn: string, unitEn: string, locale: PlanLocale) {
  if (value < 0) {
    return locale === "cn" ? `不限${unitCn}` : `Unlimited ${unitEn}`
  }

  if (locale === "cn") {
    return `${value} 个${unitCn}`
  }

  return `${value} ${value === 1 ? unitEn.slice(0, -1) : unitEn}`
}

export function formatTokenLimit(value: number, locale: PlanLocale) {
  if (value < 0) {
    return locale === "cn" ? "不限 Token" : "Unlimited Tokens"
  }

  const formatted =
    value >= 1_000_000
      ? `${value / 1_000_000}M`
      : value >= 1_000
        ? `${value / 1_000}K`
        : String(value)

  return locale === "cn" ? `${formatted} Token/月` : `${formatted} Tokens/month`
}

function formatPrice(value: number | null, locale: PlanLocale) {
  if (value === null || value < 0) {
    return locale === "cn" ? "联系我们" : "Contact Us"
  }

  return `¥${value}`
}

function getDefaultFeatures(
  plan: PlanDefinition,
  locale: PlanLocale,
  override: PlanConfigOverride | undefined
) {
  if (override?.features?.length) {
    return override.features
  }

  const workspaceLimit = override?.workspaceLimit ?? plan.workspaceLimit
  const memberLimit = override?.memberLimit ?? plan.memberLimit
  const tokenLimit = override?.tokenLimit ?? plan.tokenLimit

  switch (plan.code) {
    case "FREE":
      return locale === "cn"
        ? [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          "基础 AI 助手",
          formatTokenLimit(tokenLimit, locale),
          "社区支持",
        ]
        : [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          "Essential AI assistance",
          formatTokenLimit(tokenLimit, locale),
          "Community support",
        ]
    case "PRO":
      return locale === "cn"
        ? [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          "进阶 AI 助手与自动化",
          formatTokenLimit(tokenLimit, locale),
          "优先支持",
        ]
        : [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          "Advanced AI automation",
          formatTokenLimit(tokenLimit, locale),
          "Priority support",
        ]
    case "TEAM":
      return locale === "cn"
        ? [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          formatCount(memberLimit, "成员", "Members", locale),
          formatTokenLimit(tokenLimit, locale),
          "团队协作与共享上下文",
        ]
        : [
          formatCount(workspaceLimit, "团队", "Teams", locale),
          formatCount(memberLimit, "成员", "Members", locale),
          formatTokenLimit(tokenLimit, locale),
          "Team collaboration and shared context",
        ]
    case "CUSTOM":
      return locale === "cn"
        ? [
          "专属部署",
          "SLA 保障",
          "不限成员与 Token",
          "专属成功经理",
        ]
        : [
          "Dedicated deployment",
          "SLA guarantees",
          "Unlimited members and tokens",
          "Dedicated success manager",
        ]
  }
}

export function getPlanName(code: string, locale: PlanLocale = "cn") {
  const normalized = code.toUpperCase() as PlanCode
  return PLAN_DEFINITIONS[normalized]?.copy[locale].name ?? code
}

export function getLocalizedPricingPlans(
  locale: PlanLocale,
  overrides: PlanOverrideMap = {}
) {
  return PLAN_ORDER.map((code) => {
    const plan = PLAN_DEFINITIONS[code]
    const override = overrides[code]
    const copy = plan.copy[locale]
    const price = override?.price ?? plan.priceMonthly
    const annualPrice =
      price === null || price < 0 ? plan.priceYearlyMonthlyEquivalent : Math.round(price * 0.78)

    return {
      code,
      name: copy.name,
      price: formatPrice(price, locale),
      priceAnnual: formatPrice(annualPrice, locale),
      period: price === null || price < 0 ? "" : locale === "cn" ? "/月" : "/mo",
      description: copy.description,
      features: getDefaultFeatures(plan, locale, override),
      cta: copy.cta,
    } satisfies PricingPlan
  })
}

function parseFeatureList(value: string | undefined) {
  if (!value) return undefined

  return value
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseNumber(value: string | undefined) {
  if (value === undefined || value === "") return undefined
  const parsed = Number(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

export function getPlanOverridesFromConfigs(configs: Record<string, string>): PlanOverrideMap {
  const overrides: PlanOverrideMap = {}

  for (const code of PLAN_ORDER) {
    const prefix = `plan.${code.toLowerCase()}.`
    const override: PlanConfigOverride = {
      price: parseNumber(configs[`${prefix}price`]),
      workspaceLimit: parseNumber(configs[`${prefix}workspace_limit`]),
      memberLimit: parseNumber(configs[`${prefix}member_limit`]),
      tokenLimit: parseNumber(configs[`${prefix}token_limit`]),
      features: parseFeatureList(configs[`${prefix}features`]),
    }

    if (
      override.price !== undefined ||
      override.workspaceLimit !== undefined ||
      override.memberLimit !== undefined ||
      override.tokenLimit !== undefined ||
      override.features !== undefined
    ) {
      overrides[code] = override
    }
  }

  return overrides
}

export function getAdminPlanDefaults() {
  const plans = getLocalizedPricingPlans("cn")

  return plans.map((plan) => {
    const definition = PLAN_DEFINITIONS[plan.code]

    return {
      code: plan.code,
      name: plan.name,
      price: definition.priceMonthly ?? -1,
      workspaceLimit: definition.workspaceLimit,
      memberLimit: definition.memberLimit,
      tokenLimit: definition.tokenLimit,
      features: plan.features.join(","),
    }
  })
}
