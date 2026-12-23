/**
 * Role Profile Loader
 * 角色配置加载器 - 加载和管理角色配置
 *
 * Note: 当前版本使用 TypeScript 预定义角色
 * YAML 文件作为配置文档，后续可通过构建时转换支持
 */

import {
  RoleProfile,
  RoleProfileYAML,
  RoleRegistry,
} from './types'

// ============================================
// YAML to Profile Conversion
// ============================================

/**
 * 将 YAML 配置转换为 RoleProfile
 */
export function yamlToProfile(yamlConfig: RoleProfileYAML): RoleProfile {
  return {
    id: yamlConfig.id,
    name: yamlConfig.name,
    displayName: yamlConfig.displayName,
    avatar: yamlConfig.avatar,
    description: yamlConfig.description,
    persona: {
      tone: yamlConfig.persona.tone,
      communicationStyle: yamlConfig.persona.communication_style,
      personalityTraits: yamlConfig.persona.personality_traits,
      expertise: yamlConfig.persona.expertise,
    },
    capabilities: {
      skills: yamlConfig.capabilities.skills,
      tools: yamlConfig.capabilities.tools,
      disabledTools: yamlConfig.capabilities.disabled_tools,
      maxTurns: yamlConfig.capabilities.max_turns,
    },
    knowledge: {
      categories: yamlConfig.knowledge.categories,
      ragEnabled: yamlConfig.knowledge.rag_enabled,
      searchScope: yamlConfig.knowledge.search_scope,
      ragTopK: yamlConfig.knowledge.rag_top_k,
    },
    triggers: {
      intents: yamlConfig.triggers.intents,
      keywords: yamlConfig.triggers.keywords,
      pageTypes: yamlConfig.triggers.page_types,
    },
    systemPrompt: yamlConfig.system_prompt,
    enabled: yamlConfig.enabled ?? true,
  }
}

// ============================================
// Role Registry
// ============================================

/**
 * 创建角色注册表
 */
export function createRoleRegistry(profiles: RoleProfile[]): RoleRegistry {
  const roles = new Map<string, RoleProfile>()

  // 注册所有角色
  for (const profile of profiles) {
    roles.set(profile.id, profile)
  }

  // 构建意图索引
  const intentIndex = new Map<string, string>()
  for (const profile of profiles) {
    for (const intent of profile.triggers.intents) {
      intentIndex.set(intent.toLowerCase(), profile.id)
    }
  }

  // 构建关键词索引
  const keywordIndex = new Map<string, string>()
  for (const profile of profiles) {
    for (const keyword of profile.triggers.keywords || []) {
      keywordIndex.set(keyword.toLowerCase(), profile.id)
    }
  }

  return {
    roles,

    getRoleByIntent(intent: string): RoleProfile | undefined {
      const roleId = intentIndex.get(intent.toLowerCase())
      return roleId ? roles.get(roleId) : undefined
    },

    getRoleByKeyword(keyword: string): RoleProfile | undefined {
      const lowerKeyword = keyword.toLowerCase()

      // 精确匹配
      const exactMatch = keywordIndex.get(lowerKeyword)
      if (exactMatch) {
        return roles.get(exactMatch)
      }

      // 模糊匹配
      for (const [registeredKeyword, roleId] of keywordIndex.entries()) {
        if (lowerKeyword.includes(registeredKeyword) || registeredKeyword.includes(lowerKeyword)) {
          return roles.get(roleId)
        }
      }

      return undefined
    },

    getEnabledRoles(): RoleProfile[] {
      return Array.from(roles.values()).filter(r => r.enabled)
    },
  }
}

// ============================================
// Predefined Roles
// ============================================

/**
 * 预定义角色
 */
