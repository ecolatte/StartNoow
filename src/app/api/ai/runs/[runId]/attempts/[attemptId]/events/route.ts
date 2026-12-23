import {
    appendRunEvents,
    AttemptActionAckResponseSchema,
    AttemptRouteContext,
    LOCAL_ACCESS_TOKEN_SCOPES,
    jsonResponse,
    parseJsonBody,
    requireLocalAccessTokenClaims,
    RunEventsRequestSchema,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE)
        const payload = await parseJsonBody(request, RunEventsRequestSchema)
        const response = await appendRunEvents(claims, params.runId, params.attemptId, payload)

        return jsonResponse(AttemptActionAckResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] append run events failed')
    }
}
