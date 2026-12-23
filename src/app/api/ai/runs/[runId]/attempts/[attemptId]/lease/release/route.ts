import {
    AttemptRouteContext,
    LeaseMutationResponseSchema,
    LeaseReleaseRequestSchema,
    LOCAL_ACCESS_TOKEN_SCOPES,
    jsonResponse,
    parseJsonBody,
    releaseRunAttemptLease,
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
        const payload = await parseJsonBody(request, LeaseReleaseRequestSchema)
        const response = await releaseRunAttemptLease(claims, params.runId, params.attemptId, payload)

        return jsonResponse(LeaseMutationResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] release lease failed')
    }
}
