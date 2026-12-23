/**
 * Tool Dispatcher
 * 工具分发器 - 根据意图分类决定执行路径
 */

import {
  ClassificationResult,
  ContextBundle,
  ExecutionPlan,
  HITLCheck,
  AtomicStep,
  AskHumanParams,
  IntentL1,
  IntentL2AtomicAction,
} from './types'
import { CONFIDENCE_THRESHOLDS } from '../config'
import { prisma } from '@/lib/prisma'

// ============================================
// Role and Skill Mappings
// ============================================

/**
 * 专家角色映射
 * 每个角色可以使用的工具列表
 */
const ROLE_MAPPINGS: Record<string, {
  roleId: string
  displayName: string
  tools: string[]
}> = {
  project_management: {
    roleId: 'project-manager',
    displayName: '项目经理 陆行舟',
    tools: ['createProject', 'updateProject', 'queryProjects', 'getProjectDetail', 'openBlueprint', 'generateProjectPlan', 'updateProjectBlueprint', 'updateBlueprintStructure', 'updateBlueprintPhase', 'updateBlueprintTask', 'updateBlueprintSubtask', 'addBlueprintPhase', 'addBlueprintTask', 'addBlueprintSubtask', 'moveBlueprintTask', 'deleteBlueprintPhase', 'deleteBlueprintTask', 'deleteBlueprintSubtask', 'closeBlueprint', 'applyProjectBlueprint', 'manageProjectPhases', 'manageProjectUpdates', 'createTask', 'updateTask', 'updateTaskSchedule', 'previewTaskScheduleShift', 'applyTaskScheduleShift', 'queryTasks', 'batchManageTasks', 'previewAiEngineeringTaskProposal'],
  },
  operations_strategy: {
    roleId: 'operations-specialist',
    displayName: '运营专员 夏知微',
    tools: ['queryProjects', 'getProjectDetail', 'queryTasks', 'manageProjectPhases', 'createTask', 'batchManageTasks'],
  },
  legal_advisory: {
    roleId: 'legal-advisor',
    displayName: '法务顾问 顾书言',
    tools: ['queryProjects', 'getProjectDetail'],
  },
  tech_consulting: {
    roleId: 'ai-rd-engineer',
    displayName: 'AI研发工程师 沈砚之',
    tools: ['queryProjects', 'getProjectDetail', 'createTask', 'updateTask', 'queryTasks', 'getTaskDetail', 'previewAiEngineeringTaskProposal'],
  },
}

/**
 * 技能映射
 * 将意图 L2 映射到技能配置
 */
const SKILL_MAPPINGS: Record<string, {
  skillId: string
  mode: 'agent' | 'instruction'
  tools: string[]
}> = {
  // 从文档生成项目 → 使用 doc-parser skill 解析文档
  document_to_project: {
    skillId: 'doc-parser',
    mode: 'instruction',
    tools: ['readDocumentContent', 'getDocumentStructure', 'openBlueprint', 'generateProjectPlan', 'updateProjectBlueprint', 'updateBlueprintStructure', 'updateBlueprintPhase', 'updateBlueprintTask', 'updateBlueprintSubtask', 'addBlueprintPhase', 'addBlueprintTask', 'addBlueprintSubtask', 'moveBlueprintTask', 'deleteBlueprintPhase', 'deleteBlueprintTask', 'deleteBlueprintSubtask', 'applyProjectBlueprint', 'updateTaskSchedule', 'previewTaskScheduleShift', 'applyTaskScheduleShift', 'updateTask', 'batchManageTasks', 'manageProjectPhases'],
  },
  cycle_planning: {
    skillId: 'cycle-planner',
    mode: 'instruction',
    tools: ['createTask', 'listProjects'],
  },
  daily_scheduling: {
    skillId: 'daily-scheduler',
    mode: 'instruction',
    tools: ['createTask', 'updateTask', 'queryTasks'],
  },
  document_writing: {
    skillId: 'doc-assistant',
    mode: 'instruction',
    tools: ['manipulateDocument', 'readDocumentContent', 'getDocumentStructure', 'openArtifact'],
  },
  document_editing: {
    skillId: 'doc-assistant',
    mode: 'instruction',
    tools: ['manipulateDocument', 'readDocumentContent', 'getDocumentStructure', 'openArtifact'],
  },
  document_polishing: {
    skillId: 'doc-assistant',
    mode: 'instruction',
    tools: ['manipulateDocument', 'readDocumentContent', 'getDocumentStructure', 'openArtifact'],
  },
  deep_research: {
    skillId: 'deep_researcher',
    mode: 'agent',
    tools: ['webSearch', 'openArtifact'],
  },
  contract_review: {
    skillId: 'contract_reviewer',
    mode: 'instruction',
    tools: ['readDocumentContent', 'openArtifact'],
  },
}

/**
 * 原子工具映射
 * 将意图 L2 映射到对应的工具名称
 */
const ATOMIC_TOOL_MAPPINGS: Record<IntentL2AtomicAction, string[]> = {
  create_task: ['createTask'],
  create_project: ['createProject'],
  // create_document 已移至 skill_execution，不再是原子操作
  create_document: [], // 保留类型兼容，但不映射工具
  undo_action: ['undoLastOperation'],
  navigate: ['navigateTo'],
  query_data: ['queryTasks', 'queryProjects'],
  update_entity: ['updateTask', 'updateProject', 'manageProjectPhases'],
  delete_entity: ['deleteTask', 'deleteProject', 'deleteDocument'],
}

