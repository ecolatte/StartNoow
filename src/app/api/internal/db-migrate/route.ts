/**
 * 数据库迁移 API（仅开发环境）
 * 用于修改向量表的维度
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(request: NextRequest) {
    if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'Development only' }, { status: 403 })
    }

    try {
        // 修改所有 embedding 表的向量维度从 1536 改为 1024
        const migrations = []

        // 删除旧数据并重建表结构
        try {
            await prisma.$executeRawUnsafe(`
                ALTER TABLE task_embeddings 
                ALTER COLUMN embedding TYPE vector(1024)
            `)
            migrations.push('task_embeddings: updated to vector(1024)')
        } catch (e) {
            migrations.push(`task_embeddings: ${e instanceof Error ? e.message : 'failed'}`)
        }

        try {
            await prisma.$executeRawUnsafe(`
                ALTER TABLE client_embeddings 
                ALTER COLUMN embedding TYPE vector(1024)
            `)
            migrations.push('client_embeddings: updated to vector(1024)')
        } catch (e) {
            migrations.push(`client_embeddings: ${e instanceof Error ? e.message : 'failed'}`)
        }

        try {
            await prisma.$executeRawUnsafe(`
                ALTER TABLE document_embeddings 
                ALTER COLUMN embedding TYPE vector(1024)
            `)
            migrations.push('document_embeddings: updated to vector(1024)')
        } catch (e) {
            migrations.push(`document_embeddings: ${e instanceof Error ? e.message : 'failed'}`)
        }

        try {
            await prisma.$executeRawUnsafe(`
                ALTER TABLE project_embeddings 
                ALTER COLUMN embedding TYPE vector(1024)
            `)
            migrations.push('project_embeddings: updated to vector(1024)')
        } catch (e) {
            migrations.push(`project_embeddings: ${e instanceof Error ? e.message : 'failed'}`)
        }

        return NextResponse.json({
            success: true,
            migrations,
        })
    } catch (error) {
        console.error('[DB Migration] Error:', error)
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Migration failed' },
            { status: 500 }
        )
    }
}
