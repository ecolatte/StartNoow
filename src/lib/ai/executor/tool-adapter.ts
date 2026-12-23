/**
 * Tool Adapter
 * 工具执行适配器 - 将现有工具系统适配到 ReAct Executor
 * 
 * 功能：
 * 1. 将 tools/atomic/* 中的工具注册到执行器
 * 2. 提供统一的工具执行接口
 * 3. 支持 Skill 执行
 */

import { ContextBundle } from '../router/types'

// ============================================
// Types
// ============================================

/**
 * 工具执行函数类型
 */
export type ToolExecutorFn = (
    action: string,
    params: Record<string, unknown>
) => Promise<unknown>

/**
 * 工具注册表项
 */
export interface ToolRegistryEntry {
    name: string
    description: string
    execute: (params: Record<string, unknown>, context: ToolExecutionContext) => Promise<unknown>
}

/**
 * 工具执行上下文
 */
export interface ToolExecutionContext {
    userId: string
    workspaceId: string
    pageContext?: {
        path: string
        type: string
        activeEntityId?: string
        activeEntityType?: string
    }
    mentions?: Array<{
        type: string
        id: string
        name: string
    }>
}

// ============================================
// Tool Registry
// ============================================

const toolRegistry = new Map<string, ToolRegistryEntry>()
let isInitialized = false

/**
 * 注册工具
 */
export function registerTool(entry: ToolRegistryEntry): void {
    toolRegistry.set(entry.name, entry)
}

/**
 * 批量注册工具
 */
export function registerTools(entries: ToolRegistryEntry[]): void {
    for (const entry of entries) {
        toolRegistry.set(entry.name, entry)
    }
}

/**
 * 获取已注册的工具
 */
export function getRegisteredTool(name: string): ToolRegistryEntry | undefined {
    return toolRegistry.get(name)
}

/**
 * 获取所有已注册工具
 */
export function getAllRegisteredTools(): ToolRegistryEntry[] {
    return Array.from(toolRegistry.values())
}

/**
 * 获取所有已注册工具名称
 */
export function getRegisteredToolNames(): string[] {
    return Array.from(toolRegistry.keys())
}

/**
 * 检查工具是否已注册
 */
export function isToolRegistered(name: string): boolean {
    return toolRegistry.has(name)
}

// ============================================
// Context Conversion
// ============================================

/**
 * 将 ContextBundle 转换为 ToolExecutionContext
 */
export function convertToToolContext(context: ContextBundle): ToolExecutionContext {
    return {
        userId: context.user.id,
        workspaceId: context.workspace.id,
        pageContext: {
            path: context.page.path,
            type: context.page.type,
            activeEntityId: context.page.activeEntity?.id,
            activeEntityType: context.page.activeEntity?.type,
        },
        mentions: context.mentions?.map(m => ({
            type: m.type,
            id: m.id,
            name: m.name,
        })),
    }
}

// ============================================
// Tool Executor Factory
// ============================================

/**
 * 创建工具执行函数
 * 用于传递给 ReActExecutor
 */
export function createToolExecutor(context: ContextBundle): ToolExecutorFn {
    const toolContext = convertToToolContext(context)

    return async (action: string, params: Record<string, unknown>): Promise<unknown> => {
        const tool = toolRegistry.get(action)

        if (!tool) {
            throw new Error(`Tool not found: ${action}. Available tools: ${getRegisteredToolNames().join(', ')}`)
        }

        try {
            console.log(`[ToolAdapter] Executing tool: ${action}`, { params })
            const result = await tool.execute(params, toolContext)
            console.log(`[ToolAdapter] Tool completed: ${action}`, { success: true })
            return result
        } catch (error) {
            console.error(`[ToolAdapter] Tool execution failed: ${action}`, error)
            throw error
        }
    }
}

// ============================================
// Tool Registry Initialization
// ============================================

/**
 * 初始化工具注册表
 * 从 tools/atomic/* 加载所有工具并注册
 */
