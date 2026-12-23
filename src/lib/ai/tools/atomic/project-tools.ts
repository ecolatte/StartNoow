/**
 * Project Atomic Tools
 * 项目原子工具集
 */

import {
  createProject as createProjectAction,
  updateProject as updateProjectAction,
  deleteProject as deleteProjectAction,
  createFullProject,
  getProjectStructure,
  updateFullProject,
  createProjectPhase,
  updateProjectPhase,
  deleteProjectPhase,
  reorderProjectPhases,
  type BlueprintInput,
} from '@/app/actions/project'
import {
  createProjectUpdate as createProjectUpdateAction,
  deleteProjectUpdate as deleteProjectUpdateAction,
  createProjectUpdateComment,
  deleteProjectUpdateComment,
} from '@/app/actions/project-update'
import {
  createProjectManagerMemory,
  listProjectManagerMemories,
  PROJECT_MANAGER_MEMORY_TYPES,
  type ProjectManagerMemoryType,
} from '@/lib/ai/project-manager/prisma-project-manager-memory-store'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { formatProjectCode } from '@/lib/identifier'
import { prisma } from '@/lib/prisma'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import type { Prisma } from '@prisma/client'
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
  ApplyProjectBlueprintParams,
} from '../types'
import type { PlanningBlueprint, PlanningSession } from '@/stores/planning-session-store'
import {
  buildSuccessResult,
  buildErrorResult,
  buildSuccessResultWithNavigation,
} from '../result-builder'
import {
  CreateProjectParamsSchema,
  UpdateProjectParamsSchema,
  DeleteProjectParamsSchema,
  QueryProjectsParamsSchema,
  GetProjectDetailParamsSchema,
  ManageProjectPhasesParamsSchema,
  ManageProjectUpdatesParamsSchema,
  ApplyProjectBlueprintParamsSchema,
  PROJECT_DESCRIPTION_AI_GUIDANCE,
} from '../types'

// ============================================
// Helper: 智能解析阶段 ID（支持名称或 ID）
// ============================================

/**
 * 智能解析阶段 ID 或名称
 * 
 * 问题背景：AI 有时会传入阶段名称而不是 ID
 * 解决方案：先尝试直接查询 ID，如果找不到，则尝试通过名称在项目中查找
 * 
 * @param phaseIdOrName 阶段 ID 或名称
 * @param projectId 项目 ID（用于在项目中按名称查找）
 * @returns 实际的阶段 ID，如果找不到则返回 null
 */
async function resolvePhaseIdByNameOrId(
  phaseIdOrName: string,
  projectId: string
): Promise<{ id: string; name: string } | null> {
  // 预处理：去除首尾空白字符
  const cleanInput = (phaseIdOrName || '').trim()
  if (!cleanInput) return null

  // 1. 先尝试通过 ID 直接查询
  const phaseById = await prisma.projectPhase.findFirst({
    where: {
      id: cleanInput,
      projectId: projectId,
    },
    select: { id: true, name: true },
  })

  if (phaseById) {
    return phaseById
  }

  // 2. 如果通过 ID 找不到，尝试通过名称精确查找（在指定项目中）
  const phaseByName = await prisma.projectPhase.findFirst({
    where: {
      name: cleanInput,
      projectId: projectId,
    },
    select: { id: true, name: true },
  })

  if (phaseByName) {
    console.log(`[resolvePhaseIdByNameOrId] Resolved phase name "${cleanInput}" to ID "${phaseByName.id}"`)
    return phaseByName
  }

  // 3. 尝试模糊匹配（忽略大小写）
  const phaseByNameInsensitive = await prisma.projectPhase.findFirst({
    where: {
      name: { equals: cleanInput, mode: 'insensitive' },
      projectId: projectId,
    },
    select: { id: true, name: true },
  })

  if (phaseByNameInsensitive) {
    console.log(`[resolvePhaseIdByNameOrId] Resolved phase name (case-insensitive) "${cleanInput}" to ID "${phaseByNameInsensitive.id}"`)
    return phaseByNameInsensitive
  }

  // 4. 尝试包含匹配（兜底策略，处理名称有细微差异的情况）
  const phaseByContains = await prisma.projectPhase.findFirst({
    where: {
      name: { contains: cleanInput, mode: 'insensitive' },
      projectId: projectId,
    },
    select: { id: true, name: true },
  })

  if (phaseByContains) {
    console.log(`[resolvePhaseIdByNameOrId] Resolved phase name (contains) "${cleanInput}" to ID "${phaseByContains.id}", actual name: "${phaseByContains.name}"`)
    return phaseByContains
  }

  // 5. 仍然找不到，返回 null
  console.log(`[resolvePhaseIdByNameOrId] Phase not found: "${cleanInput}" in project "${projectId}"`)
  return null
}

async function resolveProjectIdByNumberOrId(idOrCode: string, workspaceId: string): Promise<string | null> {
  const input = (idOrCode || '').trim()
  if (!input) return null

  const cuidLike = /^[a-z0-9]{15,}$/i

  if (cuidLike.test(input)) {
    const project = await prisma.project.findUnique({
      where: { id: input },
      select: { id: true, workspaceId: true, deletedAt: true },
    })
    if (project && project.workspaceId === workspaceId && !project.deletedAt) return project.id
  }

  const match = /^p[\s\-_]?(\d+)$/i.exec(input)
  if (match) {
    const number = parseInt(match[1], 10)
    if (Number.isFinite(number)) {
      const project = await prisma.project.findUnique({
        where: { workspaceId_number: { workspaceId, number } },
        select: { id: true, deletedAt: true },
      })
      if (project && !project.deletedAt) return project.id
      return null
    }
  }

  return null
}

function isGenericAiProjectName(name: string): boolean {
  const normalized = (name || '').trim().toLowerCase()
  if (!normalized) return true

  const patterns = [
    /^项目$/,
    /^新项目$/,
    /^新建项目$/,
    /^新建一个项目$/,
    /^project$/,
    /^new project$/,
    /^untitled project$/,
    /^untitled$/,
  ]

  return patterns.some(pattern => pattern.test(normalized))
}

async function resolveUniqueProjectName(workspaceId: string, requestedName?: string): Promise<string> {
  const rawName = (requestedName || '').trim()
  const baseName = rawName || '项目'

  let candidate = baseName
  let suffix = 1

  while (true) {
    const exists = await prisma.project.findFirst({
      where: {
        workspaceId,
        name: candidate,
        deletedAt: null,
        status: { not: 'DELETED' },
      },
      select: { id: true },
    })

    if (!exists) {
      return candidate
    }

    suffix += 1
    candidate = `${baseName}-${String(suffix).padStart(2, '0')}`
  }
}

function buildTemporaryProjectName(): string {
  const timestamp = Date.now()
  const random = Math.random().toString(36).slice(2, 6)
  return `项目草稿-${timestamp}-${random}`
}

function buildProjectNameByCode(projectNumber: number | null | undefined): string {
  const code = formatProjectCode(projectNumber)
  return code ? `项目${code}` : '项目'
}

function isProjectManagerContext(context: ToolExecutionContext): boolean {
  return context.metadata?.activeRoleId === 'project-manager'
    || context.metadata?.activeSkillId === 'project-manager'
}

function normalizeProjectManagerMemoryTypes(value: unknown): ProjectManagerMemoryType[] | undefined {
  if (!Array.isArray(value)) return undefined
  const types = value.filter((item): item is ProjectManagerMemoryType =>
    typeof item === 'string'
    && Object.values(PROJECT_MANAGER_MEMORY_TYPES).includes(item as ProjectManagerMemoryType)
  )

  return types.length > 0 ? types : undefined
}

function joinReadableLabels(labels: string[]): string {
  if (labels.length <= 1) {
    return labels[0] || ''
  }

  if (labels.length === 2) {
    return `${labels[0]}和${labels[1]}`
  }

  return `${labels.slice(0, -1).join('、')}和${labels[labels.length - 1]}`
}

