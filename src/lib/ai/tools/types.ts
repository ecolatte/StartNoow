/**
 * AI Tools Type Definitions
 * AI 工具系统类型定义
 */

import { z } from 'zod/v4'

// ============================================
// Tool Definition Types
// ============================================

/**
 * 工具类型
 */
export type ToolType = 'atomic' | 'ui' | 'skill'

/**
 * 工具参数定义
 */
export interface ToolParameterDefinition {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'enum'
  description: string
  required?: boolean
  default?: unknown
  enum?: string[]
  items?: ToolParameterDefinition
  properties?: Record<string, ToolParameterDefinition>
}

/**
 * 工具定义
 */
export interface ToolDefinition {
  /** 工具名称 */
  name: string
  /** 工具描述 */
  description: string
  /** 工具类型 */
  type: ToolType
  /** 参数定义 */
  parameters: Record<string, ToolParameterDefinition>
  /** 执行函数 */
  execute: (params: Record<string, unknown>, context: ToolExecutionContext) => Promise<ToolResult>
}

/**
 * 用户在工作区中的角色
 */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL'

/**
 * 工具执行上下文
 */
export interface ToolExecutionContext {
  /** 用户 ID */
  userId: string
  /** 工作区 ID */
  workspaceId: string
  /** 当前 AI 员工类型（企业资料库访问控制使用） */
  agentType?: string
  /** 会话 ID */
  sessionId?: string
  /** 用户在当前工作区的角色（用于快速权限判断） */
  workspaceRole?: WorkspaceRole
  /** 额外元数据 */
  metadata?: Record<string, unknown>
}

/**
 * 工具执行结果
 */
export interface ToolResult {
  /** 是否成功 */
  success: boolean
  /** 消息（兼容旧格式） */
  message: string
  /** 成功时的确认消息（如 "✓ 任务已创建"），模型应使用此字段反馈用户 */
  successMessage?: string
  /** 失败时的错误消息（如 "✗ 创建失败：权限不足"），模型必须使用此字段向用户道歉并解释 */
  errorMessage?: string
  /** 返回数据 */
  data?: unknown
  /** 错误信息（详细） */
  error?: string
  /** 导航指令 */
  navigation?: NavigationDirective
}

// ============================================
// Task Tool Types
// ============================================

/**
 * 任务状态
 */
export const TaskStatusEnum = z.enum([
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'DONE',
  'ARCHIVED',
])
export type TaskStatusType = z.infer<typeof TaskStatusEnum>

/**
 * 任务优先级
 */
export const TaskPriorityEnum = z.enum([
  'URGENT',
  'HIGH',
  'MEDIUM',
  'LOW',
  'NONE',
])
export type TaskPriorityType = z.infer<typeof TaskPriorityEnum>

/**
 * 创建任务参数
 */
export const CreateTaskParamsSchema = z.object({
  // 必填
  title: z.string().describe('任务标题'),
  workspaceId: z.string().describe('工作区 ID'),

  // 可选 - 基础信息
  description: z.string().optional().describe('任务描述（支持 Markdown）'),
  projectId: z.string().optional().nullable().describe('所属项目 ID'),
  projectName: z.string().optional().describe('所属项目名称（当 projectId 未提供时使用，会自动解析为项目 ID）'),
  parentId: z.string().optional().describe('父任务 ID（创建子任务时使用）'),
  parentTitle: z.string().optional().describe('父任务标题（当 parentId 未提供时使用，会自动通过标题模糊搜索匹配父任务）'),
  phaseId: z.string().optional().nullable().describe('所属阶段 ID 或名称（支持名称自动解析）'),
  phaseName: z.string().optional().describe('所属阶段名称（优先使用，会自动解析为 phaseId）'),

  // 可选 - 属性
  status: TaskStatusEnum.optional().describe('任务状态'),
  statusText: z.string().optional().describe('任务状态文本（如“待办/进行中/已完成”，会映射为 status）'),
  priority: TaskPriorityEnum.optional().describe('任务优先级'),
  priorityText: z.string().optional().describe('任务优先级文本（如“P0/P1/紧急/高/中/低”，会映射为 priority）'),
  estimate: z.number().optional().describe('预估工时（小时）'),
  startTime: z.string().optional().describe('开始时间，包含日期和时间（ISO 8601 或自然语言，如"今天14:00"、"明天上午9点"）'),
  endTime: z.string().optional().describe('结束时间，包含日期和时间（ISO 8601 或自然语言，如"今天16:00"、"明天下午5点"）。用于指定任务的结束时间点，如会议结束时间'),
  dueDate: z.string().optional().describe('截止日期/最后期限（ISO 8601 或自然语言）。注意：这是任务必须完成的最后期限，不是结束时间。如"周五前完成"'),
  reminderTime: z.string().optional().describe('提醒时间（ISO 8601 或自然语言，如"下午1点"）'),

  // 可选 - 人员
  assigneeId: z.string().optional().describe('指派人 ID'),
  assigneeIds: z.array(z.string()).optional().describe('多个指派人 ID'),
  assigneeName: z.string().optional().describe('指派人名称（当 assigneeId 未提供时使用，会自动解析为成员 ID）'),
  assigneeNames: z.array(z.string()).optional().describe('多个指派人名称（会自动解析为成员 ID）'),

})
export type CreateTaskParams = z.infer<typeof CreateTaskParamsSchema>

