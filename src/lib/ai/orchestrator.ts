/**
 * AI Orchestrator
 * AI 协调器 - 整合 Router、Planner、Executor 的统一入口
 * 
 * 核心功能：
 * 1. 接收用户消息，调用 Intent Classifier 进行意图分类
 * 2. 根据分类结果选择执行路径：
 *    - atomic_action → 直接执行工具
 *    - skill_execution → 加载 Skill 执行
 *    - expert_consultation → 启动 Expert 对话
 *    - knowledge_query → RAG 检索
 *    - casual_chat → 直接对话
 * 3. 对于复杂任务，调用 Planner + Executor 完成
 */

import {
    classifyIntent,
    classifyIntentFast,
    canExecuteDirectly,
    ClassificationResult,
    ContextBundle,
} from './router'
import {
    getPlanExecutionService,
    PlanExecutionService,
    PlanExecutionResult,
    executeAction,
    ExecutionResult,
} from './executor'
import { getSkillById, getSkillPrompt } from './skills/loader'
import { getRoleById, getRoleSystemPrompt } from './roles/loader'

const EXPERT_ROLE_ALIASES: Record<string, string> = {
    'expert-pm': 'project-manager',
}

function normalizeExpertRoleId(roleId: string): string {
    return EXPERT_ROLE_ALIASES[roleId] ?? roleId
}

// ============================================
// Types
// ============================================

/**
 * 协调器配置
 */
export interface OrchestratorConfig {
    /** 是否启用快速分类（跳过 LLM） */
    enableFastClassification?: boolean
    /** 是否启用复杂任务的规划 */
    enablePlanning?: boolean
    /** 是否启用自动重规划 */
    enableReplan?: boolean
    /** 调试模式 */
    debug?: boolean
}

/**
 * 协调器响应类型
 */
export type OrchestratorResponseType =
    | 'tool_result'        // 工具执行结果
    | 'skill_prompt'       // Skill Prompt（需要 LLM 继续处理）
    | 'plan_result'        // 计划执行结果
    | 'expert_context'     // 专家对话上下文
    | 'rag_context'        // RAG 检索结果
    | 'chat'               // 直接对话
    | 'confirmation'       // 需要用户确认
    | 'error'              // 错误

/**
 * 协调器响应
 */
export interface OrchestratorResponse {
    /** 响应类型 */
    type: OrchestratorResponseType
    /** 是否成功 */
    success: boolean
    /** 分类结果 */
    classification: ClassificationResult
    /** 执行结果（如果有） */
    executionResult?: ExecutionResult
    /** 计划执行结果（如果有） */
    planResult?: PlanExecutionResult
    /** Skill Prompt（如果需要 LLM 继续处理） */
    skillPrompt?: string
    /** 专家上下文（如果是专家对话） */
    expertContext?: {
        skillId: string
        systemPrompt: string
        tools: string[]
    }
    /** RAG 上下文（如果是知识查询） */
    ragContext?: {
        query: string
        results: unknown[]
    }
    /** 需要用户确认的消息 */
    confirmationMessage?: string
    /** 预设回复消息（如身份询问等全局响应） */
    presetMessage?: string
    /** 错误信息 */
    error?: string
    /** 调试信息 */
    debug?: {
        classificationTime: number
        executionTime: number
        totalTime: number
    }
}

/**
 * 协调器输入
 */
export interface OrchestratorInput {
    /** 用户消息 */
    message: string
    /** 上下文 */
    context: ContextBundle
    /** 配置覆盖 */
    config?: Partial<OrchestratorConfig>
}

// ============================================
// Default Config
// ============================================

const DEFAULT_CONFIG: OrchestratorConfig = {
    enableFastClassification: true,
    enablePlanning: true,
    enableReplan: true,
    debug: false,
}

// ============================================
// AI Orchestrator Class
// ============================================

export class AIOrchestrator {
    private config: OrchestratorConfig
    private planExecutionService: PlanExecutionService

