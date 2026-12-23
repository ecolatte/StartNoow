'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from '@/lib/current-user'
import { emitInvitationAccepted } from '@/lib/realtime/emitter'
import { acceptPendingWorkspaceInvitationsForUser } from '@/lib/workspace-invitations'
import type { WorkspaceAssignableMemberRecord } from '@/lib/assignable-members'
import type { TeamInfo } from '@/stores/ui-store'

function queueWorkspaceRhythmRefresh(workspaceId: string) {
    import('@/app/actions/rhythm').then(async ({ refreshRhythmsForWorkspace }) => {
        refreshRhythmsForWorkspace(workspaceId).catch((err) =>
            console.error('[Rhythm] Failed to refresh workspace rhythms:', err)
        )
    }).catch(() => { })
}

async function getDefaultWorkspaceTimeZone(userId: string): Promise<string> {
    const profile = await prisma.userAIProfile.findUnique({
        where: { userId },
        select: { timezone: true },
    })

    return profile?.timezone || 'UTC'
}

function isValidTimeZone(value: string): boolean {
    try {
        Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
        return true
    } catch {
        return false
    }
}

type EnterpriseVerificationStatusValue = 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED'

function isMissingEnterpriseVerificationColumns(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error)
    return message.includes('enterpriseVerificationStatus')
        || message.includes('enterpriseVerifiedAt')
        || message.includes('taxId')
}

/**
 * 获取当前用户所有可访问的工作区/团队
 */
export async function getUserWorkspaces(): Promise<{
    success: boolean
    teams: TeamInfo[]
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, teams: [] }
    }

    try {
        // 获取用户拥有的工作区
        const ownedWorkspaces = await prisma.workspace.findMany({
            where: { ownerId: userId },
            select: {
                id: true,
                name: true,
                slug: true,
            },
        })

        // 获取用户是成员的工作区
        const memberWorkspaces = await prisma.workspaceMember.findMany({
            where: { userId },
            include: {
                workspace: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                    },
                },
            },
        })

        // 合并去重，但排除个人空间（slug 以 "personal-" 开头）
        const teamsMap = new Map<string, TeamInfo>()

        // 拥有者（排除个人空间）
        for (const ws of ownedWorkspaces) {
            // 跳过个人空间
            if (ws.slug?.startsWith('personal-')) {
                continue
            }
            teamsMap.set(ws.id, {
                id: ws.id,
                name: ws.name,
                role: 'OWNER',
                slug: ws.slug,
            })
        }

        // 成员（排除个人空间）
        for (const member of memberWorkspaces) {
            // 跳过个人空间
            if (member.workspace.slug?.startsWith('personal-')) {
                continue
            }
            if (!teamsMap.has(member.workspace.id)) {
                teamsMap.set(member.workspace.id, {
                    id: member.workspace.id,
                    name: member.workspace.name,
                    role: member.role,
                    slug: member.workspace.slug,
                })
            }
        }

        return {
            success: true,
            teams: Array.from(teamsMap.values()),
        }
    } catch (error) {
        console.error('Failed to get user workspaces:', error)
        return { success: false, teams: [] }
    }
}

/**
 * 创建新的工作区/团队
 */
