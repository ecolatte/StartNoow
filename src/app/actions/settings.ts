'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import { UserRole } from '@prisma/client'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { excludeInvitationsForExistingMembers, selectLatestInvitationPerTarget } from '@/lib/workspace-invitations'
import { getCurrentDbUser } from '@/lib/current-user'

async function getDefaultWorkspaceTimeZone(userId: string): Promise<string> {
    const profile = await prisma.userAIProfile.findUnique({
        where: { userId },
        select: { timezone: true },
    })

    return profile?.timezone || 'UTC'
}

export interface ActionResult {
    success: boolean
    message: string
    name?: string
}

export interface WorkspaceHumanMemberInfo {
    memberType: 'human'
    id: string
    name: string | null
    phone: string | null
    email: string
    role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL'
    joinedAt: Date
}

export interface WorkspaceAiMemberInfo {
    memberType: 'ai'
    id: string
    code: string
    name: string
    roleTitle: string | null
    description: string | null
    joinedAt: Date
}

export type WorkspaceMemberInfo = WorkspaceHumanMemberInfo | WorkspaceAiMemberInfo

/**
 * 获取当前用户信息
 */
export async function getCurrentUser() {
    const currentUser = await getCurrentDbUser()
    if (!currentUser) {
        return null
    }

    const user = await prisma.user.findUnique({
        where: { id: currentUser.id },
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            avatarUrl: true,
            passwordHash: true,
        },
    })

    // 不返回密码哈希值，只返回是否有密码
    if (user) {
        return {
            ...user,
            passwordHash: undefined,
            hasPassword: !!user.passwordHash,
        }
    }

    return null
}

/**
 * 获取当前工作空间（团队）信息
 * 如果用户没有工作空间，自动创建一个默认的"我的团队"
 */
export async function getCurrentWorkspace() {
    const currentUser = await getCurrentDbUser()
    if (!currentUser) {
        return null
    }

    const userId = currentUser.id

    // 查找用户所属的工作空间
    const membership = await prisma.workspaceMember.findFirst({
        where: { userId },
        include: { workspace: true },
    })

    if (membership) {
        return membership.workspace
    }

    // Fail-safe: 如果用户没有工作空间，自动创建一个默认的
    try {
        const userName = currentUser.name || currentUser.email.split('@')[0] || '用户'
        const slug = `team-${userId.slice(-8)}-${Date.now().toString(36)}`

        const timezone = await getDefaultWorkspaceTimeZone(userId)
        const newWorkspace = await prisma.workspace.create({
            data: {
                name: `${userName}的团队`,
                slug,
                timezone,
                ownerId: userId,
                members: {
                    create: {
                        userId,
                        role: 'OWNER',
                    },
                },
            },
        })

        console.log(`Auto-created workspace for user ${userId}: ${newWorkspace.id}`)
        return newWorkspace
    } catch (error) {
        console.error('Failed to auto-create workspace:', error)
        return null
    }
}

/**
 * 更新当前用户信息
 */
export async function updateProfile(name: string): Promise<ActionResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        const submittedName = name.trim()

        if (!submittedName) {
            return { success: false, message: '名称不能为空' }
        }

        const currentUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { name: true },
        })

        const currentName = currentUser?.name?.trim()
        const normalizedName =
            currentName && submittedName === `${currentName}${currentName}`
                ? currentName
                : submittedName

        await prisma.user.update({
            where: { id: session.user.id },
            data: { name: normalizedName },
        })

        revalidatePath('/settings')
        revalidatePath('/dashboard')

        return { success: true, message: '个人信息已更新', name: normalizedName }
    } catch (error) {
        console.error('Update profile error:', error)
        return { success: false, message: '更新失败' }
    }
}

/**
 * 更新当前团队信息
 */
export async function updateWorkspace(name: string): Promise<ActionResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        if (!name.trim()) {
            return { success: false, message: '团队名称不能为空' }
        }

        // 获取用户的工作空间
        const membership = await prisma.workspaceMember.findFirst({
            where: { userId: session.user.id },
            select: { workspaceId: true },
        })

        if (!membership) {
            return { success: false, message: '未找到团队' }
        }

        // 使用新权限服务检查是否有修改权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            membership.workspaceId,
            'WORKSPACE',
            'UPDATE'
        )

        if (!hasPermission) {
            return { success: false, message: '无权限修改团队信息' }
        }

        await prisma.workspace.update({
            where: { id: membership.workspaceId },
            data: { name: name.trim() },
        })

        revalidatePath('/settings')

        return { success: true, message: '团队名称已更新' }
    } catch (error) {
        console.error('Update workspace error:', error)
        return { success: false, message: '更新失败' }
    }
}

