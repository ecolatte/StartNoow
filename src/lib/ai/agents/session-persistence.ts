/**
 * Sub-Agent Session Persistence
 * Sub-Agent 会话持久化服务 - 管理会话的存储和恢复
 */

import { prisma } from '@/lib/prisma'
import { SubAgentSessionState } from '@prisma/client'
import type { AgentMessage, ToolCall, ToolResult } from './types'

// ============================================
// Types
// ============================================

/**
 * 持久化会话数据
 */
export interface PersistedSession {
  id: string
  userId: string
  workspaceId: string
  roleId: string
  title: string | null
  summary: string | null
  state: SubAgentSessionState
  turnCount: number
  lastActiveAt: Date
  metadata: Record<string, unknown> | null
  createdAt: Date
  updatedAt: Date
  messages: PersistedMessage[]
}

/**
 * 持久化消息数据
 */
export interface PersistedMessage {
  id: string
  sessionId: string
  turnId: string | null
  role: string
  content: string
  toolCalls: ToolCall[] | null
  toolResults: ToolResult[] | null
  createdAt: Date
}

/**
 * 创建会话参数
 */
export interface CreateSessionParams {
  userId: string
  workspaceId: string
  roleId: string
  title?: string
  metadata?: Record<string, unknown>
}

/**
 * 添加消息参数
 */
export interface AddMessageParams {
  sessionId: string
  turnId?: string | null
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  toolCalls?: ToolCall[]
  toolResults?: ToolResult[]
}

/**
 * 会话列表查询参数
 */
export interface ListSessionsParams {
  userId: string
  workspaceId?: string
  roleId?: string
  state?: SubAgentSessionState
  limit?: number
  offset?: number
}

// ============================================
// Session CRUD Operations
// ============================================

/**
 * 创建新会话
 */
