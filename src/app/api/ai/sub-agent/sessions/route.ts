/**
 * Sub-Agent Sessions API
 * Sub-Agent 会话管理 API - 列出、恢复、删除会话
 */

import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import {
  listSessions,
  deleteSession,
  getSession,
} from '@/lib/ai/agents'

export const runtime = 'nodejs'

/**
 * GET /api/ai/sub-agent/sessions
 * 获取用户的 Sub-Agent 会话列表
 */
export async function GET(req: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: '请先登录' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(req.url)
    const workspaceId = searchParams.get('workspaceId')
    const roleId = searchParams.get('roleId')
    const limit = parseInt(searchParams.get('limit') ?? '20')
    const offset = parseInt(searchParams.get('offset') ?? '0')

    if (!workspaceId) {
      return NextResponse.json(
        { error: '团队 ID 不能为空' },
        { status: 400 }
      )
    }

    const result = await listSessions({
      userId: session.user.id,
      workspaceId,
      roleId: roleId ?? undefined,
      state: 'ACTIVE',
      limit,
      offset,
    })

    return NextResponse.json({
      success: true,
      sessions: result.sessions.map(s => ({
        id: s.id,
        roleId: s.roleId,
        title: s.title,
        summary: s.summary,
        turnCount: s.turnCount,
        lastActiveAt: s.lastActiveAt.toISOString(),
        createdAt: s.createdAt.toISOString(),
      })),
      total: result.total,
      hasMore: offset + result.sessions.length < result.total,
    })
  } catch (error) {
    console.error('[Sub-Agent Sessions API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取会话列表失败' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/ai/sub-agent/sessions
 * 会话操作 (删除、恢复)
 */
export async function POST(req: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: '请先登录' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const { action, sessionId, workspaceId } = body

    // clear-all 操作不需要 sessionId
    if (action === 'clear-all') {
      if (!workspaceId) {
        return NextResponse.json(
          { error: '团队 ID 不能为空' },
          { status: 400 }
        )
      }

      // 获取该用户在该工作区的所有活跃会话
      const result = await listSessions({
        userId: session.user.id,
        workspaceId,
        state: 'ACTIVE',
        limit: 1000, // 获取所有会话
        offset: 0,
      })

      // 逐个删除
      let deletedCount = 0
      for (const s of result.sessions) {
        try {
          await deleteSession(s.id)
          deletedCount++
        } catch (e) {
          console.error(`[Sub-Agent Sessions API] Failed to delete session ${s.id}:`, e)
        }
      }

      return NextResponse.json({
        success: true,
        deletedCount,
        message: `已清空 ${deletedCount} 个对话`,
      })
    }

    if (!sessionId) {
      return NextResponse.json(
        { error: '会话 ID 不能为空' },
        { status: 400 }
      )
    }

    // 验证会话所有权
    const targetSession = await getSession(sessionId)
    if (!targetSession) {
      return NextResponse.json(
        { error: '会话不存在' },
        { status: 404 }
      )
    }

    if (targetSession.userId !== session.user.id) {
      return NextResponse.json(
        { error: '无权操作此会话' },
        { status: 403 }
      )
    }

    switch (action) {
      case 'delete': {
        const deleted = await deleteSession(sessionId)
        return NextResponse.json({
          success: true,
          session: {
            id: deleted.id,
            state: deleted.state,
          },
        })
      }

      case 'get': {
        // 获取会话详情 (包含消息)
        return NextResponse.json({
          success: true,
          session: {
            id: targetSession.id,
            roleId: targetSession.roleId,
            title: targetSession.title,
            summary: targetSession.summary,
            turnCount: targetSession.turnCount,
            lastActiveAt: targetSession.lastActiveAt.toISOString(),
            createdAt: targetSession.createdAt.toISOString(),
            messages: targetSession.messages.map(m => ({
              id: m.id,
              turnId: m.turnId,
              role: m.role,
              content: m.content,
              createdAt: m.createdAt.toISOString(),
            })),
          },
        })
      }

      default:
        return NextResponse.json(
          { error: `未知操作: ${action}` },
          { status: 400 }
        )
    }
  } catch (error) {
    console.error('[Sub-Agent Sessions API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '操作失败' },
      { status: 500 }
    )
  }
}
