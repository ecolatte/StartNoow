/**
 * Skill Executor
 * 技能执行器 - 执行技能定义的完整业务流程
 */

import { streamText, stepCountIs } from 'ai'
import { createModelInstance, getModelInfo, getModelProviderOptions, resolveModelForRole, type ModelRole } from '../config'
import { getSkillById, getSkillPrompt, type LoadedSkill } from './loader'
import { getAdaptedTools, type ToolExecutionContext } from '../tools'
import { injectRAGContext, augmentPromptWithRAG, type RAGInjectionOptions } from '../rag/context-injector'

// ============================================
// Types
// ============================================

/**
 * 技能执行参数
 */
export interface SkillExecutionParams {
  /** 技能 ID */
  skillId: string
  /** 执行参数 */
  parameters: Record<string, unknown>
  /** 工具执行上下文 */
  context: ToolExecutionContext
  /** 流式回调 */
  onStream?: (chunk: string) => void
  /** 工具调用回调 */
  onToolCall?: (toolName: string, args: Record<string, unknown>) => void
  /** RAG 注入选项（可选） */
  ragOptions?: RAGInjectionOptions
}

/**
 * 技能执行结果
 */
export interface SkillExecutionResult {
  /** 是否成功 */
  success: boolean
  /** 执行模式 */
  mode: 'instruction' | 'agent'
  /** 响应内容 */
  content?: string
  /** 生成的 Artifact */
  artifact?: {
    type: string
    data: unknown
  }
  /** 工具执行结果 */
  toolResults?: Array<{
    tool: string
    result: unknown
  }>
  /** 错误信息 */
  error?: string
  /** RAG 信息（用于调试） */
  ragInfo?: {
    hasContext: boolean
    retrievalTime: number
    resultCount: number
  }
}

// ============================================
// Skill Executor Class
// ============================================

/**
 * 技能执行器
 */
export class SkillExecutor {
  /**
   * 执行技能
   */
  async execute(params: SkillExecutionParams): Promise<SkillExecutionResult> {
    const { skillId, parameters, context, onStream, onToolCall, ragOptions } = params

    console.log('[SkillExecutor] Starting execution for skill:', skillId)

    // 1. 加载技能定义
    const skill = getSkillById(skillId)
    if (!skill) {
      console.error('[SkillExecutor] Skill not found:', skillId)
      return {
        success: false,
        mode: 'instruction',
        error: `Skill not found: ${skillId}`,
      }
    }

    console.log('[SkillExecutor] Skill loaded:', { id: skill.id, mode: skill.metadata.mode })

    // 2. 生成基础 System Prompt
    let systemPrompt = getSkillPrompt(skillId, parameters)
    if (!systemPrompt) {
      console.error('[SkillExecutor] Failed to generate prompt for skill:', skillId)
      return {
        success: false,
        mode: 'instruction',
        error: 'Failed to generate skill prompt',
      }
    }

    console.log('[SkillExecutor] Base system prompt generated, length:', systemPrompt.length)

    // 3. RAG 上下文注入（如果启用）
    let ragInfo: SkillExecutionResult['ragInfo'] | undefined
    if (skill.metadata.knowledge?.autoInject) {
      console.log('[SkillExecutor] RAG auto-inject enabled, retrieving context...')
      try {
        const ragResult = await injectRAGContext(skill, context, ragOptions || {
          userQuery: parameters.initialGoal as string || '',
          projectName: parameters.projectName as string,
          clientName: parameters.clientName as string,
        })

        if (ragResult.hasContext) {
          systemPrompt = augmentPromptWithRAG(systemPrompt, ragResult.contextString)
          console.log('[SkillExecutor] RAG context injected:', {
            resultCount: ragResult.resultCount,
            retrievalTime: ragResult.retrievalTime,
            promptLengthAfter: systemPrompt.length,
          })
        } else {
          console.log('[SkillExecutor] No relevant RAG context found')
        }

        ragInfo = {
          hasContext: ragResult.hasContext,
          retrievalTime: ragResult.retrievalTime,
          resultCount: ragResult.resultCount,
        }
      } catch (error) {
        console.error('[SkillExecutor] RAG injection failed:', error)
        // Continue without RAG context
      }
    }

    console.log('[SkillExecutor] Final system prompt length:', systemPrompt.length)
    console.log('[SkillExecutor] System prompt preview:', systemPrompt.substring(0, 300))

    // 3. 根据执行模式处理
    const mode = skill.metadata.mode || 'agent'

    console.log('[SkillExecutor] Executing in mode:', mode)

    if (mode === 'instruction') {
      return this.executeInstructionMode(skill, systemPrompt, parameters, context)
    } else {
      return this.executeAgentMode(skill, systemPrompt, parameters, context, onStream, onToolCall)
    }
  }

