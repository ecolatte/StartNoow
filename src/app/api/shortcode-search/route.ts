import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { formatTaskCode, formatProjectCode, formatDocumentCode } from '@/lib/identifier'
import type { MentionEntity } from '@/lib/ai/mentions'

// 标记为动态路由
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const workspaceId = searchParams.get('workspaceId')
    const type = searchParams.get('type') as 'task' | 'project' | 'document'
    const numberStr = searchParams.get('number')

    if (!workspaceId || !type) {
      return NextResponse.json({ results: [] })
    }

    // 如果没有输入数字，返回最近的几个
    const number = numberStr ? parseInt(numberStr, 10) : null

    let results: MentionEntity[] = []

    switch (type) {
      case 'task': {
        if (number !== null && !isNaN(number)) {
          // 精确匹配编号
          const task = await prisma.task.findFirst({
            where: {
              workspaceId,
              number,
              deletedAt: null
            },
            select: {
              id: true,
              number: true,
              title: true,
              status: true
            }
          })

          if (task) {
            results = [{
              id: task.id,
              type: 'task',
              name: task.title,
              icon: formatTaskCode(task.number),
              description: `状态: ${task.status}`
            }]
          }
        } else {
          // 返回最近的任务
          const tasks = await prisma.task.findMany({
            where: {
              workspaceId,
              deletedAt: null
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              number: true,
              title: true,
              status: true
            }
          })

          results = tasks.map(task => ({
            id: task.id,
            type: 'task',
            name: task.title,
            icon: formatTaskCode(task.number),
            description: `状态: ${task.status}`
          }))
        }
        break
      }

      case 'project': {
        if (number !== null && !isNaN(number)) {
          // 精确匹配编号
          const project = await prisma.project.findFirst({
            where: {
              workspaceId,
              number,
              deletedAt: null
            },
            select: {
              id: true,
              number: true,
              name: true,
              status: true,
              summary: true
            }
          })

          if (project) {
            results = [{
              id: project.id,
              type: 'project',
              name: project.name,
              icon: formatProjectCode(project.number),
              description: project.summary || `状态: ${project.status}`
            }]
          }
        } else {
          // 返回最近的项目
          const projects = await prisma.project.findMany({
            where: {
              workspaceId,
              deletedAt: null
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              number: true,
              name: true,
              status: true,
              summary: true
            }
          })

          results = projects.map(project => ({
            id: project.id,
            type: 'project',
            name: project.name,
            icon: formatProjectCode(project.number),
            description: project.summary || `状态: ${project.status}`
          }))
        }
        break
      }

      case 'document': {
        if (number !== null && !isNaN(number)) {
          // 精确匹配编号
          const document = await prisma.document.findFirst({
            where: {
              workspaceId,
              number,
              deletedAt: null
            },
            select: {
              id: true,
              number: true,
              title: true,
              docType: true
            }
          })

          if (document) {
            results = [{
              id: document.id,
              type: 'document',
              name: document.title,
              icon: formatDocumentCode(document.number),
              description: `类型: ${document.docType}`
            }]
          }
        } else {
          // 返回最近的文档
          const documents = await prisma.document.findMany({
            where: {
              workspaceId,
              deletedAt: null
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              number: true,
              title: true,
              docType: true
            }
          })

          results = documents.map(doc => ({
            id: doc.id,
            type: 'document',
            name: doc.title,
            icon: formatDocumentCode(doc.number),
            description: `类型: ${doc.docType}`
          }))
        }
        break
      }
    }

    return NextResponse.json({ results })
  } catch (error) {
    console.error('Shortcode search error:', error)
    return NextResponse.json({ results: [] }, { status: 500 })
  }
}