// ============================================
// High Risk Detection
// ============================================

/**
 * 高风险操作列表 - 需要用户确认
 */
const HIGH_RISK_ACTIONS: Set<string> = new Set([
  'delete_entity', // 删除操作需要确认
])

/**
 * 低风险操作列表 - 永远不需要 HITL 确认
 * 这些操作即使置信度低也应该直接执行
 */
const LOW_RISK_ACTIONS = new Set([
  'create_task',
  'create_project',
  'undo_action',
  // 'create_document' 已移至 skill_execution，走多轮对话
  'navigate',
  'query_data',
  'update_entity',
  // skill_execution 中的文档操作也是低风险
  'document_writing',
  'document_editing',
  'document_polishing',
])

/**
 * 检查是否为高风险操作
 */
function isHighRiskAction(classification: ClassificationResult): boolean {
  return HIGH_RISK_ACTIONS.has(classification.l2)
}

// ============================================
// Entity Existence Validation
// ============================================

/**
 * 删除目标验证结果
 */
interface DeleteTargetValidation {
  exists: boolean
  entityType?: 'project' | 'task' | 'document' | 'milestone'
  entityName?: string
  entityId?: string
  subject?: AskHumanParams['subject']
  ambiguousCount?: number
  query?: string
}

type DeleteEntityType = NonNullable<DeleteTargetValidation['entityType']>

function normalizeDeleteEntityType(value?: string | null): DeleteEntityType | undefined {
  if (value === 'project') return 'project'
  if (value === 'task') return 'task'
  if (value === 'document' || value === 'doc') return 'document'
  if (value === 'milestone' || value === 'project_phase' || value === 'phase') return 'milestone'
  return undefined
}

function cleanDeleteTargetQuery(value?: string): string | undefined {
  const cleaned = value
    ?.trim()
    .replace(/^(名为|叫做|叫|标题为|名称为)\s*/u, '')
    .replace(/^["'“”‘’「『【《]+|["'“”‘’」』】》。！？?]+$/gu, '')
    .trim()

  return cleaned || undefined
}

function extractDeleteTargetFromMessage(message?: string): { entityType?: DeleteEntityType; query?: string } {
  const text = message?.trim()
  if (!text) return {}

  const patterns: Array<{ entityType: DeleteEntityType; regex: RegExp }> = [
    { entityType: 'task', regex: /(?:删除|删掉|移除|删)\s*(?:这个|那个|此)?\s*(?:任务|待办)\s*[:：,，\-—]?\s*(.+)?$/u },
    { entityType: 'project', regex: /(?:删除|删掉|移除|删)\s*(?:这个|那个|此)?\s*(?:项目|工程)\s*[:：,，\-—]?\s*(.+)?$/u },
    { entityType: 'document', regex: /(?:删除|删掉|移除|删)\s*(?:这个|那个|此)?\s*(?:文档|文件)\s*[:：,，\-—]?\s*(.+)?$/u },
  ]

  for (const pattern of patterns) {
    const match = text.match(pattern.regex)
    if (match) {
      return {
        entityType: pattern.entityType,
        query: cleanDeleteTargetQuery(match[1]),
      }
    }
  }

  return {}
}

async function buildTaskDeleteValidation(taskId: string): Promise<DeleteTargetValidation> {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      startTime: true,
      endTime: true,
      dueDate: true,
      deletedAt: true,
      projectId: true,
      project: {
        select: {
          name: true,
          color: true,
        },
      },
      assignee: {
        select: {
          name: true,
        },
      },
      assignees: {
        select: {
          user: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  })

  if (!task || task.deletedAt) {
    return { exists: false, entityType: 'task', entityId: taskId }
  }

  const assigneeNames = task.assignees
    .map((assignee) => assignee.user.name?.trim())
    .filter((name): name is string => Boolean(name))

  return {
    exists: true,
    entityType: 'task',
    entityName: task.title,
    entityId: task.id,
    subject: {
      kind: 'task',
      task: {
        taskId: task.id,
        title: task.title,
        projectId: task.projectId,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        assigneeName: task.assignee?.name ?? null,
        assigneeNames,
        projectName: task.project?.name ?? null,
        projectColor: task.project?.color ?? null,
      },
    },
  }
}

async function resolveTaskDeleteTargetByQuery(query: string, workspaceId: string): Promise<DeleteTargetValidation> {
  const exact = await prisma.task.findFirst({
    where: {
      workspaceId,
      deletedAt: null,
      status: { not: 'DELETED' },
      title: { equals: query, mode: 'insensitive' },
    },
    select: { id: true },
    orderBy: { updatedAt: 'desc' },
  })

  if (exact) return buildTaskDeleteValidation(exact.id)

  const matches = await prisma.task.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      status: { not: 'DELETED' },
      title: { contains: query, mode: 'insensitive' },
    },
    select: { id: true },
    orderBy: { updatedAt: 'desc' },
    take: 10,
  })

  if (matches.length === 1) return buildTaskDeleteValidation(matches[0].id)
  if (matches.length > 1) {
    return { exists: false, entityType: 'task', ambiguousCount: matches.length, query }
  }

  return { exists: false, entityType: 'task', query }
}

