import { prisma } from '@/lib/prisma'
import { generateEmbedding, chunkText, vectorToString } from '@/lib/ai/embedding'
import { IndexResult } from './types'

/**
 * 索引单个文档
 * 将文档内容切片并生成向量存储
 */
export async function indexDocument(docId: string): Promise<IndexResult> {
    try {
        // 获取文档
        const doc = await prisma.document.findUnique({
            where: { id: docId },
            select: {
                id: true,
                title: true,
                markdown: true,
                content: true,
            },
        })

        if (!doc) {
            console.error(`Document not found: ${docId}`)
            return { success: false, chunks: 0, error: 'Document not found' }
        }

        // 提取文本内容
        let textContent = ''

        // 优先使用 markdown
        if (doc.markdown) {
            textContent = doc.markdown
        } else if (doc.content) {
            // 从 Tiptap JSON 提取纯文本
            textContent = extractTextFromTiptap(doc.content)
        }

        if (!textContent || textContent.trim().length === 0) {
            console.log(`Document ${docId} has no content to index`)
            return { success: true, chunks: 0 }
        }

        // 添加标题作为上下文
        const fullText = `${doc.title}\n\n${textContent}`

        // 切片
        const chunks = chunkText(fullText, 500, 50)

        if (chunks.length === 0) {
            return { success: true, chunks: 0 }
        }

        // 删除旧的 embedding 记录
        await prisma.$executeRaw`
      DELETE FROM document_embeddings WHERE "documentId" = ${docId}
    `

        // 为每个 chunk 生成向量并存储
        for (const chunk of chunks) {
            try {
                const embedding = await generateEmbedding(chunk)
                const vectorStr = vectorToString(embedding)

                // 使用原生 SQL 插入向量数据
                await prisma.$executeRaw`
          INSERT INTO document_embeddings (id, "documentId", content, embedding, "createdAt")
          VALUES (gen_random_uuid(), ${docId}, ${chunk}, ${vectorStr}::vector, NOW())
        `
            } catch (error) {
                console.error(`Failed to index chunk for document ${docId}:`, error)
                // 继续处理其他 chunks
            }
        }

        console.log(`Indexed document ${docId}: ${chunks.length} chunks`)
        return { success: true, chunks: chunks.length }
    } catch (error) {
        console.error(`Failed to index document ${docId}:`, error)
        return { success: false, chunks: 0, error: error instanceof Error ? error.message : String(error) }
    }
}

/**
 * 从 Tiptap JSON 内容提取纯文本
 */
function extractTextFromTiptap(content: unknown): string {
    if (!content || typeof content !== 'object') {
        return ''
    }

    const texts: string[] = []

    function traverse(node: unknown): void {
        if (!node || typeof node !== 'object') return

        const n = node as Record<string, unknown>

        if (n.type === 'text' && typeof n.text === 'string') {
            texts.push(n.text)
        }

        if (Array.isArray(n.content)) {
            for (const child of n.content) {
                traverse(child)
            }
        }
    }

    traverse(content)
    return texts.join(' ')
}

/**
 * 索引单个项目
 * 将项目信息生成摘要并存储向量
 */
export async function indexProject(projectId: string): Promise<IndexResult> {
    try {
        // 获取项目详情
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            include: {
                client: {
                    select: { name: true, industry: true, region: true },
                },
                owner: {
                    select: { name: true },
                },
            },
        })

        if (!project) {
            console.error(`Project not found: ${projectId}`)
            return { success: false, chunks: 0, error: 'Project not found' }
        }

        // 构建项目摘要文本
        const summaryParts: string[] = [
            `项目名称: ${project.name}`,
        ]

        if (project.description) {
            summaryParts.push(`项目描述: ${project.description}`)
        }

        if (project.client) {
            summaryParts.push(`客户: ${project.client.name}`)
            if (project.client.industry) {
                summaryParts.push(`行业: ${project.client.industry}`)
            }
            if (project.client.region) {
                summaryParts.push(`地区: ${project.client.region}`)
            }
        } else if (project.clientName) {
            summaryParts.push(`客户: ${project.clientName}`)
        }

        if (project.status) {
            summaryParts.push(`状态: ${project.status}`)
        }

        if (project.owner?.name) {
            summaryParts.push(`负责人: ${project.owner.name}`)
        }

        const summaryText = summaryParts.join('\n')

        // 生成向量
        const embedding = await generateEmbedding(summaryText)
        const vectorStr = vectorToString(embedding)

        // 删除旧记录并插入新记录 (使用 upsert 逻辑)
        await prisma.$executeRaw`
      DELETE FROM project_embeddings WHERE "projectId" = ${projectId}
    `

        await prisma.$executeRaw`
      INSERT INTO project_embeddings (id, "projectId", content, embedding, "createdAt")
      VALUES (gen_random_uuid(), ${projectId}, ${summaryText}, ${vectorStr}::vector, NOW())
    `

        console.log(`Indexed project ${projectId}`)
        return { success: true, chunks: 1 }
    } catch (error) {
        console.error(`Failed to index project ${projectId}:`, error)
        return { success: false, chunks: 0, error: error instanceof Error ? error.message : String(error) }
    }
}

