/**
 * @ Mention System - 上下文注入核心模块
 *
 * 支持在 AI 对话中引用：
 * - @Agent - 虚拟员工
 * - @Project - 项目
 * - @Document - 文档
 * - @User/Member - 成员
 * - @Task - 任务
 * - @Client - 客户
 */

// ============================================
// 类型定义
// ============================================

export type MentionType = 'agent' | 'project' | 'document' | 'user' | 'member' | 'task' | 'client'

export interface MentionEntity {
    id: string
    type: MentionType
    name: string
    icon?: string
    description?: string
    // 实体特有数据
    metadata?: Record<string, unknown>
}

// 项目实体
export interface ProjectEntity extends MentionEntity {
    type: 'project'
    metadata: {
        status: string
        clientName?: string
        taskCount?: number
        documentCount?: number
    }
}

// 文档实体
export interface DocumentEntity extends MentionEntity {
    type: 'document'
    metadata: {
        projectId?: string
        projectName?: string
        updatedAt: string
        contentLength?: number
    }
}

// 用户实体
export interface UserEntity extends MentionEntity {
    type: 'user'
    metadata: {
        email: string
        role?: string
        avatarUrl?: string
    }
}

// 任务实体
export interface TaskEntity extends MentionEntity {
    type: 'task'
    metadata: {
        projectId: string
        projectName?: string
        status: string
        priority?: string
    }
}

// 上下文块 - 注入到 AI 消息中的隐藏上下文
export interface ContextBlock {
    type: MentionType
    id: string
    name: string
    data: Record<string, unknown>
}

// ============================================
// 上下文序列化/解析
// ============================================

const CONTEXT_TAG_START = '<system_context>'
const CONTEXT_TAG_END = '</system_context>'

/**
 * 将上下文块序列化为字符串（注入到消息中）
 */
export function serializeContext(contexts: ContextBlock[]): string {
    if (contexts.length === 0) return ''

    const contextJson = JSON.stringify(contexts, null, 2)
    return `${CONTEXT_TAG_START}\n${contextJson}\n${CONTEXT_TAG_END}\n\n`
}

/**
 * 从消息中提取上下文块
 */
export function parseContextFromMessage(message: string): {
    contexts: ContextBlock[]
    cleanMessage: string
} {
    const regex = new RegExp(`${CONTEXT_TAG_START}\\s*([\\s\\S]*?)\\s*${CONTEXT_TAG_END}`, 'g')
    const contexts: ContextBlock[] = []
    let cleanMessage = message

    let match
    while ((match = regex.exec(message)) !== null) {
        try {
            const parsed = JSON.parse(match[1])
            if (Array.isArray(parsed)) {
                contexts.push(...parsed)
            } else {
                contexts.push(parsed)
            }
        } catch (e) {
            console.warn('Failed to parse context block:', e)
        }
        cleanMessage = cleanMessage.replace(match[0], '')
    }

    return {
        contexts,
        cleanMessage: cleanMessage.trim()
    }
}

/**
 * 将 MentionEntity 转换为 ContextBlock
 */
export function entityToContext(entity: MentionEntity): ContextBlock {
    return {
        type: entity.type,
        id: entity.id,
        name: entity.name,
        data: entity.metadata || {}
    }
}

// ============================================
// Mention 文本解析
// ============================================

export interface MentionMatch {
    fullMatch: string
    type: MentionType | null
    name: string
    startIndex: number
    endIndex: number
}

/**
 * 从文本中提取所有 @ mentions
 * 格式: @[Type:Name] 或 @Name
 */
export function extractMentions(text: string): MentionMatch[] {
    const mentions: MentionMatch[] = []

    // 匹配 @[Type:Name] 格式 (带类型标记)
    const bracketRegex = /@\[(agent|project|document|user|member|task|client):([^\]]+)\]/gi
    let match

    while ((match = bracketRegex.exec(text)) !== null) {
        mentions.push({
            fullMatch: match[0],
            type: match[1].toLowerCase() as MentionType,
            name: match[2],
            startIndex: match.index,
            endIndex: match.index + match[0].length
        })
    }

    return mentions
}

/**
 * 将 mention 标记替换为显示文本
 * @[project:Project Alpha] → Project Alpha
 */
export function replaceMentionsWithText(text: string): string {
    return text.replace(/@\[(agent|project|document|user|member|task|client):([^\]]+)\]/gi, '$2')
}

// ============================================
// 图标配置
// ============================================

export const MENTION_ICONS: Record<MentionType, string> = {
    agent: '🤖',
    project: '📁',
    document: '📄',
    user: '👤',
    member: '👤',
    task: '✅',
    client: '🏢'
}

export const MENTION_LABELS: Record<MentionType, string> = {
    agent: '智能成员',
    project: '项目',
    document: '文档',
    user: '成员',
    member: '成员',
    task: '任务',
    client: '客户'
}

// ============================================
// Mention Link 格式（用于消息渲染）
// ============================================

// MentionType 到 MentionChip type 的映射
const TYPE_TO_CHIP_TYPE: Record<MentionType, string> = {
    agent: 'agent',
    project: 'project',
    document: 'doc',
    user: 'member',
    member: 'member',
    task: 'task',
    client: 'client'
}

/**
 * 生成 mention URL
 * 格式: mention://type/id/label
 */
export function createMentionUrl(type: MentionType, id: string, label: string): string {
    const chipType = TYPE_TO_CHIP_TYPE[type] || type
    return `mention://${chipType}/${id}/${encodeURIComponent(label)}`
}

/**
 * 生成 Markdown 格式的 mention 链接
 * 用于在消息中创建可渲染为胶囊的链接
 */
export function createMentionMarkdown(type: MentionType, id: string, label: string): string {
    const url = createMentionUrl(type, id, label)
    return `[${label}](${url})`
}

/**
 * 将 @[type:name] 格式转换为 Markdown mention 链接
 * 需要提供 id 映射
 */
export function convertMentionTagsToMarkdown(
    text: string,
    idMap: Record<string, string>  // name -> id 映射
): string {
    return text.replace(/@\[(agent|project|document|user|member|task|client):([^\]]+)\]/gi, (match, type, name) => {
        const id = idMap[name] || 'unknown'
        return createMentionMarkdown(type.toLowerCase() as MentionType, id, name)
    })
}

/**
 * 将 MentionEntity 转换为 Markdown 链接
 */
export function entityToMarkdown(entity: MentionEntity): string {
    return createMentionMarkdown(entity.type, entity.id, entity.name)
}
