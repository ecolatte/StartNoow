import {
    CreateTaskExecutionRunRequestSchema,
    CreateTaskExecutionRunResponseSchema,
    assertWorkspaceMembership,
    createTaskExecutionRun,
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'

export const runtime = 'nodejs'

export async function POST(request: Request) {
    try {
        const userId = await requireSessionUserId()
        const payload = await parseJsonBody(request, CreateTaskExecutionRunRequestSchema)

        await assertWorkspaceMembership(userId, payload.workspaceId)

        const response = await createTaskExecutionRun({
            ...payload,
            skillOwnerUserId: userId,
        })
        return jsonResponse(CreateTaskExecutionRunResponseSchema, response, 201)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Runtime] create task execution run failed')
    }
}