/**
 * 重建所有文档索引
 */
export async function reindexAllDocuments(): Promise<{ success: boolean; total: number }> {
    try {
        const docs = await prisma.document.findMany({
            select: { id: true },
        })

        let indexed = 0
        for (const doc of docs) {
            const result = await indexDocument(doc.id)
            if (result.success) {
                indexed++
            }
        }

        console.log(`Reindexed ${indexed}/${docs.length} documents`)
        return { success: true, total: indexed }
    } catch (error) {
        console.error('Failed to reindex documents:', error)
        return { success: false, total: 0 }
    }
}

/**
 * 重建所有项目索引
 */
export async function reindexAllProjects(): Promise<{ success: boolean; total: number }> {
    try {
        const projects = await prisma.project.findMany({
            select: { id: true },
        })

        let indexed = 0
        for (const project of projects) {
            const result = await indexProject(project.id)
            if (result.success) {
                indexed++
            }
        }

        console.log(`Reindexed ${indexed}/${projects.length} projects`)
        return { success: true, total: indexed }
    } catch (error) {
        console.error('Failed to reindex projects:', error)
        return { success: false, total: 0 }
    }
}

// ============================================
// 任务索引 (Task Indexing)
// ============================================

/**
 * 索引单个任务
 * 将任务标题、描述和相关信息生成向量存储
 */
export async function indexTask(taskId: string): Promise<IndexResult> {
    try {
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: {
                project: {
                    select: { name: true, clientName: true },
                },
                phase: {
                    select: { name: true },
                },
                comments: {
                    select: { content: true },
                    take: 5, // 只取最近5条评论
                    orderBy: { createdAt: 'desc' },
                },
            },
        })

        if (!task) {
            console.error(`Task not found: ${taskId}`)
            return { success: false, chunks: 0, error: 'Task not found' }
        }

        // 构建任务摘要文本
        const summaryParts: string[] = [
            `任务标题: ${task.title}`,
        ]

        if (task.description) {
            summaryParts.push(`任务描述: ${task.description}`)
        }

        if (task.project?.name) {
            summaryParts.push(`所属项目: ${task.project.name}`)
        }

        if (task.project?.clientName) {
            summaryParts.push(`客户: ${task.project.clientName}`)
        }

        if (task.phase?.name) {
            summaryParts.push(`阶段: ${task.phase.name}`)
        }

        if (task.status) {
            summaryParts.push(`状态: ${task.status}`)
        }

        if (task.priority && task.priority !== 'NONE') {
            summaryParts.push(`优先级: ${task.priority}`)
        }


        // 添加评论内容（用于问题记录检索）
        if (task.comments && task.comments.length > 0) {
            summaryParts.push(`相关讨论: ${task.comments.map(c => c.content).join(' ')}`)
        }

        const summaryText = summaryParts.join('\n')

        // 生成向量
        const embedding = await generateEmbedding(summaryText)
        const vectorStr = vectorToString(embedding)

        // 删除旧记录并插入新记录
        await prisma.$executeRaw`
            DELETE FROM task_embeddings WHERE "taskId" = ${taskId}
        `

        await prisma.$executeRaw`
            INSERT INTO task_embeddings (id, "taskId", content, embedding, "createdAt")
            VALUES (gen_random_uuid(), ${taskId}, ${summaryText}, ${vectorStr}::vector, NOW())
        `

        console.log(`Indexed task ${taskId}`)
        return { success: true, chunks: 1 }
    } catch (error) {
        console.error(`Failed to index task ${taskId}:`, error)
        return { success: false, chunks: 0, error: error instanceof Error ? error.message : String(error) }
    }
}

/**
 * 重建所有任务索引
 */
