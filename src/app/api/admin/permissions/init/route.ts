import { NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"
import { clearPermissionCache } from "@/lib/permissions/permission"
import type { UserRole, PermissionScope, PermissionResource, PermissionAction } from "@prisma/client"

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

// 默认权限配置
interface PermissionConfig {
  role: UserRole
  scope: PermissionScope
  resource: PermissionResource | string

  action: PermissionAction
  allowed: boolean
}

const defaultPermissions: PermissionConfig[] = [
  // ============================================
  // 工作空间级别 (WORKSPACE Scope) 权限
  // ============================================

  // --- OWNER 权限 (工作空间所有者 - 全部权限) ---
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: true },
  // NAVIGATION - 导航功能入口权限
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'UPDATE', allowed: true },

  // --- ADMIN 权限 (管理员 - 常规协作与成员管理，不含客户) ---
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: false },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'UPDATE', allowed: true },

  // --- MEMBER 权限 (普通成员) ---
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: false },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: false },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: false },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: false },
  // NAVIGATION - MEMBER 可以看到导航设置
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'UPDATE', allowed: true },

  // --- EXTERNAL 权限 (外部成员 - 最小权限) ---
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
  // NAVIGATION - EXTERNAL 无法看到导航设置入口
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'READ', allowed: false },
  { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'NAVIGATION', action: 'UPDATE', allowed: false },

  // ============================================
  // 项目级别 (PROJECT Scope) 权限
  // ============================================

  // --- OWNER 权限 (项目所有者 - 全部权限) ---
  { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: true },
  { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: true },

  // --- ADMIN 权限 (项目级别 - 继承管理员协作权限) ---
  { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: false },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: true },
  { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: true },

  // --- MEMBER 权限 (项目成员) ---
  { role: 'MEMBER', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
  // MEMBER 可以编辑项目内的任务（包括指派给其他成员）
  { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
  { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: false },

  // --- EXTERNAL 权限 (外部成员) ---
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
  // EXTERNAL 只能通过 assigneeId 编辑被指派的任务
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
  { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: false },
]

// POST - 初始化默认权限
export async function POST() {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    let created = 0
    let updated = 0

    for (const perm of defaultPermissions) {
      const result = await prisma.rolePermission.upsert({
        where: {
          role_scope_resource_action: {
            role: perm.role,
            scope: perm.scope,
            resource: perm.resource as PermissionResource,
            action: perm.action,
          },
        },
        update: { allowed: perm.allowed },
        create: {
          role: perm.role,
          scope: perm.scope,
          resource: perm.resource as PermissionResource,
          action: perm.action,
          allowed: perm.allowed,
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
      total: defaultPermissions.length,
    })
  } catch (error) {
    console.error("初始化权限失败:", error)
    return NextResponse.json({ error: "初始化失败" }, { status: 500 })
  }
}
