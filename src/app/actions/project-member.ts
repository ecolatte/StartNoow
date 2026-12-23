'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { revalidatePath } from 'next/cache'
import type { ProjectMemberRole, UserRole } from '@prisma/client'
import { emitMemberAdded, emitMemberRemoved, emitMemberRoleChanged } from '@/lib/realtime/emitter'
import { checkProjectPermission } from '@/lib/permissions/permission'

export interface ProjectMemberData {
    id: string
    userId: string
    role: ProjectMemberRole
    workspaceRole?: UserRole // 工作空间角色，用于判断是否可修改项目角色
    createdAt: Date
    user: {
        id: string
        name: string | null
        email: string
        avatarUrl: string | null
    }
}

function queueProjectRhythmRefresh(projectId: string) {
    import('@/app/actions/rhythm').then(async ({ refreshRhythmsForProject }) => {
        refreshRhythmsForProject(projectId).catch((err) =>
            console.error('[Rhythm] Failed to refresh project rhythms:', err)
        )
    }).catch(() => { })
}

/**
 * 获取项目成员列表
 */
export async function getProjectMembers(projectId: string): Promise<{
    success: boolean
    members: ProjectMemberData[]
    currentUserRole?: ProjectMemberRole
    currentUserId?: string
    message?: string
}> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, members: [], message: '未登录' }
    }

    try {
        const hasPermission = await checkProjectPermission(session.user.id, projectId, 'PROJECT', 'READ')
        if (!hasPermission) {
            return { success: false, members: [], message: '无权限访问该项目' }
        }

        // 获取项目的 workspaceId
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })

        if (!project) {
            return { success: false, members: [], message: '项目不存在' }
        }

        const members = await prisma.projectMember.findMany({
            where: { projectId },
        })

        // 获取当前用户的项目角色
        const currentUserMember = members.find(m => m.userId === session.user.id)

        // 获取用户信息
        const userIds = members.map(m => m.userId)
        const users = await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true, email: true, avatarUrl: true },
        })
        const userMap = new Map(users.map(u => [u.id, u]))

        // 获取这些用户在工作空间中的角色
        const workspaceMembers = await prisma.workspaceMember.findMany({
            where: {
                workspaceId: project.workspaceId,
                userId: { in: userIds },
            },
            select: { userId: true, role: true },
        })
        const workspaceRoleMap = new Map(workspaceMembers.map(wm => [wm.userId, wm.role]))

        return {
            success: true,
            members: members.map(m => ({
                id: m.id,
                userId: m.userId,
                role: m.role,
                workspaceRole: workspaceRoleMap.get(m.userId),
                createdAt: m.createdAt,
                user: userMap.get(m.userId) || {
                    id: m.userId,
                    name: null,
                    email: '',
                    avatarUrl: null,
                },
            })),
            currentUserRole: currentUserMember?.role,
            currentUserId: session?.user?.id,
        }
    } catch (error) {
        console.error('Failed to get project members:', error)
        return { success: false, members: [], message: '获取成员列表失败' }
    }
}

/**
 * 添加项目成员
 * 权限：只有项目 OWNER 可以添加成员
 */
export async function addProjectMember(
    projectId: string,
    userId: string,
    role: ProjectMemberRole = 'MEMBER'
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        // 权限检查：只有项目 OWNER 可以添加成员
        const currentUserMembership = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: session.user.id } },
        })
        if (currentUserMembership?.role !== 'OWNER') {
            return { success: false, message: '只有项目负责人可以添加成员' }
        }

        // 检查目标用户是否是工作空间成员
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })
        if (project) {
            const workspaceMember = await prisma.workspaceMember.findUnique({
                where: { userId_workspaceId: { userId, workspaceId: project.workspaceId } },
                select: { role: true },
            })
            if (!workspaceMember) {
                return { success: false, message: '该用户不是团队成员' }
            }

            // 如果工作区角色是 EXTERNAL，项目角色只能是 EXTERNAL 或 VIEWER
            if (workspaceMember.role === 'EXTERNAL' && (role === 'MEMBER' || role === 'OWNER')) {
                return {
                    success: false,
                    message: '团队外部成员只能添加为项目的外部成员或查看者',
                }
            }
        }

        // 检查是否已经是项目成员
        const existing = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId } },
        })
        if (existing) {
            return { success: false, message: '该用户已是项目成员' }
        }

        // 不允许直接添加为 OWNER（需要通过转让流程）
        const actualRole = role === 'OWNER' ? 'MEMBER' : role

        // 获取用户信息用于活动记录
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, email: true },
        })

        await prisma.projectMember.create({
            data: { projectId, userId, role: actualRole },
        })

        // 记录活动
        await prisma.projectActivity.create({
            data: {
                projectId,
                userId: session.user.id,
                action: 'MEMBER_ADDED',
                newValue: user?.name || user?.email || userId,
                metadata: { memberId: userId, memberName: user?.name || user?.email, role: actualRole },
            },
        })

        revalidatePath(`/projects/${projectId}`)
        queueProjectRhythmRefresh(projectId)
        emitMemberAdded(
            projectId,
            userId,
            session.user.id,
            session.user.name || '',
            user?.name || user?.email || userId,
            actualRole
        ).catch(err => console.error('[Realtime] Failed to emit member added:', err))
        return { success: true, message: '成员添加成功' }
    } catch (error) {
        console.error('Failed to add project member:', error)
        return { success: false, message: '添加成员失败' }
    }
}

