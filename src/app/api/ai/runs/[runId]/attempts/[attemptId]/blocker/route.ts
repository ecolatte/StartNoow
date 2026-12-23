import {
    AttemptActionAckResponseSchema,
    AttemptRouteContext,
    jsonResponse,
    LOCAL_ACCESS_TOKEN_SCOPES,
    parseJsonBody,
    reportRunBlocker,
    requireLocalAccessTokenClaims,
    RunBlockerRequestSchema,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE)
        const payload = await parseJsonBody(request, RunBlockerRequestSchema)
        const response = await reportRunBlocker(claims, params.runId, params.attemptId, payload)

        return jsonResponse(AttemptActionAckResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] report blocker failed')
    }
}
