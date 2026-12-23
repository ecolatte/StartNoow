/**
 * Document Tools
 * 文档原子工具 - 提供文档的 CRUD 操作
 */

import { z } from 'zod/v4'
import type { ToolDefinition, ToolExecutionContext, ToolResult, ToolResultWithNavigation } from '../types'
import { createDoc, updateDoc, getDoc, getDocs, deleteDoc } from '@/app/actions/doc'
import { prisma } from '@/lib/prisma'

// ============================================
// Document Tool Types
// ============================================

/**
 * 文档类型
 */
export const DocTypeEnum = z.enum(['GENERAL', 'CONTRACT'])
export type DocType = z.infer<typeof DocTypeEnum>

/**
 * 创建文档参数
 */
export const CreateDocumentParamsSchema = z.object({
  title: z.string().describe('文档标题'),
  workspaceId: z.string().describe('工作区 ID'),
  projectId: z.string().optional().describe('关联项目 ID'),
  folderId: z.string().optional().describe('文件夹 ID'),
  docType: DocTypeEnum.optional().describe('文档类型'),
  content: z.string().optional().describe('初始内容（纯文本）'),
})
export type CreateDocumentParams = z.infer<typeof CreateDocumentParamsSchema>

/**
 * 查询文档参数
 */
export const QueryDocumentsParamsSchema = z.object({
  workspaceId: z.string().describe('工作区 ID'),
  projectId: z.string().optional().describe('项目 ID'),
  search: z.string().optional().describe('搜索关键词'),
  limit: z.number().optional().default(20).describe('返回数量限制'),
  offset: z.number().optional().default(0).describe('偏移量'),
})
export type QueryDocumentsParams = z.infer<typeof QueryDocumentsParamsSchema>

/**
 * 获取文档详情参数
 */
export const GetDocumentDetailParamsSchema = z.object({
  documentId: z.string().describe('文档 ID'),
})
export type GetDocumentDetailParams = z.infer<typeof GetDocumentDetailParamsSchema>

// ============================================
// Document Tools Implementation
// ============================================

/**
 * 创建文档工具
 */
