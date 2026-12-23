import 'server-only'

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { HeroTeamLogo, HeroTeamLogoSnapshot } from '@/lib/marketing/hero-team-logo-types'

const SNAPSHOT_CONFIG_KEY = 'marketing.hero.team_logos_snapshot'
const SNAPSHOT_CONFIG_CATEGORY = 'marketing'
const SNAPSHOT_CONFIG_DESCRIPTION = 'Homepage hero team logos snapshot. Auto refreshed daily at 02:00 Asia/Shanghai.'
const SNAPSHOT_TIMEZONE = 'Asia/Shanghai'
const DEFAULT_LIMIT = 5

function isBuildTimeConfigFallback() {
  return process.env.NEXT_PHASE === 'phase-production-build' || process.env.npm_lifecycle_event === 'build'
}

function shouldLogSnapshotError(error: unknown) {
  if (!isBuildTimeConfigFallback()) {
    return true
  }

  return !(error instanceof Prisma.PrismaClientInitializationError)
}

type WorkspaceLogoRecord = {
  id: string
  name: string
  logo: string
  createdAt: Date
}

function formatDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = parts.find((item) => item.type === 'year')?.value ?? '1970'
  const month = parts.find((item) => item.type === 'month')?.value ?? '01'
  const day = parts.find((item) => item.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

function getHourInTimezone(date: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).format(date)

  const parsedHour = Number.parseInt(hour, 10)
  return Number.isFinite(parsedHour) ? parsedHour : 0
}

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0
  }
  return hash
}

function rotateArray<T>(items: T[], offset: number): T[] {
  if (items.length <= 1) return items
  const shift = ((offset % items.length) + items.length) % items.length
  if (shift === 0) return items
  return [...items.slice(shift), ...items.slice(0, shift)]
}

function equalIds(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false
  }
  return true
}

function normalizeWorkspaceRecords(
  records: Array<{ id: string; name: string; logo: string | null; createdAt: Date }>
): WorkspaceLogoRecord[] {
  return records
    .filter((record): record is { id: string; name: string; logo: string; createdAt: Date } => Boolean(record.logo))
    .map((record) => ({
      id: record.id,
      name: record.name,
      logo: record.logo,
      createdAt: record.createdAt,
    }))
}

function toHeroTeamLogos(records: WorkspaceLogoRecord[]): HeroTeamLogo[] {
  return records.map((record) => ({
    workspaceId: record.id,
    workspaceName: record.name,
    logoUrl: record.logo,
  }))
}

function isValidSnapshot(payload: unknown): payload is HeroTeamLogoSnapshot {
  if (!payload || typeof payload !== 'object') return false

  const snapshot = payload as Partial<HeroTeamLogoSnapshot>
  if (
    typeof snapshot.dateKey !== 'string' ||
    typeof snapshot.timezone !== 'string' ||
    typeof snapshot.strategy !== 'string' ||
    typeof snapshot.refreshedAt !== 'string' ||
    !Array.isArray(snapshot.workspaceIds) ||
    !Array.isArray(snapshot.logos)
  ) {
    return false
  }

  return snapshot.logos.every(
    (item) =>
      item &&
      typeof item.workspaceId === 'string' &&
      typeof item.workspaceName === 'string' &&
      typeof item.logoUrl === 'string'
  )
}

async function loadSnapshot(): Promise<HeroTeamLogoSnapshot | null> {
  let config: { value: string } | null = null
  try {
    config = await prisma.systemConfig.findUnique({
      where: { key: SNAPSHOT_CONFIG_KEY },
      select: { value: true },
    })
  } catch (error) {
    if (shouldLogSnapshotError(error)) {
      console.error('Failed to load hero team logos snapshot:', error)
    }
    return null
  }

  if (!config?.value) return null

  try {
    const parsed = JSON.parse(config.value)
    return isValidSnapshot(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function saveSnapshot(snapshot: HeroTeamLogoSnapshot): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { key: SNAPSHOT_CONFIG_KEY },
    create: {
      key: SNAPSHOT_CONFIG_KEY,
      value: JSON.stringify(snapshot),
      category: SNAPSHOT_CONFIG_CATEGORY,
      description: SNAPSHOT_CONFIG_DESCRIPTION,
      isPublic: false,
    },
    update: {
      value: JSON.stringify(snapshot),
      category: SNAPSHOT_CONFIG_CATEGORY,
      description: SNAPSHOT_CONFIG_DESCRIPTION,
    },
  })
}

