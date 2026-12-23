import { prisma } from '@/lib/prisma'
import {
    assertWorkspaceAdminMembership,
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    RuntimeRouteError,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import {
    archiveSkillDefinition,
    archiveSkillVersion,
    getSkillDefinitionScope,
    getSkillVersionScope,
    SkillArchiveRequestSchema,
    SkillArchiveResponseSchema,
    type SkillRegistryScope,
} from '@/lib/ai/skills/registry'

export const runtime = 'nodejs'

async function assertGlobalSkillAdmin(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { systemRole: true },
    })

    if (user?.systemRole !== 'SUPER_ADMIN') {
        throw new RuntimeRouteError(403, '只有超级管理员可以管理内置 Skill')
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
        const payload = await parseJsonBody(request, SkillArchiveRequestSchema)
        const scope = payload.targetType === 'SKILL_DEFINITION'
            ? await getSkillDefinitionScope(payload.skillDefinitionId)
            : await getSkillVersionScope(payload.skillVersionId)

        await assertSkillMutationAllowed(userId, scope)
        const response = payload.targetType === 'SKILL_DEFINITION'
            ? await archiveSkillDefinition(payload.skillDefinitionId)
            : await archiveSkillVersion(payload.skillVersionId)

        return jsonResponse(SkillArchiveResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] archive skill failed')
    }
}
