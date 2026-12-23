import {
    getWorkerPolicy,
    jsonResponse,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
    WorkerPolicyResponseSchema,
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
        const claims = await requireLocalAccessTokenClaims(request)
        const response = await getWorkerPolicy(claims, params.workerId)

        return jsonResponse(WorkerPolicyResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] get worker policy failed')
    }
}
