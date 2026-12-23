/**
 * Skill Loader
 * 从 Markdown 文件动态加载技能定义
 * 
 * 灵感来源：Anthropic MCP Agent Skills
 * 
 * 文件格式：
 * - YAML Frontmatter: 技能元数据（name, description, parameters, tools...）
 * - Markdown Body: System Prompt 模板（支持 {{variable}} 占位符）
 */

import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import { z } from 'zod/v4'

// ============================================
// Types
// ============================================

/**
 * Artifact 定义（参考 Anthropic Agent Skills 规范）
 */
export interface ArtifactDefinition {
    /** Artifact 类型标识 */
    type: string
    /** 显示名称 */
    displayName?: string
    /** Schema 定义（简化版，用于提示 LLM） */
    schema?: Record<string, unknown>
    /** 或者引用外部 schema 文件 */
    schemaFile?: string
}

/**
 * 知识库绑定配置
 */
export interface KnowledgeConfig {
    /** 绑定的知识库 ID 列表 */
    context?: string[]
    /** 搜索范围：restricted(仅绑定的) | global(全局) */
    searchScope?: 'restricted' | 'global'
    /** 是否自动注入相关上下文 */
    autoInject?: boolean
}

/**
 * 参数定义（来自 YAML）
 */
export interface ParameterDefinition {
    type: 'string' | 'number' | 'boolean' | 'array'
    required?: boolean
    description?: string
    default?: unknown
    enum?: string[]
}

/**
 * UI 配置
 */
export interface SkillUIConfig {
    component?: string
    showInChat?: boolean
}

/**
 * 技能类型
 */
export type SkillType = 'execution' | 'expert'

/**
 * 角色人设配置（用于 Expert Skill）
 */
export interface RolePersonaConfig {
    tone: 'professional' | 'friendly' | 'technical' | 'conversational'
    communicationStyle?: 'structured' | 'conversational' | 'detailed'
    traits?: string[]
}

/**
 * 角色配置（用于 Expert Skill）
 */
export interface RoleConfig {
    displayName: string
    avatar?: string
    persona: RolePersonaConfig
}

/**
 * 对话配置（用于 Expert Skill）
 */
export interface ConversationConfig {
    mode: 'multi_turn' | 'single_turn'
    maxTurns?: number
    keepContext?: boolean
    contextWindow?: number
}

/**
 * 技能元数据（来自 YAML Frontmatter）
 * 参考 Anthropic Agent Skills 规范设计
 */
export interface SkillMetadata {
    name: string
    displayName: string
    description: string
    version?: string
    author?: string
    triggers?: string[]
    parameters: Record<string, ParameterDefinition>
    tools?: string[]
    ui?: SkillUIConfig
    estimatedDuration?: number
    tags?: string[]
    /** 模型角色：router(快速响应) | reasoning(深度推理) | vision(多模态) | thinking(深度思考) */
    modelRole?: 'router' | 'reasoning' | 'vision' | 'thinking'
    /** 模型高级配置 (可选) */
    modelConfig?: {
        name?: string          // 直接指定模型名
        temperature?: number   // 温度参数
        maxTokens?: number     // 最大输出 token
    }
    /** 执行模式：agent(启动子智能体) | instruction(返回指令给主智能体) */
    mode?: 'agent' | 'instruction'
    /** Artifact 定义列表 */
    artifacts?: ArtifactDefinition[]
    /** 知识库绑定配置 */
    knowledge?: KnowledgeConfig

    // ======== Expert Skill 扩展字段 ========
    /** 技能类型：execution(执行型) | expert(专家对话型) */
    type?: SkillType
    /** 角色配置（仅 Expert Skill） */
    role?: RoleConfig
    /** 对话配置（仅 Expert Skill） */
    conversation?: ConversationConfig
    /** 可调用的其他技能（Expert Skill 可调用其他 Skill） */
    skills?: string[]
}

