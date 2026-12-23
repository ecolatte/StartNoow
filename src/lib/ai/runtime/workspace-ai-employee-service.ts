import { Prisma, prisma } from '@/lib/prisma'
import { DEFAULT_PERMISSION_PRESET, type PermissionPreset } from './permission-preset'

type RuntimeDbClient = Prisma.TransactionClient | typeof prisma

type WorkspaceAiEmployeeRecord = {
    id: string
    workspaceId: string
    code: string
    name: string
    roleTitle: string | null
    description: string | null
    persona: Prisma.JsonValue | null
    status: string
    defaultRuntimeProfileId: string | null
    defaultPermissionPreset: string | null
    maxConcurrency: number
}

type WorkspaceAiEmployeeStatus = 'ACTIVE' | 'INACTIVE'

type DefaultWorkspaceAiEmployeeTemplate = {
    roleId: 'project-manager' | 'ai-rd-engineer'
    code: string
    name: string
    roleTitle: string
    description: string
    defaultPermissionPreset: PermissionPreset
    aliases: string[]
    legacyNames: string[]
    legacyRoleTitles: string[]
}

type WorkspaceAiEmployeeMatch = {
    employee: WorkspaceAiEmployeeRecord | null
    template: DefaultWorkspaceAiEmployeeTemplate | null
}

const ACTIVE_EMPLOYEE_SELECT = {
    id: true,
    workspaceId: true,
    code: true,
    name: true,
    roleTitle: true,
    description: true,
    persona: true,
    status: true,
    defaultRuntimeProfileId: true,
    defaultPermissionPreset: true,
    maxConcurrency: true,
} as const

const DEFAULT_WORKSPACE_AI_EMPLOYEE_TEMPLATES: DefaultWorkspaceAiEmployeeTemplate[] = [
    {
        roleId: 'project-manager',
        code: 'ai-project-manager',
        name: '陆行舟',
        roleTitle: 'AI项目经理',
        description: '负责项目规划、任务拆解、风险识别与研发任务交接的核心智能成员。',
        defaultPermissionPreset: DEFAULT_PERMISSION_PRESET,
        aliases: [
            'project-manager',
            'ai-project-manager',
            'ai_pm',
            'ai项目经理',
            '项目经理',
            '陆行舟',
            'sophia',
            'sophia-project-manager',
            'sophia-ai-project-manager',
        ],
        legacyNames: [
            'Sophia',
            'Sophia - 项目经理',
            'Sophia - AI项目经理',
            'Sophia - 智能项目经理',
        ],
        legacyRoleTitles: [
            '智能项目经理',
        ],
    },
    {
        roleId: 'ai-rd-engineer',
        code: 'ai-rd-engineer',
        name: '沈砚之',
        roleTitle: 'AI研发工程师',
        description: '负责技术方案、执行任务转译、本地执行协作与结果写回的核心智能成员。',
        defaultPermissionPreset: DEFAULT_PERMISSION_PRESET,
        aliases: [
            'ai-rd-engineer',
            'airdengineer',
            'ai_rd_engineer',
            'tech-architect',
            'ai研发工程师',
            '研发工程师',
            '技术架构师',
            '沈砚之',
            'david',
            'david-ai-rd-engineer',
        ],
        legacyNames: [
            'David',
            'David - 技术架构师',
            'David - AI研发工程师',
            'David - 智能研发工程师',
        ],
        legacyRoleTitles: [
            '智能研发工程师',
        ],
    },
]

const WORKSPACE_AI_EMPLOYEE_STATUS_SET = new Set<WorkspaceAiEmployeeStatus>([
    'ACTIVE',
    'INACTIVE',
])
const MAX_AI_EMPLOYEE_CONCURRENCY = 8

function normalizeAiEmployeeReference(value: string | null | undefined): string {
    return (value ?? '')
        .trim()
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\s_\-–—./:()]+/g, '')
}

function normalizeTextInput(value: string | null | undefined): string {
    return (value ?? '').trim()
}

function normalizeOptionalTextInput(value: string | null | undefined): string | null {
    const normalized = normalizeTextInput(value)
    return normalized.length > 0 ? normalized : null
}

