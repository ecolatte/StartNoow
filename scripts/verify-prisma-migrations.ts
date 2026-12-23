import crypto from 'node:crypto'
import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

const PRISMA_SCHEMA_PATH = path.resolve(process.cwd(), 'prisma/schema.prisma')
const PRISMA_CLI_PATH = path.resolve(process.cwd(), 'node_modules/prisma/build/index.js')
const EMPTY_MIGRATION_OUTPUT = '-- This is an empty migration.'
type EnvOverrides = Record<string, string | undefined>

function ensureDatabaseUrl() {
    if (process.env.DATABASE_URL) return

    for (const filename of ['.env.local', '.env', '.env.production']) {
        const filePath = path.resolve(process.cwd(), filename)
        if (!fs.existsSync(filePath)) continue

        const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)
        for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed || trimmed.startsWith('#')) continue

            const separatorIndex = trimmed.indexOf('=')
            if (separatorIndex === -1) continue

            const key = trimmed.slice(0, separatorIndex)
            const value = trimmed.slice(separatorIndex + 1).replace(/^"|"$/g, '')
            if (key === 'DATABASE_URL' && value) {
                process.env.DATABASE_URL = value
                return
            }
        }
    }
}

function requireEnv(name: string): string {
    const value = process.env[name]?.trim()
    if (!value) {
        throw new Error(`${name} is not configured`)
    }

    return value
}

function resolveAdminDatabaseUrl(databaseUrl: string): string {
    const explicitAdminUrl = process.env.MIGRATION_VERIFY_ADMIN_DATABASE_URL?.trim()
    if (explicitAdminUrl) return explicitAdminUrl

    const adminUrl = new URL(databaseUrl)
    adminUrl.pathname = '/postgres'
    return adminUrl.toString()
}

function buildDatabaseUrl(databaseUrl: string, databaseName: string): string {
    const targetUrl = new URL(databaseUrl)
    targetUrl.pathname = `/${databaseName}`
    return targetUrl.toString()
}

function quoteIdentifier(identifier: string): string {
    return `"${identifier.replace(/"/g, '""')}"`
}

async function withClient<T>(connectionString: string, handler: (client: Client) => Promise<T>) {
    const client = new Client({ connectionString })
    await client.connect()

    try {
        return await handler(client)
    } finally {
        await client.end()
    }
}

async function createDatabase(adminDatabaseUrl: string, databaseName: string) {
    await withClient(adminDatabaseUrl, async (client) => {
        await client.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`)
    })
}

async function dropDatabase(adminDatabaseUrl: string, databaseName: string) {
    await withClient(adminDatabaseUrl, async (client) => {
        await client.query(
            'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
            [databaseName],
        )
        await client.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)}`)
    })
}

function runPrismaCommand(
    args: string[],
    envOverrides: EnvOverrides = {},
): SpawnSyncReturns<string> {
    return spawnSync(process.execPath, [PRISMA_CLI_PATH, ...args], {
        cwd: process.cwd(),
        env: { ...process.env, ...envOverrides },
        encoding: 'utf8',
    })
}

function assertCommandSucceeded(label: string, result: SpawnSyncReturns<string>) {
    if (result.error) {
        throw result.error
    }

    if (result.status !== 0) {
        if (result.stdout) process.stdout.write(result.stdout)
        if (result.stderr) process.stderr.write(result.stderr)
        throw new Error(`${label} failed with exit code ${result.status ?? 'unknown'}`)
    }
}

function normalizeOutput(output: string): string {
    return output
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .join('\n')
        .trim()
}

function assertEmptyDiff(label: string, diffOutput: string) {
    const normalized = normalizeOutput(diffOutput)
    if (!normalized || normalized === EMPTY_MIGRATION_OUTPUT) {
        return
    }

    throw new Error(`${label} detected drift:\n${normalized}`)
}

function verifyMigrationsAgainstSchema(databaseUrl: string) {
    console.log(`[verify-prisma-migrations] Applying migrations to temporary database`)
    const migrateResult = runPrismaCommand(['migrate', 'deploy'], { DATABASE_URL: databaseUrl })
    assertCommandSucceeded('prisma migrate deploy', migrateResult)
    if (migrateResult.stdout) process.stdout.write(migrateResult.stdout)
    if (migrateResult.stderr) process.stderr.write(migrateResult.stderr)

    console.log(`[verify-prisma-migrations] Diffing migrated schema against prisma/schema.prisma`)
    const diffResult = runPrismaCommand(
        ['migrate', 'diff', '--from-url', databaseUrl, '--to-schema-datamodel', PRISMA_SCHEMA_PATH, '--script'],
        { DATABASE_URL: databaseUrl },
    )
    assertCommandSucceeded('prisma migrate diff (temporary database)', diffResult)
    assertEmptyDiff('Temporary database verification', diffResult.stdout)
}

function verifyLiveDatabase(databaseUrl: string) {
    console.log(`[verify-prisma-migrations] Diffing live database against prisma/schema.prisma`)
    const diffResult = runPrismaCommand(
        ['migrate', 'diff', '--from-url', databaseUrl, '--to-schema-datamodel', PRISMA_SCHEMA_PATH, '--script'],
        { DATABASE_URL: databaseUrl },
    )
    assertCommandSucceeded('prisma migrate diff (live database)', diffResult)
    assertEmptyDiff('Live database verification', diffResult.stdout)
}

async function main() {
    ensureDatabaseUrl()

    if (!fs.existsSync(PRISMA_SCHEMA_PATH)) {
        throw new Error(`Prisma schema not found: ${PRISMA_SCHEMA_PATH}`)
    }

    if (!fs.existsSync(PRISMA_CLI_PATH)) {
        throw new Error(`Prisma CLI not found: ${PRISMA_CLI_PATH}`)
    }

    const databaseUrl = requireEnv('DATABASE_URL')
    const adminDatabaseUrl = resolveAdminDatabaseUrl(databaseUrl)
    const checkLive = process.argv.includes('--check-live')
    const tempDatabaseName = `prisma_migrate_verify_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
    const tempDatabaseUrl = buildDatabaseUrl(databaseUrl, tempDatabaseName)

    console.log(`[verify-prisma-migrations] Using admin database: ${new URL(adminDatabaseUrl).pathname.slice(1) || 'postgres'}`)
    console.log(`[verify-prisma-migrations] Temporary database: ${tempDatabaseName}`)

    await createDatabase(adminDatabaseUrl, tempDatabaseName)

    try {
        verifyMigrationsAgainstSchema(tempDatabaseUrl)

        if (checkLive) {
            verifyLiveDatabase(databaseUrl)
        }
    } finally {
        await dropDatabase(adminDatabaseUrl, tempDatabaseName)
    }

    console.log('[verify-prisma-migrations] Verification passed')
}

main().catch((error) => {
    console.error('[verify-prisma-migrations] Verification failed')
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
})
