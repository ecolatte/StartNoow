import {
    assertWorkspaceAdminMembership,
    jsonResponse,
    parseJsonBody,
    requireSessionUserId,
    runtimeRouteErrorResponse,
} from '@/lib/ai/runtime'
import {
    disableEmployeeSkillBinding,
    EmployeeSkillBindingMutationResponseSchema,
    getEmployeeSkillBindingWorkspaceId,
    UpdateEmployeeSkillBindingRequestSchema,
    updateEmployeeSkillBinding,
} from '@/lib/ai/skills/bindings'

export const runtime = 'nodejs'

type SkillBindingRouteContext = {
    params: {
        bindingId: string
    }
}

export async function PATCH(
    request: Request,
    { params }: SkillBindingRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const workspaceId = await getEmployeeSkillBindingWorkspaceId(params.bindingId)
        await assertWorkspaceAdminMembership(userId, workspaceId)
        const payload = await parseJsonBody(request, UpdateEmployeeSkillBindingRequestSchema)
        const response = await updateEmployeeSkillBinding(params.bindingId, payload)

        return jsonResponse(EmployeeSkillBindingMutationResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] update employee skill binding failed')
    }
}

export async function DELETE(
    _request: Request,
    { params }: SkillBindingRouteContext
) {
    try {
        const userId = await requireSessionUserId()
        const workspaceId = await getEmployeeSkillBindingWorkspaceId(params.bindingId)
        await assertWorkspaceAdminMembership(userId, workspaceId)
        const response = await disableEmployeeSkillBinding(params.bindingId)

        return jsonResponse(EmployeeSkillBindingMutationResponseSchema, response)
    } catch (error) {
        return runtimeRouteErrorResponse(error, '[AI Skills] disable employee skill binding failed')
    }
}