function createDefaultEmployeePersona(roleId: DefaultWorkspaceAiEmployeeTemplate['roleId']): Prisma.JsonObject {
    return roleId === 'project-manager'
        ? {
            tone: 'professional',
            communicationStyle: 'structured',
        }
        : {
            tone: 'technical',
            communicationStyle: 'structured',
        }
}

function isLegacyTemplateValue(
    value: string | null | undefined,
    legacyValues: string[]
): boolean {
    const normalizedValue = normalizeAiEmployeeReference(value)
    return normalizedValue.length > 0 && legacyValues.some((legacyValue) =>
        normalizeAiEmployeeReference(legacyValue) === normalizedValue
    )
}

function buildDefaultTemplateSyncData(
    employee: WorkspaceAiEmployeeRecord,
    template: DefaultWorkspaceAiEmployeeTemplate
): {
    name: string
    roleTitle: string
    description: string
} | null {
    const shouldSyncName = !normalizeTextInput(employee.name)
        || isLegacyTemplateValue(employee.name, template.legacyNames)
    const shouldSyncRoleTitle = !normalizeTextInput(employee.roleTitle)
        || isLegacyTemplateValue(employee.roleTitle, template.legacyRoleTitles)
    const shouldSyncDescription = normalizeOptionalTextInput(employee.description) === null
        || normalizeOptionalTextInput(employee.description) === template.description

    const nextData = {
        name: shouldSyncName ? template.name : employee.name,
        roleTitle: shouldSyncRoleTitle ? template.roleTitle : normalizeTextInput(employee.roleTitle),
        description: shouldSyncDescription ? template.description : normalizeTextInput(employee.description),
    }

    return normalizeTextInput(nextData.name) === normalizeTextInput(employee.name)
        && normalizeTextInput(nextData.roleTitle) === normalizeTextInput(employee.roleTitle)
        && normalizeTextInput(nextData.description) === normalizeTextInput(employee.description)
        ? null
        : nextData
}

function normalizeAiEmployeeCodeInput(value: string | null | undefined): string {
    return normalizeTextInput(value)
        .toLowerCase()
        .replace(/[_\s]+/g, '-')
}

function validateAiEmployeeCode(code: string): string {
    if (!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/.test(code)) {
        throw new Error('智能成员代号仅支持小写字母、数字和连字符，且长度需在 2 到 64 个字符之间')
    }

    return code
}

function validateAiEmployeeMaxConcurrency(value: number): number {
    if (!Number.isInteger(value) || value < 1 || value > MAX_AI_EMPLOYEE_CONCURRENCY) {
        throw new Error(`智能成员最大并发需为 1 到 ${MAX_AI_EMPLOYEE_CONCURRENCY} 之间的整数`)
    }

    return value
}

function validateAiEmployeeStatus(value: string): WorkspaceAiEmployeeStatus {
    if (!WORKSPACE_AI_EMPLOYEE_STATUS_SET.has(value as WorkspaceAiEmployeeStatus)) {
        throw new Error('智能成员状态不合法')
    }

    return value as WorkspaceAiEmployeeStatus
}

export function isDefaultWorkspaceAiEmployeeCode(code: string | null | undefined): boolean {
    const normalizedCode = normalizeAiEmployeeReference(code)
    return DEFAULT_WORKSPACE_AI_EMPLOYEE_TEMPLATES.some((template) =>
        normalizeAiEmployeeReference(template.code) === normalizedCode
    )
}

export function isDefaultWorkspaceRdEngineerCode(code: string | null | undefined): boolean {
    return normalizeAiEmployeeReference(code) === normalizeAiEmployeeReference('ai-rd-engineer')
}

function getTemplateAliases(template: DefaultWorkspaceAiEmployeeTemplate): Set<string> {
    return new Set(
        [
            template.roleId,
            template.code,
            template.name,
            template.roleTitle,
            ...template.aliases,
        ]
            .map(normalizeAiEmployeeReference)
            .filter((value) => value.length > 0)
    )
}

function findTemplateByReference(values: string[]): DefaultWorkspaceAiEmployeeTemplate | null {
    const normalizedValues = values
        .map(normalizeAiEmployeeReference)
        .filter((value) => value.length > 0)

    if (normalizedValues.length === 0) {
        return null
    }

    for (const template of DEFAULT_WORKSPACE_AI_EMPLOYEE_TEMPLATES) {
        const aliases = getTemplateAliases(template)
        if (normalizedValues.some((value) => aliases.has(value))) {
            return template
        }
    }

    return null
}

