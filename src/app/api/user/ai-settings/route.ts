import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

/**
 * GET /api/user/ai-settings
 * 获取当前用户的 AI 设置
 */
export async function GET() {
    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const profile = await prisma.userAIProfile.findUnique({
        where: { userId: session.user.id },
        select: { autoScheduleEnabled: true }
    })

    return NextResponse.json({
        autoScheduleEnabled: profile?.autoScheduleEnabled ?? false
    })
}

/**
 * PATCH /api/user/ai-settings
 * 更新当前用户的 AI 设置
 */
export async function PATCH(request: Request) {
    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    await prisma.userAIProfile.upsert({
        where: { userId: session.user.id },
        create: {
            userId: session.user.id,
            autoScheduleEnabled: body.autoScheduleEnabled ?? false
        },
        update: {
            autoScheduleEnabled: body.autoScheduleEnabled
        }
    })

    return NextResponse.json({ success: true })
}
