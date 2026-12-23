import { z } from 'zod/v4'
import { prisma, type Prisma } from '@/lib/prisma'
import { RuntimeRouteError } from '@/lib/ai/runtime/runtime-errors'

export const SkillBindingResolutionModeSchema = z.enum(['FOLLOW_PUBLISHED', 'PINNED'])

export const EmployeeSkillBindingListQuerySchema = z.object({
    includeDisabled: z.coerce.boolean().default(false),
})

export const UpsertEmployeeSkillBindingRequestSchema = z.object({
    skillDefinitionId: z.string().min(1),
    resolutionMode: SkillBindingResolutionModeSchema.default('FOLLOW_PUBLISHED'),
    pinnedVersionId: z.string().min(1).nullable().optional(),
    enabled: z.boolean().default(true),
    priority: z.number().int().min(0).max(10_000).default(0),
    config: z.record(z.string(), z.unknown()).nullable().optional(),
})

export const UpdateEmployeeSkillBindingRequestSchema = z.object({
    resolutionMode: SkillBindingResolutionModeSchema.optional(),
    pinnedVersionId: z.string().min(1).nullable().optional(),
    enabled: z.boolean().optional(),
    priority: z.number().int().min(0).max(10_000).optional(),
    config: z.record(z.string(), z.unknown()).nullable().optional(),
}).refine(
    value => Object.keys(value).length > 0,
    '至少需要提供一个要更新的字段'
)

export const EmployeeSkillBindingResponseSchema = z.object({
    id: z.string(),
    employeeId: z.string(),
    skillDefinitionId: z.string(),
    pinnedVersionId: z.string().nullable().optional(),
    resolutionMode: z.string(),
    enabled: z.boolean(),
    priority: z.number(),
    config: z.record(z.string(), z.unknown()).nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
    skillDefinition: z.object({
        id: z.string(),
        workspaceId: z.string().nullable().optional(),
        slug: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        sourceType: z.string(),
        status: z.string(),
        latestPublishedVersionId: z.string().nullable().optional(),
    }).optional(),
    pinnedVersion: z.object({
        id: z.string(),
        version: z.string(),
        status: z.string(),
        contentHash: z.string(),
    }).nullable().optional(),
})

export const EmployeeSkillBindingListResponseSchema = z.object({
    items: z.array(EmployeeSkillBindingResponseSchema),
})

export const EmployeeSkillBindingMutationResponseSchema = z.object({
    binding: EmployeeSkillBindingResponseSchema,
})

type EmployeeSkillBindingListQuery = z.infer<typeof EmployeeSkillBindingListQuerySchema>
type UpsertEmployeeSkillBindingRequest = z.infer<typeof UpsertEmployeeSkillBindingRequestSchema>
type UpdateEmployeeSkillBindingRequest = z.infer<typeof UpdateEmployeeSkillBindingRequestSchema>

type BindingRecord = {
    id: string
    employeeId: string
    skillDefinitionId: string
    pinnedVersionId: string | null
    resolutionMode: string
    enabled: boolean
    priority: number
    config: Prisma.JsonValue | null
    createdAt: Date
    updatedAt: Date
    skillDefinition?: {
        id: string
        workspaceId: string | null
        slug: string
        name: string
        description: string | null
        sourceType: string
        status: string
        latestPublishedVersionId: string | null
    }
    pinnedVersion?: {
        id: string
        version: string
        status: string
        contentHash: string
    } | null
}

function asRecord(value: Prisma.JsonValue | null): Record<string, unknown> | null {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        return null
    }

    return value as Record<string, unknown>
}