    constructor(config: Partial<OrchestratorConfig> = {}) {
        this.config = { ...DEFAULT_CONFIG, ...config }
        this.planExecutionService = getPlanExecutionService()
    }

    /**
     * 处理用户消息
     */
    async process(input: OrchestratorInput): Promise<OrchestratorResponse> {
        const startTime = Date.now()
        const mergedConfig = { ...this.config, ...input.config }

        try {
            // 1. 意图分类
            const classificationStart = Date.now()
            let classification: ClassificationResult

            if (mergedConfig.enableFastClassification) {
                // 先尝试快速分类
                const fastResult = classifyIntentFast(input.message)
                if (fastResult && canExecuteDirectly(fastResult)) {
                    classification = fastResult
                } else {
                    // 需要 LLM 深度分类
                    classification = await classifyIntent(input.message, input.context)
                }
            } else {
                classification = await classifyIntent(input.message, input.context)
            }

            const classificationTime = Date.now() - classificationStart

            if (mergedConfig.debug) {
                console.log('[AIOrchestrator] Classification:', classification)
            }

            // 2. 根据分类结果路由
            const executionStart = Date.now()
            let response: OrchestratorResponse

            switch (classification.l1) {
                case 'atomic_action':
                    response = await this.handleAtomicAction(classification, input.context)
                    break

                case 'skill_execution':
                    response = await this.handleSkillExecution(classification, input.context, mergedConfig)
                    break

                case 'expert_consultation':
                    response = await this.handleExpertConsultation(classification, input.context)
                    break

                case 'knowledge_query':
                    response = await this.handleKnowledgeQuery(classification, input.context)
                    break

                case 'casual_chat':
                default:
                    response = await this.handleCasualChat(classification)
                    break
            }

            const executionTime = Date.now() - executionStart
            const totalTime = Date.now() - startTime

            // 添加调试信息
            if (mergedConfig.debug) {
                response.debug = {
                    classificationTime,
                    executionTime,
                    totalTime,
                }
            }

            return response

        } catch (error) {
            console.error('[AIOrchestrator] Processing failed:', error)
            return {
                type: 'error',
                success: false,
                classification: {
                    l1: 'casual_chat',
                    l2: 'general',
                    confidence: 0,
                    reasoning: 'Error during processing',
                },
                error: error instanceof Error ? error.message : String(error),
            }
        }
    }

    /**
     * 处理原子操作
     */
    private async handleAtomicAction(
        classification: ClassificationResult,
        context: ContextBundle
    ): Promise<OrchestratorResponse> {
        // 从分类结果中提取工具和参数
        const tools = classification.suggestedTools || []

        if (tools.length === 0) {
            // 没有明确的工具，返回让 LLM 决定
            return {
                type: 'chat',
                success: true,
                classification,
            }
        }

        // 执行工具
        try {
            const results: unknown[] = []

            for (const toolName of tools) {
                const result = await executeAction(toolName, {}, context)
                results.push(result)

                if (!result.success) {
                    return {
                        type: 'tool_result',
                        success: false,
                        classification,
                        executionResult: result,
                        error: result.error,
                    }
                }
            }

            return {
                type: 'tool_result',
                success: true,
                classification,
                executionResult: results.length === 1
                    ? results[0] as ExecutionResult
                    : { success: true, output: results, steps: [], totalDuration: 0, retryCount: 0, reflections: [] },
            }
        } catch (error) {
            return {
                type: 'error',
                success: false,
                classification,
                error: error instanceof Error ? error.message : String(error),
            }
        }
    }

