"use client"

import * as React from "react"
import {
  getLocalizedPricingPlans,
  getPlanOverridesFromConfigs,
  type PlanLocale,
} from "@/lib/plans"

export function usePricingPlans(locale: PlanLocale) {
  const [plans, setPlans] = React.useState(() => getLocalizedPricingPlans(locale))

  React.useEffect(() => {
    let cancelled = false

    setPlans(getLocalizedPricingPlans(locale))

    const loadPlanConfigs = async () => {
      try {
        const response = await fetch(`/api/config?_t=${Date.now()}`, {
          cache: "no-store",
        })

        if (!response.ok) return

        const data = await response.json()
        const configs = data.configs || {}

        if (!cancelled) {
          setPlans(getLocalizedPricingPlans(locale, getPlanOverridesFromConfigs(configs)))
        }
      } catch {
        // Keep local defaults when public configs are unavailable.
      }
    }

    loadPlanConfigs()

    return () => {
      cancelled = true
    }
  }, [locale])

  return plans
}

