import { NextRequest, NextResponse } from 'next/server'

import { refreshHeroTeamLogoSnapshot } from '@/lib/marketing/hero-team-logos'

function parseDryRun(searchParams: URLSearchParams): boolean {
  const raw = searchParams.get('dryRun')
  if (!raw) return false
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase())
}

function isRequestAuthorized(request: NextRequest): { authorized: boolean; reason?: string } {
  const cronSecret = process.env.CRON_SECRET || process.env.INTERNAL_CRON_SECRET

  if (!cronSecret) {
    if (process.env.NODE_ENV === 'production') {
      return {
        authorized: false,
        reason: 'CRON_SECRET or INTERNAL_CRON_SECRET is required in production.',
      }
    }
    return { authorized: true }
  }

  const authHeader = request.headers.get('authorization')
  if (authHeader === `Bearer ${cronSecret}`) {
    return { authorized: true }
  }

  return { authorized: false, reason: 'Unauthorized' }
}

async function handleRefresh(request: NextRequest) {
  const auth = isRequestAuthorized(request)
  if (!auth.authorized) {
    const status = auth.reason?.includes('required') ? 500 : 401
    return NextResponse.json({ success: false, error: auth.reason }, { status })
  }

  const searchParams = new URL(request.url).searchParams
  const dryRun = parseDryRun(searchParams)

  try {
    const snapshot = await refreshHeroTeamLogoSnapshot({ persist: !dryRun })
    return NextResponse.json({
      success: true,
      dryRun,
      snapshot,
      persisted: !dryRun,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to refresh hero team logos',
      },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  return handleRefresh(request)
}

export async function POST(request: NextRequest) {
  return handleRefresh(request)
}
