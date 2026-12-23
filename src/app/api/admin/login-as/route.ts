import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

// POST - 设置模拟用户（不替换 session，只设置一个独立的 cookie）
export async function POST(request: NextRequest) {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ error: "未授权" }, { status: 401 })
  }

  // 检查管理员状态
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") {
    return NextResponse.json({ error: "无权限" }, { status: 403 })
  }

  const { targetUserId } = await request.json()

  if (!targetUserId) {
    return NextResponse.json({ error: "缺少 targetUserId" }, { status: 400 })
  }

  // 获取目标用户
  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, name: true, email: true, plan: true },
  })

  if (!targetUser) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 })
  }

  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      adminId: session.id,
      action: "LOGIN_AS",
      targetType: "USER",
      targetId: targetUserId,
      details: {
        targetUserEmail: targetUser.email,
        targetUserName: targetUser.name,
      } as object,
      ipAddress:
        request.headers.get("x-forwarded-for") ||
        request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
    },
  })

  // 设置模拟用户 cookie（不替换 session，管理员身份保持不变）
  const cookieStore = await cookies()
  cookieStore.set("impersonate-user-id", targetUserId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 4, // 4 小时
  })

  return NextResponse.json({
    success: true,
    targetUser,
  })
}

// DELETE - 退出模拟模式
export async function DELETE() {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const cookieStore = await cookies()
  cookieStore.delete("impersonate-user-id")

  return NextResponse.json({ success: true })
}

// GET - 获取当前模拟状态
export async function GET() {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ impersonating: false })
  }

  // 检查管理员状态
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") {
    return NextResponse.json({ impersonating: false })
  }

  const cookieStore = await cookies()
  const impersonateUserId = cookieStore.get("impersonate-user-id")?.value

  if (!impersonateUserId) {
    return NextResponse.json({ impersonating: false })
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: impersonateUserId },
    select: { id: true, name: true, email: true, plan: true },
  })

  if (!targetUser) {
    // 清除无效的 cookie
    cookieStore.delete("impersonate-user-id")
    return NextResponse.json({ impersonating: false })
  }

  return NextResponse.json({
    impersonating: true,
    targetUser,
  })
}
