import {
    ContextSearchRequestSchema,
    ContextSearchResponseSchema,
    jsonResponse,
    parseJsonBody,
    requireLocalAccessTokenClaims,
    requireSessionUserId,
    runtimeRouteErrorResponse,
    searchWorkspaceContextForLocalToken,
    searchWorkspaceContextForSessionUser,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(request: Request) {
    try {
        const payload = await parseJsonBody(request, ContextSearchRequestSchema)
        const hasLocalAccessToken = request.headers.get('authorization')?.startsWith('Bearer ') ?? false
        const response = hasLocalAccessToken
            ? await searchWorkspaceContextForLocalToken(
                await requireLocalAccessTokenClaims(request),
                payload
            )
            : await searchWorkspaceContextForSessionUser(
                await requireSessionUserId(),
                payload
            )

        return jsonResponse(ContextSearchResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] search workspace context failed')
    }
}
