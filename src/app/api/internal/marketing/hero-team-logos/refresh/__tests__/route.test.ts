import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const refreshHeroTeamLogoSnapshotMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/marketing/hero-team-logos', () => ({
  refreshHeroTeamLogoSnapshot: refreshHeroTeamLogoSnapshotMock,
}))

import { GET, POST } from '../route'

function buildRequest(
  path: string,
  init?: {
    method?: string
    headers?: HeadersInit
  }
) {
  return new Request(`http://localhost${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.headers,
  }) as unknown as NextRequest
}

describe('internal marketing hero-team-logos refresh route', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
    Object.assign(process.env, { NODE_ENV: 'test' })
    delete process.env.CRON_SECRET
    delete process.env.INTERNAL_CRON_SECRET
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('returns 500 in production when cron secret is missing', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' })

    const response = await GET(buildRequest('/api/internal/marketing/hero-team-logos/refresh'))
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.success).toBe(false)
    expect(refreshHeroTeamLogoSnapshotMock).not.toHaveBeenCalled()
  })

  it('returns 401 when authorization header does not match secret', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' })
    process.env.CRON_SECRET = 'secret_123'

    const response = await GET(buildRequest('/api/internal/marketing/hero-team-logos/refresh'))
    const body = await response.json()

    expect(response.status).toBe(401)
    expect(body.success).toBe(false)
    expect(refreshHeroTeamLogoSnapshotMock).not.toHaveBeenCalled()
  })

  it('calls refresh with persist false in dryRun mode', async () => {
    process.env.CRON_SECRET = 'secret_123'
    refreshHeroTeamLogoSnapshotMock.mockResolvedValue({
      dateKey: '2026-04-09',
      timezone: 'Asia/Shanghai',
      strategy: 'latest',
      refreshedAt: '2026-04-08T18:00:00.000Z',
      workspaceIds: [],
      logos: [],
    })

    const response = await POST(
      buildRequest('/api/internal/marketing/hero-team-logos/refresh?dryRun=true', {
        method: 'POST',
        headers: {
          authorization: 'Bearer secret_123',
        },
      })
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.dryRun).toBe(true)
    expect(body.persisted).toBe(false)
    expect(refreshHeroTeamLogoSnapshotMock).toHaveBeenCalledWith({ persist: false })
  })

  it('returns 500 when refresh execution fails', async () => {
    process.env.CRON_SECRET = 'secret_123'
    refreshHeroTeamLogoSnapshotMock.mockRejectedValue(new Error('db unavailable'))

    const response = await GET(
      buildRequest('/api/internal/marketing/hero-team-logos/refresh', {
        headers: {
          authorization: 'Bearer secret_123',
        },
      })
    )
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.success).toBe(false)
    expect(body.error).toContain('db unavailable')
  })
})
