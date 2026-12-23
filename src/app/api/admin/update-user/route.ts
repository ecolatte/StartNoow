import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

export async function POST(request: NextRequest) {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // 检查管理员状态
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { userId, action, data } = await request.json()

  if (!userId || !action) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
  }

  // 获取目标用户
  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      plan: true,
      passwordHash: true,
    },
  })

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 })
  }

  let auditAction = ""
  let details: Record<string, unknown> = {
    targetUserId: userId,
    targetUserEmail: targetUser.email,
    targetUserName: targetUser.name,
  }

  switch (action) {
    case "ban":
      auditAction = "BAN_USER"
      await prisma.user.update({
        where: { id: userId },
        data: {
          status: "BANNED",
          bannedAt: new Date(),
          bannedReason: data?.reason || "管理员封禁",
        },
      })
      details.reason = data?.reason
      break

    case "unban":
      auditAction = "UNBAN_USER"
      await prisma.user.update({
        where: { id: userId },
        data: {
          status: "ACTIVE",
          bannedAt: null,
          bannedReason: null,
        },
      })
      break

    case "updatePlan":
      if (!data?.plan) {
        return NextResponse.json({ error: "Missing plan" }, { status: 400 })
      }
      auditAction = "UPDATE_USER_PLAN"
      await prisma.user.update({
        where: { id: userId },
        data: {
          plan: data.plan,
          planExpiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        },
      })
      details.previousPlan = targetUser.plan
      details.newPlan = data.plan
      details.expiresAt = data.expiresAt
      break

    case "setAdmin":
      // 将普通用户提升为管理员（创建 AdminUser 记录）
      auditAction = "SET_ADMIN"
      // 检查是否已经是管理员
      const existingAdmin = await prisma.adminUser.findUnique({
        where: { email: targetUser.email },
      })
      if (existingAdmin) {
        return NextResponse.json(
          { error: "User is already an admin" },
          { status: 400 }
        )
      }
      if (!targetUser.passwordHash) {
        return NextResponse.json(
          { error: "User has no password set" },
          { status: 400 }
        )
      }
      await prisma.adminUser.create({
        data: {
          email: targetUser.email,
          passwordHash: targetUser.passwordHash,
          name: targetUser.name,
        },
      })
      break

    case "removeAdmin":
      // 移除管理员权限（删除 AdminUser 记录）
      auditAction = "REMOVE_ADMIN"
      const adminToRemove = await prisma.adminUser.findUnique({
        where: { email: targetUser.email },
      })
      if (!adminToRemove) {
        return NextResponse.json(
          { error: "User is not an admin" },
          { status: 400 }
        )
      }
      // 不能移除自己的管理员权限
      if (adminToRemove.id === session.id) {
        return NextResponse.json(
          { error: "Cannot remove your own admin privileges" },
          { status: 400 }
        )
      }
      await prisma.adminUser.delete({
        where: { id: adminToRemove.id },
      })
      break

    default:
      return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  }

  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      adminId: session.id,
      action: auditAction,
      targetType: "USER",
      targetId: userId,
      details: details as object,
      ipAddress:
        request.headers.get("x-forwarded-for") ||
        request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
    },
  })

  return NextResponse.json({ success: true })
}
