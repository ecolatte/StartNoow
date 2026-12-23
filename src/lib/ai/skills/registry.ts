import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import { z } from 'zod/v4'
import { prisma, type Prisma } from '@/lib/prisma'
import { RuntimeRouteError } from '@/lib/ai/runtime/runtime-errors'

export const SkillSourceTypeSchema = z.enum(['BUILT_IN', 'USER', 'WORKSPACE', 'GITHUB', 'ZIP', 'PASTED'])
export const SkillStatusSchema = z.enum(['ACTIVE', 'ARCHIVED'])
export const SkillVersionStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'])

export const SkillPackageFileSchema = z.object({
    path: z.string().min(1).max(300),
    content: z.string(),
})

export const SkillPackageImportRequestSchema = z.object({
    workspaceId: z.string().min(1).nullable().optional(),
    ownerUserId: z.string().min(1).nullable().optional(),
    slug: z.string().min(1).max(120).optional(),
    sourceType: SkillSourceTypeSchema.default('USER'),
    upstreamUrl: z.string().url().optional(),
    version: z.string().min(1).max(80).default('0.1.0'),
    files: z.array(SkillPackageFileSchema).min(1),
    publish: z.boolean().default(false),
})

export const BuiltInSkillBackfillRequestSchema = z.object({
    skillIds: z.array(z.string().min(1)).optional(),
    publish: z.boolean().default(true),
})

export const SkillListQuerySchema = z.object({
    workspaceId: z.string().min(1).optional(),
    ownerUserId: z.string().min(1).optional(),
    includeBuiltIn: z.coerce.boolean().default(true),
    status: SkillStatusSchema.optional(),
})

export const SkillVersionListQuerySchema = z.object({
    includeArchived: z.coerce.boolean().default(false),
})

export const SkillPublishRequestSchema = z.object({
    versionId: z.string().min(1),
})

export const SkillArchiveRequestSchema = z.discriminatedUnion('targetType', [
    z.object({
        targetType: z.literal('SKILL_DEFINITION'),
        skillDefinitionId: z.string().min(1),
    }),
    z.object({
        targetType: z.literal('SKILL_VERSION'),
        skillVersionId: z.string().min(1),
    }),
])

export const SkillVersionResponseSchema = z.object({
    id: z.string(),
    version: z.string(),
    status: z.string(),
    contentHash: z.string(),
    manifestSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
    startnoowConfig: z.record(z.string(), z.unknown()).nullable().optional(),
    packageStorageRef: z.string().nullable().optional(),
    publishedAt: z.string().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
})

export const SkillDefinitionResponseSchema = z.object({
    id: z.string(),
    workspaceId: z.string().nullable().optional(),
    ownerUserId: z.string().nullable().optional(),
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    sourceType: z.string(),
    upstreamUrl: z.string().nullable().optional(),
    status: z.string(),
    latestPublishedVersionId: z.string().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
    latestPublishedVersion: SkillVersionResponseSchema.nullable().optional(),
})

export const SkillListResponseSchema = z.object({
    items: z.array(SkillDefinitionResponseSchema),
})

export const SkillVersionListResponseSchema = z.object({
    items: z.array(SkillVersionResponseSchema),
})

export const SkillImportResponseSchema = z.object({
    skill: SkillDefinitionResponseSchema,
    version: SkillVersionResponseSchema,
})

export const BuiltInSkillBackfillResponseSchema = z.object({
    imported: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    items: z.array(SkillImportResponseSchema),
})

export const SkillArchiveResponseSchema = z.object({
    skill: SkillDefinitionResponseSchema,
    archivedVersionIds: z.array(z.string()),
    disabledBindingIds: z.array(z.string()),
})