/**
 * 验证删除目标是否存在
 * 用于在 HITL 确认之前检查实体是否存在
 */
async function validateDeleteTarget(
  context: ContextBundle,
  entityType?: 'project' | 'task' | 'document' | 'milestone' | 'client'
): Promise<DeleteTargetValidation> {
  // 🔍 DEBUG: 输出完整的上下文信息
  console.log('[validateDeleteTarget] 📥 rawMessage:', context.rawMessage)
  console.log('[validateDeleteTarget] 📥 page.activeEntity:', context.page.activeEntity)
  console.log('[validateDeleteTarget] 📥 mentions:', context.mentions)
  console.log('[validateDeleteTarget] 📥 page.type:', context.page.type)

  const messageTarget = extractDeleteTargetFromMessage(context.rawMessage)

  // 确定要验证的实体。用户显式输入优先于页面上下文，避免 workspace 等容器上下文抢占目标。
  let targetType = normalizeDeleteEntityType(entityType) || messageTarget.entityType
  let targetId: string | undefined

  console.log('[validateDeleteTarget] 🔍 Initial targetType:', targetType, 'targetId:', targetId)

  if (targetType === 'task' && messageTarget.query) {
    const resolvedByQuery = await resolveTaskDeleteTargetByQuery(messageTarget.query, context.workspace.id)
    console.log('[validateDeleteTarget] 🔍 From rawMessage query:', resolvedByQuery)
    return resolvedByQuery
  }

  // 如果没有从页面上下文获取到，尝试从 mentions 获取
  if (!targetType && context.mentions.length > 0) {
    const mention = context.mentions[0]
    targetType = normalizeDeleteEntityType(mention.type)
    targetId = mention.id
    console.log('[validateDeleteTarget] 🔍 From mentions - targetType:', targetType, 'targetId:', targetId)
  }

  if (!targetType && context.page.activeEntity) {
    targetType = normalizeDeleteEntityType(context.page.activeEntity.type)
    targetId = targetType ? context.page.activeEntity.id : undefined
    console.log('[validateDeleteTarget] 🔍 From activeEntity - targetType:', targetType, 'targetId:', targetId)
  }

  // 如果还是没有类型，根据页面类型推断
  if (!targetType) {
    if (context.page.type === 'document') targetType = 'document'
    else if (context.page.type === 'task_detail') targetType = 'task'
    else if (context.page.type === 'project_detail') targetType = 'project'
    console.log('[validateDeleteTarget] 🔍 From page.type - targetType:', targetType)
  }

  console.log('[validateDeleteTarget] 🔍 Final check - targetType:', targetType, 'targetId:', targetId)

  if (!targetType || !targetId) {
    // 🔧 FIX: 无法从 context 确定目标，跳过 HITL，让 AI 和工具直接处理
    // 这样可以避免用户看到确认对话后，工具返回"任务不存在"的情况
    // 但即使 targetId 为空，也要返回已知的 entityType，避免后续流程默认使用 'task'
    console.log('[validateDeleteTarget] ⚠️ Cannot determine target, skipping HITL')
    return { exists: false, entityType: targetType as any }
  }

  try {
    switch (targetType) {
      case 'project': {
        const project = await prisma.project.findUnique({
          where: { id: targetId },
          select: { id: true, name: true, deletedAt: true },
        })
        if (!project || project.deletedAt) {
          return { exists: false, entityType: 'project', entityId: targetId }
        }
        return { exists: true, entityType: 'project', entityName: project.name, entityId: targetId }
      }
      case 'task': {
        return buildTaskDeleteValidation(targetId)
      }
      case 'document': {
        const doc = await prisma.document.findUnique({
          where: { id: targetId },
          select: { id: true, title: true, deletedAt: true },
        })
        if (!doc || doc.deletedAt) {
          return { exists: false, entityType: 'document', entityId: targetId }
        }
        return { exists: true, entityType: 'document', entityName: doc.title, entityId: targetId }
      }
      case 'milestone':
      case 'project_phase' as any: // 兼容不同的类型名
      case 'phase' as any: {
        const phase = await prisma.projectPhase.findUnique({
          where: { id: targetId },
          select: { id: true, name: true },
        })
        if (!phase) {
          return { exists: false, entityType: 'milestone', entityId: targetId }
        }
        return { exists: true, entityType: 'milestone', entityName: phase.name, entityId: targetId }
      }
      default:
        return { exists: true }
    }
  } catch (err) {
    console.error('[validateDeleteTarget] Error:', err)
    // 出错时返回存在，让后续流程处理
    return { exists: true }
  }
}

/**
 * 获取操作描述
 */
