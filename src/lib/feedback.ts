export const FEEDBACK_CATEGORIES = [
  { value: "GENERAL", label: "一般反馈" },
  { value: "BUG", label: "问题反馈" },
  { value: "FEATURE", label: "功能建议" },
  { value: "UX", label: "体验优化" },
  { value: "OTHER", label: "其他" },
] as const

export const FEEDBACK_STATUSES = [
  { value: "NEW", label: "待处理" },
  { value: "PROCESSING", label: "处理中" },
  { value: "RESOLVED", label: "已解决" },
  { value: "CLOSED", label: "已关闭" },
] as const

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["value"]
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]["value"]

const FEEDBACK_CATEGORY_SET = new Set<FeedbackCategory>(
  FEEDBACK_CATEGORIES.map((item) => item.value)
)

const FEEDBACK_STATUS_SET = new Set<FeedbackStatus>(
  FEEDBACK_STATUSES.map((item) => item.value)
)

export function isFeedbackCategory(value: string): value is FeedbackCategory {
  return FEEDBACK_CATEGORY_SET.has(value as FeedbackCategory)
}

export function isFeedbackStatus(value: string): value is FeedbackStatus {
  return FEEDBACK_STATUS_SET.has(value as FeedbackStatus)
}

export function getFeedbackCategoryLabel(category: string) {
  return FEEDBACK_CATEGORIES.find((item) => item.value === category)?.label ?? category
}

export function getFeedbackStatusLabel(status: string) {
  return FEEDBACK_STATUSES.find((item) => item.value === status)?.label ?? status
}
