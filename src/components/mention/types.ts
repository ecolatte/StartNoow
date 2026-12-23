/**
 * Mention 系统共享类型定义
 * 
 * 统一所有 Mention 相关组件的类型，避免重复定义
 */

// ============================================
// 核心类型
// ============================================

/**
 * Mention 实体类型
 * 用于 AI 面板、文档编辑器、消息渲染
 */
export type MentionType = 'project' | 'document' | 'user' | 'task' | 'agent'

/**
 * 扩展的 Mention 类型（包含分类菜单特有类型）
 */
export type ExtendedMentionType = MentionType | 'agent' | 'client' | 'member' | 'category' | 'create-task'

/**
 * MentionChip 组件使用的类型
 */
export type MentionChipType = 'project' | 'doc' | 'client' | 'member' | 'task' | 'agent'

// ============================================
// 实体定义
// ============================================

/**
 * 基础 Mention 实体
 */
export interface MentionEntity {
    id: string
    type: MentionType
    name: string
    icon?: string
    description?: string
    metadata?: Record<string, unknown>
}

/**
 * 分类菜单 Mention 项（扩展实体，支持更多类型）
 */
export interface CategorizedMentionItem {
    id: string
    type: ExtendedMentionType
    name: string
    icon?: string
    meta?: string
    metadata?: Record<string, unknown>
}

// ============================================
// 菜单 Ref 接口
// ============================================

/**
 * Mention 菜单组件暴露的方法
 */
export interface MentionMenuRef {
    onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

// ============================================
// 类型映射工具
// ============================================

/**
 * MentionType 到 MentionChipType 的映射
 */
export const MENTION_TYPE_TO_CHIP_TYPE: Record<MentionType, MentionChipType> = {
    project: 'project',
    document: 'doc',
    user: 'member',
    task: 'task',
    agent: 'agent',
}

/**
 * MentionChipType 到 MentionType 的反向映射
 */
export const CHIP_TYPE_TO_MENTION_TYPE: Record<MentionChipType, MentionType> = {
    project: 'project',
    doc: 'document',
    member: 'user',
    task: 'task',
    client: 'user', // client 映射到 user（近似）
    agent: 'agent',
}