/**
 * StartNoow 专有 Skill 扩展配置。
 *
 * 通用 SKILL.md 保持可移植；UI、运行模式、RAG、Artifact 等平台语义放到
 * 同目录可选 startnoow.json，或未来的数据库 registry 中。
 */
export interface StartNoowSkillConfig {
    displayName?: string
    category?: string
    triggers?: string[]
    parameters?: Record<string, ParameterDefinition>
    tools?: string[]
    allowedTools?: string[]
    ui?: SkillUIConfig
    estimatedDuration?: number
    tags?: string[]
    modelRole?: SkillMetadata['modelRole']
    modelConfig?: SkillMetadata['modelConfig']
    mode?: SkillMetadata['mode']
    artifacts?: ArtifactDefinition[]
    knowledge?: KnowledgeConfig
    type?: SkillType
    role?: RoleConfig
    conversation?: ConversationConfig
    skills?: string[]
    runtimeDefaults?: {
        mode?: SkillMetadata['mode']
        modelRole?: SkillMetadata['modelRole']
        modelConfig?: SkillMetadata['modelConfig']
    }
    [key: string]: unknown
}

/**
 * 完整的技能定义（元数据 + Prompt 模板）
 */
export interface LoadedSkill {
    /** 技能 ID（文件名，不含扩展名） */
    id: string
    /** 元数据 */
    metadata: SkillMetadata
    /** System Prompt 模板（Markdown Body） */
    promptTemplate: string
    /** 文件路径 */
    filePath: string
    /** 包目录（packages/<id>） */
    packageDir?: string
    /** StartNoow 专有扩展配置来源 */
    startnoowConfig?: StartNoowSkillConfig
    /** 加载时间 */
    loadedAt: Date
}

/**
 * 技能缓存
 */
interface SkillCache {
    skills: Map<string, LoadedSkill>
    lastLoaded: Date | null
}

// ============================================
// Constants
// ============================================

/** 简单技能目录 (向后兼容) */
const SKILLS_DIR = path.join(process.cwd(), 'src/lib/ai/skills/definitions')

/** 标准格式技能包目录 (SKILL.md 规范) */
const SKILL_PACKAGES_DIR = path.join(process.cwd(), 'src/lib/ai/skills/packages')

// 全局缓存
const skillCache: SkillCache = {
    skills: new Map(),
    lastLoaded: null,
}

// 开发模式下缓存有效期（毫秒）
const CACHE_TTL = process.env.NODE_ENV === 'development' ? 5000 : 60000

function getSkillIdVariants(id: string): string[] {
    const variants = new Set<string>([id])
    variants.add(id.replace(/-/g, '_'))
    variants.add(id.replace(/_/g, '-'))
    return Array.from(variants).filter(Boolean)
}

function cacheSkill(skill: LoadedSkill) {
    const cacheKeys = new Set<string>([
        ...getSkillIdVariants(skill.id),
        ...getSkillIdVariants(skill.metadata.name),
    ])

    for (const key of cacheKeys) {
        skillCache.skills.set(key, skill)
    }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : undefined
}

function readStartNoowConfigForSkill(filePath: string): StartNoowSkillConfig | undefined {
    const configPath = path.join(path.dirname(filePath), 'startnoow.json')
    if (!fs.existsSync(configPath)) {
        return undefined
    }

    try {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
        return asRecord(parsed) as StartNoowSkillConfig | undefined
    } catch (error) {
        console.warn(`[SkillLoader] Invalid startnoow.json next to skill file: ${configPath}`, error)
        return undefined
    }
}

function mergeStringArrays(...values: Array<unknown>): string[] {
    const merged = new Set<string>()
    for (const value of values) {
        if (!Array.isArray(value)) {
            continue
        }

        for (const item of value) {
            if (typeof item === 'string' && item.length > 0) {
                merged.add(item)
            }
        }
    }

    return Array.from(merged)
}