function buildProjectCreationFollowUp(input: {
  summary?: string
  description?: string
  startDate?: string
  endDate?: string
  phases?: Array<{ name: string }>
}, resolvedMemberIds?: string[]) {
  const hasGoalContext = Boolean(input.summary?.trim() || input.description?.trim())
  const hasScheduleContext = Boolean(input.startDate || input.endDate)
  const phaseCount = input.phases?.length ?? 0
  const hasPhaseContext = phaseCount > 0
  const hasMemberContext = (resolvedMemberIds?.length ?? 0) > 0

  if (!hasGoalContext && !hasScheduleContext && !hasPhaseContext && !hasMemberContext) {
    return '可以直接让项目经理先做一轮项目智能规划，补出阶段、关键任务和推进顺序；如果你已经有目标、时间范围或成员安排，也可以继续补充，我会据此给出更具体的下一步建议。'
  }

  const contextLabels: string[] = []
  if (hasGoalContext) contextLabels.push('项目目标')
  if (hasScheduleContext) contextLabels.push('时间范围')
  if (hasPhaseContext) contextLabels.push(hasPhaseContext && phaseCount > 1 ? `${phaseCount} 个初始阶段` : '初始阶段')
  if (hasMemberContext) contextLabels.push('参与成员')

  const contextSummary = joinReadableLabels(contextLabels)

  if (hasPhaseContext) {
    return `你已经提供了${contextSummary}，下一步更适合继续细化每个阶段的任务、负责人和时间依赖；如果需要，我也可以直接基于这些现有信息给出一版推进建议。`
  }

  return `你已经提供了${contextSummary}，建议直接做项目智能规划，把现有信息整理成阶段、关键任务和时间节奏；如果还想先补充背景，我也可以继续根据当前项目信息给出下一步建议。`
}

function normalizeBlueprint(blueprint: ApplyProjectBlueprintParams['blueprint']): BlueprintInput {
  return {
    name: blueprint.name,
    description: blueprint.description,
    summary: blueprint.summary,
    clientName: blueprint.clientName,
    clientId: blueprint.clientId,
    startDate: blueprint.startDate,
    endDate: blueprint.endDate,
    status: blueprint.status,
    health: blueprint.health,
    icon: blueprint.icon,
    color: blueprint.color,
    phases: (blueprint.phases ?? []).map((phase) => ({
      title: phase.title,
      description: phase.description,
      startDate: phase.startDate,
      endDate: phase.endDate,
      tasks: (phase.tasks ?? []).map((task) => ({
        title: task.title,
        description: task.description,
        priority: task.priority,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        subtasks: (task.subtasks ?? []).map((subtask) => ({ title: subtask.title })),
      })),
    })),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

const PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX =
  /写入项目|写进项目|写到项目|应用规划|应用蓝图|同步(?:项目)?结构|同步到项目|落库|确认写入|保存规划|确认创建|创建吧|创建这个项目|按.*创建项目|(?:把|将).*(?:规划|蓝图|阶段|任务).*(?:写入|写进|写到|同步|应用|落库).*(?:项目)?|按(?:这个|此|当前|刚才).*(?:规划|蓝图).*(?:创建|写入|应用|落库)/i

function stripInjectedContext(message: string): string {
  return message
    .replace(/<active_context\b[^>]*\/>\s*/gi, '')
    .trim()
}

function getPlanningSessionFromContext(context: ToolExecutionContext): PlanningSession | null {
  const value = context.metadata?.planningSession
  if (!isRecord(value)) return null
  return value as unknown as PlanningSession
}

function hasExplicitProjectBlueprintApplyConfirmation(context: ToolExecutionContext): boolean {
  const rawUserMessage = typeof context.metadata?.userMessage === 'string'
    ? context.metadata.userMessage
    : ''
  const userMessage = stripInjectedContext(rawUserMessage)
  return !userMessage || PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX.test(userMessage)
}

function coercePlanningBlueprint(value: PlanningBlueprint | null | undefined): ApplyProjectBlueprintParams['blueprint'] | null {
  if (!value?.name?.trim()) {
    return null
  }

  return {
    name: value.name.trim(),
    description: value.description ?? undefined,
    summary: value.summary ?? undefined,
    clientName: value.clientName ?? undefined,
    clientId: value.clientId ?? undefined,
    startDate: value.startDate ?? undefined,
    endDate: value.endDate ?? undefined,
    status: value.status as ApplyProjectBlueprintParams['blueprint']['status'],
    health: value.health as ApplyProjectBlueprintParams['blueprint']['health'],
    icon: value.icon ?? undefined,
    color: value.color ?? undefined,
    phases: (value.phases ?? []).map((phase) => ({
      title: phase.title,
      description: phase.description ?? undefined,
      startDate: phase.startDate ?? undefined,
      endDate: phase.endDate ?? undefined,
      tasks: (phase.tasks ?? []).map((task) => ({
        title: task.title,
        description: task.description ?? undefined,
        priority: task.priority as ApplyProjectBlueprintParams['blueprint']['phases'][number]['tasks'][number]['priority'],
        startTime: task.startTime ?? undefined,
        endTime: task.endTime ?? undefined,
        dueDate: task.dueDate ?? undefined,
        subtasks: (task.subtasks ?? []).map((subtask) => ({ title: subtask.title })),
      })),
    })),
  }
}

function summarizeBlueprint(blueprint: BlueprintInput) {
  const phaseCount = blueprint.phases.length
  const taskCount = blueprint.phases.reduce((sum, phase) => sum + phase.tasks.length, 0)
  const subtaskCount = blueprint.phases.reduce(
    (sum, phase) => sum + phase.tasks.reduce((taskSum, task) => taskSum + task.subtasks.length, 0),
    0
  )
  return { phaseCount, taskCount, subtaskCount }
}

function validateBlueprintCompleteness(blueprint: BlueprintInput): string | null {
  if (!blueprint.name.trim()) {
    return '项目蓝图缺少项目名称，无法写入'
  }

  if (blueprint.phases.length === 0) {
    return '项目蓝图缺少阶段结构，已拒绝写入以避免清空项目'
  }

  for (const [phaseIndex, phase] of blueprint.phases.entries()) {
    if (!phase.title.trim()) {
      return `第 ${phaseIndex + 1} 个阶段缺少标题，无法写入`
    }
  }

  const taskCount = blueprint.phases.reduce((sum, phase) => sum + phase.tasks.length, 0)
  if (taskCount === 0) {
    return '项目蓝图没有任何任务，已拒绝写入以避免清空项目任务'
  }

  for (const phase of blueprint.phases) {
    for (const task of phase.tasks) {
      if (!task.title.trim()) {
        return `阶段「${phase.title}」中存在缺少标题的任务，无法写入`
      }

      for (const subtask of task.subtasks) {
        if (!subtask.title.trim()) {
          return `任务「${task.title}」中存在缺少标题的子任务，无法写入`
        }
      }
    }
  }

  return null
}

function buildPlanningBlueprintValidationError(message: string): ToolResult {
  return buildErrorResult(
    `项目蓝图同步失败：${message}`,
    message
  )
}

function validatePlanningBlueprintForWorkspace(value: unknown): ToolResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return buildPlanningBlueprintValidationError('缺少完整项目蓝图，请传入包含阶段和任务的 blueprint')
  }

  try {
    const blueprint = normalizeBlueprint(value as ApplyProjectBlueprintParams['blueprint'])
    const validationError = validateBlueprintCompleteness(blueprint)
    return validationError ? buildPlanningBlueprintValidationError(validationError) : null
  } catch (error) {
    return buildPlanningBlueprintValidationError(error instanceof Error ? error.message : '蓝图格式无效')
  }
}

function validatePlanningPhasesForWorkspace(value: unknown): ToolResult | null {
  if (!Array.isArray(value)) {
    return buildPlanningBlueprintValidationError('缺少完整阶段列表，请传入 phases 数组')
  }

  const blueprint = normalizeBlueprint({
    name: '临时项目蓝图',
    phases: value as ApplyProjectBlueprintParams['blueprint']['phases'],
  })
  const validationError = validateBlueprintCompleteness(blueprint)
  return validationError ? buildPlanningBlueprintValidationError(validationError) : null
}

async function hasExistingProjectStructure(projectId: string): Promise<boolean> {
  const [phaseCount, taskCount] = await Promise.all([
    prisma.projectPhase.count({ where: { projectId } }),
    prisma.task.count({
      where: {
        projectId,
        deletedAt: null,
        status: { not: 'DELETED' },
      },
    }),
  ])

  return phaseCount > 0 || taskCount > 0
}

