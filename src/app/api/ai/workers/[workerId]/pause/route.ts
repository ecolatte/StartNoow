import {
    WorkerControlActionResponseSchema,
    WorkerPauseRequestSchema,
    jsonResponse,
    parseJsonBody,
    pauseWorker,
    requireSessionUserId,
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
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, WorkerPauseRequestSchema)
        const response = await pauseWorker(userId, params.workerId, payload)

        return jsonResponse(WorkerControlActionResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] pause worker failed')
    }
}