/**
 * 移除项目成员
 * 权限：
 * - 项目 OWNER 可以移除其他成员（不能移除自己）
 * - 项目 MEMBER 可以移除自己（退出项目）
 */
export async function removeProjectMember(
    projectId: string,
    userId: string
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        // 获取当前用户的项目成员信息
        const currentUserMembership = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: session.user.id } },
        })

        // 获取目标成员信息
        const targetMember = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId } },
        })
        if (!targetMember) {
            return { success: false, message: '成员不存在' }
        }

        // 不能移除 OWNER（需要先转让）
        if (targetMember.role === 'OWNER') {
            return { success: false, message: '不能移除项目负责人，请先转让负责人' }
        }

        // 权限检查：
        // 1. 项目 OWNER 可以移除其他成员
        // 2. 成员可以移除自己（退出项目）
        const isOwner = currentUserMembership?.role === 'OWNER'
        const isSelf = userId === session.user.id

        if (!isOwner && !isSelf) {
            return { success: false, message: '只有项目负责人可以移除其他成员' }
        }

        // 获取用户信息用于活动记录
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, email: true },
        })

        await prisma.projectMember.delete({
            where: { projectId_userId: { projectId, userId } },
        })

        // 记录活动
        await prisma.projectActivity.create({
            data: {
                projectId,
                userId: session.user.id,
                action: 'MEMBER_REMOVED',
                oldValue: user?.name || user?.email || userId,
                metadata: { memberId: userId, memberName: user?.name || user?.email, isSelfRemoval: isSelf },
            },
        })

        revalidatePath(`/projects/${projectId}`)
        queueProjectRhythmRefresh(projectId)
        emitMemberRemoved(
            projectId,
            userId,
            session.user.id,
            session.user.name || '',
            user?.name || user?.email || userId
        ).catch(err => console.error('[Realtime] Failed to emit member removed:', err))
        return { success: true, message: '成员移除成功' }
    } catch (error) {
        console.error('Failed to remove project member:', error)
        return { success: false, message: '移除成员失败' }
    }
}

/**
 * 更新成员角色
 * 权限：只有项目 OWNER 可以修改角色
 * 特殊逻辑：如果将某人改为 OWNER，当前 OWNER 自动变为 MEMBER（转让）
 */
export async function updateMemberRole(
    projectId: string,
    userId: string,
    role: ProjectMemberRole
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        // 权限检查：只有项目 OWNER 可以修改角色
        const currentUserMembership = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: session.user.id } },
        })
        if (currentUserMembership?.role !== 'OWNER') {
            return { success: false, message: '只有项目负责人可以修改成员角色' }
        }

        const targetMember = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId } },
        })
        if (!targetMember) {
            return { success: false, message: '成员不存在' }
        }

        // 如果目标角色是 OWNER，执行转让逻辑
        if (role === 'OWNER') {
            // 不能把自己设为 OWNER（已经是了）
            if (userId === session.user.id) {
                return { success: false, message: '你已经是项目负责人' }
            }

            // 使用事务：当前 OWNER 变为 MEMBER，目标成员变为 OWNER
            await prisma.$transaction([
                // 当前 OWNER 变为 MEMBER
                prisma.projectMember.update({
                    where: { projectId_userId: { projectId, userId: session.user.id } },
                    data: { role: 'MEMBER' },
                }),
                // 目标成员变为 OWNER
                prisma.projectMember.update({
                    where: { projectId_userId: { projectId, userId } },
                    data: { role: 'OWNER' },
                }),
            ])

            // 获取新 OWNER 信息用于活动记录
            const newOwner = await prisma.user.findUnique({
                where: { id: userId },
                select: { name: true, email: true },
            })

            // 记录转让活动
            await prisma.projectActivity.create({
                data: {
                    projectId,
                    userId: session.user.id,
                    action: 'UPDATED',
                    field: 'owner',
                    newValue: newOwner?.name || newOwner?.email || userId,
                    metadata: { newOwnerId: userId, newOwnerName: newOwner?.name || newOwner?.email },
                },
            })

            revalidatePath(`/projects/${projectId}`)
            queueProjectRhythmRefresh(projectId)
            emitMemberRoleChanged(
                projectId,
                userId,
                session.user.id,
                session.user.name || '',
                newOwner?.name || newOwner?.email || userId,
                'OWNER'
            ).catch(err => console.error('[Realtime] Failed to emit member role changed:', err))
            return { success: true, message: '负责人转让成功' }
        }

        // 不能把 OWNER 改为其他角色（需要先转让）
        if (targetMember.role === 'OWNER') {
            return { success: false, message: '不能修改负责人角色，请先转让负责人' }
        }

        // 检查工作区角色限制：外部成员只能在 Workspace 中修改角色
        // 如果用户在工作区是 EXTERNAL，在项目中也必须是 EXTERNAL 或 VIEWER
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })

        if (project) {
            const workspaceMember = await prisma.workspaceMember.findUnique({
                where: { userId_workspaceId: { userId, workspaceId: project.workspaceId } },
                select: { role: true },
            })

            // 如果工作区角色是 EXTERNAL，不允许在项目中将其改为 MEMBER
            // (OWNER 的情况已在上面处理，这里只需检查 MEMBER)
            if (workspaceMember?.role === 'EXTERNAL' && role === 'MEMBER') {
                return {
                    success: false,
                    message: '外部成员的角色只能在团队中修改，项目中仅支持设置为外部成员或查看者',
                }
            }
        }

        // 普通角色修改
        await prisma.projectMember.update({
            where: { projectId_userId: { projectId, userId } },
            data: { role },
        })

        const targetUser = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, email: true },
        })

        // 记录活动
        await prisma.projectActivity.create({
            data: {
                projectId,
                userId: session.user.id,
                action: 'UPDATED',
                field: 'memberRole',
                oldValue: targetMember.role,
                newValue: role,
                metadata: { memberId: userId, memberName: targetUser?.name || targetUser?.email || userId },
            },
        })

        revalidatePath(`/projects/${projectId}`)
        queueProjectRhythmRefresh(projectId)
        emitMemberRoleChanged(
            projectId,
            userId,
            session.user.id,
            session.user.name || '',
            targetUser?.name || targetUser?.email || userId,
            role
        ).catch(err => console.error('[Realtime] Failed to emit member role changed:', err))
        return { success: true, message: '角色更新成功' }
    } catch (error) {
        console.error('Failed to update member role:', error)
        return { success: false, message: '更新角色失败' }
    }
}