function findEmployeeForTemplate(
    employees: WorkspaceAiEmployeeRecord[],
    template: DefaultWorkspaceAiEmployeeTemplate
): WorkspaceAiEmployeeRecord | null {
    const normalizedTemplateCode = normalizeAiEmployeeReference(template.code)
    const normalizedRoleTitle = normalizeAiEmployeeReference(template.roleTitle)

    return employees.find((employee) =>
        normalizeAiEmployeeReference(employee.code) === normalizedTemplateCode
    ) ?? employees.find((employee) =>
        normalizeAiEmployeeReference(employee.roleTitle) === normalizedRoleTitle
    ) ?? employees.find((employee) =>
        normalizeAiEmployeeReference(employee.name).includes(normalizedRoleTitle)
    ) ?? null
}

function findEmployeeByReference(
    employees: WorkspaceAiEmployeeRecord[],
    values: string[]
): WorkspaceAiEmployeeRecord | null {
    const normalizedValues = values
        .map(normalizeAiEmployeeReference)
        .filter((value) => value.length > 0)

    for (const value of normalizedValues) {
        const employee = employees.find((candidate) => (
            normalizeAiEmployeeReference(candidate.id) === value
            || normalizeAiEmployeeReference(candidate.code) === value
            || normalizeAiEmployeeReference(candidate.name) === value
            || normalizeAiEmployeeReference(candidate.roleTitle) === value
        ))

        if (employee) {
            return employee
        }
    }

    const template = findTemplateByReference(values)
    return template ? findEmployeeForTemplate(employees, template) : null
}

async function listWorkspaceAiEmployees(
    workspaceId: string,
    db: RuntimeDbClient
): Promise<WorkspaceAiEmployeeRecord[]> {
    return db.aiEmployee.findMany({
        where: {
            workspaceId,
        },
        select: ACTIVE_EMPLOYEE_SELECT,
        orderBy: [
            { createdAt: 'asc' },
            { name: 'asc' },
        ],
    }) as Promise<WorkspaceAiEmployeeRecord[]>
}

export async function ensureWorkspaceDefaultAiEmployees(
    input: {
        workspaceId: string
        createdById?: string | null
    },
    db: RuntimeDbClient = prisma
): Promise<{
    createdCount: number
    reactivatedCount: number
    unchangedCount: number
    updatedCount: number
    employees: WorkspaceAiEmployeeRecord[]
}> {
    const existingEmployees = await listWorkspaceAiEmployees(input.workspaceId, db)

    let createdCount = 0
    let reactivatedCount = 0
    let unchangedCount = 0
    let updatedCount = 0

    for (const template of DEFAULT_WORKSPACE_AI_EMPLOYEE_TEMPLATES) {
        const matchedEmployee = findEmployeeForTemplate(existingEmployees, template)
        if (matchedEmployee?.status === 'ACTIVE') {
            const syncData = buildDefaultTemplateSyncData(matchedEmployee, template)
            if (syncData) {
                await db.aiEmployee.update({
                    where: {
                        id: matchedEmployee.id,
                    },
                    data: {
                        name: syncData.name,
                        roleTitle: syncData.roleTitle,
                        description: syncData.description,
                        ...(matchedEmployee.persona ? {} : {
                            persona: createDefaultEmployeePersona(template.roleId),
                        }),
                    },
                })
                updatedCount += 1
            }
            unchangedCount += 1
            continue
        }

        if (matchedEmployee) {
            const syncData = buildDefaultTemplateSyncData(matchedEmployee, template) ?? {
                name: matchedEmployee.name,
                roleTitle: normalizeTextInput(matchedEmployee.roleTitle) || template.roleTitle,
                description: normalizeTextInput(matchedEmployee.description) || template.description,
            }

            await db.aiEmployee.update({
                where: {
                    id: matchedEmployee.id,
                },
                data: {
                    status: 'ACTIVE',
                    name: syncData.name,
                    roleTitle: syncData.roleTitle,
                    description: syncData.description,
                    defaultPermissionPreset: matchedEmployee.defaultPermissionPreset ?? template.defaultPermissionPreset,
                    ...(matchedEmployee.persona ? {} : {
                        persona: createDefaultEmployeePersona(template.roleId),
                    }),
                },
            })
            reactivatedCount += 1
            continue
        }

        await db.aiEmployee.create({
            data: {
                workspaceId: input.workspaceId,
                code: template.code,
                name: template.name,
                roleTitle: template.roleTitle,
                description: template.description,
                status: 'ACTIVE',
                defaultPermissionPreset: template.defaultPermissionPreset,
                maxConcurrency: 1,
                createdById: input.createdById ?? null,
            },
        })
        createdCount += 1
    }

    const employees = await listWorkspaceAiEmployees(input.workspaceId, db)

    return {
        createdCount,
        reactivatedCount,
        unchangedCount,
        updatedCount,
        employees,
    }
}

