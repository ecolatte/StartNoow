import {
    assertWorkspaceAdminMembership,
    assertWorkspaceMembership,
    jsonResponse,
    parseJsonBody,
    parseSearchParams,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import {
    EmployeeSkillBindingListQuerySchema,
    EmployeeSkillBindingListResponseSchema,
    EmployeeSkillBindingMutationResponseSchema,
    getEmployeeWorkspaceId,
    listEmployeeSkillBindings,
    UpsertEmployeeSkillBindingRequestSchema,
    upsertEmployeeSkillBinding,
} from '@/lib/ai/skills/bindings'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type EmployeeSkillsRouteContext = {
    params: {
        employeeId: string
    }
}

export async function GET(
    request: Request,
    { params }: EmployeeSkillsRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const workspaceId = await getEmployeeWorkspaceId(params.employeeId)
        await assertWorkspaceMembership(userId, workspaceId)
        const query = parseSearchParams(request, EmployeeSkillBindingListQuerySchema)
        const response = await listEmployeeSkillBindings(params.employeeId, query)

        return jsonResponse(EmployeeSkillBindingListResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] list employee skill bindings failed')
    }
}

export async function POST(
    request: Request,
    { params }: EmployeeSkillsRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const workspaceId = await getEmployeeWorkspaceId(params.employeeId)
        await assertWorkspaceAdminMembership(userId, workspaceId)
        const payload = await parseJsonBody(request, UpsertEmployeeSkillBindingRequestSchema)
        const response = await upsertEmployeeSkillBinding(params.employeeId, payload)

        return jsonResponse(EmployeeSkillBindingMutationResponseSchema, response, 201)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] upsert employee skill binding failed')
    }
}