function getActionDescription(classification: ClassificationResult, context?: ContextBundle): string {
  if (classification.l2 === 'delete_entity') {
    const typeMap: Record<string, string> = {
      'project': '项目',
      'task': '任务',
      'document': '文档',
      'doc': '文档',
      'client': '客户',
    }

    if (context?.page.activeEntity) {
      const entityName = typeMap[context.page.activeEntity.type] || '项目/任务'
      return `删除此${entityName}`
    } else if (context?.page.type === 'document') {
      return '删除此文档'
    } else if (context?.page.type === 'task_detail') {
      return '删除此任务'
    } else if (context?.page.type === 'project_detail') {
      return '删除此项目'
    } else if (context?.mentions && context.mentions.length > 0) {
      const mention = context.mentions[0]
      const entityName = typeMap[mention.type] || '项目/任务'
      return `删除此${entityName}`
    }

    return '删除此项目/任务/文档'
  }

  const descriptions: Record<string, string> = {
    create_project: '创建项目',
    create_task: '创建任务',
    create_document: '创建文档',
    undo_action: '撤销上一步',
  }
  return descriptions[classification.l2] || classification.l2
}

// ============================================
// HITL Check
// ============================================

/**
 * 生成意图选项
 */
function generateIntentOptions(classification: ClassificationResult): AskHumanParams['options'] {
  // 根据分类结果生成可能的选项
  return [
    { id: 'create_task', label: '创建任务', description: '创建一个新的任务' },
    { id: 'create_project', label: '创建项目', description: '创建一个新的项目' },
    { id: 'project_management', label: '规划项目', description: '交给 AI项目经理规划项目结构' },
    { id: 'chat', label: '继续对话', description: '只是想聊聊' },
  ]
}

/**
 * 检查缺失的参数
 */
function checkMissingParams(
  classification: ClassificationResult,
  context: ContextBundle
): Array<{ param: string; question: string; hint?: string }> {
  const missing: Array<{ param: string; question: string; hint?: string }> = []

  // 根据不同的操作类型检查必需参数
  if (classification.l2 === 'create_task') {
    // 任务创建需要标题
    // 但通常可以从用户消息中提取，所以这里不强制要求
  }

  if (classification.l2 === 'delete_entity') {
    // 删除操作需要确认目标
    if (!context.page.activeEntity && context.mentions.length === 0) {
      missing.push({
        param: 'target',
        question: '请问你要删除哪个项目/任务？',
        hint: '可以使用 @提及 来指定目标',
      })
    }
  }

  return missing
}

/**
 * 检查是否为低风险操作（不需要 HITL）
 */
function isLowRiskAction(classification: ClassificationResult): boolean {
  return LOW_RISK_ACTIONS.has(classification.l2)
}

/**
 * 检查是否需要 HITL
 * @param deleteTargetValidation - 删除目标验证结果（仅用于 delete_entity）
 */
export async function checkHITLRequired(
  classification: ClassificationResult,
  context: ContextBundle,
  deleteTargetValidation?: DeleteTargetValidation
): Promise<HITLCheck> {
  // 0. 低风险操作在「置信度足够」时跳过 HITL（创建任务、项目等不需要确认）
  //    但如果意图非常不确定，仍然需要 HITL 让用户确认方向。
  if (isLowRiskAction(classification) && classification.confidence >= CONFIDENCE_THRESHOLDS.LOW) {
    return { required: false }
  }

  // 1. 高风险操作检查（必须确认）
  if (isHighRiskAction(classification)) {
    const isDelete = classification.l2 === 'delete_entity'

    // 🆕 如果是删除操作，先检查目标是否存在
    if (isDelete && deleteTargetValidation && !deleteTargetValidation.exists) {
      // 目标不存在，跳过 HITL，直接让 AI 处理（返回错误信息）
      console.log('[checkHITLRequired] Delete target not found, skipping HITL:', deleteTargetValidation)
      return { required: false }
    }

    const actionDesc = getActionDescription(classification, context)

    // 构建具体的目标描述
    let targetDesc = undefined
    let question = `确定要${actionDesc}吗？此操作不可撤销。`

    if (deleteTargetValidation?.entityName) {
      // 使用验证结果中的实体名称
      const typeMap: Record<string, string> = {
        project: '项目',
        task: '任务',
        document: '文档',
        milestone: '阶段',
      }
      const typeName = typeMap[deleteTargetValidation.entityType || ''] || '项目/任务'
      // 优化提示文案：确定要删除任务 **任务名称**？
      question = deleteTargetValidation.subject?.kind === 'task'
        ? '确定要删除此任务吗？此操作不可撤销。'
        : `确定要删除${typeName} **${deleteTargetValidation.entityName}**？此操作不可撤销。`
      // 此时不需要额外的 context 描述了
      targetDesc = undefined
    } else if (context.page.activeEntity) {
      const { type, data } = context.page.activeEntity
      // 尝试获取实体名称或标题，如果data中没有，回退到id
      const title = (data as any)?.title || (data as any)?.name || context.page.activeEntity.id
      targetDesc = `目标: ${type} - ${title}`
    } else if (context.mentions.length > 0) {
      const mention = context.mentions[0]
      targetDesc = `目标: ${mention.type} - ${mention.name}`
    }

    return {
      required: true,
      reason: 'high_risk',
      askHumanParams: {
        type: 'confirmation',
        question,
        riskLevel: 'high',
        context: targetDesc,
        confirmLabel: isDelete ? '删除' : '确认',
        cancelLabel: '取消',
        subject: deleteTargetValidation?.subject,
      },
    }
  }

  // 2. 参数不完整检查
  const missingParams = checkMissingParams(classification, context)
  if (missingParams.length > 0) {
    return {
      required: true,
      reason: 'missing_params',
      askHumanParams: {
        type: 'text',
        question: missingParams[0].question,
        context: missingParams[0].hint,
        riskLevel: 'low',
      },
    }
  }

  // 3. 低置信度检查（仅对非低风险操作）
  if (classification.confidence < CONFIDENCE_THRESHOLDS.LOW) {
    return {
      required: true,
      reason: 'low_confidence',
      askHumanParams: {
        type: 'choice',
        question: '我不太确定你的意图，你想要：',
        options: generateIntentOptions(classification),
        riskLevel: 'low',
      },
    }
  }

  return { required: false }
}

