import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseSearchParams: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const registryMocks = vi.hoisted(() => ({
    SkillVersionListQuerySchema: { name: 'SkillVersionListQuerySchema' },
    SkillVersionListResponseSchema: { name: 'SkillVersionListResponseSchema' },
    getSkillDefinitionScope: vi.fn(),
    listSkillVersions: vi.fn(),
}))

vi.mock('@/lib/ai/runtime', () => ({
    assertWorkspaceMembership: runtimeMocks.assertWorkspaceMembership,
    jsonResponse: runtimeMocks.jsonResponse,
    parseSearchParams: runtimeMocks.parseSearchParams,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    RuntimeRouteError: class RuntimeRouteError extends Error {
        status: number
        details?: unknown

        constructor(status: number, message: string, details?: unknown) {
            super(message)
            this.status = status
            this.details = details
        }
    },
}))

vi.mock('@/lib/ai/skills/registry', () => ({
    SkillVersionListQuerySchema: registryMocks.SkillVersionListQuerySchema,
    SkillVersionListResponseSchema: registryMocks.SkillVersionListResponseSchema,
    getSkillDefinitionScope: registryMocks.getSkillDefinitionScope,
    listSkillVersions: registryMocks.listSkillVersions,
}))

import { GET } from '../route'

describe('skill versions api route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseSearchParams.mockReturnValue({ includeArchived: true })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        registryMocks.listSkillVersions.mockResolvedValue({ items: [] })
    })

    it('lists current user skill versions', async () => {
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_1',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/skill_def_1/versions?includeArchived=true')

        const result = await GET(request, {
            params: { skillDefinitionId: 'skill_def_1' },
        })

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(registryMocks.getSkillDefinitionScope).toHaveBeenCalledWith('skill_def_1')
        expect(runtimeMocks.assertWorkspaceMembership).not.toHaveBeenCalled()
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(
            request,
            registryMocks.SkillVersionListQuerySchema
        )
        expect(registryMocks.listSkillVersions).toHaveBeenCalledWith('skill_def_1', {
            includeArchived: true,
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.SkillVersionListResponseSchema,
            { items: [] }
        )
        expect(result).toEqual({ response: { items: [] } })
    })

    it('lists built-in skill versions without workspace membership check', async () => {
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: null,
            sourceType: 'BUILT_IN',
        })
        const request = new Request('http://localhost/api/ai/skills/skill_def_builtin/versions')

        await GET(request, {
            params: { skillDefinitionId: 'skill_def_builtin' },
        })

        expect(runtimeMocks.assertWorkspaceMembership).not.toHaveBeenCalled()
        expect(registryMocks.listSkillVersions).toHaveBeenCalledWith('skill_def_builtin', {
            includeArchived: true,
        })
    })

    it('lists legacy workspace skill versions after membership check', async () => {
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: 'workspace_1',
            ownerUserId: null,
            sourceType: 'WORKSPACE',
        })
        const request = new Request('http://localhost/api/ai/skills/skill_def_workspace/versions')

        await GET(request, {
            params: { skillDefinitionId: 'skill_def_workspace' },
        })

        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(registryMocks.listSkillVersions).toHaveBeenCalledWith('skill_def_workspace', {
            includeArchived: true,
        })
    })

    it('does not list workspace skill versions when membership check fails', async () => {
        const error = new Error('没有访问当前工作区的权限')
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: 'workspace_1',
            ownerUserId: null,
            sourceType: 'WORKSPACE',
        })
        runtimeMocks.assertWorkspaceMembership.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/skills/skill_def_1/versions')

        const result = await GET(request, {
            params: { skillDefinitionId: 'skill_def_1' },
        })

        expect(registryMocks.listSkillVersions).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Skills] list skill versions failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Skills] list skill versions failed',
        })
    })

    it('does not list another user skill versions', async () => {
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_2',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/skill_def_1/versions')

        await GET(request, {
            params: { skillDefinitionId: 'skill_def_1' },
        })

        expect(registryMocks.listSkillVersions).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只能查看自己的 Skill 版本',
            }),
            '[AI Skills] list skill versions failed'
        )
    })
})