/**
 * 更新任务参数（Partial Update）
 */
export const UpdateTaskParamsSchema = z.object({
  taskId: z.string().describe('任务 ID'),

  // 以下全部可选，只更新传入的字段
  title: z.string().optional().describe('任务标题'),
  description: z.string().optional().describe('任务描述'),
  status: TaskStatusEnum.optional().describe('任务状态'),
  statusText: z.string().optional().describe('任务状态文本（如“待办/进行中/已完成”，会映射为 status）'),
  priority: TaskPriorityEnum.optional().describe('任务优先级'),
  priorityText: z.string().optional().describe('任务优先级文本（如“P0/P1/紧急/高/中/低”，会映射为 priority）'),
  estimate: z.number().optional().describe('预估工时（小时）'),
  startTime: z.string().optional().nullable().describe('开始时间，包含日期和时间（ISO 8601 或自然语言），传 null 清除'),
  endTime: z.string().optional().nullable().describe('结束时间，包含日期和时间（ISO 8601 或自然语言），传 null 清除。用于指定任务的结束时间点'),
  dueDate: z.string().optional().nullable().describe('截止日期/最后期限（ISO 8601 或自然语言），传 null 清除。注意：这是任务必须完成的最后期限，不是结束时间'),
  reminderTime: z.string().optional().nullable().describe('提醒时间（ISO 8601 或自然语言），传 null 清除'),
  projectId: z.string().optional().nullable().describe('所属项目 ID'),
  projectName: z.string().optional().describe('所属项目名称（当 projectId 未提供时使用，会自动解析为项目 ID）'),
  phaseId: z.string().optional().nullable().describe('所属阶段 ID'),
  assigneeId: z.string().optional().nullable().describe('指派人 ID'),
  assigneeIds: z.array(z.string()).optional().describe('多个指派人 ID'),
  assigneeName: z.string().optional().describe('指派人名称（当 assigneeId 未提供时使用，会自动解析为成员 ID）'),
  assigneeNames: z.array(z.string()).optional().describe('多个指派人名称（会自动解析为成员 ID）'),
  order: z.number().optional().describe('排序索引'),
})
export type UpdateTaskParams = z.infer<typeof UpdateTaskParamsSchema>

/**
 * 删除任务参数
 */
export const DeleteTaskParamsSchema = z.object({
  taskId: z.string().describe('任务 ID'),
})
export type DeleteTaskParams = z.infer<typeof DeleteTaskParamsSchema>

/**
 * 查询任务参数
 */
