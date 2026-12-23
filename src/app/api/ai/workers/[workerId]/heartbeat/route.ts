import {
    WorkerHeartbeatRequestSchema,
    WorkerHeartbeatResponseSchema,
    heartbeatWorker,
    jsonResponse,
    parseJsonBody,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

type WorkerRouteContext = {
    params: {
        workerId: string
    }
}

export async function POST(
    request: Request,
    { params }: WorkerRouteContext
) {
    try {
        const claims = await requireLocalAccessTokenClaims(request)
        const payload = await parseJsonBody(request, WorkerHeartbeatRequestSchema)
        const response = await heartbeatWorker(claims, params.workerId, payload)

        return jsonResponse(WorkerHeartbeatResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] heartbeat worker failed')
    }
}