export async function reindexAllTasks(): Promise<{ success: boolean; total: number }> {
    try {
        // 只索引有描述或评论的任务，避免索引过多空数据
        const tasks = await prisma.task.findMany({
            where: {
                OR: [
                    { description: { not: null } },
                    { comments: { some: {} } },
                ],
                deletedAt: null,
            },
            select: { id: true },
        })

        let indexed = 0
        for (const task of tasks) {
            const result = await indexTask(task.id)
            if (result.success) {
                indexed++
            }
        }

        console.log(`Reindexed ${indexed}/${tasks.length} tasks`)
        return { success: true, total: indexed }
    } catch (error) {
        console.error('Failed to reindex tasks:', error)
        return { success: false, total: 0 }
    }
}

// ============================================
// 客户索引 (Client Indexing)
// ============================================

/**
 * 索引单个客户
 * 将客户信息生成向量存储
 */
export async function indexClient(clientId: string): Promise<IndexResult> {
    try {
        const client = await prisma.client.findUnique({
            where: { id: clientId },
            include: {
                contacts: {
                    select: { name: true, role: true },
                },
                projects: {
                    select: { name: true, status: true },
                    take: 10,
                },
            },
        })

        if (!client) {
            console.error(`Client not found: ${clientId}`)
            return { success: false, chunks: 0, error: 'Client not found' }
        }

        // 构建客户摘要文本
        const summaryParts: string[] = [
            `客户名称: ${client.name}`,
        ]

        if (client.industry) {
            summaryParts.push(`行业: ${client.industry}`)
        }

        if (client.region) {
            summaryParts.push(`地区: ${client.region}`)
        }

        if (client.contacts && client.contacts.length > 0) {
            const contactStrs = client.contacts.map(c =>
                c.role ? `${c.name}(${c.role})` : c.name
            )
            summaryParts.push(`联系人: ${contactStrs.join(', ')}`)
        }

        if (client.projects && client.projects.length > 0) {
            summaryParts.push(`关联项目: ${client.projects.map(p => p.name).join(', ')}`)

            // 统计项目状态
            const completedCount = client.projects.filter(p => p.status === 'COMPLETED').length
            const activeCount = client.projects.filter(p => p.status === 'STARTED').length
            if (completedCount > 0 || activeCount > 0) {
                summaryParts.push(`项目统计: ${completedCount}个已完成, ${activeCount}个进行中`)
            }
        }

        const summaryText = summaryParts.join('\n')

        // 生成向量
        const embedding = await generateEmbedding(summaryText)
        const vectorStr = vectorToString(embedding)

        // 删除旧记录并插入新记录
        await prisma.$executeRaw`
            DELETE FROM client_embeddings WHERE "clientId" = ${clientId}
        `

        await prisma.$executeRaw`
            INSERT INTO client_embeddings (id, "clientId", content, embedding, "createdAt")
            VALUES (gen_random_uuid(), ${clientId}, ${summaryText}, ${vectorStr}::vector, NOW())
        `

        console.log(`Indexed client ${clientId}`)
        return { success: true, chunks: 1 }
    } catch (error) {
        console.error(`Failed to index client ${clientId}:`, error)
        return { success: false, chunks: 0, error: error instanceof Error ? error.message : String(error) }
    }
}

/**
 * 重建所有客户索引
 */
export async function reindexAllClients(): Promise<{ success: boolean; total: number }> {
    try {
        const clients = await prisma.client.findMany({
            select: { id: true },
        })

        let indexed = 0
        for (const client of clients) {
            const result = await indexClient(client.id)
            if (result.success) {
                indexed++
            }
        }

        console.log(`Reindexed ${indexed}/${clients.length} clients`)
        return { success: true, total: indexed }
    } catch (error) {
        console.error('Failed to reindex clients:', error)
        return { success: false, total: 0 }
    }
}

// ============================================
// 全量重建索引
// ============================================

/**
 * 重建所有知识库索引
 */
export async function reindexAll(): Promise<{
    success: boolean
    documents: number
    projects: number
    tasks: number
    clients: number
}> {
    console.log('[RAGIndexer] Starting full reindex...')

    const docResult = await reindexAllDocuments()
    const projectResult = await reindexAllProjects()
    const taskResult = await reindexAllTasks()
    const clientResult = await reindexAllClients()

    const success = docResult.success && projectResult.success && taskResult.success && clientResult.success

    console.log(`[RAGIndexer] Full reindex completed: ${docResult.total} docs, ${projectResult.total} projects, ${taskResult.total} tasks, ${clientResult.total} clients`)

    return {
        success,
        documents: docResult.total,
        projects: projectResult.total,
        tasks: taskResult.total,
        clients: clientResult.total,
    }
}