// ============================================
// Execution Plan Building
// ============================================

/**
 * 构建原子执行步骤
 * @param deleteTargetValidation - 删除目标验证结果（仅用于 delete_entity）
 */
function buildAtomicSteps(
  l2: IntentL2AtomicAction,
  context: ContextBundle,
  deleteTargetValidation?: DeleteTargetValidation
): AtomicStep[] {
  let tools = ATOMIC_TOOL_MAPPINGS[l2] || []
  const message = context.rawMessage || ''

  const extractUndoOperationId = (raw: string): string | undefined => {
    if (!raw) return undefined
    const patterns = [
      /operation(?:\s*id)?[:=：\s]+([a-zA-Z0-9_-]{8,})/i,
      /(?:操作|记录)(?:\s*id)?[:=：\s]+([a-zA-Z0-9_-]{8,})/i,
      /\b(op_[a-zA-Z0-9_-]{6,})\b/i,
      /\b(c[a-z0-9]{20,})\b/i, // CUID
    ]
    for (const pattern of patterns) {
      const match = raw.match(pattern)
      if (match?.[1]) return match[1]
    }
    return undefined
  }

  const parseChineseNumber = (raw: string): number | undefined => {
    if (!raw) return undefined
    if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10)
    const normalized = raw.replace('两', '二')
    const digitMap: Record<string, number> = {
      零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
    }
    if (normalized in digitMap) return digitMap[normalized]
    if (normalized === '十') return 10
    if (normalized.startsWith('十')) {
      const unit = digitMap[normalized.slice(1)]
      return unit !== undefined ? 10 + unit : undefined
    }
    if (normalized.endsWith('十')) {
      const tens = digitMap[normalized.slice(0, -1)]
      return tens !== undefined ? tens * 10 : undefined
    }
    const tenIndex = normalized.indexOf('十')
    if (tenIndex > 0 && tenIndex < normalized.length - 1) {
      const tens = digitMap[normalized.slice(0, tenIndex)]
      const units = digitMap[normalized.slice(tenIndex + 1)]
      if (tens !== undefined && units !== undefined) return tens * 10 + units
    }
    return undefined
  }

  const extractUndoRank = (raw: string): number | undefined => {
    if (!raw) return undefined
    const patterns = [
      /第\s*([一二三四五六七八九十两零\d]+)\s*条/,
      /undo\s*#?\s*(\d+)/i,
      /rollback\s*#?\s*(\d+)/i,
      /撤销\s*#?\s*(\d+)\s*条?/,
    ]
    for (const pattern of patterns) {
      const match = raw.match(pattern)
      if (!match?.[1]) continue
      const parsed = parseChineseNumber(match[1])
      if (parsed && parsed > 0) return parsed
    }
    return undefined
  }

  // undo_action: 支持“先看可撤销列表”语义
  if (l2 === 'undo_action') {
    const wantsUndoList = /(可撤销|撤销).*(列表|历史|记录|哪些|哪条)/i.test(message)
      || /undo\s*(history|list)/i.test(message)
      || /rollback\s*(history|list)/i.test(message)
    const operationId = extractUndoOperationId(message)
    const rank = extractUndoRank(message)
    const isExplicitExecute = /(确认|立即|马上|现在|执行).*(撤销|撤回)/i.test(message)
      || /undo\s*(now|execute)/i.test(message)
      || /rollback\s*(now|execute)/i.test(message)
    const includeCrossSession = /(跨会话|全部|所有|all sessions?)/i.test(message)
    const shouldPreviewTargetedUndo = !wantsUndoList && !isExplicitExecute && !!(operationId || rank)
    if (wantsUndoList) {
      tools = ['listUndoableOperations']
    } else if (shouldPreviewTargetedUndo) {
      tools = ['previewUndoOperation']
    } else {
      tools = ['undoLastOperation']
    }

    const params: Record<string, unknown> = {}
    if (wantsUndoList && includeCrossSession) {
      params.includeCrossSession = true
    }
    if (!wantsUndoList) {
      if (operationId) {
        params.operationId = operationId
      } else if (rank) {
        params.rank = rank
      }
      if (includeCrossSession) {
        params.includeCrossSession = true
      }
    }

    return tools.map((tool, index) => ({
      tool,
      params,
      order: index + 1,
    }))
  }

  // 如果是 delete_entity，尝试根据 activeEntity 或 mention 过滤工具
  if (l2 === 'delete_entity') {
    console.log('[buildAtomicSteps] 🔍 DELETE DEBUG - activeEntity:', context.page.activeEntity)
    console.log('[buildAtomicSteps] 🔍 DELETE DEBUG - page.type:', context.page.type)
    console.log('[buildAtomicSteps] 🔍 DELETE DEBUG - mentions:', JSON.stringify(context.mentions))
    console.log('[buildAtomicSteps] 🔍 DELETE DEBUG - deleteTargetValidation:', deleteTargetValidation)

    let targetType = context.page.activeEntity?.type

    if (!targetType) {
      if (context.page.type === 'document') targetType = 'document'
      else if (context.page.type === 'task_detail') targetType = 'task'
      else if (context.page.type === 'project_detail') targetType = 'project'
    }

    // 如果还没有类型，尝试从 mentions 获取类型
    if (!targetType && context.mentions.length > 0) {
      // 简单的取第一个 mention 的类型
      targetType = context.mentions[0].type as any
      console.log('[buildAtomicSteps] 🔍 Got type from mentions:', targetType)
    }

    // 🔧 FIX: 从 deleteTargetValidation 获取类型（如果有）
    if (!targetType && deleteTargetValidation?.entityType) {
      targetType = deleteTargetValidation.entityType as any
    }

    // 🔧 FIX: 从用户消息中推断目标类型
    // 如果用户说"删任务"、"删除任务"，则默认为 task
    // 如果用户说"删项目"、"删除项目"，则默认为 project
    // 如果用户说"删文档"、"删除文档"，则默认为 document
    if (!targetType && context.rawMessage) {
      const msg = context.rawMessage
      if (/删(除)?(这个|那个)?(任务|待办)/.test(msg)) {
        targetType = 'task'
      } else if (/删(除)?(这个|那个)?(项目|工程)/.test(msg)) {
        targetType = 'project'
      } else if (/删(除)?(这个|那个)?(文档|文件)/.test(msg)) {
        targetType = 'document'
      }
    }

    // 🔧 FIX: 如果还是无法确定类型，默认为 task（最常见的删除操作）
    if (!targetType) {
      console.log('[buildAtomicSteps] ⚠️ Cannot determine target type, defaulting to task')
      targetType = 'task'
    }

    if (targetType === 'task') {
      tools = ['deleteTask']
    } else if (targetType === 'project') {
      tools = ['deleteProject']
    } else if (targetType === 'document' || targetType === 'doc' as any) {
      tools = ['deleteDocument']
    }

    console.log('[buildAtomicSteps] 🔍 Determined target type:', targetType, 'tools:', tools)
  }

  return tools.map((tool, index) => {
    // 🔧 FIX: 对于删除操作，将验证到的 entityId 包含在 params 中
    // 这样 HITL 确认后，工具可以直接使用正确的 ID，而不是依赖 AI 推断
    const params: Record<string, string> = {}
    if (l2 === 'delete_entity' && deleteTargetValidation?.entityId) {
      if (tool === 'deleteTask') {
        params.taskId = deleteTargetValidation.entityId
      } else if (tool === 'deleteProject') {
        params.projectId = deleteTargetValidation.entityId
      } else if (tool === 'deleteDocument') {
        params.documentId = deleteTargetValidation.entityId
      }
    } else if (l2 === 'delete_entity' && deleteTargetValidation?.query) {
      if (tool === 'deleteTask') {
        params.taskId = deleteTargetValidation.query
      }
    }

    return {
      tool,
      params,
      order: index + 1,
    }
  })
}

