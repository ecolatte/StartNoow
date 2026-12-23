import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"
import { SignJWT } from "jose"
import { cookies } from "next/headers"

const SECRET = new TextEncoder().encode(process.env.AUTH_SECRET)

// POST - 管理员登录
export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json()

    if (!email || !password) {
      return NextResponse.json(
        { error: "请输入邮箱和密码" },
        { status: 400 }
      )
    }

    // 从 AdminUser 表查找管理员
    const admin = await prisma.adminUser.findUnique({
      where: { email },
    })

    if (!admin) {
      return NextResponse.json(
        { error: "管理员账户不存在" },
        { status: 401 }
      )
    }

    if (admin.status === "BANNED") {
      return NextResponse.json(
        { error: "账户已被禁用" },
        { status: 403 }
      )
    }

    // 验证密码
    const isValid = await bcrypt.compare(password, admin.passwordHash)
    if (!isValid) {
      return NextResponse.json(
        { error: "密码错误" },
        { status: 401 }
      )
    }

    // 更新最后登录时间
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    })

    // 创建 JWT token
    const token = await new SignJWT({
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: "ADMIN",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("7d")
      .sign(SECRET)

    // 设置 cookie
    const cookieStore = await cookies()
    cookieStore.set("admin-session-token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 天
    })

    return NextResponse.json({
      success: true,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
      },
    })
  } catch (error) {
    console.error("Admin login error:", error)
    return NextResponse.json(
      { error: "登录失败，请重试" },
      { status: 500 }
    )
  }
}

// DELETE - 管理员登出
export async function DELETE() {
  const cookieStore = await cookies()
  cookieStore.delete("admin-session-token")
  return NextResponse.json({ success: true })
}
