/**
 * Main Agent
 * 主智能体 - 负责协调原子工具执行、技能路由和 Sub-Agent 委派
 *
 * 职责:
 * 1. 原子工具执行 (Atomic Tool Execution)
 * 2. 技能路由 (Skill Routing)
 * 3. Sub-Agent 委派 (Sub-Agent Delegation)
 * 4. 响应生成 (Response Generation)
 */

import { generateText, type ModelMessage } from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  AgentConfig,
  AgentResponse,
  AgentMessage,
  ToolCall,
  ToolResult as AgentToolResult,
} from './types'
import { BaseAgent } from './base-agent'
import { getSubAgentManager, SubAgentManager } from './sub-agent-manager'
import { ContextBundle, ExecutionPlan, ClassificationResult } from '../router/types'
import { RoleProfile } from '../roles/types'
import { ToolDefinition, ToolExecutionContext, ToolResult } from '../tools/types'
import { adaptToolDefinitions } from '../tools/tool-adapter'
import { ReActExecutor, createReActExecutor, ExecutorConfig } from '../executor'
import { PlannerAgent, getPlannerAgent, PlannerContext } from '../planner'

// ============================================
// Types
// ============================================

/**
 * Main Agent 配置
 */
export interface MainAgentConfig extends AgentConfig {
  /** 可用的原子工具 */
  atomicTools: ToolDefinition[]
  /** 可用的技能 ID */
  availableSkills: string[]
  /** Sub-Agent 管理器 */
  subAgentManager?: SubAgentManager
  /** ReAct Executor 配置 */
  reactConfig?: Partial<ExecutorConfig>
}

/**
 * 执行选项
 */
export interface ExecuteOptions {
  /** 执行计划 */
  plan?: ExecutionPlan
  /** 分类结果 */
  classification?: ClassificationResult
  /** 是否流式输出 */
  stream?: boolean
  /** 最大轮数 */
  maxTurns?: number
}

/**
 * 执行结果
 */
export interface ExecuteResult {
  /** 响应内容 */
  content: string
  /** 工具调用记录 */
  toolCalls: Array<{
    name: string
    arguments: Record<string, unknown>
    result: ToolResult
  }>
  /** 是否委派给 Sub-Agent */
  delegatedToSubAgent: boolean
  /** Sub-Agent 信息 */
  subAgent?: {
    roleId: string
    instanceId: string
  }
  /** 是否完成 */
  isComplete: boolean
  /** 元数据 */
  metadata?: Record<string, unknown>
}

// ============================================
// Main Agent Class
// ============================================

/**
 * 主智能体
 */
export class MainAgent extends BaseAgent {
  /** 原子工具 */
  private atomicTools: ToolDefinition[]

  /** 可用技能 */
  private availableSkills: string[]

  /** Sub-Agent 管理器 */
  private subAgentManager: SubAgentManager

  /** 工具执行上下文 */
  private toolContext: ToolExecutionContext | null = null

  /** ReAct 执行器 */
  private reactExecutor: ReActExecutor

  constructor(config: MainAgentConfig) {
    super(config)
    this.atomicTools = config.atomicTools
    this.availableSkills = config.availableSkills
    this.subAgentManager = config.subAgentManager || getSubAgentManager()

    // 初始化 ReAct 执行器
    this.reactExecutor = createReActExecutor(
      config.reactConfig || {
        maxRetries: 3,
        maxTurns: 10,
        reflectionEnabled: true,
        timeout: 30000,
      },
      {
        onStepStart: (step) => console.log(`[ReAct] Starting: ${step.action}`),
        onStepComplete: (step) => console.log(`[ReAct] Completed: ${step.action} - ${step.success ? 'success' : 'failed'}`),
        onReflection: (ref) => console.log(`[ReAct] Reflection: ${ref.decision}`),
        onRetry: (step, count) => console.log(`[ReAct] Retrying ${step.action}: attempt ${count}`),
      }
    )
  }

  // ============================================
  // Abstract Method Implementations
  // ============================================

