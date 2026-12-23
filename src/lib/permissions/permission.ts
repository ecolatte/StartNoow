/**
 * 权限检查服务 (RBAC - Role Based Access Control)
 * 从数据库 role_permissions 表读取权限配置
 */

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import { prisma } from '@/lib/prisma'
import type { UserRole, PermissionScope, PermissionResource, PermissionAction, ProjectMemberRole } from '@prisma/client'

// 权限缓存 (进程级别，减少数据库查询)
let permissionCache: Map<string, boolean> | null = null
let cacheTimestamp: number = 0
const CACHE_TTL = 5 * 60 * 1000 // 5分钟缓存

// 特殊规则缓存
let ruleCache: Map<string, boolean> | null = null
let ruleCacheTimestamp: number = 0

/**
 * 构建缓存 key
 */
function buildCacheKey(
    role: UserRole,
    scope: PermissionScope,
    resource: PermissionResource,
    action: PermissionAction
): string {
    return `${role}:${scope}:${resource}:${action}`
}

/**
 * 加载所有权限到缓存
 */
async function loadPermissionCache(): Promise<Map<string, boolean>> {
    const now = Date.now()

    // 如果缓存有效，直接返回
    if (permissionCache && (now - cacheTimestamp) < CACHE_TTL) {
        return permissionCache
    }

    // 从数据库加载所有权限
    const permissions = await prisma.rolePermission.findMany({
        select: {
            role: true,
            scope: true,
            resource: true,
            action: true,
            allowed: true,
        },
    })

    // 构建缓存
    const cache = new Map<string, boolean>()
    for (const perm of permissions) {
        const key = buildCacheKey(perm.role, perm.scope, perm.resource, perm.action)
        cache.set(key, perm.allowed)
    }

    permissionCache = cache
    cacheTimestamp = now

    return cache
}

/**
 * 清除权限缓存 (权限配置变更后调用)
 */
export function clearPermissionCache(): void {
    permissionCache = null
    cacheTimestamp = 0
    ruleCache = null
    ruleCacheTimestamp = 0
}

/**
 * 构建特殊规则缓存 key
 */
function buildRuleCacheKey(resource: string, ruleName: string): string {
    return `${resource}:${ruleName}`
}

/**
 * 加载特殊规则到缓存
 */
async function loadRuleCache(): Promise<Map<string, boolean>> {
    const now = Date.now()

    // 如果缓存有效，直接返回
    if (ruleCache && (now - ruleCacheTimestamp) < CACHE_TTL) {
        return ruleCache
    }

    // 从数据库加载所有特殊规则
    const rules = await prisma.permissionRule.findMany({
        select: {
            resource: true,
            ruleName: true,
            enabled: true,
        },
    })

    // 构建缓存
    const cache = new Map<string, boolean>()
    for (const rule of rules) {
        const key = buildRuleCacheKey(rule.resource, rule.ruleName)
        cache.set(key, rule.enabled)
    }

    ruleCache = cache
    ruleCacheTimestamp = now

    return cache
}

/**
 * 检查特殊规则是否启用
 * @param resource 资源类型 (TASK | DOCUMENT)
 * @param ruleName 规则名称 (creator_can_read, assignee_can_update 等)
 * @returns 是否启用 (默认为 true)
 */
export async function isRuleEnabled(resource: string, ruleName: string): Promise<boolean> {
    const cache = await loadRuleCache()
    const key = buildRuleCacheKey(resource, ruleName)

    // 如果缓存中有，直接返回
    const cached = cache.get(key)
    if (cached !== undefined) {
        return cached
    }

    // 缓存中没有，默认启用
    return true
}

/**
 * 检查角色是否有指定权限
 * @param role 用户角色
 * @param scope 权限作用域 (WORKSPACE | PROJECT)
 * @param resource 资源类型
 * @param action 操作类型
 * @returns 是否允许
 */
export async function hasPermission(
    role: UserRole,
    scope: PermissionScope,
    resource: PermissionResource,
    action: PermissionAction
): Promise<boolean> {
    const cache = await loadPermissionCache()
    const key = buildCacheKey(role, scope, resource, action)

    // 如果缓存中有，直接返回
    const cached = cache.get(key)
    if (cached !== undefined) {
        return cached
    }

    // 缓存中没有，查询数据库 (fallback)
    const permission = await prisma.rolePermission.findUnique({
        where: {
            role_scope_resource_action: {
                role,
                scope,
                resource,
                action,
            },
        },
        select: { allowed: true },
    })

    // 默认不允许
    return permission?.allowed ?? false
}

/**
 * 批量检查多个权限
 * @param role 用户角色
 * @param checks 权限检查列表
 * @returns 每个权限的检查结果
 */
