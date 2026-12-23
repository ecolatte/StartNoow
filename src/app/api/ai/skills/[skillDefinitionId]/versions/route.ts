import {
    RuntimeRouteError,
    assertWorkspaceMembership,
    jsonResponse,
    parseSearchParams,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import {
    getSkillDefinitionScope,
    listSkillVersions,
    SkillVersionListQuerySchema,
    SkillVersionListResponseSchema,
    type SkillRegistryScope,
} from '@/lib/ai/skills/registry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type SkillVersionsRouteContext = {
    params: {
        skillDefinitionId: string
    }
}

async function assertSkillReadAllowed(userId: string, scope: SkillRegistryScope) {
    if (scope.ownerUserId) {
        if (scope.ownerUserId !== userId) {
            throw new RuntimeRouteError(403, '只能查看自己的 Skill 版本')
        }
        return
    }

    if (scope.workspaceId) {
        await assertWorkspaceMembership(userId, scope.workspaceId)
    }
}

export async function GET(
    request: Request,
    { params }: SkillVersionsRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const scope = await getSkillDefinitionScope(params.skillDefinitionId)

        await assertSkillReadAllowed(userId, scope)
        const query = parseSearchParams(request, SkillVersionListQuerySchema)
        const response = await listSkillVersions(params.skillDefinitionId, query)

        return jsonResponse(SkillVersionListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] list skill versions failed')
    }
}
