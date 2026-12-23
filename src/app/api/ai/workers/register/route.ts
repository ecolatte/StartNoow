import {
    WorkerRegistrationRequestSchema,
    WorkerRegistrationResponseSchema,
    jsonResponse,
    parseJsonBody,
    registerWorker,
    requireLocalAccessTokenClaims,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(request: Request) {
    try {
        const claims = await requireLocalAccessTokenClaims(request)
        const payload = await parseJsonBody(request, WorkerRegistrationRequestSchema)
        const response = await registerWorker(claims, payload)

        return jsonResponse(WorkerRegistrationResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] register worker failed')
    }
}