export async function createSession(
  params: CreateSessionParams
): Promise<PersistedSession> {
  const session = await prisma.subAgentSession.create({
    data: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      roleId: params.roleId,
      title: params.title,
      metadata: params.metadata ? JSON.parse(JSON.stringify(params.metadata)) : undefined,
      state: 'ACTIVE',
      turnCount: 0,
      lastActiveAt: new Date(),
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  return transformSession(session)
}

/**
 * 获取会话详情
 */
export async function getSession(
  sessionId: string
): Promise<PersistedSession | null> {
  const session = await prisma.subAgentSession.findUnique({
    where: { id: sessionId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  if (!session) return null
  return transformSession(session)
}

/**
 * 获取用户与特定角色的最近活跃会话
 */
export async function getRecentActiveSession(
  userId: string,
  workspaceId: string,
  roleId: string
): Promise<PersistedSession | null> {
  const session = await prisma.subAgentSession.findFirst({
    where: {
      userId,
      workspaceId,
      roleId,
      state: 'ACTIVE',
    },
    orderBy: { lastActiveAt: 'desc' },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  if (!session) return null
  return transformSession(session)
}

/**
 * 列出用户的会话
 */
export async function listSessions(
  params: ListSessionsParams
): Promise<{ sessions: PersistedSession[]; total: number }> {
  const where = {
    userId: params.userId,
    ...(params.workspaceId && { workspaceId: params.workspaceId }),
    ...(params.roleId && { roleId: params.roleId }),
    ...(params.state && { state: params.state }),
  }

  const [sessions, total] = await Promise.all([
    prisma.subAgentSession.findMany({
      where,
      orderBy: { lastActiveAt: 'desc' },
      take: params.limit ?? 20,
      skip: params.offset ?? 0,
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 1, // 只取第一条消息用于预览
        },
      },
    }),
    prisma.subAgentSession.count({ where }),
  ])

  return {
    sessions: sessions.map(transformSession),
    total,
  }
}

/**
 * 更新会话
 */
export async function updateSession(
  sessionId: string,
  data: {
    title?: string
    summary?: string
    state?: SubAgentSessionState
    metadata?: Record<string, unknown>
  }
): Promise<PersistedSession> {
  const { metadata, ...rest } = data
  const session = await prisma.subAgentSession.update({
    where: { id: sessionId },
    data: {
      ...rest,
      metadata: metadata ? JSON.parse(JSON.stringify(metadata)) : undefined,
      lastActiveAt: new Date(),
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  return transformSession(session)
}

/**
 * 归档会话
 */
export async function archiveSession(
  sessionId: string
): Promise<PersistedSession> {
  return updateSession(sessionId, { state: 'ARCHIVED' })
}

/**
 * 删除会话 (软删除)
 */
export async function deleteSession(
  sessionId: string
): Promise<PersistedSession> {
  return updateSession(sessionId, { state: 'DELETED' })
}

/**
 * 硬删除会话
 */
export async function hardDeleteSession(sessionId: string): Promise<void> {
  await prisma.subAgentSession.delete({
    where: { id: sessionId },
  })
}

// ============================================
// Message Operations
// ============================================

/**
 * 添加消息到会话
 */
export async function addMessage(
  params: AddMessageParams
): Promise<PersistedMessage> {
  // 创建消息并更新会话
  const [message] = await prisma.$transaction([
    prisma.subAgentMessage.create({
      data: {
        sessionId: params.sessionId,
        turnId: params.turnId,
        role: params.role,
        content: params.content,
        toolCalls: params.toolCalls ? JSON.parse(JSON.stringify(params.toolCalls)) : undefined,
        toolResults: params.toolResults ? JSON.parse(JSON.stringify(params.toolResults)) : undefined,
      },
    }),
    prisma.subAgentSession.update({
      where: { id: params.sessionId },
      data: {
        lastActiveAt: new Date(),
        turnCount: {
          increment: params.role === 'assistant' ? 1 : 0,
        },
      },
    }),
  ])

  return transformMessage(message)
}

/**
 * 批量添加消息
 */
export async function addMessages(
  sessionId: string,
  messages: Omit<AddMessageParams, 'sessionId'>[]
): Promise<PersistedMessage[]> {
  const assistantCount = messages.filter(m => m.role === 'assistant').length

  const [createdMessages] = await prisma.$transaction([
    prisma.subAgentMessage.createManyAndReturn({
      data: messages.map(m => ({
        sessionId,
        turnId: m.turnId,
        role: m.role,
        content: m.content,
        toolCalls: m.toolCalls ? JSON.parse(JSON.stringify(m.toolCalls)) : undefined,
        toolResults: m.toolResults ? JSON.parse(JSON.stringify(m.toolResults)) : undefined,
      })),
    }),
    prisma.subAgentSession.update({
      where: { id: sessionId },
      data: {
        lastActiveAt: new Date(),
        turnCount: {
          increment: assistantCount,
        },
      },
    }),
  ])

  return createdMessages.map(transformMessage)
}

/**
 * 获取会话的消息历史
 */
export async function getSessionMessages(
  sessionId: string,
  options?: {
    limit?: number
    offset?: number
    includeSystem?: boolean
  }
): Promise<PersistedMessage[]> {
  const messages = await prisma.subAgentMessage.findMany({
    where: {
      sessionId,
      ...(options?.includeSystem === false && {
        role: { not: 'system' },
      }),
    },
    orderBy: { createdAt: 'asc' },
    take: options?.limit,
    skip: options?.offset,
  })

  return messages.map(transformMessage)
}

export async function deleteSessionMessagesFromTurn(params: {
  sessionId: string
  turnId: string
}): Promise<{ deletedCount: number }> {
  const anchor = await prisma.subAgentMessage.findFirst({
    where: {
      sessionId: params.sessionId,
      turnId: params.turnId,
      role: 'user',
    },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  })

  if (!anchor) {
    return { deletedCount: 0 }
  }

  const result = await prisma.subAgentMessage.deleteMany({
    where: {
      sessionId: params.sessionId,
      createdAt: { gte: anchor.createdAt },
    },
  })

  const remainingAssistantMessages = await prisma.subAgentMessage.count({
    where: {
      sessionId: params.sessionId,
      role: 'assistant',
    },
  })

  await prisma.subAgentSession.update({
    where: { id: params.sessionId },
    data: {
      turnCount: remainingAssistantMessages,
      lastActiveAt: new Date(),
    },
  })

  return { deletedCount: result.count }
}

// ============================================
// Session Context Operations
// ============================================

/**
 * 获取会话上下文 (用于恢复会话)
 * 返回最近 N 条消息作为上下文
 */
export async function getSessionContext(
  sessionId: string,
  maxMessages: number = 20
): Promise<AgentMessage[]> {
  const messages = await prisma.subAgentMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'desc' },
    take: maxMessages,
  })

  // 反转顺序，保持时间顺序
  return messages.reverse().map(m => ({
    role: m.role as AgentMessage['role'],
    content: m.content,
    timestamp: m.createdAt,
    ...(m.toolCalls && { toolCalls: m.toolCalls as unknown as ToolCall[] }),
  }))
}

/**
 * 生成会话摘要
 * 基于消息历史生成简短摘要
 */
export async function generateSessionSummary(
  sessionId: string
): Promise<string> {
  const messages = await prisma.subAgentMessage.findMany({
    where: {
      sessionId,
      role: { in: ['user', 'assistant'] },
    },
    orderBy: { createdAt: 'asc' },
    take: 10,
  })

  if (messages.length === 0) return ''

  // 简单摘要：取第一条用户消息的前 100 个字符
  const firstUserMessage = messages.find(m => m.role === 'user')
  if (firstUserMessage) {
    const summary = firstUserMessage.content.slice(0, 100)
    return summary.length < firstUserMessage.content.length
      ? `${summary}...`
      : summary
  }

  return ''
}

/**
 * 自动生成会话标题
 * 基于第一条用户消息生成标题
 */
export async function generateSessionTitle(
  sessionId: string
): Promise<string> {
  const firstUserMessage = await prisma.subAgentMessage.findFirst({
    where: {
      sessionId,
      role: 'user',
    },
    orderBy: { createdAt: 'asc' },
  })

  if (!firstUserMessage) return '新对话'

  // 取前 50 个字符作为标题
  const title = firstUserMessage.content.slice(0, 50)
  return title.length < firstUserMessage.content.length
    ? `${title}...`
    : title
}

// ============================================
// Cleanup Operations
// ============================================

/**
 * 清理过期的已删除会话
 */
export async function cleanupDeletedSessions(
  olderThanDays: number = 30
): Promise<number> {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - olderThanDays)

  const result = await prisma.subAgentSession.deleteMany({
    where: {
      state: 'DELETED',
      updatedAt: { lt: cutoffDate },
    },
  })

  return result.count
}

/**
 * 自动归档长时间不活跃的会话
 */
export async function archiveInactiveSessions(
  inactiveDays: number = 7
): Promise<number> {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - inactiveDays)

  const result = await prisma.subAgentSession.updateMany({
    where: {
      state: 'ACTIVE',
      lastActiveAt: { lt: cutoffDate },
    },
    data: {
      state: 'ARCHIVED',
    },
  })

  return result.count
}

// ============================================
// Helper Functions
// ============================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SessionWithMessages = any

/**
 * 转换数据库会话到应用类型
 */
function transformSession(session: SessionWithMessages): PersistedSession {
  if (!session) throw new Error('Session is null')

  return {
    id: session.id,
    userId: session.userId,
    workspaceId: session.workspaceId,
    roleId: session.roleId,
    title: session.title,
    summary: session.summary,
    state: session.state,
    turnCount: session.turnCount,
    lastActiveAt: session.lastActiveAt,
    metadata: session.metadata as Record<string, unknown> | null,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages?.map(transformMessage) ?? [],
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MessageRecord = any

/**
 * 转换数据库消息到应用类型
 */
function transformMessage(message: MessageRecord): PersistedMessage {
  if (!message) throw new Error('Message is null')

  return {
    id: message.id,
    sessionId: message.sessionId,
    turnId: message.turnId ?? null,
    role: message.role,
    content: message.content,
    toolCalls: message.toolCalls as ToolCall[] | null,
    toolResults: message.toolResults as ToolResult[] | null,
    createdAt: message.createdAt,
  }
}