function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue | undefined {
    if (value === undefined) {
        return undefined
    }

    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

function toBindingResponse(binding: BindingRecord) {
    return EmployeeSkillBindingResponseSchema.parse({
        id: binding.id,
        employeeId: binding.employeeId,
        skillDefinitionId: binding.skillDefinitionId,
        pinnedVersionId: binding.pinnedVersionId,
        resolutionMode: binding.resolutionMode,
        enabled: binding.enabled,
        priority: binding.priority,
        config: asRecord(binding.config),
        createdAt: binding.createdAt.toISOString(),
        updatedAt: binding.updatedAt.toISOString(),
        skillDefinition: binding.skillDefinition,
        pinnedVersion: binding.pinnedVersion ?? null,
    })
}

async function loadEmployee(employeeId: string) {
    const employee = await prisma.aiEmployee.findUnique({
        where: { id: employeeId },
        select: {
            id: true,
            workspaceId: true,
        },
    })

    if (!employee) {
        throw new RuntimeRouteError(404, '未找到对应的 AI Employee')
    }

    return employee
}

async function validateSkillForEmployee(
    employeeId: string,
    skillDefinitionId: string,
    pinnedVersionId?: string | null
) {
    const employee = await loadEmployee(employeeId)
    const skill = await prisma.skillDefinition.findUnique({
        where: { id: skillDefinitionId },
        select: {
            id: true,
            workspaceId: true,
            status: true,
        },
    })

    if (!skill) {
        throw new RuntimeRouteError(404, '未找到对应的 SkillDefinition')
    }

    if (skill.status !== 'ACTIVE') {
        throw new RuntimeRouteError(409, '只能绑定 ACTIVE 状态的 SkillDefinition')
    }

    if (skill.workspaceId && skill.workspaceId !== employee.workspaceId) {
        throw new RuntimeRouteError(403, '该 SkillDefinition 不属于当前 AI Employee 的工作区')
    }

    if (pinnedVersionId) {
        const version = await prisma.skillVersion.findUnique({
            where: { id: pinnedVersionId },
            select: {
                id: true,
                skillDefinitionId: true,
                status: true,
            },
        })

        if (!version) {
            throw new RuntimeRouteError(404, '未找到对应的 SkillVersion')
        }

        if (version.skillDefinitionId !== skillDefinitionId) {
            throw new RuntimeRouteError(400, 'pinnedVersionId 不属于指定 SkillDefinition')
        }

        if (version.status !== 'PUBLISHED') {
            throw new RuntimeRouteError(409, '只能 pin 已发布的 SkillVersion')
        }
    }

    return employee
}

export async function getEmployeeWorkspaceId(employeeId: string): Promise<string> {
    return (await loadEmployee(employeeId)).workspaceId
}

export async function getEmployeeSkillBindingWorkspaceId(bindingId: string): Promise<string> {
    const binding = await prisma.aIEmployeeSkillBinding.findUnique({
        where: { id: bindingId },
        select: {
            employee: {
                select: {
                    workspaceId: true,
                },
            },
        },
    })

    if (!binding) {
        throw new RuntimeRouteError(404, '未找到对应的 AIEmployeeSkillBinding')
    }

    return binding.employee.workspaceId
}

export async function listEmployeeSkillBindings(
    employeeId: string,
    query: EmployeeSkillBindingListQuery
) {
    await loadEmployee(employeeId)

    const bindings = await prisma.aIEmployeeSkillBinding.findMany({
        where: {
            employeeId,
            ...(query.includeDisabled ? {} : { enabled: true }),
        },
        orderBy: [
            { priority: 'asc' },
            { createdAt: 'asc' },
        ],
        include: {
            skillDefinition: {
                select: {
                    id: true,
                    workspaceId: true,
                    slug: true,
                    name: true,
                    description: true,
                    sourceType: true,
                    status: true,
                    latestPublishedVersionId: true,
                },
            },
            pinnedVersion: {
                select: {
                    id: true,
                    version: true,
                    status: true,
                    contentHash: true,
                },
            },
        },
    })

    return EmployeeSkillBindingListResponseSchema.parse({
        items: bindings.map(toBindingResponse),
    })
}

export async function upsertEmployeeSkillBinding(
    employeeId: string,
    payload: UpsertEmployeeSkillBindingRequest
) {
    await validateSkillForEmployee(
        employeeId,
        payload.skillDefinitionId,
        payload.resolutionMode === 'PINNED' ? payload.pinnedVersionId : null
    )

    const pinnedVersionId = payload.resolutionMode === 'PINNED'
        ? payload.pinnedVersionId ?? null
        : null

    if (payload.resolutionMode === 'PINNED' && !pinnedVersionId) {
        throw new RuntimeRouteError(400, 'PINNED 绑定必须提供 pinnedVersionId')
    }

    const binding = await prisma.aIEmployeeSkillBinding.upsert({
        where: {
            employeeId_skillDefinitionId: {
                employeeId,
                skillDefinitionId: payload.skillDefinitionId,
            },
        },
        create: {
            employeeId,
            skillDefinitionId: payload.skillDefinitionId,
            resolutionMode: payload.resolutionMode,
            pinnedVersionId,
            enabled: payload.enabled,
            priority: payload.priority,
            config: toPrismaJsonValue(payload.config ?? null),
        },
        update: {
            resolutionMode: payload.resolutionMode,
            pinnedVersionId,
            enabled: payload.enabled,
            priority: payload.priority,
            config: toPrismaJsonValue(payload.config ?? null),
        },
        include: {
            skillDefinition: {
                select: {
                    id: true,
                    workspaceId: true,
                    slug: true,
                    name: true,
                    description: true,
                    sourceType: true,
                    status: true,
                    latestPublishedVersionId: true,
                },
            },
            pinnedVersion: {
                select: {
                    id: true,
                    version: true,
                    status: true,
                    contentHash: true,
                },
            },
        },
    })

    return EmployeeSkillBindingMutationResponseSchema.parse({
        binding: toBindingResponse(binding),
    })
}

export async function updateEmployeeSkillBinding(
    bindingId: string,
    payload: UpdateEmployeeSkillBindingRequest
) {
    const existing = await prisma.aIEmployeeSkillBinding.findUnique({
        where: { id: bindingId },
        select: {
            id: true,
            employeeId: true,
            skillDefinitionId: true,
            resolutionMode: true,
            pinnedVersionId: true,
        },
    })

    if (!existing) {
        throw new RuntimeRouteError(404, '未找到对应的 AIEmployeeSkillBinding')
    }

    const resolutionMode = payload.resolutionMode ?? existing.resolutionMode
    const pinnedVersionId = resolutionMode === 'PINNED'
        ? payload.pinnedVersionId ?? existing.pinnedVersionId
        : null

    if (resolutionMode === 'PINNED' && !pinnedVersionId) {
        throw new RuntimeRouteError(400, 'PINNED 绑定必须提供 pinnedVersionId')
    }

    await validateSkillForEmployee(existing.employeeId, existing.skillDefinitionId, pinnedVersionId)

    const binding = await prisma.aIEmployeeSkillBinding.update({
        where: { id: bindingId },
        data: {
            ...(payload.resolutionMode !== undefined ? { resolutionMode } : {}),
            ...(payload.pinnedVersionId !== undefined || resolutionMode !== existing.resolutionMode
                ? { pinnedVersionId }
                : {}),
            ...(payload.enabled !== undefined ? { enabled: payload.enabled } : {}),
            ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
            ...(payload.config !== undefined ? { config: toPrismaJsonValue(payload.config) } : {}),
        },
        include: {
            skillDefinition: {
                select: {
                    id: true,
                    workspaceId: true,
                    slug: true,
                    name: true,
                    description: true,
                    sourceType: true,
                    status: true,
                    latestPublishedVersionId: true,
                },
            },
            pinnedVersion: {
                select: {
                    id: true,
                    version: true,
                    status: true,
                    contentHash: true,
                },
            },
        },
    })

    return EmployeeSkillBindingMutationResponseSchema.parse({
        binding: toBindingResponse(binding),
    })
}

export async function disableEmployeeSkillBinding(bindingId: string) {
    const binding = await prisma.aIEmployeeSkillBinding.update({
        where: { id: bindingId },
        data: {
            enabled: false,
        },
        include: {
            skillDefinition: {
                select: {
                    id: true,
                    workspaceId: true,
                    slug: true,
                    name: true,
                    description: true,
                    sourceType: true,
                    status: true,
                    latestPublishedVersionId: true,
                },
            },
            pinnedVersion: {
                select: {
                    id: true,
                    version: true,
                    status: true,
                    contentHash: true,
                },
            },
        },
    })

    return EmployeeSkillBindingMutationResponseSchema.parse({
        binding: toBindingResponse(binding),
    })
}
