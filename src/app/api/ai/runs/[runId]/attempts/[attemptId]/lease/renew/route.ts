import {
    AttemptRouteContext,
    LeaseMutationResponseSchema,
    LeaseRenewRequestSchema,
    LOCAL_ACCESS_TOKEN_SCOPES,
    jsonResponse,
    parseJsonBody,
    renewRunAttemptLease,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_WRITE)
        const payload = await parseJsonBody(request, LeaseRenewRequestSchema)
        const response = await renewRunAttemptLease(claims, params.runId, params.attemptId, payload)

        return jsonResponse(LeaseMutationResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] renew lease failed')
    }
}
