import {
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    RuntimeRouteError,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import { prisma } from '@/lib/prisma'
import {
    backfillBuiltInSkillPackages,
    BuiltInSkillBackfillRequestSchema,
    BuiltInSkillBackfillResponseSchema,
} from '@/lib/ai/skills/registry'

export const runtime = 'nodejs'

async function assertGlobalSkillAdmin(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { systemRole: true },
    })

    if (user?.systemRole !== 'SUPER_ADMIN') {
        throw new RuntimeRouteError(403, '只有超级管理员可以回填内置 Skill')
    }
}

export async function POST(request: Request) {
    try {
        const userId = await requireSessionUserId()
        await assertGlobalSkillAdmin(userId)
        const payload = await parseJsonBody(request, BuiltInSkillBackfillRequestSchema)
        const response = await backfillBuiltInSkillPackages(payload)

        return jsonResponse(BuiltInSkillBackfillResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] backfill built-in skills failed')
    }
}