type SkillPackageFile = z.infer<typeof SkillPackageFileSchema>
type SkillPackageImportRequest = z.infer<typeof SkillPackageImportRequestSchema>
type BuiltInSkillBackfillRequest = z.infer<typeof BuiltInSkillBackfillRequestSchema>
type SkillListQuery = z.infer<typeof SkillListQuerySchema>
type SkillVersionListQuery = z.infer<typeof SkillVersionListQuerySchema>
type SkillDefinitionRecord = {
    id: string
    workspaceId: string | null
    ownerUserId: string | null
    slug: string
    name: string
    description: string | null
    sourceType: string
    upstreamUrl: string | null
    status: string
    latestPublishedVersionId: string | null
    createdAt: Date
    updatedAt: Date
}

export type SkillRegistryScope = {
    workspaceId: string | null
    ownerUserId: string | null
    sourceType: string
}

const BUILT_IN_SKILL_PACKAGES_DIR = path.join(process.cwd(), 'src/lib/ai/skills/packages')

function isMissingSkillRegistryTableError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? '')
    return /skill_(definitions|versions)|ai_employee_skill_bindings|skillDefinition|skillVersion|aIEmployeeSkillBinding/i.test(message)
        && /(does not exist|不存在|invalid\s+`prisma\.(skillDefinition|skillVersion|aIEmployeeSkillBinding))/i.test(message)
}

function normalizePackagePath(rawPath: string): string {
    const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (
        !normalized
        || normalized.includes('\0')
        || normalized.split('/').some(part => part === '..' || part === '')
    ) {
        throw new RuntimeRouteError(400, `非法 SKILL 文件路径：${rawPath}`)
    }

    return normalized
}

function stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`
    }

    if (value && typeof value === 'object') {
        return `{${Object.entries(value as Record<string, unknown>)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
            .join(',')}}`
    }

    return JSON.stringify(value)
}

function computeContentHash(files: SkillPackageFile[]): string {
    const hash = createHash('sha256')
    for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
        hash.update(file.path)
        hash.update('\0')
        hash.update(file.content)
        hash.update('\0')
    }
    return hash.digest('hex')
}

function slugifySkillName(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/_/g, '-')
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        || `skill-${Date.now()}`
}

function parseSkillPackage(files: SkillPackageFile[]) {
    const normalizedFiles = files.map(file => ({
        path: normalizePackagePath(file.path),
        content: file.content,
    }))
    const skillFile = normalizedFiles.find(file => file.path === 'SKILL.md')

    if (!skillFile) {
        throw new RuntimeRouteError(400, 'SKILL 包必须包含根目录 SKILL.md')
    }

    const parsed = matter(skillFile.content)
    const manifest = parsed.data as Record<string, unknown>

    if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
        throw new RuntimeRouteError(400, 'SKILL.md frontmatter 缺少 name')
    }

    if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
        throw new RuntimeRouteError(400, 'SKILL.md frontmatter 缺少 description')
    }

    const startnoowConfigFile = normalizedFiles.find(file => file.path === 'startnoow.json')
    let startnoowConfig: Record<string, unknown> | null = null

    if (startnoowConfigFile) {
        try {
            const parsedConfig = JSON.parse(startnoowConfigFile.content)
            if (!parsedConfig || Array.isArray(parsedConfig) || typeof parsedConfig !== 'object') {
                throw new Error('startnoow.json must be an object')
            }
            startnoowConfig = parsedConfig as Record<string, unknown>
        } catch (error) {
            throw new RuntimeRouteError(
                400,
                `startnoow.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`
            )
        }
    }

    return {
        files: normalizedFiles,
        manifest,
        startnoowConfig,
        contentHash: computeContentHash(normalizedFiles),
    }
}

function toPrismaJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(stableStringify(value)) as Prisma.InputJsonValue
}