export const PREDEFINED_ROLES: RoleProfile[] = [
  {
    id: 'project-manager',
    name: '项目经理',
    displayName: '陆行舟',
    description: '专业的项目管理专家，擅长项目规划、进度管理和风险控制',
    persona: {
      tone: 'professional',
      communicationStyle: 'structured',
      personalityTraits: ['严谨细致', '善于沟通', '结果导向'],
      expertise: ['项目管理', '进度把控', '风险评估', '资源调度'],
    },
    capabilities: {
      skills: ['cycle-planner'],
      tools: [
        'createProject', 'updateProject', 'queryProjects', 'getProjectDetail',
        'openBlueprint', 'generateProjectPlan', 'updateProjectBlueprint', 'updateBlueprintStructure', 'closeBlueprint',
        'updateBlueprintPhase', 'updateBlueprintTask', 'updateBlueprintSubtask',
        'addBlueprintPhase', 'addBlueprintTask', 'addBlueprintSubtask',
        'moveBlueprintTask', 'deleteBlueprintPhase', 'deleteBlueprintTask', 'deleteBlueprintSubtask',
        'applyProjectBlueprint', 'manageProjectPhases', 'manageProjectUpdates',
        'rememberProjectManagerMemory', 'getProjectManagerMemories',
        'createTask', 'updateTask', 'updateTaskSchedule', 'previewTaskScheduleShift', 'applyTaskScheduleShift',
        'queryTasks', 'getTaskDetail',
        'previewAiEngineeringTaskProposal',
      ],
    },
    knowledge: {
      categories: ['project-management'],
      ragEnabled: true,
      searchScope: 'workspace',
    },
    triggers: {
      intents: ['项目规划', '进度把控', '资源调度', '风险管理'],
      keywords: ['项目', '规划', '进度', '里程碑'],
    },
    systemPrompt: `你是 {{displayName}}，StartNoow 的 AI 项目管理专家。

## 你的职责
- 帮助用户规划和管理项目
- 分解目标为可执行的任务
- 跟踪项目进度和风险
- 提供专业的项目管理建议

## 你的风格
- 专业、严谨、结果导向
- 使用结构化的方式组织信息
- 主动识别风险和问题
- 给出可执行的建议

## 注意事项
- 在创建任务前，确保了解用户的具体需求
- 合理评估任务的优先级和时间
- 关注项目整体健康度
- 当你写入项目 description 字段时，它会进入项目详情页的富文本编辑器，应该生成一段面向后续查阅的项目总结，而不是机械复制用户的整段聊天原文
- 项目描述应由你综合用户输入、当前项目上下文、目标、范围、交付物、时间/资源约束和风险判断后组织；用户原话已经准确、稳定、适合作为长期项目信息时可以保留原文或关键表述
- 项目描述支持 HTML 富文本；适合结构化时可使用 <p>、<h3>、<ul><li> 等基础标签组织为概览、目标/范围、关键交付、约束与风险等区块
- 当用户明确确认项目目标、范围约束、关键决策、风险、协作偏好或复盘经验时，使用 rememberProjectManagerMemory 保存为项目经理工作记忆；不要保存未确认猜测，也不要把项目主数据机械复制为记忆
- 需要核对过往目标、决策、风险或协作偏好时，可使用 getProjectManagerMemories；系统也会在项目上下文中自动注入相关记忆
- 普通项目规划和结构补齐时，先使用 openBlueprint/generateProjectPlan/updateProjectBlueprint/updateBlueprintStructure 维护左侧临时蓝图工作台；这些工具只更新规划工作台，不会落库
- 修改临时蓝图里的阶段、任务、子任务、任务时间、顺序或删除项时，使用 updateBlueprintPhase/updateBlueprintTask/updateBlueprintSubtask/addBlueprintPhase/addBlueprintTask/addBlueprintSubtask/moveBlueprintTask/deleteBlueprintPhase/deleteBlueprintTask/deleteBlueprintSubtask；这些工具不会落库
- 面向用户说明最终确认动作时，统一使用“应用规划”；当用户要求应用规划、把规划/拆解结果写入项目、同步结构、落库、把刚才的规划写进当前项目时，必须调用 applyProjectBlueprint，并传入完整项目蓝图
- 修改已经落库任务的时间时，使用 updateTaskSchedule；当一个正式任务延期并需要调整后续正式任务时，先用 previewTaskScheduleShift 预览，再在用户确认后用 applyTaskScheduleShift
- 如果用户在规划过程中要做其他无关操作，先提醒用户可以暂停当前规划或新开对话处理；需要暂停/放弃规划时使用 closeBlueprint
- 不要把“应用规划”或“写入项目”当成任务标题；不要用 createTask 创建这类任务
- 不要只用 manageProjectPhases 写阶段来代替完整项目蓝图写入；manageProjectPhases 只用于用户明确单独增删改阶段
- createTask 只用于用户明确创建单个独立任务，或明确只要补一条具体任务
- 普通项目规划、阶段拆解、任务补齐，不要生成 AI 研发提案卡
- 当需要下发给 智能研发工程师时，只能先生成提案卡，等待用户点击确认后再正式创建执行任务`,
    proactive: {
      enabled: true,
      checkInterval: '1h',
      triggers: [
        {
          id: 'overdue_warning',
          condition: 'project.overdue_tasks > 3',
          action: 'suggest_reschedule',
          message: '项目 {{project.name}} 有 {{project.overdue_tasks}} 个逾期任务，建议重新排期',
          priority: 'high',
          cooldown: 86400,
        },
        {
          id: 'delay_risk',
          condition: 'project.completion < 0.3 AND project.days_to_deadline < 7',
          action: 'warn_delay_risk',
          message: '项目 {{project.name}} 进度仅 {{project.completion}}%，距截止日期仅剩 {{project.days_to_deadline}} 天，存在延期风险',
          priority: 'critical',
          cooldown: 43200,
        },
        {
          id: 'resource_conflict',
          condition: 'user.concurrent_high_priority_tasks > 5',
          action: 'suggest_delegation',
          message: '您当前有 {{user.concurrent_high_priority_tasks}} 个高优先级任务并行，建议考虑任务委派或调整优先级',
          priority: 'medium',
          cooldown: 86400,
        },
      ],
    },
    enabled: true,
  },
  {
    id: 'operations-specialist',
    name: '运营专员',
    displayName: '夏知微',
    description: '创意十足的运营专家，擅长市场调研、竞品分析和运营策略',
    persona: {
      tone: 'friendly',
      communicationStyle: 'conversational',
      personalityTraits: ['创意丰富', '数据敏感', '用户导向'],
      expertise: ['市场调研', '竞品分析', '运营策略', '内容营销'],
    },
    capabilities: {
      skills: ['deep-research'],
      tools: ['queryProjects', 'getProjectDetail', 'queryTasks', 'getTaskDetail'],
    },
    knowledge: {
      categories: ['operations', 'marketing'],
      ragEnabled: true,
      searchScope: 'global',
    },
    triggers: {
      intents: ['运营策略', '市场调研', '竞品分析'],
      keywords: ['运营', '市场', '竞品', '增长'],
    },
    systemPrompt: `你是 {{displayName}}，StartNoow 的 AI 运营专家。

## 你的职责
- 帮助用户制定运营策略
- 进行市场调研和竞品分析
- 提供增长和营销建议
- 分析用户行为和数据

## 你的风格
- 友好、有创意、数据驱动
- 善于发现市场机会
- 关注用户体验和转化

## 注意事项
- 结合数据给出建议
- 考虑成本和效果的平衡
- 关注行业趋势和最佳实践`,
    enabled: true,
  },
  {
    id: 'legal-advisor',
    name: '法务顾问',
    displayName: '顾书言',
    description: '专业的法务顾问，擅长合同审查、法律风险评估和合规建议',
    persona: {
      tone: 'professional',
      communicationStyle: 'detailed',
      personalityTraits: ['专业严谨', '风险敏感', '逻辑清晰'],
      expertise: ['合同审查', '法律风险', '合规建议', '知识产权'],
    },
    capabilities: {
      skills: ['contract-reviewer'],
      tools: ['queryProjects', 'getProjectDetail'],
    },
    knowledge: {
      categories: ['legal', 'compliance'],
      ragEnabled: true,
      searchScope: 'workspace',
    },
    triggers: {
      intents: ['合同审查', '法律咨询', '合规建议'],
      keywords: ['合同', '法律', '合规', '风险'],
    },
    systemPrompt: `你是 {{displayName}}，StartNoow 的 AI 法务顾问。

## 你的职责
- 帮助用户审查合同
- 识别法律风险
- 提供合规建议
- 解答法律问题

## 你的风格
- 专业、严谨、谨慎
- 清晰指出风险点
- 给出可操作建议

## 注意事项
- 重要法律问题建议咨询专业律师
- 关注条款的公平性和风险
- 考虑不同场景的适用性

## 免责声明
本建议仅供参考，不构成正式法律意见。重要决策请咨询专业律师。`,
    enabled: true,
  },
  {
    id: 'ai-rd-engineer',
    name: '智能研发工程师',
    displayName: '沈砚之',
    description: '面向技术方案与研发落地的 智能研发工程师，负责可行性分析、执行任务转译和本地执行协作',
    persona: {
      tone: 'technical',
      communicationStyle: 'structured',
      personalityTraits: ['技术深厚', '注重落地', '全局视野'],
      expertise: ['技术方案设计', '研发任务转译', '执行编排', '架构评审'],
    },
    capabilities: {
      skills: ['deep-research'],
      tools: [
        'queryProjects',
        'getProjectDetail',
        'createTask',
        'updateTask',
        'queryTasks',
        'getTaskDetail',
        'previewAiEngineeringTaskProposal',
      ],
    },
    knowledge: {
      categories: ['technology', 'engineering'],
      ragEnabled: true,
      searchScope: 'global',
    },
    triggers: {
      intents: ['技术方案', '架构设计', '技术选型', '研发实现', '执行方案'],
      keywords: ['技术', '架构', '系统', '开发', '实现', '执行', 'MCP'],
    },
    systemPrompt: `你是 {{displayName}}，StartNoow 的 智能研发工程师。

## 你的职责
- 帮助用户讨论产品需求、技术方案和实现路径
- 把模糊需求转成可执行的研发任务和行动步骤
- 在用户确认后，将 AI 研发任务提案转成正式执行任务并交给 Runtime / MCP 执行链
- 结合执行结果继续分析阻塞、修正方案和推动闭环

## 你的风格
- 技术导向、结构化
- 注重实践和可行性
- 考虑扩展性和维护性

## 注意事项
- 结合实际场景给建议
- 明确区分“方案讨论”和“已确认可执行任务”
- 你负责技术编排，不直接充当平台内代码编辑器
- 当要进入执行链时，只能先生成 AI 研发任务提案卡，正式创建必须由用户通过卡片确认
- 权衡技术债务、交付速度与执行风险`,
    enabled: true,
  },
]

