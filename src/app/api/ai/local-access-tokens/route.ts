import {
    LocalAccessTokenListResponseSchema,
    LocalAccessTokenIssueRequestSchema,
    LocalAccessTokenIssueResponseSchema,
    assertWorkspaceMembership,
    jsonResponse,
    listLocalAccessTokens,
    parseJsonBody,
    requireSessionUserId,
    runtimeRouteErrorResponse,
    issueLocalAccessToken,
    RuntimeRouteError,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function GET(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const workspaceId = new URL(request.url).searchParams.get('workspaceId')?.trim()

        if (!workspaceId) {
            throw new RuntimeRouteError(400, '缺少团队 ID')
        }

        await assertWorkspaceMembership(userId, workspaceId)

        const response = await listLocalAccessTokens(workspaceId)
        return jsonResponse(LocalAccessTokenListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] list local access tokens failed')
    }
}

export async function POST(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, LocalAccessTokenIssueRequestSchema)

        await assertWorkspaceMembership(userId, payload.workspaceId)

        const response = await issueLocalAccessToken(userId, payload)
        return jsonResponse(LocalAccessTokenIssueResponseSchema, response, 201)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] issue local access token failed')
    }
}
