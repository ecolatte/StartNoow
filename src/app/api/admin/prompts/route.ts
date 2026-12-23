import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

// 检查管理员权限
async function checkAdmin() {
  const session = await getAdminSession()
  if (!session?.id) {
    return null
  }
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })
  return admin && admin.status !== "BANNED" ? admin.id : null
}

// GET - 获取所有 Prompt
export async function GET() {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const prompts = await prisma.promptTemplate.findMany({
      orderBy: [{ category: "asc" }, { name: "asc" }],
    })

    return NextResponse.json(prompts)
  } catch (error) {
    console.error("获取 Prompt 列表失败:", error)
    return NextResponse.json({ error: "获取失败" }, { status: 500 })
  }
}

// POST - 创建新 Prompt
export async function POST(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const { name, displayName, category, systemPrompt, description } = body

    if (!name || !systemPrompt) {
      return NextResponse.json({ error: "缺少必填字段" }, { status: 400 })
    }

    const prompt = await prisma.promptTemplate.create({
      data: {
        name,
        displayName,
        category: category || "通用",
        systemPrompt,
        description,
        version: 1,
        isActive: true,
      },
    })

    return NextResponse.json(prompt)
  } catch (error) {
    console.error("创建 Prompt 失败:", error)
    return NextResponse.json({ error: "创建失败" }, { status: 500 })
  }
}

// PUT - 更新 Prompt
export async function PUT(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const { id, ...data } = body

    if (!id) {
      return NextResponse.json({ error: "缺少 Prompt ID" }, { status: 400 })
    }

    // 更新时自动增加版本号
    const existing = await prisma.promptTemplate.findUnique({
      where: { id },
      select: { version: true },
    })

    const prompt = await prisma.promptTemplate.update({
      where: { id },
      data: {
        ...data,
        version: (existing?.version || 0) + 1,
      },
    })

    return NextResponse.json(prompt)
  } catch (error) {
    console.error("更新 Prompt 失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}

// DELETE - 删除 Prompt
export async function DELETE(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ error: "缺少 Prompt ID" }, { status: 400 })
    }

    await prisma.promptTemplate.delete({
      where: { id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("删除 Prompt 失败:", error)
    return NextResponse.json({ error: "删除失败" }, { status: 500 })
  }
}
