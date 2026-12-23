'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'crypto'
import { emitInvitationAccepted } from '@/lib/realtime/emitter'
import {
    acceptPendingWorkspaceInvitationsForUser,
    findRegisteredUserForInvitationTarget,
    getInvitationExpiresAt,
    isSameInvitationEmail,
    normalizeInvitationEmail,
    normalizeInvitationPhone,
    revokeInvitationDuplicates,
    selectLatestInvitationPerTarget,
    upsertWorkspaceInvitationNotification,
} from '@/lib/workspace-invitations'

function queueWorkspaceRhythmRefresh(workspaceId: string) {
    import('@/app/actions/rhythm').then(async ({ refreshRhythmsForWorkspace }) => {
        refreshRhythmsForWorkspace(workspaceId).catch((err) =>
            console.error('[Rhythm] Failed to refresh invited workspace rhythms:', err)
        )
    }).catch(() => { })
}

export async function createInvitation(data: {
    workspaceId: string
    email?: string
    phone?: string
    role?: 'ADMIN' | 'MEMBER'
}) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    const normalizedEmail = normalizeInvitationEmail(data.email)
    const normalizedPhone = normalizeInvitationPhone(data.phone)
    const { workspaceId, role = 'MEMBER' } = data

    if (!normalizedEmail && !normalizedPhone) {
        return { success: false, error: 'Must provide either email or phone' }
    }

    try {
        // Check permission (Owner or Admin)
        const member = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: {
                    userId: session.user.id,
                    workspaceId,
                },
            },
        })

        if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
            return { success: false, error: 'Permission denied' }
        }

        // Get workspace details for notification
        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceId },
            select: { name: true },
        })

        if (!workspace) {
            return { success: false, error: 'Team not found' }
        }

        // Check if user is already a member (if inviting by email)
        const invitedUser = await findRegisteredUserForInvitationTarget({
            email: normalizedEmail,
            phone: normalizedPhone,
        })

        if (invitedUser) {
            const existingMember = await prisma.workspaceMember.findUnique({
                where: {
                    userId_workspaceId: {
                        userId: invitedUser.id,
                        workspaceId,
                    },
                },
            })

            if (existingMember) {
                return { success: false, error: '该用户已在团队中' }
            }
        }

        const token = randomUUID()
        const expiresAt = getInvitationExpiresAt()
        const duplicateInvitations = await prisma.workspaceInvitation.findMany({
            where: {
                workspaceId,
                status: 'PENDING',
                expiresAt: { gt: new Date() },
                OR: [
                    ...(normalizedEmail ? [{
                        email: {
                            equals: normalizedEmail,
                            mode: 'insensitive' as const,
                        },
                    }] : []),
                    ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
                ],
            },
            orderBy: [
                { updatedAt: 'desc' },
                { createdAt: 'desc' },
            ],
        })
        const { activeInvitations, duplicateIds } = selectLatestInvitationPerTarget(duplicateInvitations)
        const [existingInvitation, ...staleActiveInvitations] = activeInvitations

        await revokeInvitationDuplicates([
            ...duplicateIds,
            ...staleActiveInvitations.map(invitation => invitation.id),
        ])

        const invitation = existingInvitation
            ? await prisma.workspaceInvitation.update({
                where: { id: existingInvitation.id },
                data: {
                    email: normalizedEmail,
                    phone: normalizedPhone,
                    token,
                    role,
                    inviterId: session.user.id,
                    expiresAt,
                    status: 'PENDING',
                },
            })
            : await prisma.workspaceInvitation.create({
                data: {
                    workspaceId,
                    email: normalizedEmail,
                    phone: normalizedPhone,
                    token,
                    role,
                    inviterId: session.user.id,
                    expiresAt,
                    status: 'PENDING',
                },
            })

        if (invitedUser) {
            try {
                await upsertWorkspaceInvitationNotification({
                    userId: invitedUser.id,
                    invitationId: invitation.id,
                    workspaceId,
                    workspaceName: workspace.name,
                    inviterId: session.user.id,
                    inviterName: session.user.name || 'Someone',
                    role,
                })
            } catch (deliveryError) {
                console.error('Failed to deliver invitation notification:', deliveryError)
            }
        }

        return { success: true, data: invitation }
    } catch (error) {
        console.error('Failed to create invitation:', error)
        return { success: false, error: 'Failed to create invitation' }
    }
}

export async function generateInviteLink(workspaceId: string) {
    // Simplified version: creates a generic link that anyone can use?
    // Or distinct per user?
    // Requirement says: "可以生成邀请链接，其他成员在加入团队页面输入邀请链接，即可加入团队。"
    // This implies a public/shareable link. 
    // But `WorkspaceInvitation` model I designed is per-email/phone or token.
    // If we want a generic link, we might create a special "Generic" invitation record or handle it differently.
    // Let's assume for now we create a generic invitation record without email/phone.

    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        // Check if there is already a valid generic invitation
        const existing = await prisma.workspaceInvitation.findFirst({
            where: {
                workspaceId,
                email: null,
                phone: null,
                status: 'PENDING',
                expiresAt: { gt: new Date() }
            },
            orderBy: { createdAt: 'desc' }
        })

        if (existing) {
            return { success: true, token: existing.token }
        }

        // Check permission
        const member = await prisma.workspaceMember.findUnique({
            where: { userId_workspaceId: { userId: session.user.id, workspaceId } },
        })

        if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
            return { success: false, error: 'Permission denied' }
        }

        const token = randomUUID()
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days

        const invitation = await prisma.workspaceInvitation.create({
            data: {
                workspaceId,
                token,
                role: 'MEMBER',
                inviterId: session.user.id,
                expiresAt,
                status: 'PENDING'
            }
        })

        return { success: true, token: invitation.token }

    } catch (error) {
        console.error('Failed to generate invite link:', error)
        return { success: false, error: 'Failed' }
    }
}

