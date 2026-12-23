/**
 * 全局通用图标定义
 * 所有使用这些实体名称的地方，统一使用这些图标以保持一致性
 */
import {
    Bell,
    ListTodo,
    FolderKanban,
    FileText,
    Building2,
    Wallet,
    LayoutDashboard,
    Users,
    Calendar,
    CheckSquare,
    User,
    Star,
    LibraryBig,
    type LucideIcon,
} from 'lucide-react'

/**
 * 全局实体图标映射
 * 用于 Sidebar、Settings、Mention 菜单等所有涉及这些实体的地方
 */
export const GLOBAL_ICONS = {
    // Sidebar 主导航
    notification: Bell,
    notifications: Bell,
    task: ListTodo,
    tasks: ListTodo,
    project: FolderKanban,
    projects: FolderKanban,
    document: FileText,
    documents: FileText,
    doc: FileText,
    docs: FileText,
    client: Building2,
    clients: Building2,
    enterpriseLibrary: LibraryBig,
    enterprise: LibraryBig,
    starredProjects: Star,
    starred: Star,

    // Settings 页面
    workspace: LayoutDashboard,
    teamMembers: Users,
    members: Users,
    member: User,
    weeklyPlan: Calendar,
    calendar: Calendar,

    // 其他常用
    agents: User,
    agent: User,
} as const satisfies Record<string, LucideIcon>

/**
 * 获取实体图标
 * @param entityType 实体类型
 * @param fallback 默认图标
 */
export function getEntityIcon(entityType: string, fallback: LucideIcon = FileText): LucideIcon {
    const normalizedType = entityType.toLowerCase().replace(/[-_]/g, '')
    return (GLOBAL_ICONS as Record<string, LucideIcon>)[normalizedType] || fallback
}

export type GlobalIconKey = keyof typeof GLOBAL_ICONS
