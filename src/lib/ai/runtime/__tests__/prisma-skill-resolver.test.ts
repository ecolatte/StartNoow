import { describe, expect, it, vi } from 'vitest'
import { PrismaSkillResolver } from '../prisma-skill-resolver'

const executionThread = {
    id: 'thread_1',
    taskId: 'task_1',
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
}

describe('PrismaSkillResolver', () => {
    it('loads system skills and current user skills', async () => {
        const skillDefinitionFindMany = vi.fn().mockResolvedValue([
            {
                id: 'skill_def_system',
                workspaceId: null,
                ownerUserId: null,
                slug: 'runtime-guard',
                name: 'runtime-guard',
                description: 'Runtime guard',
                sourceType: 'BUILT_IN',
                upstreamUrl: null,
                latestPublishedVersionId: 'skill_ver_system',
                versions: [
                    {
                        id: 'skill_ver_system',
                        version: '1.0.0',
                        status: 'PUBLISHED',
                        contentHash: 'hash_system',
                        manifestSnapshot: {
                            name: 'runtime-guard',
                        },
                        startnoowConfig: null,
                        packageStorageRef: null,
                        sourceSnapshot: {
                            files: [{ path: 'SKILL.md' }],
                        },
                    },
                ],
            },
            {
                id: 'skill_def_user',
                workspaceId: null,
                ownerUserId: 'user_1',
                slug: 'doc-assistant',
                name: 'doc-assistant',
                description: 'Document workflow',
                sourceType: 'USER',
                upstreamUrl: null,
                latestPublishedVersionId: 'skill_ver_user',
                versions: [
                    {
                        id: 'skill_ver_user',
                        version: '0.1.0',
                        status: 'PUBLISHED',
                        contentHash: 'hash_user',
                        manifestSnapshot: {
                            name: 'doc-assistant',
                        },
                        startnoowConfig: {
                            category: 'docs',
                        },
                        packageStorageRef: null,
                        sourceSnapshot: {
                            files: [{ path: 'SKILL.md' }],
                        },
                    },
                ],
            },
        ])
        const resolver = new PrismaSkillResolver({
            skillDefinition: {
                findMany: skillDefinitionFindMany,
            },
        } as never)

        const result = await resolver.resolve(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                skillOwnerUserId: 'user_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue task execution',
            },
            executionThread
        )

        expect(skillDefinitionFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                status: 'ACTIVE',
                OR: [
                    {
                        workspaceId: null,
                        ownerUserId: null,
                    },
                    {
                        ownerUserId: 'user_1',
                    },
                ],
            },
        }))
        expect(result.skillSnapshot).toMatchObject({
            source: 'system_and_user_skill_libraries',
            skillOwnerUserId: 'user_1',
            libraries: {
                system: [
                    {
                        skillDefinitionId: 'skill_def_system',
                        skillVersionId: 'skill_ver_system',
                        scope: 'system',
                        slug: 'runtime-guard',
                    },
                ],
                user: [
                    {
                        skillDefinitionId: 'skill_def_user',
                        skillVersionId: 'skill_ver_user',
                        scope: 'user',
                        ownerUserId: 'user_1',
                        slug: 'doc-assistant',
                        startnoowConfig: {
                            category: 'docs',
                        },
                    },
                ],
            },
            availableSkills: [
                {
                    skillDefinitionId: 'skill_def_system',
                    skillVersionId: 'skill_ver_system',
                    scope: 'system',
                    slug: 'runtime-guard',
                    contentHash: 'hash_system',
                },
                {
                    skillDefinitionId: 'skill_def_user',
                    skillVersionId: 'skill_ver_user',
                    scope: 'user',
                    slug: 'doc-assistant',
                    contentHash: 'hash_user',
                },
            ],
            resolvedBindings: [
                {
                    skillDefinitionId: 'skill_def_system',
                    skillVersionId: 'skill_ver_system',
                    scope: 'system',
                    slug: 'runtime-guard',
                    contentHash: 'hash_system',
                },
                {
                    skillDefinitionId: 'skill_def_user',
                    skillVersionId: 'skill_ver_user',
                    scope: 'user',
                    ownerUserId: 'user_1',
                    slug: 'doc-assistant',
                    contentHash: 'hash_user',
                },
            ],
        })
    })

    it('loads only system skills when there is no current user skill owner', async () => {
        const skillDefinitionFindMany = vi.fn().mockResolvedValue([])
        const resolver = new PrismaSkillResolver({
            skillDefinition: {
                findMany: skillDefinitionFindMany,
            },
        } as never)

        await resolver.resolve(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'TASK_ASSIGNED',
                goal: 'Run task',
            },
            executionThread
        )

        expect(skillDefinitionFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                status: 'ACTIVE',
                OR: [
                    {
                        workspaceId: null,
                        ownerUserId: null,
                    },
                ],
            },
        }))
    })

    it('falls back to runtime profile defaults when the skill registry delegate is unavailable', async () => {
        const runtimeProfileFindUnique = vi.fn().mockResolvedValue({
            defaultSkillBindings: {
                packageId: 'runtime-freeze-guard',
                version: '0.4.0',
            },
        })
        const resolver = new PrismaSkillResolver({
            runtimeProfile: {
                findUnique: runtimeProfileFindUnique,
            },
        } as never)

        const result = await resolver.resolve(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue task execution',
            },
            executionThread
        )

        expect(runtimeProfileFindUnique).toHaveBeenCalledWith({
            where: {
                id: 'profile_1',
            },
            select: {
                defaultSkillBindings: true,
            },
        })
        expect(result).toEqual({
            skillSnapshot: {
                packageId: 'runtime-freeze-guard',
                version: '0.4.0',
            },
        })
    })
})