/**
 * 构建专家 Prompt
 */
function buildExpertPrompt(
  classification: ClassificationResult,
  context: ContextBundle
): string {
  const role = ROLE_MAPPINGS[classification.l2]

  let prompt = `你是 ${role?.displayName || 'AI助手'}，正在与用户进行专业咨询。\n\n`

  if (context.page.activeEntity) {
    prompt += `当前上下文: ${context.page.activeEntity.type} - ${context.page.activeEntity.id}\n`
  }

  if (context.mentions.length > 0) {
    prompt += `用户提及: ${context.mentions.map(m => `${m.type}:${m.name}`).join(', ')}\n`
  }

  if (context.ragResults && context.ragResults.chunks.length > 0) {
    prompt += `\n相关信息:\n`
    context.ragResults.chunks.forEach((chunk, i) => {
      prompt += `[${i + 1}] ${chunk.source.title}: ${chunk.content.substring(0, 200)}...\n`
    })
  }

  return prompt
}

/**
 * 验证工具权限
 */
function authorizeTool(user: ContextBundle['user'], toolName: string): boolean {
  // ADMIN/OWNER 拥有所有权限
  const role = user.role?.toUpperCase()
  if (role === 'ADMIN' || role === 'OWNER' || role === 'SUPER_ADMIN') {
    return true
  }

  // 受限工具列表 (仅管理员可用)
  const restrictedTools = [
    'deleteProject',
    'applyProjectBlueprint',
    'manageProjectPhases',
  ]

  if (restrictedTools.includes(toolName)) {
    return false
  }

  return true
}

// ============================================
// Main Dispatcher
// ============================================

/**
 * 分发执行计划
 */
