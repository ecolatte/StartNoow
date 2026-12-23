/**
 * Tool Adapter
 * 将自定义 ToolDefinition 转换为 AI SDK 兼容格式
 */

import { tool } from 'ai'
import { z } from 'zod/v4'
import { getScopeProjectId, type OperationScope } from '@/lib/ai/operation-scope'
import type { PlanningSession } from '@/stores/planning-session-store'
import type {
    ToolDefinition,
    ToolParameterDefinition,
    ToolExecutionContext,
    ToolResult,
} from './types'
import {
    buildOperationResult,
    capturePreState,
    isSupportedWriteTool,
    recordAiOperation,
    type OperationPreState,
} from '@/lib/ai/operations'

const IDEMPOTENT_TOOL_NAMES = new Set([
    'createTask',
    'createProject',
    'createDocument',
    'confirmAiEngineeringTaskProposal',
])
const perContextResultCache = new WeakMap<ToolExecutionContext, Map<string, ToolResult>>()
const BLUEPRINT_APPLY_INTENT_REGEX = /写入项目|写进项目|应用规划|应用蓝图|同步结构|同步项目结构|落库|确认创建|确认写入|保存规划|把.*规划.*项目|把.*蓝图.*项目/i
const PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX =
    /写入项目|写进项目|写到项目|应用规划|应用蓝图|同步(?:项目)?结构|同步到项目|落库|确认写入|保存规划|确认创建|创建吧|创建这个项目|按.*创建项目|(?:把|将).*(?:规划|蓝图|阶段|任务).*(?:写入|写进|写到|同步|应用|落库).*(?:项目)?|按(?:这个|此|当前|刚才).*(?:规划|蓝图).*(?:创建|写入|应用|落库)/i

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parseJsonObjectString(value: unknown): unknown {
    if (typeof value !== 'string') {
        return value
    }

    const trimmed = value.trim()
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
        return value
    }

    try {
        const parsed = JSON.parse(trimmed)
        return isRecord(parsed) ? parsed : value
    } catch {
        return value
    }
}

function stripInjectedContext(message: string): string {
    return message
        .replace(/<active_context\b[^>]*\/>\s*/gi, '')
        .trim()
}

function getPlanningSessionFromContext(context: ToolExecutionContext): PlanningSession | null {
    const value = context.metadata?.planningSession
    if (!isRecord(value)) return null
    return value as unknown as PlanningSession
}

function hasActivePlanningSession(context: ToolExecutionContext): boolean {
    const session = getPlanningSessionFromContext(context)
    if (!session) return false
    return !['IDLE', 'PAUSED', 'APPLIED', 'DISCARDED'].includes(session.status)
}

function hasProjectPlanningContext(context: ToolExecutionContext, params: Record<string, unknown>): boolean {
    const operationScope = context.metadata?.operationScope as OperationScope | undefined
    return hasActivePlanningSession(context)
        || Boolean(getScopeProjectId(operationScope))
        || typeof params.projectId === 'string'
        || context.metadata?.activeRoleId === 'project-manager'
        || context.metadata?.activeSkillId === 'project_planning'
}

function validateToolInvocation(
    toolName: string,
    params: Record<string, unknown>,
    context: ToolExecutionContext
): ToolResult | null {
    const userMessage = typeof context.metadata?.userMessage === 'string'
        ? stripInjectedContext(context.metadata.userMessage)
        : ''

    if (toolName === 'applyProjectBlueprint' && userMessage && !PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX.test(userMessage)) {
        return {
            success: false,
            message: '已拦截过早的项目蓝图写入',
            errorMessage: '当前对话还没有收到用户明确的“写入项目/应用规划/落库/同步到项目”指令，不能把临时蓝图写入正式项目。请继续使用蓝图工具调整规划，或先向用户确认是否写入。',
            error: 'Rejected applyProjectBlueprint without explicit user apply confirmation',
            data: {
                rejectedTool: 'applyProjectBlueprint',
                requiredUserIntent: 'explicit_project_blueprint_apply_confirmation',
                reason: 'missing_explicit_apply_confirmation',
            },
        }
    }

    if (toolName !== 'createTask') {
        return null
    }

    const title = typeof params.title === 'string' ? params.title.trim() : ''
    const looksLikeBlueprintApply =
        BLUEPRINT_APPLY_INTENT_REGEX.test(title) ||
        BLUEPRINT_APPLY_INTENT_REGEX.test(userMessage)

    if (!looksLikeBlueprintApply || !hasProjectPlanningContext(context, params)) {
        return null
    }

    return {
        success: false,
        message: '已拦截错误的任务创建调用',
        errorMessage: '这是项目规划写入意图，不能创建名为“写入项目/应用规划”的任务。请改用 applyProjectBlueprint 写入完整项目蓝图；如果只是调整蓝图内容，请使用蓝图专用工具。',
        error: 'Rejected createTask for project blueprint apply intent',
        data: {
            rejectedTool: 'createTask',
            requiredTool: 'applyProjectBlueprint',
            reason: 'project_blueprint_apply_intent',
        },
    }
}

