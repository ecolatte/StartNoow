import {
    assertWorkspaceAdminMembership,
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    RuntimeRouteError,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import { prisma } from '@/lib/prisma'
import {
    getSkillVersionScope,
    type SkillRegistryScope,
    publishSkillVersion,
    SkillImportResponseSchema,
    SkillPublishRequestSchema,
} from '@/lib/ai/skills/registry'

export const runtime = 'nodejs'

async function assertGlobalSkillAdmin(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { systemRole: true },
    })

    if (user?.systemRole !== 'SUPER_ADMIN') {
        throw new RuntimeRouteError(403, '只有超级管理员可以发布内置 Skill')
    }
}

async function assertSkillMutationAllowed(userId: string, scope: SkillRegistryScope) {
    if (scope.ownerUserId) {
        if (scope.ownerUserId !== userId) {
            throw new RuntimeRouteError(403, '只能管理自己的 Skill')
        }
        return
    }

    if (scope.workspaceId) {
        await assertWorkspaceAdminMembership(userId, scope.workspaceId)
        return
    }

    await assertGlobalSkillAdmin(userId)
}

export async function POST(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, SkillPublishRequestSchema)
        const scope = await getSkillVersionScope(payload.versionId)

        await assertSkillMutationAllowed(userId, scope)
        const response = await publishSkillVersion(payload.versionId)

        return jsonResponse(SkillImportResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] publish skill version failed')
    }
}
