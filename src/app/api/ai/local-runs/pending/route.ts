import {
    LOCAL_ACCESS_TOKEN_SCOPES,
    PendingLocalRunsQuerySchema,
    PendingLocalRunsResponseSchema,
    jsonResponse,
    listPendingLocalRuns,
    parseSearchParams,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.PENDING_READ)
        const query = parseSearchParams(request, PendingLocalRunsQuerySchema)
        const response = await listPendingLocalRuns(claims, query.workspaceId)

        return jsonResponse(PendingLocalRunsResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] list pending runs failed')
    }
}
