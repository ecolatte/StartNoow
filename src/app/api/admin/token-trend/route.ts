import { NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

export async function GET() {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // 检查管理员状态
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  // 获取最近 7 天的数据
  const days = 7
  const now = new Date()
  const startDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - days + 1
  )

  const data = []

  for (let i = 0; i < days; i++) {
    const dayStart = new Date(startDate)
    dayStart.setDate(startDate.getDate() + i)
    const dayEnd = new Date(dayStart)
    dayEnd.setDate(dayStart.getDate() + 1)

    const [stats, callCount] = await Promise.all([
      prisma.aiUsageLog.aggregate({
        where: {
          createdAt: {
            gte: dayStart,
            lt: dayEnd,
          },
        },
        _sum: {
          totalTokens: true,
          cost: true,
        },
      }),
      prisma.aiUsageLog.count({
        where: {
          createdAt: {
            gte: dayStart,
            lt: dayEnd,
          },
        },
      }),
    ])

    data.push({
      date: `${dayStart.getMonth() + 1}/${dayStart.getDate()}`,
      tokens: stats._sum.totalTokens || 0,
      cost: stats._sum.cost || 0,
      calls: callCount,
    })
  }

  return NextResponse.json(data)
}
