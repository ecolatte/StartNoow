/**
 * 活动记录相关的工具函数
 */

export interface ActivityData {
    action: string
    field: string | null
    oldValue: string | null
    newValue: string | null
    metadata: Record<string, unknown> | null
    user?: {
        id: string
        name: string | null
        avatarUrl: string | null
    }
}

export type ActivityCategory = 'project' | 'task' | 'phase' | 'member' | 'other'

export function getActivityCategory(activity: Pick<ActivityData, 'action' | 'field'>): ActivityCategory {
    switch (activity.action) {
        case 'TASK_ADDED':
        case 'SUBTASK_ADDED':
        case 'TASK_COMPLETED':
        case 'COMMENT_ADDED':
            return 'task'
        case 'PHASE_ADDED':
        case 'PHASE_UPDATED':
        case 'PHASE_DELETED':
        case 'PHASE_REORDERED':
            return 'phase'
        case 'MEMBER_ADDED':
        case 'MEMBER_REMOVED':
            return 'member'
        case 'CREATED':
        case 'STATUS_CHANGED':
        case 'AI_INTERVENTION_REQUESTED':
            return 'project'
        case 'UPDATED':
            if (activity.field === 'memberRole') return 'member'
            if (activity.field === 'name' || activity.field === 'description' || activity.field === 'lead' || activity.field === 'owner' || activity.field === 'startDate' || activity.field === 'endDate' || activity.field === 'health' || activity.field === 'client') {
                return 'project'
            }
            return 'other'
        default:
            return 'other'
    }
}

/**
 * 获取活动描述文本（同步函数，可在客户端组件中直接使用）
 */
export function getActivityDescription(activity: ActivityData): string {
    const userName = activity.user?.name || '未知用户'

    switch (activity.action) {
        case 'CREATED':
            return `${userName} 创建了项目`
        case 'UPDATED':
            if (activity.field === 'name') {
                return `${userName} 将项目名称从 "${activity.oldValue}" 改为 "${activity.newValue}"`
            }
            if (activity.field === 'description') {
                return `${userName} 更新了项目描述`
            }
            if (activity.field === 'update') {
                return `${userName} 发布了项目更新`
            }
            if (activity.field === 'lead') {
                return `${userName} 更新了项目负责人为 ${activity.newValue || '无'}`
            }
            if (activity.field === 'owner') {
                return `${userName} 将项目负责人转交给 ${activity.newValue || '未命名成员'}`
            }
            if (activity.field === 'memberRole') {
                const roleLabels: Record<string, string> = {
                    OWNER: '负责人',
                    MEMBER: '成员',
                    EXTERNAL: '外部成员',
                    VIEWER: '查看者',
                }
                const memberName = activity.metadata?.memberName || activity.newValue || '成员'
                return `${userName} 将 ${memberName} 的角色从 ${roleLabels[activity.oldValue || ''] || activity.oldValue || '未知'} 调整为 ${roleLabels[activity.newValue || ''] || activity.newValue || '未知'}`
            }
            if (activity.field === 'startDate') {
                return `${userName} 更新了开始日期`
            }
            if (activity.field === 'endDate') {
                return `${userName} 更新了结束日期`
            }
            if (activity.field === 'health') {
                const healthLabels: Record<string, string> = {
                    ON_TRACK: '正常',
                    AT_RISK: '有风险',
                    OFF_TRACK: '偏离',
                }
                return `${userName} 将健康状态改为 ${healthLabels[activity.newValue || ''] || activity.newValue}`
            }
            if (activity.field === 'client') {
                return `${userName} 更新了客户为 ${activity.newValue || '无'}`
            }
            return `${userName} 更新了项目 ${activity.field || ''}`
        case 'STATUS_CHANGED':
            const statusLabels: Record<string, string> = {
                PLANNED: '计划中',
                STARTED: '进行中',
                PAUSED: '暂停',
                COMPLETED: '已完成',
                CANCELED: '已取消',
            }
            return `${userName} 将状态从 "${statusLabels[activity.oldValue || ''] || activity.oldValue}" 改为 "${statusLabels[activity.newValue || ''] || activity.newValue}"`
        case 'MEMBER_ADDED':
            return `${userName} 添加了成员 ${String(activity.metadata?.memberName || '')}`
        case 'MEMBER_REMOVED':
            return `${userName} 移除了成员 ${String(activity.metadata?.memberName || '')}`
        case 'PHASE_ADDED':
            return `${userName} 添加了阶段 "${activity.newValue}"`
        case 'PHASE_UPDATED':
            return `${userName} 更新了阶段 "${activity.newValue}"`
        case 'PHASE_DELETED':
            return `${userName} 删除了阶段 "${activity.oldValue}"`
        case 'PHASE_REORDERED':
            return `${userName} 调整了阶段顺序`
        case 'LABEL_ADDED':
            return `${userName} 添加了标签 "${activity.newValue}"`
        case 'LABEL_REMOVED':
            return `${userName} 移除了标签 "${activity.oldValue}"`
        case 'TASK_ADDED':
            return `${userName} 添加了任务 "${activity.newValue}"`
        case 'SUBTASK_ADDED':
            return `${userName} 添加了子任务 "${activity.newValue}"${activity.metadata?.parentTaskTitle ? ` (父任务: ${String(activity.metadata.parentTaskTitle)})` : ''}`
        case 'TASK_COMPLETED':
            return `${userName} 完成了任务 "${activity.newValue}"`
        case 'COMMENT_ADDED':
            return `${userName} 添加了评论`
        case 'AI_INTERVENTION_REQUESTED':
            if (activity.metadata?.source === 'project_update_comment') {
                return `${userName} 呼叫了智能成员 ${String(activity.metadata?.aiEmployeeName || activity.newValue || '未命名成员')} 介入项目更新评论`
            }
            if (activity.metadata?.source === 'project_update') {
                return `${userName} 呼叫了智能成员 ${String(activity.metadata?.aiEmployeeName || activity.newValue || '未命名成员')} 介入项目更新`
            }
            if (activity.metadata?.source === 'document') {
                return `${userName} 呼叫了智能成员 ${String(activity.metadata?.aiEmployeeName || activity.newValue || '未命名成员')} 介入项目文档`
            }
            return `${userName} 呼叫了智能成员 ${activity.newValue || '未命名成员'} 介入项目`
        default:
            return `${userName} 进行了操作`
    }
}
