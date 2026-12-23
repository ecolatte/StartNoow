import {
    LOCAL_ACCESS_TOKEN_SCOPES,
    WorkspaceProjectListQuerySchema,
    WorkspaceProjectListResponseSchema,
    jsonResponse,
    listWorkspaceProjects,
    parseSearchParams,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const claims = await requireLocalAccessTokenClaims(request, LOCAL_ACCESS_TOKEN_SCOPES.PENDING_READ)
        const query = parseSearchParams(request, WorkspaceProjectListQuerySchema)
        const response = await listWorkspaceProjects(claims, query)

        return jsonResponse(WorkspaceProjectListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] list workspace projects failed')
    }
}
