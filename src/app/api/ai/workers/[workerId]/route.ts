import {
    getWorkerStatusForLocalToken,
    getWorkerStatusForSessionUser,
    jsonResponse,
    requireLocalAccessTokenClaims,
    requireSessionUserId,
    runtimeRouteErrorResponse,
    WorkerStatusResponseSchema,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

type WorkerRouteContext = {
    params: {
        workerId: string
    }
}

export async function GET(
    request: Request,
    { params }: WorkerRouteContext
) {
    try {
        const hasLocalAccessToken = request.headers.get('authorization')?.startsWith('Bearer ') ?? false
        const response = hasLocalAccessToken
            ? await getWorkerStatusForLocalToken(
                await requireLocalAccessTokenClaims(request),
                params.workerId
            )
            : await getWorkerStatusForSessionUser(
                await requireSessionUserId(),
                params.workerId
            )

        return jsonResponse(WorkerStatusResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] get worker status failed')
    }
}
