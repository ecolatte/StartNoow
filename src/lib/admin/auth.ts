import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { jwtVerify } from "jose"

const SECRET = new TextEncoder().encode(process.env.AUTH_SECRET)

interface AdminSession {
  id: string
  email: string
  name: string | null
  role: string
}

/**
 * 验证管理员 JWT token
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get("admin-session-token")?.value

    if (!token) {
      return null
    }

    const { payload } = await jwtVerify(token, SECRET)

    return {
      id: payload.id as string,
      email: payload.email as string,
      name: payload.name as string | null,
      role: payload.role as string,
    }
  } catch {
    return null
  }
}

/**
 * 要求管理员登录
 * 用于服务端组件
 */
export async function requireAdmin() {
  const session = await getAdminSession()

  if (!session?.id) {
    redirect("/admin-login")
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
    },
  })

  if (!admin) {
    // 管理员不存在，返回 404 伪装成页面不存在
    notFound()
  }

  if (admin.status === "BANNED") {
    redirect("/admin-login?error=banned")
  }

  return admin
}

/**
 * API 路由专用的管理员认证
 * 返回管理员信息或 null（用于返回 401/403）
 */
export async function requireAdminApi() {
  const session = await getAdminSession()

  if (!session?.id) {
    return null
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
    },
  })

  if (!admin || admin.status === "BANNED") {
    return null
  }

  return admin
}

/**
 * API 路由认证包装器
 * 自动返回 401 错误响应
 */
export async function withAdminAuth<T>(
  handler: (admin: {
    id: string
    email: string
    name: string | null
    status: string
  }) => Promise<T>
): Promise<T | NextResponse> {
  const admin = await requireAdminApi()

  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  return handler(admin)
}

/**
 * 检查是否是管理员（不强制登录）
 */
export async function isAdmin(): Promise<boolean> {
  const session = await getAdminSession()

  if (!session?.id) {
    return false
  }

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  return !!admin && admin.status !== "BANNED"
}

/**
 * 获取当前管理员信息（不强制登录）
 */
export async function getCurrentAdmin() {
  const session = await getAdminSession()

  if (!session?.id) {
    return null
  }

  return prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      status: true,
    },
  })
}

// 保持向后兼容的别名
export const requireSuperAdmin = requireAdmin
export const isSuperAdmin = async (adminId: string): Promise<boolean> => {
  const admin = await prisma.adminUser.findUnique({
    where: { id: adminId },
    select: { id: true, status: true },
  })
  return !!admin && admin.status !== "BANNED"
}
