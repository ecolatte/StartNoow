import {
    AskHumanRequestSummarySchema,
    CreateAskHumanRequestSchema,
    createAskHumanRequestForLocalToken,
    createAskHumanRequestForSessionUser,
    jsonResponse,
    parseJsonBody,
    requireLocalAccessTokenClaims,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(request: Request) {
    try {
        const payload = await parseJsonBody(request, CreateAskHumanRequestSchema)
        const hasLocalAccessToken = request.headers.get('authorization')?.startsWith('Bearer ') ?? false
        const response = hasLocalAccessToken
            ? await createAskHumanRequestForLocalToken(
                await requireLocalAccessTokenClaims(request),
                payload
            )
            : await createAskHumanRequestForSessionUser(
                await requireSessionUserId(),
                payload
            )

        return jsonResponse(AskHumanRequestSummarySchema, response, 201)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] create ask human request failed')
    }
}