  /**
   * 指令模式执行
   * 返回结构化指令，由主 Agent 执行
   */
  private async executeInstructionMode(
    skill: LoadedSkill,
    systemPrompt: string,
    parameters: Record<string, unknown>,
    context: ToolExecutionContext
  ): Promise<SkillExecutionResult> {
    try {
      console.log('[SkillExecutor] Instruction mode - creating model instance')
      const modelRole = (skill.metadata.modelRole || 'reasoning') as ModelRole
      const model = createModelInstance(modelRole)
      console.log('[SkillExecutor] Model created successfully')

      const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
      const modelName = resolveModelForRole(stack, modelRole)
      const modelInfo = getModelInfo(modelName)
      const actualApiModelName = modelInfo?.apiModelName || modelName
      const providerOptions = getModelProviderOptions(modelName, modelRole)

      console.log('[SkillExecutor] Model config:', {
        modelRole,
        modelName,
        actualApiModelName,
        providerOptions,
      })

      // 构建用户消息 - 对于包含 fileContent 的参数，直接呈现内容
      let userMessage: string
      if (parameters.fileContent && typeof parameters.fileContent === 'string') {
        // 对于文件解析类任务，直接提供文件内容
        const { fileContent, ...otherParams } = parameters
        const paramsInfo = Object.keys(otherParams).length > 0
          ? `参数信息：${JSON.stringify(otherParams, null, 2)}\n\n`
          : ''
        userMessage = `${paramsInfo}以下是需要分析的文件内容：\n\n${fileContent}`
      } else {
        userMessage = `请根据以下参数执行任务：\n${JSON.stringify(parameters, null, 2)}`
      }

      console.log('[SkillExecutor] Instruction mode - calling streamText, user message length:', userMessage.length)

      const result = await streamText({
        model,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: userMessage,
          },
        ],
        temperature: 0.2,
        providerOptions,
      })

      console.log('[SkillExecutor] Instruction mode - streaming response')

      let content = ''
      let eventCount = 0
      for await (const part of result.fullStream) {
        eventCount++
        if (part.type === 'text-delta') {
          const text = (part as any).text || (part as any).textDelta || ''
          content += text
        } else if (part.type === 'error') {
          console.error('[SkillExecutor] Stream error:', (part as any).error)
        }
        // Log first few events for debugging
        if (eventCount <= 3) {
          console.log('[SkillExecutor] Stream event:', part.type, 'keys:', Object.keys(part))
        }
      }

      console.log('[SkillExecutor] Stream finished, total events:', eventCount)

      console.log('[SkillExecutor] Instruction mode - response received, length:', content.length)
      console.log('[SkillExecutor] Instruction mode - content preview:', content.substring(0, 500))

      // 解析 JSON 输出（如果有）
      let artifact: { type: string; data: unknown } | undefined

