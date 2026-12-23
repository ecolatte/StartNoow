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

// 默认特殊规则配置
const DEFAULT_RULES = [
  // 任务规则
  { resource: "TASK", ruleName: "creator_can_read", enabled: true, description: "任务创建者可查看" },
  { resource: "TASK", ruleName: "creator_can_update", enabled: true, description: "任务创建者可编辑" },
  { resource: "TASK", ruleName: "creator_can_delete", enabled: true, description: "任务创建者可删除" },
  { resource: "TASK", ruleName: "assignee_can_read", enabled: true, description: "被指派人可查看" },
  { resource: "TASK", ruleName: "assignee_can_update", enabled: true, description: "被指派人可编辑" },
  { resource: "TASK", ruleName: "assignee_can_delete", enabled: true, description: "被指派人可删除" },
  // 文档规则
  { resource: "DOCUMENT", ruleName: "creator_can_read", enabled: true, description: "文档创建者可查看" },
  { resource: "DOCUMENT", ruleName: "creator_can_update", enabled: true, description: "文档创建者可编辑" },
  { resource: "DOCUMENT", ruleName: "creator_can_delete", enabled: true, description: "文档创建者可删除" },
] as const

// GET - 获取所有特殊规则配置
export async function GET() {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const rules = await prisma.permissionRule.findMany({
      orderBy: [{ resource: "asc" }, { ruleName: "asc" }],
    })

    return NextResponse.json({ rules })
  } catch (error) {
    console.error("获取权限规则失败:", error)
    return NextResponse.json({ error: "获取失败" }, { status: 500 })
  }
}

// POST - 更新单个特殊规则
export async function POST(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { resource, ruleName, enabled } = body

    if (!resource || !ruleName || enabled === undefined) {
      return NextResponse.json({ error: "缺少必要参数" }, { status: 400 })
    }

    const rule = await prisma.permissionRule.upsert({
      where: {
        resource_ruleName: { resource, ruleName },
      },
      update: { enabled },
      create: {
        resource,
        ruleName,
        enabled,
        description: DEFAULT_RULES.find(r => r.resource === resource && r.ruleName === ruleName)?.description,
      },
    })

    // 清除权限缓存
    clearPermissionCache()

    return NextResponse.json({ rule })
  } catch (error) {
    console.error("更新权限规则失败:", error)
    return NextResponse.json({ error: "更新失败" }, { status: 500 })
  }
}

// PUT - 初始化默认规则
export async function PUT() {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    let created = 0
    let updated = 0

    for (const rule of DEFAULT_RULES) {
      const result = await prisma.permissionRule.upsert({
        where: {
          resource_ruleName: { resource: rule.resource, ruleName: rule.ruleName },
        },
        update: { enabled: rule.enabled, description: rule.description },
        create: {
          resource: rule.resource,
          ruleName: rule.ruleName,
          enabled: rule.enabled,
          description: rule.description,
        },
      })

      if (result.createdAt.getTime() === result.updatedAt.getTime()) {
        created++
      } else {
        updated++
      }
    }

    // 清除权限缓存
    clearPermissionCache()

    return NextResponse.json({
      success: true,
      created,
      updated,
      total: DEFAULT_RULES.length,
    })
  } catch (error) {
    console.error("初始化权限规则失败:", error)
    return NextResponse.json({ error: "初始化失败" }, { status: 500 })
  }
}