export async function initializeToolRegistry(): Promise<void> {
    if (isInitialized) {
        return
    }

    try {
        // 动态导入工具模块以避免循环依赖
        const { allAtomicTools } = await import('../tools')

        // 将 ToolDefinition 转换为 ToolRegistryEntry 并注册
        for (const toolDef of allAtomicTools) {
            const entry: ToolRegistryEntry = {
                name: toolDef.name,
                description: toolDef.description,
                execute: async (params, context) => {
                    // 调用工具的 execute 函数
                    return toolDef.execute(params as never, context)
                },
            }
            registerTool(entry)
        }

        isInitialized = true
        console.log(`[ToolAdapter] Registered ${toolRegistry.size} tools: ${getRegisteredToolNames().join(', ')}`)
    } catch (error) {
        console.error('[ToolAdapter] Failed to initialize tool registry:', error)
        throw error
    }
}

/**
 * 重置工具注册表（用于测试）
 */
export function resetToolRegistry(): void {
    toolRegistry.clear()
    isInitialized = false
}

// ============================================
// Built-in Tool Registration (Legacy)
// ============================================

/**
 * 初始化内置工具
 * @deprecated 使用 initializeToolRegistry 代替
 */
export async function initializeBuiltinTools(): Promise<void> {
    return initializeToolRegistry()
}

// ============================================
// Skill Executor Factory
// ============================================

/**
 * 创建技能执行函数
 * 用于执行 Skill 类型的动作
 */
export function createSkillExecutor(context: ContextBundle): ToolExecutorFn {
    return async (skillId: string, params: Record<string, unknown>): Promise<unknown> => {
        try {
            // 动态导入以避免循环依赖
            const { getSkillById, getSkillPrompt } = await import('../skills/loader')

            const skill = getSkillById(skillId)
            if (!skill) {
                throw new Error(`Skill not found: ${skillId}`)
            }

            const mode = skill.metadata.mode || 'agent'
            console.log(`[ToolAdapter] Executing skill: ${skillId}`, { params, mode })

            // 根据技能模式执行
            if (mode === 'instruction') {
                // Instruction 模式：加载 Prompt 并返回
                const prompt = getSkillPrompt(skillId, params)
                return {
                    skillId,
                    mode: 'instruction',
                    prompt,
                    params,
                }
            }

            // Agent 模式：需要进一步处理（由上层处理）
            return {
                skillId,
                mode: 'agent',
                skill,
                params,
                executed: true,
            }
        } catch (error) {
            console.error(`[ToolAdapter] Skill execution failed: ${skillId}`, error)
            throw error
        }
    }
}

// ============================================
// Combined Executor Factory
// ============================================

/**
 * 创建组合执行函数
 * 自动识别 Tool 和 Skill 并执行
 */
export function createCombinedExecutor(context: ContextBundle): ToolExecutorFn {
    const toolExecutor = createToolExecutor(context)
    const skillExecutor = createSkillExecutor(context)

    return async (action: string, params: Record<string, unknown>): Promise<unknown> => {
        // 检查是否为技能（以 skill- 或 expert- 开头，或包含 -planner, -assistant 等后缀）
        const isSkill = action.startsWith('skill-') ||
            action.startsWith('expert-') ||
            action.includes('-planner') ||
            action.includes('-assistant') ||
            action.includes('-analyzer')

        if (isSkill) {
            return skillExecutor(action, params)
        }

        // 检查是否为已注册的工具
        if (toolRegistry.has(action)) {
            return toolExecutor(action, params)
        }

        // 如果未注册，尝试初始化后再执行
        if (!isInitialized) {
            await initializeToolRegistry()
            if (toolRegistry.has(action)) {
                return toolExecutor(action, params)
            }
        }

        // 默认尝试作为技能执行
        console.warn(`[ToolAdapter] Action "${action}" not found in tool registry, trying as skill`)
        return skillExecutor(action, params)
    }
}
