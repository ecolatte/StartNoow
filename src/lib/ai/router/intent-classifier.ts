/**
 * Intent Classifier
 * 意图分类器 - 混合方案 (规则 + LLM)
 */

import { generateText } from 'ai'
import {
  createModelInstance,
  CONFIDENCE_THRESHOLDS,
  RULE_MATCH_THRESHOLD,
  getModel,
  getModelInfo,
  getModelExecutionProfile,
  resolveModelForRole,
} from '../config'
import { withJsonOutputProfile } from '../json-output'
import { logUsageFromSDK } from '../usage-logger'
import {
  ClassificationResult,
  ClassificationResultSchema,
  ContextBundle,
  IntentL1,
  IntentL2,
} from './types'

// ============================================
// Rule-based Pattern Matching
// ============================================

/** 规则匹配阈值 - 高于此值直接使用规则结果 */
// const RULE_MATCH_THRESHOLD = 0.85 // Moved to config

/**
 * 规则匹配模式
 */
interface RulePattern {
  l1: IntentL1
  l2: IntentL2
  patterns: RegExp[]
  confidence: number
  suggestedTools?: string[]
}

/**
 * 高置信度规则库
 */
const RULE_PATTERNS: RulePattern[] = [
  // ============ atomic_action ============
  // 编号快速查询/查看
  {
    l1: 'atomic_action',
    l2: 'query_data',
    patterns: [
      /^[tT][\s\-_]?(\d+)$/,      // t62, T-62
      /^task[\s\-_]?(\d+)$/i,     // task-62
    ],
    confidence: 0.99,
    suggestedTools: ['getTaskDetail'],
  },
  {
    l1: 'atomic_action',
    l2: 'query_data',
    patterns: [
      /^[pP][\s\-_]?(\d+)$/,      // p12, P-12
      /^project[\s\-_]?(\d+)$/i,  // project-12
    ],
    confidence: 0.99,
    suggestedTools: ['getProjectDetail'],
  },
  {
    l1: 'atomic_action',
    l2: 'query_data',
    patterns: [
      /^[dD][\s\-_]?(\d+)$/,      // d3, D-3
      /^doc[\s\-_]?(\d+)$/i,      // doc-3
      /^document[\s\-_]?(\d+)$/i, // document-3
    ],
    confidence: 0.99,
    suggestedTools: ['getDocumentDetail'],
  },
  // 撤销
  {
    l1: 'atomic_action',
    l2: 'undo_action',
    patterns: [
      /^(撤销|撤回)(上一步|一步|一下|刚刚|刚才|最后一次|上一条)?$/,
      /(撤销|撤回).*(上一步|刚刚|刚才|最后一次|上一条|这个操作)/,
      /(撤销|撤回).*(操作|operation).*(id|编号|记录)?/i,
      /(撤销|撤回).*(第[一二三四五六七八九十两零\d]+条)/,
      /(撤销|撤回).*(列表|历史|记录|哪些|哪条)/,
      /可撤销.*(操作|列表|记录|历史)/,
      /^undo$/,
      /^undo( last)?$/i,
      /^undo (history|list)$/i,
      /^rollback( last)?$/i,
      /^rollback (history|list)$/i,
    ],
    confidence: 0.97,
    suggestedTools: ['undoLastOperation', 'listUndoableOperations'],
  },

  // 更新/修改（包含里程碑创建，需要优先匹配）
  {
    l1: 'atomic_action',
    l2: 'update_entity',
    patterns: [
      // 里程碑/阶段创建（优先匹配，避免被 create_task/create_project 误判）
      /创建.*(里程碑|阶段)/,
      /新建.*(里程碑|阶段)/,
      /新增.*(里程碑|阶段)/,
      /增加.*(里程碑|阶段)/,
      /添加.*(里程碑|阶段)/,
      /加.*(里程碑|阶段)/,
      /建.*(里程碑|阶段)/,
      /设置.*(里程碑|阶段)/,
      /定义.*(里程碑|阶段)/,
      /(给|为).*(项目)?.*(里程碑|阶段)/,
      // 里程碑名称 + 里程碑/阶段（如"市场调研里程碑"）
      /.*(里程碑|阶段)$/,

      // 里程碑/阶段修改、删除、重排序
      /修改.*(里程碑|阶段)/,
      /更新.*(里程碑|阶段)/,
      /删除.*(里程碑|阶段)/,
      /调整.*阶段/,
      /重排.*(里程碑|阶段)/,

      // 任务/项目更新
      /修改(一下)?(这个|那个)?(任务|项目|文档)/,
      /更新(一下)?(这个|那个)?(任务|项目|文档)/,
      /改(一下)?(任务|项目)(的)?(名称|标题|描述|状态|优先级)/,
      /把(这个|那个)?(任务|项目)(改成|设为|标记为)/,
      /(任务|项目)(状态)?(改为|设为|标记为)/,
      /调整(一下)?(任务|项目)(的)?(优先级|截止日期|时间)/,
      /重命名(这个|那个)?(任务|项目|文档)/,

      // 项目更新/周报相关
      /发布(项目)?更新/,
      /写(项目)?周报/,
      /更新(项目)?进展/,
      /汇报(项目)?进度/,
    ],
    confidence: 0.95,
  },
  // 创建任务
  {
    l1: 'atomic_action',
    l2: 'create_task',
    patterns: [
      /创建(一个)?任务/,
      /新建(一个)?任务/,
      /添加(一个)?任务/,
      /帮我(创建|新建|添加)(一个)?任务/,
      /建个任务/,
      // 提醒类任务
      /提醒我.+/,
      /记得.+/,
      /别忘了.+/,
      /别忘记.+/,
      /.+(提醒|记得|别忘).+/,
      // 时间+动作 模式（如"下午四点开会"）
      /(上午|下午|早上|中午|晚上|傍晚|明天|后天|今天|周[一二三四五六日天]).{0,10}(开会|汇报|演示|面试|约会|聚餐|出发|提交|交付)/,
      /(\d{1,2})[点时].{0,10}(开会|汇报|演示|面试|约会|聚餐|出发|提交|交付)/,
    ],
    confidence: 0.95,
  },
  // 创建项目
  {
    l1: 'atomic_action',
    l2: 'create_project',
    patterns: [
      /创建(一个)?项目/,
      /新建项目/,
      /开一个项目/,
    ],
    confidence: 0.95,
  },
  // 创建文档 - 注：已移至 skill_execution/document_writing
  // 文档创建应触发 doc-assistant skill 进行多轮对话协作
  // {
  //   l1: 'atomic_action',
  //   l2: 'create_document',
  //   patterns: [...],
  //   confidence: 0.95,
  // },
  // 导航
  {
    l1: 'atomic_action',
    l2: 'navigate',
    patterns: [
      /打开(.*)(页面|中心|设置)/,
      /跳转到/,
      /去(.*)(页面|中心)/,
      /进入(.*)(页面|模块)/,
    ],
    confidence: 0.92,
  },
  // 查询数据
  {
    l1: 'atomic_action',
    l2: 'query_data',
    patterns: [
      /查(一下|询|看).*(任务|项目)/,
      /看(一下|看).*(数据|统计)/,
      /显示.*(列表|清单)/,
    ],
    confidence: 0.90,
  },
  // 删除
  {
    l1: 'atomic_action',
    l2: 'delete_entity',
    patterns: [
      /删除(这个|那个)?(任务|项目|文档)/,
      /移除(这个|那个)?(任务|项目)/,
      /^删除\s*$/, // 只说"删除"
      /^删除\s+\S/, // "删除 xxx" 或 "删除 @xxx"
      /删(掉|了)/, // "删掉"、"删了"
    ],
    confidence: 0.92,
  },

  // ============ skill_execution / expert_consultation ============
  // 项目规划统一交由项目经理处理
  {
    l1: 'expert_consultation',
    l2: 'project_management',
    patterns: [
      /规划(一个|这个)?项目/,
      /分解(这个)?目标/,
      /制定(.*)?计划/,
      /帮我规划/,
      /做个(项目)?计划/,
    ],
    confidence: 0.88,
  },
  // 从文档生成项目（doc-parser → project-manager 流程）
  {
    l1: 'skill_execution',
    l2: 'document_to_project',
    patterns: [
      /根据(这篇|这个|当前)?文档(生成|创建|建立)(一个)?项目/,
      /把(这篇|这个)?文档(转成|变成|转换成)(一个)?项目/,
      /从(这篇|这个)?文档(中)?(创建|生成|提取)(一个)?项目/,
      /按照(这篇|这个)?文档(的)?规划(创建|生成)(一个)?项目/,
      /文档(转|变)(成|为)项目/,
      /(这个|这篇)?文档(生成|创建)项目/,
    ],
    confidence: 0.92,
  },
  // 文档写作/创建/编辑/润色 - 统一走 doc-assistant skill
  {
    l1: 'skill_execution',
    l2: 'document_writing',
    patterns: [
      // 创建文档
      /创建(一个)?(新)?文档/,
      /新建文档/,
      /开一个文档/,
      // 写作文档
      /写(一篇|个|份)?(.*?)?文档/,
      /撰写(.*?)?报告/,
      /帮我写(.*)/,
      /起草(.*)/,
      // 编辑文档
      /修改(.*?)?文档/,
      /编辑(.*?)?文档/,
      /更新(.*?)?文档/,
      /改(一下)?(.*?)?内容/,
      // 润色文档
      /润色(.*?)?文档?/,
      /优化(.*?)?文字/,
      /改善(.*?)?表达/,
      /让(.*?)?更专业/,
      // 英文
      /draft(.*)?document/i,
      /write(.*)?spec/i,
      /polish(.*)?text/i,
    ],
    confidence: 0.90,
  },
  // 深度研究
  {
    l1: 'skill_execution',
    l2: 'deep_research',
    patterns: [
      /深入(研究|调研)/,
      /调研(一下|报告)/,
      /研究(一下)?(.+)/,
    ],
    confidence: 0.82,
  },
  // 合同审查
  {
    l1: 'skill_execution',
    l2: 'contract_review',
    patterns: [
      /审(查|核|阅)(一下)?(这个|这份|那个|那份)?合同/,
      /看(一下|看)?(这个|这份)?合同/,
      /合同(.*)?审(查|核|阅)/,
      /帮我(看|审)(一下)?合同/,
      /检查(一下)?(这个|这份)?合同/,
      /(分析|解读)(一下)?(这个|这份)?合同/,
    ],
    confidence: 0.90,
  },

  // ============ expert_consultation ============
  // 项目管理咨询
  {
    l1: 'expert_consultation',
    l2: 'project_management',
    patterns: [
      /聊聊(这个|那个)?项目/,
      /项目(.*)?怎么做/,
      /帮我梳理(一下)?项目/,
      /(项目|进度)(.*)?建议/,
    ],
    confidence: 0.85,
  },
  // 运营策略咨询
  {
    l1: 'expert_consultation',
    l2: 'operations_strategy',
    patterns: [
      /运营(.*)?策略/,
      /市场(.*)?调研/,
      /竞品(.*)?分析/,
      /怎么(做)?运营/,
    ],
    confidence: 0.85,
  },

  // ============ knowledge_query ============
  // 文档搜索
  {
    l1: 'knowledge_query',
    l2: 'document_search',
    patterns: [
      /有没有(关于)?(.+)的文档/,
      /找(一下|找)?(.+)文档/,
      /之前(那个|那篇)(.+)?文档/,
    ],
    confidence: 0.80,
  },
  // 项目搜索
  {
    l1: 'knowledge_query',
    l2: 'project_search',
    patterns: [
      /之前(那个)?项目(叫什么|是什么)/,
      /找(一下)?(.+)项目/,
    ],
    confidence: 0.80,
  },
  // 通用问答
  {
    l1: 'knowledge_query',
    l2: 'general_qa',
    patterns: [
      /什么是(.+)/,
      /(.+)是什么(意思)?/,
      /怎么理解(.+)/,
      /(.+)(怎么|如何)(用|使用|操作)/,
      /为什么(.+)/,
      /(.+)有什么(区别|不同|差异)/,
      /解释(一下)?(.+)/,
      /介绍(一下)?(.+)/,
    ],
    confidence: 0.75,
  },

  // ============ casual_chat ============
  // 问候
  {
    l1: 'casual_chat',
    l2: 'greeting',
    patterns: [
      /^(你好|您好|hi|hello|hey)/i,
      /^(早上好|下午好|晚上好)/,
    ],
    confidence: 0.98,
  },
  // 帮助
  {
    l1: 'casual_chat',
    l2: 'help',
    patterns: [
      /^(帮助|help)/i,
      /你(能|可以)做什么/,
      /怎么用/,
    ],
    confidence: 0.95,
  },
  // 身份询问
  {
    l1: 'casual_chat',
    l2: 'identity',
    patterns: [
      /你是谁/,
      /你是什么/,
      /你叫什么/,
      /介绍(一下)?你自己/,
      /你是.*(AI|人工智能|机器人|助手|助理)/,
      /^who are you/i,
      /^what are you/i,
      /^what's your name/i,
      /你的名字/,
      /你是哪个(AI|模型|助手)/,
      /你是(谁|啥|什么)(呀|啊|呢)?$/,
    ],
    confidence: 0.98,
  },
]

