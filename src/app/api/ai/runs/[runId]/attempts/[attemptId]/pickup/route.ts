import {
    AttemptRouteContext,
    LOCAL_ACCESS_TOKEN_SCOPES,
    PickupRequestSchema,
    PickupResponseSchema,
    jsonResponse,
    parseJsonBody,
    pickupRunAttempt,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_PICKUP)
        const payload = await parseJsonBody(request, PickupRequestSchema)
        const response = await pickupRunAttempt(claims, params.runId, params.attemptId, payload)

        return jsonResponse(PickupResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] pickup run attempt failed')
    }
}