function toSkillVersionResponse(version: {
    id: string
    version: string
    status: string
    contentHash: string
    manifestSnapshot: Prisma.JsonValue | null
    startnoowConfig: Prisma.JsonValue | null
    packageStorageRef: string | null
    publishedAt: Date | null
    createdAt: Date
    updatedAt: Date
}) {
    return {
        id: version.id,
        version: version.version,
        status: version.status,
        contentHash: version.contentHash,
        manifestSnapshot: version.manifestSnapshot as Record<string, unknown> | null,
        startnoowConfig: version.startnoowConfig as Record<string, unknown> | null,
        packageStorageRef: version.packageStorageRef,
        publishedAt: version.publishedAt?.toISOString() ?? null,
        createdAt: version.createdAt.toISOString(),
        updatedAt: version.updatedAt.toISOString(),
    }
}

function toSkillDefinitionResponse(skill: {
    id: string
    workspaceId: string | null
    ownerUserId: string | null
    slug: string
    name: string
    description: string | null
    sourceType: string
    upstreamUrl: string | null
    status: string
    latestPublishedVersionId: string | null
    createdAt: Date
    updatedAt: Date
    versions?: Array<{
        id: string
        version: string
        status: string
        contentHash: string
        manifestSnapshot: Prisma.JsonValue | null
        startnoowConfig: Prisma.JsonValue | null
        packageStorageRef: string | null
        publishedAt: Date | null
        createdAt: Date
        updatedAt: Date
    }>
}) {
    return {
        id: skill.id,
        workspaceId: skill.workspaceId,
        ownerUserId: skill.ownerUserId,
        slug: skill.slug,
        name: skill.name,
        description: skill.description,
        sourceType: skill.sourceType,
        upstreamUrl: skill.upstreamUrl,
        status: skill.status,
        latestPublishedVersionId: skill.latestPublishedVersionId,
        createdAt: skill.createdAt.toISOString(),
        updatedAt: skill.updatedAt.toISOString(),
        latestPublishedVersion: skill.versions?.[0]
            ? toSkillVersionResponse(skill.versions[0])
            : null,
    }
}

export async function listSkillDefinitions(query: SkillListQuery) {
    const visibilityFilters: Prisma.SkillDefinitionWhereInput[] = [
        ...(query.ownerUserId ? [{ ownerUserId: query.ownerUserId }] : []),
        ...(query.workspaceId ? [{ workspaceId: query.workspaceId }] : []),
        ...(query.includeBuiltIn ? [{ workspaceId: null, ownerUserId: null }] : []),
    ]

    if (visibilityFilters.length === 0) {
        return SkillListResponseSchema.parse({ items: [] })
    }

    const where: Prisma.SkillDefinitionWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        OR: visibilityFilters,
    }

    let items: Awaited<ReturnType<typeof prisma.skillDefinition.findMany>>
    try {
        items = await prisma.skillDefinition.findMany({
            where,
            orderBy: [
                { ownerUserId: 'asc' },
                { workspaceId: 'asc' },
                { slug: 'asc' },
            ],
            include: {
                versions: {
                    where: {
                        status: 'PUBLISHED',
                    },
                    orderBy: [
                        { publishedAt: 'desc' },
                        { createdAt: 'desc' },
                    ],
                    take: 1,
                },
            },
        })
    } catch (error) {
        if (isMissingSkillRegistryTableError(error)) {
            throw new RuntimeRouteError(503, 'SKILL 功能还没有完成初始化，请先完成系统更新后再试。')
        }
        throw error
    }

    return SkillListResponseSchema.parse({
        items: items.map(toSkillDefinitionResponse),
    })
}

export async function listSkillVersions(
    skillDefinitionId: string,
    query: SkillVersionListQuery
) {
    const skill = await prisma.skillDefinition.findUnique({
        where: { id: skillDefinitionId },
        select: { id: true },
    })

    if (!skill) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillDefinition')
    }

    const versions = await prisma.skillVersion.findMany({
        where: {
            skillDefinitionId,
            ...(query.includeArchived ? {} : { status: { not: 'ARCHIVED' } }),
        },
        orderBy: [
            { publishedAt: 'desc' },
            { createdAt: 'desc' },
        ],
    })

    return SkillVersionListResponseSchema.parse({
        items: versions.map(toSkillVersionResponse),
    })
}