const blueprintParameterDefinition = {
  type: 'object' as const,
  description: '完整项目蓝图：项目基本信息、阶段、任务和子任务。用于把规划结果一次性写入项目。',
  required: true,
  properties: {
    name: { type: 'string' as const, description: '项目名称', required: true },
    summary: { type: 'string' as const, description: '项目简介' },
    description: { type: 'string' as const, description: PROJECT_DESCRIPTION_AI_GUIDANCE },
    clientName: { type: 'string' as const, description: '客户名称' },
    clientId: { type: 'string' as const, description: '客户 ID' },
    startDate: { type: 'string' as const, description: '项目开始日期（ISO 8601）' },
    endDate: { type: 'string' as const, description: '项目结束日期（ISO 8601）' },
    status: {
      type: 'enum' as const,
      description: '项目状态',
      enum: ['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'],
    },
    health: {
      type: 'enum' as const,
      description: '项目健康状态',
      enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'],
    },
    icon: { type: 'string' as const, description: '项目图标' },
    color: { type: 'string' as const, description: '项目颜色' },
    phases: {
      type: 'array' as const,
      description: '完整阶段列表。全量表达当前规划结构，不要只传阶段名。',
      items: {
        type: 'object' as const,
        description: '阶段/里程碑',
        properties: {
          title: { type: 'string' as const, description: '阶段/里程碑名称', required: true },
          description: { type: 'string' as const, description: '阶段描述' },
          startDate: { type: 'string' as const, description: '阶段开始日期' },
          endDate: { type: 'string' as const, description: '阶段结束日期' },
          tasks: {
            type: 'array' as const,
            description: '该阶段下的任务列表',
            items: {
              type: 'object' as const,
              description: '任务',
              properties: {
                title: { type: 'string' as const, description: '任务标题', required: true },
                description: { type: 'string' as const, description: '任务描述' },
                priority: {
                  type: 'enum' as const,
                  description: '任务优先级',
                  enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
                },
                startTime: { type: 'string' as const, description: '开始时间' },
                endTime: { type: 'string' as const, description: '结束时间' },
                dueDate: { type: 'string' as const, description: '截止日期' },
                subtasks: {
                  type: 'array' as const,
                  description: '子任务列表',
                  items: {
                    type: 'object' as const,
                    description: '子任务',
                    properties: {
                      title: { type: 'string' as const, description: '子任务标题', required: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}

const optionalBlueprintParameterDefinition = {
  ...blueprintParameterDefinition,
  required: false,
  description: '当前项目蓝图。用于在左侧临时规划工作台展示或更新，不会写入正式项目。',
}

const blueprintPhasesParameterDefinition = {
  ...blueprintParameterDefinition.properties.phases,
  required: true,
  description: '完整阶段列表。传入后会替换临时蓝图中的阶段结构，但不会写入正式项目。',
}

const planningWorkspaceBaseParameters = {
  workspaceId: {
    type: 'string' as const,
    description: '工作区 ID；通常由当前上下文自动注入。',
    required: true,
  },
  projectId: {
    type: 'string' as const,
    description: '已有项目 ID 或项目编号；在已有项目规划/更新时使用，可由当前项目上下文自动注入。',
  },
  mode: {
    type: 'enum' as const,
    description: '规划应用模式。更新已有项目用 update_existing；新项目规划用 create_new。',
    enum: ['update_existing', 'create_new'],
  },
}

function buildPlanningUiToolResult(message: string, params: Record<string, unknown>, context: ToolExecutionContext): ToolResult {
  return {
    success: true,
    message,
    data: {
      workspaceId: context.workspaceId,
      ...params,
    },
    navigation: {
      action: 'stay',
    },
  }
}

// ============================================
// createProject - 创建项目
// ============================================

export const createProject: ToolDefinition = {
  name: 'createProject',
  description: '创建新项目。可以同时设置项目阶段、成员和标签。',
  type: 'atomic',
  parameters: {
    name: {
      type: 'string',
      description: '项目名称',
      required: true,
    },
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    identifier: {
      type: 'string',
      description: '项目标识符（2-6位大写字母或数字，如 PROJ）',
    },
    summary: {
      type: 'string',
      description: '项目简介',
    },
    description: {
      type: 'string',
      description: PROJECT_DESCRIPTION_AI_GUIDANCE,
    },
    icon: {
      type: 'string',
      description: '项目图标（emoji）',
    },
    color: {
      type: 'string',
      description: '项目颜色（hex 格式，如 #3B82F6）',
    },
    status: {
      type: 'enum',
      description: '项目状态',
      enum: ['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'],
    },
    priority: {
      type: 'number',
      description: '优先级排序（数字越大优先级越高）',
    },
    startDate: {
      type: 'string',
      description: '开始日期（ISO 8601 格式，如 2026-01-22）',
    },
    endDate: {
      type: 'string',
      description: '结束日期（ISO 8601 格式，如 2026-02-28）',
    },
    clientId: {
      type: 'string',
      description: '关联客户 ID',
    },
    phases: {
      type: 'array',
      description: '初始项目阶段列表',
      items: {
        type: 'object',
        description: '阶段信息',
        properties: {
          name: { type: 'string', description: '阶段名称', required: true },
          order: { type: 'number', description: '排序索引' },
          startDate: { type: 'string', description: '开始日期' },
          endDate: { type: 'string', description: '结束日期' },
        },
      },
    },
    memberIds: {
      type: 'array',
      description: '项目成员 ID 列表。传入 ["all"] 表示添加工作区所有成员',
      items: { type: 'string', description: '成员 ID 或 "all"' },
    },
    labelIds: {
      type: 'array',
      description: '项目标签 ID 列表',
      items: { type: 'string', description: '标签 ID' },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const workspaceIdFromParams = typeof params.workspaceId === 'string' && params.workspaceId.trim()
        ? params.workspaceId.trim()
        : context.workspaceId
      const requestedName = typeof params.name === 'string' ? params.name : ''
      const shouldUseCodeNaming = isGenericAiProjectName(requestedName)
      const initialProjectName = shouldUseCodeNaming
        ? buildTemporaryProjectName()
        : await resolveUniqueProjectName(workspaceIdFromParams, requestedName)

      const validated = CreateProjectParamsSchema.parse({
        ...params,
        name: initialProjectName,
        workspaceId: workspaceIdFromParams,
      })

      // 处理 memberIds: ["all"] - 获取工作区所有成员
      let memberIds = validated.memberIds
      if (memberIds?.length === 1 && memberIds[0] === 'all') {
        const workspaceMembers = await prisma.workspaceMember.findMany({
          where: { workspaceId: validated.workspaceId },
          select: { userId: true },
        })
        memberIds = workspaceMembers.map(m => m.userId)
        console.log('[createProject] Resolved "all" members:', memberIds.length)
      }

      // 转换 phases 为 milestones 格式（现有 action 使用 milestones）
      const milestones = validated.phases?.map(p => p.name)

      const result = await createProjectAction({
        name: initialProjectName,
        workspaceId: validated.workspaceId,
        summary: validated.summary,
        description: validated.description,
        icon: validated.icon,
        status: validated.status,
        priority: validated.priority,
        startDate: validated.startDate ? new Date(validated.startDate) : undefined,
        endDate: validated.endDate ? new Date(validated.endDate) : undefined,
        memberIds: memberIds,  // 使用处理后的 memberIds
        labelIds: validated.labelIds,
        milestones,
        ownerId: context.userId,
      })

      if (!result.success || !result.project) {
        return buildErrorResult(
          `项目创建失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      let finalProjectName = result.project.name

      // 自动命名规则：项目 + 项目编码（如 项目p128）
      if (shouldUseCodeNaming) {
        const createdProject = await prisma.project.findUnique({
          where: { id: result.project.id },
          select: { number: true },
        })

        const codeBasedName = buildProjectNameByCode(createdProject?.number)
        if (codeBasedName && codeBasedName !== finalProjectName) {
          const renameResult = await updateProjectAction(result.project.id, { name: codeBasedName })
          if (renameResult.success && renameResult.project?.name) {
            finalProjectName = renameResult.project.name
          } else {
            console.warn('[createProject] Failed to rename project to code-based name:', renameResult.message)
          }
        }
      }

      return buildSuccessResultWithNavigation(
        `项目「${finalProjectName}」创建成功`,
        {
          ...result.project,
          name: finalProjectName,
          _refresh: {
            type: 'project',
            projectId: result.project.id,
          },
        },
        {
          action: 'navigate',
          target: { view: 'project', id: result.project.id },
          followUp: buildProjectCreationFollowUp(validated, memberIds),
          nextSteps: [
            {
              label: '项目智能规划',
              description: 'AI 辅助规划项目',
              prompt: '帮我规划当前项目',
              icon: 'plan',
            },
            {
              label: '补充项目信息',
              description: '完善项目详情',
              prompt: '[ACTION:SUPPLEMENT_INFO]',
              icon: 'info',
            },
            {
              label: '设定阶段',
              description: '为项目添加阶段性目标',
              prompt: '[ACTION:CREATE_MILESTONE]',
              icon: 'milestone',
            },
            {
              label: '创建任务',
              description: '手动添加具体任务',
              prompt: '[ACTION:CREATE_TASK]',
              icon: 'task',
            },
            {
              label: '邀请成员',
              description: '邀请团队成员加入',
              prompt: '[ACTION:INVITE_MEMBERS]',
              icon: 'member',
            },
          ],
        }
      )
    } catch (error) {
      return buildErrorResult(
        `创建项目失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// updateProject - 更新项目
// ============================================

export const updateProject: ToolDefinition = {
  name: 'updateProject',
  description: '更新项目属性。支持部分更新，只需传入要修改的字段。可用于修改名称、描述、状态、健康状态、日期等任何属性。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID',
      required: true,
    },
    name: {
      type: 'string',
      description: '项目名称',
    },
    identifier: {
      type: 'string',
      description: '项目标识符（2-6位大写字母或数字）',
    },
    summary: {
      type: 'string',
      description: '项目简介',
    },
    description: {
      type: 'string',
      description: PROJECT_DESCRIPTION_AI_GUIDANCE,
    },
    icon: {
      type: 'string',
      description: '项目图标（emoji）',
    },
    color: {
      type: 'string',
      description: '项目颜色（hex 格式）',
    },
    status: {
      type: 'enum',
      description: '项目状态',
      enum: ['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'],
    },
    health: {
      type: 'enum',
      description: '项目健康状态',
      enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'],
    },
    priority: {
      type: 'number',
      description: '优先级排序',
    },
    startDate: {
      type: 'string',
      description: '开始日期（ISO 8601 格式，如 2026-01-22），传 null 清除',
    },
    endDate: {
      type: 'string',
      description: '结束日期（ISO 8601 格式，如 2026-02-28），传 null 清除',
    },
    clientId: {
      type: 'string',
      description: '关联客户 ID，传 null 取消关联',
    },
    labelIds: {
      type: 'array',
      description: '项目标签 ID 列表',
      items: { type: 'string', description: '标签 ID' },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      console.log('[updateProject] Raw params:', JSON.stringify(params))
      const validated = UpdateProjectParamsSchema.parse(params)
      const { projectId, ...updateData } = validated
      const resolvedProjectId = await resolveProjectIdByNumberOrId(projectId, context.workspaceId)
      if (!resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }

      console.log('[updateProject] Validated - projectId:', resolvedProjectId, 'updateData:', JSON.stringify(updateData))

      // 构建更新数据
      const data: Parameters<typeof updateProjectAction>[1] = {}

      if (updateData.name !== undefined) data.name = updateData.name
      if (updateData.identifier !== undefined) data.identifier = updateData.identifier
      if (updateData.description !== undefined) data.description = updateData.description
      if (updateData.status !== undefined) data.status = updateData.status
      if (updateData.clientId !== undefined) data.clientId = updateData.clientId
      if (updateData.labelIds !== undefined) data.labelIds = updateData.labelIds

      // 解析日期（ISO 格式）
      if (updateData.startDate !== undefined) {
        data.startDate = updateData.startDate ? new Date(updateData.startDate) : null
      }
      if (updateData.endDate !== undefined) {
        data.endDate = updateData.endDate ? new Date(updateData.endDate) : null
      }

      console.log('[updateProject] Data to update:', JSON.stringify(data))
      const result = await updateProjectAction(resolvedProjectId, data)
      console.log('[updateProject] Result:', JSON.stringify(result))

      if (!result.success) {
        return buildErrorResult(
          `项目更新失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      return buildSuccessResult(
        '项目更新成功',
        {
          ...result.project,
          _refresh: {
            type: 'project',
            projectId: resolvedProjectId,
          },
        }
      )
    } catch (error) {
      return buildErrorResult(
        `更新项目失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// deleteProject - 删除项目
// ============================================

export const deleteProject: ToolDefinition = {
  name: 'deleteProject',
  description: '删除项目（软删除）。删除项目时会同时软删除其下的任务和文档。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID',
      required: true,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = DeleteProjectParamsSchema.parse(params)

      let resolvedProjectId = await resolveProjectIdByNumberOrId(validated.projectId, context.workspaceId)

      if (!resolvedProjectId) {
        // 尝试按名称智能解析
        const project = await prisma.project.findFirst({
          where: {
            workspaceId: context.workspaceId,
            name: validated.projectId,
            deletedAt: null,
          },
          select: { id: true }
        })
        if (project) resolvedProjectId = project.id
      }

      if (!resolvedProjectId) {
        return buildErrorResult(`未找到项目 "${validated.projectId}"，无法删除`, 'Project not found')
      }

      const result = await deleteProjectAction(resolvedProjectId)

      if (!result.success) {
        return buildErrorResult(
          `项目删除失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      return buildSuccessResult(
        result.message || '项目已删除',
        {
          _refresh: {
            type: 'project',
            projectId: resolvedProjectId,
          },
        }
      )
    } catch (error) {
      return buildErrorResult(
        `删除项目失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// queryProjects - 查询项目列表
// ============================================

export const queryProjects: ToolDefinition = {
  name: 'queryProjects',
  description: '查询项目列表。支持按状态、健康状态、客户等多维度筛选。',
  type: 'atomic',
  parameters: {
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    status: {
      type: 'enum',
      description: '项目状态（可传单个或数组）',
      enum: ['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'],
    },
    health: {
      type: 'enum',
      description: '项目健康状态（可传单个或数组）',
      enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'],
    },
    clientId: {
      type: 'string',
      description: '客户 ID',
    },
    search: {
      type: 'string',
      description: '项目名称模糊搜索',
    },
    limit: {
      type: 'number',
      description: '返回数量限制',
      default: 50,
    },
    offset: {
      type: 'number',
      description: '偏移量',
      default: 0,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = QueryProjectsParamsSchema.parse({
        ...params,
        workspaceId: params.workspaceId || context.workspaceId,
      })

      // 🔒 权限检查：检查用户是否有权限查询该工作区的项目
      const hasPermission = await checkWorkspacePermission(
        context.userId,
        validated.workspaceId,
        'PROJECT',
        'READ'
      )
      if (!hasPermission) {
        return buildErrorResult(
          '没有权限查询该工作区的项目',
          'Permission denied'
        )
      }

      // 构建查询条件
      const where: Prisma.ProjectWhereInput = {
        workspaceId: validated.workspaceId,
        deletedAt: null,
        isPersonal: false,
        status: { not: 'DELETED' },
      }

      if (validated.status) {
        where.status = Array.isArray(validated.status)
          ? { in: validated.status }
          : validated.status
      }

      if (validated.health) {
        where.health = Array.isArray(validated.health)
          ? { in: validated.health }
          : validated.health
      }

      if (validated.clientId) {
        where.clientId = validated.clientId
      }

      if (validated.search) {
        where.name = { contains: validated.search, mode: 'insensitive' }
      }

      const projects = await prisma.project.findMany({
        where,
        take: validated.limit,
        skip: validated.offset,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        include: {
          client: { select: { id: true, name: true } },
          members: {
            where: { role: 'OWNER' },
            take: 1,
            include: {
              user: { select: { id: true, name: true } },
            },
          },
          _count: {
            select: { tasks: true, documents: true },
          },
        },
      })

      // 格式化返回数据
      const formattedProjects = projects.map(p => ({
        id: p.id,
        name: p.name,
        identifier: p.identifier,
        icon: p.icon,
        color: p.color,
        status: p.status,
        health: p.health,
        startDate: p.startDate,
        endDate: p.endDate,
        client: p.client,
        owner: p.members[0]?.user || null,
        _count: p._count,
      }))

      return buildSuccessResult(`查询到 ${projects.length} 个项目`, formattedProjects)
    } catch (error) {
      return buildErrorResult(
        `查询项目失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// getProjectDetail - 获取项目详情
// ============================================

export const getProjectDetail: ToolDefinition = {
  name: 'getProjectDetail',
  description: '获取项目详细信息，包括阶段、成员、任务统计等完整数据。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID',
      required: true,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = GetProjectDetailParamsSchema.parse(params)

      const resolvedProjectId = await resolveProjectIdByNumberOrId(validated.projectId, context.workspaceId)
      if (!resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }

      const project = await getProjectStructure(resolvedProjectId)

      if (!project) {
        return buildErrorResult(
          '项目不存在或无权访问',
          'Project not found'
        )
      }

      return buildSuccessResult('获取项目详情成功', project)
    } catch (error) {
      return buildErrorResult(
        `获取项目详情失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// manageProjectPhases - 管理项目阶段
// ============================================

export const manageProjectPhases: ToolDefinition = {
  name: 'manageProjectPhases',
  description: `管理项目阶段。支持创建、更新、删除和重排序操作。

**🚨 创建阶段规则（原子操作）**：
- 创建时只需要 name（阶段名称），其他字段均可选
- 系统会自动分配 order（排序索引）
- 直接执行创建，不要询问额外信息

**🔄 智能去重规则**：
- 如果创建的阶段名称在项目中已存在（完全匹配），系统会自动跳过创建并返回已有阶段信息
- 因此 AI 可以放心调用 create，无需担心创建重复阶段
- 建议：在操作前先调用 getProjectDetail 获取现有阶段信息

**⚙️ 时间自动计算规则**：
- 阶段的 startDate/endDate 由其下属任务的时间自动聚合计算
- 例如：任务1(1月1日-1月2日) + 任务2(1月2日-1月3日) → 阶段时间自动为 1月1日-1月3日
- AI 不需要为阶段设置时间，只需为任务设置时间

**⚠️ 名称保留规则**：
- 阶段名称必须**完整保留**用户输入的原始文本
- 数字字符串如 "9900000" 必须原样保留，不要截断或修改`,
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID',
      required: true,
    },
    operations: {
      type: 'array',
      description: '操作列表',
      required: true,
      items: {
        type: 'object',
        description: '操作定义',
        properties: {
          action: {
            type: 'enum',
            description: '操作类型',
            enum: ['create', 'update', 'delete', 'delete_all', 'reorder'],
            required: true,
          },
          // create 操作参数 - 只有 name 是必填的！
          name: { type: 'string', description: '阶段名称（create 时必填，update 时可选）。必须完整保留用户输入的原始名称' },
          order: { type: 'number', description: '排序索引（可选，create 时如不提供会自动分配）' },
          startDate: { type: 'string', description: '开始日期（可选，create/update 时使用）' },
          endDate: { type: 'string', description: '结束日期（可选，create/update 时使用）' },
          // update 操作参数
          phaseId: { type: 'string', description: '阶段 ID（update/delete 时使用，delete_all 时不需要）' },
          status: { type: 'string', description: '阶段状态（update 时使用）' },
          // reorder 操作参数
          phaseIds: { type: 'array', description: '阶段 ID 列表，按新顺序排列（reorder 时使用）', items: { type: 'string', description: '阶段 ID' } },
        },
      },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = ManageProjectPhasesParamsSchema.parse(params)
      const resolvedProjectId = await resolveProjectIdByNumberOrId(validated.projectId, context.workspaceId)
      if (!resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }
      const results: Array<{ action: string; success: boolean; message: string; data?: unknown }> = []

      for (const op of validated.operations) {
        switch (op.action) {
          case 'create': {
            // 🆕 重名检查：如果同名阶段已存在，跳过创建并返回现有阶段信息
            const existingPhase = await resolvePhaseIdByNameOrId(op.name, resolvedProjectId)
            if (existingPhase) {
              console.log(`[manageProjectPhases] Phase "${op.name}" already exists (id=${existingPhase.id}), skipping create`)
              results.push({
                action: 'create',
                success: true,
                message: `阶段 "${op.name}" 已存在，无需重复创建`,
                data: { id: existingPhase.id, name: existingPhase.name, _alreadyExists: true },
              })
              break
            }

            const result = await createProjectPhase({
              projectId: resolvedProjectId,
              name: op.name,
              order: op.order,
              startDate: op.startDate ? new Date(op.startDate) : undefined,
              endDate: op.endDate ? new Date(op.endDate) : undefined,
            })
            results.push({
              action: 'create',
              success: result.success,
              message: result.message,
              data: result.phase,
            })
            break
          }

          case 'update': {
            // 智能解析：支持传入阶段 ID 或名称
            const resolvedPhase = await resolvePhaseIdByNameOrId(op.phaseId, resolvedProjectId)
            if (!resolvedPhase) {
              results.push({
                action: 'update',
                success: false,
                message: `未找到阶段 "${op.phaseId}"，请检查阶段名称或 ID 是否正确`,
              })
              break
            }
            const result = await updateProjectPhase(resolvedPhase.id, {
              name: op.name,
              status: op.status,
              startDate: op.startDate ? new Date(op.startDate) : undefined,
              endDate: op.endDate ? new Date(op.endDate) : undefined,
            })
            results.push({
              action: 'update',
              success: result.success,
              message: result.message,
              data: result.phase,
            })
            break
          }

          case 'delete': {
            // 智能解析：支持传入阶段 ID 或名称
            const resolvedPhase = await resolvePhaseIdByNameOrId(op.phaseId, resolvedProjectId)
            if (!resolvedPhase) {
              results.push({
                action: 'delete',
                success: false,
                message: `未找到阶段 "${op.phaseId}"，请检查阶段名称或 ID 是否正确`,
              })
              break
            }
            console.log(`[manageProjectPhases] Deleting phase: id=${resolvedPhase.id}, name=${resolvedPhase.name}`)
            const result = await deleteProjectPhase(resolvedPhase.id)
            results.push({
              action: 'delete',
              success: result.success,
              message: result.message,
            })
            break
          }

          case 'delete_all': {
            // 获取项目的所有阶段
            const project = await getProjectStructure(resolvedProjectId)
            if (!project || !project.phases || project.phases.length === 0) {
              results.push({
                action: 'delete_all',
                success: false,
                message: '项目没有阶段，无需删除',
              })
              break
            }

            // 删除所有阶段
            let deletedCount = 0
            for (const phase of project.phases) {
              const result = await deleteProjectPhase(phase.id)
              if (result.success) {
                deletedCount++
              }
            }

            results.push({
              action: 'delete_all',
              success: deletedCount > 0,
              message: deletedCount > 0
                ? `成功删除 ${deletedCount} 个阶段`
                : '删除阶段失败',
            })
            break
          }

          case 'reorder': {
            const result = await reorderProjectPhases(resolvedProjectId, op.phaseIds)
            results.push({
              action: 'reorder',
              success: result.success,
              message: result.message,
            })
            break
          }
        }
      }

      const allSuccess = results.every(r => r.success)
      const successCount = results.filter(r => r.success).length

      // 确定主要操作类型（用于生成上下文提示）
      const primaryAction = results.length === 1 ? results[0].action : 'multiple'
      const createdPhaseName = primaryAction === 'create' && results[0].data
        ? (results[0].data as { name?: string }).name
        : undefined

      return allSuccess
        ? buildSuccessResult(
          results.length === 1
            ? results[0].message // 单个操作直接使用具体消息
            : `成功执行 ${results.length} 个阶段操作`, // 多个操作使用汇总消息
          {
            results,
            _refresh: {
              type: 'project',
              projectId: resolvedProjectId,
            },
            // 🆕 添加里程碑操作上下文，帮助 AI 生成正确的后续提示
            _phaseOperationContext: {
              action: primaryAction,
              phaseName: createdPhaseName,
              projectId: resolvedProjectId,
            },
          }
        )
        : buildErrorResult(
          `执行了 ${results.length} 个操作，${successCount} 个成功`,
          `${results.length - successCount} 个操作失败`
        )
    } catch (error) {
      return buildErrorResult(
        `管理项目阶段失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// manageProjectUpdates - 管理项目更新
// ============================================

export const manageProjectUpdates: ToolDefinition = {
  name: 'manageProjectUpdates',
  description: '管理项目更新（周报/进展汇报）。支持发布更新、删除更新、添加评论和删除评论。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID',
      required: true,
    },
    operation: {
      type: 'object',
      description: '操作定义',
      required: true,
      properties: {
        action: {
          type: 'enum',
          description: '操作类型',
          enum: ['publish', 'delete', 'comment', 'delete_comment'],
          required: true,
        },
        // publish 操作参数
        content: { type: 'string', description: '更新内容（Markdown 格式，publish/comment 时使用）' },
        health: { type: 'enum', description: '项目健康状态（publish 时使用）', enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] },
        // delete 操作参数
        updateId: { type: 'string', description: '更新 ID（delete/comment 时使用）' },
        // delete_comment 操作参数
        commentId: { type: 'string', description: '评论 ID（delete_comment 时使用）' },
      },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = ManageProjectUpdatesParamsSchema.parse(params)
      const resolvedProjectId = await resolveProjectIdByNumberOrId(validated.projectId, context.workspaceId)
      if (!resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }
      const op = validated.operation

      switch (op.action) {
        case 'publish': {
          const result = await createProjectUpdateAction({
            projectId: resolvedProjectId,
            content: op.content,
            health: op.health,
          })

          if (!result.success) {
            return buildErrorResult(
              `发布更新失败：${result.message || '未知错误'}`,
              result.message
            )
          }

          return buildSuccessResult('项目更新发布成功', result.update)
        }

        case 'delete': {
          const result = await deleteProjectUpdateAction(op.updateId)

          if (!result.success) {
            return buildErrorResult(
              `删除更新失败：${result.message || '未知错误'}`,
              result.message
            )
          }

          return buildSuccessResult('项目更新已删除')
        }

        case 'comment': {
          const result = await createProjectUpdateComment(op.updateId, op.content)

          if (!result.success) {
            return buildErrorResult(
              `添加评论失败：${result.message || '未知错误'}`,
              result.message
            )
          }

          return buildSuccessResult('评论添加成功', result.comment)
        }

        case 'delete_comment': {
          const result = await deleteProjectUpdateComment(op.commentId)

          if (!result.success) {
            return buildErrorResult(
              `删除评论失败：${result.message || '未知错误'}`,
              result.message
            )
          }

          return buildSuccessResult('评论已删除')
        }

        default: {
          const exhaustiveCheck: never = op
          return buildErrorResult(
            '未知操作类型',
            `Unknown action: ${JSON.stringify(exhaustiveCheck)}`
          )
        }
      }
    } catch (error) {
      return buildErrorResult(
        `管理项目更新失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// rememberProjectManagerMemory - 保存项目经理工作记忆
// ============================================

export const rememberProjectManagerMemory: ToolDefinition = {
  name: 'rememberProjectManagerMemory',
  description: `保存 AI 项目经理围绕当前项目沉淀的结构化工作记忆。

只在用户明确确认或项目推进中出现稳定信息时使用，例如：项目目标、范围约束、关键决策、风险、用户对项目管理方式的偏好、复盘经验。
不要把临时讨论、未确认猜测或项目主数据的机械副本保存为记忆；项目事实仍应以项目、阶段、任务等主数据为准。`,
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID 或项目编号；在项目上下文中可自动注入',
    },
    phaseId: {
      type: 'string',
      description: '相关阶段 ID（可选）',
    },
    taskId: {
      type: 'string',
      description: '相关任务 ID（可选）',
    },
    memoryType: {
      type: 'enum',
      description: '记忆类型：GOAL 目标、CONSTRAINT 约束、DECISION 决策、RISK 风险、PREFERENCE 协作偏好、RETROSPECTIVE 复盘经验',
      enum: ['GOAL', 'CONSTRAINT', 'DECISION', 'RISK', 'PREFERENCE', 'RETROSPECTIVE'],
      required: true,
    },
    title: {
      type: 'string',
      description: '记忆标题，简短概括这条记忆',
      required: true,
    },
    content: {
      type: 'string',
      description: '记忆内容，保留已确认的结论、边界或原因',
      required: true,
    },
    importance: {
      type: 'number',
      description: '重要度，1-5，越高越应优先参考',
      default: 3,
    },
    confidence: {
      type: 'number',
      description: '置信度，0-1。用户明确确认的内容通常为 0.9 以上；推断线索应低于 0.7',
      default: 0.8,
    },
    sourceType: {
      type: 'string',
      description: '来源类型，例如 USER_CONFIRMED、PROJECT_PLANNING、PROJECT_UPDATE、RETROSPECTIVE',
      default: 'AI_PROJECT_MANAGER',
    },
    sourceId: {
      type: 'string',
      description: '来源对象 ID（可选），例如任务、更新、蓝图或会话 ID',
    },
    evidence: {
      type: 'object',
      description: '来源证据或补充上下文（可选）',
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      if (!isProjectManagerContext(context)) {
        return buildErrorResult(
          '当前上下文不是 AI 项目经理，不能写入项目经理记忆',
          'Project manager memory can only be written by project-manager context'
        )
      }

      const memoryType = params.memoryType as ProjectManagerMemoryType
      if (!Object.values(PROJECT_MANAGER_MEMORY_TYPES).includes(memoryType)) {
        return buildErrorResult('项目经理记忆类型无效', 'Invalid project manager memory type')
      }

      const rawProjectId = typeof params.projectId === 'string' ? params.projectId : null
      const resolvedProjectId = rawProjectId
        ? await resolveProjectIdByNumberOrId(rawProjectId, context.workspaceId)
        : null

      if (rawProjectId && !resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }

      const memory = await createProjectManagerMemory({
        workspaceId: context.workspaceId,
        projectId: resolvedProjectId,
        phaseId: typeof params.phaseId === 'string' ? params.phaseId : null,
        taskId: typeof params.taskId === 'string' ? params.taskId : null,
        memoryType,
        title: String(params.title ?? ''),
        content: String(params.content ?? ''),
        importance: typeof params.importance === 'number' ? params.importance : undefined,
        confidence: typeof params.confidence === 'number' ? params.confidence : undefined,
        sourceType: typeof params.sourceType === 'string' ? params.sourceType : 'AI_PROJECT_MANAGER',
        sourceId: typeof params.sourceId === 'string' ? params.sourceId : null,
        evidence: params.evidence,
        createdById: context.userId,
      })

      await createProjectManagerActionLog({
        workspaceId: context.workspaceId,
        projectId: resolvedProjectId,
        employeeId: typeof context.metadata?.activeRoleId === 'string' ? context.metadata.activeRoleId : null,
        actionType: 'PROJECT_MANAGER_MEMORY_RECORDED',
        actionStatus: 'COMPLETED',
        summary: `记录项目经理记忆：${memory.title}`,
        actionPayload: {
          memoryId: memory.id,
          memoryType: memory.memoryType,
          title: memory.title,
          sourceType: memory.sourceType,
          sourceId: memory.sourceId,
        },
        createdById: context.userId,
      })

      return buildSuccessResult('项目经理记忆已保存', { memory })
    } catch (error) {
      return buildErrorResult(
        `保存项目经理记忆失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// getProjectManagerMemories - 读取项目经理工作记忆
// ============================================

export const getProjectManagerMemories: ToolDefinition = {
  name: 'getProjectManagerMemories',
  description: '读取当前项目的 AI 项目经理工作记忆。通常系统会自动注入，只有需要确认过往目标、决策、风险或协作偏好时才调用。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID 或项目编号；在项目上下文中可自动注入',
    },
    memoryTypes: {
      type: 'array',
      description: '可选的记忆类型筛选',
      items: {
        type: 'enum',
        description: '记忆类型',
        enum: ['GOAL', 'CONSTRAINT', 'DECISION', 'RISK', 'PREFERENCE', 'RETROSPECTIVE'],
      },
    },
    limit: {
      type: 'number',
      description: '返回数量限制',
      default: 12,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      if (!isProjectManagerContext(context)) {
        return buildErrorResult(
          '当前上下文不是 AI 项目经理，不能读取项目经理记忆',
          'Project manager memory can only be read by project-manager context'
        )
      }

      const rawProjectId = typeof params.projectId === 'string' ? params.projectId : null
      const resolvedProjectId = rawProjectId
        ? await resolveProjectIdByNumberOrId(rawProjectId, context.workspaceId)
        : null

      if (rawProjectId && !resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }

      const memories = await listProjectManagerMemories({
        workspaceId: context.workspaceId,
        projectId: resolvedProjectId,
        memoryTypes: normalizeProjectManagerMemoryTypes(params.memoryTypes),
        limit: typeof params.limit === 'number' ? params.limit : 12,
      })

      return buildSuccessResult('获取项目经理记忆成功', {
        memories,
        count: memories.length,
      })
    } catch (error) {
      return buildErrorResult(
        `获取项目经理记忆失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// Blueprint Planning Workspace UI Tools
// ============================================

export const openBlueprint: ToolDefinition = {
  name: 'openBlueprint',
  description: '在左侧主内容区打开临时项目蓝图规划工作台。用于开始项目规划、展示初版蓝图或恢复规划；不会写入正式项目结构。已有完整蓝图时请传 blueprint。',
  type: 'ui',
  parameters: {
    ...planningWorkspaceBaseParameters,
    title: {
      type: 'string',
      description: '规划工作台标题；未传时使用蓝图项目名称。',
    },
    blueprint: optionalBlueprintParameterDefinition,
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('已打开项目蓝图规划工作台', params, context)
  },
}

export const generateProjectPlan: ToolDefinition = {
  name: 'generateProjectPlan',
  description: '把已经生成好的完整项目规划蓝图展示到左侧临时规划工作台。注意：此工具只展示/同步蓝图，不会写入正式项目；写入必须等待用户明确确认后调用 applyProjectBlueprint。',
  type: 'ui',
  parameters: {
    ...planningWorkspaceBaseParameters,
    blueprint: blueprintParameterDefinition,
  },
  execute: async (params, context): Promise<ToolResult> => {
    const validationError = validatePlanningBlueprintForWorkspace(params.blueprint)
    if (validationError) {
      return validationError
    }

    return buildPlanningUiToolResult('项目蓝图已生成并展示在规划工作台', params, context)
  },
}

export const updateProjectBlueprint: ToolDefinition = {
  name: 'updateProjectBlueprint',
  description: '更新左侧临时项目蓝图的顶层项目信息，例如名称、摘要、客户、起止日期、状态或健康度。不会写入正式项目。',
  type: 'ui',
  parameters: {
    ...planningWorkspaceBaseParameters,
    updates: {
      type: 'object',
      description: '要更新的项目蓝图顶层字段。仅包含需要变更的字段。',
      properties: {
        name: { type: 'string', description: '项目名称' },
        summary: { type: 'string', description: '项目简介' },
        description: { type: 'string', description: PROJECT_DESCRIPTION_AI_GUIDANCE },
        clientName: { type: 'string', description: '客户名称' },
        clientId: { type: 'string', description: '客户 ID' },
        startDate: { type: 'string', description: '项目开始日期' },
        endDate: { type: 'string', description: '项目结束日期' },
        status: {
          type: 'enum',
          description: '项目状态',
          enum: ['PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG'],
        },
        health: {
          type: 'enum',
          description: '项目健康状态',
          enum: ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'],
        },
        icon: { type: 'string', description: '项目图标' },
        color: { type: 'string', description: '项目颜色' },
      },
    },
    field: {
      type: 'enum',
      description: '兼容字段名；只更新单个顶层字段时使用。',
      enum: ['name', 'summary', 'description', 'clientName', 'clientId', 'startDate', 'endDate', 'status', 'health', 'icon', 'color'],
    },
    value: {
      type: 'string',
      description: '兼容字段值；与 field 配合使用。',
    },
    blueprint: optionalBlueprintParameterDefinition,
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('项目蓝图信息已更新', params, context)
  },
}

export const updateBlueprintStructure: ToolDefinition = {
  name: 'updateBlueprintStructure',
  description: '更新左侧临时项目蓝图的阶段、任务和子任务结构。通常传入完整 phases 数组来替换当前结构；不会写入正式项目。',
  type: 'ui',
  parameters: {
    ...planningWorkspaceBaseParameters,
    phases: blueprintPhasesParameterDefinition,
    blueprint: optionalBlueprintParameterDefinition,
  },
  execute: async (params, context): Promise<ToolResult> => {
    const validationError = validatePlanningPhasesForWorkspace(params.phases)
    if (validationError) {
      return validationError
    }

    return buildPlanningUiToolResult('项目蓝图结构已更新', params, context)
  },
}

const blueprintIndexParameters = {
  phaseIndex: {
    type: 'number' as const,
    description: '阶段索引，从 0 开始。第一阶段是 0。',
  },
  taskIndex: {
    type: 'number' as const,
    description: '任务索引，从 0 开始。第一项任务是 0。',
  },
  subtaskIndex: {
    type: 'number' as const,
    description: '子任务索引，从 0 开始。第一项子任务是 0。',
  },
}

export const updateBlueprintPhase: ToolDefinition = {
  name: 'updateBlueprintPhase',
  description: '增量更新左侧临时蓝图中的单个阶段。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    updates: {
      type: 'object',
      description: '阶段字段更新。只传需要修改的字段。',
      required: true,
      properties: {
        title: { type: 'string', description: '阶段标题' },
        description: { type: 'string', description: '阶段描述' },
        startDate: { type: 'string', description: '阶段开始日期' },
        endDate: { type: 'string', description: '阶段结束日期' },
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图阶段已更新', params, context)
  },
}

export const updateBlueprintTask: ToolDefinition = {
  name: 'updateBlueprintTask',
  description: '增量更新左侧临时蓝图中的单个任务，包括标题、描述、优先级、开始时间、结束时间和截止日期。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    taskIndex: {
      ...blueprintIndexParameters.taskIndex,
      required: true,
    },
    updates: {
      type: 'object',
      description: '任务字段更新。只传需要修改的字段。',
      required: true,
      properties: {
        title: { type: 'string', description: '任务标题' },
        description: { type: 'string', description: '任务描述' },
        priority: {
          type: 'enum',
          description: '任务优先级',
          enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
        },
        startTime: { type: 'string', description: '开始时间' },
        endTime: { type: 'string', description: '结束时间' },
        dueDate: { type: 'string', description: '截止日期' },
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图任务已更新', params, context)
  },
}

export const updateBlueprintSubtask: ToolDefinition = {
  name: 'updateBlueprintSubtask',
  description: '增量更新左侧临时蓝图中的单个子任务。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    taskIndex: {
      ...blueprintIndexParameters.taskIndex,
      required: true,
    },
    subtaskIndex: {
      ...blueprintIndexParameters.subtaskIndex,
      required: true,
    },
    updates: {
      type: 'object',
      description: '子任务字段更新。只传需要修改的字段。',
      required: true,
      properties: {
        title: { type: 'string', description: '子任务标题' },
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图子任务已更新', params, context)
  },
}

export const addBlueprintPhase: ToolDefinition = {
  name: 'addBlueprintPhase',
  description: '向左侧临时蓝图追加一个阶段。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phase: {
      type: 'object',
      description: '要追加的阶段。',
      required: true,
      properties: {
        title: { type: 'string', description: '阶段标题', required: true },
        description: { type: 'string', description: '阶段描述' },
        startDate: { type: 'string', description: '阶段开始日期' },
        endDate: { type: 'string', description: '阶段结束日期' },
        tasks: blueprintPhasesParameterDefinition.items.properties.tasks,
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图阶段已添加', params, context)
  },
}

export const addBlueprintTask: ToolDefinition = {
  name: 'addBlueprintTask',
  description: '向左侧临时蓝图的指定阶段追加一个任务。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    task: {
      type: 'object',
      description: '要追加的任务。',
      required: true,
      properties: {
        title: { type: 'string', description: '任务标题', required: true },
        description: { type: 'string', description: '任务描述' },
        priority: {
          type: 'enum',
          description: '任务优先级',
          enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
        },
        startTime: { type: 'string', description: '开始时间' },
        endTime: { type: 'string', description: '结束时间' },
        dueDate: { type: 'string', description: '截止日期' },
        subtasks: blueprintPhasesParameterDefinition.items.properties.tasks.items.properties.subtasks,
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图任务已添加', params, context)
  },
}

export const addBlueprintSubtask: ToolDefinition = {
  name: 'addBlueprintSubtask',
  description: '向左侧临时蓝图的指定任务追加一个子任务。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    taskIndex: {
      ...blueprintIndexParameters.taskIndex,
      required: true,
    },
    subtask: {
      type: 'object',
      description: '要追加的子任务。',
      required: true,
      properties: {
        title: { type: 'string', description: '子任务标题', required: true },
      },
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图子任务已添加', params, context)
  },
}

export const moveBlueprintTask: ToolDefinition = {
  name: 'moveBlueprintTask',
  description: '移动左侧临时蓝图中的任务，可调整任务顺序或移动到其他阶段。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    fromPhaseIndex: {
      type: 'number',
      description: '来源阶段索引，从 0 开始。',
      required: true,
    },
    fromTaskIndex: {
      type: 'number',
      description: '来源任务索引，从 0 开始。',
      required: true,
    },
    toPhaseIndex: {
      type: 'number',
      description: '目标阶段索引，从 0 开始。',
      required: true,
    },
    toTaskIndex: {
      type: 'number',
      description: '目标任务插入索引，从 0 开始；不传则追加到目标阶段末尾。',
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图任务已移动', params, context)
  },
}

export const deleteBlueprintPhase: ToolDefinition = {
  name: 'deleteBlueprintPhase',
  description: '删除左侧临时蓝图中的指定阶段。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图阶段已删除', params, context)
  },
}

export const deleteBlueprintTask: ToolDefinition = {
  name: 'deleteBlueprintTask',
  description: '删除左侧临时蓝图中的指定任务。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    taskIndex: {
      ...blueprintIndexParameters.taskIndex,
      required: true,
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图任务已删除', params, context)
  },
}

export const deleteBlueprintSubtask: ToolDefinition = {
  name: 'deleteBlueprintSubtask',
  description: '删除左侧临时蓝图中的指定子任务。只能修改临时蓝图，不会写入正式项目。',
  type: 'ui',
  parameters: {
    phaseIndex: {
      ...blueprintIndexParameters.phaseIndex,
      required: true,
    },
    taskIndex: {
      ...blueprintIndexParameters.taskIndex,
      required: true,
    },
    subtaskIndex: {
      ...blueprintIndexParameters.subtaskIndex,
      required: true,
    },
    eventSummary: {
      type: 'string',
      description: '本次调整的简短说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('临时蓝图子任务已删除', params, context)
  },
}

export const closeBlueprint: ToolDefinition = {
  name: 'closeBlueprint',
  description: '暂停或放弃左侧临时项目蓝图规划。用户只是要去做其他事时使用 pause；用户明确不要这版规划时使用 discard。完成写入项目不能用本工具，必须调用 applyProjectBlueprint。',
  type: 'ui',
  parameters: {
    mode: {
      type: 'enum',
      description: '关闭方式：pause 保留蓝图稍后继续；discard 放弃本次规划。',
      enum: ['pause', 'discard'],
      required: true,
    },
    reason: {
      type: 'string',
      description: '关闭原因，用于工作台状态说明。',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    return buildPlanningUiToolResult('项目蓝图规划状态已更新', params, context)
  },
}

// ============================================
// applyProjectBlueprint - 应用项目蓝图
// ============================================

export const applyProjectBlueprint: ToolDefinition = {
  name: 'applyProjectBlueprint',
  description: '将完整项目规划/蓝图写入项目。用户说“写入项目”、“应用规划”、“同步项目结构”、“落库”、“把刚才的规划写进当前项目”、“不需要了，写入项目”时必须使用此工具。更新已有项目时，如果会覆盖或删除旧结构，必须先让用户明确确认，再把 allowDestructiveSync 设为 true。不要把“写入项目”作为任务标题调用 createTask；不要用 manageProjectPhases 处理完整项目规划。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '已有项目 ID 或项目编号。更新当前项目时使用；在项目上下文中可自动注入。',
    },
    mode: {
      type: 'enum',
      description: '写入模式。已有项目写入用 update_existing；只有用户明确要创建新项目时才用 create_new。',
      enum: ['update_existing', 'create_new'],
      default: 'update_existing',
    },
    blueprint: blueprintParameterDefinition,
    sourcePlanningSessionId: {
      type: 'string',
      description: '来源规划会话 ID。写入当前蓝图工作台内容时应传入，用于避免旧蓝图或临时拼装蓝图误写入。',
    },
    allowDestructiveSync: {
      type: 'boolean',
      description: '是否允许删除目标项目中蓝图未包含的阶段/任务。只有用户明确确认覆盖/删除旧结构时才能为 true。',
      default: false,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      if (!hasExplicitProjectBlueprintApplyConfirmation(context)) {
        return buildErrorResult(
          '当前对话还没有收到用户明确的“写入项目/应用规划/落库/同步到项目”指令，已拒绝把临时蓝图写入正式项目。',
          'Missing explicit project blueprint apply confirmation'
        )
      }

      const validated = ApplyProjectBlueprintParamsSchema.parse(params)
      const planningSession = getPlanningSessionFromContext(context)
      const sessionBlueprint = planningSession?.blueprint
        ? coercePlanningBlueprint(planningSession.blueprint)
        : null

      if (
        validated.sourcePlanningSessionId
        && !planningSession
      ) {
        return buildErrorResult(
          '未找到对应的规划会话，已拒绝写入以避免使用旧规划',
          'Planning session not found'
        )
      }

      if (
        validated.sourcePlanningSessionId
        && planningSession
        && validated.sourcePlanningSessionId !== planningSession.id
      ) {
        return buildErrorResult(
          '蓝图来源会话不匹配，已拒绝写入以避免使用旧规划',
          'Planning session mismatch'
        )
      }

      const parsedParamBlueprint = normalizeBlueprint(validated.blueprint)
      const paramSummary = summarizeBlueprint(parsedParamBlueprint)
      const shouldPreferSessionBlueprint = Boolean(
        sessionBlueprint
        && planningSession
        && planningSession.status !== 'APPLIED'
        && planningSession.status !== 'DISCARDED'
        && (validated.sourcePlanningSessionId === planningSession.id || paramSummary.phaseCount === 0 || paramSummary.taskCount === 0)
      )
      const blueprint = shouldPreferSessionBlueprint
        ? normalizeBlueprint(sessionBlueprint!)
        : parsedParamBlueprint
      const validationError = validateBlueprintCompleteness(blueprint)
      if (validationError) {
        return buildErrorResult(validationError, validationError)
      }
      const summary = summarizeBlueprint(blueprint)

      if (validated.mode === 'create_new') {
        const result = await createFullProject(blueprint, context.workspaceId, context.userId)
        if (!result.success || !result.projectId) {
          return buildErrorResult(
            `项目蓝图写入失败：${result.message || '未知错误'}`,
            result.message
          )
        }

        return buildSuccessResultWithNavigation(
          '项目蓝图已写入新项目',
          {
            projectId: result.projectId,
            projectName: blueprint.name,
            blueprint,
            stats: result.stats ?? {
              phasesCreated: summary.phaseCount,
              tasksCreated: summary.taskCount,
              subtasksCreated: summary.subtaskCount,
            },
            blueprintSummary: summary,
            _refresh: {
              type: 'project',
              projectId: result.projectId,
            },
            _projectBlueprintApplicationContext: {
              action: 'create',
              projectId: result.projectId,
              projectName: blueprint.name,
              stats: result.stats,
              blueprintSummary: summary,
            },
          },
          {
            action: 'navigate',
            target: { view: 'project', id: result.projectId },
            nextSteps: [
              {
                label: '查看项目',
                description: '检查已写入的阶段和任务',
                prompt: '查看当前项目结构',
                icon: 'plan',
              },
            ],
          }
        )
      }

      if (!validated.projectId) {
        return buildErrorResult('缺少项目 ID，无法写入当前项目', 'Missing projectId')
      }

      const resolvedProjectId = await resolveProjectIdByNumberOrId(validated.projectId, context.workspaceId)
      if (!resolvedProjectId) {
        return buildErrorResult('未找到项目，请检查项目编号/ID', 'Project not found')
      }

      if (!validated.allowDestructiveSync && await hasExistingProjectStructure(resolvedProjectId)) {
        return buildErrorResult(
          '当前项目已有阶段或任务。为避免误删现有结构，请先明确确认覆盖同步后再写入蓝图。',
          'Destructive project structure sync requires explicit confirmation'
        )
      }

      const result = await updateFullProject(resolvedProjectId, blueprint, context.userId)
      if (!result.success || !result.projectId) {
        return buildErrorResult(
          `项目蓝图写入失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      return buildSuccessResultWithNavigation(
        '项目蓝图已写入当前项目',
        {
            projectId: result.projectId,
            projectName: blueprint.name,
            blueprint,
            stats: result.stats ?? {
              phasesCreated: summary.phaseCount,
              tasksCreated: summary.taskCount,
            subtasksCreated: summary.subtaskCount,
          },
          blueprintSummary: summary,
          _refresh: {
            type: 'project',
            projectId: result.projectId,
          },
          _projectBlueprintApplicationContext: {
            action: 'update',
            projectId: result.projectId,
            projectName: blueprint.name,
            stats: result.stats,
            blueprintSummary: summary,
          },
        },
        {
          action: 'stay',
          target: { view: 'project', id: result.projectId },
          nextSteps: [
            {
              label: '查看项目结构',
              description: '检查阶段和任务是否符合规划',
              prompt: '查看当前项目结构',
              icon: 'plan',
            },
          ],
        }
      )
    } catch (error) {
      return buildErrorResult(
        `应用规划失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// Export all project tools
// ============================================

export const projectTools = [
  createProject,
  updateProject,
  deleteProject,
  queryProjects,
  getProjectDetail,
  openBlueprint,
  generateProjectPlan,
  updateProjectBlueprint,
  updateBlueprintStructure,
  updateBlueprintPhase,
  updateBlueprintTask,
  updateBlueprintSubtask,
  addBlueprintPhase,
  addBlueprintTask,
  addBlueprintSubtask,
  moveBlueprintTask,
  deleteBlueprintPhase,
  deleteBlueprintTask,
  deleteBlueprintSubtask,
  closeBlueprint,
  applyProjectBlueprint,
  manageProjectPhases,
  manageProjectUpdates,
  rememberProjectManagerMemory,
  getProjectManagerMemories,
]
