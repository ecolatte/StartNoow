import {
    AskHumanRequestListQuerySchema,
    AskHumanRequestListResponseSchema,
    jsonResponse,
    listOpenAskHumanRequestsForLocalToken,
    listOpenAskHumanRequestsForSessionUser,
    parseSearchParams,
    requireLocalAccessTokenClaims,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const query = parseSearchParams(request, AskHumanRequestListQuerySchema)
        const hasLocalAccessToken = request.headers.get('authorization')?.startsWith('Bearer ') ?? false
        const response = hasLocalAccessToken
            ? await listOpenAskHumanRequestsForLocalToken(
                await requireLocalAccessTokenClaims(request),
                query
            )
            : await listOpenAskHumanRequestsForSessionUser(
                await requireSessionUserId(),
                query
            )

        return jsonResponse(AskHumanRequestListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] list open ask human requests failed')
    }
}