export const QueryTasksParamsSchema = z.object({
  workspaceId: z.string().describe('工作区 ID'),

  // 筛选条件
  projectId: z.string().optional().describe('项目 ID'),
  phaseId: z.string().optional().describe('阶段 ID'),
  status: z.union([TaskStatusEnum, z.array(TaskStatusEnum)]).optional().describe('任务状态'),
  priority: z.union([TaskPriorityEnum, z.array(TaskPriorityEnum)]).optional().describe('任务优先级'),
  assigneeId: z.string().optional().describe('指派人 ID'),
  parentId: z.string().optional().describe('父任务 ID（查询子任务）'),
  hasParent: z.boolean().optional().describe('是否为子任务'),

  // 时间筛选
  dueDateFrom: z.string().optional().describe('截止日期起始'),
  dueDateTo: z.string().optional().describe('截止日期结束'),

  // 搜索
  search: z.string().optional().describe('标题/描述模糊搜索'),

  // 分页排序
  limit: z.number().optional().default(50).describe('返回数量限制'),
  offset: z.number().optional().default(0).describe('偏移量'),
  orderBy: z.enum(['createdAt', 'updatedAt', 'dueDate', 'priority', 'order']).optional().describe('排序字段'),
  orderDir: z.enum(['asc', 'desc']).optional().describe('排序方向'),
})
export type QueryTasksParams = z.infer<typeof QueryTasksParamsSchema>

/**
 * 获取任务详情参数
 */
export const GetTaskDetailParamsSchema = z.object({
  taskId: z.string().describe('任务 ID'),
})
export type GetTaskDetailParams = z.infer<typeof GetTaskDetailParamsSchema>

/**
 * 任务排期参数
 */
export const TaskScheduleUpdateSchema = z.object({
  taskId: z.string().describe('任务 ID'),
  startTime: z.string().optional().nullable().describe('开始时间，传 null 清除'),
  endTime: z.string().optional().nullable().describe('结束时间，传 null 清除'),
  dueDate: z.string().optional().nullable().describe('截止日期，传 null 清除'),
  isAllDay: z.boolean().optional().describe('是否全天任务'),
})
export type TaskScheduleUpdate = z.infer<typeof TaskScheduleUpdateSchema>

export const UpdateTaskScheduleParamsSchema = TaskScheduleUpdateSchema
export type UpdateTaskScheduleParams = z.infer<typeof UpdateTaskScheduleParamsSchema>

export const PreviewTaskScheduleShiftParamsSchema = z.object({
  projectId: z.string().optional().describe('项目 ID；当前项目上下文中可自动注入'),
  anchorTaskId: z.string().describe('延期或调整的锚点任务 ID'),
  shiftMinutes: z.number().optional().describe('整体顺延分钟数。与 newStartTime/newEndTime 至少提供一种。'),
  newStartTime: z.string().optional().describe('锚点任务的新开始时间，用于自动计算顺延分钟数'),
  newEndTime: z.string().optional().describe('锚点任务的新结束时间，用于自动计算顺延分钟数；优先使用 endTime 差值'),
  includeAnchor: z.boolean().optional().default(true).describe('是否把锚点任务一起纳入调整，默认 true'),
  samePhaseOnly: z.boolean().optional().default(false).describe('是否只调整同阶段后续任务，默认 false'),
})
export type PreviewTaskScheduleShiftParams = z.infer<typeof PreviewTaskScheduleShiftParamsSchema>

export const ApplyTaskScheduleShiftParamsSchema = PreviewTaskScheduleShiftParamsSchema.extend({
  confirmApply: z.boolean().optional().default(false).describe('必须为 true 才会正式批量改动任务时间'),
  changes: z.array(TaskScheduleUpdateSchema).optional().describe('可选：使用预览结果中的精确变更列表应用'),
})
export type ApplyTaskScheduleShiftParams = z.infer<typeof ApplyTaskScheduleShiftParamsSchema>

/**
 * 批量任务操作类型
 */
export const BatchTaskOperationSchema = z.discriminatedUnion('action', [
  // 批量创建任务
  z.object({
    action: z.literal('create'),
    title: z.string().describe('任务标题'),
    projectId: z.string().optional().describe('项目 ID'),
    phaseId: z.string().optional().describe('阶段 ID 或名称（支持名称自动解析）'),
    phaseName: z.string().optional().describe('阶段名称（优先使用，会自动解析为 phaseId）'),
    description: z.string().optional().describe('任务描述'),
    priority: TaskPriorityEnum.optional().describe('任务优先级'),
    status: TaskStatusEnum.optional().describe('任务状态'),
    dueDate: z.string().optional().describe('截止日期'),
    startTime: z.string().optional().describe('开始时间'),
    endTime: z.string().optional().describe('结束时间'),
    assigneeId: z.string().optional().describe('指派人 ID'),
    parentId: z.string().optional().describe('父任务 ID（创建子任务）'),
  }),
  // 批量更新任务
  z.object({
    action: z.literal('update'),
    taskId: z.string().describe('任务 ID'),
    title: z.string().optional().describe('任务标题'),
    description: z.string().optional().describe('任务描述'),
    priority: TaskPriorityEnum.optional().describe('任务优先级'),
    status: TaskStatusEnum.optional().describe('任务状态'),
    dueDate: z.string().optional().nullable().describe('截止日期'),
    phaseId: z.string().optional().nullable().describe('阶段 ID'),
    assigneeId: z.string().optional().nullable().describe('指派人 ID'),
    startTime: z.string().optional().nullable().describe('开始时间'),
    endTime: z.string().optional().nullable().describe('结束时间'),
  }),
  // 批量删除任务
  z.object({
    action: z.literal('delete'),
    taskId: z.string().describe('任务 ID'),
  }),
])