function injectUndoMetadata(
    result: ToolResult,
    operation: { id: string; undoWindowEndsAt: Date | null }
): ToolResult {
    const undoPayload = {
        operationId: operation.id,
        undoable: true,
        undoWindowEndsAt: operation.undoWindowEndsAt,
    }

    if (isRecord(result.data)) {
        return {
            ...result,
            data: {
                ...result.data,
                _undo: undoPayload,
            },
        }
    }

    return result
}

/**
 * 将 ToolParameterDefinition 转换为 Zod schema
 */
function parameterToZod(param: ToolParameterDefinition): z.ZodTypeAny {
    let schema: z.ZodTypeAny

    switch (param.type) {
        case 'string':
            schema = z.string()
            break
        case 'number':
            schema = z.number()
            break
        case 'boolean':
            schema = z.boolean()
            break
        case 'enum':
            if (param.enum && param.enum.length > 0) {
                schema = z.enum(param.enum as [string, ...string[]])
            } else {
                schema = z.string()
            }
            break
        case 'array':
            if (param.items) {
                schema = z.array(parameterToZod(param.items))
            } else {
                schema = z.array(z.unknown())
            }
            break
        case 'object':
            if (param.properties) {
                const shape: Record<string, z.ZodTypeAny> = {}
                for (const [key, propDef] of Object.entries(param.properties)) {
                    shape[key] = propDef.required
                        ? parameterToZod(propDef)
                        : parameterToZod(propDef).optional()
                }
                schema = z.object(shape)
            } else {
                schema = z.record(z.string(), z.unknown())
            }
            break
        default:
            schema = z.unknown()
    }

    // 添加描述
    if (param.description) {
        schema = schema.describe(param.description)
    }

    return schema
}

/**
 * 将 ToolDefinition 转换为 AI SDK 的 tool
 */