export async function resolveWorkspaceAiEmployeeReference(
    input: {
        workspaceId: string
        targetAiEmployeeId?: string | null
        targetAiEmployeeName?: string | null
        createdById?: string | null
    },
    db: RuntimeDbClient = prisma
): Promise<WorkspaceAiEmployeeMatch> {
    const references = [
        input.targetAiEmployeeId,
        input.targetAiEmployeeName,
    ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0)

    const activeEmployees = (await listWorkspaceAiEmployees(input.workspaceId, db))
        .filter((employee) => employee.status === 'ACTIVE')
    const matchedEmployee = findEmployeeByReference(activeEmployees, references)
    if (matchedEmployee) {
        return {
            employee: matchedEmployee,
            template: findTemplateByReference(references),
        }
    }

    const template = findTemplateByReference(references)
    if (!template) {
        return {
            employee: null,
            template: null,
        }
    }

    const ensured = await ensureWorkspaceDefaultAiEmployees({
        workspaceId: input.workspaceId,
        createdById: input.createdById ?? null,
    }, db)
    const ensuredEmployee = findEmployeeForTemplate(
        ensured.employees.filter((employee) => employee.status === 'ACTIVE'),
        template
    )

    return {
        employee: ensuredEmployee,
        template,
    }
}

export async function updateWorkspaceAiEmployeeDefaultRuntimeProfileBinding(
    input: {
        workspaceId: string
        employeeId: string
        runtimeProfileId?: string | null
    },
    db: RuntimeDbClient = prisma
): Promise<{
    employeeId: string
    defaultRuntimeProfileId: string | null
}> {
    const employee = await db.aiEmployee.findFirst({
        where: {
            id: input.employeeId,
            workspaceId: input.workspaceId,
            status: 'ACTIVE',
        },
        select: {
            id: true,
            code: true,
        },
    })

    if (!employee) {
        throw new Error('目标智能成员不存在或不可用')
    }

    if (!isDefaultWorkspaceRdEngineerCode(employee.code)) {
        throw new Error('只有智能研发工程师需要设置默认运行方式')
    }

    const normalizedRuntimeProfileId = input.runtimeProfileId?.trim() || null

    if (normalizedRuntimeProfileId) {
        const runtimeProfile = await db.runtimeProfile.findFirst({
            where: {
                id: normalizedRuntimeProfileId,
                workspaceId: input.workspaceId,
                status: 'ACTIVE',
                usageType: 'EXECUTION',
            },
            select: {
                id: true,
            },
        })

        if (!runtimeProfile) {
            throw new Error('所选默认运行方式不存在或不可用')
        }
    }

    await db.aiEmployee.update({
        where: {
            id: input.employeeId,
        },
        data: {
            defaultRuntimeProfileId: normalizedRuntimeProfileId,
        },
    })

    return {
        employeeId: input.employeeId,
        defaultRuntimeProfileId: normalizedRuntimeProfileId,
    }
}

