import { Prisma, type Notification, type User, type UserRole } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { emitWorkspaceInvitation } from '@/lib/realtime/emitter'

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

type InvitationTargetLike = {
    id: string
    workspaceId: string
    email: string | null
    phone: string | null
    createdAt: Date
    updatedAt: Date
}

type PendingInvitationDelivery = InvitationTargetLike & {
    role: UserRole
    workspace: { name: string }
    inviter: { id: string; name: string | null }
}

type InvitationMemberTargetLike = {
    email?: string | null
    phone?: string | null
}

export function normalizeInvitationEmail(email?: string | null): string | null {
    const normalized = email?.trim().toLowerCase()
    return normalized ? normalized : null
}

export function normalizeInvitationPhone(phone?: string | null): string | null {
    const normalized = phone?.trim()
    return normalized ? normalized : null
}

export function getInvitationExpiresAt(now = new Date()): Date {
    return new Date(now.getTime() + INVITATION_TTL_MS)
}

export function isSameInvitationEmail(left?: string | null, right?: string | null): boolean {
    return normalizeInvitationEmail(left) === normalizeInvitationEmail(right)
}

export function getInvitationTargetKey(invitation: Pick<InvitationTargetLike, 'workspaceId' | 'email' | 'phone' | 'id'>): string {
    const email = normalizeInvitationEmail(invitation.email)
    if (email) {
        return `${invitation.workspaceId}:email:${email}`
    }

    const phone = normalizeInvitationPhone(invitation.phone)
    if (phone) {
        return `${invitation.workspaceId}:phone:${phone}`
    }

    return `${invitation.workspaceId}:generic:${invitation.id}`
}

export function selectLatestInvitationPerTarget<T extends InvitationTargetLike>(invitations: T[]): {
    activeInvitations: T[]
    duplicateIds: string[]
} {
    const sorted = [...invitations].sort((left, right) => {
        const updatedAtDiff = right.updatedAt.getTime() - left.updatedAt.getTime()
        if (updatedAtDiff !== 0) return updatedAtDiff
        return right.createdAt.getTime() - left.createdAt.getTime()
    })

    const activeInvitations: T[] = []
    const duplicateIds: string[] = []
    const seen = new Set<string>()

    for (const invitation of sorted) {
        const key = getInvitationTargetKey(invitation)
        if (seen.has(key)) {
            duplicateIds.push(invitation.id)
            continue
        }

        seen.add(key)
        activeInvitations.push(invitation)
    }

    return { activeInvitations, duplicateIds }
}

export function excludeInvitationsForExistingMembers<T extends Pick<InvitationTargetLike, 'email' | 'phone'>>(
    invitations: T[],
    members: InvitationMemberTargetLike[]
): T[] {
    const memberEmails = new Set(
        members
            .map(member => normalizeInvitationEmail(member.email))
            .filter((email): email is string => Boolean(email))
    )
    const memberPhones = new Set(
        members
            .map(member => normalizeInvitationPhone(member.phone))
            .filter((phone): phone is string => Boolean(phone))
    )

    return invitations.filter(invitation => {
        const normalizedEmail = normalizeInvitationEmail(invitation.email)
        if (normalizedEmail && memberEmails.has(normalizedEmail)) {
            return false
        }

        const normalizedPhone = normalizeInvitationPhone(invitation.phone)
        if (normalizedPhone && memberPhones.has(normalizedPhone)) {
            return false
        }

        return true
    })
}

export async function revokeInvitationDuplicates(ids: string[]): Promise<void> {
    if (ids.length === 0) {
        return
    }

    await prisma.workspaceInvitation.updateMany({
        where: {
            id: { in: ids },
            status: 'PENDING',
        },
        data: {
            status: 'REVOKED',
        },
    })
}

export async function acceptPendingWorkspaceInvitationsForUser(params: {
    workspaceId: string
    email?: string | null
    phone?: string | null
}): Promise<void> {
    const normalizedEmail = normalizeInvitationEmail(params.email)
    const normalizedPhone = normalizeInvitationPhone(params.phone)
    const orConditions: Prisma.WorkspaceInvitationWhereInput[] = []

    if (normalizedEmail) {
        orConditions.push({
            email: {
                equals: normalizedEmail,
                mode: 'insensitive',
            },
        })
    }

    if (normalizedPhone) {
        orConditions.push({
            phone: normalizedPhone,
        })
    }

    if (orConditions.length === 0) {
        return
    }

    await prisma.workspaceInvitation.updateMany({
        where: {
            workspaceId: params.workspaceId,
            status: 'PENDING',
            OR: orConditions,
        },
        data: {
            status: 'ACCEPTED',
        },
    })
}

function extractInvitationId(data: Prisma.JsonValue | null): string | null {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return null
    }

    const invitationId = (data as Prisma.JsonObject).invitationId
    return typeof invitationId === 'string' ? invitationId : null
}