async function upsertSkillDefinition(
    tx: Prisma.TransactionClient,
    input: {
        workspaceId: string | null
        ownerUserId: string | null
        slug: string
        name: string
        description: string
        sourceType: string
        upstreamUrl?: string | null
        userId?: string | null
    }
): Promise<SkillDefinitionRecord> {
    if (input.ownerUserId) {
        return tx.skillDefinition.upsert({
            where: {
                ownerUserId_slug: {
                    ownerUserId: input.ownerUserId,
                    slug: input.slug,
                },
            },
            create: {
                workspaceId: null,
                ownerUserId: input.ownerUserId,
                slug: input.slug,
                name: input.name,
                description: input.description,
                sourceType: input.sourceType,
                upstreamUrl: input.upstreamUrl,
                status: 'ACTIVE',
                createdById: input.userId ?? undefined,
            },
            update: {
                name: input.name,
                description: input.description,
                sourceType: input.sourceType,
                upstreamUrl: input.upstreamUrl,
                status: 'ACTIVE',
            },
        })
    }

    if (input.workspaceId) {
        return tx.skillDefinition.upsert({
            where: {
                workspaceId_slug: {
                    workspaceId: input.workspaceId,
                    slug: input.slug,
                },
            },
            create: {
                workspaceId: input.workspaceId,
                ownerUserId: null,
                slug: input.slug,
                name: input.name,
                description: input.description,
                sourceType: input.sourceType,
                upstreamUrl: input.upstreamUrl,
                status: 'ACTIVE',
                createdById: input.userId ?? undefined,
            },
            update: {
                name: input.name,
                description: input.description,
                sourceType: input.sourceType,
                upstreamUrl: input.upstreamUrl,
                status: 'ACTIVE',
            },
        })
    }

    const existing = await tx.skillDefinition.findFirst({
        where: {
            workspaceId: null,
            ownerUserId: null,
            slug: input.slug,
        },
    })

    if (existing) {
        return tx.skillDefinition.update({
            where: {
                id: existing.id,
            },
            data: {
                name: input.name,
                description: input.description,
                sourceType: input.sourceType,
                upstreamUrl: input.upstreamUrl,
                status: 'ACTIVE',
            },
        })
    }

    return tx.skillDefinition.create({
        data: {
            workspaceId: null,
            ownerUserId: null,
            slug: input.slug,
            name: input.name,
            description: input.description,
            sourceType: input.sourceType,
            upstreamUrl: input.upstreamUrl,
            status: 'ACTIVE',
            createdById: input.userId ?? undefined,
        },
    })
}

async function upsertMutableSkillVersion(
    tx: Prisma.TransactionClient,
    input: {
        skillDefinitionId: string
        version: string
        status: string
        contentHash: string
        sourceSnapshot: Prisma.InputJsonValue
        manifestSnapshot: Prisma.InputJsonValue
        startnoowConfig?: Prisma.InputJsonValue
        userId?: string | null
        publishedAt: Date | null
    }
) {
    const existing = await tx.skillVersion.findUnique({
        where: {
            skillDefinitionId_version: {
                skillDefinitionId: input.skillDefinitionId,
                version: input.version,
            },
        },
    })

    if (existing?.status === 'PUBLISHED' && existing.contentHash !== input.contentHash) {
        throw new RuntimeRouteError(
            409,
            '已发布的 SkillVersion 不可被不同内容覆盖，请使用新的 version 导入'
        )
    }

    if (existing?.status === 'PUBLISHED') {
        return existing
    }

    if (existing?.status === 'ARCHIVED') {
        throw new RuntimeRouteError(
            409,
            '已归档的 SkillVersion 不可重新覆盖，请使用新的 version 导入'
        )
    }

    if (existing) {
        return tx.skillVersion.update({
            where: {
                id: existing.id,
            },
            data: {
                status: input.status,
                contentHash: input.contentHash,
                sourceSnapshot: input.sourceSnapshot,
                manifestSnapshot: input.manifestSnapshot,
                startnoowConfig: input.startnoowConfig,
                publishedAt: input.publishedAt,
            },
        })
    }

    return tx.skillVersion.create({
        data: {
            skillDefinitionId: input.skillDefinitionId,
            version: input.version,
            status: input.status,
            contentHash: input.contentHash,
            sourceSnapshot: input.sourceSnapshot,
            manifestSnapshot: input.manifestSnapshot,
            startnoowConfig: input.startnoowConfig,
            createdById: input.userId ?? undefined,
            publishedAt: input.publishedAt,
        },
    })
}

