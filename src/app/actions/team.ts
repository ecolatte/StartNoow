'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import { checkWorkspacePermission, hasPermission } from '@/lib/permissions/permission'
import type { UserRole, PermissionResource, PermissionAction } from '@prisma/client'

// ============================================
// 权限常量定义
// ============================================

// 注意：Prisma 中定义的角色是 OWNER | ADMIN | MEMBER | EXTERNAL
export type TeamRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL'

// 旧权限名称到新 Resource/Action 的映射 (保持向后兼容)
const PERMISSION_MAPPING: Record<string, { resource: PermissionResource; action: PermissionAction }> = {
    canDeleteTeam: { resource: 'WORKSPACE', action: 'DELETE' },
    canManageMembers: { resource: 'MEMBER', action: 'MANAGE' },
    canInvite: { resource: 'MEMBER', action: 'CREATE' },
    canEditAnyProject: { resource: 'PROJECT', action: 'UPDATE' },
    canDeleteAnyProject: { resource: 'PROJECT', action: 'DELETE' },
    canEditTeamSettings: { resource: 'SETTINGS', action: 'UPDATE' },
    canViewAllProjects: { resource: 'PROJECT', action: 'READ' },
    canCreateProject: { resource: 'PROJECT', action: 'CREATE' },
    canCreateTask: { resource: 'TASK', action: 'CREATE' },
}

export type Permission = keyof typeof PERMISSION_MAPPING

// ============================================
// 权限检查函数
// ============================================

/**
 * 获取用户在指定团队中的角色
 */
export async function getUserTeamRole(userId: string, workspaceId: string): Promise<TeamRole | null> {
    // 检查是否是团队所有者
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })

    if (workspace?.ownerId === userId) {
        return 'OWNER'
    }

    // 检查团队成员角色
    const member = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId,
                workspaceId,
            },
        },
        select: { role: true },
    })

    return (member?.role as TeamRole) || null
}

/**
 * 检查用户是否具有指定权限 (向后兼容的包装函数)
 * @deprecated 建议直接使用 checkWorkspacePermission 或 hasPermission
 */
export async function checkPermission(
    userId: string,
    workspaceId: string | null,
    permission: Permission
): Promise<boolean> {
    // 个人空间：用户拥有所有权限（除了团队管理相关）
    if (!workspaceId) {
        // 个人空间不支持的权限
        const personalSpaceDisabled: Permission[] = [
            'canDeleteTeam',
            'canManageMembers',
            'canInvite',
            'canEditTeamSettings',
        ]
        return !personalSpaceDisabled.includes(permission)
    }

    // 映射旧权限名称到新的 Resource/Action
    const mapping = PERMISSION_MAPPING[permission]
    if (!mapping) {
        console.warn(`Unknown permission: ${permission}`)
        return false
    }

    // 使用新的权限服务检查
    return checkWorkspacePermission(userId, workspaceId, mapping.resource, mapping.action)
}

/**
 * 检查用户是否可以编辑指定项目
 */
export async function canEditProject(
    userId: string,
    projectId: string
): Promise<boolean> {
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { workspaceId: true, ownerId: true },
    })

    if (!project) return false

    // 个人项目：只有所有者可以编辑
    if (!project.workspaceId) {
        return project.ownerId === userId
    }

    // 项目所有者始终可以编辑
    if (project.ownerId === userId) {
        return true
    }

    // 检查项目成员权限
    const projectMember = await prisma.projectMember.findUnique({
        where: {
            projectId_userId: { projectId, userId },
        },
        select: { role: true },
    })

    if (projectMember) {
        // 项目成员使用项目级别权限
        return hasPermission(projectMember.role as UserRole, 'PROJECT', 'PROJECT', 'UPDATE')
    }

    return false
}

/**
 * 检查用户是否可以删除指定项目
 */
