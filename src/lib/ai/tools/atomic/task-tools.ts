/**
 * Task Atomic Tools
 * 任务原子工具集
 */

import {
  createTaskWithUserId,
  updateTask as updateTaskAction,
  deleteTask as deleteTaskAction,
  getTask,
} from '@/app/actions/task'
import { confirmAiEngineeringTaskProposal as confirmAiEngineeringTaskProposalAction } from '@/app/actions/ai-engineering-task-proposal'
import { AiEngineeringTaskProposalSchema } from '@/lib/ai/engineering-task-proposal'
import { persistAiEngineeringTaskProposal } from '@/lib/ai/project-manager/prisma-ai-engineering-task-proposal-store'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { prisma } from '@/lib/prisma'
import { getSmartScheduler } from '@/lib/ai/intelligence'
import { buildTaskScheduleShiftPreview } from '@/lib/task-schedule'
import type { MentionEntity } from '@/lib/ai/mentions'
import {
  getScopeProjectId,
  getScopeTaskId,
  type OperationScope,
} from '@/lib/ai/operation-scope'
import { checkProjectPermission, checkWorkspacePermission } from '@/lib/permissions/permission'
import { mapPriorityText, mapStatusText, normalizeTaskTitleForSubtask, parseDateTimeInput, shouldPreserveExplicitSubtaskTitle } from './task-input-parsers'
import type {
  ToolDefinition,
  ToolParameterDefinition,
  ToolExecutionContext,
  ToolResult,
  ToolResultWithNavigation,
} from '../types'
import {
  buildSuccessResult,
  buildErrorResult,
  buildSuccessResultWithNavigation,
} from '../result-builder'
import {
  CreateTaskParamsSchema,
  UpdateTaskParamsSchema,
  DeleteTaskParamsSchema,
  QueryTasksParamsSchema,
  GetTaskDetailParamsSchema,
  UpdateTaskScheduleParamsSchema,
  PreviewTaskScheduleShiftParamsSchema,
  ApplyTaskScheduleShiftParamsSchema,
  BatchManageTasksParamsSchema,
} from '../types'

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

function normalizeLookupText(value: string): string {
  return normalizeName(value)
    .toLowerCase()
    .replace(/[「」『』"'“”‘’（）()【】\[\]{}]/g, '')
    .replace(/[，,。.!！?？:：;；、/\\|_-]+/g, '')
    .replace(/\s+/g, '')
}

function buildPhaseNameCandidates(value: string): string[] {
  const normalized = normalizeName(value)
  if (!normalized) return []

  const candidates = new Set<string>([normalized])
  const strippedQuotes = normalized.replace(/^["'「『“‘]|["'」』”’]$/g, '').trim()
  if (strippedQuotes) candidates.add(strippedQuotes)

  const withoutContextShell = strippedQuotes
    .replace(/^(?:在|到|给|为|把|将)\s*/, '')
    .replace(/\s*(?:中|里|内|下面|下|阶段中|阶段里|阶段内)$/, '')
    .trim()
  if (withoutContextShell) candidates.add(withoutContextShell)

  for (const candidate of [...candidates]) {
    const withoutSuffix = candidate.replace(/\s*(?:阶段|里程碑|milestone|phase)$/i, '').trim()
    if (withoutSuffix) candidates.add(withoutSuffix)
  }

  return [...candidates]
}

function phaseNameMatches(phaseName: string, requestedName: string): boolean {
  const phaseLookup = normalizeLookupText(phaseName)
  if (!phaseLookup) return false

  return buildPhaseNameCandidates(requestedName).some((candidate) => {
    const candidateLookup = normalizeLookupText(candidate)
    return !!candidateLookup && (
      phaseLookup === candidateLookup ||
      phaseLookup.includes(candidateLookup) ||
      candidateLookup.includes(phaseLookup)
    )
  })
}

function phaseNameAppearsInText(phaseName: string, text: string): boolean {
  const phaseLookup = normalizeLookupText(phaseName)
  const textLookup = normalizeLookupText(text)
  return !!phaseLookup && !!textLookup && textLookup.includes(phaseLookup)
}

function phaseNameAppearsInPhaseContext(phaseName: string, text: string): boolean {
  const phaseLookup = normalizeLookupText(phaseName)
  const textLookup = normalizeLookupText(text)
  if (!phaseLookup || !textLookup || !textLookup.includes(phaseLookup)) return false

  return textLookup.includes(`${phaseLookup}阶段`) ||
    textLookup.includes(`${phaseLookup}里程碑`) ||
    textLookup.includes(`在${phaseLookup}中`) ||
    textLookup.includes(`在${phaseLookup}里`) ||
    textLookup.includes(`在${phaseLookup}下`) ||
    textLookup.includes(`到${phaseLookup}中`) ||
    textLookup.includes(`到${phaseLookup}里`) ||
    textLookup.includes(`到${phaseLookup}下`) ||
    textLookup.includes(`给${phaseLookup}添加`) ||
    textLookup.includes(`为${phaseLookup}添加`)
}

function createStringListParameter(description: string): ToolParameterDefinition {
  return {
    type: 'array',
    description,
    items: {
      type: 'string',
      description: '条目',
    },
  }
}

function createProposalRefListParameter(description: string): ToolParameterDefinition {
  return {
    type: 'array',
    description,
    items: {
      type: 'object',
      description: '引用对象',
      properties: {
        id: {
          type: 'string',
          description: '对象 ID',
          required: true,
        },
        title: {
          type: 'string',
          description: '对象标题',
          required: true,
        },
      },
    },
  }
}

type TaskCreationDisplayFields = {
  projectName?: string
  projectColor?: string | null
  assigneeName?: string
  assigneeNames?: string[]
}

/**
 * 清洗项目名称中的常见前缀
 * 例如："项目打羽毛球" -> "打羽毛球"
 */
function cleanProjectNamePrefix(name: string): string {
  const prefixes = [
    '项目', '在项目', '给项目', '为项目', '到项目',
    'project', 'proj', 'in project', 'to project'
  ]
  let cleaned = name.trim()
  for (const prefix of prefixes) {
    if (cleaned.toLowerCase().startsWith(prefix.toLowerCase())) {
      cleaned = cleaned.slice(prefix.length).trim()
    }
  }
  // 去除可能的引号
  cleaned = cleaned.replace(/^["'「『]|["'」』]$/g, '').trim()
  return cleaned
}

function getProjectIdFromContext(context: ToolExecutionContext): string | undefined {
  const metadata = context.metadata as Record<string, unknown> | undefined
  if (!metadata) return undefined

  const explicitTargets = metadata.turnExplicitTargets as MentionEntity[] | undefined
  const explicitProject = explicitTargets?.find((target) => target.type === 'project')
  if (explicitProject?.id) {
    return explicitProject.id
  }

  return getScopeProjectId(metadata.operationScope as OperationScope | undefined)
}

function getCurrentSurface(context: ToolExecutionContext): OperationScope['surface'] | undefined {
  const metadata = context.metadata as Record<string, unknown> | undefined
  const operationScope = metadata?.operationScope as OperationScope | undefined
  return operationScope?.surface
}

function getCurrentTaskScopeId(context: ToolExecutionContext): string | undefined {
  const metadata = context.metadata as Record<string, unknown> | undefined
  return getScopeTaskId(metadata?.operationScope as OperationScope | undefined)
}

function isProjectManagerContext(context: ToolExecutionContext): boolean {
  const metadata = context.metadata as Record<string, unknown> | undefined
  const activeRoleId = metadata?.activeRoleId
  return activeRoleId === 'project-manager'
}

function setTime(date: Date, hour: number, minute: number): Date {
  const result = new Date(date)
  result.setHours(hour, minute, 0, 0)
  return result
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

function normalizeStartEndTimeRange(startTime?: Date, endTime?: Date): { startTime?: Date; endTime?: Date } {
  if (!startTime || !endTime) return { startTime, endTime }
  if (endTime.getTime() > startTime.getTime()) return { startTime, endTime }

  // 保底：结束时间至少晚于开始时间 1 小时
  return {
    startTime,
    endTime: new Date(startTime.getTime() + 60 * 60 * 1000),
  }
}

function formatScheduleDate(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null
}

function parseScheduleDateField(
  value: string | null | undefined,
  field: 'startTime' | 'endTime' | 'dueDate',
  base?: Date
): Date | null | undefined {
  if (value === undefined) {
    return undefined
  }

  if (value === null || value === '') {
    return null
  }

  const defaults = field === 'startTime'
    ? { defaultHour: 9, defaultMinute: 0 }
    : { defaultHour: 18, defaultMinute: 0 }

  return parseDateTimeInput(value, {
    now: base,
    ...defaults,
  }) ?? undefined
}

function buildScheduleUpdateData(input: {
  startTime?: string | null
  endTime?: string | null
  dueDate?: string | null
  isAllDay?: boolean
}) {
  const data: Parameters<typeof updateTaskAction>[1] = {}

  const parsedStart = parseScheduleDateField(input.startTime, 'startTime')
  if (input.startTime !== undefined) {
    if (parsedStart === undefined) {
      return { error: '无法解析开始时间，请使用如"2026-01-20 09:00"或"今天上午9点"' }
    }
    data.startTime = parsedStart
  }

  const parsedEnd = parseScheduleDateField(input.endTime, 'endTime', data.startTime ?? undefined)
  if (input.endTime !== undefined) {
    if (parsedEnd === undefined) {
      return { error: '无法解析结束时间，请使用如"2026-01-20 16:00"或"今天下午4点"' }
    }
    data.endTime = parsedEnd
  }

  const parsedDueDate = parseScheduleDateField(input.dueDate, 'dueDate', data.endTime ?? data.startTime ?? undefined)
  if (input.dueDate !== undefined) {
    if (parsedDueDate === undefined) {
      return { error: '无法解析截止日期，请使用如"2026-01-20 17:00"或"明天下午5点"' }
    }
    data.dueDate = parsedDueDate
  }

  if (input.isAllDay !== undefined) {
    data.isAllDay = input.isAllDay
  }

  return { data }
}

function calculateShiftMinutes(input: {
  shiftMinutes?: number
  newStartTime?: string
  newEndTime?: string
}, anchor: {
  startTime: Date | null
  endTime: Date | null
}) {
  if (typeof input.shiftMinutes === 'number' && Number.isFinite(input.shiftMinutes)) {
    return Math.trunc(input.shiftMinutes)
  }

  if (input.newEndTime && anchor.endTime) {
    const parsed = parseDateTimeInput(input.newEndTime, { now: anchor.endTime, defaultHour: 18, defaultMinute: 0 })
    if (!parsed) return null
    return Math.round((parsed.getTime() - anchor.endTime.getTime()) / 60000)
  }

  if (input.newStartTime && anchor.startTime) {
    const parsed = parseDateTimeInput(input.newStartTime, { now: anchor.startTime, defaultHour: 9, defaultMinute: 0 })
    if (!parsed) return null
    return Math.round((parsed.getTime() - anchor.startTime.getTime()) / 60000)
  }

  return null
}

async function getSchedulableProjectTasks(projectId: string, workspaceId: string) {
  return prisma.task.findMany({
    where: {
      projectId,
      workspaceId,
      parentId: null,
      deletedAt: null,
      status: { notIn: ['DONE', 'ARCHIVED', 'DELETED'] },
    },
    orderBy: [
      { order: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      title: true,
      projectId: true,
      phaseId: true,
      parentId: true,
      order: true,
      startTime: true,
      endTime: true,
      dueDate: true,
      isAllDay: true,
      workspaceId: true,
      creatorId: true,
      assigneeId: true,
      assignees: { select: { userId: true } },
    },
  })
}

type ScheduleChangeLike = {
    task: {
      id?: string
      title?: string
    }
    before: {
      startTime: Date | null
      endTime: Date | null
      dueDate: Date | null
    }
    after: {
      startTime: Date | null
      endTime: Date | null
      dueDate: Date | null
    }
}

function serializeScheduleChanges(changes: ScheduleChangeLike[]) {
  return changes
    .filter((change) => change.task.id)
    .map((change) => ({
      taskId: change.task.id!,
      title: change.task.title ?? '',
      before: {
        startTime: formatScheduleDate(change.before.startTime),
        endTime: formatScheduleDate(change.before.endTime),
        dueDate: formatScheduleDate(change.before.dueDate),
      },
      after: {
        startTime: formatScheduleDate(change.after.startTime),
        endTime: formatScheduleDate(change.after.endTime),
        dueDate: formatScheduleDate(change.after.dueDate),
      },
    }))
}

async function resolveProjectIdByName(projectName: string, workspaceId: string): Promise<string | null> {
  const rawName = normalizeName(projectName)
  if (!rawName) return null

  // 清洗常见前缀
  const cleanedName = cleanProjectNamePrefix(rawName)

  // 准备多个候选名称用于匹配
  const candidates = [cleanedName]
  if (cleanedName !== rawName) {
    candidates.push(rawName) // 也尝试原始名称
  }

  // 支持项目编号：p123 / P-123
  const codeMatch = /^p[\s\-_]?(\d+)$/i.exec(cleanedName)
  if (codeMatch) {
    const number = parseInt(codeMatch[1], 10)
    if (Number.isFinite(number)) {
      const project = await prisma.project.findUnique({
        where: { workspaceId_number: { workspaceId, number } },
        select: { id: true },
      })
      if (project) return project.id
    }
  }

  // 1. 精确匹配（尝试所有候选名称）
  for (const name of candidates) {
    const exact = await prisma.project.findFirst({
      where: {
        workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' },
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    })
    if (exact) return exact.id
  }

  // 2. 模糊匹配：项目名包含输入
  for (const name of candidates) {
    const fuzzy = await prisma.project.findFirst({
      where: {
        workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' },
        name: { contains: name, mode: 'insensitive' },
      },
      select: { id: true },
      orderBy: { updatedAt: 'desc' },
    })
    if (fuzzy) return fuzzy.id
  }

  // 3. 反向模糊匹配：输入包含项目名（处理用户输入过长的情况）
  const allProjects = await prisma.project.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      status: { not: 'DELETED' },
    },
    select: { id: true, name: true },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  })

  for (const name of candidates) {
    const lowerName = name.toLowerCase()
    for (const project of allProjects) {
      if (lowerName.includes(project.name.toLowerCase())) {
        return project.id
      }
    }
  }

  return null
}

async function resolveAssigneeIdByName(assigneeName: string, workspaceId: string): Promise<string | null> {
  const name = normalizeName(assigneeName)
  if (!name) return null

  const user = await prisma.workspaceMember.findFirst({
    where: {
      workspaceId,
      user: { name: { equals: name, mode: 'insensitive' } },
    },
    select: { userId: true },
  })
  if (user) return user.userId

  const fuzzy = await prisma.workspaceMember.findFirst({
    where: {
      workspaceId,
      user: { name: { contains: name, mode: 'insensitive' } },
    },
    select: { userId: true },
    orderBy: { joinedAt: 'asc' },
  })
  return fuzzy?.userId ?? null
}

/**
 * 验证 assigneeId 是否是有效的用户 ID
 * 如果无效则返回 null，调用方应回退到 context.userId
 */
async function validateAssigneeId(assigneeId: string | undefined | null, workspaceId: string): Promise<string | null> {
  if (!assigneeId) return null

  // 检查是否是有效的 CUID 或 UUID 格式
  const idRegex = /^[a-z0-9]{20,}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!idRegex.test(assigneeId)) {
    console.warn(`[validateAssigneeId] Invalid ID format: ${assigneeId}`)
    return null
  }

  // 检查用户是否存在且是工作区成员
  try {
    const user = await prisma.user.findUnique({
      where: { id: assigneeId },
      select: { id: true },
    })

    if (!user) {
      console.warn(`[validateAssigneeId] User not found: ${assigneeId}`)
      return null
    }

    // 检查用户是否是工作区成员或所有者
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    })

    if (workspace?.ownerId === assigneeId) {
      return assigneeId
    }

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: { userId: assigneeId, workspaceId },
      },
    })

    if (!membership) {
      console.warn(`[validateAssigneeId] User ${assigneeId} is not a member of workspace ${workspaceId}`)
      return null
    }

    return assigneeId
  } catch (err) {
    console.error('[validateAssigneeId] Error validating assignee:', err)
    return null
  }
}