/**
 * 批量管理任务参数
 */
export const BatchManageTasksParamsSchema = z.object({
  workspaceId: z.string().describe('工作区 ID'),
  projectId: z.string().optional().describe('默认项目 ID（create 操作时如未指定则使用此值）'),
  operations: z.array(BatchTaskOperationSchema).describe('操作列表'),
})
export type BatchManageTasksParams = z.infer<typeof BatchManageTasksParamsSchema>

// ============================================
// Project Tool Types
// ============================================

/**
 * 项目状态
 */
export const ProjectStatusEnum = z.enum([
  'PLANNED',
  'STARTED',
  'PAUSED',
  'COMPLETED',
  'CANCELED',
  'BACKLOG',
])
export type ProjectStatusType = z.infer<typeof ProjectStatusEnum>

/**
 * 项目健康状态
 */
export const ProjectHealthEnum = z.enum([
  'ON_TRACK',
  'AT_RISK',
  'OFF_TRACK',
])
export type ProjectHealthType = z.infer<typeof ProjectHealthEnum>

export const PROJECT_DESCRIPTION_AI_GUIDANCE =
  '项目描述，支持 HTML 富文本。项目经理写入时应由模型判断并综合项目信息形成面向后续查阅的总结文字；用户原话准确、稳定、适合作为长期项目信息时可以保留，不要机械复制整段聊天原文。'

/**
 * 创建项目参数
 */
export const CreateProjectParamsSchema = z.object({
  // 必填
  name: z.string().describe('项目名称'),
  workspaceId: z.string().describe('工作区 ID'),

  // 可选 - 基础信息
  identifier: z.string().optional().describe('项目标识符（2-6位大写字母或数字）'),
  summary: z.string().optional().describe('项目简介'),
  description: z.string().optional().describe(PROJECT_DESCRIPTION_AI_GUIDANCE),
  icon: z.string().optional().describe('项目图标（emoji）'),
  color: z.string().optional().describe('项目颜色（hex 格式）'),

  // 可选 - 状态
  status: ProjectStatusEnum.optional().describe('项目状态'),
  priority: z.number().optional().describe('优先级排序'),

  // 可选 - 时间
  startDate: z.string().optional().describe('开始日期'),
  endDate: z.string().optional().describe('结束日期'),

  // 可选 - 客户
  clientId: z.string().optional().describe('关联客户 ID'),

  // 可选 - 初始阶段
  phases: z.array(z.object({
    name: z.string(),
    order: z.number().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  })).optional().describe('初始项目阶段'),

  // 可选 - 初始成员
  memberIds: z.array(z.string()).optional().describe('项目成员 ID 列表'),

  // 可选 - 标签
  labelIds: z.array(z.string()).optional().describe('项目标签 ID 列表'),
})
export type CreateProjectParams = z.infer<typeof CreateProjectParamsSchema>

/**
 * 更新项目参数（Partial Update）
 */
