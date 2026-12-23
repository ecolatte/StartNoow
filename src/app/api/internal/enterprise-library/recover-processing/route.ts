import { NextRequest, NextResponse } from 'next/server'
import { recoverEnterpriseLibraryProcessingJobs } from '@/lib/enterprise-library/service'

function parsePositiveInt(searchParams: URLSearchParams, key: string): number | undefined {
  const raw = searchParams.get(key)
  if (!raw) return undefined

  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`Invalid ${key}: ${raw}`)
  }
  return parsed
}

function parseBoolean(searchParams: URLSearchParams, key: string): boolean {
  const raw = searchParams.get(key)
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

async function handleRecover(request: NextRequest) {
  const auth = isRequestAuthorized(request)
  if (!auth.authorized) {
    const status = auth.reason?.includes('required') ? 500 : 401
    return NextResponse.json({ success: false, error: auth.reason }, { status })
  }

  const searchParams = new URL(request.url).searchParams
  let limit: number | undefined
  let staleAfterMinutes: number | undefined

  try {
    limit = parsePositiveInt(searchParams, 'limit')
    staleAfterMinutes = parsePositiveInt(searchParams, 'staleAfterMinutes')
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Invalid query parameters',
      },
      { status: 400 }
    )
  }

  try {
    const result = await recoverEnterpriseLibraryProcessingJobs({
      limit,
      staleAfterMinutes,
      dryRun: parseBoolean(searchParams, 'dryRun'),
      waitForCompletion: parseBoolean(searchParams, 'waitForCompletion'),
    })

    return NextResponse.json({
      success: true,
      result,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Enterprise Library recovery failed',
      },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  return handleRecover(request)
}

export async function POST(request: NextRequest) {
  return handleRecover(request)
}
