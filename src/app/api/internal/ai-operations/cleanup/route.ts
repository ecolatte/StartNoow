import { NextRequest, NextResponse } from 'next/server'
import { cleanupExpiredAiOperations } from '@/lib/ai/operations'

function parsePositiveInt(searchParams: URLSearchParams, key: string): number | undefined {
  const raw = searchParams.get(key)
  if (!raw) return undefined

  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`Invalid ${key}: ${raw}`)
  }
  return parsed
}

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

async function handleCleanup(request: NextRequest) {
  const auth = isRequestAuthorized(request)
  if (!auth.authorized) {
    const status = auth.reason?.includes('required') ? 500 : 401
    return NextResponse.json({ success: false, error: auth.reason }, { status })
  }

  const searchParams = new URL(request.url).searchParams
  let dryRun: boolean
  let appliedRetentionDays: number | undefined
  let undoneRetentionDays: number | undefined
  let failedRetentionDays: number | undefined

  try {
    dryRun = parseDryRun(searchParams)
    appliedRetentionDays = parsePositiveInt(searchParams, 'appliedRetentionDays')
    undoneRetentionDays = parsePositiveInt(searchParams, 'undoneRetentionDays')
    failedRetentionDays = parsePositiveInt(searchParams, 'failedRetentionDays')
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
    const result = await cleanupExpiredAiOperations({
      dryRun,
      appliedRetentionDays,
      undoneRetentionDays,
      failedRetentionDays,
    })

    return NextResponse.json({
      success: true,
      result,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Cleanup failed',
      },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  return handleCleanup(request)
}

export async function POST(request: NextRequest) {
  return handleCleanup(request)
}
