import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"
import { SubscriptionPlan } from "@prisma/client"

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

// 生成激活码
function generateCode(plan: SubscriptionPlan): string {
  const prefix = plan === "PRO" ? "PRO" : plan === "TEAM" ? "TEAM" : "CODE"
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 排除容易混淆的字符
  const segments: string[] = []
  for (let i = 0; i < 3; i++) {
    let segment = ""
    for (let j = 0; j < 4; j++) {
      segment += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    segments.push(segment)
  }
  return `${prefix}-${segments.join("-")}`
}

// GET - 获取激活码列表
export async function GET(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const plan = searchParams.get("plan") as SubscriptionPlan | null
    const unused = searchParams.get("unused") === "true"

    const where: Record<string, unknown> = {}
    if (plan) {
      where.plan = plan
    }
    if (unused) {
      where.usedCount = 0
    }

    const codes = await prisma.activationCode.findMany({
      where,
      include: {
        usages: {
          select: {
            id: true,
            userId: true,
            workspaceId: true,
            activatedAt: true,
            planBefore: true,
            planAfter: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    })

    return NextResponse.json(codes)
  } catch (error) {
    console.error("获取激活码列表失败:", error)
    return NextResponse.json({ error: "获取失败" }, { status: 500 })
  }
}

// POST - 生成激活码
export async function POST(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const {
      plan,
      duration = 365, // 默认 1 年
      maxUses = 1,
      count = 1, // 生成数量
      note,
      expiresAt, // 激活码过期时间
    } = body

    if (!plan || !["PRO", "TEAM", "CUSTOM"].includes(plan)) {
      return NextResponse.json({ error: "无效的计划类型" }, { status: 400 })
    }

    if (count > 100) {
      return NextResponse.json(
        { error: "单次最多生成 100 个激活码" },
        { status: 400 }
      )
    }

    const codes: string[] = []
    const createdCodes = []

    for (let i = 0; i < count; i++) {
      let code: string
      let attempts = 0
      // 确保生成唯一的激活码
      do {
        code = generateCode(plan as SubscriptionPlan)
        attempts++
      } while (codes.includes(code) && attempts < 10)

      codes.push(code)

      const created = await prisma.activationCode.create({
        data: {
          code,
          plan: plan as SubscriptionPlan,
          duration,
          maxUses,
          note,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
          createdById: adminId,
        },
      })
      createdCodes.push(created)
    }

    return NextResponse.json({
      success: true,
      count: createdCodes.length,
      codes: createdCodes,
    })
  } catch (error) {
    console.error("生成激活码失败:", error)
    return NextResponse.json({ error: "生成失败" }, { status: 500 })
  }
}

// DELETE - 删除激活码
export async function DELETE(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ error: "缺少激活码 ID" }, { status: 400 })
    }

    await prisma.activationCode.delete({
      where: { id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("删除激活码失败:", error)
    return NextResponse.json({ error: "删除失败" }, { status: 500 })
  }
}