export async function importSkillPackage(
    request: SkillPackageImportRequest,
    userId?: string | null
) {
    const parsedPackage = parseSkillPackage(request.files)
    const workspaceId = request.workspaceId ?? null
    const ownerUserId = request.ownerUserId ?? (
        !workspaceId && request.sourceType !== 'BUILT_IN' ? userId ?? null : null
    )

    if (workspaceId && ownerUserId) {
        throw new RuntimeRouteError(400, 'Skill 不能同时归属于团队和个人')
    }

    if (request.sourceType === 'BUILT_IN' && (workspaceId || ownerUserId)) {
        throw new RuntimeRouteError(400, '内置 Skill 不能归属于团队或个人')
    }

    if (request.sourceType !== 'BUILT_IN' && !workspaceId && !ownerUserId) {
        throw new RuntimeRouteError(400, '导入个人 Skill 需要有效的用户身份')
    }

    const slug = request.slug ? slugifySkillName(request.slug) : slugifySkillName(String(parsedPackage.manifest.name))
    const publishedAt = request.publish ? new Date() : null
    const versionStatus = request.publish ? 'PUBLISHED' : 'DRAFT'

    const result = await prisma.$transaction(async tx => {
        const skill = await upsertSkillDefinition(tx, {
            workspaceId,
            ownerUserId,
            slug,
            name: String(parsedPackage.manifest.name),
            description: String(parsedPackage.manifest.description),
            sourceType: request.sourceType,
            upstreamUrl: request.upstreamUrl,
            userId,
        })

        const version = await upsertMutableSkillVersion(tx, {
            skillDefinitionId: skill.id,
            version: request.version,
            status: versionStatus,
            contentHash: parsedPackage.contentHash,
            sourceSnapshot: toPrismaJson({
                files: parsedPackage.files,
            }),
            manifestSnapshot: toPrismaJson(parsedPackage.manifest),
            startnoowConfig: parsedPackage.startnoowConfig
                ? toPrismaJson(parsedPackage.startnoowConfig)
                : undefined,
            userId,
            publishedAt,
        })

        const updatedSkill = request.publish
            ? await tx.skillDefinition.update({
                where: { id: skill.id },
                data: {
                    latestPublishedVersionId: version.id,
                },
            })
            : skill

        return {
            skill: updatedSkill,
            version,
        }
    })

    return SkillImportResponseSchema.parse({
        skill: toSkillDefinitionResponse(result.skill),
        version: toSkillVersionResponse(result.version),
    })
}