export async function createWorkspaceAiEmployee(
    input: {
        workspaceId: string
        code: string
        name: string
        roleTitle: string
        description?: string | null
        maxConcurrency?: number
        createdById?: string | null
    },
    db: RuntimeDbClient = prisma
): Promise<WorkspaceAiEmployeeRecord> {
    const normalizedCode = validateAiEmployeeCode(normalizeAiEmployeeCodeInput(input.code))
    const normalizedName = normalizeTextInput(input.name)
    const normalizedRoleTitle = normalizeTextInput(input.roleTitle)
    const normalizedDescription = normalizeOptionalTextInput(input.description)
    const maxConcurrency = validateAiEmployeeMaxConcurrency(input.maxConcurrency ?? 1)

    if (!normalizedName) {
        throw new Error('智能成员名称不能为空')
    }

    if (!normalizedRoleTitle) {
        throw new Error('智能成员角色不能为空')
    }

    const existingEmployee = await db.aiEmployee.findFirst({
        where: {
            workspaceId: input.workspaceId,
            code: normalizedCode,
        },
        select: {
            id: true,
        },
    })

    if (existingEmployee) {
        throw new Error('该智能成员代号已存在，请更换后再试')
    }

    const createdEmployee = await db.aiEmployee.create({
        data: {
            workspaceId: input.workspaceId,
            code: normalizedCode,
            name: normalizedName,
            roleTitle: normalizedRoleTitle,
            description: normalizedDescription,
            status: 'ACTIVE',
            maxConcurrency,
            createdById: input.createdById ?? null,
        },
        select: ACTIVE_EMPLOYEE_SELECT,
    })

    return createdEmployee as WorkspaceAiEmployeeRecord
}

export async function updateWorkspaceAiEmployee(
    input: {
        workspaceId: string
        employeeId: string
        name: string
        roleTitle: string
        description?: string | null
        maxConcurrency?: number
    },
    db: RuntimeDbClient = prisma
): Promise<WorkspaceAiEmployeeRecord> {
    const normalizedName = normalizeTextInput(input.name)
    const normalizedRoleTitle = normalizeTextInput(input.roleTitle)
    const normalizedDescription = normalizeOptionalTextInput(input.description)
    const maxConcurrency = validateAiEmployeeMaxConcurrency(input.maxConcurrency ?? 1)

    if (!normalizedName) {
        throw new Error('智能成员名称不能为空')
    }

    if (!normalizedRoleTitle) {
        throw new Error('智能成员角色不能为空')
    }

    const existingEmployee = await db.aiEmployee.findFirst({
        where: {
            id: input.employeeId,
            workspaceId: input.workspaceId,
        },
        select: {
            id: true,
        },
    })

    if (!existingEmployee) {
        throw new Error('目标智能成员不存在')
    }

    const updatedEmployee = await db.aiEmployee.update({
        where: {
            id: input.employeeId,
        },
        data: {
            name: normalizedName,
            roleTitle: normalizedRoleTitle,
            description: normalizedDescription,
            maxConcurrency,
        },
        select: ACTIVE_EMPLOYEE_SELECT,
    })

    return updatedEmployee as WorkspaceAiEmployeeRecord
}

export async function updateWorkspaceAiEmployeeStatus(
    input: {
        workspaceId: string
        employeeId: string
        status: WorkspaceAiEmployeeStatus
    },
    db: RuntimeDbClient = prisma
): Promise<{
    employeeId: string
    status: WorkspaceAiEmployeeStatus
}> {
    const nextStatus = validateAiEmployeeStatus(input.status)

    const employee = await db.aiEmployee.findFirst({
        where: {
            id: input.employeeId,
            workspaceId: input.workspaceId,
        },
        select: {
            id: true,
            status: true,
        },
    })

    if (!employee) {
        throw new Error('目标智能成员不存在')
    }

    if (employee.status === nextStatus) {
        return {
            employeeId: input.employeeId,
            status: nextStatus,
        }
    }

    if (nextStatus === 'INACTIVE') {
        const assignedOpenTask = await db.task.findFirst({
            where: {
                workspaceId: input.workspaceId,
                assignedAiEmployeeId: input.employeeId,
                deletedAt: null,
                status: {
                    notIn: ['DONE', 'ARCHIVED', 'DELETED'],
                },
            },
            select: {
                id: true,
            },
        })

        if (assignedOpenTask) {
            throw new Error('该智能成员仍有未完成任务，暂时不能停用')
        }
    }

    await db.aiEmployee.update({
        where: {
            id: input.employeeId,
        },
        data: {
            status: nextStatus,
        },
    })

    return {
        employeeId: input.employeeId,
        status: nextStatus,
    }
}