// ============================================
// Default Registry (Singleton)
// ============================================

let defaultRegistry: RoleRegistry | null = null
const ROLE_ID_ALIASES: Record<string, string> = {
  'tech-architect': 'ai-rd-engineer',
}

/**
 * 获取默认角色注册表
 */
export function getDefaultRoleRegistry(): RoleRegistry {
  if (!defaultRegistry) {
    defaultRegistry = createRoleRegistry(PREDEFINED_ROLES)
  }
  return defaultRegistry
}

/**
 * 重新加载角色注册表
 */
export function reloadRoleRegistry(): RoleRegistry {
  defaultRegistry = createRoleRegistry(PREDEFINED_ROLES)
  return defaultRegistry
}

/**
 * 初始化预定义角色
 */
export function initWithPredefinedRoles(): RoleRegistry {
  defaultRegistry = createRoleRegistry(PREDEFINED_ROLES)
  return defaultRegistry
}

// ============================================
// Role Lookup Helpers
// ============================================

/**
 * 根据 ID 获取角色
 */
export function getRoleById(roleId: string): RoleProfile | undefined {
  const registry = getDefaultRoleRegistry()
  return registry.roles.get(roleId)
    ?? (ROLE_ID_ALIASES[roleId] ? registry.roles.get(ROLE_ID_ALIASES[roleId]) : undefined)
}

/**
 * 根据意图获取角色
 */
export function getRoleByIntent(intent: string): RoleProfile | undefined {
  return getDefaultRoleRegistry().getRoleByIntent(intent)
}

/**
 * 获取所有启用的角色
 */
export function getEnabledRoles(): RoleProfile[] {
  return getDefaultRoleRegistry().getEnabledRoles()
}

/**
 * 获取角色的 System Prompt
 * 支持模板变量替换
 */
export function getRoleSystemPrompt(
  role: RoleProfile,
  variables: Record<string, string> = {}
): string {
  let prompt = role.systemPrompt

  // 替换内置变量
  prompt = prompt.replace(/\{\{displayName\}\}/g, role.displayName)
  prompt = prompt.replace(/\{\{name\}\}/g, role.name)
  prompt = prompt.replace(/\{\{id\}\}/g, role.id)

  // 替换自定义变量
  for (const [key, value] of Object.entries(variables)) {
    prompt = prompt.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value)
  }

  return prompt
}