export async function canDeleteProject(
    userId: string,
    projectId: string
): Promise<boolean> {
    const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { workspaceId: true, ownerId: true },
    })

    if (!project) return false

    // 个人项目：只有所有者可以删除
    if (!project.workspaceId) {
        return project.ownerId === userId
    }

    // 项目所有者可以删除自己的项目
    if (project.ownerId === userId) {
        // 检查是否有删除权限 (项目 OWNER 有删除权限)
        const projectMember = await prisma.projectMember.findUnique({
            where: {
                projectId_userId: { projectId, userId },
            },
            select: { role: true },
        })

        if (projectMember?.role === 'OWNER') {
            return hasPermission('OWNER', 'PROJECT', 'PROJECT', 'DELETE')
        }
    }

    return false
}

// ============================================
// 团队管理 Actions
// ============================================

/**
 * 获取团队成员列表
 */
export async function getTeamMembers(workspaceId: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, members: [], message: '请先登录' }
    }

    // 检查权限
    const role = await getUserTeamRole(session.user.id, workspaceId)
    if (!role) {
        return { success: false, members: [], message: '无权访问此团队' }
    }

    try {
        // 获取团队所有者
        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceId },
            select: {
                ownerId: true,
                owner: {
                    select: { id: true, name: true, email: true, avatarUrl: true },
                },
            },
        })

        // 获取团队成员
        const members = await prisma.workspaceMember.findMany({
            where: { workspaceId },
            include: {
                user: {
                    select: { id: true, name: true, email: true, avatarUrl: true },
                },
            },
        })

        // 合并所有者和成员
        const allMembers = []

        if (workspace?.owner) {
            allMembers.push({
                userId: workspace.owner.id,
                name: workspace.owner.name,
                email: workspace.owner.email,
                avatarUrl: workspace.owner.avatarUrl,
                role: 'OWNER' as TeamRole,
                joinedAt: null as Date | null,
            })
        }

        for (const member of members) {
            // 避免重复添加所有者
            if (member.userId !== workspace?.ownerId) {
                allMembers.push({
                    userId: member.user.id,
                    name: member.user.name,
                    email: member.user.email,
                    avatarUrl: member.user.avatarUrl,
                    role: member.role as TeamRole,
                    joinedAt: member.joinedAt,
                })
            }
        }

        return { success: true, members: allMembers }
    } catch (error) {
        console.error('Failed to get team members:', error)
        return { success: false, members: [], message: '获取成员列表失败' }
    }
}

/**
 * 更新成员角色
 */
export async function updateMemberRole(
    workspaceId: string,
    targetUserId: string,
    newRole: TeamRole
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 检查是否有管理成员权限
    const hasPermission = await checkPermission(session.user.id, workspaceId, 'canManageMembers')
    if (!hasPermission) {
        return { success: false, message: '无权管理成员' }
    }

    // 不能更改所有者的角色
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })
    if (workspace?.ownerId === targetUserId) {
        return { success: false, message: '无法更改团队所有者的角色' }
    }

    // 不能将成员设为 OWNER（所有权需通过转让）
    if (newRole === 'OWNER') {
        return { success: false, message: '请使用"转让所有权"功能' }
    }

    try {
        await prisma.workspaceMember.update({
            where: {
                userId_workspaceId: {
                    userId: targetUserId,
                    workspaceId,
                },
            },
            data: { role: newRole },
        })

        revalidatePath(`/settings/team`)
        return { success: true, message: '成员角色已更新' }
    } catch (error) {
        console.error('Failed to update member role:', error)
        return { success: false, message: '更新失败' }
    }
}

/**
 * 移除团队成员
 */
