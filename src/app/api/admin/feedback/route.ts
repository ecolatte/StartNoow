import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { createAuditLog } from "@/lib/admin/audit"
import { FEEDBACK_STATUSES, isFeedbackCategory, isFeedbackStatus } from "@/lib/feedback"
import { Prisma, prisma } from "@/lib/prisma"

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }

  return Math.floor(parsed)
}

async function checkAdmin() {
  const session = await getAdminSession()
  if (!session?.id) return null

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") return null
  return admin
}

export async function GET(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const status = searchParams.get("status")
  const category = searchParams.get("category")
  const search = searchParams.get("search")?.trim()
  const page = parsePositiveInt(searchParams.get("page"), 1)
  const pageSize = Math.min(parsePositiveInt(searchParams.get("pageSize"), 20), 100)
  const skip = (page - 1) * pageSize

  const where: Prisma.UserFeedbackWhereInput = {}

  if (status && status !== "all" && isFeedbackStatus(status)) {
    where.status = status
  }

  if (category && category !== "all" && isFeedbackCategory(category)) {
    where.category = category
  }

  if (search) {
    where.OR = [
      { content: { contains: search, mode: "insensitive" } },
      { userNameSnapshot: { contains: search, mode: "insensitive" } },
      { userEmailSnapshot: { contains: search, mode: "insensitive" } },
      { contactEmail: { contains: search, mode: "insensitive" } },
      { workspaceNameSnapshot: { contains: search, mode: "insensitive" } },
    ]
  }

  const [items, total, allCount, statusCounts] = await Promise.all([
    prisma.userFeedback.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      include: {
        processor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    prisma.userFeedback.count({ where }),
    prisma.userFeedback.count(),
    Promise.all(
      FEEDBACK_STATUSES.map(async (item) => [
        item.value,
        await prisma.userFeedback.count({ where: { status: item.value } }),
      ])
    ),
  ])

  return NextResponse.json({
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(Math.ceil(total / pageSize), 1),
    },
    counts: {
      all: allCount,
      byStatus: Object.fromEntries(statusCounts),
    },
  })
}

export async function PUT(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const id = typeof body?.id === "string" ? body.id : ""
    const status = typeof body?.status === "string" ? body.status : ""
    const adminReply =
      typeof body?.adminReply === "string" ? body.adminReply.trim() : ""

    if (!id) {
      return NextResponse.json({ error: "缺少反馈 ID" }, { status: 400 })
    }

    if (!isFeedbackStatus(status)) {
      return NextResponse.json({ error: "无效的反馈状态" }, { status: 400 })
    }

    const isProcessed = status !== "NEW" || adminReply.length > 0

    const feedback = await prisma.userFeedback.update({
      where: { id },
      data: {
        status,
        adminReply: adminReply || null,
        processedAt: isProcessed ? new Date() : null,
        processedBy: isProcessed ? admin.id : null,
      },
      include: {
        processor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    })

    await createAuditLog({
      adminId: admin.id,
      action: "UPDATE_FEEDBACK",
      targetType: "FEEDBACK",
      targetId: feedback.id,
      details: {
        status: feedback.status,
        processed: isProcessed,
      },
    })

    return NextResponse.json({ feedback })
  } catch (error) {
    console.error("更新反馈失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}