  /**
   * 生成响应 (实现抽象方法)
   */
  protected async generateResponse(messages: AgentMessage[]): Promise<AgentResponse> {
    // 转换消息格式
    const coreMessages: ModelMessage[] = messages.map(m => ({
      role: m.role as 'system' | 'user' | 'assistant',
      content: m.content,
    }))

    // 转换工具
    const tools = this.toolContext
      ? adaptToolDefinitions(this.atomicTools, this.toolContext)
      : {}

    try {
      const result = await generateText({
        model: this.getModel(),
        messages: coreMessages,
        tools,
      })

      return {
        content: result.text,
        isComplete: true,
      }
    } catch (error) {
      console.error('[MainAgent] generateResponse error:', error)
      return {
        content: '生成响应时出错',
        isComplete: false,
      }
    }
  }

  /**
   * 执行工具调用 (实现抽象方法)
   */
  protected async executeToolCall(toolCall: ToolCall): Promise<AgentToolResult> {
    const tool = this.atomicTools.find(t => t.name === toolCall.name)

    if (!tool) {
      return {
        callId: toolCall.id,
        name: toolCall.name,
        result: null,
        error: `Tool not found: ${toolCall.name}`,
      }
    }

    if (!this.toolContext) {
      return {
        callId: toolCall.id,
        name: toolCall.name,
        result: null,
        error: 'Tool context not set',
      }
    }

    try {
      const result = await tool.execute(toolCall.arguments, this.toolContext)
      return {
        callId: toolCall.id,
        name: toolCall.name,
        result: result.data,
        error: result.success ? undefined : result.error,
      }
    } catch (error) {
      return {
        callId: toolCall.id,
        name: toolCall.name,
        result: null,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  // ============================================
  // Execution Methods
  // ============================================

  /**
   * 执行用户请求
   */
  async execute(
    message: string,
    context: ContextBundle,
    options: ExecuteOptions = {}
  ): Promise<ExecuteResult> {
    const { plan, maxTurns = 5 } = options

    // 设置工具执行上下文
    this.toolContext = {
      userId: context.user.id,
      workspaceId: context.workspace.id,
    }

    // 根据执行计划类型选择执行路径
    if (plan) {
      switch (plan.type) {
        case 'atomic':
          return this.executeAtomic(message, context, plan)

        case 'skill':
          return this.executeSkill(message, context, plan)

        case 'sub_agent':
          return this.delegateToSubAgent(message, context, plan)

        case 'hybrid':
          return this.executeHybrid(message, context, plan)

        case 'complex':
          // 复杂任务：使用 Planner 规划后执行
          return this.executeComplex(message, context, plan)

        case 'chat':
        default:
          return this.executeChat(message, context, maxTurns)
      }
    }

    // 无执行计划，使用默认对话模式
    return this.executeChat(message, context, maxTurns)
  }

  /**
   * 执行原子操作（使用 ReAct Executor）
   */
  private async executeAtomic(
    message: string,
    context: ContextBundle,
    plan: ExecutionPlan
  ): Promise<ExecuteResult> {
    if (!plan.atomicSteps || plan.atomicSteps.length === 0) {
      return {
        content: '没有找到可执行的操作',
        toolCalls: [],
        delegatedToSubAgent: false,
        isComplete: true,
      }
    }

    const toolCalls: ExecuteResult['toolCalls'] = []

    // 创建工具执行函数
    const toolExecutor = async (action: string, params: Record<string, unknown>) => {
      const tool = this.atomicTools.find(t => t.name === action)
      if (!tool) {
        throw new Error(`Tool not found: ${action}`)
      }
      return tool.execute(params, this.toolContext!)
    }

    // 按顺序执行原子步骤，使用 ReAct Executor
    for (const step of plan.atomicSteps.sort((a, b) => a.order - b.order)) {
      const tool = this.atomicTools.find(t => t.name === step.tool)
      if (!tool) {
        console.warn(`[MainAgent] Tool not found: ${step.tool}`)
        continue
      }

      // 使用 ReAct Executor 执行
      const result = await this.reactExecutor.executeAction(
        step.tool,
        step.params,
        context,
        toolExecutor
      )

      // 收集工具调用记录
      for (const execStep of result.steps) {
        if (execStep.type === 'tool' && execStep.status === 'completed') {
          const toolResult = execStep.output as ToolResult
          toolCalls.push({
            name: execStep.action,
            arguments: execStep.input as Record<string, unknown>,
            result: toolResult,
          })
        }
      }

      if (!result.success) {
        // 检查是否需要用户输入
        if (result.needsUserInput) {
          return {
            content: result.userInputPrompt || '需要更多信息',
            toolCalls,
            delegatedToSubAgent: false,
            isComplete: false,
            metadata: {
              needsUserInput: true,
              reflections: result.reflections,
            },
          }
        }

        // 执行失败
        return {
          content: result.error || '操作执行失败',
          toolCalls,
          delegatedToSubAgent: false,
          isComplete: false,
          metadata: {
            error: result.error,
            reflections: result.reflections,
            retryCount: result.retryCount,
          },
        }
      }
    }

    // 所有步骤执行成功
    const lastResult = toolCalls[toolCalls.length - 1]?.result
    return {
      content: lastResult?.message || '操作完成',
      toolCalls,
      delegatedToSubAgent: false,
      isComplete: true,
      metadata: { data: lastResult?.data },
    }
  }

  /**
   * 执行技能
   */
  private async executeSkill(
    _message: string,
    _context: ContextBundle,
    plan: ExecutionPlan
  ): Promise<ExecuteResult> {
    if (!plan.skill) {
      return {
        content: '未指定技能',
        toolCalls: [],
        delegatedToSubAgent: false,
        isComplete: false,
      }
    }

    // TODO: 实现技能执行逻辑
    // 目前返回占位响应
    return {
      content: `正在执行技能: ${plan.skill.id}`,
      toolCalls: [],
      delegatedToSubAgent: false,
      isComplete: false,
      metadata: {
        skillId: plan.skill.id,
        skillMode: plan.skill.mode,
      },
    }
  }

  /**
   * 委派给 Sub-Agent
   */
  private async delegateToSubAgent(
    message: string,
    context: ContextBundle,
    plan: ExecutionPlan
  ): Promise<ExecuteResult> {
    if (!plan.subAgent) {
      return {
        content: '未指定专家角色',
        toolCalls: [],
        delegatedToSubAgent: false,
        isComplete: false,
      }
    }

    const { roleId, initialPrompt } = plan.subAgent

    try {
      // 创建 Sub-Agent 实例
      const instance = await this.subAgentManager.createAgent({
        roleId,
        context,
        initialMessage: initialPrompt || message,
      })

      // 发送消息并获取响应
      const response = await this.subAgentManager.sendMessage(instance.id, message)

      return {
        content: response.content,
        toolCalls: [],
        delegatedToSubAgent: true,
        subAgent: {
          roleId,
          instanceId: instance.id,
        },
        isComplete: response.isComplete,
        metadata: {
          role: instance.role.displayName,
        },
      }
    } catch (error) {
      console.error(`[MainAgent] Sub-Agent delegation error:`, error)
      return {
        content: '专家角色启动失败',
        toolCalls: [],
        delegatedToSubAgent: false,
        isComplete: false,
        metadata: { error: error instanceof Error ? error.message : String(error) },
      }
    }
  }

  /**
   * 执行混合模式
   */
  private async executeHybrid(
    message: string,
    context: ContextBundle,
    plan: ExecutionPlan
  ): Promise<ExecuteResult> {
    const toolCalls: ExecuteResult['toolCalls'] = []

    // 先执行原子步骤
    if (plan.atomicSteps && plan.atomicSteps.length > 0) {
      const atomicResult = await this.executeAtomic(message, context, plan)
      toolCalls.push(...atomicResult.toolCalls)

      if (!atomicResult.isComplete) {
        return atomicResult
      }
    }

    // 然后执行技能或委派
    if (plan.skill) {
      return this.executeSkill(message, context, plan)
    }

    if (plan.subAgent) {
      return this.delegateToSubAgent(message, context, plan)
    }

    return {
      content: '混合操作完成',
      toolCalls,
      delegatedToSubAgent: false,
      isComplete: true,
    }
  }

  /**
   * 执行复杂任务（使用 Planner 规划）
   */
  private async executeComplex(
    message: string,
    context: ContextBundle,
    _plan: ExecutionPlan
  ): Promise<ExecuteResult> {
    const toolCalls: ExecuteResult['toolCalls'] = []

    try {
      // 1. 使用 Planner 生成执行计划
      const planner = getPlannerAgent()
      const plannerContext: PlannerContext = {
        userId: context.user.id,
        workspaceId: context.workspace.id,
        currentProject: context.page.activeEntity?.type === 'project'
          ? { id: context.page.activeEntity.id, name: context.page.activeEntity.data?.name as string || '' }
          : undefined,
        availableSkills: this.availableSkills.map(id => ({
          id,
          name: id,
          description: '',
        })),
        availableTools: this.atomicTools.map(t => t.name),
        conversationSummary: context.conversationSummary,
      }

      const planResult = await planner.createPlan({
        goal: message,
        context: plannerContext,
      })

      if (!planResult.success || !planResult.plan) {
        return {
          content: planResult.error || '无法生成执行计划',
          toolCalls: [],
          delegatedToSubAgent: false,
          isComplete: false,
          metadata: { planningError: true },
        }
      }

      // 2. 如果需要用户确认
      if (planResult.needsConfirmation) {
        return {
          content: planResult.confirmationMessage || '是否执行此计划？',
          toolCalls: [],
          delegatedToSubAgent: false,
          isComplete: false,
          metadata: {
            needsConfirmation: true,
            plan: planResult.plan,
          },
        }
      }

      // 3. 创建工具执行函数
      const toolExecutor = async (action: string, params: Record<string, unknown>) => {
        const tool = this.atomicTools.find(t => t.name === action)
        if (!tool) {
          throw new Error(`Tool not found: ${action}`)
        }
        return tool.execute(params, this.toolContext!)
      }

      // 4. 使用 ReAct Executor 执行计划步骤
      for (const step of planResult.plan.steps) {
        const result = await this.reactExecutor.executeAction(
          step.target,
          step.params,
          context,
          toolExecutor
        )

        // 收集工具调用记录
        for (const execStep of result.steps) {
          if (execStep.type === 'tool' && execStep.status === 'completed') {
            const toolResult = execStep.output as ToolResult
            toolCalls.push({
              name: execStep.action,
              arguments: execStep.input as Record<string, unknown>,
              result: toolResult,
            })
          }
        }

        step.status = result.success ? 'completed' : 'failed'
        step.result = result.output

        if (!result.success) {
          return {
            content: result.error || `步骤 "${step.description}" 执行失败`,
            toolCalls,
            delegatedToSubAgent: false,
            isComplete: false,
            metadata: {
              failedStep: step,
              plan: planResult.plan,
            },
          }
        }
      }

      // 5. 所有步骤执行成功
      return {
        content: `已完成目标: ${planResult.plan.goal}`,
        toolCalls,
        delegatedToSubAgent: false,
        isComplete: true,
        metadata: {
          plan: planResult.plan,
          stepsCompleted: planResult.plan.steps.length,
        },
      }
    } catch (error) {
      console.error('[MainAgent] Complex execution error:', error)
      return {
        content: '复杂任务执行出错',
        toolCalls,
        delegatedToSubAgent: false,
        isComplete: false,
        metadata: { error: error instanceof Error ? error.message : String(error) },
      }
    }
  }

  /**
   * 执行对话模式
   */
  private async executeChat(
    message: string,
    _context: ContextBundle,
    _maxTurns: number
  ): Promise<ExecuteResult> {
    // 构建消息
    const messages: ModelMessage[] = [
      { role: 'system', content: this.config.systemPrompt },
      { role: 'user', content: message },
    ]

    // 转换工具
    const tools = adaptToolDefinitions(this.atomicTools, this.toolContext!)

    const toolCalls: ExecuteResult['toolCalls'] = []

    try {
      // 使用 generateText 进行对话
      const result = await generateText({
        model: this.getModel(),
        messages,
        tools,
      })

      // 收集工具调用
      if (result.steps) {
        for (const step of result.steps) {
          if (step.toolCalls) {
            for (const tc of step.toolCalls) {
              const toolResult = step.toolResults?.find(
                (r: { toolCallId: string }) => r.toolCallId === tc.toolCallId
              )
              toolCalls.push({
                name: tc.toolName,
                arguments: (tc as { args?: Record<string, unknown> }).args || {},
                result: {
                  success: true,
                  message: 'Tool executed',
                  data: toolResult ? (toolResult as { result?: unknown }).result : undefined,
                },
              })
            }
          }
        }
      }

      return {
        content: result.text,
        toolCalls,
        delegatedToSubAgent: false,
        isComplete: true,
      }
    } catch (error) {
      console.error(`[MainAgent] Chat execution error:`, error)
      return {
        content: '对话处理出错',
        toolCalls,
        delegatedToSubAgent: false,
        isComplete: false,
        metadata: { error: error instanceof Error ? error.message : String(error) },
      }
    }
  }

  // ============================================
  // Model Configuration
  // ============================================

  /**
   * 获取模型实例
   */
  private getModel() {
    const { provider, modelId } = this.config.model

    switch (provider) {
      case 'deepseek': {
        const deepseek = createOpenAICompatible({
          baseURL: 'https://api.deepseek.com',
          apiKey: process.env.DEEPSEEK_API_KEY || '',
          name: 'deepseek',
        })
        return deepseek(modelId)
      }

      case 'qwen': {
        const qwen = createOpenAICompatible({
          baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          apiKey: process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || '',
          name: 'qwen',
        })
        return qwen(modelId)
      }

      case 'doubao': {
        const doubao = createOpenAICompatible({
          baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
          apiKey: process.env.DOUBAO_API_KEY || '',
          name: 'doubao',
        })
        return doubao(modelId)
      }

      default: {
        // 默认使用 DeepSeek
        const defaultProvider = createOpenAICompatible({
          baseURL: 'https://api.deepseek.com',
          apiKey: process.env.DEEPSEEK_API_KEY || '',
          name: 'deepseek',
        })
        return defaultProvider('deepseek-chat')
      }
    }
  }

  // ============================================
  // Tool Management
  // ============================================

  /**
   * 获取可用工具列表
   */
  getAvailableTools(): string[] {
    return this.atomicTools.map(t => t.name)
  }

  /**
   * 添加工具
   */
  addTool(tool: ToolDefinition): void {
    if (!this.atomicTools.find(t => t.name === tool.name)) {
      this.atomicTools.push(tool)
    }
  }

  /**
   * 移除工具
   */
  removeTool(toolName: string): boolean {
    const index = this.atomicTools.findIndex(t => t.name === toolName)
    if (index > -1) {
      this.atomicTools.splice(index, 1)
      return true
    }
    return false
  }

  // ============================================
  // Sub-Agent Management
  // ============================================

  /**
   * 获取推荐的专家角色
   */
  recommendRole(message: string): RoleProfile | undefined {
    return this.subAgentManager.recommendRole(message)
  }

  /**
   * 获取所有可用角色
   */
  getAvailableRoles(): RoleProfile[] {
    return this.subAgentManager.getAvailableRoles()
  }
}

// ============================================
// Factory Functions
// ============================================

/**
 * 创建 Main Agent
 */
export function createMainAgent(options: {
  atomicTools: ToolDefinition[]
  availableSkills?: string[]
  systemPrompt?: string
  model?: {
    provider: string
    modelId: string
    temperature?: number
  }
}): MainAgent {
  const config: MainAgentConfig = {
    id: 'main-agent',
    name: '主智能体',
    description: '负责协调原子工具执行、技能路由和 Sub-Agent 委派',
    model: {
      provider: options.model?.provider || 'deepseek',
      modelId: options.model?.modelId || 'deepseek-chat',
      temperature: options.model?.temperature || 0.7,
    },
    systemPrompt: options.systemPrompt || DEFAULT_MAIN_AGENT_PROMPT,
    tools: options.atomicTools.map(t => t.name),
    maxTurns: 10,
    atomicTools: options.atomicTools,
    availableSkills: options.availableSkills || [],
  }

  return new MainAgent(config)
}

// ============================================
// Default Prompt
// ============================================

const DEFAULT_MAIN_AGENT_PROMPT = `你是用户的智能助手，负责理解用户意图并执行相应操作。

## 你的能力
1. 执行原子操作（创建任务、项目、文档等）
2. 调用专业技能（项目规划、深度研究等）
3. 委派给专家角色（项目经理、运营专员等）

## 执行原则
- 简单操作直接执行，不要过度复杂化
- 复杂任务可以分步骤执行
- 不确定时询问用户确认
- 保持响应简洁明了

## 注意事项
- 创建任务时注意区分个人任务和项目任务
- 执行操作前确保有足够的信息
- 出错时给出清晰的错误说明`
