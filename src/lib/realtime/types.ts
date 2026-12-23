/**
 * 实时更新事件类型定义
 * 用于 SSE 推送的事件协议
 */

// ============================================
// 实时事件类型枚举
// ============================================

export const RealtimeEventType = {
    // 通知相关
    NOTIFICATION_COUNT: 'NOTIFICATION_COUNT',
    NOTIFICATION_NEW: 'NOTIFICATION_NEW',

    // 项目相关
    PROJECT_CREATED: 'PROJECT_CREATED',
    PROJECT_UPDATED: 'PROJECT_UPDATED',
    PROJECT_DELETED: 'PROJECT_DELETED',
    PROJECT_UPDATE_POSTED: 'PROJECT_UPDATE_POSTED', // 项目动态发布
    PROJECT_UPDATE_COMMENT_ADDED: 'PROJECT_UPDATE_COMMENT_ADDED', // 项目动态评论


    // 任务相关
    TASK_CREATED: 'TASK_CREATED',
    TASK_UPDATED: 'TASK_UPDATED',
    TASK_DELETED: 'TASK_DELETED',
    TASK_STATUS_CHANGED: 'TASK_STATUS_CHANGED',
    TASK_COMMENT_ADDED: 'TASK_COMMENT_ADDED',

    // 文档相关
    DOC_CREATED: 'DOC_CREATED',
    DOC_UPDATED: 'DOC_UPDATED',
    DOC_DELETED: 'DOC_DELETED',
    DOC_TITLE_CHANGED: 'DOC_TITLE_CHANGED',

    // 阶段/里程碑相关
    PHASE_CREATED: 'PHASE_CREATED',
    PHASE_UPDATED: 'PHASE_UPDATED',
    PHASE_DELETED: 'PHASE_DELETED',
    PHASE_REORDERED: 'PHASE_REORDERED',

    // 成员相关
    MEMBER_ADDED: 'MEMBER_ADDED',
    MEMBER_REMOVED: 'MEMBER_REMOVED',
    MEMBER_ROLE_CHANGED: 'MEMBER_ROLE_CHANGED',

    // 工作空间邀请相关
    WORKSPACE_INVITATION_RECEIVED: 'WORKSPACE_INVITATION_RECEIVED',
    WORKSPACE_INVITATION_ACCEPTED: 'WORKSPACE_INVITATION_ACCEPTED',

    // 心跳/连接
    HEARTBEAT: 'HEARTBEAT',
    CONNECTED: 'CONNECTED',
} as const

export type RealtimeEventType = typeof RealtimeEventType[keyof typeof RealtimeEventType]

// ============================================
// 事件 Payload 类型定义
// ============================================

export interface BaseEventPayload {
    // 触发事件的用户 ID（用于排除自己触发的事件）
    actorId?: string
    // 触发事件的用户名称（用于显示通知）
    actorName?: string
    // 事件时间戳
    timestamp?: number
    // 工作空间 ID（用于筛选事件）
    workspaceId?: string
}

// 通知事件
export interface NotificationCountPayload extends BaseEventPayload {
    count: number
}

export interface NotificationNewPayload extends BaseEventPayload {
    id: string
    title: string
    message?: string
    type?: string
    link?: string
}

// 项目事件
export interface ProjectEventPayload extends BaseEventPayload {
    projectId: string
    projectName?: string
    // 变更的字段（用于细粒度更新）
    changedFields?: string[]
}

export interface ProjectUpdatePostedPayload extends BaseEventPayload {
    projectId: string
    updateId: string
    health?: string
}

export interface ProjectUpdateCommentPayload extends BaseEventPayload {
    projectId: string
    updateId: string
    commentId: string
}

// 任务事件
export interface TaskEventPayload extends BaseEventPayload {
    taskId: string
    projectId?: string
    parentId?: string // 父任务 ID（用于子任务更新）
    // 变更详情
    oldStatus?: string
    newStatus?: string
    changedFields?: string[]
}