/**
 * 规则匹配器
 */
function matchByRules(message: string): ClassificationResult | null {
  const normalizedMessage = message.trim() // 移除前后空格，保留大小写以匹配正则中的 flag

  for (const rule of RULE_PATTERNS) {
    for (const pattern of rule.patterns) {
      if (pattern.test(normalizedMessage)) {
        return {
          l1: rule.l1,
          l2: rule.l2,
          confidence: rule.confidence,
          suggestedTools: rule.suggestedTools,
          reasoning: `Matched rule pattern: ${pattern.toString()}`,
        }
      }
    }
  }

  return null
}

// ============================================
// Signal Detection (信号检测器)
// ============================================

/**
 * 信号检测结果
 */
interface SignalDetectionResult {
  hasTimeSignal: boolean
  hasPrioritySignal: boolean
  hasPersonSignal: boolean
  hasEntitySignal: boolean
  signals: string[]
  suggestedIntent?: {
    l1: IntentL1
    l2: IntentL2
  }
}

/** 时间信号词 */
const TIME_PATTERNS = [
  // 具体时间点
  /(\d{1,2})[点时]/, // 6点、下午3时
  /(\d{1,2}):(\d{2})/, // 14:30
  /(上午|下午|早上|中午|晚上|傍晚)/,
  // 相对时间
  /(今天|明天|后天|昨天|本周|下周|这周|周[一二三四五六日天])/,
  /(月底|月初|年底|年初|季度末)/,
  // 时间段
  /(\d+)(分钟|小时|天|周|月)(后|内|之内)/,
  // 截止时间
  /(截止|deadline|ddl|到期)/i,
]