export async function publishSkillVersion(versionId: string) {
    const publishedAt = new Date()

    const result = await prisma.$transaction(async tx => {
        const currentVersion = await tx.skillVersion.findUnique({
            where: { id: versionId },
            include: {
                skillDefinition: true,
            },
        })

        if (!currentVersion) {
            throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
        }

        if (currentVersion.status === 'ARCHIVED') {
            throw new RuntimeRouteError(409, '已归档的 SkillVersion 不能发布')
        }

        const version = currentVersion.status === 'PUBLISHED'
            ? currentVersion
            : await tx.skillVersion.update({
                where: { id: versionId },
                data: {
                    status: 'PUBLISHED',
                    publishedAt: currentVersion.publishedAt ?? publishedAt,
                },
                include: {
                    skillDefinition: true,
                },
            })

        const skill = await tx.skillDefinition.update({
            where: { id: version.skillDefinitionId },
            data: {
                status: 'ACTIVE',
                latestPublishedVersionId: version.id,
            },
        })

        return {
            skill,
            version,
        }
    })

    return SkillImportResponseSchema.parse({
        skill: toSkillDefinitionResponse(result.skill),
        version: toSkillVersionResponse(result.version),
    })
}

export async function getSkillDefinitionScope(skillDefinitionId: string): Promise<SkillRegistryScope> {
    const skill = await prisma.skillDefinition.findUnique({
        where: { id: skillDefinitionId },
        select: {
            workspaceId: true,
            ownerUserId: true,
            sourceType: true,
        },
    })

    if (!skill) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillDefinition')
    }

    return skill
}

export async function getSkillDefinitionWorkspaceId(skillDefinitionId: string): Promise<string | null> {
    const skill = await prisma.skillDefinition.findUnique({
        where: { id: skillDefinitionId },
        select: {
            workspaceId: true,
        },
    })

    if (!skill) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillDefinition')
    }

    return skill.workspaceId
}

export async function getSkillDefinitionOwnerUserId(skillDefinitionId: string): Promise<string | null> {
    const skill = await prisma.skillDefinition.findUnique({
        where: { id: skillDefinitionId },
        select: {
            ownerUserId: true,
        },
    })

    if (!skill) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillDefinition')
    }

    return skill.ownerUserId
}

export async function getSkillVersionScope(versionId: string): Promise<SkillRegistryScope> {
    const version = await prisma.skillVersion.findUnique({
        where: { id: versionId },
        select: {
            skillDefinition: {
                select: {
                    workspaceId: true,
                    ownerUserId: true,
                    sourceType: true,
                },
            },
        },
    })

    if (!version) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
    }

    return version.skillDefinition
}

export async function getSkillVersionWorkspaceId(versionId: string): Promise<string | null> {
    const version = await prisma.skillVersion.findUnique({
        where: { id: versionId },
        select: {
            skillDefinition: {
                select: {
                    workspaceId: true,
                },
            },
        },
    })

    if (!version) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
    }

    return version.skillDefinition.workspaceId
}

export async function getSkillVersionOwnerUserId(versionId: string): Promise<string | null> {
    const version = await prisma.skillVersion.findUnique({
        where: { id: versionId },
        select: {
            skillDefinition: {
                select: {
                    ownerUserId: true,
                },
            },
        },
    })

    if (!version) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
    }

    return version.skillDefinition.ownerUserId
}

export async function archiveSkillDefinition(skillDefinitionId: string) {
    const result = await prisma.$transaction(async tx => {
        const skill = await tx.skillDefinition.update({
            where: { id: skillDefinitionId },
            data: {
                status: 'ARCHIVED',
                latestPublishedVersionId: null,
            },
        })
        const versions = await tx.skillVersion.findMany({
            where: { skillDefinitionId },
            select: { id: true },
        })
        const bindings = await tx.aIEmployeeSkillBinding.findMany({
            where: {
                skillDefinitionId,
                enabled: true,
            },
            select: { id: true },
        })

        await tx.skillVersion.updateMany({
            where: { skillDefinitionId },
            data: { status: 'ARCHIVED' },
        })
        await tx.aIEmployeeSkillBinding.updateMany({
            where: { skillDefinitionId },
            data: { enabled: false },
        })

        return {
            skill,
            archivedVersionIds: versions.map(version => version.id),
            disabledBindingIds: bindings.map(binding => binding.id),
        }
    })

    return SkillArchiveResponseSchema.parse({
        skill: toSkillDefinitionResponse(result.skill),
        archivedVersionIds: result.archivedVersionIds,
        disabledBindingIds: result.disabledBindingIds,
    })
}

