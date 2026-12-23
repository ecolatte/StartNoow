import {
    WorkerControlActionResponseSchema,
    WorkerDrainRequestSchema,
    drainWorker,
    jsonResponse,
    parseJsonBody,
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
        const payload = await parseJsonBody(request, WorkerDrainRequestSchema)
        const response = await drainWorker(userId, params.workerId, payload)

        return jsonResponse(WorkerControlActionResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] drain worker failed')
    }
}
