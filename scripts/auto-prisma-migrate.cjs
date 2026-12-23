const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}

  const env = {}
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex === -1) continue

    const key = trimmed.slice(0, separatorIndex).trim()
    const rawValue = trimmed.slice(separatorIndex + 1).trim()
    if (!key) continue

    env[key] = rawValue.replace(/^"|"$/g, '').replace(/^'|'$/g, '')
  }

  return env
}

function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) {
    return process.env.DATABASE_URL.trim()
  }

  const candidates = process.env.NODE_ENV === 'production'
    ? ['.env.production', '.env']
    : ['.env.local', '.env']

  for (const filename of candidates) {
    const env = readEnvFile(path.resolve(process.cwd(), filename))
    const databaseUrl = env.DATABASE_URL?.trim()
    if (databaseUrl) return databaseUrl
  }

  return undefined
}

function redactDatabaseUrl(databaseUrl) {
  try {
    const url = new URL(databaseUrl)
    if (url.password) url.password = '***'
    return url.toString()
  } catch {
    return databaseUrl.replace(/:\/\/([^:/@]+):([^@]+)@/, '://$1:***@')
  }
}

// 启动脚本早于 Next.js 加载环境文件，显式迁移开关也需要从文件读取。
const localEnv = process.env.NODE_ENV === 'production'
  ? { ...readEnvFile('.env'), ...readEnvFile('.env.production') }
  : { ...readEnvFile('.env'), ...readEnvFile('.env.local') }
const shouldSkip = (process.env.SKIP_AUTO_MIGRATE ?? localEnv.SKIP_AUTO_MIGRATE) === 'true'
  || (process.env.PRISMA_AUTO_MIGRATE ?? localEnv.PRISMA_AUTO_MIGRATE) === 'false'

if (shouldSkip && !process.argv.includes('--force')) {
  console.log('[auto-prisma-migrate] skipped by environment')
  process.exit(0)
}

const databaseUrl = resolveDatabaseUrl()

if (!databaseUrl) {
  console.warn('[auto-prisma-migrate] DATABASE_URL is not configured; skipping migrate deploy')
  process.exit(0)
}

console.log(`[auto-prisma-migrate] applying migrations to ${redactDatabaseUrl(databaseUrl)}`)

const result = spawnSync(
  process.execPath,
  ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
    stdio: 'inherit',
  },
)

if (result.error) {
  console.error('[auto-prisma-migrate] failed to run prisma migrate deploy')
  throw result.error
}

if (result.status !== 0) {
  console.error(`[auto-prisma-migrate] prisma migrate deploy exited with ${result.status ?? 'unknown status'}`)
  console.error('[auto-prisma-migrate] If this is a local development database with divergent migration history, reset or recreate the local database before retrying.')
  console.error('[auto-prisma-migrate] For production, do not reset; inspect _prisma_migrations and resolve the migration history deliberately.')
  process.exit(result.status ?? 1)
}

console.log('[auto-prisma-migrate] migrations are up to date')
