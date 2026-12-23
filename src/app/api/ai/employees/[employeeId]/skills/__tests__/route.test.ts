import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceAdminMembership: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    parseSearchParams: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const bindingMocks = vi.hoisted(() => ({
    EmployeeSkillBindingListQuerySchema: { name: 'EmployeeSkillBindingListQuerySchema' },
    EmployeeSkillBindingListResponseSchema: { name: 'EmployeeSkillBindingListResponseSchema' },
    EmployeeSkillBindingMutationResponseSchema: { name: 'EmployeeSkillBindingMutationResponseSchema' },
    UpsertEmployeeSkillBindingRequestSchema: { name: 'UpsertEmployeeSkillBindingRequestSchema' },
    getEmployeeWorkspaceId: vi.fn(),
    listEmployeeSkillBindings: vi.fn(),
    upsertEmployeeSkillBinding: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    assertWorkspaceAdminMembership: runtimeMocks.assertWorkspaceAdminMembership,
    assertWorkspaceMembership: runtimeMocks.assertWorkspaceMembership,
    jsonResponse: runtimeMocks.jsonResponse,
    parseJsonBody: runtimeMocks.parseJsonBody,
    parseSearchParams: runtimeMocks.parseSearchParams,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
}))

vi.mock('@/lib/ai/skills/bindings', () => ({
    EmployeeSkillBindingListQuerySchema: bindingMocks.EmployeeSkillBindingListQuerySchema,
    EmployeeSkillBindingListResponseSchema: bindingMocks.EmployeeSkillBindingListResponseSchema,
    EmployeeSkillBindingMutationResponseSchema: bindingMocks.EmployeeSkillBindingMutationResponseSchema,
    UpsertEmployeeSkillBindingRequestSchema: bindingMocks.UpsertEmployeeSkillBindingRequestSchema,
    getEmployeeWorkspaceId: bindingMocks.getEmployeeWorkspaceId,
    listEmployeeSkillBindings: bindingMocks.listEmployeeSkillBindings,
    upsertEmployeeSkillBinding: bindingMocks.upsertEmployeeSkillBinding,
}))

import { GET, POST } from '../route'

describe('AI employee skill bindings route', () => {
    const context = {
        params: {
            employeeId: 'employee_1',
        },
    }

    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseSearchParams.mockReturnValue({ includeDisabled: false })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response, status) => ({ response, status }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        bindingMocks.getEmployeeWorkspaceId.mockResolvedValue('workspace_1')
    })

    it('lists bindings after employee workspace authorization', async () => {
        const responsePayload = { items: [] }
        bindingMocks.listEmployeeSkillBindings.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/employees/employee_1/skills')

        const result = await GET(request, context)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(bindingMocks.getEmployeeWorkspaceId).toHaveBeenCalledWith('employee_1')
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(
            request,
            bindingMocks.EmployeeSkillBindingListQuerySchema
        )
        expect(bindingMocks.listEmployeeSkillBindings).toHaveBeenCalledWith('employee_1', {
            includeDisabled: false,
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            bindingMocks.EmployeeSkillBindingListResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload, status: undefined })
    })

    it('upserts a binding after employee workspace admin authorization', async () => {
        const payload = {
            skillDefinitionId: 'skill_def_1',
            resolutionMode: 'FOLLOW_PUBLISHED',
            enabled: true,
            priority: 0,
        }
        const responsePayload = {
            binding: {
                id: 'binding_1',
            },
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        bindingMocks.upsertEmployeeSkillBinding.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/employees/employee_1/skills', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request, context)

        expect(runtimeMocks.assertWorkspaceAdminMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            bindingMocks.UpsertEmployeeSkillBindingRequestSchema
        )
        expect(bindingMocks.upsertEmployeeSkillBinding).toHaveBeenCalledWith('employee_1', payload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            bindingMocks.EmployeeSkillBindingMutationResponseSchema,
            responsePayload,
            201
        )
        expect(result).toEqual({ response: responsePayload, status: 201 })
    })

    it('does not upsert a binding when the caller is not workspace admin', async () => {
        const error = new Error('只有工作区所有者或管理员可以管理 Skill')
        runtimeMocks.assertWorkspaceAdminMembership.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/employees/employee_1/skills', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request, context)

        expect(runtimeMocks.parseJsonBody).not.toHaveBeenCalled()
        expect(bindingMocks.upsertEmployeeSkillBinding).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Skills] upsert employee skill binding failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Skills] upsert employee skill binding failed',
        })
    })
})
