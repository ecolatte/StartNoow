/**
 * Mention 系统共享图标配置
 * 
 * 统一所有 Mention 相关组件的图标映射，确保视觉一致性
 */

import {
    FolderKanban,
    FileText,
    User,
    CheckSquare,
    Building2,
    Bot,
    Wallet,
    ClipboardList,
    Scale,
    TrendingUp,
    Megaphone,
    Plus,
    type LucideIcon,
} from 'lucide-react'
import { GLOBAL_ICONS } from '@/lib/icons'
import type { MentionType, ExtendedMentionType, MentionChipType } from './types'

// ============================================
// 核心类型图标映射
// ============================================

/**
 * 基础 MentionType 图标映射
 * 用于 MentionMenu、MentionList 等组件
 */
export const MENTION_TYPE_ICONS: Record<MentionType, LucideIcon> = {
    project: FolderKanban,
    document: FileText,
    user: User,
    task: CheckSquare,
    agent: Bot,
}

/**
 * MentionChip 类型图标映射
 */
export const MENTION_CHIP_ICONS: Record<MentionChipType, LucideIcon> = {
    project: FolderKanban,
    doc: FileText,
    client: Building2,
    member: User,
    task: CheckSquare,
    agent: Bot,
}

// ============================================
// 扩展类型图标映射（分类菜单用）
// ============================================

/**
 * 虚拟员工专用图标映射
 */
export const AGENT_ICONS: Record<string, LucideIcon> = {
    'my-assistant': Bot,
    'project': ClipboardList,
    'legal': Scale,
    'operations': TrendingUp,
}

/**
 * 分类图标映射（使用全局图标）
 */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
    agents: GLOBAL_ICONS.agents,
    documents: GLOBAL_ICONS.documents,
    projects: GLOBAL_ICONS.projects,
    tasks: GLOBAL_ICONS.tasks,
    members: GLOBAL_ICONS.members,
    clients: GLOBAL_ICONS.clients,
}

// ============================================
// 颜色配置
// ============================================

/**
 * MentionType 颜色映射
 */
export const MENTION_TYPE_COLORS: Record<MentionType, string> = {
    project: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30',
    document: 'text-purple-600 bg-purple-50 dark:bg-purple-950/30',
    user: 'text-green-600 bg-green-50 dark:bg-green-950/30',
    task: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30',
    agent: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/30',
}

/**
 * 简化的 MentionType 文字颜色
 */
export const MENTION_TYPE_TEXT_COLORS: Record<MentionType | 'client', string> = {
    project: 'text-blue-500',
    document: 'text-purple-500',
    user: 'text-green-500',
    task: 'text-amber-500',
    agent: 'text-cyan-500',
    client: 'text-orange-500',
}

// ============================================
// 标签配置
// ============================================

/**
 * MentionType 中文标签
 */
export const MENTION_TYPE_LABELS: Record<MentionType, string> = {
    project: '项目',
    document: '文档',
    user: '成员',
    task: '任务',
    agent: '智能成员',
}

/**
 * MentionChipType 中文标签
 */
export const MENTION_CHIP_LABELS: Record<MentionChipType, string> = {
    project: '项目',
    doc: '文档',
    client: '客户',
    member: '成员',
    task: '任务',
    agent: '智能成员',
}

/**
 * Emoji 图标（用于纯文本场景）
 */
export const MENTION_EMOJI_ICONS: Record<MentionType, string> = {
    project: '📁',
    document: '📄',
    user: '👤',
    task: '✅',
    agent: '🤖',
}

// ============================================
// 工具函数
// ============================================

/**
 * 获取 Mention 类型的图标
 */
export function getMentionIcon(type: MentionType | ExtendedMentionType, id?: string): LucideIcon {
    // 特殊类型处理
    if (type === 'agent' && id && AGENT_ICONS[id]) {
        return AGENT_ICONS[id]
    }
    if (type === 'create-task') {
        return Plus
    }
    if (type === 'category' && id && CATEGORY_ICONS[id]) {
        return CATEGORY_ICONS[id]
    }
    if (type === 'member') {
        return id === 'all' ? Megaphone : User
    }
    if (type === 'client') {
        return Building2
    }

    // 基础类型
    return MENTION_TYPE_ICONS[type as MentionType] || FileText
}

/**
 * 获取 Mention 类型的颜色
 */
export function getMentionColor(type: MentionType): string {
    return MENTION_TYPE_COLORS[type] || MENTION_TYPE_COLORS.document
}

/**
 * 获取 Mention 类型的标签
 */
export function getMentionLabel(type: MentionType): string {
    return MENTION_TYPE_LABELS[type] || type
}
