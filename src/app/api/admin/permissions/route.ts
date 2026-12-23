import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"
import { clearPermissionCache } from "@/lib/permissions/permission"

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

// GET - 获取所有权限配置
export async function GET() {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const permissions = await prisma.rolePermission.findMany({
    orderBy: [
      { scope: "asc" },
      { resource: "asc" },
      { role: "asc" },
      { action: "asc" },
    ],
  })

  return NextResponse.json({ permissions })
}

// POST - 更新单个权限
export async function POST(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { role, scope, resource, action, allowed } = body

    if (!role || !scope || !resource || !action || allowed === undefined) {
      return NextResponse.json({ error: "缺少必要参数" }, { status: 400 })
    }

    // 使用 upsert 来创建或更新
    const permission = await prisma.rolePermission.upsert({
      where: {
        role_scope_resource_action: {
          role,
          scope,
          resource,
          action,
        },
      },
      update: { allowed },
      create: {
        role,
        scope,
        resource,
        action,
        allowed,
      },
    })

    // 清除权限缓存
    clearPermissionCache()

    return NextResponse.json({ permission })
  } catch (error) {
    console.error("更新权限失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}