export function adaptToolDefinition(
    toolDef: ToolDefinition,
    context: ToolExecutionContext
) {
    // 构建参数 schema
    const shape: Record<string, z.ZodTypeAny> = {}

    for (const [key, paramDef] of Object.entries(toolDef.parameters)) {
        const zodSchema = parameterToZod(paramDef)
        // 某些参数可以从 ToolExecutionContext 自动注入（避免模型必须显式传入导致不调用工具）
        const canInjectFromContext =
            (key === 'workspaceId' && !!context.workspaceId) ||
            (key === 'userId' && !!context.userId)

        shape[key] = paramDef.required && !canInjectFromContext
            ? zodSchema
            : zodSchema.optional()
    }

    const parametersSchema = z.preprocess(parseJsonObjectString, z.object(shape))

    const stableSerialize = (value: unknown): string => {
        if (value === null || typeof value !== 'object') return JSON.stringify(value)
        if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`
        const obj = value as Record<string, unknown>
        const keys = Object.keys(obj).sort()
        return `{${keys.map(k => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`
    }

    return tool({
        description: toolDef.description,
        inputSchema: parametersSchema,
        execute: async (params: z.infer<typeof parametersSchema>): Promise<ToolResult> => {
            try {
                const normalizedParams = parseJsonObjectString(params)
                if (!isRecord(normalizedParams)) {
                    return {
                        success: false,
                        message: '工具参数格式无效',
                        errorMessage: '工具参数格式无效：请传入 JSON 对象参数',
                        error: 'Invalid tool argument shape',
                    }
                }

                const enrichedParams: Record<string, unknown> = { ...normalizedParams }
                const trackableWriteTool = isSupportedWriteTool(toolDef.name)

                // 将上下文中的标识自动注入到参数中
                if ('workspaceId' in toolDef.parameters && enrichedParams.workspaceId == null) {
                    enrichedParams.workspaceId = context.workspaceId
                }
                if ('userId' in toolDef.parameters && enrichedParams.userId == null) {
                    enrichedParams.userId = context.userId
                }
                if ('projectId' in toolDef.parameters && enrichedParams.projectId == null) {
                    const operationScope = context.metadata?.operationScope as OperationScope | undefined
                    const scopedProjectId = getScopeProjectId(operationScope)
                    if (scopedProjectId) {
                        enrichedParams.projectId = scopedProjectId
                    }
                }
                if ('sourcePlanningSessionId' in toolDef.parameters && enrichedParams.sourcePlanningSessionId == null) {
                    const planningSession = getPlanningSessionFromContext(context)
                    if (planningSession?.id) {
                        enrichedParams.sourcePlanningSessionId = planningSession.id
                    }
                }

                const invocationError = validateToolInvocation(toolDef.name, enrichedParams, context)
                if (invocationError) {
                    return invocationError
                }

                const runTool = async (): Promise<ToolResult> => {
                    let preState: OperationPreState | null = null

                    if (trackableWriteTool) {
                        preState = await capturePreState(toolDef.name, enrichedParams, context)
                    }

                    const result = await toolDef.execute(enrichedParams, context)

                    if (!trackableWriteTool || !result.success) {
                        return result
                    }

                    const operationBuild = buildOperationResult(
                        toolDef.name,
                        enrichedParams,
                        result as unknown as Record<string, any>,
                        preState,
                        context
                    )

                    if (!operationBuild) {
                        return result
                    }

                    try {
                        const operation = await recordAiOperation({
                            userId: context.userId,
                            workspaceId: context.workspaceId,
                            sessionId: context.sessionId,
                            turnId: typeof context.metadata?.turnId === 'string' ? context.metadata.turnId : undefined,
                            toolName: toolDef.name,
                            undoable: operationBuild.undoable,
                            metadata: operationBuild.metadata,
                            mutations: operationBuild.mutations,
                        })

                        if (!operation.undoable) {
                            return result
                        }

                        return injectUndoMetadata(result, operation)
                    } catch (recordError) {
                        console.error(`[Tool Adapter] Failed to record operation: ${toolDef.name}`, recordError)
                        return result
                    }
                }

                // 同一请求上下文内对“创建类工具”的完全相同入参做幂等去重，防止模型/多步循环重复调用导致重复创建。
                if (IDEMPOTENT_TOOL_NAMES.has(toolDef.name)) {
                    const cache = perContextResultCache.get(context) ?? new Map<string, ToolResult>()
                    perContextResultCache.set(context, cache)

                    const cacheKey = `${toolDef.name}:${stableSerialize(enrichedParams)}`
                    const cached = cache.get(cacheKey)
                    if (cached) return cached

                    const result = await runTool()
                    if (result.success) cache.set(cacheKey, result)
                    return result
                }

                return runTool()
            } catch (error) {
                console.error(`[Tool Adapter] Tool error: ${toolDef.name}`, error)
                return {
                    success: false,
                    message: '工具执行失败',
                    error: error instanceof Error ? error.message : String(error),
                }
            }
        },
    })
}

/**
 * 批量转换工具定义
 */
export function adaptToolDefinitions(
    toolDefs: ToolDefinition[],
    context: ToolExecutionContext
): Record<string, ReturnType<typeof adaptToolDefinition>> {
    const tools: Record<string, ReturnType<typeof adaptToolDefinition>> = {}

    for (const toolDef of toolDefs) {
        tools[toolDef.name] = adaptToolDefinition(toolDef, context)
    }

    return tools
}
