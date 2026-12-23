import { prisma } from '@/lib/prisma'

/**
 * 获取工作区可用项目列表
 * 用于 System Prompt 中的项目名称识别
 */
export async function getAvailableProjectsList(workspaceId: string): Promise<string> {
    try {
        const projects = await prisma.project.findMany({
            where: {
                workspaceId,
                deletedAt: null,
                status: { not: 'DELETED' },
            },
            select: {
                id: true,
                name: true,
                number: true,
            },
            orderBy: { updatedAt: 'desc' },
            take: 20, // 限制数量避免过长
        })

        if (projects.length > 0) {
            const projectList = projects
                .map(p => `- ${p.name} (ID: ${p.id}, 编号: P-${p.number})`)
                .join('\n')

            return `\n\n## 📁 可用项目列表
当用户消息中提到项目名称时，请从以下列表中精确匹配：
${projectList}

**识别模式**：
- "在项目XXX中创建..." → XXX 是项目名
- "给XXX加个任务" → 如果XXX能匹配上面的项目名 → 使用该项目；否则XXX可能是任务名的一部分
- "在XXX里..." / "XXX项目..." → XXX 是项目名
- **精确匹配优先**：只有当消息中的词能精确匹配项目列表时，才认为是项目名

**优先级**：用户消息中明确的项目名 > 页面上下文

**注意**：
- 必须使用 projectId 而非 projectName 参数
- 如果无法确定是否是项目名，保守处理：使用页面上下文或不指定项目`
        }
    } catch (err) {
        console.error('[Context] Failed to load project list:', err)
    }

    return ''
}
