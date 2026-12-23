import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { deleteSessionMessagesFromTurn, getSession } from '@/lib/ai/agents/session-persistence'
import { undoOperationsFromTurn } from '@/lib/ai/operations'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json({ error: '请先登录' }, { status: 401 })
    }

    const body = await req.json()
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
    const turnId = typeof body.turnId === 'string' ? body.turnId.trim() : ''

    if (!sessionId || !turnId) {
      return NextResponse.json({ error: '缺少对话或指令标识' }, { status: 400 })
    }

    const targetSession = await getSession(sessionId)
    if (!targetSession) {
      return NextResponse.json({ error: '会话不存在' }, { status: 404 })
    }

    if (targetSession.userId !== userId) {
      return NextResponse.json({ error: '无权操作此会话' }, { status: 403 })
    }

    const anchorMessage = await prisma.subAgentMessage.findFirst({
      where: {
        sessionId,
        turnId,
        role: 'user',
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    })

    if (!anchorMessage) {
      return NextResponse.json({ error: '未找到要撤回的指令' }, { status: 404 })
    }

    const rollback = await undoOperationsFromTurn({
      userId,
      workspaceId: targetSession.workspaceId,
      sessionId,
      turnId,
      anchorCreatedAt: anchorMessage.createdAt,
    })

    if (!rollback.success) {
      return NextResponse.json(
        {
          success: false,
          message: rollback.message,
          error: rollback.error,
        },
        { status: 409 }
      )
    }

    const transcript = await deleteSessionMessagesFromTurn({ sessionId, turnId })

    return NextResponse.json({
      success: true,
      message: rollback.message,
      undoneCount: rollback.undoneCount,
      operationIds: rollback.operationIds,
      deletedMessageCount: transcript.deletedCount,
      refresh: rollback.refresh,
    })
  } catch (error) {
    console.error('[Chat Turn Rollback API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '撤回失败' },
      { status: 500 }
    )
  }
}