export const UpdateProjectParamsSchema = z.object({
  projectId: z.string().describe('项目 ID'),

  // 以下全部可选
  name: z.string().optional().describe('项目名称'),
  identifier: z.string().optional().describe('项目标识符'),
  summary: z.string().optional().describe('项目简介'),
  description: z.string().optional().describe(PROJECT_DESCRIPTION_AI_GUIDANCE),
  icon: z.string().optional().describe('项目图标'),
  color: z.string().optional().describe('项目颜色'),
  status: ProjectStatusEnum.optional().describe('项目状态'),
  health: ProjectHealthEnum.optional().describe('项目健康状态'),
  priority: z.number().optional().describe('优先级'),
  startDate: z.string().optional().nullable().describe('开始日期'),
  endDate: z.string().optional().nullable().describe('结束日期'),
  clientId: z.string().optional().nullable().describe('关联客户 ID'),
  labelIds: z.array(z.string()).optional().describe('项目标签 ID 列表'),
})
export type UpdateProjectParams = z.infer<typeof UpdateProjectParamsSchema>

/**
 * 删除项目参数
 */
export const DeleteProjectParamsSchema = z.object({
  projectId: z.string().describe('项目 ID'),
})
export type DeleteProjectParams = z.infer<typeof DeleteProjectParamsSchema>

/**
 * 查询项目参数
 */
export const QueryProjectsParamsSchema = z.object({
  workspaceId: z.string().describe('工作区 ID'),

  // 筛选条件
  status: z.union([ProjectStatusEnum, z.array(ProjectStatusEnum)]).optional().describe('项目状态'),
  health: z.union([ProjectHealthEnum, z.array(ProjectHealthEnum)]).optional().describe('项目健康状态'),
  clientId: z.string().optional().describe('客户 ID'),

  // 搜索
  search: z.string().optional().describe('项目名称模糊搜索'),

  // 分页排序
  limit: z.number().optional().default(50).describe('返回数量限制'),
  offset: z.number().optional().default(0).describe('偏移量'),
})
export type QueryProjectsParams = z.infer<typeof QueryProjectsParamsSchema>

/**
 * 获取项目详情参数
 */
export const GetProjectDetailParamsSchema = z.object({
  projectId: z.string().describe('项目 ID'),
})
export type GetProjectDetailParams = z.infer<typeof GetProjectDetailParamsSchema>

/**
 * 管理项目阶段操作类型
 */
export const PhaseOperationSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    name: z.string(),
    order: z.number().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  }),
  z.object({
    action: z.literal('update'),
    phaseId: z.string(),
    name: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    status: z.string().optional(),
  }),
  z.object({
    action: z.literal('delete'),
    phaseId: z.string(),
  }),
  z.object({
    action: z.literal('delete_all'),
  }),
  z.object({
    action: z.literal('reorder'),
    phaseIds: z.array(z.string()),
  }),
])

/**
 * 管理项目阶段参数
 */
export const ManageProjectPhasesParamsSchema = z.object({
  projectId: z.string().describe('项目 ID'),
  operations: z.array(PhaseOperationSchema).describe('操作列表'),
})
export type ManageProjectPhasesParams = z.infer<typeof ManageProjectPhasesParamsSchema>

/**
 * 管理项目更新操作类型
 */
export const UpdateOperationSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('publish'),
    content: z.string(),
    health: ProjectHealthEnum,
  }),
  z.object({
    action: z.literal('delete'),
    updateId: z.string(),
  }),
  z.object({
    action: z.literal('comment'),
    updateId: z.string(),
    content: z.string(),
  }),
  z.object({
    action: z.literal('delete_comment'),
    commentId: z.string(),
  }),
])

/**
 * 管理项目更新参数
 */
export const ManageProjectUpdatesParamsSchema = z.object({
  projectId: z.string().describe('项目 ID'),
  operation: UpdateOperationSchema.describe('操作'),
})
export type ManageProjectUpdatesParams = z.infer<typeof ManageProjectUpdatesParamsSchema>

/**
 * 项目蓝图写入参数
 */
export const BlueprintSubtaskToolSchema = z.object({
  title: z.string().describe('子任务标题'),
})

export const BlueprintTaskToolSchema = z.object({
  title: z.string().describe('任务标题'),
  description: z.string().optional().describe('任务描述'),
  priority: TaskPriorityEnum.optional().describe('任务优先级'),
  startTime: z.string().optional().describe('开始时间'),
  endTime: z.string().optional().describe('结束时间'),
  dueDate: z.string().optional().describe('截止日期'),
  subtasks: z.array(BlueprintSubtaskToolSchema).optional().default([]).describe('子任务列表'),
})