export async function dispatch(
  classification: ClassificationResult,
  context: ContextBundle
): Promise<ExecutionPlan> {
  // 🔍 DEBUG: 检查 rawMessage 是否有值
  console.log('[dispatch] 📥 context.rawMessage:', context.rawMessage)
  console.log('[dispatch] 📥 classification.l2:', classification.l2)

  // 🆕 如果是删除操作，先验证目标是否存在
  let deleteTargetValidation: DeleteTargetValidation | undefined
  if (classification.l2 === 'delete_entity') {
    deleteTargetValidation = await validateDeleteTarget(context)
    console.log('[dispatch] Delete target validation:', deleteTargetValidation)
  }

  // 首先检查是否需要 HITL
  const hitlCheck = await checkHITLRequired(classification, context, deleteTargetValidation)

  if (hitlCheck.required && hitlCheck.askHumanParams) {
    // 需要人工介入，生成 HITL 计划
    // 注意：这里的 nextPlan 需要在 HITL 完成后重新计算
    const onConfirmPlan = createPlanForIntent(classification, context, deleteTargetValidation)

    // 🔍 DEBUG: 输出 HITL 计划中的 onConfirm
    console.log('[dispatch] 🔍 HITL onConfirm plan:', {
      type: onConfirmPlan.type,
      atomicSteps: onConfirmPlan.atomicSteps?.map(s => ({ tool: s.tool, params: s.params })),
    })

    return {
      type: 'hitl',
      hitlStep: {
        reason: hitlCheck.reason!,
        askHuman: hitlCheck.askHumanParams,
        onConfirm: onConfirmPlan,
        onCancel: { type: 'chat', message: '好的，已取消。还有什么可以帮你的吗？' },
      },
      modelConfig: {
        provider: 'deepseek',
        role: 'router',
        temperature: 0.7,
      },
      contextInjection: {
        includeUserProfile: true,
      },
    }
  }

  // 不需要 HITL，直接生成执行计划
  // 🔧 FIX: 传递 deleteTargetValidation 给 createPlanForIntent
  return createPlanForIntent(classification, context, deleteTargetValidation)
}

/**
 * 根据意图创建执行计划
 * @param deleteTargetValidation - 删除目标验证结果（仅用于 delete_entity）
 */
