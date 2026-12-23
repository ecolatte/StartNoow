import 'server-only'

import { auth } from '@/auth'
import { checkWorkspacePermission, checkProjectPermission } from './permission'

// 从 permission-types 导入并重新导出，保持向后兼容
export {
    isPermissionError,
    type ResourceType,
    type ActionType,
    type AuthContext,
    type PermissionError
} from './permission-types'

import type { ResourceType, ActionType, AuthContext, PermissionError } from './permission-types'

/**
 * 工作区级别权限包装器
 *
 * @param resource 资源类型
 * @param action 操作类型
 * @param getWorkspaceId 从参数中提取 workspaceId 的函数
 * @param fn 业务逻辑函数
 *
 * @example
 * export const createLabel = withWorkspacePermission(
 *     'SETTINGS', 'CREATE',
 *     (workspaceId, data) => workspaceId,
 *     async (ctx, workspaceId, data) => {
 *         return prisma.label.create({ data: { ...data, workspaceId } })
 *     }
 * )
 */
export function withWorkspacePermission<TArgs extends unknown[], TResult>(
    resource: ResourceType,
    action: ActionType,
    getWorkspaceId: (...args: TArgs) => string | Promise<string>,
    fn: (ctx: AuthContext, ...args: TArgs) => Promise<TResult>
): (...args: TArgs) => Promise<TResult | PermissionError> {
    return async (...args: TArgs): Promise<TResult | PermissionError> => {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const workspaceId = await getWorkspaceId(...args)
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            workspaceId,
            resource,
            action
        )

        if (!hasPermission) {
            return { success: false, message: `没有权限执行此操作` }
        }

        return fn({ userId: session.user.id }, ...args)
    }
}

/**
 * 项目级别权限包装器
 *
 * @param resource 资源类型
 * @param action 操作类型
 * @param getProjectId 从参数中提取 projectId 的函数
 * @param fn 业务逻辑函数
 *
 * @example
 * export const createTask = withProjectPermission(
 *     'TASK', 'CREATE',
 *     (projectId, data) => projectId,
 *     async (ctx, projectId, data) => {
 *         return prisma.task.create({ data: { ...data, projectId } })
 *     }
 * )
 */
export function withProjectPermission<TArgs extends unknown[], TResult>(
    resource: ResourceType,
    action: ActionType,
    getProjectId: (...args: TArgs) => string | Promise<string>,
    fn: (ctx: AuthContext, ...args: TArgs) => Promise<TResult>
): (...args: TArgs) => Promise<TResult | PermissionError> {
    return async (...args: TArgs): Promise<TResult | PermissionError> => {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const projectId = await getProjectId(...args)
        const hasPermission = await checkProjectPermission(
            session.user.id,
            projectId,
            resource,
            action
        )

        if (!hasPermission) {
            return { success: false, message: `没有权限执行此操作` }
        }

        return fn({ userId: session.user.id }, ...args)
    }
}

/**
 * 仅认证包装器（不检查权限，只检查登录状态）
 * 用于个人数据操作等场景
 *
 * @example
 * export const getMyNotifications = withAuth(
 *     async (ctx) => {
 *         return prisma.notification.findMany({ where: { userId: ctx.userId } })
 *     }
 * )
 */
export function withAuth<TArgs extends unknown[], TResult>(
    fn: (ctx: AuthContext, ...args: TArgs) => Promise<TResult>
): (...args: TArgs) => Promise<TResult | PermissionError> {
    return async (...args: TArgs): Promise<TResult | PermissionError> => {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        return fn({ userId: session.user.id }, ...args)
    }
}

/**
 * 动态权限包装器 - 根据数据决定使用工作区还是项目权限
 *
 * @example
 * export const updateTask = withDynamicPermission(
 *     'TASK', 'UPDATE',
 *     async (taskId) => {
 *         const task = await prisma.task.findUnique({ where: { id: taskId } })
 *         return task?.projectId
 *             ? { type: 'project', id: task.projectId }
 *             : { type: 'workspace', id: task.workspaceId }
 *     },
 *     async (ctx, taskId, data) => { ... }
 * )
 */
export function withDynamicPermission<TArgs extends unknown[], TResult>(
    resource: ResourceType,
    action: ActionType,
    getScope: (...args: TArgs) => Promise<{ type: 'workspace' | 'project'; id: string }>,
    fn: (ctx: AuthContext, ...args: TArgs) => Promise<TResult>
): (...args: TArgs) => Promise<TResult | PermissionError> {
    return async (...args: TArgs): Promise<TResult | PermissionError> => {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const scope = await getScope(...args)
        const hasPermission = scope.type === 'project'
            ? await checkProjectPermission(session.user.id, scope.id, resource, action)
            : await checkWorkspacePermission(session.user.id, scope.id, resource, action)

        if (!hasPermission) {
            return { success: false, message: `没有权限执行此操作` }
        }

        return fn({ userId: session.user.id }, ...args)
    }
}

/**
 * 所有者或权限包装器 - 允许资源所有者或有权限的用户操作
 *
 * 适用于：评论、时间记录等用户创建的资源
 * 逻辑：如果是资源所有者，允许操作；否则检查权限
 *
 * @example
 * export const deleteComment = withOwnerOrDynamicPermission(
 *     'TASK', 'DELETE',
 *     async (commentId) => {
 *         const comment = await prisma.comment.findUnique({ where: { id: commentId } })
 *         return {
 *             ownerId: comment.authorId,
 *             scope: comment.task.projectId
 *                 ? { type: 'project', id: comment.task.projectId }
 *                 : { type: 'workspace', id: comment.task.workspaceId }
 *         }
 *     },
 *     async (ctx, commentId) => { ... }
 * )
 */
export function withOwnerOrDynamicPermission<TArgs extends unknown[], TResult>(
    resource: ResourceType,
    action: ActionType,
    getOwnerAndScope: (...args: TArgs) => Promise<{
        ownerId: string
        scope: { type: 'workspace' | 'project'; id: string }
    } | null>,
    fn: (ctx: AuthContext, ...args: TArgs) => Promise<TResult>,
    notFoundMessage = '资源不存在'
): (...args: TArgs) => Promise<TResult | PermissionError> {
    return async (...args: TArgs): Promise<TResult | PermissionError> => {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '请先登录' }
        }

        const ownerAndScope = await getOwnerAndScope(...args)
        if (!ownerAndScope) {
            return { success: false, message: notFoundMessage }
        }

        const { ownerId, scope } = ownerAndScope
        const isOwner = ownerId === session.user.id

        // 如果是所有者，直接允许
        if (isOwner) {
            return fn({ userId: session.user.id }, ...args)
        }

        // 否则检查权限
        const hasPermission = scope.type === 'project'
            ? await checkProjectPermission(session.user.id, scope.id, resource, action)
            : await checkWorkspacePermission(session.user.id, scope.id, resource, action)

        if (!hasPermission) {
            return { success: false, message: `没有权限执行此操作` }
        }

        return fn({ userId: session.user.id }, ...args)
    }
}
