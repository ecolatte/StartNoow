import { backfillBuiltInSkillPackages } from '@/lib/ai/skills/registry'

async function main() {
    const skillIdsArg = process.argv.find(arg => arg.startsWith('--skills='))
    const publish = !process.argv.includes('--draft')
    const skillIds = skillIdsArg
        ? skillIdsArg.slice('--skills='.length).split(',').map(value => value.trim()).filter(Boolean)
        : undefined

    const result = await backfillBuiltInSkillPackages({
        skillIds,
        publish,
    })

    console.log(JSON.stringify({
        imported: result.imported,
        skipped: result.skipped,
        skills: result.items.map(item => ({
            slug: item.skill.slug,
            version: item.version.version,
            status: item.version.status,
            contentHash: item.version.contentHash,
        })),
    }, null, 2))
}

main().catch(error => {
    console.error(error)
    process.exit(1)
})