function createPlanForIntent(
  classification: ClassificationResult,
  context: ContextBundle,
  deleteTargetValidation?: DeleteTargetValidation
): ExecutionPlan {
  // 🔍 DEBUG: 输出分类信息
  console.log('[createPlanForIntent] 📥 classification:', {
    l1: classification.l1,
    l2: classification.l2,
    confidence: classification.confidence,
  })
  console.log('[createPlanForIntent] 📥 deleteTargetValidation:', deleteTargetValidation)

  switch (classification.l1) {
    case 'atomic_action': {
      // 🔧 FIX: 先构建原子步骤，再检查权限
      // 这样可以确保只检查实际会使用的工具的权限
      const atomicSteps = buildAtomicSteps(classification.l2 as IntentL2AtomicAction, context, deleteTargetValidation)

      // 权限检查 - 只检查实际会使用的工具
      for (const step of atomicSteps) {
        if (!authorizeTool(context.user, step.tool)) {
          console.log('[createPlanForIntent] ❌ Permission denied for tool:', step.tool)
          return {
            type: 'chat',
            modelConfig: { provider: 'deepseek', role: 'router', temperature: 0.7 },
            contextInjection: { includeUserProfile: true },
            chatMessage: `抱歉，您没有权限执行操作 "${step.tool}"。请联系管理员。`
          }
        }
      }

      // 🔍 DEBUG: 输出生成的原子计划
      console.log('[createPlanForIntent] ✅ Creating atomic plan:', {
        type: 'atomic',
        atomicSteps: atomicSteps.map(s => ({ tool: s.tool, params: s.params })),
      })

      return {
        type: 'atomic',
        atomicSteps,
        modelConfig: {
          provider: 'deepseek',
          role: 'router',
          temperature: 0.3,
        },
        contextInjection: {
          includePageContext: true,
          includeRAG: false,
        },
      }
    }

    case 'skill_execution': {
      // 兼容旧分类结果：project_planning 已统一收口到项目经理
      if (classification.l2 === 'project_planning') {
        const roleConfig = ROLE_MAPPINGS.project_management
        return {
          type: 'sub_agent',
          subAgent: roleConfig
            ? {
              roleId: roleConfig.roleId,
              initialPrompt: buildExpertPrompt(
                { ...classification, l1: 'expert_consultation', l2: 'project_management' },
                context
              ),
              tools: roleConfig.tools,
            }
            : undefined,
          modelConfig: {
            provider: 'deepseek',
            role: 'reasoning',
            temperature: 0.7,
          },
          contextInjection: {
            includeUserProfile: true,
            includeRAG: true,
            ragTopK: 10,
          },
        }
      }

      const skillConfig = SKILL_MAPPINGS[classification.l2]

      // 🆕 从 context 提取必要的参数
      const skillParams: Record<string, unknown> = {}

      // 1. 如果是 document_to_project，提取文档 ID
      if (classification.l2 === 'document_to_project') {
        console.log('[ToolDispatcher] 📄 document_to_project context:', {
          pageType: context.page.type,
          activeEntityType: context.page.activeEntity?.type,
          activeEntityId: context.page.activeEntity?.id,
          params: context.page.params,
          mentions: context.mentions.map(m => ({ type: m.type, id: m.id, name: m.name })),
        })

        // 优先从 @mention 中获取文档 ID
        // 注意：前端可能传递 'doc' 或 'document' 类型
        const docMention = context.mentions.find(m => m.type === 'document' || (m.type as string) === 'doc')
        if (docMention) {
          skillParams.docId = docMention.id
          skillParams.docTitle = docMention.name
          console.log('[ToolDispatcher] ✅ Got docId from mention:', docMention.id)
        }
        // 其次从当前页面上下文获取（如果用户说"当前文档"）
        else if (
          (context.page.type === 'document' || (context.page.type as string) === 'doc') &&
          context.page.activeEntity &&
          (context.page.activeEntity.type === 'document' || (context.page.activeEntity.type as string) === 'doc')
        ) {
          skillParams.docId = context.page.activeEntity.id
          skillParams.docTitle = (context.page.activeEntity.data as any)?.title || (context.page.activeEntity.data as any)?.docTitle
          console.log('[ToolDispatcher] ✅ Got docId from activeEntity:', context.page.activeEntity.id)
        }
        // 尝试仅从 page type 获取（activeEntity 可能为空但 page type 是 document）
        else if (context.page.type === 'document' || (context.page.type as string) === 'doc') {
          // 从 URL 参数获取 docId 或 id
          const docId = context.page.params?.docId || context.page.params?.id
          if (docId) {
            skillParams.docId = docId
            skillParams.docTitle = context.page.activeEntity?.data ? (context.page.activeEntity.data as any)?.title : undefined
            console.log('[ToolDispatcher] ✅ Got docId from page params:', docId)
          }
        }
        // 最后尝试从 URL 参数获取
        else if (context.page.params?.docId || context.page.params?.id) {
          skillParams.docId = context.page.params.docId || context.page.params.id
          console.log('[ToolDispatcher] ✅ Got docId from params fallback:', skillParams.docId)
        }

        // 提取所有 @mention 实体，供 skill 使用
        if (context.mentions.length > 0) {
          skillParams.mentions = context.mentions.map(m => ({
            type: m.type,
            id: m.id,
            name: m.name,
          }))
        }

        // 如果有当前项目上下文，传递项目 ID
        if (context.page.activeEntity?.type === 'project') {
          skillParams.projectId = context.page.activeEntity.id
        } else if (context.page.params?.projectId) {
          skillParams.projectId = context.page.params.projectId
        }

        console.log('[ToolDispatcher] 📤 Final skillParams:', skillParams)
      }

      // 2. 其他 skill 的参数提取...
      // 如果是 document_writing，也需要提取文档 ID
      if (classification.l2 === 'document_writing' ||
        classification.l2 === 'document_editing' ||
        classification.l2 === 'document_polishing') {
        const docMention = context.mentions.find(m => m.type === 'document')
        if (docMention) {
          skillParams.docId = docMention.id
        } else if (context.page.activeEntity?.type === 'document') {
          skillParams.docId = context.page.activeEntity.id
        }
      }

      return {
        type: 'skill',
        skill: skillConfig
          ? {
            id: skillConfig.skillId,
            params: skillParams,
            mode: skillConfig.mode,
            tools: skillConfig.tools,
          }
          : undefined,
        modelConfig: {
          provider: 'deepseek',
          role: 'reasoning',
          temperature: 0.7,
        },
        contextInjection: {
          includeUserProfile: true,
          includeRAG: true,
          ragTopK: 5,
        },
      }
    }

    case 'expert_consultation': {
      const roleConfig = ROLE_MAPPINGS[classification.l2]
      return {
        type: 'sub_agent',
        subAgent: roleConfig
          ? {
            roleId: roleConfig.roleId,
            initialPrompt: buildExpertPrompt(classification, context),
            tools: roleConfig.tools,
          }
          : undefined,
        modelConfig: {
          provider: 'deepseek',
          role: 'reasoning',
          temperature: 0.7,
        },
        contextInjection: {
          includeUserProfile: true,
          includeRAG: true,
          ragTopK: 10,
        },
      }
    }

    case 'knowledge_query':
      return {
        type: 'hybrid',
        atomicSteps: [
          { tool: 'searchKnowledgeBase', params: {}, order: 1 },
        ],
        modelConfig: {
          provider: 'deepseek',
          role: 'reasoning',
          temperature: 0.5,
        },
        contextInjection: {
          includeRAG: true,
          ragTopK: 10,
        },
      }

    case 'casual_chat':
    default:
      return {
        type: 'chat',
        modelConfig: {
          provider: 'deepseek',
          role: 'router',
          temperature: 0.8,
        },
        contextInjection: {
          includeUserProfile: true,
        },
      }
  }
}

/**
 * 获取角色配置
 */
export function getRoleConfig(l2: string) {
  return ROLE_MAPPINGS[l2]
}

/**
 * 获取技能配置
 */
export function getSkillConfig(l2: string) {
  return SKILL_MAPPINGS[l2]
}