function normalizeTools(data: Record<string, unknown>, config?: StartNoowSkillConfig): string[] {
    return mergeStringArrays(
        data.tools,
        data['allowed-tools'],
        data.allowedTools,
        config?.tools,
        config?.allowedTools
    )
}

function buildSkillMetadata(
    data: Record<string, unknown>,
    config?: StartNoowSkillConfig
): SkillMetadata {
    const runtimeDefaults = config?.runtimeDefaults ?? {}

    return {
        name: String(data.name),
        displayName:
            config?.displayName
            || (typeof data.displayName === 'string' ? data.displayName : undefined)
            || String(data.name),
        description: String(data.description),
        version:
            typeof data.version === 'string'
                ? data.version
                : undefined,
        author:
            typeof data.author === 'string'
                ? data.author
                : undefined,
        triggers: mergeStringArrays(data.triggers, config?.triggers),
        parameters:
            config?.parameters
            || asRecord(data.parameters) as Record<string, ParameterDefinition> | undefined
            || {},
        tools: normalizeTools(data, config),
        ui: config?.ui || asRecord(data.ui) as SkillUIConfig | undefined,
        estimatedDuration:
            typeof config?.estimatedDuration === 'number'
                ? config.estimatedDuration
                : typeof data.estimatedDuration === 'number'
                    ? data.estimatedDuration
                    : undefined,
        tags: mergeStringArrays(data.tags, config?.tags),
        modelRole:
            config?.modelRole
            || runtimeDefaults.modelRole
            || data.modelRole as SkillMetadata['modelRole'],
        modelConfig:
            config?.modelConfig
            || runtimeDefaults.modelConfig
            || asRecord(data.modelConfig) as SkillMetadata['modelConfig'] | undefined,
        mode:
            config?.mode
            || runtimeDefaults.mode
            || data.mode as SkillMetadata['mode']
            || 'agent',
        artifacts:
            config?.artifacts
            || (Array.isArray(data.artifacts) ? data.artifacts as ArtifactDefinition[] : []),
        knowledge:
            config?.knowledge
            || asRecord(data.knowledge) as KnowledgeConfig | undefined,
        type:
            config?.type
            || data.type as SkillType
            || 'execution',
        role:
            config?.role
            || asRecord(data.role) as RoleConfig | undefined,
        conversation:
            config?.conversation
            || asRecord(data.conversation) as ConversationConfig | undefined,
        skills: mergeStringArrays(data.skills, config?.skills),
    }
}

// ============================================
// Core Functions
// ============================================

/**
 * 解析单个技能文件
 */
function parseSkillFile(filePath: string): LoadedSkill | null {
    try {
        const fileContent = fs.readFileSync(filePath, 'utf-8')
        const { data, content } = matter(fileContent)
        const frontmatter = data as Record<string, unknown>

        // 验证必需字段
        if (!frontmatter.name || !frontmatter.description) {
            console.warn(`[SkillLoader] Invalid skill file (missing name/description): ${filePath}`)
            return null
        }

        const id = path.basename(filePath, '.md')
        const startnoowConfig = readStartNoowConfigForSkill(filePath)

        return {
            id,
            metadata: buildSkillMetadata(frontmatter, startnoowConfig),
            promptTemplate:
                typeof frontmatter.instructions === 'string'
                    ? frontmatter.instructions
                    : content.trim(),
            filePath,
            packageDir: path.dirname(filePath),
            startnoowConfig,
            loadedAt: new Date(),
        }
    } catch (error) {
        console.error(`[SkillLoader] Failed to parse skill file: ${filePath}`, error)
        return null
    }
}

/**
 * 从指定目录加载标准 Skill 包。主要用于测试、导入预览和未来的外部包校验。
 */
export function loadSkillPackageFromDirectory(packageDir: string, id = path.basename(packageDir)): LoadedSkill | null {
    const skillPath = path.join(packageDir, 'SKILL.md')
    if (!fs.existsSync(skillPath)) {
        return null
    }

    const skill = parseSkillFile(skillPath)
    if (!skill) {
        return null
    }

    skill.id = id
    cacheSkill(skill)
    return skill
}

