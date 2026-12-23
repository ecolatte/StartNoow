import {
    AttemptActionAckResponseSchema,
    AttemptRouteContext,
    LOCAL_ACCESS_TOKEN_SCOPES,
    jsonResponse,
    parseJsonBody,
    reportRunPreflight,
    requireLocalAccessTokenClaims,
    RunPreflightRequestSchema,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE)
        const payload = await parseJsonBody(request, RunPreflightRequestSchema)
        const response = await reportRunPreflight(claims, params.runId, params.attemptId, payload)

        return jsonResponse(AttemptActionAckResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] report preflight failed')
    }
}
