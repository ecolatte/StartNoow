import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { getToken } = vi.hoisted(() => ({ getToken: vi.fn() }))
vi.mock('next-auth/jwt', () => ({ getToken }))
import { middleware } from '../middleware'

describe('认证跳转保留访问主机', () => {
  beforeEach(() => getToken.mockReset())

  for (const host of ['127.0.0.1:3010', 'localhost:3010', '[::1]:3010', 'startnoow.example.com']) {
    it(`未登录时保留 ${host}`, async () => {
      getToken.mockResolvedValue(null)
      const request = new NextRequest(`http://${host}/dashboard`, { headers: { host } })
      const response = await middleware(request)
      expect(response.headers.get('location')).toBe(`http://${host}/login?callbackUrl=%2Fdashboard`)
    })
  }

  it('首次登录后的引导保持同一主机', async () => {
    getToken.mockResolvedValue({ onboardingCompleted: false })
    const response = await middleware(new NextRequest('http://127.0.0.1:3010/dashboard', {
      headers: { host: '127.0.0.1:3010' },
    }))
    expect(response.headers.get('location')).toBe('http://127.0.0.1:3010/onboarding')
  })

  it('已完成引导后回到同一主机的工作台', async () => {
    getToken.mockResolvedValue({ onboardingCompleted: true })
    const response = await middleware(new NextRequest('http://127.0.0.1:3010/onboarding', {
      headers: { host: '127.0.0.1:3010' },
    }))
    expect(response.headers.get('location')).toBe('http://127.0.0.1:3010/dashboard')
  })
})