/**
 * 加载所有技能
 * @param forceReload 是否强制重新加载（忽略缓存）
 */
export function loadAllSkills(forceReload = false): LoadedSkill[] {
    // 检查缓存
    if (!forceReload && skillCache.lastLoaded) {
        const age = Date.now() - skillCache.lastLoaded.getTime()
        if (age < CACHE_TTL && skillCache.skills.size > 0) {
            return Array.from(skillCache.skills.values())
        }
    }

    skillCache.skills.clear()
    const skills: LoadedSkill[] = []

    // 1. 加载 definitions/ 目录中的简单技能 (向后兼容)
    if (fs.existsSync(SKILLS_DIR)) {
        const files = fs.readdirSync(SKILLS_DIR).filter(f => f.endsWith('.md'))
        for (const file of files) {
            const filePath = path.join(SKILLS_DIR, file)
            const skill = parseSkillFile(filePath)
            if (skill) {
                skills.push(skill)
                cacheSkill(skill)
            }
        }
    }

    // 2. 加载 packages/ 目录中的标准格式技能包
    if (fs.existsSync(SKILL_PACKAGES_DIR)) {
        const packages = fs.readdirSync(SKILL_PACKAGES_DIR, { withFileTypes: true })
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name)

        for (const pkg of packages) {
            const skill = loadSkillPackageFromDirectory(path.join(SKILL_PACKAGES_DIR, pkg), pkg)
            if (skill) {
                skills.push(skill)
                console.log(`[SkillLoader] Loaded packaged skill: ${pkg}`)
            }
        }
    }

    skillCache.lastLoaded = new Date()
    console.log(`[SkillLoader] Loaded ${skills.length} skills total`)

    return skills
}

/**
 * 获取单个技能
 */
export function getSkillById(id: string): LoadedSkill | null {
    // 先检查缓存
    for (const cacheKey of getSkillIdVariants(id)) {
        if (skillCache.skills.has(cacheKey)) {
            return skillCache.skills.get(cacheKey)!
        }
    }

    // 尝试从 definitions/ 加载 (向后兼容)
    for (const fileId of getSkillIdVariants(id)) {
        const defFilePath = path.join(SKILLS_DIR, `${fileId}.md`)
        if (fs.existsSync(defFilePath)) {
            const skill = parseSkillFile(defFilePath)
            if (skill) {
                cacheSkill(skill)
                return skill
            }
        }
    }

    // 尝试从 packages/ 加载 (标准格式)
    for (const packageId of getSkillIdVariants(id)) {
        const pkgFilePath = path.join(SKILL_PACKAGES_DIR, packageId, 'SKILL.md')
        if (fs.existsSync(pkgFilePath)) {
            const skill = parseSkillFile(pkgFilePath)
            if (skill) {
                skill.id = packageId  // 使用目录名作为 ID
                cacheSkill(skill)
                return skill
            }
        }
    }

    return null
}

/**
 * 获取技能的 System Prompt（替换占位符）
 */
export function getSkillPrompt(id: string, variables: Record<string, unknown> = {}): string | null {
    const skill = getSkillById(id)
    if (!skill) return null

    let prompt = skill.promptTemplate

    // 替换简单变量 {{variable}}
    for (const [key, value] of Object.entries(variables)) {
        const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g')
        prompt = prompt.replace(regex, String(value ?? ''))
    }

    // 处理条件块 {{#if variable}}...{{/if}}
    const ifRegex = /\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g
    prompt = prompt.replace(ifRegex, (match, varName, content) => {
        const value = variables[varName]
        if (value !== undefined && value !== null && value !== '' && value !== false) {
            // 递归替换条件块内的变量
            let result = content
            for (const [k, v] of Object.entries(variables)) {
                const r = new RegExp(`\\{\\{${k}\\}\\}`, 'g')
                result = result.replace(r, String(v ?? ''))
            }
            return result
        }
        return ''
    })

    // 清理多余空行
    prompt = prompt.replace(/\n{3,}/g, '\n\n').trim()

    return prompt
}

