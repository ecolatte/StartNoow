import { prisma } from '@/lib/prisma'

export interface EnrichedContextData {
    projectId?: string
    projectName?: string
    projectDescription?: string
    clientName?: string
    startDate?: string
    endDate?: string
    projectStatus?: string
    [key: string]: any
}

/**
 * 增强项目上下文信息
 * 获取项目的详细信息（描述、预算、客户等）
 */
export async function enrichProjectContext(
    projectId: string,
    initialData: Record<string, any>
): Promise<EnrichedContextData> {
    let enrichedData: EnrichedContextData = { ...initialData }

    try {
        const projectDetail = await prisma.project.findUnique({
            where: { id: projectId },
            select: {
                id: true,
                name: true,
                description: true,
                startDate: true,
                endDate: true,
                status: true,
                client: {
                    select: { name: true }
                }
            }
        })

        if (projectDetail) {
            enrichedData = {
                ...enrichedData,
                projectId: projectDetail.id,
                projectName: projectDetail.name || enrichedData.projectName,
                projectDescription: projectDetail.description || '',
                clientName: projectDetail.client?.name || '',
                startDate: projectDetail.startDate ? projectDetail.startDate.toISOString().split('T')[0] : undefined,
                endDate: projectDetail.endDate ? projectDetail.endDate.toISOString().split('T')[0] : undefined,
                projectStatus: projectDetail.status,
            }
            console.log('[Context] 📦 Project context enriched:', {
                name: enrichedData.projectName,
                hasDescription: !!enrichedData.projectDescription,
            })
        }
    } catch (err) {
        console.error('[Context] Failed to enrich project context:', err)
    }

    return enrichedData
}

export interface LastCreatedTaskInfo {
    id: string
    title: string
}

/**
 * 查找最近创建的任务
 * 仅从当前对话历史中查找 createTask 工具的调用结果
 */
export async function findLastCreatedTask(
    messages: any[],
    userId?: string,
    workspaceId?: string
): Promise<LastCreatedTaskInfo | null> {
    let lastCreatedTaskInfo: LastCreatedTaskInfo | null = null

    try {
        // 调试：打印消息结构概况
        console.log('[Context] 🔍 Debug: messages count =', messages.length)

        // 收集最近创建的所有任务，优先选择根任务（没有 parentId 的任务）
        const recentCreatedTasks: Array<{ id: string; title: string; parentId?: string | null }> = []

        // 倒序遍历消息寻找最近一次成功的 createTask 调用
        for (let i = messages.length - 1; i >= 0; i--) {
            const msg = messages[i]
            // 仅查找最近 30 条消息（约 15 轮对话），避免上下文过远
            if (messages.length - i > 30) break

            // 处理 tool 角色消息 (Vercel AI SDK 格式)
            if (msg.role === 'tool') {
                const content = Array.isArray(msg.content) ? msg.content : [msg.content]
                for (const part of content) {
                    // 检查是否是 createTask 的结果
                    const toolName = part.toolName || part.name
                    if (toolName === 'createTask') {
                        const result = part.result
                        let data = result
                        if (typeof result === 'string') {
                            try { data = JSON.parse(result) } catch (e) { }
                        }

                        if (data && data.success && data.data && data.data.id) {
                            recentCreatedTasks.push({
                                id: data.data.id,
                                title: data.data.title || '未命名任务',
                                parentId: data.data.parentId
                            })
                        }
                    }
                }
            }
        }

        // 优先选择根任务（没有 parentId 的任务），如果没有根任务则使用最近的任务
        if (recentCreatedTasks.length > 0) {
            const rootTask = recentCreatedTasks.find(task => !task.parentId)
            lastCreatedTaskInfo = rootTask || recentCreatedTasks[0]
            console.log('[Context] 🧠 Selection: Selected task type:', rootTask ? 'root task' : 'subtask', lastCreatedTaskInfo)
            return lastCreatedTaskInfo
        }

        // 对话历史中没有找到 createTask 调用结果，不注入任务上下文
        console.log('[Context] 🧠 Injection: No last created task found in recent history')
    } catch (err) {
        console.error('[Context] Failed to parse last created task:', err)
    }

    return lastCreatedTaskInfo
}
