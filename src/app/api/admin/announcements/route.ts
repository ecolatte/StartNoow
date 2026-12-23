import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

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

// GET - 获取公告列表
export async function GET(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const type = searchParams.get("type")
  const isActive = searchParams.get("isActive")

  const where: Record<string, unknown> = {}
  if (type && type !== "all") {
    where.type = type
  }
  if (isActive !== null && isActive !== "all") {
    where.isActive = isActive === "true"
  }

  const announcements = await prisma.announcement.findMany({
    where,
    orderBy: [
      { isPinned: "desc" },
      { priority: "desc" },
      { createdAt: "desc" },
    ],
    include: {
      _count: {
        select: { readRecords: true },
      },
    },
  })

  return NextResponse.json({ announcements })
}

// POST - 创建公告
export async function POST(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const {
      title,
      content,
      type,
      priority,
      isActive,
      isPinned,
      targetPlan,
      startAt,
      endAt,
    } = body

    if (!title || !content) {
      return NextResponse.json(
        { error: "标题和内容不能为空" },
        { status: 400 }
      )
    }

    const announcement = await prisma.announcement.create({
      data: {
        title,
        content,
        type: type || "INFO",
        priority: priority || 0,
        isActive: isActive ?? true,
        isPinned: isPinned ?? false,
        targetPlan: targetPlan && targetPlan !== "ALL" ? targetPlan : null,
        startAt: startAt ? new Date(startAt) : null,
        endAt: endAt ? new Date(endAt) : null,
        createdBy: admin.id,
      },
    })

    return NextResponse.json({ announcement })
  } catch (error) {
    console.error("创建公告失败:", error)
    return NextResponse.json({ error: "创建失败" }, { status: 500 })
  }
}

// PUT - 更新公告
export async function PUT(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const {
      id,
      title,
      content,
      type,
      priority,
      isActive,
      isPinned,
      targetPlan,
      startAt,
      endAt,
    } = body

    if (!id) {
      return NextResponse.json({ error: "缺少公告 ID" }, { status: 400 })
    }

    const announcement = await prisma.announcement.update({
      where: { id },
      data: {
        title,
        content,
        type,
        priority,
        isActive,
        isPinned,
        targetPlan: targetPlan && targetPlan !== "ALL" ? targetPlan : null,
        startAt: startAt ? new Date(startAt) : null,
        endAt: endAt ? new Date(endAt) : null,
      },
    })

    return NextResponse.json({ announcement })
  } catch (error) {
    console.error("更新公告失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}

// DELETE - 删除公告
export async function DELETE(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const id = searchParams.get("id")

  if (!id) {
    return NextResponse.json({ error: "缺少公告 ID" }, { status: 400 })
  }

  try {
    await prisma.announcement.delete({
      where: { id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("删除公告失败:", error)
    return NextResponse.json({ error: "删除失败" }, { status: 500 })
  }
}
