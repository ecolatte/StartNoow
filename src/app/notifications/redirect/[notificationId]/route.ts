import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { resolveMentionNotificationTargetPath, type MentionNotificationTarget } from '@/lib/mention-notifications'

const NOTIFICATIONS_FALLBACK_PATH = '/dashboard?view=notifications'

function redirectToFallback(request: Request) {
    return NextResponse.redirect(new URL(NOTIFICATIONS_FALLBACK_PATH, request.url))
}

export async function GET(
    request: Request,
    context: { params: Promise<{ notificationId: string }> }
) {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return redirectToFallback(request)
    }

    const { notificationId } = await context.params

    const notification = await prisma.notification.findFirst({
        where: {
            id: notificationId,
            userId,
        },
        select: {
            id: true,
            link: true,
            data: true,
        },
    })

    if (!notification) {
        return redirectToFallback(request)
    }

    await prisma.notification.updateMany({
        where: {
            id: notification.id,
            userId,
            isRead: false,
        },
        data: {
            isRead: true,
        },
    })

    const rawData = (notification.data ?? null) as {
        event?: string
        target?: MentionNotificationTarget
    } | null

    if (rawData?.event !== 'MENTION' || !rawData.target) {
        return notification.link
            ? NextResponse.redirect(new URL(notification.link, request.url))
            : redirectToFallback(request)
    }

    const targetPath = await resolveMentionNotificationTargetPath(userId, rawData.target)
    if (!targetPath) {
        return redirectToFallback(request)
    }

    return NextResponse.redirect(new URL(targetPath, request.url))
}
