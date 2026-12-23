import { Prisma, prisma } from '@/lib/prisma'
import { RuntimeRouteError } from './runtime-errors'
import type { SkillResolution, SkillResolver } from './skill-resolver'
import type { ExecutionThreadRef, RunIntent } from './types'

type RuntimeDbClient = Prisma.TransactionClient | typeof prisma
type SkillVersionRecord = {
    id: string
    version: string
    status: string
    contentHash: string
    manifestSnapshot: Prisma.JsonValue | null
    startnoowConfig: Prisma.JsonValue | null
    packageStorageRef: string | null
    sourceSnapshot: Prisma.JsonValue
}
type SkillDefinitionRecord = {
    id: string
    workspaceId: string | null
    ownerUserId: string | null
    slug: string
    name: string
    description: string | null
    sourceType: string
    upstreamUrl: string | null
    latestPublishedVersionId: string | null
    versions: SkillVersionRecord[]
}
type RuntimeDbWithSkillRegistry = RuntimeDbClient & {
    skillDefinition?: {
        findMany: (args: unknown) => Promise<SkillDefinitionRecord[]>
    }
    runtimeProfile?: {
        findUnique: (args: unknown) => Promise<{ defaultSkillBindings: Prisma.JsonValue | null } | null>
    }
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | undefined {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        return undefined
    }

    return value as Record<string, unknown>
}

function getSkillScope(skill: Pick<SkillDefinitionRecord, 'ownerUserId'>): 'system' | 'user' {
    return skill.ownerUserId ? 'user' : 'system'
}

function toAvailableSkill(skill: SkillDefinitionRecord, version: SkillVersionRecord) {
    return {
        skillDefinitionId: skill.id,
        skillVersionId: version.id,
        slug: skill.slug,
        name: skill.name,
        description: skill.description,
        scope: getSkillScope(skill),
        ownerUserId: skill.ownerUserId,
        sourceType: skill.sourceType,
        upstreamUrl: skill.upstreamUrl,
        version: version.version,
        contentHash: version.contentHash,
        manifest: asRecord(version.manifestSnapshot) ?? {},
        startnoowConfig: asRecord(version.startnoowConfig) ?? {},
        packageStorageRef: version.packageStorageRef,
    }
}

function toLibrarySkill(skill: SkillDefinitionRecord, version: SkillVersionRecord) {
    const availableSkill = toAvailableSkill(skill, version)

    return {
        ...availableSkill,
    }
}

function toResolvedBinding(skill: SkillDefinitionRecord, version: SkillVersionRecord) {
    return {
        skillDefinitionId: skill.id,
        skillVersionId: version.id,
        slug: skill.slug,
        scope: getSkillScope(skill),
        ownerUserId: skill.ownerUserId,
        sourceType: skill.sourceType,
        resolutionMode: 'LATEST_PUBLISHED',
        priority: skill.ownerUserId ? 100 : 0,
        config: asRecord(version.startnoowConfig) ?? {},
        contentHash: version.contentHash,
    }
}

function latestPublishedVersion(skill: SkillDefinitionRecord): SkillVersionRecord | null {
    return skill.versions[0] ?? null
}

function buildSkillSnapshot(input: {
    skillOwnerUserId: string | null
    skills: SkillDefinitionRecord[]
}) {
    const system = []
    const user = []
    const availableSkills = []
    const resolvedBindings = []

    for (const skill of input.skills) {
        const version = latestPublishedVersion(skill)
        if (!version) {
            continue
        }

        const librarySkill = toLibrarySkill(skill, version)
        const availableSkill = toAvailableSkill(skill, version)
        const resolvedBinding = toResolvedBinding(skill, version)

        if (skill.ownerUserId) {
            user.push(librarySkill)
        } else {
            system.push(librarySkill)
        }

        availableSkills.push(availableSkill)
        resolvedBindings.push(resolvedBinding)
    }

    return {
        source: 'system_and_user_skill_libraries',
        skillOwnerUserId: input.skillOwnerUserId,
        libraries: {
            system,
            user,
        },
        availableSkills,
        resolvedBindings,
    }
}

export class PrismaSkillResolver implements SkillResolver {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async resolve(intent: RunIntent, _executionThreadRef: ExecutionThreadRef): Promise<SkillResolution> {
        void _executionThreadRef
        const dbWithSkillRegistry = this.db as RuntimeDbWithSkillRegistry

        if (dbWithSkillRegistry.skillDefinition) {
            const skillOwnerUserId = intent.skillOwnerUserId ?? null
            const skills = await dbWithSkillRegistry.skillDefinition.findMany({
                where: {
                    status: 'ACTIVE',
                    OR: [
                        {
                            workspaceId: null,
                            ownerUserId: null,
                        },
                        ...(skillOwnerUserId
                            ? [{
                                ownerUserId: skillOwnerUserId,
                            }]
                            : []),
                    ],
                },
                orderBy: [
                    { ownerUserId: 'asc' },
                    { slug: 'asc' },
                ],
                select: {
                    id: true,
                    workspaceId: true,
                    ownerUserId: true,
                    slug: true,
                    name: true,
                    description: true,
                    sourceType: true,
                    upstreamUrl: true,
                    latestPublishedVersionId: true,
                    versions: {
                        where: {
                            status: 'PUBLISHED',
                        },
                        orderBy: [
                            { publishedAt: 'desc' },
                            { createdAt: 'desc' },
                        ],
                        take: 1,
                        select: {
                            id: true,
                            version: true,
                            status: true,
                            contentHash: true,
                            manifestSnapshot: true,
                            startnoowConfig: true,
                            packageStorageRef: true,
                            sourceSnapshot: true,
                        },
                    },
                },
            })

            return {
                skillSnapshot: buildSkillSnapshot({
                    skillOwnerUserId,
                    skills,
                }),
            }
        }

        const runtimeProfile = await dbWithSkillRegistry.runtimeProfile?.findUnique({
            where: {
                id: intent.runtimeProfileId,
            },
            select: {
                defaultSkillBindings: true,
            },
        })

        if (!runtimeProfile) {
            throw new RuntimeRouteError(404, '未找到对应的 RuntimeProfile，无法解析 skill snapshot')
        }

        return {
            skillSnapshot: asRecord(runtimeProfile.defaultSkillBindings) ?? {},
        }
    }
}
