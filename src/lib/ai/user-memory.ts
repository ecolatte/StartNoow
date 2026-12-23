import { prisma } from '@/lib/prisma'
import { updateUserAIProfile } from './intelligence/persistence'
import type { UserProfile } from './intelligence/types'

export const USER_MEMORY_CATEGORIES = {
  STYLE: 'style',
  PREFERENCE: 'preference',
  FACT: 'fact',
  GENERAL: 'general',
} as const

export const USER_MEMORY_KEYS = {
  COMMUNICATION_STYLE: 'communication_style',
  ROLE: 'role',
  INDUSTRY: 'industry',
  TECH_STACK: 'tech_stack',
  LANGUAGE: 'language',
  FORMAT_PREFERENCE: 'format_preference',
  AVOID_PATTERNS: 'avoid_patterns',
  WORKING_HOURS: 'working_hours',
  TIMEZONE: 'timezone',
} as const

export type UserMemoryCategory = typeof USER_MEMORY_CATEGORIES[keyof typeof USER_MEMORY_CATEGORIES]
export type UserMemoryKey = typeof USER_MEMORY_KEYS[keyof typeof USER_MEMORY_KEYS] | string

export interface UserMemoryItem {
  key: string
  value: string
  category: string
  updatedAt: Date
}

export interface UserMemoryWriteInput {
  userId: string
  key: UserMemoryKey
  value: string
  category?: UserMemoryCategory
  source?: 'explicit_user' | 'settings' | 'tool'
}

function normalizeMemoryKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function normalizeMemoryValue(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 2000)
}

function normalizeCategory(category?: string): UserMemoryCategory {
  if (
    category === USER_MEMORY_CATEGORIES.STYLE ||
    category === USER_MEMORY_CATEGORIES.PREFERENCE ||
    category === USER_MEMORY_CATEGORIES.FACT ||
    category === USER_MEMORY_CATEGORIES.GENERAL
  ) {
    return category
  }

  return USER_MEMORY_CATEGORIES.GENERAL
}

function normalizeCommunicationStyle(value: string): UserProfile['explicit']['communicationStyle'] | undefined {
  const normalized = value.trim().toLowerCase()

  if (['concise', 'brief', 'short', '简洁', '简单'].includes(normalized)) {
    return 'concise'
  }

  if (['detailed', 'detail', 'verbose', '详细'].includes(normalized)) {
    return 'detailed'
  }

  if (['structured', 'structure', '结构化', '条理'].includes(normalized)) {
    return 'structured'
  }

  return undefined
}

function parseWorkingHours(value: string): { start?: string; end?: string } {
  const matches = value.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)
  if (!matches || matches.length < 2) {
    return {}
  }

  return {
    start: matches[0],
    end: matches[1],
  }
}

async function syncUserProfileFromMemory(input: {
  userId: string
  key: string
  value: string
}): Promise<void> {
  const { userId, key, value } = input

  if (key === USER_MEMORY_KEYS.COMMUNICATION_STYLE) {
    const communicationStyle = normalizeCommunicationStyle(value)
    if (communicationStyle) {
      await updateUserAIProfile(userId, { communicationStyle })
    }
    return
  }

  if (key === USER_MEMORY_KEYS.ROLE) {
    await updateUserAIProfile(userId, { role: value })
    return
  }

  if (key === USER_MEMORY_KEYS.INDUSTRY) {
    await updateUserAIProfile(userId, { industry: value })
    return
  }

  if (key === USER_MEMORY_KEYS.TIMEZONE) {
    await updateUserAIProfile(userId, { timezone: value })
    return
  }

  if (key === USER_MEMORY_KEYS.WORKING_HOURS) {
    const hours = parseWorkingHours(value)
    if (hours.start || hours.end) {
      await updateUserAIProfile(userId, {
        workingHoursStart: hours.start,
        workingHoursEnd: hours.end,
      })
    }
  }
}

export async function upsertExplicitUserMemory(input: UserMemoryWriteInput): Promise<UserMemoryItem> {
  const key = normalizeMemoryKey(input.key)
  const value = normalizeMemoryValue(input.value)
  const category = normalizeCategory(input.category)

  if (!key) {
    throw new Error('记忆 key 不能为空')
  }

  if (!value) {
    throw new Error('记忆内容不能为空')
  }

  const preference = await prisma.userPreference.upsert({
    where: {
      userId_key: {
        userId: input.userId,
        key,
      },
    },
    update: {
      value,
      category,
      updatedAt: new Date(),
    },
    create: {
      userId: input.userId,
      key,
      value,
      category,
    },
  })

  await syncUserProfileFromMemory({
    userId: input.userId,
    key,
    value,
  })

  return {
    key: preference.key,
    value: preference.value,
    category: preference.category,
    updatedAt: preference.updatedAt,
  }
}

export async function listUserMemories(input: {
  userId: string
  category?: UserMemoryCategory | 'all'
}): Promise<UserMemoryItem[]> {
  const where: { userId: string; category?: string } = { userId: input.userId }
  if (input.category && input.category !== 'all') {
    where.category = input.category
  }

  const preferences = await prisma.userPreference.findMany({
    where,
    orderBy: [
      { category: 'asc' },
      { updatedAt: 'desc' },
    ],
  })

  return preferences.map((preference) => ({
    key: preference.key,
    value: preference.value,
    category: preference.category,
    updatedAt: preference.updatedAt,
  }))
}

export async function deleteUserMemory(input: {
  userId: string
  key: string
}): Promise<void> {
  const key = normalizeMemoryKey(input.key)
  if (!key) {
    throw new Error('记忆 key 不能为空')
  }

  await prisma.userPreference.delete({
    where: {
      userId_key: {
        userId: input.userId,
        key,
      },
    },
  })
}

export function formatUserMemoriesForPrompt(memories: UserMemoryItem[]): string {
  if (memories.length === 0) {
    return ''
  }

  const grouped: Record<string, Array<{ key: string; value: string }>> = {}
  for (const memory of memories) {
    const category = memory.category || USER_MEMORY_CATEGORIES.GENERAL
    if (!grouped[category]) {
      grouped[category] = []
    }
    grouped[category].push({ key: memory.key, value: memory.value })
  }

  const lines: string[] = [
    '',
    '## User Profile / Long-term Memories',
    '以下是当前用户明确保存的长期偏好和画像信息。只在相关时使用，不要基于这些信息编造新的事实：',
    '',
  ]

  const categoryLabels: Record<string, string> = {
    style: '### 沟通风格',
    preference: '### 偏好设置',
    fact: '### 用户信息',
    general: '### 其他记忆',
  }

  for (const [category, items] of Object.entries(grouped)) {
    lines.push(categoryLabels[category] || `### ${category}`)
    for (const item of items) {
      lines.push(`- **${item.key}**: ${item.value}`)
    }
    lines.push('')
  }

  lines.push('请根据以上用户画像调整回复风格；如果用户本次明确要求与记忆不同，以本次要求为准。')
  lines.push('')

  return lines.join('\n')
}

export async function getUserMemoryPrompt(userId: string): Promise<string> {
  const memories = await listUserMemories({ userId, category: 'all' })
  return formatUserMemoriesForPrompt(memories)
}
