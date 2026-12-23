import {
    assertWorkspaceMembership,
    jsonResponse,
    parseJsonBody,
    parseSearchParams,
    requireSessionUserId,
    RuntimeRouteError,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import { prisma } from '@/lib/prisma'
import {
    importSkillPackage,
    listSkillDefinitions,
    SkillImportResponseSchema,
    SkillListQuerySchema,
    SkillListResponseSchema,
    SkillPackageImportRequestSchema,
} from '@/lib/ai/skills/registry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const query = parseSearchParams(request, SkillListQuerySchema)

        if (query.workspaceId) {
            await assertWorkspaceMembership(userId, query.workspaceId)
        }

        const response = await listSkillDefinitions({
            ...query,
            ownerUserId: userId,
            includeBuiltIn: true,
        })
        return jsonResponse(SkillListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] list skills failed')
    }
}

export async function POST(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, SkillPackageImportRequestSchema)

        if (payload.sourceType === 'BUILT_IN') {
            await assertGlobalSkillAdmin(userId)
        }

        const response = await importSkillPackage({
            ...payload,
            workspaceId: null,
            ownerUserId: payload.sourceType === 'BUILT_IN' ? null : userId,
            sourceType: payload.sourceType === 'BUILT_IN' ? 'BUILT_IN' : 'USER',
        }, userId)
        return jsonResponse(SkillImportResponseSchema, response, 201)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] import skill package failed')
    }
}

async function assertGlobalSkillAdmin(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { systemRole: true },
    })

    if (user?.systemRole !== 'SUPER_ADMIN') {
        throw new RuntimeRouteError(403, '只有超级管理员可以管理内置 Skill')
    }
}