export async function removeMember(
    workspaceId: string,
    targetUserId: string
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 检查是否有管理成员权限
    const hasPermission = await checkPermission(session.user.id, workspaceId, 'canManageMembers')
    if (!hasPermission) {
        return { success: false, message: '无权管理成员' }
    }

    // 不能移除所有者
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })
    if (workspace?.ownerId === targetUserId) {
        return { success: false, message: '无法移除团队所有者' }
    }

    // 不能移除自己
    if (session.user.id === targetUserId) {
        return { success: false, message: '无法移除自己，请使用"离开团队"' }
    }

    try {
        await prisma.workspaceMember.delete({
            where: {
                userId_workspaceId: {
                    userId: targetUserId,
                    workspaceId,
                },
            },
        })

        revalidatePath(`/settings/team`)
        return { success: true, message: '成员已移除' }
    } catch (error) {
        console.error('Failed to remove member:', error)
        return { success: false, message: '移除失败' }
    }
}

/**
 * 邀请新成员
 */
export async function inviteMember(
    workspaceId: string,
    email: string,
    role: TeamRole = 'MEMBER'
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 检查是否有邀请权限
    const hasPermission = await checkPermission(session.user.id, workspaceId, 'canInvite')
    if (!hasPermission) {
        return { success: false, message: '无权邀请成员' }
    }

    try {
        // 查找用户
        const user = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
        })

        if (!user) {
            // TODO: 发送邀请邮件
            return { success: false, message: '用户不存在，已发送邀请邮件' }
        }

        // 检查是否已是成员
        const existingMember = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: {
                    userId: user.id,
                    workspaceId,
                },
            },
        })

        if (existingMember) {
            return { success: false, message: '该用户已是团队成员' }
        }

        // 检查是否是所有者
        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceId },
            select: { ownerId: true },
        })
        if (workspace?.ownerId === user.id) {
            return { success: false, message: '该用户是团队所有者' }
        }

        // 添加成员
        await prisma.workspaceMember.create({
            data: {
                userId: user.id,
                workspaceId,
                role,
            },
        })

        revalidatePath(`/settings/team`)
        return { success: true, message: '成员已添加' }
    } catch (error) {
        console.error('Failed to invite member:', error)
        return { success: false, message: '邀请失败' }
    }
}

/**
 * 删除团队
 */
export async function deleteTeam(
    workspaceId: string
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 只有所有者可以删除团队
    const hasPermission = await checkPermission(session.user.id, workspaceId, 'canDeleteTeam')
    if (!hasPermission) {
        return { success: false, message: '只有团队所有者可以删除团队' }
    }

    try {
        // 使用事务删除团队及相关数据
        await prisma.$transaction(async (tx) => {
            // 删除团队成员
            await tx.workspaceMember.deleteMany({
                where: { workspaceId },
            })

            // 将团队项目的 workspaceId 设为 null（转为个人项目）
            // 注意：由于 workspaceId 现在是必填字段，我们需要删除这些项目
            await tx.project.deleteMany({
                where: { workspaceId },
            })

            // 将团队任务的 workspaceId 设为 null
            // 注意：由于 workspaceId 现在是必填字段，我们需要删除这些任务
            await tx.task.deleteMany({
                where: { workspaceId },
            })

            // 删除团队
            await tx.workspace.delete({
                where: { id: workspaceId },
            })
        })

        revalidatePath('/')
        return { success: true, message: '团队已删除' }
    } catch (error) {
        console.error('Failed to delete team:', error)
        return { success: false, message: '删除失败' }
    }
}

/**
 * 离开团队
 */
export async function leaveTeam(
    workspaceId: string
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 所有者不能离开，需要先转让所有权
    const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { ownerId: true },
    })
    if (workspace?.ownerId === session.user.id) {
        return { success: false, message: '所有者不能离开团队，请先转让所有权' }
    }

    try {
        await prisma.workspaceMember.delete({
            where: {
                userId_workspaceId: {
                    userId: session.user.id,
                    workspaceId,
                },
            },
        })

        revalidatePath('/')
        return { success: true, message: '已离开团队' }
    } catch (error) {
        console.error('Failed to leave team:', error)
        return { success: false, message: '操作失败' }
    }
}
