import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceAdminMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const registryMocks = vi.hoisted(() => ({
    SkillImportResponseSchema: { name: 'SkillImportResponseSchema' },
    SkillPublishRequestSchema: { name: 'SkillPublishRequestSchema' },
    getSkillVersionScope: vi.fn(),
    publishSkillVersion: vi.fn(),
}))

const prismaMock = vi.hoisted(() => ({
    user: {
        findUnique: vi.fn(),
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    assertWorkspaceAdminMembership: runtimeMocks.assertWorkspaceAdminMembership,
    jsonResponse: runtimeMocks.jsonResponse,
    parseJsonBody: runtimeMocks.parseJsonBody,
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
    SkillPublishRequestSchema: registryMocks.SkillPublishRequestSchema,
    getSkillVersionScope: registryMocks.getSkillVersionScope,
    publishSkillVersion: registryMocks.publishSkillVersion,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { POST } from '../route'

describe('publish skill version route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue({ versionId: 'skill_ver_1' })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        registryMocks.publishSkillVersion.mockResolvedValue({
            skill: { id: 'skill_def_1' },
            version: { id: 'skill_ver_1' },
        })
    })

    it('publishes a current user skill version', async () => {
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_1',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            registryMocks.SkillPublishRequestSchema
        )
        expect(runtimeMocks.assertWorkspaceAdminMembership).not.toHaveBeenCalled()
        expect(prismaMock.user.findUnique).not.toHaveBeenCalled()
        expect(registryMocks.publishSkillVersion).toHaveBeenCalledWith('skill_ver_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.SkillImportResponseSchema,
            {
                skill: { id: 'skill_def_1' },
                version: { id: 'skill_ver_1' },
            }
        )
        expect(runtimeMocks.jsonResponse).toHaveReturnedWith({
            response: {
                skill: { id: 'skill_def_1' },
                version: { id: 'skill_ver_1' },
            },
        })
    })

    it('requires super admin for global built-in skill versions', async () => {
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: null,
            sourceType: 'BUILT_IN',
        })
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'SUPER_ADMIN' })
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
            where: { id: 'user_1' },
            select: { systemRole: true },
        })
        expect(runtimeMocks.assertWorkspaceAdminMembership).not.toHaveBeenCalled()
        expect(registryMocks.publishSkillVersion).toHaveBeenCalledWith('skill_ver_1')
    })

    it('publishes a legacy workspace skill version after admin membership check', async () => {
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: 'workspace_1',
            ownerUserId: null,
            sourceType: 'WORKSPACE',
        })
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(runtimeMocks.assertWorkspaceAdminMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(registryMocks.publishSkillVersion).toHaveBeenCalledWith('skill_ver_1')
    })

    it('does not publish a workspace skill when the caller is not workspace admin', async () => {
        const error = new Error('只有工作区所有者或管理员可以管理 Skill')
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: 'workspace_1',
            ownerUserId: null,
            sourceType: 'WORKSPACE',
        })
        runtimeMocks.assertWorkspaceAdminMembership.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.publishSkillVersion).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Skills] publish skill version failed'
        )
    })

    it('does not publish another user skill', async () => {
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_2',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.publishSkillVersion).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只能管理自己的 Skill',
            }),
            '[AI Skills] publish skill version failed'
        )
    })

    it('does not publish a global skill when the caller is not super admin', async () => {
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: null,
            sourceType: 'BUILT_IN',
        })
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'USER' })
        const request = new Request('http://localhost/api/ai/skills/publish', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.publishSkillVersion).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只有超级管理员可以发布内置 Skill',
            }),
            '[AI Skills] publish skill version failed'
        )
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveReturnedWith(expect.objectContaining({
            label: '[AI Skills] publish skill version failed',
        }))
    })
})
