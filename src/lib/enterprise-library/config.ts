import type { KnowledgeSourceType, SensitivityLevel } from '@prisma/client'

export const ENTERPRISE_LIBRARY_ALLOWED_EXTS = [
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'png',
  'jpg',
  'jpeg',
  'md',
  'txt',
] as const

export type EnterpriseLibraryFileExt = typeof ENTERPRISE_LIBRARY_ALLOWED_EXTS[number]

export const ENTERPRISE_LIBRARY_LIMITS = {
  allowedExts: ENTERPRISE_LIBRARY_ALLOWED_EXTS,
  maxFileSizeByExt: {
    pdf: 50 * 1024 * 1024,
    docx: 50 * 1024 * 1024,
    pptx: 50 * 1024 * 1024,
    xlsx: 30 * 1024 * 1024,
    png: 20 * 1024 * 1024,
    jpg: 20 * 1024 * 1024,
    jpeg: 20 * 1024 * 1024,
    md: 5 * 1024 * 1024,
    txt: 5 * 1024 * 1024,
  } satisfies Record<EnterpriseLibraryFileExt, number>,
  chunkSize: 1200,
  chunkOverlap: 150,
  maxExtractedTextLength: 300_000,
  maxSummaryInputLength: 18_000,
}

export const KNOWLEDGE_SOURCE_TYPE_LABELS: Record<KnowledgeSourceType, string> = {
  COMPANY_INTRO: '企业介绍',
  PRODUCT_INFO: '产品资料',
  SERVICE_INFO: '服务资料',
  CONTRACT_TEMPLATE: '合同模板',
  POLICY: '制度规范',
  FAQ: 'FAQ',
  CASE_STUDY: '案例资料',
  SALES_MATERIAL: '销售资料',
  BRAND_ASSET: '品牌资料',
  PROJECT_DOCUMENT: '项目资料',
  FINANCIAL_DOCUMENT: '财务资料',
  LEGAL_DOCUMENT: '法务资料',
  OPERATION_MANUAL: '运营手册',
  CUSTOM: '自定义',
}

export const KNOWLEDGE_SOURCE_TYPES: Array<{
  value: KnowledgeSourceType
  label: string
}> = Object.entries(KNOWLEDGE_SOURCE_TYPE_LABELS).map(([value, label]) => ({
  value: value as KnowledgeSourceType,
  label,
}))

export const SENSITIVITY_LEVEL_LABELS: Record<SensitivityLevel, string> = {
  PUBLIC: '公开',
  INTERNAL: '内部',
  CONFIDENTIAL: '机密',
  RESTRICTED: '高度敏感',
}

export const SENSITIVITY_LEVELS: Array<{
  value: SensitivityLevel
  label: string
  description: string
}> = [
  { value: 'PUBLIC', label: '公开', description: '可公开传播，可手动允许对外回复' },
  { value: 'INTERNAL', label: '内部', description: '团队内部资料，默认不用于对外回复' },
  { value: 'CONFIDENTIAL', label: '机密', description: '仅授权人员管理，默认禁止对外回复' },
  { value: 'RESTRICTED', label: '高度敏感', description: '默认不进入 AI 上下文' },
]

export const ENTERPRISE_LIBRARY_AGENT_TYPES = [
  { value: 'project_manager', label: '项目经理' },
  { value: 'engineer', label: '工程师' },
  { value: 'legal_expert', label: '法务专家' },
  { value: 'customer_service', label: '客服' },
  { value: 'sales', label: '销售' },
  { value: 'customer_manager', label: '客户经理' },
  { value: 'front_desk', label: '前台' },
] as const

export const ENTERPRISE_LIBRARY_ACCEPT = ENTERPRISE_LIBRARY_ALLOWED_EXTS
  .map((ext) => `.${ext}`)
  .join(',')

export function normalizeFileExt(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase().trim()
  return ext || ''
}

export function isAllowedEnterpriseLibraryExt(ext: string): ext is EnterpriseLibraryFileExt {
  return (ENTERPRISE_LIBRARY_ALLOWED_EXTS as readonly string[]).includes(ext.toLowerCase())
}

export function getEnterpriseLibraryFileLimit(ext: string): number | null {
  const normalized = ext.toLowerCase()
  if (!isAllowedEnterpriseLibraryExt(normalized)) {
    return null
  }
  return ENTERPRISE_LIBRARY_LIMITS.maxFileSizeByExt[normalized]
}

export function getReadableFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function inferKnowledgeSourceTypeFromExt(ext: string): KnowledgeSourceType {
  if (ext === 'xlsx') return 'FINANCIAL_DOCUMENT'
  if (ext === 'pptx') return 'SALES_MATERIAL'
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') return 'BRAND_ASSET'
  return 'CUSTOM'
}

