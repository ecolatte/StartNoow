import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { streamText, stepCountIs } from 'ai'
import { entityToContext, type ContextBlock, type MentionEntity } from '@/lib/ai/mentions'
import { auth } from '@/auth'
import { createMemoryTools, getUserMemoriesForPrompt, AUTO_MEMORY_INSTRUCTION } from '@/lib/ai/memory-tools'
import { prisma } from '@/lib/prisma'
// Extracted modules for code organization
import { DEFAULT_ASSISTANT_PROMPT, buildSystemPrompt, buildContextSection, getCurrentTimeStr } from "@/lib/ai/prompts"
import { enrichProjectContext, findLastCreatedTask, getAvailableProjectsList } from "@/lib/ai/context"
// New imports for multi-agent architecture
import {
    type RegionStack,
    type ModelRole,
    getModel,
    getModelInfo,
    getDefaultStack,
    getModelProviderOptions,
    resolveModelForRole,
    MODEL_INFO,
    type ModelInfo
} from '@/lib/ai/config'
// Router Layer imports
import {
    route,
    routeFast,
    type RouterResult,
    type ExecutionPlan,
    type ContextBundle,
    CONFIDENCE_THRESHOLDS,
    inferPageType,
    // Skill Session Detector
    detectSkillSession,
    getSkillSessionIntent,
    getSessionIntentForSkillId,
    type SkillSessionDetection,
    // Phase 5: 恢复/退出意图检测
    detectResumeIntent,
    detectExitIntent,
    findInterruptedSkill,
    buildResumePrompt,
    getSkillDisplayName,
    generatePauseMessage,
    // 🆕 Doc-Assistant 确认机制
    detectDocAssistantConfirmationState,
} from '@/lib/ai/router'
import {
    buildSkillContext,
    getSkillModelConfig,
    type SkillContext,
} from '@/lib/ai/skill-context-builder'
// Agent System imports
import {
    getSubAgentManager,
    type SubAgentInstance,
} from '@/lib/ai/agents'
import {
    getRoleSystemPrompt,
    getRoleById,
    type RoleProfile,
} from '@/lib/ai/roles'
import { resolveAiMemberRoleId } from '@/lib/ai/chat-agent-identity'
import { resolveEnterpriseLibraryAgentType } from '@/lib/enterprise-library/agent-access'
// Task Tools imports
import { taskTools } from '@/lib/ai/tools/atomic/task-tools'
import { projectTools } from '@/lib/ai/tools/atomic/project-tools'
import { documentTools } from '@/lib/ai/tools/atomic/document-tools'
import { searchTools } from '@/lib/ai/tools/atomic/search-tools'
import { schedulingTools } from '@/lib/ai/tools/atomic/scheduling-tools'
import { undoTools } from '@/lib/ai/tools/atomic/undo-tools'
import { adaptToolDefinitions } from '@/lib/ai/tools/tool-adapter'
import type { ToolExecutionContext, WorkspaceRole } from '@/lib/ai/tools/types'
// Intelligence Layer imports
import {
    trackAIInteraction,
    getProfileBuilder,
    buildProfileContext,
} from '@/lib/ai/intelligence'
// Usage Logger imports
import { logUsageFromSDK } from '@/lib/ai/usage-logger'
// Session Persistence imports (for chat history)
import {
    createSession,
    getSession,
    getRecentActiveSession,
    addMessage,
    generateSessionTitle,
    updateSession,
} from '@/lib/ai/agents/session-persistence'
import {
    getMentionEntityType,
    getScopeDocumentId,
    getScopeProjectId,
    operationSurfaceToPageType,
    type OperationScope,
} from '@/lib/ai/operation-scope'
import {
    buildAIRhythmContextPrompt,
    getAIRhythmContext,
    shouldInjectAIRhythmContext,
} from '@/lib/ai/rhythm-context'
import { getProjectManagerMemoryPrompt } from '@/lib/ai/project-manager/prisma-project-manager-memory-store'
import { resolveRuntimeMemoryConfig } from '@/lib/ai/runtime/memory-config'
import type { PlanningSession } from '@/stores/planning-session-store'
import {
    buildEmptyResponseFallback,
    filterPlanningOnboardingTools,
    filterPrematureProjectBlueprintApplyTool,
    hasExecutionPlanTools,
    shouldForceProjectManagerForPlanningSession,
} from './project-manager-route-guards'

const SYSTEM_PROJECT_MANAGER_MEMORY_PROMPT_LIMIT = 12

// ============================================
// Model Instance Creation
// ============================================

/**
 * 根据 ModelInfo 创建模型实例
 */
function createModelFromInfo(modelInfo: ModelInfo, modelName: string) {
    const apiKey = process.env[modelInfo.apiKeyEnv]

    if (!apiKey) {
        throw new Error(`API key not configured: ${modelInfo.apiKeyEnv}`)
    }

    // 🆕 使用 apiModelName（如果设置）或配置键作为实际 API 调用的模型名称
    const actualModelName = modelInfo.apiModelName || modelName

    // 所有国内模型都使用 OpenAI 兼容接口
    const client = createOpenAICompatible({
        name: modelInfo.provider,
        baseURL: modelInfo.baseURL,
        headers: {
            Authorization: `Bearer ${apiKey}`,
        },
    })
    return client.chatModel(actualModelName)
}