export interface TaskCommentPayload extends BaseEventPayload {
    taskId: string
    commentId: string
    projectId?: string
}

// 文档事件
export interface DocEventPayload extends BaseEventPayload {
    docId: string
    projectId?: string
    folderId?: string
    title?: string
}

// 阶段事件
export interface PhaseEventPayload extends BaseEventPayload {
    phaseId: string
    projectId: string
    phaseName?: string
}

// 成员事件
export interface MemberEventPayload extends BaseEventPayload {
    memberId: string
    memberName?: string
    role?: string
}

// 工作空间邀请事件
export interface WorkspaceInvitationPayload extends BaseEventPayload {
    invitationId: string
    workspaceName: string
    inviterName?: string
    email?: string
    role?: string
}

// 心跳事件
export interface HeartbeatPayload {
    serverTime: number
}

// ============================================
// 统一事件消息结构
// ============================================

export interface RealtimeEvent<T = unknown> {
    type: RealtimeEventType
    payload: T
    // 可选的用户通知消息（显示 Toast）
    alert?: string
}

// 事件类型到 Payload 的映射
export interface RealtimeEventMap {
    [RealtimeEventType.NOTIFICATION_COUNT]: NotificationCountPayload
    [RealtimeEventType.NOTIFICATION_NEW]: NotificationNewPayload
    [RealtimeEventType.PROJECT_CREATED]: ProjectEventPayload
    [RealtimeEventType.PROJECT_UPDATED]: ProjectEventPayload
    [RealtimeEventType.PROJECT_DELETED]: ProjectEventPayload
    [RealtimeEventType.PROJECT_UPDATE_POSTED]: ProjectUpdatePostedPayload
    [RealtimeEventType.PROJECT_UPDATE_COMMENT_ADDED]: ProjectUpdateCommentPayload

    [RealtimeEventType.TASK_CREATED]: TaskEventPayload
    [RealtimeEventType.TASK_UPDATED]: TaskEventPayload
    [RealtimeEventType.TASK_DELETED]: TaskEventPayload
    [RealtimeEventType.TASK_STATUS_CHANGED]: TaskEventPayload
    [RealtimeEventType.TASK_COMMENT_ADDED]: TaskCommentPayload
    [RealtimeEventType.DOC_CREATED]: DocEventPayload
    [RealtimeEventType.DOC_UPDATED]: DocEventPayload
    [RealtimeEventType.DOC_DELETED]: DocEventPayload
    [RealtimeEventType.DOC_TITLE_CHANGED]: DocEventPayload
    [RealtimeEventType.PHASE_CREATED]: PhaseEventPayload
    [RealtimeEventType.PHASE_UPDATED]: PhaseEventPayload
    [RealtimeEventType.PHASE_DELETED]: PhaseEventPayload
    [RealtimeEventType.PHASE_REORDERED]: PhaseEventPayload
    [RealtimeEventType.MEMBER_ADDED]: MemberEventPayload
    [RealtimeEventType.MEMBER_REMOVED]: MemberEventPayload
    [RealtimeEventType.MEMBER_ROLE_CHANGED]: MemberEventPayload
    [RealtimeEventType.WORKSPACE_INVITATION_RECEIVED]: WorkspaceInvitationPayload
    [RealtimeEventType.WORKSPACE_INVITATION_ACCEPTED]: WorkspaceInvitationPayload
    [RealtimeEventType.HEARTBEAT]: HeartbeatPayload
    [RealtimeEventType.CONNECTED]: BaseEventPayload
}

// ============================================
// 辅助类型
// ============================================

// 订阅回调函数类型
export type RealtimeEventCallback<T extends RealtimeEventType> = (
    event: RealtimeEvent<RealtimeEventMap[T]>
) => void

// 订阅选项
export interface SubscriptionOptions {
    // 仅接收特定工作空间的事件
    workspaceId?: string
    // 仅接收特定项目的事件
    projectId?: string
    // 忽略自己触发的事件
    ignoreSelf?: boolean
}
