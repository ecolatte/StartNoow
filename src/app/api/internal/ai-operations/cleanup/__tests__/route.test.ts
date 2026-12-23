import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cleanupExpiredAiOperationsMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/ai/operations', () => ({
  cleanupExpiredAiOperations: cleanupExpiredAiOperationsMock,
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
  }) as any
}

describe('internal ai-operation cleanup route', () => {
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

    const response = await GET(buildRequest('/api/internal/ai-operations/cleanup'))
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.success).toBe(false)
    expect(cleanupExpiredAiOperationsMock).not.toHaveBeenCalled()
  })

  it('returns 401 when authorization header does not match secret', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' })
    process.env.CRON_SECRET = 'secret_123'

    const response = await GET(buildRequest('/api/internal/ai-operations/cleanup'))
    const body = await response.json()

    expect(response.status).toBe(401)
    expect(body.success).toBe(false)
    expect(cleanupExpiredAiOperationsMock).not.toHaveBeenCalled()
  })

  it('calls cleanup with parsed query params when authorized', async () => {
    cleanupExpiredAiOperationsMock.mockResolvedValue({
      dryRun: true,
      now: new Date('2026-03-08T00:00:00.000Z'),
      cutoffs: {
        applied: new Date('2026-02-22T00:00:00.000Z'),
        undone: new Date('2026-02-06T00:00:00.000Z'),
        failed: new Date('2026-02-06T00:00:00.000Z'),
      },
      deleted: {
        applied: 1,
        undone: 2,
        failed: 3,
        total: 6,
      },
    })
    process.env.CRON_SECRET = 'secret_123'

    const response = await POST(
      buildRequest(
        '/api/internal/ai-operations/cleanup?dryRun=true&appliedRetentionDays=14&undoneRetentionDays=30&failedRetentionDays=31',
        {
          method: 'POST',
          headers: {
            authorization: 'Bearer secret_123',
          },
        }
      )
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(cleanupExpiredAiOperationsMock).toHaveBeenCalledWith({
      dryRun: true,
      appliedRetentionDays: 14,
      undoneRetentionDays: 30,
      failedRetentionDays: 31,
    })
  })

  it('returns 400 when query param is invalid', async () => {
    process.env.CRON_SECRET = 'secret_123'

    const response = await GET(
      buildRequest('/api/internal/ai-operations/cleanup?appliedRetentionDays=0', {
        headers: {
          authorization: 'Bearer secret_123',
        },
      })
    )
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.success).toBe(false)
    expect(cleanupExpiredAiOperationsMock).not.toHaveBeenCalled()
  })

  it('returns 500 when cleanup execution fails', async () => {
    process.env.CRON_SECRET = 'secret_123'
    cleanupExpiredAiOperationsMock.mockRejectedValue(new Error('db unavailable'))

    const response = await GET(
      buildRequest('/api/internal/ai-operations/cleanup', {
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
