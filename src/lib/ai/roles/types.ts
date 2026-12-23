/**
 * Role Profile Type Definitions
 * 角色配置文件类型定义
 */

import { z } from 'zod/v4'

// ============================================
// Role Persona Types
// ============================================

/**
 * 沟通风格
 */
export type CommunicationTone =
  | 'professional'  // 专业正式
  | 'friendly'      // 友好亲切
  | 'casual'        // 轻松随意
  | 'technical'     // 技术导向

/**
 * 沟通方式
 */
export type CommunicationStyle =
  | 'concise'       // 简洁精炼
  | 'detailed'      // 详尽全面
  | 'structured'    // 结构化
  | 'conversational' // 对话式

/**
 * 角色人设
 */
export interface RolePersona {
  /** 沟通语气 */
  tone: CommunicationTone
  /** 沟通方式 */
  communicationStyle: CommunicationStyle
  /** 性格特征 */
  personalityTraits: string[]
  /** 专业领域 */
  expertise: string[]
}

// ============================================
// Role Capabilities Types
// ============================================

/**
 * 角色能力配置
 */
export interface RoleCapabilities {
  /** 可用技能ID列表 */
  skills: string[]
  /** 可用工具ID列表 */
  tools: string[]
  /** 禁用工具ID列表 */
  disabledTools?: string[]
  /** 最大对话轮数 (防止无限循环) */
  maxTurns?: number
}

// ============================================
// Role Knowledge Types
// ============================================

/**
 * 知识配置
 */
export interface RoleKnowledge {
  /** 知识类别 */
  categories: string[]
  /** 是否启用 RAG */
  ragEnabled: boolean
  /** 搜索范围 */
  searchScope: 'workspace' | 'global' | 'project'
  /** RAG 检索数量 */
  ragTopK?: number
}

// ============================================
// Role Trigger Types
// ============================================

/**
 * 触发条件
 */
export interface RoleTriggers {
  /** 触发意图关键词 */
  intents: string[]
  /** 触发关键词 */
  keywords?: string[]
  /** 页面类型触发 */
  pageTypes?: string[]
}

// ============================================
// Proactive Behavior Types
// ============================================

/**
 * 主动行为触发器配置
 */
export interface ProactiveTriggerConfig {
  /** 触发器 ID */
  id: string
  /** 条件表达式 */
  condition: string
  /** 触发的动作 */
  action: string
  /** 提示消息模板 */
  message: string
  /** 优先级 */
  priority: 'low' | 'medium' | 'high' | 'critical'
  /** 冷却时间（秒） */
  cooldown?: number
}

/**
 * 主动行为配置
 */
export interface ProactiveConfig {
  /** 是否启用 */
  enabled: boolean
  /** 检查间隔 */
  checkInterval?: string
  /** 触发器列表 */
  triggers: ProactiveTriggerConfig[]
}

// ============================================
// Role Profile Types
// ============================================

/**
 * 完整角色配置
 */
export interface RoleProfile {
  /** 角色唯一ID */
  id: string
  /** 角色名称 */
  name: string
  /** 显示名称 (包含人名) */
  displayName: string
  /** 头像路径 */
  avatar?: string
  /** 角色描述 */
  description: string
  /** 人设配置 */
  persona: RolePersona
  /** 能力配置 */
  capabilities: RoleCapabilities
  /** 知识配置 */
  knowledge: RoleKnowledge
  /** 触发条件 */
  triggers: RoleTriggers
  /** 主动行为配置 */
  proactive?: ProactiveConfig
  /** System Prompt 模板 */
  systemPrompt: string
  /** 是否启用 */
  enabled: boolean
}

/**
 * 角色配置文件 (YAML 格式)
 */
export interface RoleProfileYAML {
  id: string
  name: string
  displayName: string
  avatar?: string
  description: string
  persona: {
    tone: CommunicationTone
    communication_style: CommunicationStyle
    personality_traits: string[]
    expertise: string[]
  }
  capabilities: {
    skills: string[]
    tools: string[]
    disabled_tools?: string[]
    max_turns?: number
  }
  knowledge: {
    categories: string[]
    rag_enabled: boolean
    search_scope: 'workspace' | 'global' | 'project'
    rag_top_k?: number
  }
  triggers: {
    intents: string[]
    keywords?: string[]
    page_types?: string[]
  }
  system_prompt: string
  enabled?: boolean
}

// ============================================
// Role Registry Types
// ============================================

/**
 * 角色注册表
 */
export interface RoleRegistry {
  /** 所有已注册角色 */
  roles: Map<string, RoleProfile>
  /** 根据意图获取角色 */
  getRoleByIntent: (intent: string) => RoleProfile | undefined
  /** 根据关键词获取角色 */
  getRoleByKeyword: (keyword: string) => RoleProfile | undefined
  /** 获取所有启用的角色 */
  getEnabledRoles: () => RoleProfile[]
}

// ============================================
// Zod Schemas for Validation
// ============================================

/**
 * 角色人设 Schema
 */
export const RolePersonaSchema = z.object({
  tone: z.enum(['professional', 'friendly', 'casual', 'technical']),
  communication_style: z.enum(['concise', 'detailed', 'structured', 'conversational']),
  personality_traits: z.array(z.string()),
  expertise: z.array(z.string()),
})

/**
 * 角色能力 Schema
 */
export const RoleCapabilitiesSchema = z.object({
  skills: z.array(z.string()),
  tools: z.array(z.string()),
  disabled_tools: z.array(z.string()).optional(),
  max_turns: z.number().optional(),
})

/**
 * 知识配置 Schema
 */
export const RoleKnowledgeSchema = z.object({
  categories: z.array(z.string()),
  rag_enabled: z.boolean(),
  search_scope: z.enum(['workspace', 'global', 'project']),
  rag_top_k: z.number().optional(),
})

/**
 * 触发条件 Schema
 */
export const RoleTriggersSchema = z.object({
  intents: z.array(z.string()),
  keywords: z.array(z.string()).optional(),
  page_types: z.array(z.string()).optional(),
})

/**
 * 完整角色配置 Schema
 */
export const RoleProfileYAMLSchema = z.object({
  id: z.string(),
  name: z.string(),
  displayName: z.string(),
  avatar: z.string().optional(),
  description: z.string(),
  persona: RolePersonaSchema,
  capabilities: RoleCapabilitiesSchema,
  knowledge: RoleKnowledgeSchema,
  triggers: RoleTriggersSchema,
  system_prompt: z.string(),
  enabled: z.boolean().optional().default(true),
})