/**
 * 获取当前工作空间成员列表
 */
export async function getWorkspaceMembers(): Promise<WorkspaceMemberInfo[]> {
    const session = await auth()
    if (!session?.user?.id) {
        return []
    }

    // 获取用户的工作空间
    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: {
            memberships: {
                include: {
                    workspace: {
                        include: {
                            members: {
                                include: {
                                    user: {
                                        select: {
                                            id: true,
                                            name: true,
                                            email: true,
                                            phone: true,
                                        },
                                    },
                                },
                                orderBy: {
                                    joinedAt: 'asc',
                                },
                            },
                        },
                    },
                },
                take: 1,
            },
        },
    })

    if (!user || user.memberships.length === 0) {
        return []
    }

    const workspace = user.memberships[0].workspace

    return workspace.members.map((member: typeof workspace.members[number]) => ({
        memberType: 'human',
        id: member.user.id,
        name: member.user.name,
        phone: member.user.phone,
        email: member.user.email,
        role: member.role as 'OWNER' | 'ADMIN' | 'MEMBER',
        joinedAt: member.joinedAt,
    }))
}

/**
 * 生成邀请链接 (MVP: 虚构链接)
 */
export async function generateInviteLink(workspaceId?: string): Promise<{ success: boolean; link?: string; message?: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    let targetWorkspaceId = workspaceId

    if (!targetWorkspaceId) {
        // 获取用户的第一个工作空间
        const membership = await prisma.workspaceMember.findFirst({
            where: { userId: session.user.id },
            select: { workspaceId: true },
        })

        if (!membership) {
            return { success: false, message: '未找到团队' }
        }

        targetWorkspaceId = membership.workspaceId
    }

    // 验证用户是否有权限
    const membership = await prisma.workspaceMember.findFirst({
        where: {
            userId: session.user.id,
            workspaceId: targetWorkspaceId,
        },
    })

    if (!membership) {
        return { success: false, message: '无权限访问该团队' }
    }

    // MVP: 生成虚构的邀请链接
    const inviteCode = Buffer.from(`${targetWorkspaceId}-${Date.now()}`).toString('base64').slice(0, 12)
    const link = `${process.env.NEXT_PUBLIC_APP_URL || 'https://app.example.com'}/invite/${inviteCode}`

    return { success: true, link }
}

/**
 * 获取当前用户在工作空间中的角色
 */
export async function getCurrentUserRole(): Promise<'OWNER' | 'ADMIN' | 'MEMBER' | null> {
    const session = await auth()
    if (!session?.user?.id) {
        return null
    }

    const membership = await prisma.workspaceMember.findFirst({
        where: { userId: session.user.id },
        select: { role: true },
    })

    return membership?.role as 'OWNER' | 'ADMIN' | 'MEMBER' | null
}

/**
 * 更新成员角色 (仅 OWNER 和 ADMIN 可操作)
 */
export async function updateMemberRole(
    targetUserId: string,
    newRole: 'ADMIN' | 'MEMBER' | 'EXTERNAL',
    workspaceId?: string  // 可选，不传则使用当前用户的第一个工作区
): Promise<ActionResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        // 获取当前用户的角色
        const currentMembership = await prisma.workspaceMember.findFirst({
            where: {
                userId: session.user.id,
                ...(workspaceId ? { workspaceId } : {}),
            },
            include: { workspace: true },
        })

        if (!currentMembership || !['OWNER', 'ADMIN'].includes(currentMembership.role)) {
            return { success: false, message: '无权限修改成员角色' }
        }

        // 不能修改 OWNER 角色
        const targetMembership = await prisma.workspaceMember.findFirst({
            where: {
                userId: targetUserId,
                workspaceId: currentMembership.workspaceId,
            },
        })

        if (!targetMembership) {
            return { success: false, message: '未找到该成员' }
        }

        if (targetMembership.role === 'OWNER') {
            return { success: false, message: '不能修改所有者角色' }
        }

        // 只有 OWNER 可以设置 ADMIN
        if (newRole === 'ADMIN' && currentMembership.role !== 'OWNER') {
            return { success: false, message: '只有所有者可以设置管理员' }
        }

        await prisma.workspaceMember.update({
            where: { id: targetMembership.id },
            data: { role: newRole as UserRole },
        })

        revalidatePath('/settings')
        revalidatePath('/dashboard')
        return { success: true, message: '角色已更新' }
    } catch (error) {
        console.error('Update member role error:', error)
        return { success: false, message: '更新失败' }
    }
}

// ============================================
// 团队设置相关 (Team Settings)
// ============================================

export interface PendingInvitationInfo {
    id: string
    email: string | null
    phone: string | null
    role: 'ADMIN' | 'MEMBER' | 'EXTERNAL'
    inviterName: string | null
    createdAt: Date
    expiresAt: Date
}

