import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

export async function POST(request: NextRequest) {
  const session = await getAdminSession()

  if (!session?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // 检查是否是管理员
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin || admin.status === "BANNED") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { workspaceId, action, data } = await request.json()

  if (!workspaceId || !action) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
  }

  // 获取目标工作区
  const targetWorkspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true, plan: true, wsStatus: true },
  })

  if (!targetWorkspace) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 })
  }

  let auditAction = ""
  let updateData: Record<string, unknown> = {}
  const details: Record<string, unknown> = {
    workspaceId,
    workspaceName: targetWorkspace.name,
  }

  switch (action) {
    case "updatePlan":
      if (!data?.plan) {
        return NextResponse.json({ error: "Missing plan" }, { status: 400 })
      }
      auditAction = "UPDATE_WORKSPACE_PLAN"
      updateData = {
        plan: data.plan,
        planExpiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      }
      details.previousPlan = targetWorkspace.plan
      details.newPlan = data.plan
      details.expiresAt = data.expiresAt
      break

    default:
      return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  }

  // 更新工作区
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: updateData,
  })

  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      adminId: session.id,
      action: auditAction,
      targetType: "WORKSPACE",
      targetId: workspaceId,
      details: details as object,
      ipAddress: request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
    },
  })

  return NextResponse.json({ success: true })
}
