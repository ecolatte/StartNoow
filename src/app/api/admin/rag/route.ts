/**
 * RAG 索引 API 路由
 * 用于手动触发知识库索引和测试 RAG 功能
 * 
 * POST /api/admin/rag/reindex - 重建索引
 * GET /api/admin/rag/test?q=查询词 - 测试检索
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import {
    reindexAllTasks,
    reindexAllClients,
    reindexAllProjects,
    reindexAllDocuments,
    searchKnowledgeBase,
} from '@/lib/ai/rag'

// 重建索引
export async function POST(request: NextRequest) {
    try {
        // 验证权限
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        // 检查是否是管理员
        const user = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { systemRole: true },
        })

        if (user?.systemRole !== 'SUPER_ADMIN') {
            return NextResponse.json({ error: 'Admin only' }, { status: 403 })
        }

        console.log('[RAG Reindex] Starting reindex...')
        const startTime = Date.now()

        // 获取要索引的类型
        const body = await request.json().catch(() => ({}))
        const types = body.types || ['project', 'task', 'client', 'document']

        const results: Record<string, number> = {}

        if (types.includes('document')) {
            const docResult = await reindexAllDocuments()
            results.documents = docResult.total
        }

        if (types.includes('project')) {
            const projectResult = await reindexAllProjects()
            results.projects = projectResult.total
        }

        if (types.includes('task')) {
            const taskResult = await reindexAllTasks()
            results.tasks = taskResult.total
        }

        if (types.includes('client')) {
            const clientResult = await reindexAllClients()
            results.clients = clientResult.total
        }

        const duration = Date.now() - startTime

        console.log(`[RAG Reindex] Completed in ${duration}ms:`, results)

        return NextResponse.json({
            success: true,
            results,
            duration,
        })
    } catch (error) {
        console.error('[RAG Reindex] Failed:', error)
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Reindex failed' },
            { status: 500 }
        )
    }
}

// 测试检索
export async function GET(request: NextRequest) {
    try {
        // 验证权限
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const query = searchParams.get('q') || '项目规划'
        const limit = parseInt(searchParams.get('limit') || '5', 10)

        console.log(`[RAG Test] Searching: "${query}"`)
        const startTime = Date.now()

        const results = await searchKnowledgeBase(query, limit, {
            type: ['document', 'project', 'task', 'client'],
        })

        const duration = Date.now() - startTime

        return NextResponse.json({
            success: true,
            query,
            results: results.map(r => ({
                type: r.type,
                title: r.title,
                score: r.score,
                content: r.content.substring(0, 200) + '...',
            })),
            count: results.length,
            duration,
        })
    } catch (error) {
        console.error('[RAG Test] Failed:', error)
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Search failed' },
            { status: 500 }
        )
    }
}
