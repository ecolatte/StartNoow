import { prisma } from '@/lib/prisma'
import {
    LocalAccessTokenRevokeResponseSchema,
    assertWorkspaceMembership,
    jsonResponse,
    requireSessionUserId,
    runtimeRouteErrorResponse,
    revokeLocalAccessToken,
    RuntimeRouteError,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function DELETE(
    _request: Request,
    { params }: { params: { tokenId: string } }
) {
    try {
        const userId = await requireSessionUserId()
        const token = await prisma.localAccessToken.findUnique({
            where: { id: params.tokenId },
            select: {
                id: true,
                workspaceId: true,
            },
        })

        if (!token) {
            throw new RuntimeRouteError(404, '未找到对应的本地访问令牌')
        }

        await assertWorkspaceMembership(userId, token.workspaceId)

        const response = await revokeLocalAccessToken(params.tokenId)
        return jsonResponse(LocalAccessTokenRevokeResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] revoke local access token failed')
    }
}
