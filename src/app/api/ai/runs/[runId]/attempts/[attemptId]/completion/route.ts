import {
    AttemptActionAckResponseSchema,
    AttemptRouteContext,
    jsonResponse,
    LOCAL_ACCESS_TOKEN_SCOPES,
    parseJsonBody,
    requireLocalAccessTokenClaims,
    RunCompletionRequestSchema,
    runtimeRouteErrorResponse,
    submitRunCompletion,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE)
        const payload = await parseJsonBody(request, RunCompletionRequestSchema)
        const response = await submitRunCompletion(claims, params.runId, params.attemptId, payload)

        return jsonResponse(AttemptActionAckResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] submit completion failed')
    }
}