function buildForcedRoleExecutionPlan(role: RoleProfile, initialPrompt: string): ExecutionPlan {
    return {
        type: 'sub_agent',
        subAgent: {
            roleId: role.id,
            initialPrompt,
            tools: role.capabilities.tools,
        },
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


// ============================================
// Check for Vision Content
// ============================================

interface MessageContent {
    type: 'text' | 'image' | 'image_url'
    text?: string
    image_url?: { url: string }
}

/**
 * 检查消息中是否包含图片内容
 */
function hasVisionContent(messages: Array<{ role: string; content: string | MessageContent[] }>): boolean {
    return messages.some(msg => {
        if (Array.isArray(msg.content)) {
            return msg.content.some(c => c.type === 'image' || c.type === 'image_url')
        }
        return false
    })
}

function getQueryParamsFromScope(scope: OperationScope | null | undefined): Record<string, string> {
    if (!scope?.fullPath.includes('?')) return {}
    const query = scope.fullPath.split('?')[1] || ''
    return Object.fromEntries(new URLSearchParams(query).entries())
}

function buildLegacyContextDataFromScope(scope: OperationScope | null | undefined): Record<string, unknown> {
    if (!scope) return {}

    const data: Record<string, unknown> = {
        workspaceId: scope.workspaceId,
        surface: scope.surface,
    }

    if (scope.rootEntity?.type === 'project') {
        data.projectId = scope.rootEntity.id
        data.projectName = scope.rootEntity.name
    } else if (scope.rootEntity?.type === 'document') {
        data.docId = scope.rootEntity.id
        data.docTitle = scope.rootEntity.name
    } else if (scope.rootEntity?.type === 'task') {
        data.taskId = scope.rootEntity.id
        data.taskTitle = scope.rootEntity.name
    } else if (scope.rootEntity?.type === 'client') {
        data.clientId = scope.rootEntity.id
        data.clientName = scope.rootEntity.name
    }

    if (scope.focusedEntity?.type === 'task') {
        data.focusedTaskId = scope.focusedEntity.id
        data.focusedTaskTitle = scope.focusedEntity.name
    } else if (scope.focusedEntity?.type === 'client') {
        data.focusedClientId = scope.focusedEntity.id
        data.focusedClientName = scope.focusedEntity.name
    } else if (scope.focusedEntity?.type === 'phase') {
        data.focusedPhaseId = scope.focusedEntity.id
        data.focusedPhaseName = scope.focusedEntity.name
    }

    if (scope.subView) {
        data.subView = scope.subView
    }

    if (scope.surfaceState) {
        data.surfaceState = scope.surfaceState
    }

    return data
}

function getLegacyContextFromScope(scope: OperationScope | null | undefined): string {
    switch (scope?.surface) {
        case 'doc':
            return 'doc'
        case 'project':
        case 'projects':
        case 'new-project':
            return 'project'
        case 'clients':
            return 'client'
        default:
            return 'global'
    }
}

// ============================================
// Main API Handler
// ============================================

export const maxDuration = 60

export async function POST(req: Request) {
    // 记录请求开始时间，用于计算延迟
    const requestStartTime = Date.now()

    try {
        // 🔐 获取当前用户 session
        const session = await auth()
        const userId = session?.user?.id

        // 🔒 强制登录检查：AI 功能必须登录后才能使用
        if (!userId) {
            return new Response(
                JSON.stringify({ error: '请先登录后再使用 AI 功能' }),
                { status: 401, headers: { 'Content-Type': 'application/json' } }
            )
        }

        // 📚 获取用户长期记忆（如果已登录）
        let userMemoriesPrompt = ''
        let memoryTools = {}
        if (userId) {
            userMemoriesPrompt = await getUserMemoriesForPrompt(userId)
            memoryTools = createMemoryTools(userId)
        }

        const body = await req.json()
        const {
            messages,
            operationScope,
            previousOperationScope,
            operationScopeChanged,
            turnExplicitTargets,
            // 🆕 新架构参数
            region: requestedRegion,
            agentId: requestedAgentId,
            // 📌 旧参数（向后兼容）
            model: selectedModel,
            agentType: legacyAgentType,
            agentName: legacyAgentName,
            // 📌 隐式上下文参数
            activeDocContent,
            activeDocInfo,
            planningSession,
            // 📌 会话持久化参数
            sessionId: requestedSessionId,
            turnId: requestedTurnId,
            // 🆕 HITL 确认后的执行计划
            hitlConfirmPlan,
        } = body
        const activeTurnId = typeof requestedTurnId === 'string' && requestedTurnId.trim().length > 0
            ? requestedTurnId.trim()
            : `turn_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

        const currentOperationScope = operationScope as OperationScope | undefined
        const lastOperationScope = previousOperationScope as OperationScope | undefined
        const explicitTargets = (turnExplicitTargets || []) as MentionEntity[]
        const currentQueryParams = getQueryParamsFromScope(currentOperationScope)
        const contextData = buildLegacyContextDataFromScope(currentOperationScope)
        if (planningSession && typeof planningSession === 'object') {
            Object.assign(contextData, { planningSession })
        }
        const context = getLegacyContextFromScope(currentOperationScope)
        const currentPath = currentOperationScope?.fullPath || '/'
        const contextId = currentOperationScope?.focusedEntity?.id || currentOperationScope?.rootEntity?.id
        const activeContext = currentOperationScope?.focusedEntity || currentOperationScope?.rootEntity
        const legacyEnterpriseLibraryAgentType = resolveEnterpriseLibraryAgentType(legacyAgentType)
        const activeContextForPrompt = activeContext
            ? {
                type: activeContext.type,
                id: activeContext.id,
                name: activeContext.name || activeContext.id,
            }
            : undefined
        const explicitAiMember = explicitTargets.find((target) => target.type === 'agent')
        const resolvedRequestedAgentId = requestedAgentId
            || resolveAiMemberRoleId(explicitAiMember)
        const forcedRole = resolvedRequestedAgentId ? getRoleById(resolvedRequestedAgentId) ?? null : null

        // ============================================
        // Step 1: 确定 Region Stack
        // ============================================

        let regionStack: RegionStack = requestedRegion && (requestedRegion === 'CN' || requestedRegion === 'GLOBAL')
            ? requestedRegion
            : getDefaultStack()

        // ============================================
        // Step 2: 选择模型（基于 Region + Vision 检测）
        // ============================================

        const hasImages = hasVisionContent(messages)

        // 确定模型角色 - 默认使用 router （快速响应模型）
        let modelRole: ModelRole = 'router'

        // 如果包含图片，强制使用 vision 模型
        if (hasImages) {
            modelRole = 'vision'
        }

        // 获取模型名称和配置 (使用 let 以支持 Skill 切换模型时更新)
        let modelName = resolveModelForRole(regionStack, modelRole)
        let modelInfo = getModelInfo(modelName)

        if (!modelInfo) {
            return new Response(
                JSON.stringify({ error: `Model not found: ${modelName}` }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            )
        }

        // ============================================
        // Step 4: 创建模型实例
        // ============================================

        let model
        try {
            model = createModelFromInfo(modelInfo, modelName)
        } catch (error) {
            const errMsg = error instanceof Error ? error.message : 'Unknown error'
            console.error('[Chat API] Model creation failed:', errMsg)
            return new Response(
                JSON.stringify({ error: `Model creation failed: ${errMsg}` }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            )
        }

        // ============================================
        // Step 4.5: 路由层处理 (Router Layer)
        // ============================================

        // 提取最后一条用户消息
        const lastUserMessage = messages.findLast((m: { role: string; content?: string }) =>
            m.role === 'user' && typeof m.content === 'string'
        )
        const userMessageContent = lastUserMessage?.content || ''

        // 获取 workspaceId（优先使用统一 OperationScope）
        let workspaceId = currentOperationScope?.workspaceId || currentQueryParams?.workspaceId || ''

        // 如果没有从前端获取到 workspaceId，从数据库查询用户的默认工作区
        if (!workspaceId && userId) {
            try {
                const user = await prisma.user.findUnique({
                    where: { id: userId },
                    select: { defaultWorkspaceId: true },
                })
                if (user?.defaultWorkspaceId) {
                    workspaceId = user.defaultWorkspaceId
                }
            } catch (err) {
                console.error('[Chat API] Failed to get user default workspace:', err)
            }
        }

        // 如果还是没有 workspaceId，返回错误
        if (!workspaceId) {
            console.error('[Chat API] No workspaceId available')
            return new Response(
                JSON.stringify({ error: '无法确定团队，请刷新页面重试' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            )
        }

        // 🔒 获取用户在工作区中的角色（用于权限检查）
        let workspaceRole: WorkspaceRole | undefined
        try {
            const workspace = await prisma.workspace.findUnique({
                where: { id: workspaceId },
                select: { ownerId: true },
            })
            if (workspace?.ownerId === userId) {
                workspaceRole = 'OWNER'
            } else {
                const membership = await prisma.workspaceMember.findUnique({
                    where: {
                        userId_workspaceId: { userId, workspaceId },
                    },
                    select: { role: true },
                })
                workspaceRole = membership?.role as WorkspaceRole | undefined
            }
        } catch (err) {
            console.error('[Chat API] Failed to get workspace role:', err)
        }

        // 准备页面上下文
        const pageContext = {
            path: currentPath || '/',
            type: currentOperationScope
                ? operationSurfaceToPageType(currentOperationScope.surface)
                : inferPageType(currentPath || '/'),
            params: currentQueryParams || {},
            activeEntity: activeContext ? {
                type: (activeContext.type === 'document' ? 'document' : activeContext.type) as 'project' | 'task' | 'document' | 'client',
                id: activeContext.id,
                data: contextData || {},
            } : undefined,
        }

        // ============================================
        // Step 4.4: 会话持久化 - 获取或创建会话
        // ============================================

        let activeSessionId: string | null = requestedSessionId || null
        const roleId = forcedRole?.id || legacyAgentType || 'personal'

        // 只有当有用户和工作区时才进行会话持久化
        if (userId && workspaceId) {
            try {
                if (activeSessionId) {
                    // 验证会话存在且属于当前用户
                    const existingSession = await getSession(activeSessionId)
                    const contextSchemaVersion = Number(existingSession?.metadata?.contextSchemaVersion || 1)
                    if (!existingSession || existingSession.userId !== userId || contextSchemaVersion !== 2) {
                        console.log('[Chat API] 📝 Session not found or unauthorized, creating new session')
                        activeSessionId = null
                    }
                }

                // 如果没有有效会话，创建新会话
                if (!activeSessionId) {
                    const newSession = await createSession({
                        userId,
                        workspaceId,
                        roleId,
                        metadata: {
                            contextSchemaVersion: 2,
                            latestOperationScope: currentOperationScope || null,
                        },
                    })
                    activeSessionId = newSession.id
                    console.log('[Chat API] 📝 Created new session:', activeSessionId)
                } else {
                    await updateSession(activeSessionId, {
                        metadata: {
                            contextSchemaVersion: 2,
                            latestOperationScope: currentOperationScope || null,
                        },
                    })
                }

                // 保存用户消息到会话
                if (activeSessionId && userMessageContent) {
                    await addMessage({
                        sessionId: activeSessionId,
                        turnId: activeTurnId,
                        role: 'user',
                        content: userMessageContent,
                    })
                    console.log('[Chat API] 📝 Saved user message to session:', activeSessionId)
                }
            } catch (sessionError) {
                console.error('[Chat API] Session persistence error:', sessionError)
                // 会话持久化失败不应阻止聊天功能
                activeSessionId = null
            }
        }

        // 调用路由层（仅当有用户ID时）
        let routerResult: RouterResult | null = null
        let executionPlan: ExecutionPlan | null = null
        let skillSessionDetection: SkillSessionDetection | null = null
        const shouldContinuePlanningSession = shouldForceProjectManagerForPlanningSession({
            planningSession: planningSession as PlanningSession | undefined,
            userMessage: userMessageContent,
        })

        // 🆕 验证执行计划的完整性
        function validateExecutionPlan(plan: any): boolean {
            if (!plan || typeof plan !== 'object') return false
            if (!['atomic', 'chat', 'skill', 'hitl', 'sub_agent', 'hybrid'].includes(plan.type)) return false
            if (plan.type === 'atomic' && !Array.isArray(plan.atomicSteps)) return false
            if (plan.type === 'skill' && !plan.skill) return false
            if (plan.type === 'sub_agent' && !plan.subAgent) return false
            return true
        }

        // 🆕 如果有 HITL 确认后的执行计划，验证并使用它，跳过路由
        if (hitlConfirmPlan && hitlConfirmPlan.type) {
            if (!validateExecutionPlan(hitlConfirmPlan)) {
                console.error('[Chat API] ❌ Invalid HITL execution plan:', hitlConfirmPlan)
                // 回退到正常路由流程，不使用无效的计划
            } else {
                console.log('[Chat API] 🔧 HITL CONFIRM: Using pre-defined execution plan', {
                    planType: hitlConfirmPlan.type,
                    atomicSteps: hitlConfirmPlan.atomicSteps?.map((s: any) => ({ tool: s.tool, params: s.params })),
                    fullPlan: JSON.stringify(hitlConfirmPlan).slice(0, 500),
                })
                executionPlan = hitlConfirmPlan as ExecutionPlan
            }
        }

        if (!executionPlan && forcedRole) {
            console.log('[Chat API] 🎯 Forced role execution', {
                requestedAgentId: resolvedRequestedAgentId,
                resolvedRoleId: forcedRole.id,
            })
            executionPlan = buildForcedRoleExecutionPlan(forcedRole, userMessageContent)
        }

        // 如果没有有效的执行计划，进行正常路由
        if (!executionPlan && userId && userMessageContent) {
            try {
                const routerStartTime = Date.now()

                const routerMentions = explicitTargets
                    .map(target => {
                        const type = getMentionEntityType(target)
                        if (!type) return null
                        return {
                            type,
                            id: target.id,
                            name: target.name,
                        }
                    })
                    .filter(Boolean) as Array<{ type: string; id: string; name?: string }>
                console.log('[Chat API] 🔍 Router: Explicit targets:', routerMentions.map(m => `${m.type}:${m.name}`))

                // 🔍 Step 0: 检测是否处于 Skill 多轮对话 session
                // 如果是，跳过意图分类，直接继续 skill 对话
                // 🆕 传入页面变化信息，用于上下文边界检测
                skillSessionDetection = detectSkillSession(messages as any[], {
                    pageChangeInfo: {
                        scopeChanged: operationScopeChanged === true,
                        currentScope: currentOperationScope,
                        previousScope: lastOperationScope,
                    },
                })

                // 🆕 检查 Skill 是否因页面切换被中断
                if (skillSessionDetection.wasInterrupted) {
                    console.log('[Chat API] 🔄 Router: SKILL INTERRUPTED by page switch', {
                        skillId: skillSessionDetection.skillId,
                        interruptReason: skillSessionDetection.interruptReason,
                        newContextType: skillSessionDetection.boundaryResult?.newContextType,
                    })
                    // 继续正常路由流程，不使用强制意图
                }

                // 🆕 Phase 5: 检测恢复意图
                // 如果用户输入「继续」，尝试恢复之前被中断的 Skill
                if (detectResumeIntent(userMessageContent)) {
                    const interruptedSkill = findInterruptedSkill(messages as any[])
                    if (interruptedSkill) {
                        console.log('[Chat API] 🔄 Router: RESUME INTENT DETECTED', {
                            skillId: interruptedSkill.skillId,
                            skillName: interruptedSkill.skillName,
                        })

                        // 构建恢复上下文，稍后会添加到系统提示中
                        const resumePrompt = buildResumePrompt(interruptedSkill)

                        // 使用强制意图恢复对应的会话
                        const resumeIntent = getSessionIntentForSkillId(interruptedSkill.skillId)
                        if (resumeIntent) {
                            routerResult = await route(
                                userMessageContent,
                                userId,
                                workspaceId,
                                pageContext,
                                [],
                                { forceIntent: resumeIntent, agentType: legacyEnterpriseLibraryAgentType ?? undefined }
                            )

                            // 将恢复上下文添加到 contextBundle
                            if (routerResult) {
                                routerResult.context.skillResumeContext = resumePrompt
                            }

                            console.log('[Chat API] 🔄 Router: SKILL RESUMED', {
                                skillId: interruptedSkill.skillId,
                                l2: resumeIntent.l2,
                            })
                        }
                    }
                }

                // 🆕 Phase 5: 检测退出意图
                // 如果用户输入「不做了」，确认退出当前 Skill
                if (!routerResult && detectExitIntent(userMessageContent)) {
                    // 检查是否有正在进行的 Skill（即使被中断）
                    const interruptedSkill = findInterruptedSkill(messages as any[])
                    if (interruptedSkill) {
                        console.log('[Chat API] 🛑 Router: EXIT INTENT DETECTED', {
                            skillId: interruptedSkill.skillId,
                            skillName: interruptedSkill.skillName,
                        })
                        // 标记这是一个退出请求，让 AI 生成确认消息
                        // 继续正常路由，但可以在 context 中添加退出标记
                    }
                }

                if (skillSessionDetection.isActive || shouldContinuePlanningSession) {
                    const skillIntent = getSkillSessionIntent(skillSessionDetection)
                    const planningSessionIntent = shouldContinuePlanningSession
                        ? { l1: 'expert_consultation' as const, l2: 'project_management' as const }
                        : null
                    const forceIntent = skillIntent ?? planningSessionIntent
                    console.log('[Chat API] 🔄 Router: SKILL SESSION DETECTED (跳过意图分类)', {
                        skillId: skillSessionDetection.skillId,
                        skillToolName: skillSessionDetection.skillToolName,
                        reason: skillSessionDetection.reason,
                        planningSessionStatus: (planningSession as PlanningSession | undefined)?.status,
                        forceIntent,
                    })

                    // 使用强制意图路由，跳过分类
                    if (forceIntent) {
                        routerResult = await route(
                            userMessageContent,
                            userId,
                            workspaceId,
                            pageContext,
                            [], // mentions
                            { forceIntent, agentType: legacyEnterpriseLibraryAgentType ?? undefined } // 强制使用 skill/role 意图
                        )
                        console.log('[Chat API] 🔄 Router: SKILL SESSION PATH', {
                            l1: routerResult.classification.l1,
                            l2: routerResult.classification.l2,
                            planType: routerResult.plan.type,
                            routingTime: `${routerResult.routingTime}ms`,
                        })
                    }
                }

                // 如果没有检测到 skill session，进行正常路由
                if (!routerResult) {
                    // 先尝试快速路由（仅规则匹配）
                    routerResult = await routeFast(userMessageContent, userId, workspaceId, pageContext, routerMentions)

                    if (routerResult) {
                        console.log('[Chat API] 🚀 Router: FAST PATH (规则匹配)', {
                            message: userMessageContent.slice(0, 50) + (userMessageContent.length > 50 ? '...' : ''),
                            l1: routerResult.classification.l1,
                            l2: routerResult.classification.l2,
                            confidence: routerResult.classification.confidence,
                            reasoning: routerResult.classification.reasoning,
                            planType: routerResult.plan.type,
                            routingTime: `${routerResult.routingTime}ms`,
                        })
                    } else {
                        // 如果快速路由失败，使用完整路由（包含 LLM 分类）
                        routerResult = await route(userMessageContent, userId, workspaceId, pageContext, routerMentions, {
                            agentType: legacyEnterpriseLibraryAgentType ?? undefined,
                        })

                        console.log('[Chat API] 🤖 Router: LLM PATH (AI 意图识别)', {
                            message: userMessageContent.slice(0, 50) + (userMessageContent.length > 50 ? '...' : ''),
                            l1: routerResult.classification.l1,
                            l2: routerResult.classification.l2,
                            confidence: routerResult.classification.confidence,
                            reasoning: routerResult.classification.reasoning,
                            planType: routerResult.plan.type,
                            routingTime: `${routerResult.routingTime}ms`,
                            totalTime: `${Date.now() - routerStartTime}ms`,
                        })
                    }
                }

                if (routerResult) {
                    executionPlan = routerResult.plan

                    // 处理 HITL 类型的执行计划
                    if (executionPlan.type === 'hitl' && executionPlan.hitlStep) {
                        // 返回 HITL 请求给前端
                        // 🔧 FIX: 包含 sessionId，确保 HITL 确认后在同一 session 中继续
                        return new Response(
                            JSON.stringify({
                                type: 'hitl',
                                hitlStep: executionPlan.hitlStep,
                                sessionId: activeSessionId, // 🆕 传递 sessionId
                                turnId: activeTurnId,
                                routerResult: {
                                    l1: routerResult.classification.l1,
                                    l2: routerResult.classification.l2,
                                    confidence: routerResult.classification.confidence,
                                },
                            }),
                            {
                                status: 200,
                                headers: { 'Content-Type': 'application/json' },
                            }
                        )
                    }

                    // 🆕 处理身份询问 - 全局响应（不调用 LLM，直接返回预设回复）
                    if (routerResult.classification.l2 === 'identity') {
                        const presetMessage = '我是 StartNoow AI，你的智能助理。'
                        console.log('[Chat API] 🤖 Identity Query: Returning preset response')

                        // 保存 AI 回复到会话
                        if (activeSessionId) {
                            try {
                                await addMessage({
                                    sessionId: activeSessionId,
                                    turnId: activeTurnId,
                                    role: 'assistant',
                                    content: presetMessage,
                                })
                            } catch (err) {
                                console.error('[Chat API] Failed to save identity response to session:', err)
                            }
                        }

                        // 创建流式响应
                        const encoder = new TextEncoder()
                        const stream = new ReadableStream({
                            start(controller) {
                                // 发送文本内容
                                const textPart = `0:${JSON.stringify(presetMessage)}\n`
                                controller.enqueue(encoder.encode(textPart))

                                // 发送完成消息
                                const finishPart = `e:{"finishReason":"stop","usage":{"promptTokens":0,"completionTokens":${presetMessage.length}},"isContinued":false}\n`
                                controller.enqueue(encoder.encode(finishPart))

                                // 发送 session ID
                                if (activeSessionId) {
                                    const sessionPart = `d:${JSON.stringify({ sessionId: activeSessionId, turnId: activeTurnId })}\n`
                                    controller.enqueue(encoder.encode(sessionPart))
                                }

                                controller.close()
                            }
                        })

                        return new Response(stream, {
                            headers: {
                                'Content-Type': 'text/plain; charset=utf-8',
                                'X-Session-Id': activeSessionId || '',
                            },
                        })
                    }

                    // 处理 Sub-Agent 类型的执行计划
                    if (executionPlan.type === 'sub_agent' && executionPlan.subAgent) {
                        // 获取角色配置
                        const role = getRoleById(executionPlan.subAgent.roleId)
                        if (role) {
                            // 使用角色的 System Prompt 替换默认的
                            getRoleSystemPrompt(role)
                            // 返回 Sub-Agent 信息给前端，让其显示专家角色
                            // 后续消息处理将继续使用 streamText
                        }
                    }
                }
            } catch (routerError) {
                console.error('[Chat API] Router error:', routerError)
                // 路由失败时继续使用默认流程
            }
        }

        // ============================================
        // Step 5: 解析 @mention 实体上下文
        // ============================================

        const entityContexts: ContextBlock[] = explicitTargets.map(entityToContext)
        const processedMessages = messages as typeof messages

        // ============================================
        // Step 6: 构建 System Prompt
        // ============================================

        // 🧠 增强上下文：检查历史消息中是否有"刚刚创建的任务"
        // 用于支持"创建任务A -> 给它创建子任务B"的连续对话场景
        // 🧠 增强上下文：使用 imported function 查找最近创建的任务
        let lastCreatedTaskInfo: { id: string; title: string } | null = null
        lastCreatedTaskInfo = await findLastCreatedTask(messages, userId, workspaceId)

        if (lastCreatedTaskInfo) {
            console.log('[Chat API] 🧠 Context Injection: Found last created task:', lastCreatedTaskInfo)
        } else {
            console.log('[Chat API] 🧠 Context Injection: No last created task found')
        }

        // 根据执行计划类型选择不同的 System Prompt
        let systemPrompt: string
        let activeRole: RoleProfile | null = null

        if (executionPlan?.type === 'sub_agent' && executionPlan.subAgent) {
            // Sub-Agent 模式：使用角色专用的 System Prompt
            const role = getRoleById(executionPlan.subAgent.roleId)
            if (role) {
                activeRole = role
                systemPrompt = getRoleSystemPrompt(role)
                // 添加上下文信息
                systemPrompt += buildContextSection({
                    context,
                    contextData,
                    entityContexts,
                    currentPath,
                    currentQueryParams,
                    contextId,
                    userMemoriesPrompt,
                    lastCreatedTask: lastCreatedTaskInfo || undefined,
                })
            } else {
                // 角色未找到，回退到默认
                systemPrompt = buildSystemPrompt({
                    context,
                    contextData,
                    entityContexts,
                    currentPath,
                    currentQueryParams,
                    contextId,
                    activeDocContent,
                    activeDocInfo,
                    activeContext: activeContextForPrompt,
                    userMemoriesPrompt,
                    lastCreatedTask: lastCreatedTaskInfo || undefined,
                })
            }
        } else {
            // 默认模式：使用完整的助手 System Prompt
            systemPrompt = buildSystemPrompt({
                context,
                contextData,
                entityContexts,
                currentPath,
                currentQueryParams,
                contextId,
                activeDocContent,
                activeDocInfo,
                activeContext: activeContextForPrompt,
                userMemoriesPrompt,
                lastCreatedTask: lastCreatedTaskInfo || undefined,
            })
        }

        // 注入用户画像上下文
        if (userId) {
            try {
                const profileBuilder = getProfileBuilder()
                const userProfile = await profileBuilder.getProfile(userId)
                if (userProfile) {
                    const profileContext = buildProfileContext(userProfile)
                    if (profileContext) {
                        systemPrompt += `\n\n## 用户画像\n${profileContext}`
                    }
                }
            } catch (err) {
                console.error('[Chat API] Failed to load user profile:', err)
            }
        }

        // 注入工作区项目列表（帮助 AI 识别项目名称）
        if (workspaceId) {
            systemPrompt += await getAvailableProjectsList(workspaceId)
        }

        // 从页面上下文提取默认 projectId，供技能流程和工具层自动注入
        const contextProjectId = getScopeProjectId(currentOperationScope)

        if (
            workspaceId
            && userId
            && shouldInjectAIRhythmContext({
                message: userMessageContent,
                surface: currentOperationScope?.surface,
            })
        ) {
            try {
                const rhythmContext = await getAIRhythmContext({
                    workspaceId,
                    userId,
                    projectId: contextProjectId,
                })
                const rhythmPrompt = buildAIRhythmContextPrompt(rhythmContext)
                if (rhythmPrompt) {
                    systemPrompt += `\n\n${rhythmPrompt}`
                }
            } catch (err) {
                console.error('[Chat API] Failed to load IRS rhythm context:', err)
            }
        }

        // ============================================
        // Step 6.5: Skill Context 构建 & 模型动态切换
        // ============================================

        // 项目规划会话由 project-manager 角色接管，不再走旧项目规划 Skill。
        const isProjectManagerSession = Boolean(
            skillSessionDetection?.isActive && skillSessionDetection.skillId === 'project-manager'
        )
        const activeSkillId = skillSessionDetection?.isActive
            ? (isProjectManagerSession ? null : skillSessionDetection.skillId ?? null)
            : (executionPlan?.type === 'skill' && executionPlan.skill?.id ? executionPlan.skill.id : null)

        // 保存活跃的 Skill Context，供后续工具筛选使用
        let activeSkillContext: SkillContext | null = null

        if (activeSkillId) {
            console.log('[Chat API] 🛠️ Skill Context: Building context for:', activeSkillId)

            // 准备用户参数 (合并 contextData 和 executionPlan 参数)
            const userParams = {
                ...contextData,
                ...(executionPlan?.skill?.params || {}),
                goal: userMessageContent, // 默认将用户消息作为 goal
            }

            const skillContext = buildSkillContext(activeSkillId, userParams)

            if (skillContext) {
                activeSkillContext = skillContext

                console.log('[Chat API] 🛠️ Skill Context: Active', {
                    skillId: skillContext.skillId,
                    model: skillContext.modelName,
                    role: skillContext.modelRole,
                    tools: skillContext.tools,
                })

                // 1. 动态切换模型 (如果配置不同)
                // 只有当 Skill 指定的模型与当前模型不同时才切换
                if (skillContext.modelName !== modelName) {
                    try {
                        const newModelInfo = getSkillModelConfig(skillContext)
                        if (newModelInfo) {
                            console.log(`[Chat API] 🔄 Model Switch: ${modelName} -> ${skillContext.modelName}`)
                            model = createModelFromInfo(newModelInfo, skillContext.modelName)
                            // 🔧 FIX: 同时更新 modelName 和 modelInfo，否则后续 providerOptions 会使用旧值
                            modelName = skillContext.modelName
                            modelInfo = newModelInfo
                        }
                    } catch (err) {
                        console.error('[Chat API] Failed to switch model for skill:', err)
                        // 失败则保持原模型
                    }
                }

                // 2. 扩展 System Prompt
                systemPrompt += `\n\n${skillContext.systemPromptExtension}`

                // 3. 🔧 FIX: 当 Skill 自定义了工具列表时，移除 askHuman 相关指令
                // 避免模型尝试调用不在工具集中的 askHuman，导致在文本中输出原始函数调用标记
                if (skillContext.tools.length > 0 && !skillContext.tools.includes('askHuman')) {
                    // 移除 askHuman 工具的详细指令段落
                    systemPrompt = systemPrompt.replace(
                        /## 🧑 Human-in-the-Loop \(askHuman 工具\)[\s\S]*?(?=## |$)/,
                        ''
                    )
                    // 移除提及 askHuman 的禁止行为行
                    systemPrompt = systemPrompt.replace(
                        /❌ 用纯文本提问（应使用 askHuman 工具）\n?/g,
                        ''
                    )
                    console.log('[Chat API] 🔧 Removed askHuman instructions for skill mode (tool not available)')
                }

                // 4. Skill 工具列表已保存在 activeSkillContext.tools 中
                // 将在 Step 7 中用于工具筛选
            }
        }

        // ============================================
        // Step 6.6: Doc-Assistant 确认机制检测
        // ============================================

        // 用于控制是否禁用工具的标志
        let shouldDisableToolsForConfirmation = false
        let shouldDisableToolsForPlanningOnboarding = false
        const isProjectPlanningConversation =
            isProjectManagerSession ||
            (executionPlan?.type === 'sub_agent' && executionPlan.subAgent?.roleId === 'project-manager')

        const memoryConfig = resolveRuntimeMemoryConfig()

        if (isProjectPlanningConversation && workspaceId && memoryConfig.projectManager.enabled) {
            try {
                const projectManagerMemoryPrompt = await getProjectManagerMemoryPrompt({
                    workspaceId,
                    projectId: contextProjectId,
                    limit: SYSTEM_PROJECT_MANAGER_MEMORY_PROMPT_LIMIT,
                })
                if (projectManagerMemoryPrompt) {
                    systemPrompt += `\n\n${projectManagerMemoryPrompt}`
                }
            } catch (err) {
                console.error('[Chat API] Failed to load project manager memories:', err)
            }
        }

        if (isProjectPlanningConversation) {
            systemPrompt += `

## 项目规划写入规则（强制）
- 当用户要求把完整规划、蓝图、阶段+任务结构、拆解结果写入当前项目、应用规划、同步结构、落库时，必须使用 \`applyProjectBlueprint\`，并传入完整蓝图。
- 临时蓝图中的阶段、任务、子任务、任务时间、顺序或删除调整，必须使用蓝图专用工具（\`updateBlueprintTask\` 等），这些工具只改规划工作台，不会落库。
- 已经落库任务的时间调整使用 \`updateTaskSchedule\`；任务延期并调整后续正式任务时，先 \`previewTaskScheduleShift\`，用户确认后再 \`applyTaskScheduleShift\`。
- \`createTask\` 只用于用户明确创建单条独立任务；不要把“写入项目/应用规划/落库/确认创建”当成任务标题。
- \`manageProjectPhases\` 只用于用户明确单独新增、修改或删除某个阶段，不能代替完整蓝图写入。
- 不要把普通项目规划、任务拆解、阶段补齐误转成 AI研发提案卡。
- 只有当用户明确要求“交给 智能研发工程师执行”、或任务本身明确是代码实现/修复/本地执行时，才允许调用 \`previewAiEngineeringTaskProposal\`。
`
        }

        // 项目规划首轮保护：
        // 当进入“空白项目”的规划流程时，先收集需求，不直接拆任务/写入
        if (
            isProjectPlanningConversation &&
            contextProjectId &&
            !skillSessionDetection?.isActive
        ) {
            try {
                const projectSnapshot = await prisma.project.findFirst({
                    where: {
                        id: contextProjectId,
                        workspaceId,
                        deletedAt: null,
                        status: { not: 'DELETED' },
                    },
                    select: {
                        id: true,
                        name: true,
                        summary: true,
                        description: true,
                        startDate: true,
                        endDate: true,
                        clientId: true,
                        _count: {
                            select: {
                                phases: true,
                                tasks: true,
                                updates: true,
                            },
                        },
                    },
                })

                if (projectSnapshot) {
                    const hasBasicInfo = Boolean(
                        projectSnapshot.summary?.trim() ||
                        projectSnapshot.description?.trim() ||
                        projectSnapshot.startDate ||
                        projectSnapshot.endDate ||
                        projectSnapshot.clientId
                    )
                    const hasExecutionStructure =
                        projectSnapshot._count.phases > 0 ||
                        projectSnapshot._count.tasks > 0 ||
                        projectSnapshot._count.updates > 0
                    const isBlankProject = !hasBasicInfo && !hasExecutionStructure

                    if (isBlankProject) {
                        shouldDisableToolsForPlanningOnboarding = true
                        systemPrompt += `

## 项目规划首轮沟通规则（强制）
- 当前项目「${projectSnapshot.name}」仍是空白项目（无描述、无阶段、无任务）。
- 你已经知道这是空白项目，本轮**不要**再调用 \`getProjectDetail\`，也**不要**说“我先查看项目详情/我先了解一下项目情况”。
- 本轮目标是先收集需求并输出规划草案，禁止直接执行创建或拆解。
- 本轮禁止调用：createProject、updateProject、manageProjectPhases、batchManageTasks、createTask。
- 临时蓝图工具仍可使用：如果用户已给出项目名称、周期、启动时间或明确范围，必须直接调用 \`generateProjectPlan\` 生成包含阶段和任务时间的完整临时蓝图。
- 只有当用户信息不足以形成阶段和任务时，才直接向用户提出 1-2 个具体问题，至少包含一个问号。
- 优先收集：项目目标、时间周期、关键阶段（可用合理假设补全）。
- 如果用户当前消息信息不足，就先追问；如果用户当前消息已经很具体，就生成临时蓝图并询问是否需要调整或应用规划。
- 不要只陈述你的下一步打算，必须给用户一个明确可回复的问题或规划草案。
`
                        console.log('[Chat API] 🛡️ Planning onboarding mode enabled', {
                            projectId: projectSnapshot.id,
                            projectName: projectSnapshot.name,
                            mode: 'project-manager',
                        })
                    }
                }
            } catch (err) {
                console.error('[Chat API] Failed to evaluate planning onboarding guard:', err)
            }
        }

        // 当 activeSkillId 是 doc-assistant 时，检测确认状态
        if (activeSkillId === 'doc-assistant') {
            const confirmationResult = detectDocAssistantConfirmationState(
                messages as any[],
                userMessageContent
            )

            console.log('[Chat API] 📋 Doc-Assistant Confirmation State:', {
                state: confirmationResult.state,
                shouldDisableTools: confirmationResult.shouldDisableTools,
                reason: confirmationResult.reason,
            })

            shouldDisableToolsForConfirmation = confirmationResult.shouldDisableTools

            // 将确认状态附加到 skillSessionDetection（可选，用于调试）
            if (skillSessionDetection) {
                skillSessionDetection.confirmationState = confirmationResult.state
                skillSessionDetection.shouldDisableTools = confirmationResult.shouldDisableTools
            }
        }

        // 🆕 Phase 5: 注入 Skill 恢复上下文
        if (routerResult?.context?.skillResumeContext) {
            console.log('[Chat API] 🔄 Injecting skill resume context')
            systemPrompt += `\n\n${routerResult.context.skillResumeContext}`
        }

        // ============================================
        // Step 7: 准备工具集
        // ============================================

        const activeEnterpriseLibraryAgentType = resolveEnterpriseLibraryAgentType(activeRole?.id, legacyAgentType)

        // 构建工具执行上下文
        const toolContext: ToolExecutionContext = {
            userId,  // 已在入口处验证，必定存在
            workspaceId,
            agentType: activeEnterpriseLibraryAgentType ?? undefined,
            workspaceRole,  // 用户在工作区中的角色
            sessionId: activeSessionId || undefined,
            metadata: {
                turnId: activeTurnId,
                operationScope: currentOperationScope,
                previousOperationScope: lastOperationScope,
                turnExplicitTargets: explicitTargets,
                userMessage: userMessageContent,
                activeSkillId,
                activeRoleId: activeRole?.id,
                enterpriseLibraryAgentType: activeEnterpriseLibraryAgentType ?? undefined,
                legacyEnterpriseLibraryAgentType: legacyEnterpriseLibraryAgentType ?? undefined,
                planningSession: planningSession as PlanningSession | undefined,
            },
        }

        // 转换并注册 task tools
        const adaptedTaskTools = adaptToolDefinitions(taskTools, toolContext)

        // 转换并注册 project tools
        const adaptedProjectTools = adaptToolDefinitions(projectTools, toolContext)

        // 转换并注册 document tools
        const adaptedDocumentTools = adaptToolDefinitions(documentTools, toolContext)

        // 转换并注册 search tools
        const adaptedSearchTools = adaptToolDefinitions(searchTools, toolContext)

        // 转换并注册 scheduling tools
        const adaptedSchedulingTools = adaptToolDefinitions(schedulingTools, toolContext)

        // 转换并注册 undo tools
        const adaptedUndoTools = adaptToolDefinitions(undoTools, toolContext)

        // 所有可用工具
        const allAvailableTools = {
            ...memoryTools,
            ...adaptedTaskTools,
            ...adaptedProjectTools,
            ...adaptedDocumentTools,
            ...adaptedSearchTools,
            ...adaptedSchedulingTools,
            ...adaptedUndoTools,
        }

        // 根据执行计划筛选工具
        let allTools = { ...allAvailableTools }

        if (executionPlan) {
            const relevantToolNames = new Set<string>()

            // 根据执行计划类型确定相关工具
            if (executionPlan.type === 'atomic' && executionPlan.atomicSteps) {
                // 原子操作：只使用计划中指定的工具
                executionPlan.atomicSteps.forEach(step => {
                    relevantToolNames.add(step.tool)
                })
            } else if (executionPlan.type === 'sub_agent' && executionPlan.subAgent?.tools) {
                // Sub-Agent 模式：使用角色配置的工具
                executionPlan.subAgent.tools.forEach(tool => {
                    relevantToolNames.add(tool)
                })
            } else if (executionPlan.type === 'skill' && executionPlan.skill) {
                // 技能模式：只使用 Skill 定义中指定的工具
                // 不再保留所有工具，避免 AI 调用嵌套的 skill_ 工具
                // 优先使用 activeSkillContext.tools（从 SKILL.md 加载）
                const skillTools = activeSkillContext?.tools
                const executionPlanSkillTools = executionPlan.skill?.tools
                const effectiveSkillTools = executionPlanSkillTools && executionPlanSkillTools.length > 0
                    ? executionPlanSkillTools
                    : skillTools
                if (effectiveSkillTools && effectiveSkillTools.length > 0) {
                    console.log('[Chat API] 🛠️ Skill Tools: Using skill-defined tools:', effectiveSkillTools)
                    effectiveSkillTools.forEach(tool => {
                        // 排除 skill_ 开头的工具（这些是嵌套 skill 工具）
                        if (!tool.startsWith('skill_')) {
                            relevantToolNames.add(tool)
                        }
                    })
                } else {
                    console.log('[Chat API] 🛠️ Skill Tools: No skill-defined tools, using base tools (excluding skill_)')
                    // 如果 Skill 没有定义工具，使用基础工具集（排除 skill_ 工具）
                    Object.keys(allAvailableTools).forEach(tool => {
                        if (!tool.startsWith('skill_')) {
                            relevantToolNames.add(tool)
                        }
                    })
                }
            } else if (executionPlan.type === 'hybrid' && executionPlan.atomicSteps) {
                // 混合模式：使用计划中的工具 + 查询工具
                executionPlan.atomicSteps.forEach(step => {
                    relevantToolNames.add(step.tool)
                })
                // 添加查询相关工具
                relevantToolNames.add('queryTasks')
                relevantToolNames.add('queryProjects')
                relevantToolNames.add('getTaskDetail')
                relevantToolNames.add('getProjectDetail')
            }

            // 如果有相关工具，则筛选；否则使用全部工具
            if (relevantToolNames.size > 0) {
                // 始终保留 memory 工具
                relevantToolNames.add('rememberUserFact')
                relevantToolNames.add('getUserPreferences')
                relevantToolNames.add('forgetUserFact')

                if (
                    activeRole?.id === 'project-manager'
                    || (executionPlan.type === 'sub_agent' && executionPlan.subAgent?.roleId === 'project-manager')
                ) {
                    relevantToolNames.add('rememberProjectManagerMemory')
                    relevantToolNames.add('getProjectManagerMemories')
                }

                const filteredTools: typeof allAvailableTools = {} as typeof allAvailableTools
                for (const [name, tool] of Object.entries(allAvailableTools)) {
                    if (relevantToolNames.has(name)) {
                        (filteredTools as Record<string, typeof tool>)[name] = tool
                    }
                }
                allTools = filteredTools
            }
        }

        allTools = filterPlanningOnboardingTools(allTools, shouldDisableToolsForPlanningOnboarding)
        allTools = filterPrematureProjectBlueprintApplyTool(allTools, userMessageContent)

        // ============================================
        // Step 8: Stream Response
        // ============================================

        try {
            // 对于明确的原子执行计划：仅在第 1 步强制调用指定工具，后续步骤禁用工具，
            // 避免在多步执行中重复调用（例如 stepCountIs(5) 导致创建 5 次）。
            const forcedAtomicToolName = (() => {
                if (executionPlan?.type === 'atomic' && executionPlan.atomicSteps?.length === 1) {
                    const toolName = executionPlan.atomicSteps[0].tool

                    // createTask：只有在用户消息里包含可用标题时才强制执行，避免“新建任务”这种缺标题场景误创建
                    if (toolName === 'createTask') {
                        const normalized = (userMessageContent || '').trim()
                        const isCommandOnly = /^(创建|新建|添加|建个)\s*(一个)?\s*任务[。！!？?，,]*$/.test(normalized)
                        if (isCommandOnly) return null
                    }

                    return toolName
                }
                return null
            })()

            // 🔧 FIX: 当 skill 有工具需要 function calling 时，禁用 thinking 模式
            // Qwen thinking 会输出 XML 格式的 <tool_call> 标签，DeepSeek V4 thinking
            // 也会增加路由/工具调用延迟，因此工具链默认走非 thinking。
            const hasSkillTools = hasExecutionPlanTools({
                activeSkillTools: activeSkillContext?.tools,
                executionPlanSkillTools: executionPlan?.skill?.tools,
                executionPlanSubAgentTools: executionPlan?.subAgent?.tools,
            })
            const allowExtendedToolRun = Boolean(activeSkillId || activeRole?.id === 'project-manager')
            const providerOptions = getModelProviderOptions(modelName, modelRole, hasSkillTools)

            const result = await streamText({
                model,
                system: systemPrompt,
                messages: processedMessages,
                tools: allTools,
                // 🆕 根据 Doc-Assistant 确认机制动态控制 toolChoice
                // 如果需要禁用工具（等待用户确认），则设置为 'none'
                toolChoice: shouldDisableToolsForConfirmation
                    ? 'none'
                    : 'auto',
                prepareStep: forcedAtomicToolName
                    ? ({ stepNumber }) => {
                        // stepNumber 是 0-based（第 1 步为 0）
                        if (stepNumber === 0) {
                            return {
                                system: `${systemPrompt}\n\n## 重要\n- 仅调用一次 ${forcedAtomicToolName} 工具，不要重复调用\n- 工具执行成功后停止`,
                                toolChoice: { type: 'tool', toolName: forcedAtomicToolName as any } as any,
                                activeTools: [forcedAtomicToolName as any] as any,
                            }
                        }
                        return { toolChoice: 'none' }
                    }
                    : undefined,
                // 原子单步计划最多跑 2 步（1 次工具 + 1 次文本确认），避免重复执行
                // 规划/Skill 模式需要更多步数支持多工具调用
                stopWhen: [stepCountIs(forcedAtomicToolName ? 2 : (allowExtendedToolRun ? 10 : 5))],
                temperature: 0.3,
                frequencyPenalty: 1.0,
                presencePenalty: 0.6,
                providerOptions,
            })

            // 构建流式响应
            const encoder = new TextEncoder()

            // 🆕 工具结果增强函数 - 为模型提供更明确的提示
            function enhanceToolResultForModel(result: any): any {
                if (result && typeof result === 'object' && 'success' in result) {
                    // 如果有任务创建上下文，生成动态建议模板
                    let responseTemplate = result.successMessage || result.message || '操作成功'

                    if (result.success && result.data?._taskCreationContext) {
                        const ctx = result.data._taskCreationContext
                        if (ctx.isSubtask) {
                            responseTemplate = '任务创建成功。建议回复：任务已创建，是否需要继续添加其他子任务？'
                        } else if (ctx.hasProject && ctx.projectName) {
                            responseTemplate = `任务创建成功。建议回复：任务已创建，是否需要继续在「${ctx.projectName}」项目中添加其他任务？`
                        } else if (!ctx.hasProject && !ctx.isSubtask) {
                            responseTemplate = '任务创建成功。建议回复：任务已放入收件箱。（不要添加其他额外建议，除非用户有明确意图）'
                        }
                    }

                    // 🆕 处理里程碑/阶段操作上下文
                    if (result.success && result.data?._phaseOperationContext) {
                        const ctx = result.data._phaseOperationContext
                        if (ctx.action === 'create' && ctx.phaseName) {
                            responseTemplate = `阶段创建成功。建议回复：✓ 成功创建阶段 "${ctx.phaseName}"。需要在该项目中添加其他阶段吗？`
                        } else if (ctx.action === 'update') {
                            responseTemplate = '阶段更新成功。建议回复：✓ 阶段已更新。'
                        } else if (ctx.action === 'delete') {
                            responseTemplate = '阶段删除成功。建议回复：✓ 阶段已删除。'
                        } else if (ctx.action === 'multiple') {
                            responseTemplate = '阶段操作执行成功。建议回复：✓ 阶段操作已完成。'
                        }
                    }

                    if (result.success && result.data?._projectBlueprintApplicationContext) {
                        const ctx = result.data._projectBlueprintApplicationContext
                        const stats = ctx.stats || ctx.blueprintSummary || {}
                        const phaseCount = stats.phasesCreated ?? stats.phaseCount ?? 0
                        const taskCount = stats.tasksCreated ?? stats.taskCount ?? 0
                        const subtaskCount = stats.subtasksCreated ?? stats.subtaskCount ?? 0
                        const projectName = ctx.projectName || '当前项目'
                        responseTemplate = `项目蓝图写入成功。建议回复：✓ 已将规划写入「${projectName}」，已同步 ${phaseCount} 个阶段、${taskCount} 个任务、${subtaskCount} 个子任务。`
                    }

                    return {
                        ...result,
                        // 添加显式的状态标记，让模型更容易理解
                        _modelHint: result.success
                            ? '✅ 操作成功，请确认给用户'
                            : '❌ 操作失败！你的回复必须告知用户失败原因，禁止说成功',
                        _responseTemplate: result.success
                            ? responseTemplate
                            : `[必须使用此模板回复] 操作失败：${result.errorMessage || result.error || result.message || '未知错误'}`,
                        _CRITICAL_INSTRUCTION: result.success
                            ? null
                            : '⚠️ WARNING: success=false，你的下一句话必须包含"失败"或"未能"或"抱歉"，否则是严重错误！',
                    }
                }
                return result
            }

            // 🔧 FIX: 过滤模型泄露的函数调用标记（支持流式分片）
            // 有些模型会把 <function=...><parameter=...> 作为普通文本输出，且可能被拆分到多个 chunk。
            // 这里用“原文缓冲 + 清理后增量输出”避免任何分片泄露到前端。
            const functionCallTagRegex = /<function=[^>]*>\s*(?:<parameter=[^>]*>\s*[\s\S]*?<\/parameter>\s*)*<\/function>/g
            const openFunctionCallRegex = /<function=[^>]*>[\s\S]*$/g
            const parameterTagRegex = /<parameter=[^>]*>\s*[\s\S]*?<\/parameter>/g
            const openParameterTagRegex = /<parameter=[^>]*>[\s\S]*$/g
            const orphanFunctionOrParameterTagsRegex = /<\/?function[^>]*>|<\/?parameter[^>]*>/g
            const trailingPartialTagRegex = /<(?:funct(?:ion(?:=[^>]*)?)?|param(?:eter(?:=[^>]*)?)?|\/funct(?:ion)?|\/param(?:eter)?)$/g

            let rawTextBuffer = ''
            let emittedSanitizedLength = 0

            function sanitizeAssistantText(text: string): string {
                let sanitized = text
                sanitized = sanitized.replace(functionCallTagRegex, '')
                sanitized = sanitized.replace(openFunctionCallRegex, '')
                sanitized = sanitized.replace(parameterTagRegex, '')
                sanitized = sanitized.replace(openParameterTagRegex, '')
                sanitized = sanitized.replace(orphanFunctionOrParameterTagsRegex, '')
                sanitized = sanitized.replace(trailingPartialTagRegex, '')
                // 🔧 FIX: 清理 <tool_call> 标签（qwen3 thinking 模式可能输出）
                sanitized = sanitized.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, '')
                sanitized = sanitized.replace(/<tool_call>[\s\S]*$/g, '')
                sanitized = sanitized.replace(/<\/tool_call>/g, '')
                return sanitized
            }

            // 收集使用的工具名称，用于行为追踪
            const toolsUsed: string[] = []
            // 收集完整响应用于日志
            let fullResponseText = ''
            const toolCallLogs: Array<{ toolCallId?: string; toolName: string; args: any; result?: any }> = []
            const stream = new ReadableStream({
                async start(controller) {
                    try {
                        // 🆕 如果有执行计划且为技能执行类型，先发送 plan 数据
                        if (executionPlan?.type === 'skill' && executionPlan.skill) {
                            // 构建前端需要的 plan 数据格式
                            const planData = {
                                id: `plan_${Date.now()}`,
                                goal: userMessageContent.slice(0, 100),
                                steps: [{
                                    id: 'step_1',
                                    order: 1,
                                    type: 'skill' as const,
                                    target: executionPlan.skill.id,
                                    description: `执行技能: ${executionPlan.skill.id}`,
                                    status: 'running' as const,
                                }],
                                estimatedDuration: 30,
                                confidence: routerResult?.classification?.confidence || 0.8,
                                status: 'running' as const,
                            }
                            controller.enqueue(encoder.encode(`p:${JSON.stringify(planData)}\n`))
                        }


                        for await (const part of result.fullStream) {
                            // 🔍 调试：打印所有 part 类型
                            if (part.type !== 'text-delta') {
                                console.log('[Chat API] 📦 Stream part type:', part.type, (part as any).textDelta?.slice(0, 50) || '')
                            }
                            // 🆕 处理 Qwen Thinking/Reasoning 内容
                            if (part.type === 'reasoning-delta') {
                                const reasoningPart = part as any
                                const reasoningText = reasoningPart.textDelta || reasoningPart.text || ''
                                if (reasoningText) {
                                    // 使用 'r:' 前缀发送 reasoning 内容
                                    controller.enqueue(encoder.encode(`r:${JSON.stringify(reasoningText)}\n`))
                                }
                            } else if (part.type === 'text-delta') {
                                const text = (part as any).text || (part as any).textDelta || ''
                                rawTextBuffer += text

                                const sanitizedText = sanitizeAssistantText(rawTextBuffer)
                                if (sanitizedText.length < emittedSanitizedLength) {
                                    // 清理后长度理论上不应回退；防御性重置避免 slice 异常
                                    emittedSanitizedLength = sanitizedText.length
                                }

                                const safeDelta = sanitizedText.slice(emittedSanitizedLength)
                                if (!safeDelta) continue

                                emittedSanitizedLength = sanitizedText.length
                                fullResponseText += safeDelta
                                controller.enqueue(encoder.encode(`0:${JSON.stringify(safeDelta)}\n`))
                            } else if (part.type === 'tool-call') {
                                const toolPart = part as any
                                // 收集工具名称
                                if (toolPart.toolName && !toolsUsed.includes(toolPart.toolName)) {
                                    toolsUsed.push(toolPart.toolName)
                                }
                                // 记录工具调用日志
                                toolCallLogs.push({
                                    toolCallId: toolPart.toolCallId,
                                    toolName: toolPart.toolName,
                                    args: toolPart.args || toolPart.input,
                                })
                                controller.enqueue(encoder.encode(`9:${JSON.stringify({
                                    toolCallId: toolPart.toolCallId,
                                    toolName: toolPart.toolName,
                                    args: toolPart.args || toolPart.input,
                                })}\n`))
                            } else if (part.type === 'tool-result') {
                                const resultPart = part as any
                                const toolResult = resultPart.result || resultPart.output

                                // 🆕 增强工具结果，为模型提供更明确的提示
                                const enhancedResult = enhanceToolResultForModel(toolResult)

                                // 记录工具结果到日志
                                const logEntry = toolCallLogs.find(t => t.toolCallId === resultPart.toolCallId)
                                    || toolCallLogs.find(t => !t.result)
                                if (logEntry) {
                                    logEntry.result = toolResult
                                }

                                // 🔄 检查是否是 handoff 工具结果
                                if (toolResult && toolResult.handoff) {
                                    controller.enqueue(encoder.encode(`a:${JSON.stringify({
                                        toolCallId: resultPart.toolCallId,
                                        result: enhancedResult,
                                    })}\n`))
                                }
                                // 🆕 检查是否是需要子 Agent 的技能结果
                                else if (toolResult && toolResult.requiresSubAgent) {
                                    // 发送技能结果，前端会渲染技能 UI 并处理子 Agent 流
                                    controller.enqueue(encoder.encode(`a:${JSON.stringify({
                                        toolCallId: resultPart.toolCallId,
                                        result: {
                                            ...enhancedResult,
                                            skillExecution: true,
                                        },
                                    })}\n`))
                                } else {
                                    controller.enqueue(encoder.encode(`a:${JSON.stringify({
                                        toolCallId: resultPart.toolCallId,
                                        result: enhancedResult,
                                    })}\n`))
                                }
                            } else if (part.type === 'finish') {
                                const finishPart = part as any

                                // 兜底：避免出现“执行了工具但完全无文本反馈”的空响应
                                if (!fullResponseText.trim()) {
                                    const fallbackText = buildEmptyResponseFallback({ toolCallLogs })

                                    fullResponseText = fallbackText
                                    controller.enqueue(encoder.encode(`0:${JSON.stringify(fallbackText)}\n`))
                                }

                                // 📝 输出 AI 响应日志
                                console.log('[Chat API] 📤 AI Response:', {
                                    responseText: fullResponseText.slice(0, 200) + (fullResponseText.length > 200 ? '...' : ''),
                                    responseLength: fullResponseText.length,
                                    toolCalls: toolCallLogs.map(t => ({
                                        tool: t.toolName,
                                        args: JSON.stringify(t.args).slice(0, 100) + '...',
                                        success: t.result?.success ?? 'N/A',
                                    })),
                                    finishReason: finishPart.finishReason,
                                    totalLatency: `${Date.now() - requestStartTime}ms`,
                                })

                                // Token 使用量记录
                                if (userId && finishPart.usage && modelInfo) {
                                    logUsageFromSDK(finishPart.usage, {
                                        userId,
                                        workspaceId: workspaceId || undefined,
                                        model: modelName,
                                        provider: modelInfo.provider,
                                        latency: Date.now() - requestStartTime,
                                        source: 'chat',
                                    })
                                }

                                // 行为追踪：记录 AI 交互
                                if (userId && workspaceId) {
                                    trackAIInteraction({
                                        userId,
                                        workspaceId,
                                        intentType: routerResult?.classification.l2 || 'unknown',
                                        toolsUsed: toolsUsed.length > 0 ? toolsUsed : undefined,
                                        skillUsed: executionPlan?.skill?.id,
                                        roleUsed: activeRole?.id,
                                        success: true,
                                        latency: Date.now() - requestStartTime,
                                    })
                                }

                                // ============================================
                                // Step 8: 会话持久化 - 保存助手响应
                                // ============================================
                                if (activeSessionId) {
                                    try {
                                        // 构造工具调用记录
                                        const toolCalls = toolCallLogs.length > 0 ? toolCallLogs.map((log, idx) => ({
                                            id: `call_${Date.now()}_${idx}`,
                                            name: log.toolName,
                                            arguments: log.args
                                        })) : undefined

                                        const toolResults = toolCallLogs.length > 0 ? toolCallLogs.map((log, idx) => ({
                                            callId: `call_${Date.now()}_${idx}`,
                                            name: log.toolName,
                                            result: log.result
                                        })) : undefined

                                        // 保存助手响应
                                        await addMessage({
                                            sessionId: activeSessionId,
                                            turnId: activeTurnId,
                                            role: 'assistant',
                                            content: fullResponseText,
                                            toolCalls: toolCalls,
                                            toolResults: toolResults
                                        })

                                        // 自动生成标题（如果是新会话且只有一轮对话）
                                        if (!requestedSessionId) {
                                            const title = await generateSessionTitle(activeSessionId)
                                            await updateSession(activeSessionId, { title })
                                            console.log('[Chat API] 📝 Updated session title:', title)
                                        }

                                        console.log('[Chat API] 📝 Saved assistant response to session:', activeSessionId)
                                    } catch (persistError) {
                                        console.error('[Chat API] Failed to persist assistant response:', persistError)
                                    }
                                }

                                controller.enqueue(encoder.encode(`d:${JSON.stringify({
                                    finishReason: finishPart.finishReason,
                                    region: regionStack,
                                    // 会话信息
                                    sessionId: activeSessionId,
                                    turnId: activeTurnId,
                                    // 路由层信息
                                    routing: routerResult ? {
                                        l1: routerResult.classification.l1,
                                        l2: routerResult.classification.l2,
                                        confidence: routerResult.classification.confidence,
                                        planType: executionPlan?.type,
                                        routingTime: routerResult.routingTime,
                                    } : null,
                                    // 活动角色信息
                                    activeRole: activeRole ? {
                                        id: activeRole.id,
                                        name: activeRole.name,
                                        displayName: activeRole.displayName,
                                        avatar: activeRole.avatar,
                                    } : null,
                                })}\n`))
                            }
                        }
                        controller.close()
                    } catch (error) {
                        console.error('[Chat API] Stream processing error:', error)
                        controller.error(error)
                    }
                }
            })

            return new Response(stream, {
                headers: {
                    'Content-Type': 'text/plain; charset=utf-8',
                    'Transfer-Encoding': 'chunked',
                },
            })
        } catch (streamError) {
            console.error('[Chat API] Stream error:', streamError)
            throw streamError
        }
    } catch (error) {
        console.error('Chat API Error:', error)

        const errorMessage = error instanceof Error ? error.message : 'Unknown error'

        return new Response(
            JSON.stringify({ error: `AI service error: ${errorMessage}` }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        )
    }
}
