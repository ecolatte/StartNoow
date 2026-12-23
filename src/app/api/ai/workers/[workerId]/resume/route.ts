import {
    WorkerControlActionResponseSchema,
    jsonResponse,
    requireSessionUserId,
    resumeWorker,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

type WorkerRouteContext = {
    params: {
        workerId: string
    }
}

export async function POST(
    _request: Request,
    { params }: WorkerRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const response = await resumeWorker(userId, params.workerId)

        return jsonResponse(WorkerControlActionResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] resume worker failed')
    }
}
