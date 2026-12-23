import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    parseSearchParams: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const registryMocks = vi.hoisted(() => ({
    SkillImportResponseSchema: { name: 'SkillImportResponseSchema' },
    SkillListQuerySchema: { name: 'SkillListQuerySchema' },
    SkillListResponseSchema: { name: 'SkillListResponseSchema' },
    SkillPackageImportRequestSchema: { name: 'SkillPackageImportRequestSchema' },
    importSkillPackage: vi.fn(),
    listSkillDefinitions: vi.fn(),
}))

const prismaMock = vi.hoisted(() => ({
    user: {
        findUnique: vi.fn(),
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    assertWorkspaceMembership: runtimeMocks.assertWorkspaceMembership,
    jsonResponse: runtimeMocks.jsonResponse,
    parseJsonBody: runtimeMocks.parseJsonBody,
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
    SkillImportResponseSchema: registryMocks.SkillImportResponseSchema,
    SkillListQuerySchema: registryMocks.SkillListQuerySchema,
    SkillListResponseSchema: registryMocks.SkillListResponseSchema,
    SkillPackageImportRequestSchema: registryMocks.SkillPackageImportRequestSchema,
    importSkillPackage: registryMocks.importSkillPackage,
    listSkillDefinitions: registryMocks.listSkillDefinitions,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { GET, POST } from '../route'

describe('AI skills api route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.jsonResponse.mockImplementation((_schema, response, status) => ({ response, status }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('lists visible skills after workspace membership check', async () => {
        const query = {
            workspaceId: 'workspace_1',
            includeBuiltIn: true,
        }
        const responsePayload = { items: [] }
        runtimeMocks.parseSearchParams.mockReturnValue(query)
        registryMocks.listSkillDefinitions.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/skills?workspaceId=workspace_1')

        const result = await GET(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.parseSearchParams).toHaveBeenCalledWith(
            request,
            registryMocks.SkillListQuerySchema
        )
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(registryMocks.listSkillDefinitions).toHaveBeenCalledWith({
            ...query,
            ownerUserId: 'user_1',
            includeBuiltIn: true,
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.SkillListResponseSchema,
            responsePayload
        )
        expect(result).toEqual({ response: responsePayload, status: undefined })
    })

    it('imports a skill package as current user owned', async () => {
        const payload = {
            workspaceId: 'workspace_1',
            sourceType: 'PASTED',
            version: '0.1.0',
            files: [],
        }
        const responsePayload = {
            skill: { id: 'skill_def_1' },
            version: { id: 'skill_ver_1' },
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        registryMocks.importSkillPackage.mockResolvedValue(responsePayload)
        const request = new Request('http://localhost/api/ai/skills', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            registryMocks.SkillPackageImportRequestSchema
        )
        expect(runtimeMocks.assertWorkspaceMembership).not.toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(registryMocks.importSkillPackage).toHaveBeenCalledWith({
            ...payload,
            workspaceId: null,
            ownerUserId: 'user_1',
            sourceType: 'USER',
        }, 'user_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.SkillImportResponseSchema,
            responsePayload,
            201
        )
        expect(result).toEqual({ response: responsePayload, status: 201 })
    })

    it('requires super admin for built-in skill imports', async () => {
        const payload = {
            sourceType: 'BUILT_IN',
            version: '0.1.0',
            files: [],
        }
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'USER' })
        const request = new Request('http://localhost/api/ai/skills', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(registryMocks.importSkillPackage).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只有超级管理员可以管理内置 Skill',
            }),
            '[AI Skills] import skill package failed'
        )
        expect(result).toEqual(expect.objectContaining({
            label: '[AI Skills] import skill package failed',
        }))
    })
})
