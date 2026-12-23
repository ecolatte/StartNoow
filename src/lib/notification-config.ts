/**
 * 通知类型枚举
 */
export type NotificationType = 'TASK_ASSIGNED' | 'TEAM_INVITE' | 'SYSTEM_ANNOUNCEMENT' | 'MENTION'

/**
 * 单个通知类型的设置
 */
export interface NotificationTypeSetting {
    toast: boolean  // 是否显示弹窗
    list: boolean   // 是否显示在列表中
}

/**
 * 通知设置
 */
export interface NotificationSettings {
    TASK_ASSIGNED: NotificationTypeSetting
    TEAM_INVITE: NotificationTypeSetting
    SYSTEM_ANNOUNCEMENT: NotificationTypeSetting
    MENTION: NotificationTypeSetting
}

/**
 * 默认通知设置 - 所有通知默认开启
 */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
    TASK_ASSIGNED: { toast: true, list: true },
    TEAM_INVITE: { toast: true, list: true },
    SYSTEM_ANNOUNCEMENT: { toast: true, list: true },
    MENTION: { toast: true, list: true },
}

/**
 * 通知类型的分类和标签
 */
export const NOTIFICATION_TYPE_CONFIG: {
    type: NotificationType
    category: string
    label: string
}[] = [
        { type: 'TASK_ASSIGNED', category: '任务', label: '任务指派' },
        { type: 'TEAM_INVITE', category: '团队', label: '团队邀请' },
        { type: 'SYSTEM_ANNOUNCEMENT', category: '团队', label: '系统公告' },
        { type: 'MENTION', category: '消息', label: '@提及' },
    ]

export const NOTIFICATION_SETTINGS_KEY = 'notification_settings'