export async function createWorkspace(data: {
    name: string
    slug?: string
    displayName?: string
}): Promise<{
    success: boolean
    message: string
    workspace?: TeamInfo
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, message: STALE_SESSION_MESSAGE }
    }

    try {
        // 生成 slug
        let slug = data.slug
        if (!slug) {
            // 移除非法字符，保留小写字母、数字和连字符
            const sanitized = data.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')

            // 如果生成的 slug 为空或过短（例如纯中文名称），或者为了确保唯一性，添加随机后缀
            if (sanitized.length < 2) {
                slug = `team-${Math.random().toString(36).slice(2, 8)}`
            } else {
                slug = sanitized
            }
        }

        // 检查 slug 是否已存在，如果存在则添加随机后缀
        let existing = await prisma.workspace.findUnique({
            where: { slug },
        })

        // 如果冲突，自动添加随机后缀
        let attempts = 0
        while (existing && attempts < 5) {
            slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`
            existing = await prisma.workspace.findUnique({
                where: { slug },
            })
            attempts++
        }

        if (existing) {
            return { success: false, message: '团队标识生成失败，请稍后重试' }
        }

        const timezone = await getDefaultWorkspaceTimeZone(userId)
        const workspace = await prisma.workspace.create({
            data: {
                name: data.name,
                displayName: data.displayName,
                slug,
                timezone,
                ownerId: userId,
            },
        })

        // 创建者自动成为成员
        await prisma.workspaceMember.create({
            data: {
                userId,
                workspaceId: workspace.id,
                role: 'OWNER',
            },
        })

        return {
            success: true,
            message: '团队创建成功',
            workspace: {
                id: workspace.id,
                name: workspace.name,
                role: 'OWNER',
                slug: workspace.slug,
            },
        }
    } catch (error) {
        console.error('Failed to create workspace:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建失败',
        }
    }
}

/**
 * 获取用户的个人工作空间（如果存在）
 * 不再自动创建，用户需要手动创建工作空间
 */
export async function getOrCreatePersonalWorkspace(): Promise<{
    success: boolean
    workspaceId: string | null
    workspaceName: string | null
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, workspaceId: null, workspaceName: null }
    }

    try {
        // 1. 优先查找用户拥有的工作空间
        const ownedWorkspace = await prisma.workspace.findFirst({
            where: { ownerId: userId },
            orderBy: { createdAt: 'asc' },
        })

        if (ownedWorkspace) {
            return {
                success: true,
                workspaceId: ownedWorkspace.id,
                workspaceName: ownedWorkspace.name,
            }
        }

        // 2. 如果没有拥有的工作空间，查找用户作为成员的工作空间
        const membership = await prisma.workspaceMember.findFirst({
            where: { userId },
            orderBy: { joinedAt: 'asc' },
            include: { workspace: true },
        })

        if (membership) {
            return {
                success: true,
                workspaceId: membership.workspace.id,
                workspaceName: membership.workspace.name,
            }
        }

        // 用户没有任何工作空间，返回 null
        return { success: true, workspaceId: null, workspaceName: null }
    } catch (error) {
        console.error('Failed to get personal workspace:', error)
        return { success: false, workspaceId: null, workspaceName: null }
    }
}

/**
 * 解析 workspaceId：
 * - 'personal' 或空：返回用户的个人工作空间 ID
 * - 具体 ID：直接返回
 */
export async function resolveWorkspaceId(workspaceId?: string): Promise<string | null> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return null
    }

    if (!workspaceId || workspaceId === 'personal') {
        // 查找用户的个人工作空间
        const personalWorkspace = await prisma.workspace.findFirst({
            where: {
                ownerId: userId,
                slug: { startsWith: 'personal-' },
            },
            select: { id: true },
        })
        return personalWorkspace?.id || null
    }

    return workspaceId
}

/**
 * 获取工作空间详情
 */
export async function getWorkspaceDetails(
    workspaceId: string
): Promise<{
    success: boolean
    workspace?: {
        id: string
        name: string
        displayName: string | null
        taxId: string | null
        enterpriseVerificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED'
        enterpriseVerifiedAt: Date | null
        logo: string | null
        description: string | null
        slug: string
        timezone: string
    }
    currentUserRole?: 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL'
    message?: string
}> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        // 验证用户是否是工作空间成员
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
            },
        })

        if (!membership) {
            return { success: false, message: '不是此团队的成员' }
        }

        let workspace: {
            id: string
            name: string
            displayName: string | null
            taxId: string | null
            enterpriseVerificationStatus: EnterpriseVerificationStatusValue
            enterpriseVerifiedAt: Date | null
            logo: string | null
            description: string | null
            slug: string
            timezone: string
        } | null = null

        try {
            workspace = await prisma.workspace.findUnique({
                where: { id: workspaceId },
                select: {
                    id: true,
                    name: true,
                    displayName: true,
                    taxId: true,
                    enterpriseVerificationStatus: true,
                    enterpriseVerifiedAt: true,
                    logo: true,
                    description: true,
                    slug: true,
                    timezone: true,
                },
            })
        } catch (error) {
            if (!isMissingEnterpriseVerificationColumns(error)) {
                throw error
            }

            const fallbackWorkspace = await prisma.workspace.findUnique({
                where: { id: workspaceId },
                select: {
                    id: true,
                    name: true,
                    displayName: true,
                    logo: true,
                    description: true,
                    slug: true,
                    timezone: true,
                },
            })

            workspace = fallbackWorkspace ? {
                ...fallbackWorkspace,
                taxId: null,
                enterpriseVerificationStatus: 'UNVERIFIED',
                enterpriseVerifiedAt: null,
            } : null
        }

        if (!workspace) {
            return { success: false, message: '团队不存在' }
        }

        return {
            success: true,
            workspace,
            currentUserRole: membership.role as 'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL',
        }
    } catch (error) {
        console.error('Failed to get workspace details:', error)
        return { success: false, message: '获取团队详情失败' }
    }
}

/**
 * 更新工作空间信息
 */
export async function updateWorkspace(
    workspaceId: string,
    data: { name?: string; displayName?: string | null; description?: string; logo?: string | null; timezone?: string }
): Promise<{ success: boolean; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        if (data.timezone !== undefined && !isValidTimeZone(data.timezone)) {
            return { success: false, message: '时区格式无效，请使用 IANA 时区标识，例如 Asia/Shanghai' }
        }

        // 验证用户是否是工作空间的所有者
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
                role: 'OWNER',
            },
        })

        if (!membership) {
            return { success: false, message: '没有权限修改此团队' }
        }

        let workspace: { enterpriseVerificationStatus: EnterpriseVerificationStatusValue } | null = null

        try {
            workspace = await prisma.workspace.findUnique({
                where: { id: workspaceId },
                select: { enterpriseVerificationStatus: true },
            })
        } catch (error) {
            if (!isMissingEnterpriseVerificationColumns(error)) {
                throw error
            }
            workspace = { enterpriseVerificationStatus: 'UNVERIFIED' }
        }

        if (!workspace) {
            return { success: false, message: '团队不存在' }
        }

        if (
            data.displayName !== undefined
            && workspace.enterpriseVerificationStatus !== 'UNVERIFIED'
        ) {
            return { success: false, message: '企业认证后企业名称不可手动修改' }
        }

        await prisma.workspace.update({
            where: { id: workspaceId },
            data: {
                ...(data.name !== undefined && { name: data.name }),
                ...(data.displayName !== undefined && { displayName: data.displayName }),
                ...(data.description !== undefined && { description: data.description }),
                ...(data.logo !== undefined && { logo: data.logo }),
                ...(data.timezone !== undefined && { timezone: data.timezone || 'UTC' }),
            },
        })

        return { success: true }
    } catch (error) {
        console.error('Failed to update workspace:', error)
        return { success: false, message: '更新失败' }
    }
}

/**
 * 删除工作空间
 */
export async function deleteWorkspace(
    workspaceId: string
): Promise<{ success: boolean; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        // 验证用户是否是工作空间的所有者
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
                role: 'OWNER',
            },
        })

        if (!membership) {
            return { success: false, message: '没有权限删除此团队' }
        }

        // 删除工作空间（级联删除成员关系）
        await prisma.workspace.delete({
            where: { id: workspaceId },
        })

        return { success: true }
    } catch (error) {
        console.error('Failed to delete workspace:', error)
        return { success: false, message: '删除失败' }
    }
}

/**
 * 获取工作空间成员列表
 */
export async function getWorkspaceMembers(
    workspaceId: string
): Promise<{ success: boolean; members?: unknown[]; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        // 验证用户是否是工作空间成员
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
            },
        })

        if (!membership) {
            return { success: false, message: '不是此团队的成员' }
        }

        const members = await prisma.workspaceMember.findMany({
            where: { workspaceId },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        avatarUrl: true,
                    },
                },
            },
            orderBy: [
                { role: 'asc' }, // OWNER first
                { joinedAt: 'asc' },
            ],
        })

        return { success: true, members }
    } catch (error) {
        console.error('Failed to get workspace members:', error)
        return { success: false, message: '获取成员列表失败' }
    }
}

export async function getWorkspaceAssignableMembers(
    workspaceId: string
): Promise<{ success: boolean; members?: WorkspaceAssignableMemberRecord[]; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        const workspace = await prisma.workspace.findFirst({
            where: {
                id: workspaceId,
                OR: [
                    { ownerId: userId },
                    { members: { some: { userId } } },
                ],
            },
            select: {
                ownerId: true,
                owner: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        avatarUrl: true,
                    },
                },
            },
        })

        if (!workspace) {
            return { success: false, message: '不是此团队的成员' }
        }

        const [members, aiEmployees] = await Promise.all([
            prisma.workspaceMember.findMany({
                where: { workspaceId },
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            avatarUrl: true,
                        },
                    },
                },
                orderBy: [
                    { role: 'asc' },
                    { joinedAt: 'asc' },
                ],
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

        const assignableMembers: WorkspaceAssignableMemberRecord[] = []

        if (workspace.owner) {
            assignableMembers.push({
                memberType: 'human',
                role: 'OWNER',
                joinedAt: null,
                user: {
                    id: workspace.owner.id,
                    name: workspace.owner.name,
                    email: workspace.owner.email,
                    avatarUrl: workspace.owner.avatarUrl,
                },
            })
        }

        for (const member of members) {
            if (member.userId === workspace.ownerId) {
                continue
            }

            assignableMembers.push({
                memberType: 'human',
                role: member.role,
                joinedAt: member.joinedAt,
                user: {
                    id: member.user.id,
                    name: member.user.name,
                    email: member.user.email,
                    avatarUrl: member.user.avatarUrl,
                },
            })
        }

        for (const aiEmployee of aiEmployees) {
            assignableMembers.push({
                memberType: 'ai',
                role: 'AI_MEMBER',
                joinedAt: aiEmployee.createdAt,
                aiEmployee: {
                    id: aiEmployee.id,
                    code: aiEmployee.code,
                    name: aiEmployee.name,
                    roleTitle: aiEmployee.roleTitle,
                    description: aiEmployee.description,
                },
            })
        }

        return { success: true, members: assignableMembers }
    } catch (error) {
        console.error('Failed to get workspace assignable members:', error)
        return { success: false, message: '获取可指派成员失败' }
    }
}

/**
 * 更新成员角色
 */
export async function updateMemberRole(
    workspaceId: string,
    memberId: string,
    newRole: string
): Promise<{ success: boolean; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        // 验证当前用户是否是工作空间的所有者
        const currentUserMembership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
                role: 'OWNER',
            },
        })

        if (!currentUserMembership) {
            return { success: false, message: '没有权限修改成员角色' }
        }

        // 不能修改所有者的角色
        const targetMember = await prisma.workspaceMember.findUnique({
            where: { id: memberId },
        })

        if (!targetMember) {
            return { success: false, message: '成员不存在' }
        }

        if (targetMember.role === 'OWNER') {
            return { success: false, message: '不能修改创建者的角色' }
        }

        const oldRole = targetMember.role

        await prisma.workspaceMember.update({
            where: { id: memberId },
            data: { role: newRole as 'OWNER' | 'ADMIN' | 'MEMBER' },
        })

        // 如果从 EXTERNAL 改为非 EXTERNAL 角色（如 MEMBER），自动同步该用户在此工作空间下所有项目的角色
        // 将项目中的 EXTERNAL 角色升级为 MEMBER
        if (oldRole === 'EXTERNAL' && newRole !== 'EXTERNAL') {
            // 找到该工作空间下该用户参与的所有项目
            const projects = await prisma.project.findMany({
                where: { workspaceId },
                select: { id: true },
            })

            const projectIds = projects.map(p => p.id)

            // 将用户在这些项目中的 EXTERNAL 角色更新为 MEMBER
            if (projectIds.length > 0) {
                await prisma.projectMember.updateMany({
                    where: {
                        projectId: { in: projectIds },
                        userId: targetMember.userId,
                        role: 'EXTERNAL',
                    },
                    data: { role: 'MEMBER' },
                })
            }
        }

        // 如果从非 EXTERNAL 改为 EXTERNAL，自动同步项目角色
        // 将项目中的 MEMBER/OWNER 角色降级为 EXTERNAL
        if (oldRole !== 'EXTERNAL' && newRole === 'EXTERNAL') {
            const projects = await prisma.project.findMany({
                where: { workspaceId },
                select: { id: true },
            })

            const projectIds = projects.map(p => p.id)

            if (projectIds.length > 0) {
                // 将 MEMBER 角色降级为 EXTERNAL
                await prisma.projectMember.updateMany({
                    where: {
                        projectId: { in: projectIds },
                        userId: targetMember.userId,
                        role: 'MEMBER',
                    },
                    data: { role: 'EXTERNAL' },
                })

                // 对于 OWNER 角色的项目，需要特殊处理（不能直接降级）
                // 这里我们只记录警告，不自动处理 OWNER 角色
            }
        }

        queueWorkspaceRhythmRefresh(workspaceId)
        return { success: true }
    } catch (error) {
        console.error('Failed to update member role:', error)
        return { success: false, message: '更新角色失败' }
    }
}

/**
 * 移除成员
 */
export async function removeMember(
    workspaceId: string,
    memberId: string
): Promise<{ success: boolean; message?: string }> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return { success: false, message: '未登录' }
    }

    try {
        // 验证当前用户是否是工作空间的所有者
        const currentUserMembership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
                role: 'OWNER',
            },
        })

        if (!currentUserMembership) {
            return { success: false, message: '没有权限移除成员' }
        }

        // 不能移除所有者
        const targetMember = await prisma.workspaceMember.findUnique({
            where: { id: memberId },
        })

        if (!targetMember) {
            return { success: false, message: '成员不存在' }
        }

        if (targetMember.role === 'OWNER') {
            return { success: false, message: '不能移除创建者' }
        }

        await prisma.workspaceMember.delete({
            where: { id: memberId },
        })

        queueWorkspaceRhythmRefresh(workspaceId)
        return { success: true }
    } catch (error) {
        console.error('Failed to remove member:', error)
        return { success: false, message: '移除成员失败' }
    }
}

/**
 * 通过邀请码加入团队
 */
export async function joinTeamByInviteCode(
    inviteCode: string
): Promise<{
    success: boolean
    message: string
    workspace?: TeamInfo
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, message: STALE_SESSION_MESSAGE }
    }

    try {
        // 查找邀请码对应的邀请记录
        const invitation = await prisma.workspaceInvitation.findFirst({
            where: {
                token: inviteCode,
                status: 'PENDING',
                expiresAt: { gt: new Date() },
            },
            include: {
                workspace: true,
            },
        })

        if (!invitation) {
            return { success: false, message: '邀请码无效或已过期' }
        }

        // 排除个人空间
        if (invitation.workspace.slug?.startsWith('personal-')) {
            return { success: false, message: '邀请码无效' }
        }

        // 检查用户是否已经是成员
        const existingMember = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId: invitation.workspaceId,
                userId,
            },
        })

        if (existingMember) {
            return { success: false, message: '您已经是该团队的成员' }
        }

        // 添加为成员
        await prisma.workspaceMember.create({
            data: {
                userId,
                workspaceId: invitation.workspaceId,
                role: invitation.role,
            },
        })

        // 更新邀请状态
        await prisma.workspaceInvitation.update({
            where: { id: invitation.id },
            data: { status: 'ACCEPTED' },
        })

        await acceptPendingWorkspaceInvitationsForUser({
            workspaceId: invitation.workspaceId,
            email: currentUser.email,
            phone: currentUser.phone,
        })

        await emitInvitationAccepted(
            invitation.workspaceId,
            invitation.id,
            invitation.workspace.name,
            currentUser.id,
            currentUser.name || currentUser.email || 'New Member'
        )

        queueWorkspaceRhythmRefresh(invitation.workspaceId)

        return {
            success: true,
            message: '成功加入团队',
            workspace: {
                id: invitation.workspace.id,
                name: invitation.workspace.name,
                role: invitation.role,
                slug: invitation.workspace.slug,
            },
        }
    } catch (error) {
        console.error('Failed to join team:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '加入失败',
        }
    }
}

// getOrCreatePersonalProject 已移除
// 任务现在可以没有项目（Inbox 概念）

/**
 * 设置用户的默认工作空间（跨设备持久化）
 */
export async function setDefaultWorkspace(
    workspaceId: string
): Promise<{ success: boolean; message?: string }> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, message: STALE_SESSION_MESSAGE }
    }

    try {
        // 验证用户是否是该工作空间的成员
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId,
                userId,
            },
        })

        if (!membership) {
            return { success: false, message: '不是此团队的成员' }
        }

        // 更新用户的默认工作空间
        await prisma.user.update({
            where: { id: userId },
            data: { defaultWorkspaceId: workspaceId },
        })

        return { success: true }
    } catch (error) {
        console.error('Failed to set default workspace:', error)
        return { success: false, message: '设置默认团队失败' }
    }
}

/**
 * 获取用户的默认工作空间
 */
export async function getDefaultWorkspace(): Promise<{
    success: boolean
    workspaceId: string | null
    workspace?: TeamInfo
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, workspaceId: null }
    }

    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                defaultWorkspaceId: true,
                defaultWorkspace: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                    },
                },
            },
        })

        if (!user?.defaultWorkspaceId || !user.defaultWorkspace) {
            return { success: true, workspaceId: null }
        }

        // 验证用户仍然是该工作空间的成员
        const membership = await prisma.workspaceMember.findFirst({
            where: {
                workspaceId: user.defaultWorkspaceId,
                userId,
            },
        })

        if (!membership) {
            // 用户不再是成员，清除默认工作空间
            await prisma.user.update({
                where: { id: userId },
                data: { defaultWorkspaceId: null },
            })
            return { success: true, workspaceId: null }
        }

        return {
            success: true,
            workspaceId: user.defaultWorkspaceId,
            workspace: {
                id: user.defaultWorkspace.id,
                name: user.defaultWorkspace.name,
                role: membership.role,
                slug: user.defaultWorkspace.slug,
            },
        }
    } catch (error) {
        console.error('Failed to get default workspace:', error)
        return { success: false, workspaceId: null }
    }
}