async function fetchLogoWorkspaces(limit?: number): Promise<WorkspaceLogoRecord[]> {
  const records = await prisma.workspace.findMany({
    where: {
      wsStatus: 'ACTIVE',
      logo: { not: null },
      NOT: { logo: '' },
    },
    select: {
      id: true,
      name: true,
      logo: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })

  return normalizeWorkspaceRecords(records)
}

function pickDeterministicBatch(records: WorkspaceLogoRecord[], limit: number, dateKey: string): WorkspaceLogoRecord[] {
  if (records.length <= limit) return records
  const offset = hashString(`${dateKey}:${records.length}`) % records.length
  return rotateArray(records, offset).slice(0, limit)
}

function chooseFallbackBatch(
  allRecords: WorkspaceLogoRecord[],
  previousWorkspaceIds: string[],
  limit: number,
  dateKey: string
): WorkspaceLogoRecord[] {
  if (allRecords.length === 0) return []

  const previousIdSet = new Set(previousWorkspaceIds)
  const primaryPool = allRecords.filter((record) => !previousIdSet.has(record.id))

  let chosen = pickDeterministicBatch(primaryPool, limit, dateKey)
  if (chosen.length < limit) {
    const usedIds = new Set(chosen.map((item) => item.id))
    for (const record of allRecords) {
      if (usedIds.has(record.id)) continue
      chosen.push(record)
      usedIds.add(record.id)
      if (chosen.length >= limit) break
    }
  }

  const chosenIds = chosen.map((item) => item.id)
  if (equalIds(chosenIds, previousWorkspaceIds) && chosen.length > 1) {
    chosen = rotateArray(chosen, 1)
  }

  return chosen
}

export async function refreshHeroTeamLogoSnapshot(input?: {
  now?: Date
  limit?: number
  persist?: boolean
}): Promise<HeroTeamLogoSnapshot> {
  const now = input?.now ?? new Date()
  const limit = input?.limit ?? DEFAULT_LIMIT
  const persist = input?.persist ?? true
  const dateKey = formatDateKey(now, SNAPSHOT_TIMEZONE)

  const previous = await loadSnapshot()
  const latest = await fetchLogoWorkspaces(limit)
  const latestIds = latest.map((item) => item.id)

  let selected = latest
  let strategy: HeroTeamLogoSnapshot['strategy'] = 'latest'

  if (previous && equalIds(latestIds, previous.workspaceIds)) {
    const allRecords = await fetchLogoWorkspaces(5000)
    selected = chooseFallbackBatch(allRecords, previous.workspaceIds, limit, dateKey)
    strategy = 'fallback'
  }

  const logos = toHeroTeamLogos(selected)
  const snapshot: HeroTeamLogoSnapshot = {
    dateKey,
    timezone: SNAPSHOT_TIMEZONE,
    strategy,
    refreshedAt: now.toISOString(),
    workspaceIds: logos.map((item) => item.workspaceId),
    logos,
  }

  if (persist) {
    await saveSnapshot(snapshot)
  }
  return snapshot
}

export async function getHeroTeamLogos(input?: { now?: Date; limit?: number }): Promise<HeroTeamLogo[]> {
  const now = input?.now ?? new Date()
  const limit = input?.limit ?? DEFAULT_LIMIT
  const dateKey = formatDateKey(now, SNAPSHOT_TIMEZONE)
  const snapshot = await loadSnapshot()

  if (snapshot && snapshot.dateKey === dateKey && snapshot.logos.length > 0) {
    return snapshot.logos.slice(0, limit)
  }

  if (snapshot && getHourInTimezone(now, SNAPSHOT_TIMEZONE) < 2) {
    return snapshot.logos.slice(0, limit)
  }

  try {
    const refreshed = await refreshHeroTeamLogoSnapshot({ now, limit })
    return refreshed.logos.slice(0, limit)
  } catch {
    return snapshot?.logos.slice(0, limit) ?? []
  }
}
