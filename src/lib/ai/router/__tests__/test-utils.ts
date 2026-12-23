/**
 * Router Layer Test Utilities
 * 测试辅助工具和Mock数据
 */

import type {
  ContextBundle,
  PageContext,
  UserContext,
  WorkspaceContext,
  MentionEntity,
  TemporalContext,
  ClassificationResult,
  IntentL1,
  IntentL2,
} from '../types'

/**
 * 创建默认的用户上下文
 */
export function createMockUserContext(overrides: Partial<UserContext> = {}): UserContext {
  return {
    id: 'user-123',
    name: 'Test User',
    email: 'test@example.com',
    role: 'admin',
    ...overrides,
  }
}

/**
 * 创建默认的工作区上下文
 */
export function createMockWorkspaceContext(overrides: Partial<WorkspaceContext> = {}): WorkspaceContext {
  return {
    id: 'workspace-123',
    name: 'Test Workspace',
    agentSettings: {
      customPrompt: undefined,
    },
    ...overrides,
  }
}

/**
 * 创建默认的页面上下文
 */
export function createMockPageContext(overrides: Partial<PageContext> = {}): PageContext {
  return {
    path: '/dashboard',
    type: 'dashboard',
    params: {},
    ...overrides,
  }
}

/**
 * 创建默认的时间上下文
 */
export function createMockTemporalContext(overrides: Partial<TemporalContext> = {}): TemporalContext {
  return {
    now: new Date(),
    timezone: 'Asia/Shanghai',
    isWorkingHours: true,
    ...overrides,
  }
}

/**
 * 创建默认的上下文包
 */
export function createMockContextBundle(overrides: Partial<ContextBundle> = {}): ContextBundle {
  return {
    user: createMockUserContext(overrides.user),
    workspace: createMockWorkspaceContext(overrides.workspace),
    page: createMockPageContext(overrides.page),
    mentions: overrides.mentions || [],
    ragResults: overrides.ragResults,
    conversationSummary: overrides.conversationSummary,
    temporal: createMockTemporalContext(overrides.temporal),
    rawMessage: overrides.rawMessage,
  }
}

/**
 * 创建Mock的分类结果
 */
export function createMockClassificationResult(
  l1: IntentL1,
  l2: IntentL2,
  confidence: number = 0.9,
  overrides: Partial<ClassificationResult> = {}
): ClassificationResult {
  return {
    l1,
    l2,
    confidence,
    ...overrides,
  }
}

/**
 * 创建Mock的Mention实体
 */
export function createMockMention(
  type: MentionEntity['type'],
  id: string,
  name: string,
  data?: Record<string, unknown>
): MentionEntity {
  return {
    type,
    id,
    name,
    data,
  }
}

/**
 * 规则匹配测试用例
 */
export const RULE_MATCHING_TEST_CASES = {
  // Atomic Action - Create Task
  createTask: [
    '创建任务',
    '新建任务',
    '创建一个任务',
    '帮我创建任务',
    '添加一个任务',
    '帮我新建一个任务',
    '建个任务',
  ],

  // Atomic Action - Create Project
  createProject: [
    '创建项目',
    '新建项目',
    '创建一个项目',
    '开一个项目',
  ],

  // Atomic Action - Create Document
  createDocument: [
    '创建文档',
    '新建文档',
    '创建一个新文档',
  ],

  // Atomic Action - Navigate
  navigate: [
    '打开设置页面',
    '跳转到项目页面',
    '去任务中心',
    '进入设置模块',
  ],

  // Atomic Action - Delete
  deleteEntity: [
    '删除任务',
    '删除这个项目',
    '移除这个任务',
  ],

  // Atomic Action - Undo
  undoAction: [
    '撤销上一步',
    '撤回刚刚的操作',
    'undo last',
    '可撤销操作列表',
    '撤销操作 operationId:op_1234567890',
    '撤销第2条',
    '确认撤销 operationId:op_1234567890',
  ],

  // Atomic Action - Update Entity (Milestone Creation)
  updateEntityMilestone: [
    '创建里程碑 打羽毛球',
    '创建准备阶段里程碑',
    '新建里程碑',
    '添加里程碑',
    '创建项目里程碑',
    '创建阶段',
    '新建阶段',
    '添加阶段',
    '给项目加个里程碑',
    '建个阶段',
    '设置里程碑',
    '定义项目阶段',
    '为项目创建里程碑',
    '加一个阶段',
  ],

  // Skill Execution - Project Planning
  projectPlanning: [
    '规划项目',
    '帮我规划',
    '分解目标',
    '制定计划',
    '做个项目计划',
  ],

  // Skill Execution - Document Writing
  documentWriting: [
    '写一篇文档',
    '撰写报告',
    '帮我写个方案',
    '起草合同',
  ],

  // Skill Execution - Finance Analysis
  financeAnalysis: [
    '分析财务',
    '财务分析',
    '生成报表',
    '财务状况',
  ],

  // Knowledge Query
  documentSearch: [
    '有没有关于XX的文档',
    '找一下文档',
    '之前那个报告文档',
  ],

  // Casual Chat - Greeting
  greeting: [
    '你好',
    '您好',
    'hi',
    'hello',
    'Hey',
    '早上好',
    '下午好',
    '晚上好',
  ],

  // Casual Chat - Help
  help: [
    '帮助',
    'help',
    '你能做什么',
    '怎么用',
  ],
}

/**
 * 不应该匹配到高置信度规则的测试用例
 */
export const NO_RULE_MATCH_CASES = [
  '我想了解一下项目进度',
  '这个功能怎么实现的',
  '有什么建议吗',
  '讨论一下方案',
  '今天天气怎么样',
]