/**
 * 根据技能参数定义生成 Zod Schema
 */
export function generateZodSchema(parameters: Record<string, ParameterDefinition>): z.ZodObject<Record<string, z.ZodTypeAny>> {
    const shape: Record<string, z.ZodTypeAny> = {}

    for (const [key, param] of Object.entries(parameters)) {
        let schema: z.ZodTypeAny

        switch (param.type) {
            case 'number':
                schema = z.number()
                break
            case 'boolean':
                schema = z.boolean()
                break
            case 'array':
                schema = z.array(z.string())
                break
            case 'string':
            default:
                if (param.enum && param.enum.length > 0) {
                    schema = z.enum(param.enum as [string, ...string[]])
                } else {
                    schema = z.string()
                }
                break
        }

        // 添加描述
        if (param.description) {
            schema = schema.describe(param.description)
        }

        // 处理可选/必需
        if (!param.required) {
            schema = schema.optional()
        }

        // 处理默认值
        if (param.default !== undefined) {
            schema = schema.default(param.default as never)
        }

        shape[key] = schema
    }

    return z.object(shape)
}

/**
 * 获取所有技能的简要信息（供 Router 使用）
 */
export function getSkillsSummary(): Array<{
    id: string
    name: string
    displayName: string
    description: string
    triggers: string[]
    tags: string[]
}> {
    const skills = loadAllSkills()
    return skills.map(s => ({
        id: s.id,
        name: s.metadata.name,
        displayName: s.metadata.displayName,
        description: s.metadata.description,
        triggers: s.metadata.triggers || [],
        tags: s.metadata.tags || [],
    }))
}

/**
 * 清除缓存（用于开发调试）
 */
export function clearSkillCache(): void {
    skillCache.skills.clear()
    skillCache.lastLoaded = null
}

/**
 * 热重载单个技能（开发模式）
 */
export function reloadSkill(id: string): LoadedSkill | null {
    skillCache.skills.delete(id)
    return getSkillById(id)
}

// ============================================
// Expert Skill Functions
// ============================================

/**
 * 判断技能是否为 Expert 类型
 */
export function isExpertSkill(skill: LoadedSkill): boolean {
    return skill.metadata.type === 'expert'
}

/**
 * 获取所有 Expert Skill
 */
export function getExpertSkills(): LoadedSkill[] {
    const allSkills = loadAllSkills()
    return allSkills.filter(skill => skill.metadata.type === 'expert')
}

/**
 * 根据 ID 获取 Expert Skill
 */
export function getExpertSkillById(id: string): LoadedSkill | null {
    const skill = getSkillById(id)
    if (skill && isExpertSkill(skill)) {
        return skill
    }
    return null
}

/**
 * 根据触发词匹配 Expert Skill
 */
export function getExpertSkillByTrigger(trigger: string): LoadedSkill | null {
    const expertSkills = getExpertSkills()
    const normalizedTrigger = trigger.toLowerCase()

    for (const skill of expertSkills) {
        const triggers = skill.metadata.triggers || []
        for (const t of triggers) {
            if (normalizedTrigger.includes(t.toLowerCase()) ||
                t.toLowerCase().includes(normalizedTrigger)) {
                return skill
            }
        }
    }

    return null
}

/**
 * 获取 Expert Skills 简要列表（供 Router 使用）
 */
export function getExpertSkillsSummary(): Array<{
    id: string
    name: string
    displayName: string
    description: string
    triggers: string[]
    roleDisplayName?: string
}> {
    const expertSkills = getExpertSkills()
    return expertSkills.map(s => ({
        id: s.id,
        name: s.metadata.name,
        displayName: s.metadata.displayName,
        description: s.metadata.description,
        triggers: s.metadata.triggers || [],
        roleDisplayName: s.metadata.role?.displayName,
    }))
}