/** 优先级信号词 */
const PRIORITY_PATTERNS = [
  /(重要|紧急|urgent|important|asap)/i,
  /(高优先级|低优先级|优先)/,
  /(必须|一定要|务必|尽快)/,
  /(不急|有空再|闲了再)/,
]

/** 人物信号词 */
const PERSON_PATTERNS = [
  /(老板|领导|经理|总监|CEO|CTO|CFO|COO)/i,
  /(同事|客户|合作伙伴|供应商|甲方|乙方)/,
  /(张总|李总|王总|刘总|陈总)/, // 常见称呼
  /(@\w+)/, // @提及
  /(和|与|跟|给|找).{1,4}(开会|沟通|对接|汇报|讨论)/,
]

/** 实体信号词 - 暗示可能是任务/项目相关 */
const ENTITY_PATTERNS = [
  /(任务|项目|会议|事项|待办|todo)/i,
  /(开会|汇报|演示|presentation|review)/i,
  /(提交|交付|发布|上线|部署)/,
  /(需要|要|得|必须).{0,10}(做|完成|处理|搞定)/,
  // 提醒类
  /(提醒|记得|别忘|别忘记)/,
]

/**
 * 信号检测器 - 检测消息中的隐式意图信号
 */
function detectSignals(message: string): SignalDetectionResult {
  const signals: string[] = []

  // 检测时间信号
  const hasTimeSignal = TIME_PATTERNS.some((pattern) => {
    if (pattern.test(message)) {
      const match = message.match(pattern)
      if (match) signals.push(`时间: ${match[0]}`)
      return true
    }
    return false
  })

  // 检测优先级信号
  const hasPrioritySignal = PRIORITY_PATTERNS.some((pattern) => {
    if (pattern.test(message)) {
      const match = message.match(pattern)
      if (match) signals.push(`优先级: ${match[0]}`)
      return true
    }
    return false
  })

  // 检测人物信号
  const hasPersonSignal = PERSON_PATTERNS.some((pattern) => {
    if (pattern.test(message)) {
      const match = message.match(pattern)
      if (match) signals.push(`人物: ${match[0]}`)
      return true
    }
    return false
  })

  // 检测实体信号
  const hasEntitySignal = ENTITY_PATTERNS.some((pattern) => {
    if (pattern.test(message)) {
      const match = message.match(pattern)
      if (match) signals.push(`实体: ${match[0]}`)
      return true
    }
    return false
  })

  // 推断可能的意图
  let suggestedIntent: SignalDetectionResult['suggestedIntent']

  // 如果有时间+人物信号，很可能是创建任务（如会议）
  if (hasTimeSignal && hasPersonSignal) {
    suggestedIntent = { l1: 'atomic_action', l2: 'create_task' }
  }
  // 如果有优先级+实体信号，可能是创建任务
  else if (hasPrioritySignal && hasEntitySignal) {
    suggestedIntent = { l1: 'atomic_action', l2: 'create_task' }
  }
  // 如果有时间+实体信号，可能是创建任务
  else if (hasTimeSignal && hasEntitySignal) {
    suggestedIntent = { l1: 'atomic_action', l2: 'create_task' }
  }

  return {
    hasTimeSignal,
    hasPrioritySignal,
    hasPersonSignal,
    hasEntitySignal,
    signals,
    suggestedIntent,
  }
}

