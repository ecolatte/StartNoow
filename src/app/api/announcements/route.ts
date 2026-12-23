import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

// GET - 获取当前用户可见的公告
export async function GET() {
  try {
    const session = await auth()
    const userId = session?.user?.id

    // 获取用户计划（用于筛选目标公告）
    let userPlan = "FREE"
    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { plan: true },
      })
      userPlan = user?.plan || "FREE"
    }

    const now = new Date()

    // 获取有效的公告
    const announcements = await prisma.announcement.findMany({
      where: {
        isActive: true,
        OR: [
          { startAt: null },
          { startAt: { lte: now } },
        ],
        AND: [
          {
            OR: [
              { endAt: null },
              { endAt: { gte: now } },
            ],
          },
          {
            OR: [
              { targetPlan: null },
              { targetPlan: userPlan },
            ],
          },
        ],
      },
      orderBy: [
        { isPinned: "desc" },
        { priority: "desc" },
        { createdAt: "desc" },
      ],
      select: {
        id: true,
        title: true,
        content: true,
        type: true,
        isPinned: true,
        createdAt: true,
      },
    })

    // 如果用户已登录，获取已读状态
    let readIds: string[] = []
    if (userId) {
      const readRecords = await prisma.announcementRead.findMany({
        where: {
          userId,
          announcementId: { in: announcements.map((a) => a.id) },
        },
        select: { announcementId: true },
      })
      readIds = readRecords.map((r) => r.announcementId)
    }

    // 添加已读状态
    const announcementsWithRead = announcements.map((a) => ({
      ...a,
      isRead: readIds.includes(a.id),
    }))

    return NextResponse.json({ announcements: announcementsWithRead })
  } catch (error) {
    console.error("获取公告失败:", error)
    return NextResponse.json({ announcements: [] })
  }
}
