import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    getEmployeeSkillBindingWorkspaceId,
    listEmployeeSkillBindings,
    updateEmployeeSkillBinding,
    upsertEmployeeSkillBinding,
} from '../bindings'

const prismaMock = vi.hoisted(() => ({
    aiEmployee: {
        findUnique: vi.fn(),
    },
    skillDefinition: {
        findUnique: vi.fn(),
    },
    skillVersion: {
        findUnique: vi.fn(),
    },
    aIEmployeeSkillBinding: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        upsert: vi.fn(),
    },
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

describe('AI employee skill bindings', () => {
    const now = new Date('2026-05-11T00:00:00.000Z')

    beforeEach(() => {
        vi.clearAllMocks()
        prismaMock.aiEmployee.findUnique.mockResolvedValue({
            id: 'employee_1',
            workspaceId: 'workspace_1',
        })
        prismaMock.skillDefinition.findUnique.mockResolvedValue({
            id: 'skill_def_1',
            workspaceId: 'workspace_1',
            status: 'ACTIVE',
        })
    })

    it('lists enabled bindings for an AI employee', async () => {
        prismaMock.aIEmployeeSkillBinding.findMany.mockResolvedValue([
            {
                id: 'binding_1',
                employeeId: 'employee_1',
                skillDefinitionId: 'skill_def_1',
                pinnedVersionId: null,
                resolutionMode: 'FOLLOW_PUBLISHED',
                enabled: true,
                priority: 0,
                config: null,
                createdAt: now,
                updatedAt: now,
                skillDefinition: {
                    id: 'skill_def_1',
                    workspaceId: 'workspace_1',
                    slug: 'portable-skill',
                    name: 'portable-skill',
                    description: 'Portable workflow',
                    sourceType: 'WORKSPACE',
                    status: 'ACTIVE',
                    latestPublishedVersionId: 'skill_ver_1',
                },
                pinnedVersion: null,
            },
        ])

        const result = await listEmployeeSkillBindings('employee_1', {
            includeDisabled: false,
        })

        expect(prismaMock.aIEmployeeSkillBinding.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                employeeId: 'employee_1',
                enabled: true,
            },
        }))
        expect(result.items).toHaveLength(1)
        expect(result.items[0].skillDefinition?.slug).toBe('portable-skill')
    })

    it('creates a pinned binding after validating the version belongs to the skill', async () => {
        prismaMock.skillVersion.findUnique.mockResolvedValue({
            id: 'skill_ver_1',
            skillDefinitionId: 'skill_def_1',
            status: 'PUBLISHED',
        })
        prismaMock.aIEmployeeSkillBinding.upsert.mockResolvedValue({
            id: 'binding_1',
            employeeId: 'employee_1',
            skillDefinitionId: 'skill_def_1',
            pinnedVersionId: 'skill_ver_1',
            resolutionMode: 'PINNED',
            enabled: true,
            priority: 20,
            config: {
                mode: 'strict',
            },
            createdAt: now,
            updatedAt: now,
            skillDefinition: {
                id: 'skill_def_1',
                workspaceId: 'workspace_1',
                slug: 'portable-skill',
                name: 'portable-skill',
                description: 'Portable workflow',
                sourceType: 'WORKSPACE',
                status: 'ACTIVE',
                latestPublishedVersionId: 'skill_ver_1',
            },
            pinnedVersion: {
                id: 'skill_ver_1',
                version: '1.0.0',
                status: 'PUBLISHED',
                contentHash: 'hash',
            },
        })

        const result = await upsertEmployeeSkillBinding('employee_1', {
            skillDefinitionId: 'skill_def_1',
            resolutionMode: 'PINNED',
            pinnedVersionId: 'skill_ver_1',
            enabled: true,
            priority: 20,
            config: {
                mode: 'strict',
            },
        })

        expect(prismaMock.skillVersion.findUnique).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'skill_ver_1' },
        }))
        expect(prismaMock.aIEmployeeSkillBinding.upsert).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                employeeId_skillDefinitionId: {
                    employeeId: 'employee_1',
                    skillDefinitionId: 'skill_def_1',
                },
            },
            create: expect.objectContaining({
                resolutionMode: 'PINNED',
                pinnedVersionId: 'skill_ver_1',
                priority: 20,
            }),
        }))
        expect(result.binding.pinnedVersionId).toBe('skill_ver_1')
    })

    it('rejects workspace skills from another workspace', async () => {
        prismaMock.skillDefinition.findUnique.mockResolvedValue({
            id: 'skill_def_2',
            workspaceId: 'workspace_2',
            status: 'ACTIVE',
        })

        await expect(upsertEmployeeSkillBinding('employee_1', {
            skillDefinitionId: 'skill_def_2',
            resolutionMode: 'FOLLOW_PUBLISHED',
            enabled: true,
            priority: 0,
            config: null,
        })).rejects.toThrow('该 SkillDefinition 不属于当前 AI Employee 的工作区')
    })

    it('updates a binding from pinned to follow-published and clears the pin', async () => {
        prismaMock.aIEmployeeSkillBinding.findUnique.mockResolvedValue({
            id: 'binding_1',
            employeeId: 'employee_1',
            skillDefinitionId: 'skill_def_1',
            resolutionMode: 'PINNED',
            pinnedVersionId: 'skill_ver_1',
        })
        prismaMock.aIEmployeeSkillBinding.update.mockResolvedValue({
            id: 'binding_1',
            employeeId: 'employee_1',
            skillDefinitionId: 'skill_def_1',
            pinnedVersionId: null,
            resolutionMode: 'FOLLOW_PUBLISHED',
            enabled: true,
            priority: 1,
            config: null,
            createdAt: now,
            updatedAt: now,
            skillDefinition: {
                id: 'skill_def_1',
                workspaceId: 'workspace_1',
                slug: 'portable-skill',
                name: 'portable-skill',
                description: null,
                sourceType: 'WORKSPACE',
                status: 'ACTIVE',
                latestPublishedVersionId: null,
            },
            pinnedVersion: null,
        })

        const result = await updateEmployeeSkillBinding('binding_1', {
            resolutionMode: 'FOLLOW_PUBLISHED',
            priority: 1,
        })

        expect(prismaMock.aIEmployeeSkillBinding.update).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                resolutionMode: 'FOLLOW_PUBLISHED',
                pinnedVersionId: null,
                priority: 1,
            }),
        }))
        expect(result.binding.resolutionMode).toBe('FOLLOW_PUBLISHED')
        expect(result.binding.pinnedVersionId).toBeNull()
    })

    it('returns workspace id for binding authorization', async () => {
        prismaMock.aIEmployeeSkillBinding.findUnique.mockResolvedValue({
            employee: {
                workspaceId: 'workspace_1',
            },
        })

        await expect(getEmployeeSkillBindingWorkspaceId('binding_1')).resolves.toBe('workspace_1')
    })
})