/**
 * 检查是否有足够的信号暗示隐式意图
 */
function hasImplicitIntentSignals(detection: SignalDetectionResult): boolean {
  const signalCount = [
    detection.hasTimeSignal,
    detection.hasPrioritySignal,
    detection.hasPersonSignal,
    detection.hasEntitySignal,
  ].filter(Boolean).length

  // 至少有2个信号才认为有隐式意图
  return signalCount >= 2
}

// ============================================
// LLM-based Classification
// ============================================

/**
 * 分类器 Prompt
 */
const CLASSIFIER_PROMPT = `你是一个意图分类器。分析用户消息，返回JSON格式的分类结果。

## 分类规则

### L1 粗分类 (决定执行路径)
1. **atomic_action**: 简单、明确的单步操作
   - 创建任务/项目
   - 导航到某页面
   - 查询具体数据
   - 删除/修改某个实体

2. **skill_execution**: 需要多步骤、专业流程的任务
   - **从文档生成项目 (document_to_project)** → skill: doc-parser
     - 当用户说"根据文档生成项目"、"把文档转成项目"时触发
     - 解析文档内容，提取项目结构
   - **文档操作 (document_writing)** → skill: doc-assistant
     - 包括：创建文档、写作、编辑、润色
     - 触发多轮对话协作模式
   - 深度研究 (deep_research) → skill: deep_researcher
   - 合同审查 (contract_review) → skill: contract_reviewer

3. **expert_consultation**: 需要深度专业知识和持续对话的咨询
   - 项目管理咨询 / 项目规划 (project_management) → role: project-manager
   - 运营策略咨询 (operations_strategy) → role: operations-specialist
   - 法律咨询 (legal_advisory) → role: legal-advisor
   - 技术咨询 (tech_consulting) → role: ai-rd-engineer

4. **knowledge_query**: 需要检索知识库的问题
   - "之前那个项目叫什么来着"
   - "有没有关于XX的文档"
   - 需要回忆/查找之前的内容

5. **casual_chat**: 闲聊、问候、反馈
   - 打招呼
   - 询问AI能力
   - 一般性对话

### L2 细分类
根据 L1 类型选择合适的 L2:
- atomic_action: create_task, create_project, undo_action, navigate, query_data, update_entity, delete_entity
- skill_execution: document_to_project, document_writing, deep_research, contract_review
- expert_consultation: project_management, operations_strategy, legal_advisory, tech_consulting
- knowledge_query: document_search, project_search, general_qa
- casual_chat: greeting, feedback, help, general

### 重要提示
- 当用户说"规划项目"、"分解目标"、"制定项目计划"时，应分类为 expert_consultation/project_management，由 project-manager 持续接管
- 当用户说"创建文档"、"写文档"、"帮我写..."时，应分类为 skill_execution/document_writing
- 当用户说"根据文档生成项目"、"把文档转成项目"时，应分类为 skill_execution/document_to_project
- 文档创建需要多轮对话来协助用户完成写作，不是简单的原子操作
- 当用户说"撤销上一步"、"撤回刚刚的操作"、"undo last"时，应分类为 atomic_action/undo_action

### 置信度评估
- 0.90-1.00: 非常确定
- 0.70-0.89: 比较确定
- 0.50-0.69: 有些不确定
- 0.00-0.49: 非常不确定

## 上下文信息
{{context}}

## 用户消息
{{message}}

返回JSON格式，包含: l1, l2, confidence, suggestedRole (如果是expert_consultation), suggestedSkill (如果是skill_execution), reasoning`