      // 尝试多种 JSON 提取模式
      let jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/)
      if (!jsonMatch) {
        // 尝试匹配直接的 JSON 对象
        jsonMatch = content.match(/(\{[\s\S]*\})/)
      }

      console.log('[SkillExecutor] JSON match found:', !!jsonMatch)

      if (jsonMatch) {
        try {
          const jsonStr = jsonMatch[1].trim()
          console.log('[SkillExecutor] Parsing JSON, length:', jsonStr.length, 'preview:', jsonStr.substring(0, 200))
          const data = JSON.parse(jsonStr)
          artifact = {
            type: skill.metadata.artifacts?.[0]?.type || 'json',
            data,
          }
          console.log('[SkillExecutor] JSON parsed successfully, artifact type:', artifact.type)
        } catch (parseError) {
          console.error('[SkillExecutor] JSON parse failed:', parseError)
          // JSON 解析失败，保留原始内容
        }
      }

      // 检查是否有有效内容
      if (!content || content.length === 0) {
        console.error('[SkillExecutor] No content received from AI model')
        return {
          success: false,
          mode: 'instruction',
          error: 'AI 模型未返回任何内容',
        }
      }

      return {
        success: true,
        mode: 'instruction',
        content,
        artifact,
      }
    } catch (error) {
      console.error(`[SkillExecutor] Instruction mode failed for ${skill.id}:`, error)
      return {
        success: false,
        mode: 'instruction',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * Agent 模式执行
   * 启动子 Agent 执行多步任务
   */
  private async executeAgentMode(
    skill: LoadedSkill,
    systemPrompt: string,
    parameters: Record<string, unknown>,
    context: ToolExecutionContext,
    onStream?: (chunk: string) => void,
    onToolCall?: (toolName: string, args: Record<string, unknown>) => void
  ): Promise<SkillExecutionResult> {
    try {
      // 准备工具集
      const skillTools = skill.metadata.tools || []
      const adaptedTools = skillTools.length > 0
        ? getAdaptedTools(skillTools, context)
        : {}

      const modelRole = (skill.metadata.modelRole || 'reasoning') as ModelRole
      const model = createModelInstance(modelRole)

      const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
      const modelName = resolveModelForRole(stack, modelRole)
      const providerOptions = getModelProviderOptions(modelName, modelRole, skillTools.length > 0)

      const toolResults: Array<{ tool: string; result: unknown }> = []

      const result = await streamText({
        model,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: `请执行以下任务：\n${JSON.stringify(parameters, null, 2)}`,
          },
        ],
        tools: adaptedTools,
        toolChoice: 'auto',
        stopWhen: [stepCountIs(10)],
        temperature: 0.2,
        providerOptions,
        onStepFinish: (step) => {
          // 收集工具执行结果
          if (step.toolResults) {
            for (const tr of step.toolResults) {
              toolResults.push({
                tool: tr.toolName,
                result: (tr as any).result,
              })
            }
          }
          // 通知工具调用
          if (step.toolCalls && onToolCall) {
            for (const tc of step.toolCalls) {
              onToolCall(tc.toolName, (tc as any).args ?? {})
            }
          }
        },
      })

      let content = ''
      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          const text = (part as any).text || (part as any).textDelta || ''
          content += text
          onStream?.(text)
        }
      }

      // 检查是否有 Artifact 输出
      let artifact: { type: string; data: unknown } | undefined
      if (skill.metadata.artifacts && skill.metadata.artifacts.length > 0) {
        // 尝试从工具结果中提取 Artifact
        const artifactType = skill.metadata.artifacts[0].type
        const relevantResult = toolResults.find(tr =>
          tr.tool.toLowerCase().includes(artifactType.toLowerCase())
        )
        if (relevantResult) {
          artifact = {
            type: artifactType,
            data: relevantResult.result,
          }
        }
      }

      return {
        success: true,
        mode: 'agent',
        content,
        artifact,
        toolResults,
      }
    } catch (error) {
      console.error(`[SkillExecutor] Agent mode failed for ${skill.id}:`, error)
      return {
        success: false,
        mode: 'agent',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * 获取技能信息
   */
  getSkillInfo(skillId: string): LoadedSkill | null {
    return getSkillById(skillId)
  }

  /**
   * 验证技能参数
   */
  validateParameters(
    skillId: string,
    parameters: Record<string, unknown>
  ): { valid: boolean; errors: string[] } {
    const skill = getSkillById(skillId)
    if (!skill) {
      return { valid: false, errors: [`Skill not found: ${skillId}`] }
    }

    const errors: string[] = []
    const paramDefs = skill.metadata.parameters || {}

    // 检查必填参数
    for (const [key, def] of Object.entries(paramDefs)) {
      if (def.required && (parameters[key] === undefined || parameters[key] === null)) {
        errors.push(`Missing required parameter: ${key}`)
      }
    }

    // 检查参数类型
    for (const [key, value] of Object.entries(parameters)) {
      const def = paramDefs[key]
      if (def) {
        const actualType = Array.isArray(value) ? 'array' : typeof value
        if (def.type !== actualType && value !== undefined && value !== null) {
          errors.push(`Parameter ${key} should be ${def.type}, got ${actualType}`)
        }
      }
    }

    return { valid: errors.length === 0, errors }
  }
}

// ============================================
// Singleton
// ============================================

let executor: SkillExecutor | null = null

/**
 * 获取技能执行器单例
 */
export function getSkillExecutor(): SkillExecutor {
  if (!executor) {
    executor = new SkillExecutor()
  }
  return executor
}

/**
 * 创建新的技能执行器实例
 */
export function createSkillExecutor(): SkillExecutor {
  return new SkillExecutor()
}
