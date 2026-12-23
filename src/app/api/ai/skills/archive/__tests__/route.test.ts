import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    assertWorkspaceAdminMembership: vi.fn(),
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const registryMocks = vi.hoisted(() => ({
    SkillArchiveRequestSchema: { name: 'SkillArchiveRequestSchema' },
    SkillArchiveResponseSchema: { name: 'SkillArchiveResponseSchema' },
    archiveSkillDefinition: vi.fn(),
    archiveSkillVersion: vi.fn(),
    getSkillDefinitionScope: vi.fn(),
    getSkillVersionScope: vi.fn(),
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
    SkillArchiveRequestSchema: registryMocks.SkillArchiveRequestSchema,
    SkillArchiveResponseSchema: registryMocks.SkillArchiveResponseSchema,
    archiveSkillDefinition: registryMocks.archiveSkillDefinition,
    archiveSkillVersion: registryMocks.archiveSkillVersion,
    getSkillDefinitionScope: registryMocks.getSkillDefinitionScope,
    getSkillVersionScope: registryMocks.getSkillVersionScope,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { POST } from '../route'

describe('archive skill route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        registryMocks.archiveSkillDefinition.mockResolvedValue({
            skill: { id: 'skill_def_1' },
            archivedVersionIds: [],
            disabledBindingIds: [],
        })
        registryMocks.archiveSkillVersion.mockResolvedValue({
            skill: { id: 'skill_def_1' },
            archivedVersionIds: ['skill_ver_1'],
            disabledBindingIds: ['binding_1'],
        })
    })

    it('archives a current user skill definition', async () => {
        runtimeMocks.parseJsonBody.mockResolvedValue({
            targetType: 'SKILL_DEFINITION',
            skillDefinitionId: 'skill_def_1',
        })
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_1',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/archive', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.getSkillDefinitionScope).toHaveBeenCalledWith('skill_def_1')
        expect(runtimeMocks.assertWorkspaceAdminMembership).not.toHaveBeenCalled()
        expect(registryMocks.archiveSkillDefinition).toHaveBeenCalledWith('skill_def_1')
        expect(registryMocks.archiveSkillVersion).not.toHaveBeenCalled()
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.SkillArchiveResponseSchema,
            {
                skill: { id: 'skill_def_1' },
                archivedVersionIds: [],
                disabledBindingIds: [],
            }
        )
        expect(runtimeMocks.jsonResponse).toHaveReturnedWith({
            response: {
                skill: { id: 'skill_def_1' },
                archivedVersionIds: [],
                disabledBindingIds: [],
            },
        })
    })

    it('archives a current user skill version', async () => {
        runtimeMocks.parseJsonBody.mockResolvedValue({
            targetType: 'SKILL_VERSION',
            skillVersionId: 'skill_ver_1',
        })
        registryMocks.getSkillVersionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_1',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/archive', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.getSkillVersionScope).toHaveBeenCalledWith('skill_ver_1')
        expect(runtimeMocks.assertWorkspaceAdminMembership).not.toHaveBeenCalled()
        expect(registryMocks.archiveSkillVersion).toHaveBeenCalledWith('skill_ver_1')
        expect(registryMocks.archiveSkillDefinition).not.toHaveBeenCalled()
    })

    it('does not archive a workspace skill when the caller is not workspace admin', async () => {
        const error = new Error('只有工作区所有者或管理员可以管理 Skill')
        runtimeMocks.parseJsonBody.mockResolvedValue({
            targetType: 'SKILL_DEFINITION',
            skillDefinitionId: 'skill_def_1',
        })
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: 'workspace_1',
            ownerUserId: null,
            sourceType: 'WORKSPACE',
        })
        runtimeMocks.assertWorkspaceAdminMembership.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/skills/archive', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.archiveSkillDefinition).not.toHaveBeenCalled()
        expect(registryMocks.archiveSkillVersion).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Skills] archive skill failed'
        )
    })

    it('does not archive another user skill', async () => {
        runtimeMocks.parseJsonBody.mockResolvedValue({
            targetType: 'SKILL_DEFINITION',
            skillDefinitionId: 'skill_def_1',
        })
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: 'user_2',
            sourceType: 'USER',
        })
        const request = new Request('http://localhost/api/ai/skills/archive', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.archiveSkillDefinition).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只能管理自己的 Skill',
            }),
            '[AI Skills] archive skill failed'
        )
    })

    it('requires super admin for archiving global built-in skills', async () => {
        runtimeMocks.parseJsonBody.mockResolvedValue({
            targetType: 'SKILL_DEFINITION',
            skillDefinitionId: 'skill_def_global',
        })
        registryMocks.getSkillDefinitionScope.mockResolvedValue({
            workspaceId: null,
            ownerUserId: null,
            sourceType: 'BUILT_IN',
        })
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'USER' })
        const request = new Request('http://localhost/api/ai/skills/archive', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(registryMocks.archiveSkillDefinition).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只有超级管理员可以管理内置 Skill',
            }),
            '[AI Skills] archive skill failed'
        )
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveReturnedWith(expect.objectContaining({
            label: '[AI Skills] archive skill failed',
        }))
    })
})
