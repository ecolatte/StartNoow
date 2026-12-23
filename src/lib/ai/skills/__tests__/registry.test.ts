import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    backfillBuiltInSkillPackages,
    getSkillVersionWorkspaceId,
    importSkillPackage,
    listSkillDefinitions,
    publishSkillVersion,
} from '../registry'

const prismaMock = vi.hoisted(() => ({
    skillDefinition: {
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        upsert: vi.fn(),
        update: vi.fn(),
    },
    skillVersion: {
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    aIEmployeeSkillBinding: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

type TransactionCallback = (client: typeof prismaMock) => Promise<unknown>
type SkillDefinitionFindFirstArgs = {
    where: {
        slug: string
    }
}
type SkillDefinitionUpdateArgs = {
    where: {
        id: string
    }
    data: {
        status?: string
        latestPublishedVersionId?: string | null
    }
}
type SkillVersionCreateArgs = {
    data: {
        skillDefinitionId: string
        version: string
        status: string
        contentHash: string
        manifestSnapshot: unknown
        startnoowConfig?: unknown
        publishedAt: Date | null
    }
}

describe('Skill registry', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        prismaMock.$transaction.mockImplementation(async (callback: TransactionCallback) => callback(prismaMock))
    })

    it('returns an initialization error when skill registry tables are missing', async () => {
        prismaMock.skillDefinition.findMany.mockRejectedValue(new Error('relation "skill_definitions" does not exist'))

        await expect(listSkillDefinitions({
            workspaceId: 'workspace_1',
            includeBuiltIn: true,
        })).rejects.toThrow('SKILL 功能还没有完成初始化，请先完成系统更新后再试。')
    })

    it('imports a portable skill package as a draft version', async () => {
        const now = new Date('2026-05-11T00:00:00.000Z')
        prismaMock.skillDefinition.upsert.mockResolvedValue({
            id: 'skill_def_1',
            workspaceId: 'workspace_1',
            slug: 'portable-skill',
            name: 'portable-skill',
            description: 'Portable workflow',
            sourceType: 'WORKSPACE',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: null,
            createdAt: now,
            updatedAt: now,
        })
        prismaMock.skillVersion.findUnique.mockResolvedValue(null)
        prismaMock.skillVersion.create.mockResolvedValue({
            id: 'skill_ver_1',
            version: '0.1.0',
            status: 'DRAFT',
            contentHash: 'hash',
            manifestSnapshot: {
                name: 'portable-skill',
                description: 'Portable workflow',
            },
            startnoowConfig: null,
            packageStorageRef: null,
            publishedAt: null,
            createdAt: now,
            updatedAt: now,
        })

        const result = await importSkillPackage({
            workspaceId: 'workspace_1',
            sourceType: 'WORKSPACE',
            version: '0.1.0',
            publish: false,
            files: [
                {
                    path: 'SKILL.md',
                    content: [
                        '---',
                        'name: portable-skill',
                        'description: Portable workflow',
                        '---',
                        '',
                        '# Portable Skill',
                    ].join('\n'),
                },
            ],
        }, 'user_1')

        expect(prismaMock.skillDefinition.upsert).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                workspaceId_slug: {
                    workspaceId: 'workspace_1',
                    slug: 'portable-skill',
                },
            },
        }))
        expect(prismaMock.skillVersion.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                status: 'DRAFT',
                sourceSnapshot: expect.objectContaining({
                    files: expect.any(Array),
                }),
                createdById: 'user_1',
            }),
        }))
        expect(result.skill.slug).toBe('portable-skill')
        expect(result.version.status).toBe('DRAFT')
    })

    it('imports a built-in global skill without nullable compound upsert', async () => {
        const now = new Date('2026-05-11T00:00:00.000Z')
        prismaMock.skillDefinition.findFirst.mockResolvedValue(null)
        prismaMock.skillDefinition.create.mockResolvedValue({
            id: 'skill_def_global',
            workspaceId: null,
            slug: 'global-skill',
            name: 'global-skill',
            description: 'Global skill',
            sourceType: 'BUILT_IN',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: null,
            createdAt: now,
            updatedAt: now,
        })
        prismaMock.skillVersion.findUnique.mockResolvedValue(null)
        prismaMock.skillVersion.create.mockResolvedValue({
            id: 'skill_ver_global',
            version: '1.0.0',
            status: 'PUBLISHED',
            contentHash: 'hash',
            manifestSnapshot: {
                name: 'global-skill',
                description: 'Global skill',
            },
            startnoowConfig: null,
            packageStorageRef: null,
            publishedAt: now,
            createdAt: now,
            updatedAt: now,
        })
        prismaMock.skillDefinition.update.mockResolvedValue({
            id: 'skill_def_global',
            workspaceId: null,
            slug: 'global-skill',
            name: 'global-skill',
            description: 'Global skill',
            sourceType: 'BUILT_IN',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: 'skill_ver_global',
            createdAt: now,
            updatedAt: now,
        })

        const result = await importSkillPackage({
            workspaceId: null,
            slug: 'global-skill',
            sourceType: 'BUILT_IN',
            version: '1.0.0',
            publish: true,
            files: [
                {
                    path: 'SKILL.md',
                    content: '---\nname: global-skill\ndescription: Global skill\n---\n',
                },
            ],
        }, 'user_1')

        expect(prismaMock.skillDefinition.upsert).not.toHaveBeenCalled()
        expect(prismaMock.skillDefinition.findFirst).toHaveBeenCalledWith({
            where: {
                workspaceId: null,
                ownerUserId: null,
                slug: 'global-skill',
            },
        })
        expect(prismaMock.skillDefinition.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: null,
                sourceType: 'BUILT_IN',
            }),
        }))
        expect(result.skill.latestPublishedVersionId).toBe('skill_ver_global')
    })

    it('rejects replacing a published version with different content', async () => {
        const now = new Date('2026-05-11T00:00:00.000Z')
        prismaMock.skillDefinition.upsert.mockResolvedValue({
            id: 'skill_def_1',
            workspaceId: 'workspace_1',
            slug: 'portable-skill',
            name: 'portable-skill',
            description: 'Portable workflow',
            sourceType: 'WORKSPACE',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: 'skill_ver_1',
            createdAt: now,
            updatedAt: now,
        })
        prismaMock.skillVersion.findUnique.mockResolvedValue({
            id: 'skill_ver_1',
            skillDefinitionId: 'skill_def_1',
            version: '1.0.0',
            status: 'PUBLISHED',
            contentHash: 'old-hash',
            sourceSnapshot: {},
            manifestSnapshot: {},
            startnoowConfig: null,
            packageStorageRef: null,
            createdById: 'user_1',
            publishedAt: now,
            createdAt: now,
            updatedAt: now,
        })

        await expect(importSkillPackage({
            workspaceId: 'workspace_1',
            sourceType: 'WORKSPACE',
            version: '1.0.0',
            publish: true,
            files: [
                {
                    path: 'SKILL.md',
                    content: '---\nname: portable-skill\ndescription: Changed workflow\n---\n',
                },
            ],
        }, 'user_1')).rejects.toThrow('已发布的 SkillVersion 不可被不同内容覆盖')
    })

    it('rejects a package without root SKILL.md', async () => {
        await expect(importSkillPackage({
            workspaceId: 'workspace_1',
            sourceType: 'WORKSPACE',
            version: '0.1.0',
            publish: false,
            files: [
                {
                    path: 'nested/SKILL.md',
                    content: '---\nname: nope\ndescription: nope\n---',
                },
            ],
        })).rejects.toThrow('SKILL 包必须包含根目录 SKILL.md')
    })

    it('publishes a skill version and marks it as latest', async () => {
        const now = new Date('2026-05-11T00:00:00.000Z')
        prismaMock.skillVersion.findUnique.mockResolvedValue({
            id: 'skill_ver_1',
            skillDefinitionId: 'skill_def_1',
            version: '1.0.0',
            status: 'DRAFT',
            contentHash: 'hash',
            manifestSnapshot: {},
            startnoowConfig: {},
            packageStorageRef: null,
            publishedAt: null,
            createdAt: now,
            updatedAt: now,
            skillDefinition: {
                id: 'skill_def_1',
            },
        })
        prismaMock.skillVersion.update.mockResolvedValue({
            id: 'skill_ver_1',
            skillDefinitionId: 'skill_def_1',
            version: '1.0.0',
            status: 'PUBLISHED',
            contentHash: 'hash',
            manifestSnapshot: {},
            startnoowConfig: {},
            packageStorageRef: null,
            publishedAt: now,
            createdAt: now,
            updatedAt: now,
            skillDefinition: {
                id: 'skill_def_1',
            },
        })
        prismaMock.skillDefinition.update.mockResolvedValue({
            id: 'skill_def_1',
            workspaceId: null,
            slug: 'built-in',
            name: 'built-in',
            description: null,
            sourceType: 'BUILT_IN',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: 'skill_ver_1',
            createdAt: now,
            updatedAt: now,
        })

        const result = await publishSkillVersion('skill_ver_1')

        expect(prismaMock.skillVersion.update).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'skill_ver_1' },
            data: expect.objectContaining({
                status: 'PUBLISHED',
                publishedAt: expect.any(Date),
            }),
        }))
        expect(prismaMock.skillDefinition.update).toHaveBeenCalledWith(expect.objectContaining({
            data: {
                status: 'ACTIVE',
                latestPublishedVersionId: 'skill_ver_1',
            },
        }))
        expect(result.version.status).toBe('PUBLISHED')
    })

    it('returns a skill version workspace id for authorization checks', async () => {
        prismaMock.skillVersion.findUnique.mockResolvedValue({
            skillDefinition: {
                workspaceId: 'workspace_1',
            },
        })

        await expect(getSkillVersionWorkspaceId('skill_ver_1')).resolves.toBe('workspace_1')
    })

    it('does not include test-only fixture packages in built-in backfill', async () => {
        const now = new Date('2026-05-11T00:00:00.000Z')
        prismaMock.skillDefinition.findFirst.mockImplementation(async ({ where }: SkillDefinitionFindFirstArgs) => ({
            id: `skill_def_${where.slug}`,
            workspaceId: null,
            slug: where.slug,
            name: where.slug,
            description: 'Built-in skill',
            sourceType: 'BUILT_IN',
            upstreamUrl: null,
            status: 'ACTIVE',
            latestPublishedVersionId: null,
            createdAt: now,
            updatedAt: now,
        }))
        prismaMock.skillDefinition.update.mockImplementation(async ({ where, data }: SkillDefinitionUpdateArgs) => ({
            id: where.id,
            workspaceId: null,
            slug: String(where.id).replace(/^skill_def_/, ''),
            name: String(where.id).replace(/^skill_def_/, ''),
            description: 'Built-in skill',
            sourceType: 'BUILT_IN',
            upstreamUrl: null,
            status: data.status ?? 'ACTIVE',
            latestPublishedVersionId: data.latestPublishedVersionId ?? null,
            createdAt: now,
            updatedAt: now,
        }))
        prismaMock.skillVersion.findUnique.mockResolvedValue(null)
        prismaMock.skillVersion.create.mockImplementation(async ({ data }: SkillVersionCreateArgs) => ({
            id: `skill_ver_${data.skillDefinitionId}`,
            version: data.version,
            status: data.status,
            contentHash: data.contentHash,
            manifestSnapshot: data.manifestSnapshot,
            startnoowConfig: data.startnoowConfig ?? null,
            packageStorageRef: null,
            publishedAt: data.publishedAt,
            createdAt: now,
            updatedAt: now,
        }))

        const result = await backfillBuiltInSkillPackages({
            publish: false,
        })

        expect(result.imported).toBeGreaterThan(0)
        expect(result.items.map(item => item.skill.slug)).not.toContain('test-portable-skill')
    })
})