    /**
     * 处理技能执行
     */
    private async handleSkillExecution(
        classification: ClassificationResult,
        context: ContextBundle,
        config: OrchestratorConfig
    ): Promise<OrchestratorResponse> {
        if (classification.l2 === 'project_planning') {
            return this.handleExpertConsultation(
                {
                    ...classification,
                    l1: 'expert_consultation',
                    l2: 'project_management',
                    suggestedRole: 'project-manager',
                    suggestedSkill: undefined,
                },
                context
            )
        }

        const skillId = classification.suggestedSkill

        if (!skillId) {
            // 没有明确的技能，尝试根据 L2 推断
            const inferredSkillId = this.inferSkillFromL2(classification.l2)
            if (!inferredSkillId) {
                return {
                    type: 'chat',
                    success: true,
                    classification,
                }
            }
            classification.suggestedSkill = inferredSkillId
        }

        // 加载技能
        const skill = getSkillById(classification.suggestedSkill!)
        if (!skill) {
            return {
                type: 'error',
                success: false,
                classification,
                error: `Skill not found: ${classification.suggestedSkill}`,
            }
        }

        const mode = skill.metadata.mode || 'agent'

        // Instruction 模式：返回 Prompt 让 LLM 继续处理
        if (mode === 'instruction') {
            const prompt = getSkillPrompt(skill.id, {
                goal: context.conversationSummary || '',
                user: context.user,
                workspace: context.workspace,
            })

            return {
                type: 'skill_prompt',
                success: true,
                classification,
                skillPrompt: prompt || skill.promptTemplate,
            }
        }

        // Agent 模式：如果启用规划，使用 Planner + Executor
        if (config.enablePlanning) {
            const planResult = await this.planExecutionService.execute({
                goal: `使用技能 ${skill.id} 完成用户请求`,
                context,
                existingPlan: undefined,
            })

            if (planResult.needsConfirmation) {
                return {
                    type: 'confirmation',
                    success: false,
                    classification,
                    planResult,
                    confirmationMessage: planResult.confirmationMessage,
                }
            }

            return {
                type: 'plan_result',
                success: planResult.success,
                classification,
                planResult,
                error: planResult.error,
            }
        }

        // 简单执行技能
        const result = await executeAction(skill.id, {}, context)
        return {
            type: 'tool_result',
            success: result.success,
            classification,
            executionResult: result,
            error: result.error,
        }
    }

    /**
     * 处理专家咨询
     */
    private async handleExpertConsultation(
        classification: ClassificationResult,
        context: ContextBundle
    ): Promise<OrchestratorResponse> {
        const requestedRoleOrSkillId = classification.suggestedRole || classification.suggestedSkill

        if (!requestedRoleOrSkillId) {
            // 尝试推断专家角色
            const inferredExpert = this.inferExpertFromL2(classification.l2)
            if (!inferredExpert) {
                return {
                    type: 'chat',
                    success: true,
                    classification,
                }
            }
            classification.suggestedRole = inferredExpert
        }

        const expertId = classification.suggestedRole || classification.suggestedSkill
        if (expertId) {
            classification.suggestedRole = normalizeExpertRoleId(expertId)
        }

        const roleProfile = classification.suggestedRole
            ? getRoleById(classification.suggestedRole)
            : null

        if (roleProfile) {
            return {
                type: 'expert_context',
                success: true,
                classification,
                expertContext: {
                    skillId: roleProfile.id,
                    systemPrompt: getRoleSystemPrompt(roleProfile, {
                        workspaceName: context.workspace.name,
                    }),
                    tools: roleProfile.capabilities.tools || [],
                },
            }
        }

        // 加载 Expert Skill
        const expertSkill = getSkillById(classification.suggestedRole!)
        if (!expertSkill) {
            return {
                type: 'error',
                success: false,
                classification,
                error: `Expert skill not found: ${classification.suggestedRole}`,
            }
        }

        // 生成专家上下文
        const systemPrompt = getSkillPrompt(expertSkill.id, {
            user: context.user,
            workspace: context.workspace,
            activeProject: context.page.activeEntity?.type === 'project'
                ? context.page.activeEntity.data
                : undefined,
        })

        return {
            type: 'expert_context',
            success: true,
            classification,
            expertContext: {
                skillId: expertSkill.id,
                systemPrompt: systemPrompt || expertSkill.promptTemplate,
                tools: expertSkill.metadata.tools || [],
            },
        }
    }

