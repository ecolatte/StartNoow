// 智能指令定义
export type CommandAction =
    | { type: 'navigate'; path: string }
    | { type: 'dialog'; dialog: 'create-task' | 'import-file' }
    | { type: 'ai-message'; message: string }  // 发送 AI 消息
    | { type: 'custom'; handler: string }

export interface Command {
    id: string
    label: string
    description: string
    icon: string // Lucide icon name
    keywords: string[]
    action: CommandAction
}

export const COMMANDS: Command[] = [
    {
        id: 'new-doc',
        label: '新建文档',
        description: '创建一个新的文档',
        icon: 'FilePlus',
        keywords: ['new doc', '新建文档', 'xjwd', 'document', 'wd'],
        action: { type: 'navigate', path: '/dashboard?view=doc&new=true' }
    },
    {
        id: 'new-contract',
        label: '新建合同',
        description: '创建一个新的合同',
        icon: 'FileText',
        keywords: ['new contract', '新建合同', 'xjht', 'contract', 'ht'],
        action: { type: 'navigate', path: '/dashboard?view=doc&new=true&type=CONTRACT' }
    },
    {
        id: 'new-task',
        label: '新建任务',
        description: '创建一个新的任务',
        icon: 'ListPlus',
        keywords: ['new task', '新建任务', 'xjrw', 'rw', 'task'],
        action: { type: 'ai-message', message: '帮我新建一个任务' }
    },
    {
        id: 'new-project',
        label: '新建项目',
        description: '创建一个新的项目',
        icon: 'FolderKanban',
        keywords: ['new project', '新建项目', 'xjxm', 'xm', 'project'],
        action: { type: 'ai-message', message: '帮我规划一个新项目' }
    },
    {
        id: 'goto-projects',
        label: '项目列表',
        description: '查看所有项目',
        icon: 'FolderKanban',
        keywords: ['projects', '项目', 'xm', 'xiangmu'],
        action: { type: 'navigate', path: '/dashboard' }  // 项目在侧边栏
    },
    {
        id: 'goto-docs',
        label: '文档列表',
        description: '查看所有文档',
        icon: 'FileText',
        keywords: ['docs', '文档', 'wendang'],
        action: { type: 'navigate', path: '/dashboard' }  // 文档在侧边栏
    },
    {
        id: 'goto-dashboard',
        label: '仪表盘',
        description: '返回首页仪表盘',
        icon: 'LayoutDashboard',
        keywords: ['dashboard', '首页', 'home', 'sy', 'shouye'],
        action: { type: 'navigate', path: '/dashboard' }
    },
]

/**
 * 根据输入文本匹配指令
 * @param input 用户输入
 * @param limit 最大返回数量
 */
export function matchCommands(input: string, limit: number = 5): Command[] {
    if (!input.trim()) return []

    const query = input.toLowerCase().trim()

    return COMMANDS
        .filter(cmd => {
            // 匹配 label
            if (cmd.label.toLowerCase().includes(query)) return true
            // 匹配 keywords
            return cmd.keywords.some(kw => kw.toLowerCase().includes(query))
        })
        .slice(0, limit)
}
