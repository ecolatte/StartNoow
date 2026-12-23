import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceAdminMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const bindingMocks = vi.hoisted(() => ({
    EmployeeSkillBindingMutationResponseSchema: { name: 'EmployeeSkillBindingMutationResponseSchema' },
    UpdateEmployeeSkillBindingRequestSchema: { name: 'UpdateEmployeeSkillBindingRequestSchema' },
    disableEmployeeSkillBinding: vi.fn(),
    getEmployeeSkillBindingWorkspaceId: vi.fn(),
    updateEmployeeSkillBinding: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    assertWorkspaceAdminMembership: runtimeMocks.assertWorkspaceAdminMembership,
    jsonResponse: runtimeMocks.jsonResponse,
    parseJsonBody: runtimeMocks.parseJsonBody,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

vi.mock('@/lib/ai/skills/bindings', () => ({
    EmployeeSkillBindingMutationResponseSchema: bindingMocks.EmployeeSkillBindingMutationResponseSchema,
    UpdateEmployeeSkillBindingRequestSchema: bindingMocks.UpdateEmployeeSkillBindingRequestSchema,
    disableEmployeeSkillBinding: bindingMocks.disableEmployeeSkillBinding,
    getEmployeeSkillBindingWorkspaceId: bindingMocks.getEmployeeSkillBindingWorkspaceId,
    updateEmployeeSkillBinding: bindingMocks.updateEmployeeSkillBinding,
}))

import { DELETE, PATCH } from '../route'

describe('AI skill binding route', () => {
    const context = {
        params: {
            bindingId: 'binding_1',
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue({ enabled: false })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        bindingMocks.getEmployeeSkillBindingWorkspaceId.mockResolvedValue('workspace_1')
    })

    it('updates a binding after workspace admin authorization', async () => {
        const responsePayload = {
            binding: {
                id: 'binding_1',
            },
        }
        bindingMocks.updateEmployeeSkillBinding.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/skill-bindings/binding_1', {
            method: 'PATCH',
            body: '{}',
        })

        const result = await PATCH(request, context)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(bindingMocks.getEmployeeSkillBindingWorkspaceId).toHaveBeenCalledWith('binding_1')
        expect(runtimeMocks.assertWorkspaceAdminMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            bindingMocks.UpdateEmployeeSkillBindingRequestSchema
        )
        expect(bindingMocks.updateEmployeeSkillBinding).toHaveBeenCalledWith('binding_1', {
            enabled: false,
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            bindingMocks.EmployeeSkillBindingMutationResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('disables a binding after workspace admin authorization', async () => {
        const responsePayload = {
            binding: {
                id: 'binding_1',
                enabled: false,
            },
        }
        bindingMocks.disableEmployeeSkillBinding.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/skill-bindings/binding_1', {
            method: 'DELETE',
        })

        const result = await DELETE(request, context)

        expect(runtimeMocks.assertWorkspaceAdminMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(bindingMocks.disableEmployeeSkillBinding).toHaveBeenCalledWith('binding_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            bindingMocks.EmployeeSkillBindingMutationResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload })
    })

    it('does not update a binding when the caller is not workspace admin', async () => {
        const error = new Error('只有工作区所有者或管理员可以管理 Skill')
        runtimeMocks.assertWorkspaceAdminMembership.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/skill-bindings/binding_1', {
            method: 'PATCH',
            body: '{}',
        })

        const result = await PATCH(request, context)

        expect(runtimeMocks.parseJsonBody).not.toHaveBeenCalled()
        expect(bindingMocks.updateEmployeeSkillBinding).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Skills] update employee skill binding failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Skills] update employee skill binding failed',
        })
    })
})