/**
 * 验证或解析 phaseId
 * 支持传入 phaseId 或 phase 名称，返回有效的 phaseId 或 null
 */
async function validateOrResolvePhaseId(
  phaseIdOrName: string | undefined | null,
  projectId: string | undefined | null,
  options: { requirePhaseContext?: boolean } = {}
): Promise<string | null> {
  const requestedName = normalizeName(phaseIdOrName ?? '')
  if (!requestedName || !projectId) return null

  // 检查是否是有效的 CUID 格式（Prisma 默认使用 CUID）
  const cuidRegex = /^[a-z0-9]{20,}$/i
  const isCuid = cuidRegex.test(requestedName)

  try {
    if (isCuid) {
      // 如果是 CUID 格式，直接验证是否存在
      const phase = await prisma.projectPhase.findFirst({
        where: {
          id: requestedName,
          projectId: projectId,
        },
        select: { id: true },
      })

      if (phase) {
        return phase.id
      }
      console.warn(`[validateOrResolvePhaseId] Phase not found: ${requestedName}`)
      return null
    } else {
      // 如果不是 CUID 格式，先尝试按名称查找
      const candidates = buildPhaseNameCandidates(requestedName)
      for (const candidate of candidates) {
        const exactPhase = await prisma.projectPhase.findFirst({
          where: {
            projectId: projectId,
            name: {
              equals: candidate,
              mode: 'insensitive',
            },
          },
          select: { id: true, name: true },
        })

        if (exactPhase) {
          console.log(`[validateOrResolvePhaseId] Resolved phase name "${requestedName}" to ID: ${exactPhase.id}`)
          return exactPhase.id
        }
      }

      const phase = await prisma.projectPhase.findFirst({
        where: {
          projectId: projectId,
          OR: candidates.map((candidate) => ({
            name: {
              contains: candidate,
              mode: 'insensitive' as const,
            },
          })),
        },
        select: { id: true, name: true },
      })

      if (phase) {
        console.log(`[validateOrResolvePhaseId] Resolved phase name "${requestedName}" to ID: ${phase.id}`)
        return phase.id
      }

      const projectPhases = await prisma.projectPhase.findMany({
        where: { projectId },
        select: { id: true, name: true },
        orderBy: { order: 'asc' },
      })
      const fuzzyPhase = projectPhases.find((projectPhase) =>
        phaseNameMatches(projectPhase.name, requestedName) ||
        (options.requirePhaseContext
          ? phaseNameAppearsInPhaseContext(projectPhase.name, requestedName)
          : phaseNameAppearsInText(projectPhase.name, requestedName))
      )
      if (fuzzyPhase) {
        console.log(`[validateOrResolvePhaseId] Fuzzy resolved phase name "${requestedName}" to ID: ${fuzzyPhase.id}`)
        return fuzzyPhase.id
      }

      console.warn(`[validateOrResolvePhaseId] Phase not found by name: ${requestedName}`)
      return null
    }
  } catch (err) {
    console.error('[validateOrResolvePhaseId] Error:', err)
    return null
  }
}

/**
 * 通过 ID 或 Task Number (如 "UX-123", "123") 解析任务 ID
 * 注意：此函数会排除已删除的任务（deletedAt 不为 null 的任务）
 */
async function resolveTaskIdByNumberOrId(
  idOrNumber: string | undefined | null,
  workspaceId: string
): Promise<string | null> {
  if (!idOrNumber) return null

  // 1. 尝试作为 CUID 直接查找
  const cuidRegex = /^[a-z0-9]{15,}$/i
  if (cuidRegex.test(idOrNumber)) {
    const task = await prisma.task.findUnique({
      where: { id: idOrNumber },
      select: { id: true, workspaceId: true, deletedAt: true }
    })
    // 检查任务是否存在、属于当前工作区、且未被删除
    if (task && task.workspaceId === workspaceId && !task.deletedAt) return task.id
  }

  // 2. 尝试作为 Task Number 查找
  // 移除可能的前缀（如 "T-", "TASK-" 等）
  const numberStr = idOrNumber.replace(/^[a-zA-Z\-_]+/, '')
  const number = parseInt(numberStr, 10)

  if (!isNaN(number)) {
    const task = await prisma.task.findUnique({
      where: {
        workspaceId_number: {
          workspaceId,
          number
        }
      },
      select: { id: true, deletedAt: true }
    })
    // 检查任务是否存在且未被删除
    if (task && !task.deletedAt) {
      console.log(`[resolveTaskId] Resolved task number ${number} to ID: ${task.id}`)
      return task.id
    }
  }

  return null
}

/**
 * 通过任务标题模糊搜索解析任务 ID
 * 优先精确匹配，其次模糊匹配，返回最近更新的任务
 * @param checkAmbiguous - 如果为 true，会检查是否有多个匹配并返回匹配数量
 */
async function resolveTaskIdByTitle(
  title: string | undefined | null,
  workspaceId: string,
  checkAmbiguous: boolean = false
): Promise<{ id: string | null; title?: string; matchCount?: number }> {
  if (!title) return { id: null }

  const normalizedTitle = normalizeName(title)
  if (!normalizedTitle) return { id: null }

  // 1. 尝试精确匹配
  const exact = await prisma.task.findFirst({
    where: {
      workspaceId,
      deletedAt: null,
      status: { not: 'DELETED' },
      title: { equals: normalizedTitle, mode: 'insensitive' },
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: 'desc' },
  })
  if (exact) {
    console.log(`[resolveTaskIdByTitle] Exact match: "${normalizedTitle}" -> ${exact.id}`)
    return { id: exact.id, title: exact.title, matchCount: 1 }
  }

  // 2. 尝试模糊匹配（contains）
  if (checkAmbiguous) {
    // 检查有多少个匹配
    const fuzzyMatches = await prisma.task.findMany({
      where: {
        workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' },
        title: { contains: normalizedTitle, mode: 'insensitive' },
      },
      select: { id: true, title: true },
      orderBy: { updatedAt: 'desc' },
      take: 10, // 最多返回10个
    })

    if (fuzzyMatches.length === 0) {
      console.warn(`[resolveTaskIdByTitle] No match found for: "${normalizedTitle}"`)
      return { id: null, matchCount: 0 }
    }

    if (fuzzyMatches.length === 1) {
      console.log(`[resolveTaskIdByTitle] Single fuzzy match: "${normalizedTitle}" -> ${fuzzyMatches[0].id} (${fuzzyMatches[0].title})`)
      return { id: fuzzyMatches[0].id, title: fuzzyMatches[0].title, matchCount: 1 }
    }

    // 多个匹配
    console.log(`[resolveTaskIdByTitle] Multiple fuzzy matches (${fuzzyMatches.length}): "${normalizedTitle}"`)
    return { id: null, matchCount: fuzzyMatches.length }
  }

  // 不检查歧义，直接返回第一个模糊匹配
  const fuzzy = await prisma.task.findFirst({
    where: {
      workspaceId,
      deletedAt: null,
      status: { not: 'DELETED' },
      title: { contains: normalizedTitle, mode: 'insensitive' },
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: 'desc' },
  })
  if (fuzzy) {
    console.log(`[resolveTaskIdByTitle] Fuzzy match: "${normalizedTitle}" -> ${fuzzy.id} (${fuzzy.title})`)
    return { id: fuzzy.id, title: fuzzy.title }
  }

  console.warn(`[resolveTaskIdByTitle] No match found for: "${normalizedTitle}"`)
  return { id: null }
}

