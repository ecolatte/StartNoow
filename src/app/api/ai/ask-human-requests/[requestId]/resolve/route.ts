import {
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    ResolveAskHumanRequestResponseSchema,
    ResolveAskHumanRequestSchema,
    resolveAskHumanRequestForSessionUser,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

type AskHumanRouteContext = {
    params: {
        requestId: string
    }
}

export async function POST(
    request: Request,
    { params }: AskHumanRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, ResolveAskHumanRequestSchema)
        const response = await resolveAskHumanRequestForSessionUser(userId, params.requestId, payload)

        return jsonResponse(ResolveAskHumanRequestResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] resolve ask human request failed')
    }
}