export async function archiveSkillVersion(skillVersionId: string) {
    const result = await prisma.$transaction(async tx => {
        const version = await tx.skillVersion.findUnique({
            where: { id: skillVersionId },
            include: { skillDefinition: true },
        })

        if (!version) {
            throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
        }

        await tx.skillVersion.update({
            where: { id: skillVersionId },
            data: { status: 'ARCHIVED' },
        })

        const bindings = await tx.aIEmployeeSkillBinding.findMany({
            where: {
                pinnedVersionId: skillVersionId,
                enabled: true,
            },
            select: { id: true },
        })

        await tx.aIEmployeeSkillBinding.updateMany({
            where: { pinnedVersionId: skillVersionId },
            data: { enabled: false },
        })

        let latestPublishedVersionId = version.skillDefinition.latestPublishedVersionId

        if (latestPublishedVersionId === skillVersionId) {
            const nextLatest = await tx.skillVersion.findFirst({
                where: {
                    skillDefinitionId: version.skillDefinitionId,
                    status: 'PUBLISHED',
                    id: { not: skillVersionId },
                },
                orderBy: [
                    { publishedAt: 'desc' },
                    { createdAt: 'desc' },
                ],
                select: { id: true },
            })
            latestPublishedVersionId = nextLatest?.id ?? null
        }

        const skill = await tx.skillDefinition.update({
            where: { id: version.skillDefinitionId },
            data: { latestPublishedVersionId },
        })

        return {
            skill,
            archivedVersionIds: [skillVersionId],
            disabledBindingIds: bindings.map(binding => binding.id),
        }
    })

    return SkillArchiveResponseSchema.parse({
        skill: toSkillDefinitionResponse(result.skill),
        archivedVersionIds: result.archivedVersionIds,
        disabledBindingIds: result.disabledBindingIds,
    })
}

function readBuiltInSkillPackage(skillId: string): SkillPackageFile[] | null {
    const skillDir = path.join(BUILT_IN_SKILL_PACKAGES_DIR, skillId)
    const skillMdPath = path.join(skillDir, 'SKILL.md')

    if (!fs.existsSync(skillMdPath)) {
        return null
    }

    const files: SkillPackageFile[] = []
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fullPath = path.join(dir, entry.name)
            if (entry.isDirectory()) {
                walk(fullPath)
                continue
            }

            const relativePath = path.relative(skillDir, fullPath).replace(/\\/g, '/')
            files.push({
                path: relativePath,
                content: fs.readFileSync(fullPath, 'utf-8'),
            })
        }
    }

    walk(skillDir)
    return files
}

export async function backfillBuiltInSkillPackages(request: BuiltInSkillBackfillRequest) {
    const skillIds = request.skillIds?.length
        ? request.skillIds
        : fs.readdirSync(BUILT_IN_SKILL_PACKAGES_DIR, { withFileTypes: true })
            .filter(entry => entry.isDirectory())
            .map(entry => entry.name)
    const items: Array<z.infer<typeof SkillImportResponseSchema>> = []
    let skipped = 0

    for (const skillId of skillIds) {
        const files = readBuiltInSkillPackage(skillId)
        if (!files) {
            skipped += 1
            continue
        }

        const parsedPackage = parseSkillPackage(files)
        const version =
            typeof parsedPackage.manifest.version === 'string' && parsedPackage.manifest.version
                ? parsedPackage.manifest.version
                : '1.0.0'

        items.push(await importSkillPackage({
            workspaceId: null,
            slug: skillId,
            sourceType: 'BUILT_IN',
            version,
            files,
            publish: request.publish,
        }))
    }

    return BuiltInSkillBackfillResponseSchema.parse({
        imported: items.length,
        skipped,
        items,
    })
}