export async function hasPermissions(
    role: UserRole,
    checks: Array<{
        scope: PermissionScope
        resource: PermissionResource
        action: PermissionAction
    }>
): Promise<boolean[]> {
    const cache = await loadPermissionCache()

    return checks.map(check => {
        const key = buildCacheKey(role, check.scope, check.resource, check.action)
        return cache.get(key) ?? false
    })
}

/**
 * 检查用户在工作空间中是否有指定权限
 * @param userId 用户 ID
 * @param workspaceId 工作空间 ID
 * @param resource 资源类型
 * @param action 操作类型
 */
export async function checkWorkspacePermission(
    userId: string,
    workspaceId: string,
    resource: PermissionResource,
    action: PermissionAction
): Promise<boolean> {
    if (resource === 'CLIENT' && !optionalFeaturesEnabled) return false

    // 先获取用户在工作空间中的角色
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })

    // 如果是工作空间所有者，角色为 OWNER
    let role: UserRole | null = null
    if (workspace?.ownerId === userId) {
        role = 'OWNER'
    } else {
        // 查询成员角色
        const membership = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: { userId, workspaceId },
            },
            select: { role: true },
        })
        role = membership?.role as UserRole | null
    }

    if (!role) {
        return false
    }

    return hasPermission(role, 'WORKSPACE', resource, action)
}

/**
 * 检查用户在项目中是否有指定权限
 * @param userId 用户 ID
 * @param projectId 项目 ID
 * @param resource 资源类型
 * @param action 操作类型
 */
export async function checkProjectPermission(
    userId: string,
    projectId: string,
    resource: PermissionResource,
    action: PermissionAction
): Promise<boolean> {
    // 获取项目信息
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
            ownerId: true,
        },
    })

    if (!project) {
        return false
    }

    // 历史数据里可能缺少 owner 的 project_members 记录，这里直接按项目 OWNER 处理
    if (project.ownerId === userId) {
        return hasPermission('OWNER', 'PROJECT', resource, action)
    }

    // 查询项目成员角色
    const projectMembership = await prisma.projectMember.findUnique({
        where: {
            projectId_userId: { projectId, userId },
        },
        select: { role: true },
    })

    // 如果是项目成员，使用项目角色
    if (projectMembership) {
        // ProjectMemberRole 映射到 UserRole (OWNER, MEMBER, EXTERNAL, VIEWER)
        // VIEWER 在项目级别等同于只读，这里映射为 EXTERNAL 的权限
        let role: UserRole = projectMembership.role as UserRole
        if (projectMembership.role === 'VIEWER') {
            role = 'EXTERNAL' // VIEWER 使用 EXTERNAL 的权限配置
        }
        return hasPermission(role, 'PROJECT', resource, action)
    }

    // 项目默认私有：只有创建者和被邀请的项目成员能访问
    return false
}

/**
 * 获取角色在指定作用域的所有权限
 * @param role 用户角色
 * @param scope 权限作用域
 */
export async function getRolePermissions(
    role: UserRole,
    scope: PermissionScope
): Promise<Array<{
    resource: PermissionResource
    action: PermissionAction
    allowed: boolean
}>> {
    const permissions = await prisma.rolePermission.findMany({
        where: { role, scope },
        select: {
            resource: true,
            action: true,
            allowed: true,
        },
    })

    return permissions
}

/**
 * 更新角色权限 (用于管理后台)
 * @param role 用户角色
 * @param scope 权限作用域
 * @param resource 资源类型
 * @param action 操作类型
 * @param allowed 是否允许
 */
export async function updateRolePermission(
    role: UserRole,
    scope: PermissionScope,
    resource: PermissionResource,
    action: PermissionAction,
    allowed: boolean
): Promise<void> {
    await prisma.rolePermission.upsert({
        where: {
            role_scope_resource_action: {
                role,
                scope,
                resource,
                action,
            },
        },
        update: { allowed },
        create: {
            role,
            scope,
            resource,
            action,
            allowed,
        },
    })

    // 清除缓存
    clearPermissionCache()
}

/**
 * 检查用户对任务的权限
 * 任务权限规则：
 * 1. 检查特殊规则：创建者/被指派人是否自动有权限（可配置）
 * 2. 否则检查 RBAC 角色权限
 *
 * @param userId 用户 ID
 * @param task 任务信息 (需要 workspaceId, projectId, creatorId, assigneeId, assignees)
 * @param action 操作类型 (READ | UPDATE | DELETE)
 */