export const BlueprintPhaseToolSchema = z.object({
  title: z.string().describe('阶段/里程碑名称'),
  description: z.string().optional().describe('阶段描述'),
  startDate: z.string().optional().describe('阶段开始日期'),
  endDate: z.string().optional().describe('阶段结束日期'),
  tasks: z.array(BlueprintTaskToolSchema).optional().default([]).describe('该阶段下的任务列表'),
})

export const ProjectBlueprintToolSchema = z.object({
  name: z.string().describe('项目名称'),
  description: z.string().optional().describe(PROJECT_DESCRIPTION_AI_GUIDANCE),
  summary: z.string().optional().describe('项目简介'),
  clientName: z.string().optional().describe('客户名称'),
  clientId: z.string().optional().describe('客户 ID'),
  startDate: z.string().optional().describe('项目开始日期'),
  endDate: z.string().optional().describe('项目结束日期'),
  status: ProjectStatusEnum.optional().describe('项目状态'),
  health: ProjectHealthEnum.optional().describe('项目健康状态'),
  icon: z.string().optional().describe('项目图标'),
  color: z.string().optional().describe('项目颜色'),
  phases: z.array(BlueprintPhaseToolSchema).optional().default([]).describe('完整项目阶段和任务结构'),
})

export const ApplyProjectBlueprintParamsSchema = z.object({
  projectId: z.string().optional().describe('已有项目 ID 或项目编号。更新当前项目时必须提供；当前项目上下文中可自动注入。'),
  mode: z.enum(['update_existing', 'create_new']).optional().default('update_existing').describe('写入模式：更新已有项目或创建新项目'),
  blueprint: ProjectBlueprintToolSchema.describe('完整项目蓝图，包括项目字段、阶段、任务和子任务'),
  sourcePlanningSessionId: z.string().optional().describe('来源规划会话 ID。写入当前蓝图工作台内容时应传入，用于避免旧蓝图或临时拼装蓝图误写入。'),
  allowDestructiveSync: z.boolean().optional().default(false).describe('是否允许删除目标项目中蓝图未包含的阶段/任务。只有用户明确确认覆盖/删除旧结构时才能为 true。'),
})
export type ApplyProjectBlueprintParams = z.infer<typeof ApplyProjectBlueprintParamsSchema>

/**
 * 项目阶段状态
 */
export const PhaseStatusEnum = z.enum([
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
])
export type PhaseStatusType = z.infer<typeof PhaseStatusEnum>

// ============================================
// Navigation Directive Types
// ============================================

/**
 * 导航目标视图类型
 */
export type NavigationViewType = 'project' | 'task-detail' | 'doc' | 'docs' | 'my-tasks' | 'projects' | 'new-project'

/**
 * 下一步建议操作
 */
export interface NextStepSuggestion {
  /** 建议标签（如"设定里程碑"） */
  label: string
  /** 简短描述（如"为项目添加阶段性目标"） */
  description?: string
  /** 点击后发送给 AI 的提示语 */
  prompt: string
  /** 图标名称（可选） */
  icon?: 'milestone' | 'task' | 'plan' | 'member' | 'document' | 'calendar' | 'info'
}

/**
 * 导航指令 - 工具执行后的页面跳转指令
 */
export interface NavigationDirective {
  /** 导航动作：navigate 跳转，stay 保持当前页面 */
  action: 'navigate' | 'stay'
  /** 导航目标 */
  target?: {
    /** 目标视图类型 */
    view: NavigationViewType
    /** 实体 ID（项目/任务/文档 ID） */
    id?: string
    /** 项目 ID（用于任务列表等场景） */
    projectId?: string
    /** 高亮任务 ID（用于任务列表高亮显示新建的任务） */
    highlightTaskId?: string
  }
  /** AI 后续询问语（如"是否需要补充信息？"） */
  followUp?: string
  /** 触发前端事件（用于特殊操作如进入规划模式） */
  triggerEvent?: {
    /** 事件名称 */
    name: string
    /** 事件数据 */
    data?: Record<string, unknown>
  }
  /** 下一步建议操作列表 */
  nextSteps?: NextStepSuggestion[]
}

/**
 * 带导航指令的工具执行结果
 */
export interface ToolResultWithNavigation extends ToolResult {
  /** 导航指令 */
  navigation?: NavigationDirective
}