    /**
     * 处理知识查询
     * 使用 RAG 引擎进行语义检索
     */
    private async handleKnowledgeQuery(
        classification: ClassificationResult,
        context: ContextBundle
    ): Promise<OrchestratorResponse> {
        try {
            // 构建搜索查询
            const searchQuery = context.conversationSummary || ''

            // 如果上下文中已经有 RAG 结果，直接使用
            if (context.ragResults && context.ragResults.chunks.length > 0) {
                return {
                    type: 'rag_context',
                    success: true,
                    classification,
                    ragContext: {
                        query: context.ragResults.searchQuery,
                        results: context.ragResults.chunks,
                    },
                }
            }

            // 否则执行新的 RAG 检索
            const { retrieveContext } = await import('./rag/retriever')

            // 确定检索数量
            const topK = this.getRAGTopK(classification)

            // 执行语义检索
            const chunks = await retrieveContext(searchQuery, { limit: topK })

            if (chunks.length === 0) {
                // 没有找到相关内容
                return {
                    type: 'chat',
                    success: true,
                    classification,
                    ragContext: {
                        query: searchQuery,
                        results: [],
                    },
                }
            }

            return {
                type: 'rag_context',
                success: true,
                classification,
                ragContext: {
                    query: searchQuery,
                    results: chunks,
                },
            }
        } catch (error) {
            console.error('[AIOrchestrator] RAG retrieval failed:', error)
            // RAG 失败时降级为普通对话
            return {
                type: 'chat',
                success: true,
                classification,
                error: `RAG retrieval failed: ${error instanceof Error ? error.message : String(error)}`,
            }
        }
    }

    /**
     * 根据分类结果确定 RAG 检索数量
     */
    private getRAGTopK(classification: ClassificationResult): number {
        switch (classification.l2) {
            case 'document_search':
                return 10 // 文档搜索返回更多结果
            case 'project_search':
                return 5
            case 'general_qa':
            default:
                return 3
        }
    }

    /**
     * 处理闲聊
     */
    private async handleCasualChat(
        classification: ClassificationResult
    ): Promise<OrchestratorResponse> {
        // 处理身份询问 - 全局响应
        if (classification.l2 === 'identity') {
            return {
                type: 'chat',
                success: true,
                classification,
                presetMessage: '我是 StartNoow AI，你的智能助理。',
            }
        }

        // 其他闲聊直接返回，让主 Agent 处理
        return {
            type: 'chat',
            success: true,
            classification,
        }
    }

    /**
     * 根据 L2 分类推断技能 ID
     */
    private inferSkillFromL2(l2: string): string | null {
        const l2ToSkill: Record<string, string> = {
            'document_writing': 'doc-assistant',
            'deep_research': 'deep-researcher',
            'contract_review': 'contract-reviewer',
        }
        return l2ToSkill[l2] || null
    }

    /**
     * 根据 L2 分类推断专家角色
     */
    private inferExpertFromL2(l2: string): string | null {
        const l2ToExpert: Record<string, string> = {
            'project_management': 'project-manager',
            'operations_strategy': 'expert-ops',
            'legal_advisory': 'expert-legal',
            'tech_consulting': 'expert-tech',
        }
        return l2ToExpert[l2] || null
    }
}

// ============================================
// Factory Functions
// ============================================

let orchestratorInstance: AIOrchestrator | null = null

/**
 * 获取 AIOrchestrator 单例
 */
export function getAIOrchestrator(): AIOrchestrator {
    if (!orchestratorInstance) {
        orchestratorInstance = new AIOrchestrator()
    }
    return orchestratorInstance
}

/**
 * 创建新的 AIOrchestrator 实例
 */
export function createAIOrchestrator(config?: Partial<OrchestratorConfig>): AIOrchestrator {
    return new AIOrchestrator(config)
}

// ============================================
// Convenience Functions
// ============================================

/**
 * 快速处理用户消息
 */
export async function processMessage(
    message: string,
    context: ContextBundle,
    config?: Partial<OrchestratorConfig>
): Promise<OrchestratorResponse> {
    const orchestrator = getAIOrchestrator()
    return orchestrator.process({ message, context, config })
}
