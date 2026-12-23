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

// GET - 获取所有模型
export async function GET() {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const models = await prisma.aiModel.findMany({
      orderBy: [{ group: "asc" }, { priority: "desc" }, { name: "asc" }],
    })

    return NextResponse.json(models)
  } catch (error) {
    console.error("获取模型列表失败:", error)
    return NextResponse.json({ error: "获取失败" }, { status: 500 })
  }
}

// POST - 创建新模型
export async function POST(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const {
      name,
      modelId,
      provider,
      group,
      enabled,
      inputPrice,
      outputPrice,
      maxTokens,
      description,
      priority,
    } = body

    if (!name || !modelId || !provider) {
      return NextResponse.json({ error: "缺少必填字段" }, { status: 400 })
    }

    const model = await prisma.aiModel.create({
      data: {
        name,
        modelId,
        provider,
        group: group || "INTERNATIONAL",
        enabled: enabled ?? true,
        inputPrice: inputPrice || 0,
        outputPrice: outputPrice || 0,
        maxTokens: maxTokens || 128000,
        description,
        priority: priority || 0,
      },
    })

    return NextResponse.json(model)
  } catch (error) {
    console.error("创建模型失败:", error)
    return NextResponse.json({ error: "创建失败" }, { status: 500 })
  }
}

// PUT - 更新模型
export async function PUT(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const { id, ...data } = body

    if (!id) {
      return NextResponse.json({ error: "缺少模型 ID" }, { status: 400 })
    }

    const model = await prisma.aiModel.update({
      where: { id },
      data,
    })

    return NextResponse.json(model)
  } catch (error) {
    console.error("更新模型失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}

// DELETE - 删除模型
export async function DELETE(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ error: "缺少模型 ID" }, { status: 400 })
    }

    await prisma.aiModel.delete({
      where: { id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("删除模型失败:", error)
    return NextResponse.json({ error: "删除失败" }, { status: 500 })
  }
}
