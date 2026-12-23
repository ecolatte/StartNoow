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

  const { workspaceId, action } = await request.json()

  if (!workspaceId || !["freeze", "unfreeze"].includes(action)) {
    return NextResponse.json({ error: "Invalid parameters" }, { status: 400 })
  }

  // 获取工作区
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, name: true, wsStatus: true },
  })

  if (!workspace) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 })
  }

  // 更新状态
  const newStatus = action === "freeze" ? "FROZEN" : "ACTIVE"
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      wsStatus: newStatus,
      frozenAt: action === "freeze" ? new Date() : null,
      frozenReason: action === "freeze" ? "管理员冻结" : null,
    },
  })

  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      adminId: session.id,
      action: action === "freeze" ? "FREEZE_WORKSPACE" : "UNFREEZE_WORKSPACE",
      targetType: "WORKSPACE",
      targetId: workspaceId,
      details: {
        workspaceName: workspace.name,
        previousStatus: workspace.wsStatus,
        newStatus,
      } as object,
      ipAddress: request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
    },
  })

  return NextResponse.json({ success: true })
}