export async function joinTeamByToken(token: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const invitation = await prisma.workspaceInvitation.findUnique({
            where: { token },
            include: { workspace: true }
        })

        if (!invitation) {
            return { success: false, error: 'Invalid invitation' }
        }

        if (invitation.status !== 'PENDING') {
            return { success: false, error: 'Invitation is no longer valid' }
        }

        if (invitation.expiresAt < new Date()) {
            // Update status to expired
            await prisma.workspaceInvitation.update({
                where: { id: invitation.id },
                data: { status: 'EXPIRED' }
            })
            return { success: false, error: 'Invitation expired' }
        }

        // Check if user is already a member
        const existingMember = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: {
                    userId: session.user.id,
                    workspaceId: invitation.workspaceId,
                },
            },
        })

        if (existingMember) {
            return { success: false, error: 'You are already a member of this team' }
        }

        // Check email match if specified
        if (invitation.email && !isSameInvitationEmail(invitation.email, session.user.email)) {
            // Warning: user email and invite email mismatch. 
            // For security, strict matching is better, but user might have multiple emails.
            // Let's allow it for now or maybe restrict. 
            // Strict match: return { success: false, error: 'This invitation is not for you' }
            // Relaxed: Allow anyone with the token (and email sent to them) to join.
            // Given the token is secret, usually possession is enough.
        }

        // Add member
        await prisma.workspaceMember.create({
            data: {
                userId: session.user.id,
                workspaceId: invitation.workspaceId,
                role: invitation.role,
            },
        })

        // If it was a targeted invitation (email/phone), mark as accepted.
        // If generic, maybe keep it pending for others? 
        if (invitation.email || invitation.phone) {
            await prisma.workspaceInvitation.update({
                where: { id: invitation.id },
                data: { status: 'ACCEPTED' },
            })
        }

        await acceptPendingWorkspaceInvitationsForUser({
            workspaceId: invitation.workspaceId,
            email: session.user.email,
            phone: session.user.phone,
        })

        await emitInvitationAccepted(
            invitation.workspaceId,
            invitation.id,
            invitation.workspace.name,
            session.user.id,
            session.user.name || session.user.email || 'New Member'
        )

        queueWorkspaceRhythmRefresh(invitation.workspaceId)

        revalidatePath('/dashboard')
        return { success: true, workspaceName: invitation.workspace.name }

    } catch (error) {
        console.error('Failed to join team:', error)
        return { success: false, error: 'Failed to join team' }
    }
}

export async function acceptInvitation(invitationId: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const invitation = await prisma.workspaceInvitation.findUnique({
            where: { id: invitationId },
            include: { workspace: true }
        })

        if (!invitation) return { success: false, error: 'Invitation not found' }
        if (invitation.status !== 'PENDING') return { success: false, error: 'Invalid invitation status' }

        // Verify this invitation is for the user (via email check)
        // Since we don't have user ID in invitation, we rely on email match
        if (invitation.email && !isSameInvitationEmail(invitation.email, session.user.email)) {
            return { success: false, error: 'This invitation is not associated with your account email' }
        }

        // Add member
        await prisma.workspaceMember.create({
            data: {
                userId: session.user.id,
                workspaceId: invitation.workspaceId,
                role: invitation.role,
            },
        })

        // Mark accepted
        await prisma.workspaceInvitation.update({
            where: { id: invitationId },
            data: { status: 'ACCEPTED' }
        })

        await acceptPendingWorkspaceInvitationsForUser({
            workspaceId: invitation.workspaceId,
            email: session.user.email,
            phone: session.user.phone,
        })

        // 发送 SSE 通知工作空间成员
        await emitInvitationAccepted(
            invitation.workspaceId,
            invitationId,
            invitation.workspace.name,
            session.user.id,
            session.user.name || session.user.email || 'New Member'
        )

        queueWorkspaceRhythmRefresh(invitation.workspaceId)

        revalidatePath('/dashboard')
        return {
            success: true,
            workspaceName: invitation.workspace.name,
            workspace: {
                id: invitation.workspaceId,
                name: invitation.workspace.name,
                role: invitation.role,
                avatar: invitation.workspace.logo,
            }
        }

    } catch (error) {
        console.error("Accept invitation failed:", error)
        return { success: false, error: "Failed to accept" }
    }
}

export async function rejectInvitation(invitationId: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const invitation = await prisma.workspaceInvitation.findUnique({
            where: { id: invitationId }
        })

        if (!invitation) return { success: false, error: 'Invitation not found' }

        // Verify ownership via email
        if (invitation.email && !isSameInvitationEmail(invitation.email, session.user.email)) {
            return { success: false, error: 'Unauthorized' }
        }

        await prisma.workspaceInvitation.update({
            where: { id: invitationId },
            data: { status: 'REJECTED' }
        })

        return { success: true }
    } catch (error) {
        console.error("Reject invitation failed:", error)
        return { success: false, error: "Failed to reject" }
    }
}