/**
 * 从项目邀请外部成员
 * 权限：只有项目 OWNER 可以邀请
 * 流程：
 * 1. 通过邮箱或手机查找用户
 * 2. 如果用户不是工作空间成员，自动添加为工作空间 EXTERNAL
 * 3. 将用户添加为项目成员（EXTERNAL 或 VIEWER）
 * 无需被邀请者确认
 */
export async function inviteExternalMember(
    projectId: string,
    emailOrPhone: string,
    projectRole: 'EXTERNAL' | 'VIEWER' = 'EXTERNAL'
): Promise<{ success: boolean; message: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        // 权限检查：只有项目 OWNER 可以邀请外部成员
        const currentUserMembership = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: session.user.id } },
        })
        if (currentUserMembership?.role !== 'OWNER') {
            return { success: false, message: '只有项目负责人可以邀请外部成员' }
        }

        // 获取项目信息
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true, name: true },
        })
        if (!project) {
            return { success: false, message: '项目不存在' }
        }

        // 通过邮箱或手机查找用户
        const isEmail = emailOrPhone.includes('@')
        const user = await prisma.user.findFirst({
            where: isEmail
                ? { email: emailOrPhone }
                : { phone: emailOrPhone },
            select: { id: true, name: true, email: true },
        })

        if (!user) {
            return { success: false, message: '用户不存在，请确认邮箱或手机号正确' }
        }

        // 检查是否已是项目成员
        const existingProjectMember = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: user.id } },
        })
        if (existingProjectMember) {
            return { success: false, message: '该用户已是项目成员' }
        }

        // 检查是否是工作空间成员
        const existingWorkspaceMember = await prisma.workspaceMember.findUnique({
            where: { userId_workspaceId: { userId: user.id, workspaceId: project.workspaceId } },
        })

        // 使用事务：添加工作空间成员（如果需要）+ 添加项目成员
        await prisma.$transaction(async (tx) => {
            // 如果不是工作空间成员，添加为 EXTERNAL
            if (!existingWorkspaceMember) {
                await tx.workspaceMember.create({
                    data: {
                        userId: user.id,
                        workspaceId: project.workspaceId,
                        role: 'EXTERNAL',
                    },
                })
            }

            // 添加为项目成员
            await tx.projectMember.create({
                data: {
                    projectId,
                    userId: user.id,
                    role: projectRole,
                },
            })

            // 记录活动
            await tx.projectActivity.create({
                data: {
                    projectId,
                    userId: session.user.id,
                    action: 'MEMBER_ADDED',
                    newValue: user.name || user.email,
                    metadata: {
                        memberId: user.id,
                        memberName: user.name || user.email,
                        role: projectRole,
                        isExternal: true,
                    },
                },
            })
        })

        revalidatePath(`/projects/${projectId}`)
        queueProjectRhythmRefresh(projectId)
        emitMemberAdded(
            projectId,
            user.id,
            session.user.id,
            session.user.name || '',
            user.name || user.email || user.id,
            projectRole
        ).catch(err => console.error('[Realtime] Failed to emit external member added:', err))
        return { success: true, message: `已邀请 ${user.name || user.email} 加入项目` }
    } catch (error) {
        console.error('Failed to invite external member:', error)
        return { success: false, message: '邀请失败' }
    }
}