// ============================================
// confirmAiEngineeringTaskProposal - 确认 AI 研发任务提案
// ============================================

export const confirmAiEngineeringTaskProposal: ToolDefinition = {
  name: 'confirmAiEngineeringTaskProposal',
  description: '将 AI项目经理已经整理好的 AI 研发任务提案确认成正式任务，并自动交给 AI研发工程师进入执行链。只有在用户已经明确同意创建该研发任务时才调用。',
  type: 'atomic',
  parameters: {
    proposalId: {
      type: 'string',
      description: '提案 ID。若本轮已有稳定提案 ID，应优先传入。',
    },
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    title: {
      type: 'string',
      description: '正式任务标题',
      required: true,
    },
    projectId: {
      type: 'string',
      description: '所属项目 ID',
    },
    projectName: {
      type: 'string',
      description: '所属项目名称（可选，仅用于补充上下文）',
    },
    phaseId: {
      type: 'string',
      description: '所属阶段 ID',
    },
    phaseName: {
      type: 'string',
      description: '所属阶段名称（可选，仅用于补充上下文）',
    },
    priority: {
      type: 'enum',
      description: '任务优先级',
      enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
    },
    targetAiEmployeeId: {
      type: 'string',
      description: '目标 AI研发工程师 ID',
      required: true,
    },
    targetAiEmployeeName: {
      type: 'string',
      description: '目标 AI研发工程师名称',
    },
    businessGoal: {
      type: 'string',
      description: '本次研发任务最终要实现的业务目标',
      required: true,
    },
    businessContext: {
      type: 'string',
      description: '当前业务背景、问题上下文和约束',
      required: true,
    },
    whyNow: {
      type: 'string',
      description: '为什么当前要优先推进这个任务',
    },
    scopeIn: createStringListParameter('明确纳入本次任务范围的内容'),
    scopeOut: createStringListParameter('明确排除在本次任务范围外的内容'),
    targetRepositoryId: {
      type: 'string',
      description: '目标仓库 ID',
    },
    targetRepositoryName: {
      type: 'string',
      description: '目标仓库名称',
    },
    targetModules: createStringListParameter('重点涉及的模块、子系统或领域'),
    targetPaths: createStringListParameter('重点涉及的文件路径或目录'),
    relatedDocumentRefs: createProposalRefListParameter('相关文档引用'),
    relatedTaskRefs: createProposalRefListParameter('相关任务引用'),
    dependencyTaskRefs: createProposalRefListParameter('依赖任务引用'),
    constraints: createStringListParameter('实现约束、依赖或前提条件'),
    deliverables: createStringListParameter('预期交付物'),
    acceptanceCriteria: createStringListParameter('验收标准'),
    testRequirements: createStringListParameter('测试要求'),
    documentationRequirements: createStringListParameter('文档要求'),
    requiredArtifacts: {
      type: 'array',
      description: '必须产出的执行工件',
      items: {
        type: 'enum',
        description: '工件类型',
        enum: ['PATCH_ARTIFACT', 'LOCAL_BRANCH', 'TEST_RESULT', 'RUN_SUMMARY'],
      },
    },
    risks: createStringListParameter('主要风险'),
    limitations: createStringListParameter('当前限制'),
    disallowedActions: createStringListParameter('禁止执行的动作'),
    assumptions: createStringListParameter('当前方案依赖的假设'),
    humanDecisionBoundaries: createStringListParameter('需要人工拍板的边界'),
  },
  execute: async (params: Record<string, unknown>): Promise<ToolResult> => {
    try {
      const result = await confirmAiEngineeringTaskProposalAction(params)

      if (!result.success || !result.task) {
        return buildErrorResult(
          result.message || '确认 AI 研发任务提案失败',
          result.message || '确认 AI 研发任务提案失败'
        )
      }

      const successResult = buildSuccessResultWithNavigation(
        result.message || 'AI 研发任务提案已确认',
        {
          task: result.task,
          executionStart: result.executionStart ?? null,
          proposalId: result.proposalId ?? null,
          targetAiEmployeeId: result.targetAiEmployeeId,
          _refresh: {
            type: 'tasks',
            taskId: result.task.id,
            projectId: result.task.projectId ?? null,
          },
        },
        {
          action: 'navigate',
          target: {
            view: 'task-detail',
            id: result.task.id,
            projectId: result.task.projectId ?? undefined,
          },
          nextSteps: [
            {
              label: '查看执行任务',
              description: '打开任务详情，继续查看 packet、执行状态和 Ask Human',
              prompt: `打开任务「${result.task.title}」详情`,
              icon: 'task',
            },
          ],
        }
      )

      const enrichedResult = {
        ...successResult,
        task: result.task,
        executionStart: result.executionStart ?? null,
        proposalId: result.proposalId ?? null,
        targetAiEmployeeId: result.targetAiEmployeeId,
      }

      return enrichedResult as ToolResult
    } catch (error) {
      return buildErrorResult(
        `确认 AI 研发任务提案失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// previewAiEngineeringTaskProposal - 预览 AI 研发任务提案
// ============================================

export const previewAiEngineeringTaskProposal: ToolDefinition = {
  name: 'previewAiEngineeringTaskProposal',
  description: '展示一张待用户确认的 AI 研发任务提案卡。此工具不会创建任务，也不会进入执行链；仅当用户明确要求把事项交给 AI研发工程师执行代码/本地运行时才使用。普通项目规划、阶段拆解、任务补齐不能调用此工具。',
  type: 'atomic',
  parameters: confirmAiEngineeringTaskProposal.parameters,
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const parsed = AiEngineeringTaskProposalSchema.safeParse(params)
      if (!parsed.success) {
        return buildErrorResult(
          parsed.error.issues[0]?.message || 'AI 研发任务提案格式不正确',
          parsed.error.issues[0]?.message || 'AI 研发任务提案格式不正确'
        )
      }

      const storedProposal = await persistAiEngineeringTaskProposal({
        proposalId: parsed.data.proposalId ?? null,
        workspaceId: parsed.data.workspaceId,
        projectId: parsed.data.projectId ?? null,
        phaseId: parsed.data.phaseId ?? null,
        sourceTaskId: getCurrentTaskScopeId(context) ?? null,
        title: parsed.data.title,
        priority: parsed.data.priority,
        targetEmployeeId: parsed.data.targetAiEmployeeId,
        proposalPayload: parsed.data,
        createdById: context.userId,
      })

      try {
        await createProjectManagerActionLog({
          workspaceId: storedProposal.workspaceId,
          projectId: storedProposal.projectId,
          proposalId: storedProposal.id,
          employeeId: storedProposal.targetEmployeeId,
          actionType: 'AI_ENGINEERING_PROPOSAL_DRAFTED',
          actionStatus: 'COMPLETED',
          summary: `生成 AI 研发提案「${storedProposal.title}」等待确认`,
          actionPayload: {
            phaseId: storedProposal.phaseId,
            sourceTaskId: storedProposal.sourceTaskId,
            priority: storedProposal.priority,
          },
          createdById: context.userId,
        })
      } catch (error) {
        console.error('Failed to create project manager action log for AI engineering proposal draft:', error)
      }

      return buildSuccessResult(
        'AI 研发任务提案已生成，等待确认',
        {
          proposalId: storedProposal.id,
          proposal: storedProposal.proposal,
          status: storedProposal.status,
        }
      )
    } catch (error) {
      return buildErrorResult(
        `生成 AI 研发任务提案失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// createTask - 创建任务
// ============================================

export const createTask: ToolDefinition = {
  name: 'createTask',
  description: '创建新任务。可以创建项目任务或个人任务（Inbox），也可以通过指定 parentId/parentTitle 创建子任务。重要：当用户通过任务名称（如"为 开发会议 创建子任务"）指定父任务时，必须使用 parentTitle 参数传入任务名称，系统会自动匹配。如果用户在项目详情页创建任务，必须从上下文中获取 projectId 并传入。',
  type: 'atomic',
  parameters: {
    title: {
      type: 'string',
      description: '任务标题（只写事项本身，不要包含“任务/子任务/待办/事项”等套话；子任务标题不要带“子任务”字样）',
      required: true,
    },
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    description: {
      type: 'string',
      description: '任务描述（支持 Markdown）',
    },
    projectId: {
      type: 'string',
      description: '所属项目 ID。重要：如果用户在项目详情页，必须使用当前项目的 ID；不填则创建到 Inbox',
    },
    projectName: {
      type: 'string',
      description: '所属项目名称（当 projectId 未提供时使用，系统会自动解析为项目 ID）',
    },
    parentId: {
      type: 'string',
      description: '父任务 ID 或 编号。可以是确切的 ID (如 mkp...)，也可以是任务编号 (如 "62", "t62", "TASK-62")。如果不确定 ID，请直接传入编号。',
    },
    parentTitle: {
      type: 'string',
      description: '父任务标题/名称（推荐）。当用户通过名称引用父任务时使用此参数，如"为 开发会议 创建子任务"应传入 parentTitle="开发会议"',
    },
    phaseId: {
      type: 'string',
      description: '所属阶段/里程碑 ID 或名称（如 "MVP验证"），系统会自动解析名称为 ID',
    },
    phaseName: {
      type: 'string',
      description: '所属阶段名称（推荐）。当用户说“在某某阶段中添加任务”时，把该阶段文字填到这里，系统会自动解析为 ID',
    },
    status: {
      type: 'enum',
      description: '任务状态',
      enum: ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED'],
    },
    statusText: {
      type: 'string',
      description: '任务状态文本（如“待办/进行中/已完成”，系统会自动映射为 status）',
    },
    priority: {
      type: 'enum',
      description: '任务优先级',
      enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
    },
    priorityText: {
      type: 'string',
      description: '任务优先级文本（如“P0/P1/紧急/高/中/低”，系统会自动映射为 priority）',
    },
    dueDate: {
      type: 'string',
      description: '截止日期/最后期限（ISO 8601 或自然语言）。注意：这是任务必须完成的最后期限，不是结束时间。如"周五前完成"',
    },
    startTime: {
      type: 'string',
      description: '开始时间，包含日期和时间（ISO 8601 或自然语言，如"今天14:00"、"明天上午9点"）',
    },
    endTime: {
      type: 'string',
      description: '结束时间，包含日期和时间（ISO 8601 或自然语言，如"今天16:00"、"明天下午5点"）。用于指定任务的结束时间点，如会议结束时间',
    },
    reminderTime: {
      type: 'string',
      description: '提醒时间（ISO 8601 或自然语言，如“下午1点”）',
    },
    assigneeId: {
      type: 'string',
      description: '指派人 ID。注意：当用户说"指派给我"时，不需要传此参数，系统会自动指派给当前用户',
    },
    assigneeName: {
      type: 'string',
      description: '指派人名称（当 assigneeId 未提供时使用，系统会自动解析为成员 ID）',
    },
    assigneeNames: {
      type: 'array',
      description: '多个指派人名称（系统会自动解析为成员 ID）',
      items: { type: 'string', description: '成员名称' },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = CreateTaskParamsSchema.parse({
        ...params,
        workspaceId: params.workspaceId || context.workspaceId,
      })

      console.log('[createTask] Tool invoked with params:', {
        title: validated.title,
        parentId: validated.parentId,
        workspaceId: validated.workspaceId,
        projectId: validated.projectId
      })

      const rawUserMessage = typeof context.metadata?.userMessage === 'string'
        ? context.metadata.userMessage
        : undefined
      const preserveSubtaskTitle = !!validated.parentId && shouldPreserveExplicitSubtaskTitle(validated.title, rawUserMessage)
      const normalizedTitle = validated.parentId && !preserveSubtaskTitle
        ? normalizeTaskTitleForSubtask(validated.title)
        : validated.title.trim()

      const projectIdFromContext = getProjectIdFromContext(context)

      // 解析优先级：显式 projectId > projectName > 上下文 projectId
      let resolvedProjectId: string | undefined = validated.projectId ?? undefined
      if (!resolvedProjectId && validated.projectName) {
        const id = await resolveProjectIdByName(validated.projectName, validated.workspaceId)
        if (id) resolvedProjectId = id
      }
      if (!resolvedProjectId && projectIdFromContext) {
        resolvedProjectId = projectIdFromContext
      }

      // 优先级：显式 priority（非 NONE） > priorityText 映射 > SmartScheduler
      const priorityFromText = mapPriorityText(validated.priorityText)
      const hasExplicitPriority = !!validated.priority && validated.priority !== 'NONE'

      // 如果用户没有指定优先级（或为 NONE），使用 SmartScheduler 预测
      let predictedPriority: string | undefined
      let predictionApplied = false

      if (!hasExplicitPriority && !priorityFromText) {
        try {
          const scheduler = getSmartScheduler()
          const prediction = await scheduler.autoSetTaskAttributes({
            title: validated.title,
            description: validated.description,
            projectId: resolvedProjectId ?? undefined,
            creatorId: context.userId,
            workspaceId: validated.workspaceId,
          })

          if (prediction.applied && prediction.priority) {
            predictedPriority = prediction.priority
            predictionApplied = true
            console.log('[createTask] SmartScheduler predicted priority:', predictedPriority)
          }
        } catch (err) {
          console.error('[createTask] SmartScheduler prediction failed:', err)
        }
      }

      // 状态：显式 status > statusText 映射
      const statusFromText = mapStatusText(validated.statusText)
      const effectiveStatus = validated.status || (statusFromText as any) || undefined

      // 指派人解析：
      // 1) assigneeId / assigneeIds（ID）优先
      // 2) assigneeName / assigneeNames（名称）自动解析为 ID
      // 3) 兜底回到 context.userId
      const candidateIds: string[] = []

      if (validated.assigneeId) candidateIds.push(validated.assigneeId)
      if (Array.isArray(validated.assigneeIds)) candidateIds.push(...validated.assigneeIds)

      const nameCandidates = [
        ...(validated.assigneeName ? [validated.assigneeName] : []),
        ...(Array.isArray(validated.assigneeNames) ? validated.assigneeNames : []),
      ]
        .map(normalizeName)
        .filter(Boolean)

      for (const name of nameCandidates) {
        if (['我', '自己', 'me', 'myself'].includes(name.toLowerCase())) {
          candidateIds.push(context.userId)
          continue
        }
        const id = await resolveAssigneeIdByName(name, validated.workspaceId)
        if (id) candidateIds.push(id)
      }

      const uniqueCandidateIds = [...new Set(candidateIds)]
      const validatedCandidateIds: string[] = []
      for (const id of uniqueCandidateIds) {
        const ok = await validateAssigneeId(id, validated.workspaceId)
        if (ok) validatedCandidateIds.push(ok)
      }

      const finalAssigneeId = validatedCandidateIds[0] || context.userId
      const finalAssigneeIds = validatedCandidateIds.length > 0 ? validatedCandidateIds : undefined

      // 日期解析（允许自然语言）
      let parsedDueDate: Date | undefined
      if (validated.dueDate) {
        const parsed = parseDateTimeInput(validated.dueDate, { defaultHour: 18, defaultMinute: 0 })
        if (!parsed) {
          return buildErrorResult('无法解析截止日期，请使用如"2026-01-20 17:00"或"明天下午5点"', 'Invalid dueDate')
        }
        parsedDueDate = parsed
      }

      let parsedStartTime: Date | undefined
      if (validated.startTime) {
        const parsed = parseDateTimeInput(validated.startTime, { defaultHour: 9, defaultMinute: 0 })
        if (!parsed) {
          return buildErrorResult('无法解析开始时间，请使用如"2026-01-20 09:00"或"今天上午9点"', 'Invalid startTime')
        }
        parsedStartTime = parsed
      }

      let parsedEndTime: Date | undefined
      if (validated.endTime) {
        const parsed = parseDateTimeInput(validated.endTime, { defaultHour: 18, defaultMinute: 0 })
        if (!parsed) {
          return buildErrorResult('无法解析结束时间，请使用如"2026-01-20 16:00"或"今天下午4点"', 'Invalid endTime')
        }
        parsedEndTime = parsed
      }

      let parsedReminderTime: Date | undefined
      if (validated.reminderTime) {
        const base = parsedStartTime ?? parsedDueDate ?? new Date()
        const parsed = parseDateTimeInput(validated.reminderTime, { now: base, defaultHour: 9, defaultMinute: 0 })
        if (!parsed) {
          return buildErrorResult('无法解析提醒时间，请使用如"2026-01-20 13:00"或"下午1点"', 'Invalid reminderTime')
        }
        parsedReminderTime = parsed
      }

      // 验证或解析 phaseId（支持传入名称）
      const phaseInput = validated.phaseName ?? validated.phaseId ?? rawUserMessage
      const validatedPhaseId = validated.parentId
        ? null
        : await validateOrResolvePhaseId(phaseInput, resolvedProjectId, {
          requirePhaseContext: !validated.phaseName && !validated.phaseId && !!rawUserMessage,
        })

      // 解析 parentId：支持 CUID、Task Number 或通过 parentTitle 模糊匹配
      let resolvedParentId: string | undefined = undefined
      if (validated.parentId) {
        const resolved = await resolveTaskIdByNumberOrId(validated.parentId, validated.workspaceId)
        if (resolved) {
          resolvedParentId = resolved
        } else {
          console.warn(`[createTask] Failed to resolve parentId: ${validated.parentId}`)
          // 如果解析失败，但格式看起来像 CUID (支持自定义ID长度，通常 >15)，可能是已删除或无权限，仍尝试传入 let backend handle error
          if (/^[a-z0-9]{15,}$/i.test(validated.parentId)) {
            resolvedParentId = validated.parentId
          }
          // 如果是数字且没找到，可能输入错误，但也无法处理，只能让 Action 报错或忽略
        }
      }

      // 如果 parentId 未提供或解析失败，尝试通过 parentTitle 模糊搜索
      if (!resolvedParentId && validated.parentTitle) {
        const resolveResult = await resolveTaskIdByTitle(validated.parentTitle, validated.workspaceId)
        if (resolveResult.id) {
          resolvedParentId = resolveResult.id
          console.log(`[createTask] Resolved parentTitle "${validated.parentTitle}" to ID: ${resolveResult.id}`)
        } else {
          return buildErrorResult(
            `未找到名为"${validated.parentTitle}"的任务，无法创建子任务`,
            'Parent task not found by title'
          )
        }
      }

      const result = await createTaskWithUserId({
        title: normalizedTitle,
        workspaceId: validated.workspaceId,
        description: validated.description,
        // 子任务：让服务端从父任务继承项目，避免模型误填 projectId 造成权限/项目校验失败
        projectId: resolvedParentId ? undefined : (resolvedProjectId ?? undefined),
        parentId: resolvedParentId,
        // 子任务：让服务端从父任务继承 phaseId
        phaseId: resolvedParentId ? undefined : (validatedPhaseId ?? undefined),
        status: effectiveStatus as any,
        priority: (hasExplicitPriority ? validated.priority : undefined) || (priorityFromText as any) || (predictedPriority as any) || undefined,
        dueDate: parsedDueDate,
        startTime: parsedStartTime,
        endTime: parsedEndTime,
        reminderTime: parsedReminderTime,
        assigneeId: finalAssigneeId,
        assigneeIds: finalAssigneeIds,
        preserveTitle: preserveSubtaskTitle,
      }, context.userId)

      if (!result.success || !result.task) {
        return buildErrorResult(
          `任务创建失败：${result.message || '未知错误'}`,
          result.message
        )
      }
      // 构建返回消息 - 根据上下文生成动态的下一步建议
      let message: string
      if (resolvedParentId) {
        // 子任务：获取父任务标题
        let parentTitle = validated.parentTitle
        if (!parentTitle) {
          const parentTask = await prisma.task.findUnique({
            where: { id: resolvedParentId },
            select: { title: true },
          })
          parentTitle = parentTask?.title
        }
        message = `子任务「${normalizedTitle}」创建成功`
        if (parentTitle) {
          message += `（父任务：${parentTitle}）`
        }
        message += '。还需要继续添加其他子任务吗？'
      } else if (resolvedProjectId) {
        // 项目任务：获取项目名称
        let projectName: string | undefined
        try {
          const project = await prisma.project.findUnique({
            where: { id: resolvedProjectId },
            select: { name: true },
          })
          projectName = project?.name
        } catch { /* ignore */ }

        message = `任务「${normalizedTitle}」创建成功`
        if (projectName) {
          message += `。还需要在「${projectName}」项目中添加其他任务吗？`
        }
      } else {
        // 收件箱任务：简短确认，不追问
        message = `任务「${normalizedTitle}」已放入收件箱`
      }
      if (predictionApplied && predictedPriority) {
        message += `，已根据您的习惯自动设置优先级为 ${predictedPriority}`
      }

      // Fetch additional details for UI display (Project Name, Assignee Name)
      try {
        const enrichedTask = await prisma.task.findUnique({
          where: { id: result.task.id },
          select: {
            assignedAiEmployeeId: true,
            project: { select: { name: true, color: true } },
            assignee: { select: { name: true } },
            assignees: {
              take: 5,
              include: { user: { select: { name: true } } }
            },
          }
        })

        if (enrichedTask) {
          const displayTask = result.task as typeof result.task & TaskCreationDisplayFields

          if (enrichedTask.project?.name) {
            displayTask.projectName = enrichedTask.project.name
            displayTask.projectColor = enrichedTask.project.color
          }

          const assigneeNames = enrichedTask.assignees
            ?.map((item) => item.user.name)
            .filter((name): name is string => Boolean(name)) ?? []
          if (assigneeNames.length > 0) {
            displayTask.assigneeNames = assigneeNames
          }

          const assigneeName = assigneeNames[0] || enrichedTask.assignee?.name
          if (assigneeName) {
            displayTask.assigneeName = assigneeName
          }

          if (!assigneeName && enrichedTask.assignedAiEmployeeId) {
            const aiEmployee = await prisma.aiEmployee.findUnique({
              where: { id: enrichedTask.assignedAiEmployeeId },
              select: { name: true },
            })
            if (aiEmployee?.name) {
              displayTask.assigneeName = aiEmployee.name
              displayTask.assigneeNames = [aiEmployee.name]
            }
          }
        }
      } catch (err) {
        console.warn('[createTask] Failed to enrich task details:', err)
      }

      // 获取项目名称和父任务标题用于 AI 生成下一步建议
      let contextProjectName: string | undefined
      let contextParentTaskTitle: string | undefined

      if (resolvedProjectId) {
        try {
          const project = await prisma.project.findUnique({
            where: { id: resolvedProjectId },
            select: { name: true },
          })
          contextProjectName = project?.name
        } catch { /* ignore */ }
      }

      if (resolvedParentId) {
        contextParentTaskTitle = validated.parentTitle
        if (!contextParentTaskTitle) {
          try {
            const parentTask = await prisma.task.findUnique({
              where: { id: resolvedParentId },
              select: { title: true },
            })
            contextParentTaskTitle = parentTask?.title
          } catch { /* ignore */ }
        }
      }

      return buildSuccessResultWithNavigation(
        message,
        {
          task: result.task, // Fix: Do not spread properties, pass the task object directly
          predictionApplied,
          predictedPriority: predictionApplied ? predictedPriority : undefined,
          resolved: {
            projectId: resolvedProjectId,
            phaseId: validatedPhaseId,
            assigneeIds: finalAssigneeIds,
          },
          // 刷新信号：放在 data 中以便前端获取
          _refresh: {
            type: 'tasks',
            taskId: result.task.id,
            projectId: result.task.projectId,
          },
          // 上下文元数据：供 AI 动态生成下一步建议
          // - 项目任务：提示用户可以继续在当前项目中创建任务
          // - 收件箱任务：不需要特别提示
          // - 子任务：提示用户可以继续创建子任务
          _taskCreationContext: {
            isSubtask: !!resolvedParentId,
            hasProject: !!resolvedProjectId,
            projectId: resolvedProjectId,
            projectName: contextProjectName,
            parentTaskId: resolvedParentId,
            parentTaskTitle: contextParentTaskTitle,
          },
        },
        {
          action: 'stay',
          target: {
            view: 'my-tasks',
            highlightTaskId: result.task.id,
            // 子任务：展开父任务以显示新创建的子任务
            ...(resolvedParentId ? { expandParentTaskId: resolvedParentId } : {}),
          },
          // 不再使用固定的 followUp，让 AI 根据 _taskCreationContext 动态生成下一步建议
        }
      )
    } catch (error) {
      return buildErrorResult(
        `创建任务失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// updateTask - 更新任务
// ============================================

export const updateTask: ToolDefinition = {
  name: 'updateTask',
  description: '更新任务属性。支持部分更新，只需传入要修改的字段。可用于修改标题、描述、状态、优先级、指派人、提醒时间等属性。',
  type: 'atomic',
  parameters: {
    taskId: {
      type: 'string',
      description: '任务 ID',
      required: true,
    },
    title: {
      type: 'string',
      description: '任务标题',
    },
    description: {
      type: 'string',
      description: '任务描述',
    },
    status: {
      type: 'enum',
      description: '任务状态',
      enum: ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED'],
    },
    priority: {
      type: 'enum',
      description: '任务优先级',
      enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
    },
    statusText: {
      type: 'string',
      description: '任务状态文本（如“待办/进行中/已完成”，系统会自动映射为 status）',
    },
    priorityText: {
      type: 'string',
      description: '任务优先级文本（如“P0/P1/紧急/高/中/低”，系统会自动映射为 priority）',
    },
    dueDate: {
      type: 'string',
      description: '截止日期/最后期限（ISO 8601 或自然语言），传 null 清除。注意：这是任务必须完成的最后期限，不是结束时间',
    },
    startTime: {
      type: 'string',
      description: '开始时间，包含日期和时间（ISO 8601 或自然语言），传 null 清除',
    },
    endTime: {
      type: 'string',
      description: '结束时间，包含日期和时间（ISO 8601 或自然语言），传 null 清除。用于指定任务的结束时间点',
    },
    reminderTime: {
      type: 'string',
      description: '提醒时间（ISO 8601 或自然语言），传 null 清除',
    },
    projectId: {
      type: 'string',
      description: '所属项目 ID，传 null 移至 Inbox',
    },
    projectName: {
      type: 'string',
      description: '所属项目名称（当 projectId 未提供时使用，系统会自动解析为项目 ID）',
    },
    phaseId: {
      type: 'string',
      description: '所属阶段 ID',
    },
    assigneeId: {
      type: 'string',
      description: '指派人 ID，传 null 取消指派',
    },
    assigneeName: {
      type: 'string',
      description: '指派人名称（当 assigneeId 未提供时使用，系统会自动解析为成员 ID）',
    },
    assigneeNames: {
      type: 'array',
      description: '多个指派人名称（系统会自动解析为成员 ID）',
      items: { type: 'string', description: '成员名称' },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = UpdateTaskParamsSchema.parse(params)
      const { taskId, ...updateData } = validated

      // 获取任务当前信息（用于验证 phaseId）
      const currentTask = await prisma.task.findUnique({
        where: { id: taskId },
        select: { projectId: true },
      })

      // 转换日期字段
      const data: Parameters<typeof updateTaskAction>[1] = {}

      if (updateData.title !== undefined) data.title = updateData.title
      if (updateData.description !== undefined) data.description = updateData.description

      const statusFromText = mapStatusText(updateData.statusText)
      const priorityFromText = mapPriorityText(updateData.priorityText)

      if (updateData.status !== undefined || statusFromText) data.status = (updateData.status || statusFromText) as any
      if (updateData.priority !== undefined || priorityFromText) data.priority = (updateData.priority || priorityFromText) as any
      if (updateData.projectId !== undefined) data.projectId = updateData.projectId

      // 尝试解析 projectName -> projectId（仅当 projectId 未给）
      if (updateData.projectId === undefined && updateData.projectName) {
        const id = await resolveProjectIdByName(updateData.projectName, context.workspaceId)
        if (id) data.projectId = id
      }

      // 验证或解析 phaseId
      if (updateData.phaseId !== undefined) {
        if (updateData.phaseId === null) {
          data.phaseId = null
        } else {
          const projectIdForPhase = updateData.projectId ?? currentTask?.projectId
          const validatedPhaseId = await validateOrResolvePhaseId(updateData.phaseId, projectIdForPhase)
          if (validatedPhaseId) {
            data.phaseId = validatedPhaseId
          }
          // 如果无效，不设置 phaseId，保持原值
        }
      }

      // 验证 assigneeId 是否有效
      if (updateData.assigneeId !== undefined) {
        if (updateData.assigneeId === null) {
          // 明确取消指派
          data.assigneeId = null
        } else {
          // 验证 assigneeId 是否有效
          const validatedAssigneeId = await validateAssigneeId(updateData.assigneeId, context.workspaceId)
          if (validatedAssigneeId) {
            data.assigneeId = validatedAssigneeId
          }
          // 如果无效，不设置 assigneeId，保持原值
        }
      }

      if (updateData.assigneeIds !== undefined) data.assigneeIds = updateData.assigneeIds

      if (updateData.assigneeId === undefined) {
        const assigneeNameCandidates = [
          ...(updateData.assigneeName ? [updateData.assigneeName] : []),
          ...(Array.isArray(updateData.assigneeNames) ? updateData.assigneeNames : []),
        ]
          .map(normalizeName)
          .filter(Boolean)

        if (assigneeNameCandidates.length > 0) {
          const candidateIds: string[] = []
          for (const name of assigneeNameCandidates) {
            if (name === '我' || name === '自己') {
              candidateIds.push(context.userId)
              continue
            }
            const id = await resolveAssigneeIdByName(name, context.workspaceId)
            if (id) candidateIds.push(id)
          }
          const uniqueCandidateIds = [...new Set(candidateIds)]
          const validatedCandidateIds: string[] = []
          for (const id of uniqueCandidateIds) {
            const ok = await validateAssigneeId(id, context.workspaceId)
            if (ok) validatedCandidateIds.push(ok)
          }
          if (validatedCandidateIds.length > 0) {
            data.assigneeId = validatedCandidateIds[0]
            data.assigneeIds = validatedCandidateIds
          }
        }
      }

      if (updateData.dueDate !== undefined) {
        if (updateData.dueDate === null) {
          data.dueDate = null
        } else if (updateData.dueDate) {
          const parsed = parseDateTimeInput(updateData.dueDate, { defaultHour: 18, defaultMinute: 0 })
          if (!parsed) return buildErrorResult('无法解析截止日期，请使用如"2026-01-20 17:00"或"明天下午5点"', 'Invalid dueDate')
          data.dueDate = parsed
        } else {
          data.dueDate = null
        }
      }
      if (updateData.startTime !== undefined) {
        if (updateData.startTime === null) {
          data.startTime = null
        } else if (updateData.startTime) {
          const parsed = parseDateTimeInput(updateData.startTime, { defaultHour: 9, defaultMinute: 0 })
          if (!parsed) return buildErrorResult('无法解析开始时间，请使用如"2026-01-20 09:00"或"今天上午9点"', 'Invalid startTime')
          data.startTime = parsed
        } else {
          data.startTime = null
        }
      }
      if (updateData.endTime !== undefined) {
        if (updateData.endTime === null) {
          data.endTime = null
        } else if (updateData.endTime) {
          const parsed = parseDateTimeInput(updateData.endTime, { defaultHour: 18, defaultMinute: 0 })
          if (!parsed) return buildErrorResult('无法解析结束时间，请使用如"2026-01-20 16:00"或"今天下午4点"', 'Invalid endTime')
          data.endTime = parsed
        } else {
          data.endTime = null
        }
      }
      if (updateData.reminderTime !== undefined) {
        if (updateData.reminderTime === null) {
          data.reminderTime = null
        } else if (updateData.reminderTime) {
          const base = data.startTime ?? data.dueDate ?? new Date()
          const parsed = parseDateTimeInput(updateData.reminderTime, { now: base, defaultHour: 9, defaultMinute: 0 })
          if (!parsed) return buildErrorResult('无法解析提醒时间，请使用如"2026-01-20 13:00"或"下午1点"', 'Invalid reminderTime')
          data.reminderTime = parsed
        } else {
          data.reminderTime = null
        }
      }

      const result = await updateTaskAction(taskId, data)

      if (!result.success) {
        return buildErrorResult(
          `任务更新失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      return buildSuccessResult(
        '任务更新成功',
        {
          ...result.task,
          // 刷新信号：放在 data 中以便前端获取
          _refresh: {
            type: 'task',
            taskId: taskId,
            projectId: result.task?.projectId,
          }
        }
      )
    } catch (error) {
      return buildErrorResult(
        `更新任务失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

export const updateTaskSchedule: ToolDefinition = {
  name: 'updateTaskSchedule',
  description: '更新已落库任务的排期字段。用于用户明确要修改正式任务的开始时间、结束时间、截止日期或全天状态。不要用于临时蓝图，蓝图任务时间请用 updateBlueprintTask。',
  type: 'atomic',
  parameters: {
    taskId: {
      type: 'string',
      description: '任务 ID',
      required: true,
    },
    startTime: {
      type: 'string',
      description: '开始时间，ISO 8601 或自然语言；传 null 清除。',
    },
    endTime: {
      type: 'string',
      description: '结束时间，ISO 8601 或自然语言；传 null 清除。',
    },
    dueDate: {
      type: 'string',
      description: '截止日期，ISO 8601 或自然语言；传 null 清除。',
    },
    isAllDay: {
      type: 'boolean',
      description: '是否全天任务。',
    },
  },
  execute: async (params: Record<string, unknown>): Promise<ToolResult> => {
    try {
      const validated = UpdateTaskScheduleParamsSchema.parse(params)
      const built = buildScheduleUpdateData(validated)
      if ('error' in built) {
        const errorMessage = built.error ?? '排期参数无效'
        return buildErrorResult(errorMessage, errorMessage)
      }

      if (Object.keys(built.data).length === 0) {
        return buildErrorResult('没有提供任何排期字段', 'No schedule fields provided')
      }

      const result = await updateTaskAction(validated.taskId, built.data)
      if (!result.success) {
        return buildErrorResult(
          `任务排期更新失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      return buildSuccessResult(
        '任务排期已更新',
        {
          ...result.task,
          _refresh: {
            type: 'task',
            taskId: validated.taskId,
            projectId: result.task?.projectId,
          },
        }
      )
    } catch (error) {
      return buildErrorResult(
        `更新任务排期失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

export const previewTaskScheduleShift: ToolDefinition = {
  name: 'previewTaskScheduleShift',
  description: '预览已落库项目任务的级联排期调整。用于一个任务延期后，先计算后续任务会怎样顺延；本工具不会修改数据。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID；当前项目上下文中可自动注入。',
    },
    anchorTaskId: {
      type: 'string',
      description: '延期或调整的锚点任务 ID。',
      required: true,
    },
    shiftMinutes: {
      type: 'number',
      description: '整体顺延分钟数。也可以改传 newStartTime/newEndTime 自动计算。',
    },
    newStartTime: {
      type: 'string',
      description: '锚点任务的新开始时间，用于自动计算顺延分钟数。',
    },
    newEndTime: {
      type: 'string',
      description: '锚点任务的新结束时间，用于自动计算顺延分钟数；优先使用 endTime 差值。',
    },
    includeAnchor: {
      type: 'boolean',
      description: '是否把锚点任务一起纳入调整，默认 true。',
    },
    samePhaseOnly: {
      type: 'boolean',
      description: '是否只调整同阶段后续任务，默认 false。',
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = PreviewTaskScheduleShiftParamsSchema.parse(params)
      const anchor = await prisma.task.findFirst({
        where: {
          id: validated.anchorTaskId,
          workspaceId: context.workspaceId,
          deletedAt: null,
          status: { not: 'DELETED' },
        },
        select: {
          id: true,
          title: true,
          projectId: true,
          phaseId: true,
          order: true,
          parentId: true,
          startTime: true,
          endTime: true,
          dueDate: true,
          isAllDay: true,
        },
      })

      if (!anchor?.projectId) {
        return buildErrorResult('未找到锚点任务或该任务不属于项目', 'Anchor task not found')
      }

      if (validated.projectId && validated.projectId !== anchor.projectId) {
        return buildErrorResult('锚点任务不属于指定项目', 'Anchor task project mismatch')
      }

      const shiftMinutes = calculateShiftMinutes(validated, anchor)
      if (!shiftMinutes || shiftMinutes === 0) {
        return buildErrorResult('无法计算有效的顺延时长，请提供 shiftMinutes 或新的开始/结束时间', 'Invalid shift minutes')
      }

      const tasks = await getSchedulableProjectTasks(anchor.projectId, context.workspaceId)
      const changes = buildTaskScheduleShiftPreview(tasks, anchor.id, shiftMinutes, {
        includeAnchor: validated.includeAnchor,
        samePhaseOnly: validated.samePhaseOnly,
      })
      const serializedChanges = serializeScheduleChanges(changes)

      return buildSuccessResult(
        `已预览 ${serializedChanges.length} 个任务的排期调整`,
        {
          projectId: anchor.projectId,
          anchorTaskId: anchor.id,
          anchorTaskTitle: anchor.title,
          shiftMinutes,
          changeCount: serializedChanges.length,
          changes: serializedChanges,
          requiresApplyTool: 'applyTaskScheduleShift',
        }
      )
    } catch (error) {
      return buildErrorResult(
        `预览级联排期失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

export const applyTaskScheduleShift: ToolDefinition = {
  name: 'applyTaskScheduleShift',
  description: '应用已落库项目任务的级联排期调整。必须在用户确认预览结果后调用；confirmApply 必须为 true。不要用于临时蓝图。',
  type: 'atomic',
  parameters: {
    projectId: {
      type: 'string',
      description: '项目 ID；当前项目上下文中可自动注入。',
    },
    anchorTaskId: {
      type: 'string',
      description: '延期或调整的锚点任务 ID。',
      required: true,
    },
    shiftMinutes: {
      type: 'number',
      description: '整体顺延分钟数。也可以改传 newStartTime/newEndTime 自动计算。',
    },
    newStartTime: {
      type: 'string',
      description: '锚点任务的新开始时间，用于自动计算顺延分钟数。',
    },
    newEndTime: {
      type: 'string',
      description: '锚点任务的新结束时间，用于自动计算顺延分钟数；优先使用 endTime 差值。',
    },
    includeAnchor: {
      type: 'boolean',
      description: '是否把锚点任务一起纳入调整，默认 true。',
    },
    samePhaseOnly: {
      type: 'boolean',
      description: '是否只调整同阶段后续任务，默认 false。',
    },
    confirmApply: {
      type: 'boolean',
      description: '必须为 true 才会正式批量改动任务时间。',
      required: true,
    },
    changes: {
      type: 'array',
      description: '可选：预览结果中的精确变更列表。',
      items: {
        type: 'object',
        description: '单个任务排期变更。',
        properties: {
          taskId: { type: 'string', description: '任务 ID', required: true },
          startTime: { type: 'string', description: '新的开始时间，null 清除' },
          endTime: { type: 'string', description: '新的结束时间，null 清除' },
          dueDate: { type: 'string', description: '新的截止日期，null 清除' },
        },
      },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = ApplyTaskScheduleShiftParamsSchema.parse(params)
      if (!validated.confirmApply) {
        return buildErrorResult('应用级联排期前需要用户明确确认', 'confirmApply must be true')
      }

      const anchor = await prisma.task.findFirst({
        where: {
          id: validated.anchorTaskId,
          workspaceId: context.workspaceId,
          deletedAt: null,
          status: { not: 'DELETED' },
        },
        select: {
          id: true,
          title: true,
          projectId: true,
          phaseId: true,
          order: true,
          parentId: true,
          startTime: true,
          endTime: true,
          dueDate: true,
          isAllDay: true,
        },
      })

      if (!anchor?.projectId) {
        return buildErrorResult('未找到锚点任务或该任务不属于项目', 'Anchor task not found')
      }

      if (validated.projectId && validated.projectId !== anchor.projectId) {
        return buildErrorResult('锚点任务不属于指定项目', 'Anchor task project mismatch')
      }

      const computedChanges = validated.changes?.length
        ? validated.changes
        : (() => {
          const shiftMinutes = calculateShiftMinutes(validated, anchor)
          if (!shiftMinutes || shiftMinutes === 0) return null
          return { shiftMinutes }
        })()

      if (!computedChanges) {
        return buildErrorResult('无法计算有效的顺延时长，请先预览或提供 changes', 'Invalid shift minutes')
      }

      const changes = Array.isArray(computedChanges)
        ? computedChanges.map((change) => ({
          taskId: change.taskId,
          startTime: change.startTime,
          endTime: change.endTime,
          dueDate: change.dueDate,
        }))
        : serializeScheduleChanges(buildTaskScheduleShiftPreview(
          await getSchedulableProjectTasks(anchor.projectId, context.workspaceId),
          anchor.id,
          computedChanges.shiftMinutes,
          {
            includeAnchor: validated.includeAnchor,
            samePhaseOnly: validated.samePhaseOnly,
          }
        )).map((change) => ({
          taskId: change.taskId,
          startTime: change.after.startTime,
          endTime: change.after.endTime,
          dueDate: change.after.dueDate,
        }))

      if (changes.length === 0) {
        return buildErrorResult('没有可应用的排期变更', 'No schedule changes')
      }

      const results: Array<{ taskId: string; success: boolean; message?: string }> = []
      for (const change of changes) {
        const built = buildScheduleUpdateData(change)
        if ('error' in built) {
          results.push({ taskId: change.taskId, success: false, message: built.error })
          continue
        }

        const result = await updateTaskAction(change.taskId, built.data)
        results.push({
          taskId: change.taskId,
          success: Boolean(result.success),
          message: result.success ? undefined : result.message,
        })
      }

      const successCount = results.filter((result) => result.success).length
      const failCount = results.length - successCount
      if (failCount > 0) {
        return buildErrorResult(
          `级联排期部分失败：${successCount} 成功，${failCount} 失败`,
          `${failCount} 个任务排期更新失败`
        )
      }

      return buildSuccessResult(
        `已更新 ${successCount} 个任务的排期`,
        {
          projectId: anchor.projectId,
          anchorTaskId: anchor.id,
          updatedCount: successCount,
          results,
          _refresh: {
            type: 'project',
            projectId: anchor.projectId,
          },
        }
      )
    } catch (error) {
      return buildErrorResult(
        `应用级联排期失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// deleteTask - 删除任务
// ============================================

export const deleteTask: ToolDefinition = {
  name: 'deleteTask',
  description: '删除任务（软删除）。删除父任务时会同时删除其所有子任务。⚠️ 重要：必须完整传递用户输入的任务标识符，不要截断或修改。',
  type: 'atomic',
  parameters: {
    taskId: {
      type: 'string',
      description: '任务标识符。必须完整传递用户输入的内容，支持以下格式：1) 任务编号如 t123、T-456；2) 任务名称如"完成报告"；3) 任务 ID。⚠️ 禁止截断或修改用户输入，例如用户说"t234234234"就传"t234234234"，不要只传"t234"。',
      required: true,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = DeleteTaskParamsSchema.parse(params)

      // 🆕 添加详细日志以定位删除任务 bug
      console.log('[deleteTask] 📥 Input params:', JSON.stringify(params))
      console.log('[deleteTask] 📥 Validated taskId:', validated.taskId)
      console.log('[deleteTask] 📥 WorkspaceId:', context.workspaceId)

      // 智能解析任务 ID：支持传入 ID 或 编号 (T-123, t123)
      let resolvedTaskId = await resolveTaskIdByNumberOrId(validated.taskId, context.workspaceId)

      // 🆕 添加解析结果日志
      console.log('[deleteTask] 🔍 Resolved by ID/Number:', resolvedTaskId)

      if (!resolvedTaskId) {
        // 🔧 FIX: 如果不是 ID/编号，尝试通过标题智能匹配查找
        // 使用 checkAmbiguous=true 检查是否有多个匹配，防止误删
        const resolveResult = await resolveTaskIdByTitle(validated.taskId, context.workspaceId, true)

        console.log('[deleteTask] 🔍 Resolved by Title:', resolveResult)

        if (resolveResult.matchCount && resolveResult.matchCount > 1) {
          // 找到多个匹配的任务，让用户明确指定
          return buildErrorResult(
            `找到 ${resolveResult.matchCount} 个包含 "${validated.taskId}" 的任务，请使用任务编号（如 t123）或更完整的任务名称来明确指定`,
            'Multiple tasks found'
          )
        }

        if (resolveResult.id) {
          resolvedTaskId = resolveResult.id
          console.log(`[deleteTask] Title match: "${validated.taskId}" -> ${resolveResult.id} (${resolveResult.title})`)
        }
      }

      if (!resolvedTaskId) {
        // 如果都解析不到，说明任务真的不存在
        // 🔧 FIX: 根据输入格式区分是"编号"还是"名称"
        const taskNumberPattern = /^[tT]-?\d+$|^#?\d+$/
        const isTaskNumber = taskNumberPattern.test(validated.taskId)
        const errorMessage = isTaskNumber
          ? `未找到编号为 "${validated.taskId}" 的任务，请确认任务编号是否正确`
          : `未找到名为 "${validated.taskId}" 的任务，请确认任务名称是否正确`
        return buildErrorResult(errorMessage, 'Task not found')
      }

      // 先查询任务信息以获取 projectId（用于删除后导航）
      const taskInfo = await prisma.task.findUnique({
        where: { id: resolvedTaskId },
        select: { projectId: true, title: true, deletedAt: true }
      })

      // 🆕 添加任务信息日志
      console.log('[deleteTask] 📋 Task info:', taskInfo ? {
        title: taskInfo.title,
        projectId: taskInfo.projectId,
        deletedAt: taskInfo.deletedAt
      } : 'NOT FOUND')

      if (!taskInfo || taskInfo.deletedAt) {
        return buildErrorResult('任务不存在或已被删除', 'Task not found')
      }

      // 🔒 传递当前工作区 ID 进行安全验证，防止跨工作区删除
      const result = await deleteTaskAction(resolvedTaskId, { expectedWorkspaceId: context.workspaceId })

      // 🆕 添加删除结果日志
      console.log('[deleteTask] ✅ Delete result:', {
        success: result.success,
        message: result.message,
        resolvedTaskId,
        originalTaskId: validated.taskId
      })

      if (!result.success) {
        return buildErrorResult(
          `任务删除失败：${result.message || '未知错误'}`,
          result.message
        )
      }

      // 获取当前视图状态，决定是否需要导航
      const currentView = getCurrentSurface(context) || 'my-tasks'

      // 决定导航策略
      let navigationAction: 'navigate' | 'stay' = 'navigate'
      let navigationTarget: { view: 'project' | 'my-tasks'; id?: string } | undefined = undefined

      // 根据当前视图决定导航行为
      if (currentView === 'my-tasks' || currentView === 'dashboard' || !currentView) {
        // 在任务列表页删除 → 保持当前页面
        navigationAction = 'stay'
      } else if (currentView === 'project') {
        // 在项目详情页删除任务 → 保持当前页面
        navigationAction = 'stay'
      } else if (currentView === 'task-detail') {
        // 在任务详情页删除 → 返回任务列表或项目详情
        navigationAction = 'navigate'
        navigationTarget = taskInfo?.projectId
          ? { view: 'project' as const, id: taskInfo.projectId }
          : { view: 'my-tasks' as const }
      }

      return buildSuccessResultWithNavigation(
        result.message || '任务已删除',
        {
          deletedTask: {
            // 🔧 FIX: 使用 resolvedTaskId 而非 validated.taskId
            // 确保返回的是实际被删除的任务 ID，而非用户输入的可能错误的值
            id: resolvedTaskId,
            title: taskInfo?.title,
            projectId: taskInfo?.projectId,
          },
          _refresh: {
            type: 'tasks',
            projectId: taskInfo?.projectId,
          }
        },
        {
          action: navigationAction,
          target: navigationTarget,
        }
      )
    } catch (error) {
      return buildErrorResult(
        `删除任务失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// queryTasks - 查询任务列表
// ============================================

export const queryTasks: ToolDefinition = {
  name: 'queryTasks',
  description: '查询任务列表。支持按项目、阶段、状态、优先级、指派人等多维度筛选。',
  type: 'atomic',
  parameters: {
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    projectId: {
      type: 'string',
      description: '项目 ID',
    },
    phaseId: {
      type: 'string',
      description: '阶段 ID',
    },
    status: {
      type: 'enum',
      description: '任务状态（可传单个或数组）',
      enum: ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED'],
    },
    priority: {
      type: 'enum',
      description: '任务优先级（可传单个或数组）',
      enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'],
    },
    assigneeId: {
      type: 'string',
      description: '指派人 ID',
    },
    parentId: {
      type: 'string',
      description: '父任务 ID（查询子任务）',
    },
    hasParent: {
      type: 'boolean',
      description: '是否只查询子任务',
    },
    search: {
      type: 'string',
      description: '标题/描述模糊搜索',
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
    orderBy: {
      type: 'enum',
      description: '排序字段',
      enum: ['createdAt', 'updatedAt', 'dueDate', 'priority', 'order'],
    },
    orderDir: {
      type: 'enum',
      description: '排序方向',
      enum: ['asc', 'desc'],
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = QueryTasksParamsSchema.parse({
        ...params,
        workspaceId: params.workspaceId || context.workspaceId,
      })

      // 🔒 权限检查：检查用户是否有权限查询该工作区的任务
      const hasWorkspacePermission = await checkWorkspacePermission(
        context.userId,
        validated.workspaceId,
        'TASK',
        'READ'
      )
      if (!hasWorkspacePermission) {
        return buildErrorResult(
          '没有权限查询该工作区的任务',
          'Permission denied'
        )
      }

      // 如果指定了项目，还需要检查项目级别权限
      if (validated.projectId) {
        const hasProjectPermission = await checkProjectPermission(
          context.userId,
          validated.projectId,
          'TASK',
          'READ'
        )
        if (!hasProjectPermission) {
          return buildErrorResult(
            '没有权限查询该项目的任务',
            'Permission denied'
          )
        }
      }

      // 构建查询条件
      const where: Record<string, unknown> = {
        workspaceId: validated.workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' },
      }

      // 支持 projectId 筛选
      if (validated.projectId) where.projectId = validated.projectId

      if (validated.phaseId) where.phaseId = validated.phaseId
      if (validated.assigneeId) where.assigneeId = validated.assigneeId
      if (validated.parentId) where.parentId = validated.parentId
      if (validated.hasParent === true) where.parentId = { not: null }
      if (validated.hasParent === false) where.parentId = null

      // 状态筛选（覆盖默认的 { not: 'DELETED' }）
      if (validated.status) {
        where.status = Array.isArray(validated.status)
          ? { in: validated.status }
          : validated.status
      }

      if (validated.priority) {
        where.priority = Array.isArray(validated.priority)
          ? { in: validated.priority }
          : validated.priority
      }

      if (validated.search) {
        where.OR = [
          { title: { contains: validated.search, mode: 'insensitive' } },
          { description: { contains: validated.search, mode: 'insensitive' } },
        ]
      }

      if (validated.dueDateFrom || validated.dueDateTo) {
        where.dueDate = {}
        if (validated.dueDateFrom) {
          (where.dueDate as Record<string, unknown>).gte = new Date(validated.dueDateFrom)
        }
        if (validated.dueDateTo) {
          (where.dueDate as Record<string, unknown>).lte = new Date(validated.dueDateTo)
        }
      }

      const tasks = await prisma.task.findMany({
        where: where as any,
        take: validated.limit,
        skip: validated.offset,
        orderBy: validated.orderBy
          ? { [validated.orderBy]: validated.orderDir || 'desc' }
          : { createdAt: 'desc' },
        include: {
          assignee: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
        },
      })

      return buildSuccessResult(`查询到 ${tasks.length} 个任务`, tasks)
    } catch (error) {
      return buildErrorResult(
        `查询任务失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// getTaskDetail - 获取任务详情
// ============================================

export const getTaskDetail: ToolDefinition = {
  name: 'getTaskDetail',
  description: '获取任务详细信息，包括子任务、评论等关联数据。',
  type: 'atomic',
  parameters: {
    taskId: {
      type: 'string',
      description: '任务 ID',
      required: true,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = GetTaskDetailParamsSchema.parse(params)

      const task = await getTask(validated.taskId)

      if (!task) {
        return buildErrorResult(
          '任务不存在或无权访问',
          'Task not found'
        )
      }

      return buildSuccessResult('获取任务详情成功', task)
    } catch (error) {
      return buildErrorResult(
        `获取任务详情失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// batchManageTasks - 批量管理任务
// ============================================

/**
 * 批量管理任务工具
 * 支持在一次调用中批量创建、更新、删除任务
 * 专为项目规划场景设计，提升效率
 */
export const batchManageTasks: ToolDefinition = {
  name: 'batchManageTasks',
  description: `批量管理任务。支持在一次调用中批量创建、更新、删除多个任务。

**适用场景**：
- 项目规划时一次性创建多个任务
- 批量调整任务属性（状态、优先级等）
- 批量删除任务

**使用示例**：
\`\`\`json
{
  "workspaceId": "...",
  "projectId": "...",
  "operations": [
    { "action": "create", "title": "需求分析", "phaseName": "准备阶段" },
    { "action": "create", "title": "技术选型", "phaseName": "准备阶段" },
    { "action": "create", "title": "开发任务1", "phaseName": "开发阶段" }
  ]
}
\`\`\`

**注意**：
- phaseName 会自动解析为 phaseId
- 如 operations 中未指定 projectId，则使用顶层的 projectId`,
  type: 'atomic',
  parameters: {
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    projectId: {
      type: 'string',
      description: '默认项目 ID（create 操作时如未指定则使用此值）',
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
            enum: ['create', 'update', 'delete'],
            required: true,
          },
          // create 参数
          title: { type: 'string', description: '任务标题（create 必填）' },
          projectId: { type: 'string', description: '项目 ID（可选，不填则用顶层 projectId）' },
          phaseId: { type: 'string', description: '阶段 ID（可选）' },
          phaseName: { type: 'string', description: '阶段名称（推荐，自动解析为 phaseId）' },
          description: { type: 'string', description: '任务描述' },
          priority: { type: 'enum', enum: ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'], description: '优先级' },
          status: { type: 'enum', enum: ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED'], description: '状态' },
          dueDate: { type: 'string', description: '截止日期' },
          startTime: { type: 'string', description: '开始时间' },
          endTime: { type: 'string', description: '结束时间' },
          assigneeId: { type: 'string', description: '指派人 ID' },
          parentId: { type: 'string', description: '父任务 ID（创建子任务）' },
          // update/delete 参数
          taskId: { type: 'string', description: '任务 ID（update/delete 必填）' },
        },
      },
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    try {
      const validated = BatchManageTasksParamsSchema.parse({
        ...params,
        workspaceId: params.workspaceId || context.workspaceId,
      })

      const defaultProjectIdFromContext = getProjectIdFromContext(context)

      const results: Array<{
        action: string
        success: boolean
        message: string
        data?: { id: string; title?: string }
      }> = []
      const shouldAutoScheduleForPlanning = isProjectManagerContext(context)
      let autoScheduledCount = 0

      // 缓存已解析的 phase 名称 -> ID 映射
      const phaseNameCache = new Map<string, string | null>()
      const phaseTaskOffsetCache = new Map<string, number>()
      const projectWindowCache = new Map<string, { startDate: Date | null; endDate: Date | null }>()
      const phaseWindowCache = new Map<string, { startDate: Date | null; endDate: Date | null }>()

      // 解析 phase 名称为 ID
      async function resolvePhaseId(phaseName: string | undefined, phaseId: string | undefined, projectId: string): Promise<string | null> {
        // 优先使用 phaseName
        const nameToResolve = normalizeName(phaseName || phaseId || '')
        if (!nameToResolve) return null

        // 检查缓存
        const cacheKey = `${projectId}:${nameToResolve}`
        if (phaseNameCache.has(cacheKey)) {
          return phaseNameCache.get(cacheKey) ?? null
        }

        // 先检查是否是 CUID 格式
        const cuidRegex = /^[a-z0-9]{20,}$/i
        if (cuidRegex.test(nameToResolve)) {
          const phase = await prisma.projectPhase.findFirst({
            where: { id: nameToResolve, projectId },
            select: { id: true },
          })
          if (phase) {
            phaseNameCache.set(cacheKey, phase.id)
            return phase.id
          }
        }

        // 按名称查找
        const candidates = buildPhaseNameCandidates(nameToResolve)
        for (const candidate of candidates) {
          const exactPhase = await prisma.projectPhase.findFirst({
            where: {
              projectId,
              name: { equals: candidate, mode: 'insensitive' },
            },
            select: { id: true },
          })
          if (exactPhase) {
            phaseNameCache.set(cacheKey, exactPhase.id)
            return exactPhase.id
          }
        }

        const phase = await prisma.projectPhase.findFirst({
          where: {
            projectId,
            OR: candidates.map((candidate) => ({
              name: { contains: candidate, mode: 'insensitive' as const },
            })),
          },
          select: { id: true, name: true },
        })

        if (phase) {
          phaseNameCache.set(cacheKey, phase.id)
          return phase.id
        }

        const projectPhases = await prisma.projectPhase.findMany({
          where: { projectId },
          select: { id: true, name: true },
          orderBy: { order: 'asc' },
        })
        const fuzzyPhase = projectPhases.find((projectPhase) =>
          phaseNameMatches(projectPhase.name, nameToResolve) ||
          phaseNameAppearsInText(projectPhase.name, nameToResolve)
        )
        const result = fuzzyPhase?.id ?? null
        phaseNameCache.set(cacheKey, result)
        return result
      }

      async function getProjectWindow(projectId: string): Promise<{ startDate: Date | null; endDate: Date | null }> {
        if (projectWindowCache.has(projectId)) {
          return projectWindowCache.get(projectId)!
        }

        const project = await prisma.project.findFirst({
          where: {
            id: projectId,
            workspaceId: validated.workspaceId,
            deletedAt: null,
            status: { not: 'DELETED' },
          },
          select: {
            startDate: true,
            endDate: true,
          },
        })

        const window = {
          startDate: project?.startDate ?? null,
          endDate: project?.endDate ?? null,
        }
        projectWindowCache.set(projectId, window)
        return window
      }

      async function getPhaseWindow(phaseId: string, projectId: string): Promise<{ startDate: Date | null; endDate: Date | null }> {
        const cacheKey = `${projectId}:${phaseId}`
        if (phaseWindowCache.has(cacheKey)) {
          return phaseWindowCache.get(cacheKey)!
        }

        const phase = await prisma.projectPhase.findFirst({
          where: {
            id: phaseId,
            projectId,
          },
          select: {
            startDate: true,
            endDate: true,
          },
        })

        const window = {
          startDate: phase?.startDate ?? null,
          endDate: phase?.endDate ?? null,
        }
        phaseWindowCache.set(cacheKey, window)
        return window
      }

      async function inferTaskTimeRange(
        projectId: string,
        phaseId: string | null,
        parsedStartTime?: Date,
        parsedEndTime?: Date,
        parsedDueDate?: Date
      ): Promise<{ startTime?: Date; endTime?: Date; autoFilled: boolean }> {
        let startTime = parsedStartTime
        let endTime = parsedEndTime
        let autoFilled = false

        if (startTime && !endTime) {
          autoFilled = true
          if (parsedDueDate) {
            endTime = setTime(parsedDueDate, 18, 0)
          } else {
            endTime = setTime(startTime, 18, 0)
          }
        } else if (!startTime && endTime) {
          autoFilled = true
          startTime = setTime(endTime, 9, 0)
        } else if (!startTime && !endTime) {
          autoFilled = true
          const slotKey = `${projectId}:${phaseId ?? '__project__'}`
          const dayOffset = phaseTaskOffsetCache.get(slotKey) ?? 0
          phaseTaskOffsetCache.set(slotKey, dayOffset + 1)

          const projectWindow = await getProjectWindow(projectId)
          const phaseWindow = phaseId ? await getPhaseWindow(phaseId, projectId) : { startDate: null, endDate: null }
          const baseStartDate = phaseWindow.startDate ?? projectWindow.startDate ?? new Date()

          startTime = setTime(addDays(baseStartDate, dayOffset), 9, 0)
          if (parsedDueDate) {
            endTime = setTime(parsedDueDate, 18, 0)
          } else {
            endTime = setTime(startTime, 18, 0)
          }

          const boundaryEndDate = phaseWindow.endDate ?? projectWindow.endDate
          if (boundaryEndDate) {
            const boundaryEnd = setTime(boundaryEndDate, 18, 0)
            if (startTime.getTime() > boundaryEnd.getTime()) {
              startTime = setTime(boundaryEndDate, 9, 0)
            }
            if (endTime.getTime() > boundaryEnd.getTime()) {
              endTime = boundaryEnd
            }
          }
        }

        const normalized = normalizeStartEndTimeRange(startTime, endTime)
        return {
          startTime: normalized.startTime,
          endTime: normalized.endTime,
          autoFilled,
        }
      }

      for (const op of validated.operations) {
        switch (op.action) {
          case 'create': {
            const effectiveProjectId = op.projectId || validated.projectId || defaultProjectIdFromContext
            if (!effectiveProjectId) {
              results.push({
                action: 'create',
                success: false,
                message: `创建任务 "${op.title}" 失败：未指定项目 ID`,
              })
              break
            }

            // 解析 phase
            const resolvedPhaseId = await resolvePhaseId(op.phaseName, op.phaseId, effectiveProjectId)

            // 解析日期
            let parsedDueDate: Date | undefined
            if (op.dueDate) {
              const parsed = parseDateTimeInput(op.dueDate, { defaultHour: 18, defaultMinute: 0 })
              if (!parsed) {
                results.push({
                  action: 'create',
                  success: false,
                  message: `创建任务 "${op.title}" 失败：无法解析截止时间`,
                })
                break
              }
              parsedDueDate = parsed
            }

            let parsedStartTime: Date | undefined
            if (op.startTime) {
              const parsed = parseDateTimeInput(op.startTime, { defaultHour: 9, defaultMinute: 0 })
              if (!parsed) {
                results.push({
                  action: 'create',
                  success: false,
                  message: `创建任务 "${op.title}" 失败：无法解析开始时间`,
                })
                break
              }
              parsedStartTime = parsed
            }

            let parsedEndTime: Date | undefined
            if (op.endTime) {
              const parsed = parseDateTimeInput(op.endTime, { defaultHour: 18, defaultMinute: 0 })
              if (!parsed) {
                results.push({
                  action: 'create',
                  success: false,
                  message: `创建任务 "${op.title}" 失败：无法解析结束时间`,
                })
                break
              }
              parsedEndTime = parsed
            }

            let effectiveStartTime = parsedStartTime
            let effectiveEndTime = parsedEndTime
            if (
              shouldAutoScheduleForPlanning &&
              (!effectiveStartTime || !effectiveEndTime)
            ) {
              const inferred = await inferTaskTimeRange(
                effectiveProjectId,
                resolvedPhaseId,
                effectiveStartTime,
                effectiveEndTime,
                parsedDueDate
              )
              effectiveStartTime = inferred.startTime
              effectiveEndTime = inferred.endTime
              if (inferred.autoFilled) {
                autoScheduledCount += 1
              }
            }

            try {
              const result = await createTaskWithUserId({
                title: op.title,
                workspaceId: validated.workspaceId,
                projectId: effectiveProjectId,
                phaseId: resolvedPhaseId ?? undefined,
                parentId: op.parentId,
                description: op.description,
                priority: op.priority as any,
                status: op.status as any,
                dueDate: parsedDueDate,
                startTime: effectiveStartTime,
                endTime: effectiveEndTime,
                assigneeId: op.assigneeId || context.userId,
              }, context.userId)

              if (result.success && result.task) {
                results.push({
                  action: 'create',
                  success: true,
                  message: `任务 "${op.title}" 创建成功`,
                  data: { id: result.task.id, title: op.title },
                })
              } else {
                results.push({
                  action: 'create',
                  success: false,
                  message: `任务 "${op.title}" 创建失败：${result.message || '未知错误'}`,
                })
              }
            } catch (err) {
              results.push({
                action: 'create',
                success: false,
                message: `任务 "${op.title}" 创建失败：${err instanceof Error ? err.message : String(err)}`,
              })
            }
            break
          }

          case 'update': {
            try {
              const updateData: Record<string, unknown> = {}
              if (op.title !== undefined) updateData.title = op.title
              if (op.description !== undefined) updateData.description = op.description
              if (op.priority !== undefined) updateData.priority = op.priority
              if (op.status !== undefined) updateData.status = op.status
              if (op.dueDate !== undefined) {
                updateData.dueDate = op.dueDate ? parseDateTimeInput(op.dueDate, { defaultHour: 18, defaultMinute: 0 }) : null
              }
              if (op.startTime !== undefined) {
                updateData.startTime = op.startTime ? parseDateTimeInput(op.startTime, { defaultHour: 9, defaultMinute: 0 }) : null
              }
              if (op.endTime !== undefined) {
                updateData.endTime = op.endTime ? parseDateTimeInput(op.endTime, { defaultHour: 18, defaultMinute: 0 }) : null
              }
              if (op.phaseId !== undefined) updateData.phaseId = op.phaseId
              if (op.assigneeId !== undefined) updateData.assigneeId = op.assigneeId

              const result = await updateTaskAction(op.taskId, updateData as any)

              if (result.success) {
                results.push({
                  action: 'update',
                  success: true,
                  message: `任务更新成功`,
                  data: { id: op.taskId },
                })
              } else {
                results.push({
                  action: 'update',
                  success: false,
                  message: `任务更新失败：${result.message || '未知错误'}`,
                })
              }
            } catch (err) {
              results.push({
                action: 'update',
                success: false,
                message: `任务更新失败：${err instanceof Error ? err.message : String(err)}`,
              })
            }
            break
          }

          case 'delete': {
            try {
              const result = await deleteTaskAction(op.taskId)

              if (result.success) {
                results.push({
                  action: 'delete',
                  success: true,
                  message: `任务删除成功`,
                  data: { id: op.taskId },
                })
              } else {
                results.push({
                  action: 'delete',
                  success: false,
                  message: `任务删除失败：${result.message || '未知错误'}`,
                })
              }
            } catch (err) {
              results.push({
                action: 'delete',
                success: false,
                message: `任务删除失败：${err instanceof Error ? err.message : String(err)}`,
              })
            }
            break
          }
        }
      }

      const successCount = results.filter(r => r.success).length
      const failCount = results.length - successCount
      const allSuccess = failCount === 0

      // 统计各类操作
      const createCount = results.filter(r => r.action === 'create' && r.success).length
      const updateCount = results.filter(r => r.action === 'update' && r.success).length
      const deleteCount = results.filter(r => r.action === 'delete' && r.success).length

      const summaryParts: string[] = []
      if (createCount > 0) summaryParts.push(`创建 ${createCount} 个任务`)
      if (updateCount > 0) summaryParts.push(`更新 ${updateCount} 个任务`)
      if (deleteCount > 0) summaryParts.push(`删除 ${deleteCount} 个任务`)
      if (autoScheduledCount > 0) summaryParts.push(`自动补齐 ${autoScheduledCount} 个任务的时段`)

      const summary = summaryParts.length > 0
        ? summaryParts.join('，')
        : '无操作执行'

      return allSuccess
        ? buildSuccessResult(
          `批量操作完成：${summary}`,
          {
            results,
            summary: {
              created: createCount,
              updated: updateCount,
              deleted: deleteCount,
              autoScheduled: autoScheduledCount,
            },
            _refresh: (validated.projectId || defaultProjectIdFromContext) ? {
              type: 'project',
              projectId: validated.projectId || defaultProjectIdFromContext,
            } : undefined,
          }
        )
        : buildErrorResult(
          `批量操作部分失败：${successCount} 成功，${failCount} 失败`,
          `${failCount} 个操作失败`
        )
    } catch (error) {
      return buildErrorResult(
        `批量管理任务失败：${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.message : String(error)
      )
    }
  },
}

// ============================================
// Export all task tools
// ============================================

export const taskTools = [
  previewAiEngineeringTaskProposal,
  confirmAiEngineeringTaskProposal,
  createTask,
  updateTask,
  updateTaskSchedule,
  previewTaskScheduleShift,
  applyTaskScheduleShift,
  deleteTask,
  queryTasks,
  getTaskDetail,
  batchManageTasks,
]
