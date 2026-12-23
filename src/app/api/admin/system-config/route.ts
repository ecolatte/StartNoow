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

// GET - 获取配置列表
export async function GET(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const category = searchParams.get("category")

  const where: Record<string, unknown> = {}
  if (category && category !== "all") {
    where.category = category
  }

  const configs = await prisma.systemConfig.findMany({
    where,
    orderBy: [{ category: "asc" }, { key: "asc" }],
  })

  return NextResponse.json({ configs })
}

// POST - 创建或更新配置
export async function POST(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { key, value, description, category, isPublic } = body

    if (!key || value === undefined) {
      return NextResponse.json(
        { error: "配置键和值不能为空" },
        { status: 400 }
      )
    }

    // 使用 upsert 来创建或更新
    const config = await prisma.systemConfig.upsert({
      where: { key },
      update: {
        value: typeof value === "string" ? value : JSON.stringify(value),
        description,
        category: category || "general",
        isPublic: isPublic ?? false,
      },
      create: {
        key,
        value: typeof value === "string" ? value : JSON.stringify(value),
        description,
        category: category || "general",
        isPublic: isPublic ?? false,
      },
    })

    return NextResponse.json({ config })
  } catch (error) {
    console.error("保存配置失败:", error)
    return NextResponse.json({ error: "保存失败" }, { status: 500 })
  }
}

// DELETE - 删除配置
export async function DELETE(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const key = searchParams.get("key")

  if (!key) {
    return NextResponse.json({ error: "缺少配置键" }, { status: 400 })
  }

  try {
    await prisma.systemConfig.delete({
      where: { key },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("删除配置失败:", error)
    return NextResponse.json({ error: "删除失败" }, { status: 500 })
  }
}
