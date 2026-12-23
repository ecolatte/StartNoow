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

async function main() {
    ensureDatabaseUrl()

    if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL is not configured')
    }

    const { backfillAllWorkspacesRhythms, backfillWorkspaceRhythms } = await import('../src/app/actions/rhythm')

    const workspaceArg = process.argv.find((arg) => arg.startsWith('--workspace='))
    const workspaceId = workspaceArg?.split('=')[1]

    const startedAt = Date.now()
    const results = workspaceId
        ? await backfillWorkspaceRhythms(workspaceId)
        : await backfillAllWorkspacesRhythms()

    const cycleCount = results.length
    const workspaceIds = [...new Set(results.map((result) => result.workspaceId))]
    const anomalyCount = results.reduce((sum, result) => sum + result.anomalies.length, 0)

    console.log(JSON.stringify({
        workspaceId: workspaceId ?? null,
        workspaceCount: workspaceIds.length,
        cycleCount,
        anomalyCount,
        durationMs: Date.now() - startedAt,
        cycles: results.map((result) => ({
            cycleId: result.cycleId,
            workspaceId: result.workspaceId,
            taskCount: result.taskCount,
            userRhythmCount: result.userRhythmCount,
            projectRhythmCount: result.projectRhythmCount,
            workspaceScore: result.workspaceScore,
            anomalyCount: result.anomalies.length,
        })),
    }, null, 2))
}

main().catch((error) => {
    console.error(error)
    process.exit(1)
})
