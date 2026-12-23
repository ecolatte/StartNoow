import {
    AttemptRouteContext,
    LOCAL_ACCESS_TOKEN_SCOPES,
    getRunBundle,
    jsonResponse,
    requireLocalAccessTokenClaims,
    RunBundleResponseSchema,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function GET(
    request: Request,
    { params }: AttemptRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.ATTEMPT_READ)
        const response = await getRunBundle(claims, params.runId, params.attemptId)

        return jsonResponse(RunBundleResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] get run bundle failed')
    }
}