export interface WorkspaceSettings {
    id: string
    name: string
    slug: string
    description: string | null
    logo: string | null
    currentUserRole: 'OWNER' | 'ADMIN' | 'MEMBER'
    members: WorkspaceMemberInfo[]
    pendingInvitations: PendingInvitationInfo[]
}

/**
 * 获取指定工作区的设置信息
 */
export async function getWorkspaceSettings(workspaceId: string): Promise<{ success: boolean; data?: WorkspaceSettings; message?: string }> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        // 检查用户是否是该工作区的成员
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                userId: session.user.id,
                workspaceId,
            },
        })

        if (!membership) {
            return { success: false, message: '无权限访问该团队' }
        }

        // 获取工作区信息和成员
        const [workspace, aiEmployees] = await Promise.all([
            prisma.workspace.findUnique({
                where: { id: workspaceId },
                include: {
                    members: {
                        include: {
                            user: {
                                select: {
                                    id: true,
                                    name: true,
                                    email: true,
                                    phone: true,
                                },
                            },
                        },
                        orderBy: { joinedAt: 'asc' },
                    },
                },
            }),
            prisma.aiEmployee.findMany({
                where: {
                    workspaceId,
                    status: 'ACTIVE',
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    roleTitle: true,
                    description: true,
                    createdAt: true,
                },
                orderBy: [
                    { createdAt: 'asc' },
                    { name: 'asc' },
                ],
            }),
        ])

        if (!workspace) {
            return { success: false, message: '团队不存在' }
        }

        // 获取待处理的邀请
        const pendingInvitations = await prisma.workspaceInvitation.findMany({
            where: {
                workspaceId,
                status: 'PENDING',
                expiresAt: { gt: new Date() },
            },
            include: {
                inviter: {
                    select: { name: true },
                },
            },
            orderBy: [
                { updatedAt: 'desc' },
                { createdAt: 'desc' },
            ],
        })
        const { activeInvitations: uniquePendingInvitations } = selectLatestInvitationPerTarget(pendingInvitations)
        const visiblePendingInvitations = excludeInvitationsForExistingMembers(uniquePendingInvitations, workspace.members.map(member => ({
            email: member.user.email,
            phone: member.user.phone,
        })))

        const settings: WorkspaceSettings = {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            description: (workspace as unknown as { description?: string | null }).description || null,
            logo: (workspace as unknown as { logo?: string | null }).logo || null,
            currentUserRole: membership.role as 'OWNER' | 'ADMIN' | 'MEMBER',
            members: [
                ...workspace.members.map(m => ({
                    memberType: 'human' as const,
                    id: m.user.id,
                    name: m.user.name,
                    phone: m.user.phone,
                    email: m.user.email,
                    role: m.role as 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL',
                    joinedAt: m.joinedAt,
                })),
                ...aiEmployees.map(employee => ({
                    memberType: 'ai' as const,
                    id: employee.id,
                    code: employee.code,
                    name: employee.name,
                    roleTitle: employee.roleTitle,
                    description: employee.description,
                    joinedAt: employee.createdAt,
                })),
            ],
            pendingInvitations: visiblePendingInvitations.map(inv => ({
                id: inv.id,
                email: inv.email,
                phone: inv.phone,
                role: inv.role as 'ADMIN' | 'MEMBER' | 'EXTERNAL',
                inviterName: inv.inviter.name,
                createdAt: inv.createdAt,
                expiresAt: inv.expiresAt,
            })),
        }

        return { success: true, data: settings }
    } catch (error) {
        console.error('Get workspace settings error:', error)
        return { success: false, message: '获取团队设置失败' }
    }
}

/**
 * 更新指定工作区的设置
 */
export async function updateWorkspaceSettings(
    workspaceId: string,
    data: { name?: string; description?: string }
): Promise<ActionResult> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return { success: false, message: '未登录' }
        }

        // 使用新权限服务检查是否有设置修改权限
        const hasPermissionToUpdate = await checkWorkspacePermission(
            session.user.id,
            workspaceId,
            'SETTINGS',
            'UPDATE'
        )

        if (!hasPermissionToUpdate) {
            return { success: false, message: '无权限修改团队设置' }
        }

        await prisma.workspace.update({
            where: { id: workspaceId },
            data: {
                ...(data.name ? { name: data.name } : {}),
                // description 字段可能不在当前 schema 中，先保留逻辑
            },
        })

        revalidatePath('/settings')
        revalidatePath('/dashboard')

        return { success: true, message: '团队设置已更新' }
    } catch (error) {
        console.error('Update workspace settings error:', error)
        return { success: false, message: '更新失败' }
    }
}