export const createDocument: ToolDefinition = {
  name: 'createDocument',
  description: '创建新文档。可以关联到项目，也可以创建独立文档。',
  type: 'atomic',
  parameters: {
    title: {
      type: 'string',
      description: '文档标题',
      required: true,
    },
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    projectId: {
      type: 'string',
      description: '关联项目 ID（可选）',
      required: false,
    },
    folderId: {
      type: 'string',
      description: '文件夹 ID（可选）',
      required: false,
    },
    docType: {
      type: 'enum',
      enum: ['GENERAL', 'CONTRACT'],
      description: '文档类型：GENERAL（普通文档）或 CONTRACT（合同）',
      required: false,
    },
  },
  execute: async (params, context): Promise<ToolResultWithNavigation> => {
    try {
      const { title, workspaceId, projectId, folderId, docType } = params as CreateDocumentParams

      const result = await createDoc(
        title,
        projectId,
        folderId,
        undefined, // docFolderId
        docType as 'GENERAL' | 'CONTRACT' | undefined,
        workspaceId
      )

      if (!result.success) {
        return {
          success: false,
          message: result.error || '创建文档失败',
          error: result.error,
        }
      }

      return {
        success: true,
        message: `文档「${title}」创建成功`,
        data: {
          id: result.data.id,
          title: result.data.title,
          projectId: result.data.projectId,
          createdAt: result.data.createdAt,
        },
        // 导航到新创建的文档详情页
        navigation: {
          action: 'navigate',
          target: {
            view: 'doc',
            id: result.data.id,
          },
        },
      }
    } catch (error) {
      return {
        success: false,
        message: '创建文档时发生错误',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

/**
 * 查询文档工具
 */
export const queryDocuments: ToolDefinition = {
  name: 'queryDocuments',
  description: '查询文档列表。可以按项目筛选，也可以搜索关键词。',
  type: 'atomic',
  parameters: {
    workspaceId: {
      type: 'string',
      description: '工作区 ID',
      required: true,
    },
    projectId: {
      type: 'string',
      description: '项目 ID（可选，筛选特定项目的文档）',
      required: false,
    },
    search: {
      type: 'string',
      description: '搜索关键词（可选，搜索标题）',
      required: false,
    },
    limit: {
      type: 'number',
      description: '返回数量限制，默认 20',
      required: false,
      default: 20,
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const { workspaceId, projectId, search, limit = 20 } = params as QueryDocumentsParams

      // 如果指定了项目，使用项目文档查询
      if (projectId) {
        const result = await getDocs(workspaceId, projectId)
        if (!result.success) {
          return {
            success: false,
            message: result.error || '查询文档失败',
            error: result.error,
          }
        }

        let docs = result.data || []

        // 如果有搜索关键词，过滤结果
        if (search) {
          const searchLower = search.toLowerCase()
          docs = docs.filter((doc: any) =>
            doc.title?.toLowerCase().includes(searchLower)
          )
        }

        return {
          success: true,
          message: `找到 ${docs.length} 个文档`,
          data: {
            total: docs.length,
            documents: docs.slice(0, limit).map((doc: any) => ({
              id: doc.id,
              title: doc.title,
              projectId: doc.projectId,
              updatedAt: doc.updatedAt,
            })),
          },
        }
      }

      // 否则查询工作区所有文档
      const whereClause: any = {
        workspaceId,
        deletedAt: null,
      }

      if (search) {
        whereClause.title = {
          contains: search,
          mode: 'insensitive',
        }
      }

      const docs = await prisma.document.findMany({
        where: whereClause,
        select: {
          id: true,
          title: true,
          projectId: true,
          updatedAt: true,
          author: {
            select: { name: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      })

      return {
        success: true,
        message: `找到 ${docs.length} 个文档`,
        data: {
          total: docs.length,
          documents: docs.map(doc => ({
            id: doc.id,
            title: doc.title,
            projectId: doc.projectId,
            updatedAt: doc.updatedAt,
            author: doc.author?.name,
          })),
        },
      }
    } catch (error) {
      return {
        success: false,
        message: '查询文档时发生错误',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

/**
 * 获取文档详情工具
 */
export const getDocumentDetail: ToolDefinition = {
  name: 'getDocumentDetail',
  description: '获取文档的详细信息，包括标题、内容摘要等。',
  type: 'atomic',
  parameters: {
    documentId: {
      type: 'string',
      description: '文档 ID',
      required: true,
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const { documentId } = params as GetDocumentDetailParams

      const resolvedDocumentId = await (async () => {
        const input = (documentId || '').trim()
        if (!input) return null

        const cuidLike = /^[a-z0-9]{15,}$/i
        if (cuidLike.test(input)) return input

        const match = /^d[\s\-_]?(\d+)$/i.exec(input)
        if (!match) return null

        const number = parseInt(match[1], 10)
        if (!Number.isFinite(number)) return null

        const doc = await prisma.document.findUnique({
          where: { workspaceId_number: { workspaceId: context.workspaceId, number } },
          select: { id: true },
        })
        return doc?.id ?? null
      })()

      if (!resolvedDocumentId) {
        return {
          success: false,
          message: '未找到文档，请检查文档编号/ID',
          error: 'Document not found',
        }
      }

      const result = await getDoc(resolvedDocumentId)

      if (!result.success || !result.data) {
        return {
          success: false,
          message: result.error || '文档不存在',
          error: result.error,
        }
      }

      const doc = result.data

      // 提取内容摘要（如果有）
      let contentSummary = ''
      if (doc.content && typeof doc.content === 'object') {
        const content = doc.content as any
        if (content.content && Array.isArray(content.content)) {
          // 提取前几个段落的文本
          const textParts: string[] = []
          for (const node of content.content.slice(0, 5)) {
            if (node.type === 'paragraph' && node.content) {
              const text = node.content
                .filter((c: any) => c.type === 'text')
                .map((c: any) => c.text)
                .join('')
              if (text) textParts.push(text)
            }
          }
          contentSummary = textParts.join('\n').slice(0, 500)
          if (contentSummary.length === 500) contentSummary += '...'
        }
      }

      return {
        success: true,
        message: `获取文档「${doc.title}」成功`,
        data: {
          id: doc.id,
          title: doc.title,
          projectId: doc.projectId,
          docType: doc.docType,
          contentSummary,
          author: doc.author?.name,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        },
      }
    } catch (error) {
      return {
        success: false,
        message: '获取文档详情时发生错误',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

// ============================================
// 读取文档内容工具 (服务端实现)
// ============================================

/**
 * 读取文档内容参数
 */
export const ReadDocumentContentParamsSchema = z.object({
  docId: z.string().describe('文档 ID'),
  scope: z.enum(['full', 'selection']).optional().default('full').describe('读取范围：full 全文，selection 选区'),
  format: z.enum(['text', 'markdown', 'html']).optional().default('markdown').describe('返回格式'),
})
export type ReadDocumentContentParams = z.infer<typeof ReadDocumentContentParamsSchema>

/**
 * 从 ProseMirror JSON 内容提取纯文本
 */
function extractTextFromProseMirrorJson(json: any): string {
  if (!json || typeof json !== 'object') return ''

  const textParts: string[] = []

  function traverse(node: any) {
    if (!node) return

    if (node.type === 'text' && node.text) {
      textParts.push(node.text)
    } else if (node.type === 'heading' && node.content) {
      const level = node.attrs?.level || 1
      const headingText = node.content.map((c: any) => c.text || '').join('')
      textParts.push('\n' + '#'.repeat(level) + ' ' + headingText + '\n')
    } else if (node.type === 'paragraph') {
      if (node.content) {
        node.content.forEach(traverse)
      }
      textParts.push('\n')
    } else if (node.type === 'bulletList' || node.type === 'orderedList') {
      if (node.content) {
        node.content.forEach((item: any, idx: number) => {
          const prefix = node.type === 'bulletList' ? '- ' : `${idx + 1}. `
          textParts.push(prefix)
          if (item.content) {
            item.content.forEach(traverse)
          }
          textParts.push('\n')
        })
      }
    } else if (node.type === 'blockquote') {
      textParts.push('> ')
      if (node.content) {
        node.content.forEach(traverse)
      }
    } else if (node.content && Array.isArray(node.content)) {
      node.content.forEach(traverse)
    }
  }

  if (json.content) {
    json.content.forEach(traverse)
  }

  return textParts.join('').trim()
}

/**
 * 从 ProseMirror JSON 提取文档大纲
 */
function extractOutlineFromProseMirrorJson(json: any): Array<{ level: number; text: string }> {
  const outline: Array<{ level: number; text: string }> = []

  function traverse(node: any) {
    if (!node) return

    if (node.type === 'heading' && node.content) {
      outline.push({
        level: node.attrs?.level || 1,
        text: node.content.map((c: any) => c.text || '').join('')
      })
    } else if (node.content && Array.isArray(node.content)) {
      node.content.forEach(traverse)
    }
  }

  if (json?.content) {
    json.content.forEach(traverse)
  }

  return outline
}

/**
 * 从 ProseMirror JSON 提取 Mention 节点
 * 支持识别 task、document、member、project、client、agent 类型
 */
function extractMentionsFromProseMirrorJson(json: any): Array<{
  type: string
  id: string
  label: string
  context?: string  // Mention 周围的上下文文本
}> {
  const mentions: Array<{ type: string; id: string; label: string; context?: string }> = []

  function traverse(node: any, parentContext?: string) {
    if (!node) return

    // 检测 mention 节点
    if (node.type === 'mention' && node.attrs) {
      mentions.push({
        type: node.attrs.type || 'unknown',
        id: node.attrs.id || '',
        label: node.attrs.label || node.attrs.name || '',
        context: parentContext,
      })
    }

    // 获取当前节点的文本上下文
    let currentContext = parentContext
    if (node.type === 'paragraph' || node.type === 'listItem') {
      // 提取段落或列表项的文本作为上下文
      const textParts: string[] = []
      if (node.content) {
        for (const child of node.content) {
          if (child.type === 'text' && child.text) {
            textParts.push(child.text)
          } else if (child.type === 'mention' && child.attrs?.label) {
            textParts.push(`@${child.attrs.label}`)
          }
        }
      }
      currentContext = textParts.join('').slice(0, 100)
    }

    // 递归处理子节点
    if (node.content && Array.isArray(node.content)) {
      node.content.forEach((child: any) => traverse(child, currentContext))
    }
  }

  if (json?.content) {
    json.content.forEach((node: any) => traverse(node))
  }

  return mentions
}

/**
 * 读取文档内容工具 (服务端实现)
 * 从数据库读取文档内容，返回 Markdown 格式
 */
export const readDocumentContent: ToolDefinition = {
  name: 'readDocumentContent',
  description: '读取文档的完整内容。用于在编辑、优化文档前获取当前内容。返回 Markdown 格式的文本。',
  type: 'atomic',
  parameters: {
    docId: {
      type: 'string',
      description: '文档 ID',
      required: true,
    },
    scope: {
      type: 'enum',
      enum: ['full', 'selection'],
      description: '读取范围：full 全文，selection 选区（当前只支持 full）',
      required: false,
      default: 'full',
    },
    format: {
      type: 'enum',
      enum: ['text', 'markdown', 'html'],
      description: '返回格式：text 纯文本，markdown（推荐），html',
      required: false,
      default: 'markdown',
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const { docId, scope = 'full', format = 'markdown' } = params as ReadDocumentContentParams

      // 从数据库获取文档
      const doc = await prisma.document.findUnique({
        where: { id: docId },
        select: {
          id: true,
          title: true,
          content: true,
          updatedAt: true,
        },
      })

      if (!doc) {
        return {
          success: false,
          message: '文档不存在',
          error: 'Document not found',
        }
      }

      // 解析 ProseMirror JSON 内容
      const jsonContent = doc.content as any

      // 提取文本内容
      const textContent = extractTextFromProseMirrorJson(jsonContent)

      // 提取文档大纲
      const outline = extractOutlineFromProseMirrorJson(jsonContent)

      // 提取 Mention 节点（任务、文档、成员等引用）
      const mentions = extractMentionsFromProseMirrorJson(jsonContent)

      // 根据格式返回
      let content: string
      if (format === 'html') {
        // 如果需要 HTML，返回提示（当前不支持完整 HTML 转换）
        content = textContent
      } else {
        // text 或 markdown
        content = textContent
      }

      return {
        success: true,
        message: `已读取文档「${doc.title}」的内容`,
        data: {
          docId: doc.id,
          title: doc.title,
          content,
          charCount: content.length,
          outline,
          mentions,  // 🆕 包含文档中的 @mention 引用
          updatedAt: doc.updatedAt,
        },
      }
    } catch (error) {
      return {
        success: false,
        message: '读取文档内容时发生错误',
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

// ============================================
// 删除文档工具
// ============================================

/**
 * 删除文档参数
 */
export const DeleteDocumentParamsSchema = z.object({
  documentId: z.string().describe('文档 ID'),
})
export type DeleteDocumentParams = z.infer<typeof DeleteDocumentParamsSchema>

/**
 * 删除文档工具
 */
export const deleteDocument: ToolDefinition = {
  name: 'deleteDocument',
  description: '删除文档（软删除）。删除后可能可以从回收站恢复。',
  type: 'atomic',
  parameters: {
    documentId: {
      type: 'string',
      description: '文档 ID',
      required: true,
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    try {
      const { documentId } = params as DeleteDocumentParams

      const result = await deleteDoc(documentId)

      if (!result.success) {
        return {
          success: false,
          message: `文档删除失败：${result.error || '未知错误'}`,
          error: result.error,
        }
      }

      return {
        success: true,
        message: '文档已删除',
        data: {
          deletedDocumentId: documentId,
        },
        navigation: {
          action: 'navigate',
          target: {
            view: 'docs', // 导航到文档列表
          },
        },
      }
    } catch (error) {
      return {
        success: false,
        message: `删除文档失败：${error instanceof Error ? error.message : String(error)}`,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
}

// ============================================
// OpenArtifact 工具 (客户端执行)
// ============================================

/**
 * 打开 Artifact（客户端工具）
 * 用于在 UI 中展示结构化数据，如风险报告等
 * 实际执行在客户端 client-tool-executor.tsx 中进行
 */
export const openArtifact: ToolDefinition = {
  name: 'openArtifact',
  description: '在 UI 中展示结构化数据或报告。用于展示风险报告、研究报告等可视化内容。',
  type: 'ui', // 标记为客户端 UI 工具
  parameters: {
    type: {
      type: 'string',
      description: 'Artifact 类型，如 risk_report、research_report、doc_outline、marketing_plan',
      required: true,
    },
    title: {
      type: 'string',
      description: '显示标题',
      required: false,
    },
    data: {
      type: 'object',
      description: 'Artifact 数据，结构取决于类型',
      required: true,
    },
  },
  execute: async (params, context): Promise<ToolResult> => {
    // 客户端工具，服务端不执行，返回成功让客户端处理
    return {
      success: true,
      message: '已打开 Artifact',
      data: params,
    }
  },
}

// ============================================
// Export All Document Tools
// ============================================

export const documentTools: ToolDefinition[] = [
  createDocument,
  queryDocuments,
  getDocumentDetail,
  readDocumentContent,
  deleteDocument,
  openArtifact,
]

