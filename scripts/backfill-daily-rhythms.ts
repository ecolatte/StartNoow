import fs from 'node:fs'
import path from 'node:path'

function ensureDatabaseUrl() {
    if (process.env.DATABASE_URL) return

    for (const filename of ['.env.local', '.env']) {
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

function addDays(date: Date, days: number) {
    const next = new Date(date)
    next.setUTCDate(next.getUTCDate() + days)
    return next
}

function parseDateArg(value: string | undefined, fallback?: Date) {
    if (!value) {
        if (!fallback) {
            throw new Error('date argument is required')
        }
        return fallback
    }

    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid date: ${value}`)
    }

    return parsed
}

async function main() {
    ensureDatabaseUrl()

    if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL is not configured')
    }

    const { prisma } = await import('../src/lib/prisma')
    const { backfillWorkspaceDailyRhythms } = await import('../src/lib/rhythm/daily-service')

    const workspaceArg = process.argv.find((arg) => arg.startsWith('--workspace='))
    const userArg = process.argv.find((arg) => arg.startsWith('--user='))
    const startArg = process.argv.find((arg) => arg.startsWith('--start='))
    const endArg = process.argv.find((arg) => arg.startsWith('--end='))
    const daysArg = process.argv.find((arg) => arg.startsWith('--days='))
    const modelVersionArg = process.argv.find((arg) => arg.startsWith('--model-version='))

    const endDate = parseDateArg(endArg?.split('=')[1], new Date())
    const days = daysArg ? Number.parseInt(daysArg.split('=')[1] ?? '', 10) : 35
    if (!Number.isFinite(days) || days <= 0) {
        throw new Error(`Invalid days value: ${daysArg?.split('=')[1] ?? ''}`)
    }

    const startDate = parseDateArg(
        startArg?.split('=')[1],
        addDays(endDate, -(days - 1)),
    )

    const workspaceId = workspaceArg?.split('=')[1]
    const userId = userArg?.split('=')[1]
    const modelVersion = modelVersionArg?.split('=')[1]
    const workspaces = workspaceId
        ? [{ id: workspaceId }]
        : await prisma.workspace.findMany({
            select: { id: true },
            orderBy: { createdAt: 'asc' },
        })

    const startedAt = Date.now()
    const results = []

    for (const workspace of workspaces) {
        const result = await backfillWorkspaceDailyRhythms({
            workspaceId: workspace.id,
            startDate,
            endDate,
            userIds: userId ? [userId] : undefined,
            modelVersion,
        })
        results.push(result)
    }

    console.log(JSON.stringify({
        workspaceId: workspaceId ?? null,
        userId: userId ?? null,
        modelVersion: modelVersion ?? null,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        workspaceCount: results.length,
        userCount: results.reduce((sum, result) => sum + result.userIds.length, 0),
        durationMs: Date.now() - startedAt,
        workspaces: results.map((result) => ({
            workspaceId: result.workspaceId,
            userCount: result.userIds.length,
            startDate: result.startDate.toISOString(),
            endDate: result.endDate.toISOString(),
        })),
    }, null, 2))
}

main().catch((error) => {
    console.error(error)
    process.exit(1)
})
