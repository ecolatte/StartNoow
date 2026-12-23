/**
 * Expert Skill Executor
 * 专家技能执行器 - 处理 Expert 类型技能的多轮对话
 * 
 * 设计目标：
 * 1. 复用 SubAgentManager 的核心对话逻辑
 * 2. 从 Expert Skill 定义加载配置（替代 RoleProfile）
 * 3. 支持会话持久化和上下文保持
 */

import { streamText, type ModelMessage } from 'ai'
import { getExpertSkillById, LoadedSkill, RoleConfig, ConversationConfig } from './loader'
import { EnhancedContextBundle } from '../context'
import { createModelInstance, ModelRole } from '../config'

// ============================================
// Types
// ============================================

export interface ExpertSession {
    id: string
    skillId: string
    userId: string
    workspaceId: string
    messages: ExpertMessage[]
    context: EnhancedContextBundle
    createdAt: Date
    lastActiveAt: Date
    status: 'active' | 'archived'
}

export interface ExpertMessage {
    id: string
    role: 'user' | 'assistant' | 'system'
    content: string
    timestamp: Date
    toolCalls?: { id: string; name: string; arguments: Record<string, unknown> }[]
}

export interface ExpertResponse {
    content: string
    toolCalls?: { id: string; name: string; arguments: Record<string, unknown> }[]
    isComplete: boolean
}

export interface CreateExpertSessionParams {
    skillId: string
    userId: string
    workspaceId: string
    context: EnhancedContextBundle
    initialMessage?: string
}

// ============================================
// Expert Skill Executor Class
// ============================================

export class ExpertSkillExecutor {
    private activeSessions: Map<string, ExpertSession> = new Map()
    private maxTurns: number = 20
    private contextWindow: number = 10

    constructor(options?: { maxTurns?: number; contextWindow?: number }) {
        this.maxTurns = options?.maxTurns ?? 20
        this.contextWindow = options?.contextWindow ?? 10
    }

    /**
     * 创建新的专家会话
     */
    async createSession(params: CreateExpertSessionParams): Promise<ExpertSession> {
        const skill = getExpertSkillById(params.skillId)
        if (!skill) {
            throw new Error(`Expert skill not found: ${params.skillId}`)
        }

        const conversationConfig = skill.metadata.conversation
        const sessionId = `expert_${params.skillId}_${Date.now()}`

        const session: ExpertSession = {
            id: sessionId,
            skillId: params.skillId,
            userId: params.userId,
            workspaceId: params.workspaceId,
            messages: [],
            context: params.context,
            createdAt: new Date(),
            lastActiveAt: new Date(),
            status: 'active',
        }

        // 应用会话配置
        if (conversationConfig) {
            this.maxTurns = conversationConfig.maxTurns ?? this.maxTurns
            this.contextWindow = conversationConfig.contextWindow ?? this.contextWindow
        }

        // 添加系统消息
        const systemPrompt = this.buildSystemPrompt(skill, params.context)
        session.messages.push({
            id: `msg_${Date.now()}_system`,
            role: 'system',
            content: systemPrompt,
            timestamp: new Date(),
        })

        this.activeSessions.set(sessionId, session)
        console.log(`[ExpertExecutor] Created session: ${sessionId} for skill: ${params.skillId}`)

        return session
    }

    /**
     * 向会话发送消息
     */
    async sendMessage(sessionId: string, content: string): Promise<ExpertResponse> {
        const session = this.activeSessions.get(sessionId)
        if (!session) {
            throw new Error(`Session not found: ${sessionId}`)
        }

        const skill = getExpertSkillById(session.skillId)
        if (!skill) {
            throw new Error(`Expert skill not found: ${session.skillId}`)
        }

        // 添加用户消息
        session.messages.push({
            id: `msg_${Date.now()}_user`,
            role: 'user',
            content,
            timestamp: new Date(),
        })
        session.lastActiveAt = new Date()

        // 检查是否超过最大轮数
        const userMessageCount = session.messages.filter(m => m.role === 'user').length
        if (userMessageCount > this.maxTurns) {
            return {
                content: '对话已达到最大轮数限制，请开启新的会话。',
                isComplete: true,
            }
        }

        // 准备消息历史（保持上下文窗口）
        const messagesToSend = this.prepareMessages(session)

        try {
            // 调用模型
            const modelRole = (skill.metadata.modelRole || 'reasoning') as ModelRole
            const model = createModelInstance(modelRole)
            const result = await streamText({
                model,
                messages: messagesToSend,
                tools: {}, // TODO: 从技能定义加载工具
            })

            // 收集响应
            let responseContent = ''
            for await (const chunk of result.textStream) {
                responseContent += chunk
            }

            // 添加助手消息
            session.messages.push({
                id: `msg_${Date.now()}_assistant`,
                role: 'assistant',
                content: responseContent,
                timestamp: new Date(),
            })

            return {
                content: responseContent,
                isComplete: false,
            }
        } catch (error) {
            console.error(`[ExpertExecutor] Error in sendMessage:`, error)
            throw error
        }
    }

    /**
     * 获取会话
     */
    getSession(sessionId: string): ExpertSession | undefined {
        return this.activeSessions.get(sessionId)
    }

    /**
     * 获取用户的活跃会话
     */
    getUserSessions(userId: string): ExpertSession[] {
        return Array.from(this.activeSessions.values())
            .filter(s => s.userId === userId && s.status === 'active')
    }

    /**
     * 归档会话
     */
    archiveSession(sessionId: string): boolean {
        const session = this.activeSessions.get(sessionId)
        if (session) {
            session.status = 'archived'
            // TODO: 持久化到数据库
            this.activeSessions.delete(sessionId)
            return true
        }
        return false
    }

    /**
     * 构建系统提示词
     */
    private buildSystemPrompt(skill: LoadedSkill, context: EnhancedContextBundle): string {
        let prompt = skill.promptTemplate
        const role = skill.metadata.role

        // 替换角色相关变量
        if (role) {
            prompt = prompt.replace(/\{\{role\.displayName\}\}/g, role.displayName)
            if (role.avatar) {
                prompt = prompt.replace(/\{\{role\.avatar\}\}/g, role.avatar)
            }
        }

        // 替换上下文变量
        if (context.static?.user) {
            prompt = prompt.replace(/\{\{userProfile\.role\}\}/g, context.static.user.role || '')
            prompt = prompt.replace(/\{\{userProfile\.name\}\}/g, context.static.user.name || '')
        }

        // 处理条件块 {{#if variable}}...{{/if}}
        prompt = prompt.replace(/\{\{#if\s+\w+\}\}[\s\S]*?\{\{\/if\}\}/g, '')

        return prompt
    }

    /**
     * 准备发送给模型的消息
     */
    private prepareMessages(session: ExpertSession): ModelMessage[] {
        const messages = session.messages

        // 保留系统消息 + 最近的上下文窗口消息
        const systemMessage = messages.find(m => m.role === 'system')
        const recentMessages = messages
            .filter(m => m.role !== 'system')
            .slice(-this.contextWindow * 2) // user + assistant 成对

        const result: ModelMessage[] = []

        if (systemMessage) {
            result.push({ role: 'system', content: systemMessage.content })
        }

        for (const msg of recentMessages) {
            result.push({ role: msg.role as 'user' | 'assistant', content: msg.content })
        }

        return result
    }
}

// ============================================
// Singleton Instance
// ============================================

let executorInstance: ExpertSkillExecutor | null = null

export function getExpertExecutor(): ExpertSkillExecutor {
    if (!executorInstance) {
        executorInstance = new ExpertSkillExecutor()
    }
    return executorInstance
}
