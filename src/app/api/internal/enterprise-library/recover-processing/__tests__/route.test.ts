import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const recoverEnterpriseLibraryProcessingJobsMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/enterprise-library/service', () => ({
  recoverEnterpriseLibraryProcessingJobs: recoverEnterpriseLibraryProcessingJobsMock,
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

describe('internal enterprise-library processing recovery route', () => {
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

    const response = await GET(buildRequest('/api/internal/enterprise-library/recover-processing'))
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.success).toBe(false)
    expect(recoverEnterpriseLibraryProcessingJobsMock).not.toHaveBeenCalled()
  })

  it('returns 401 when authorization header does not match secret', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' })
    process.env.CRON_SECRET = 'secret_123'

    const response = await GET(buildRequest('/api/internal/enterprise-library/recover-processing'))
    const body = await response.json()

    expect(response.status).toBe(401)
    expect(body.success).toBe(false)
    expect(recoverEnterpriseLibraryProcessingJobsMock).not.toHaveBeenCalled()
  })

  it('calls recovery with parsed query params when authorized', async () => {
    recoverEnterpriseLibraryProcessingJobsMock.mockResolvedValue({
      dryRun: true,
      waitForCompletion: true,
      staleBefore: new Date('2026-05-11T00:00:00.000Z'),
      scanned: 2,
      queued: 0,
      completed: 0,
      failed: 0,
      sourceIds: ['source_1', 'source_2'],
      failures: [],
    })
    process.env.CRON_SECRET = 'secret_123'

    const response = await POST(
      buildRequest('/api/internal/enterprise-library/recover-processing?dryRun=true&waitForCompletion=true&limit=2&staleAfterMinutes=20', {
        method: 'POST',
        headers: {
          authorization: 'Bearer secret_123',
        },
      })
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(recoverEnterpriseLibraryProcessingJobsMock).toHaveBeenCalledWith({
      dryRun: true,
      waitForCompletion: true,
      limit: 2,
      staleAfterMinutes: 20,
    })
  })

  it('returns 400 when query param is invalid', async () => {
    process.env.CRON_SECRET = 'secret_123'

    const response = await GET(
      buildRequest('/api/internal/enterprise-library/recover-processing?limit=0', {
        headers: {
          authorization: 'Bearer secret_123',
        },
      })
    )
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.success).toBe(false)
    expect(recoverEnterpriseLibraryProcessingJobsMock).not.toHaveBeenCalled()
  })

  it('returns 500 when recovery execution fails', async () => {
    process.env.CRON_SECRET = 'secret_123'
    recoverEnterpriseLibraryProcessingJobsMock.mockRejectedValue(new Error('db unavailable'))

    const response = await GET(
      buildRequest('/api/internal/enterprise-library/recover-processing', {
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
