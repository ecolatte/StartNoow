'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'

export interface GetNotificationsOptions {
    limit?: number
    offset?: number
    unreadOnly?: boolean
}

export async function getNotifications(options: GetNotificationsOptions = {}) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    const { limit = 20, offset = 0, unreadOnly = false } = options

    try {
        const where = {
            userId: session.user.id,
            ...(unreadOnly ? { isRead: false } : {}),
        }

        const [notifications, total] = await Promise.all([
            prisma.notification.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                take: limit,
                skip: offset,
            }),
            prisma.notification.count({ where }),
        ])

        return { success: true, data: { notifications, total } }
    } catch (error) {
        console.error('Failed to get notifications:', error)
        return { success: false, error: 'Failed to get notifications' }
    }
}

export async function markNotificationAsRead(id: string) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        await prisma.notification.update({
            where: {
                id,
                userId: session.user.id, // Ensure ownership
            },
            data: { isRead: true },
        })

        revalidatePath('/')
        return { success: true }
    } catch (error) {
        console.error('Failed to mark notification as read:', error)
        return { success: false, error: 'Failed to mark notification as read' }
    }
}

export async function markAllNotificationsAsRead() {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        await prisma.notification.updateMany({
            where: {
                userId: session.user.id,
                isRead: false,
            },
            data: { isRead: true },
        })

        revalidatePath('/')
        return { success: true }
    } catch (error) {
        console.error('Failed to mark all as read:', error)
        return { success: false, error: 'Failed to mark all as read' }
    }
}

export async function getUnreadCount() {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const count = await prisma.notification.count({
            where: {
                userId: session.user.id,
                isRead: false,
            },
        })

        return { success: true, data: count }
    } catch (error) {
        console.error('Failed to get unread count:', error)
        return { success: false, error: 'Failed to get unread count' }
    }
}