function buildInvitationNotificationPayload(params: {
    invitationId: string
    workspaceId: string
    workspaceName: string
    inviterName: string | null
    role: UserRole
}) {
    return {
        invitationId: params.invitationId,
        workspaceId: params.workspaceId,
        workspaceName: params.workspaceName,
        inviterName: params.inviterName,
        role: params.role,
    }
}

async function findInviteNotifications(userId: string, invitationId: string): Promise<Array<Pick<Notification, 'id'>>> {
    const notifications = await prisma.notification.findMany({
        where: {
            userId,
            type: 'TEAM_INVITE',
        },
        select: {
            id: true,
            data: true,
        },
        orderBy: { createdAt: 'desc' },
    })

    return notifications
        .filter(notification => extractInvitationId(notification.data) === invitationId)
        .map(notification => ({ id: notification.id }))
}

export async function upsertWorkspaceInvitationNotification(params: {
    userId: string
    invitationId: string
    workspaceId: string
    workspaceName: string
    inviterId: string
    inviterName: string | null
    role: UserRole
}): Promise<void> {
    const title = `团队邀请：${params.workspaceName}`
    const inviterName = params.inviterName || '有人'
    const content = `${inviterName}邀请你加入 ${params.workspaceName}`
    const payload = buildInvitationNotificationPayload(params)

    const matchingNotifications = await findInviteNotifications(params.userId, params.invitationId)
    const [existingNotification, ...staleNotifications] = matchingNotifications

    if (staleNotifications.length > 0) {
        await prisma.notification.deleteMany({
            where: {
                id: { in: staleNotifications.map(notification => notification.id) },
            },
        })
    }

    if (existingNotification) {
        await prisma.notification.update({
            where: { id: existingNotification.id },
            data: {
                title,
                content,
                data: payload,
                isRead: false,
                createdAt: new Date(),
            },
        })
    } else {
        await prisma.notification.create({
            data: {
                userId: params.userId,
                type: 'TEAM_INVITE',
                title,
                content,
                data: payload,
            },
        })
    }

    await emitWorkspaceInvitation(
        params.userId,
        params.invitationId,
        params.workspaceId,
        params.workspaceName,
        params.inviterId,
        inviterName,
        params.role
    )
}

export async function findRegisteredUserForInvitationTarget(params: {
    email?: string | null
    phone?: string | null
}): Promise<Pick<User, 'id' | 'email' | 'name'> | null> {
    const normalizedEmail = normalizeInvitationEmail(params.email)
    const normalizedPhone = normalizeInvitationPhone(params.phone)

    if (normalizedEmail) {
        return prisma.user.findFirst({
            where: {
                email: {
                    equals: normalizedEmail,
                    mode: 'insensitive',
                },
            },
            select: {
                id: true,
                email: true,
                name: true,
            },
        })
    }

    if (normalizedPhone) {
        return prisma.user.findFirst({
            where: { phone: normalizedPhone },
            select: {
                id: true,
                email: true,
                name: true,
            },
        })
    }

    return null
}

export async function deliverPendingWorkspaceInvitationsToUser(params: {
    userId: string
    email?: string | null
    phone?: string | null
}): Promise<void> {
    const normalizedEmail = normalizeInvitationEmail(params.email)
    const normalizedPhone = normalizeInvitationPhone(params.phone)
    const orConditions: Prisma.WorkspaceInvitationWhereInput[] = []

    if (normalizedEmail) {
        orConditions.push({
            email: {
                equals: normalizedEmail,
                mode: 'insensitive',
            },
        })
    }

    if (normalizedPhone) {
        orConditions.push({
            phone: normalizedPhone,
        })
    }

    if (orConditions.length === 0) {
        return
    }

    const pendingInvitations = await prisma.workspaceInvitation.findMany({
        where: {
            status: 'PENDING',
            expiresAt: { gt: new Date() },
            OR: orConditions,
        },
        include: {
            workspace: {
                select: { name: true },
            },
            inviter: {
                select: { id: true, name: true },
            },
        },
        orderBy: [
            { updatedAt: 'desc' },
            { createdAt: 'desc' },
        ],
    })

    const { activeInvitations, duplicateIds } = selectLatestInvitationPerTarget(pendingInvitations)
    await revokeInvitationDuplicates(duplicateIds)

    for (const invitation of activeInvitations as PendingInvitationDelivery[]) {
        await upsertWorkspaceInvitationNotification({
            userId: params.userId,
            invitationId: invitation.id,
            workspaceId: invitation.workspaceId,
            workspaceName: invitation.workspace.name,
            inviterId: invitation.inviter.id,
            inviterName: invitation.inviter.name,
            role: invitation.role,
        })
    }
}