export async function checkTaskPermission(
    userId: string,
    task: {
        workspaceId: string
        projectId: string | null
        creatorId: string | null
        assigneeId: string | null
        assignees?: { userId: string }[]
    },
    action: 'READ' | 'UPDATE' | 'DELETE'
): Promise<boolean> {
    const actionLower = action.toLowerCase()

    // 1. 检查创建者特殊规则
    if (task.creatorId === userId) {
        const creatorRuleEnabled = await isRuleEnabled('TASK', `creator_can_${actionLower}`)
        if (creatorRuleEnabled) {
            return true
        }
    }

    // 2. 检查被指派人特殊规则（包括主指派人和 assignees 数组中的所有人）
    if (isUserTaskAssignee(task, userId)) {
        const assigneeRuleEnabled = await isRuleEnabled('TASK', `assignee_can_${actionLower}`)
        if (assigneeRuleEnabled) {
            return true
        }
    }

    // 3. 检查 RBAC 角色权限
    if (task.projectId) {
        return checkProjectPermission(userId, task.projectId, 'TASK', action)
    } else {
        return checkWorkspacePermission(userId, task.workspaceId, 'TASK', action)
    }
}

function isUserTaskAssignee(
    task: { assigneeId: string | null; assignees?: { userId: string }[] },
    userId: string
): boolean {
    if (task.assigneeId === userId) {
        return true
    }
    return task.assignees?.some(a => a.userId === userId) ?? false
}

/**
 * 检查用户对任务评论的权限
 * - VIEWER 禁止评论
 * - EXTERNAL 仅限自己被指派的任务
 */
export async function checkTaskCommentPermission(
    userId: string,
    taskId: string,
    action: PermissionAction = 'CREATE'
): Promise<boolean> {
    const task = await prisma.task.findUnique({
        where: { id: taskId },
        select: {
            workspaceId: true,
            projectId: true,
            assigneeId: true,
            assignees: {
                select: { userId: true },
            },
        },
    })

    if (!task) {
        return false
    }

    const assignedToUser = isUserTaskAssignee(task, userId)

    if (task.projectId) {
        const membership = await prisma.projectMember.findUnique({
            where: {
                projectId_userId: { projectId: task.projectId, userId },
            },
            select: { role: true },
        })

        const projectRole = membership?.role as ProjectMemberRole | undefined

        // VIEWER 禁止评论
        if (projectRole === 'VIEWER') {
            return false
        }

        // EXTERNAL 仅限被指派的任务
        if (projectRole === 'EXTERNAL' && !assignedToUser) {
            return false
        }

        return checkProjectPermission(userId, task.projectId, 'TASK_COMMENT', action)
    }

    const workspace = await prisma.workspace.findUnique({
        where: { id: task.workspaceId },
        select: { ownerId: true },
    })

    let workspaceRole: UserRole | null = null
    if (workspace?.ownerId === userId) {
        workspaceRole = 'OWNER'
    } else {
        const membership = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: { userId, workspaceId: task.workspaceId },
            },
            select: { role: true },
        })
        workspaceRole = membership?.role as UserRole | null
    }

    if (!workspaceRole) {
        return false
    }

    if (workspaceRole === 'EXTERNAL' && !assignedToUser) {
        return false
    }

    return hasPermission(workspaceRole, 'WORKSPACE', 'TASK_COMMENT', action)
}

/**
 * 检查用户对文档的权限
 * 文档权限规则：
 * 1. 创建者始终有权限操作自己的文档
 * 2. 否则检查 RBAC 角色权限（始终使用工作空间权限，文档由工作空间统一管理）
 *
 * @param userId 用户 ID
 * @param doc 文档信息 (需要 workspaceId, projectId, authorId)
 * @param action 操作类型 (READ | UPDATE | DELETE)
 */
export async function checkDocumentPermission(
    userId: string,
    doc: {
        workspaceId: string
        projectId: string | null
        authorId: string | null
    },
    action: 'READ' | 'UPDATE' | 'DELETE'
): Promise<boolean> {
    // 1. 创建者始终有权限操作自己的文档
    if (doc.authorId && doc.authorId === userId) {
        return true
    }

    // 2. 检查 RBAC 角色权限
    // 文档权限由工作空间统一管理，不区分是否关联项目
    return checkWorkspacePermission(userId, doc.workspaceId, 'DOCUMENT', action)
}

/**
 * 检查项目更新评论权限
 * 项目内所有成员（含 VIEWER）可创建评论，其它操作依赖角色权限
 */
export async function checkUpdateCommentPermission(
    userId: string,
    updateId: string,
    action: PermissionAction = 'CREATE'
): Promise<boolean> {
    const update = await prisma.projectUpdate.findUnique({
        where: { id: updateId },
        select: { projectId: true },
    })

    if (!update) {
        return false
    }

    return checkProjectPermission(userId, update.projectId, 'UPDATE_COMMENT', action)
}
