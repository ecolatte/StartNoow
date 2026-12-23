import {
    ContextReadRequestSchema,
    ContextReadResponseSchema,
    jsonResponse,
    parseJsonBody,
    readContextResourceForLocalToken,
    readContextResourceForSessionUser,
    requireLocalAccessTokenClaims,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(request: Request) {
    try {
        const payload = await parseJsonBody(request, ContextReadRequestSchema)
        const hasLocalAccessToken = request.headers.get('authorization')?.startsWith('Bearer ') ?? false
        const response = hasLocalAccessToken
            ? await readContextResourceForLocalToken(
                await requireLocalAccessTokenClaims(request),
                payload
            )
            : await readContextResourceForSessionUser(
                await requireSessionUserId(),
                payload
            )

        return jsonResponse(ContextReadResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] read context resource failed')
    }
}
