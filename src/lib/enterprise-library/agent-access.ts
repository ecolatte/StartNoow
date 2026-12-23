const ENTERPRISE_LIBRARY_AGENT_TYPE_ALIASES: Record<string, string[]> = {
  project_manager: [
    'project_manager',
    'project-manager',
    'projectmanager',
    'project',
    'project manager',
    'ai_pm',
    'aipm',
    '项目经理',
    '陆行舟',
    'sophia',
  ],
  engineer: [
    'engineer',
    'ai-rd-engineer',
    'airdengineer',
    'ai_rd_engineer',
    'tech-architect',
    'techarchitect',
    '研发工程师',
    'ai研发工程师',
    '技术架构师',
    '沈砚之',
    'david',
  ],
  legal_expert: [
    'legal_expert',
    'legal-advisor',
    'legaladvisor',
    'legal',
    'ai_legal',
    'ailegal',
    '法务顾问',
    '法务总监',
    '法务专家',
    '顾书言',
    'michael',
  ],
  finance: [
    'finance',
    'finance-analyst',
    'financeanalyst',
    'ai_finance',
    'aifinance',
    '财务',
    '财务分析师',
    '财务总监',
    '财务专家',
    '唐予衡',
    'alex',
  ],
  customer_service: [
    'customer_service',
    'customer-service',
    'customerservice',
    'service',
    '客服',
    '客户服务',
    '客户支持',
  ],
  sales: [
    'sales',
    '销售',
    '销售顾问',
    'sales-representative',
    'salesrepresentative',
  ],
  customer_manager: [
    'customer_manager',
    'customer-manager',
    'customermanager',
    '客户经理',
    '客户成功',
  ],
  front_desk: [
    'front_desk',
    'front-desk',
    'frontdesk',
    '前台',
    '接待',
  ],
}

function normalizeToken(value: string | null | undefined): string | null {
  if (!value) return null
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
  return normalized.length > 0 ? normalized : null
}

export function normalizeEnterpriseLibraryAgentType(value: string | null | undefined): string | null {
  const token = normalizeToken(value)
  if (!token) return null

  for (const [canonical, aliases] of Object.entries(ENTERPRISE_LIBRARY_AGENT_TYPE_ALIASES)) {
    if (aliases.some((alias) => normalizeToken(alias) === token)) {
      return canonical
    }
  }

  return null
}

export function normalizeEnterpriseLibraryAgentTypes(values?: string[]): string[] {
  return Array.from(new Set(
    (values ?? [])
      .map((value) => normalizeEnterpriseLibraryAgentType(value))
      .filter((value): value is string => Boolean(value))
  ))
}

export function resolveEnterpriseLibraryAgentType(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const normalized = normalizeEnterpriseLibraryAgentType(value)
    if (normalized) {
      return normalized
    }
  }

  return null
}

export function canAgentAccessEnterpriseLibrarySource(input: {
  agentType: string
  sensitivityLevel: string
  allowedAgentTypes: string[]
  deniedAgentTypes: string[]
  usageContext?: 'internal' | 'external_response'
  canUseForExternalResponse?: boolean
  requireHumanApproval?: boolean
}): boolean {
  const agentType = normalizeEnterpriseLibraryAgentType(input.agentType)
  if (!agentType) return false
  if (input.sensitivityLevel === 'RESTRICTED') return false

  if (input.usageContext === 'external_response') {
    if (!input.canUseForExternalResponse || input.requireHumanApproval) {
      return false
    }
  }

  const allowedAgentTypes = normalizeEnterpriseLibraryAgentTypes(input.allowedAgentTypes)
  const deniedAgentTypes = normalizeEnterpriseLibraryAgentTypes(input.deniedAgentTypes)

  if (deniedAgentTypes.includes(agentType)) {
    return false
  }

  return allowedAgentTypes.includes(agentType)
}
