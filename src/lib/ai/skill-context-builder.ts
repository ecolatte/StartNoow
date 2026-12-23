/**
 * Skill Context Builder
 * 
 * 职责：
 * 1. 加载 Skill 定义
 * 2. 根据 Skill 配置选择合适的模型
 * 3. 生成 Skill 扩展 Prompt
 * 4. 准备 Skill 执行所需的上下文
 */

import { getSkillById, getSkillPrompt, type LoadedSkill } from './skills/loader'
import { ModelRole, getModelInfo, resolveModelForRole } from './config'

export interface SkillContext {
    skillId: string
    /** 技能定义的原始元数据 */
    skill: LoadedSkill
    /** 选定的模型名称 */
    modelName: string
    /** 选定的模型角色 */
    modelRole: ModelRole
    /** 要注入 System Prompt 的 Skill 指令 */
    systemPromptExtension: string
    /** Skill 绑定的工具列表 */
    tools: string[]
    /** 用户传入的参数 */
    parameters: Record<string, unknown>
}

/**
 * 构建 Skill 执行上下文
 * 
 * @param skillId 技能 ID
 * @param userParams 用户参数
 * @returns SkillContext 或 null (如果从未找到 Skill)
 */
export function buildSkillContext(
    skillId: string,
    userParams: Record<string, unknown> = {}
): SkillContext | null {
    // 1. 加载 Skill 定义
    const skill = getSkillById(skillId)
    if (!skill) {
        console.warn(`[SkillContextBuilder] Skill not found: ${skillId}`)
        return null
    }

    // 2. 选择模型策略
    // 优先级: modelConfig.name > modelRole > default (reasoning)
    let modelRole: ModelRole = skill.metadata.modelRole || 'reasoning'
    let modelName: string

    if (skill.metadata.modelConfig?.name) {
        // 如果直接指定了模型名
        modelName = skill.metadata.modelConfig.name
    } else {
        // 否则使用角色对应的模型，并按配置 fallback 到可用模型
        const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
        modelName = resolveModelForRole(stack, modelRole)
    }

    // 3. 生成 Prompt 扩展
    // 将用户参数注入到 Skill 的 Prompt 模板中
    const systemPromptExtension = getSkillPrompt(skillId, userParams)

    if (!systemPromptExtension) {
        console.warn(`[SkillContextBuilder] Failed to generate prompt for skill: ${skillId}`)
        return null
    }

    return {
        skillId,
        skill,
        modelName,
        modelRole,
        systemPromptExtension,
        tools: skill.metadata.tools || [],
        parameters: userParams,
    }
}

/**
 * 获取 Skill 推荐的模型配置
 * 用于在 Chat API 中动态创建模型实例
 */
export function getSkillModelConfig(skillContext: SkillContext): any | null {
    const info = getModelInfo(skillContext.modelName)

    if (!info) return null

    return {
        ...info,
        // 如果 Skill 指定了特定参数，可以在这里覆盖 (暂未实现完全的参数覆盖)
        temperature: skillContext.skill.metadata.modelConfig?.temperature
    }
}