/**
 * 构建分类 Prompt
 */
function buildClassifierPrompt(
  message: string,
  context: ContextBundle,
  hint?: Partial<ClassificationResult>
): string {
  const contextInfo = [
    `当前页面: ${context.page.path} (${context.page.type})`,
    context.page.activeEntity
      ? `聚焦实体: ${context.page.activeEntity.type} - ${context.page.activeEntity.id}`
      : null,
    context.mentions.length > 0
      ? `@提及: ${context.mentions.map(m => `${m.type}:${m.name}`).join(', ')}`
      : null,
    context.user.role ? `用户角色: ${context.user.role}` : null,
    hint ? `提示: 可能是 ${hint.l1}/${hint.l2}` : null,
  ]
    .filter(Boolean)
    .join('\n')

  return CLASSIFIER_PROMPT
    .replace('{{context}}', contextInfo || '无额外上下文')
    .replace('{{message}}', message)
}

/**
 * LLM 分类器
 */
async function llmClassify(
  message: string,
  context: ContextBundle,
  hint?: Partial<ClassificationResult>
): Promise<ClassificationResult> {
  const prompt = buildClassifierPrompt(message, context, hint)

  try {
    // 使用 Unified Config 创建模型实例
    const model = createModelInstance('router')
    // 获取当前区域堆栈配置
    const regionStack = (process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN') as 'CN' | 'GLOBAL'
    const modelName = resolveModelForRole(regionStack, 'router')
    const modelInfo = getModelInfo(modelName)
    const profile = getModelExecutionProfile(modelName, 'router', { stack: regionStack })
    const requestStartTime = Date.now()

    const result = await generateText({
      model,
      prompt: `${prompt}\n\n仅输出合法 JSON 对象，不要使用 Markdown。`,
      temperature: 0.3,
      providerOptions: withJsonOutputProfile(profile),
    })

    // 记录 Token 使用
    if (result.usage && context.user?.id && modelInfo) {
      logUsageFromSDK(result.usage, {
        userId: context.user.id,
        workspaceId: context.workspace?.id,
        model: modelName,
        provider: modelInfo.provider,
        latency: Date.now() - requestStartTime,
        source: 'router',
      }).catch(err => console.error('[IntentClassifier] Failed to log usage:', err))
    }

    return ClassificationResultSchema.parse(JSON.parse(result.text)) as ClassificationResult
  } catch (error) {
    console.error('[IntentClassifier] LLM classification failed:', error)

    // Fallback: 返回 casual_chat
    return {
      l1: 'casual_chat',
      l2: 'general',
      confidence: 0.3,
      reasoning: 'LLM classification failed, fallback to casual_chat',
    }
  }
}

// ============================================
// Hybrid Classifier
// ============================================

/**
 * 混合意图分类器
 * 1. 先用规则快速匹配高置信度场景
 * 2. 信号检测器检测隐式意图信号
 * 3. 规则无法确定时，使用 LLM 分类（带信号提示）
 */
export async function classifyIntent(
  message: string,
  context: ContextBundle
): Promise<ClassificationResult> {
  // Step 1: 规则快速匹配
  const ruleMatch = matchByRules(message)

  if (ruleMatch && ruleMatch.confidence >= RULE_MATCH_THRESHOLD) {
    return ruleMatch
  }

  // Step 2: 信号检测
  const signalDetection = detectSignals(message)
  const hasImplicitSignals = hasImplicitIntentSignals(signalDetection)

  // Step 3: 构建 hint（综合规则匹配和信号检测）
  let hint: Partial<ClassificationResult> | undefined

  if (ruleMatch) {
    hint = { l1: ruleMatch.l1, l2: ruleMatch.l2 }
  } else if (hasImplicitSignals && signalDetection.suggestedIntent) {
    hint = signalDetection.suggestedIntent
  }

  // Step 4: LLM 深度分类
  const llmResult = await llmClassify(message, context, hint)

  // Step 5: 综合结果
  if (ruleMatch) {
    // 如果规则匹配了但置信度不够高，与 LLM 结果综合
    if (ruleMatch.l1 === llmResult.l1 && ruleMatch.l2 === llmResult.l2) {
      // 相同分类，取更高置信度
      return {
        ...llmResult,
        confidence: Math.max(ruleMatch.confidence, llmResult.confidence),
        reasoning: `Rule and LLM agreed: ${llmResult.reasoning}`,
      }
    }
    // 不同分类，取 LLM 结果但降低置信度
    return {
      ...llmResult,
      confidence: llmResult.confidence * 0.9,
      reasoning: `Rule suggested ${ruleMatch.l1}/${ruleMatch.l2}, LLM chose ${llmResult.l1}/${llmResult.l2}`,
    }
  }

  // 如果有隐式信号且 LLM 同意，提升置信度
  if (
    hasImplicitSignals &&
    signalDetection.suggestedIntent &&
    llmResult.l1 === signalDetection.suggestedIntent.l1 &&
    llmResult.l2 === signalDetection.suggestedIntent.l2
  ) {
    return {
      ...llmResult,
      confidence: Math.min(llmResult.confidence + 0.1, 0.95),
      reasoning: `Signal detection and LLM agreed (signals: ${signalDetection.signals.join(', ')}): ${llmResult.reasoning}`,
    }
  }

  return llmResult
}

/**
 * 快速分类 (仅规则匹配 + 信号检测，不调用 LLM)
 */
export function classifyIntentFast(message: string): ClassificationResult | null {
  // 先尝试规则匹配
  const ruleMatch = matchByRules(message)
  if (ruleMatch) {
    return ruleMatch
  }

  // 尝试信号检测
  const signalDetection = detectSignals(message)
  if (hasImplicitIntentSignals(signalDetection) && signalDetection.suggestedIntent) {
    return {
      l1: signalDetection.suggestedIntent.l1,
      l2: signalDetection.suggestedIntent.l2,
      confidence: 0.6, // 信号检测的置信度较低，需要 LLM 确认
      reasoning: `Signal detection suggested (signals: ${signalDetection.signals.join(', ')})`,
    }
  }

  return null
}

/**
 * 检查是否需要用户确认
 */
export function needsConfirmation(result: ClassificationResult): boolean {
  return result.confidence < CONFIDENCE_THRESHOLDS.MEDIUM
}

/**
 * 检查是否可以直接执行
 */
export function canExecuteDirectly(result: ClassificationResult): boolean {
  return result.confidence >= CONFIDENCE_THRESHOLDS.HIGH
}
