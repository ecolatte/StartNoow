import { NextRequest, NextResponse } from "next/server"
export const dynamic = "force-dynamic"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"
import { sendActivationCodeEmail } from "@/lib/email"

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
  if (!admin || admin.status === "BANNED") return null
  return admin.id
}

// POST - 发送激活码邮件
export async function POST(request: NextRequest) {
  try {
    const adminId = await checkAdmin()
    if (!adminId) {
      return NextResponse.json({ error: "无权限" }, { status: 403 })
    }

    const body = await request.json()
    const { codeId, email } = body

    if (!codeId || !email) {
      return NextResponse.json({ error: "缺少激活码 ID 或邮箱地址" }, { status: 400 })
    }

    // 验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 })
    }

    // 获取激活码信息
    const activationCode = await prisma.activationCode.findUnique({
      where: { id: codeId },
    })

    if (!activationCode) {
      return NextResponse.json({ error: "激活码不存在" }, { status: 404 })
    }

    if (activationCode.usedCount >= activationCode.maxUses) {
      return NextResponse.json({ error: "该激活码已被使用完" }, { status: 400 })
    }

    // 发送激活码邮件(使用模板)
    const result = await sendActivationCodeEmail(email, activationCode.code)

    if (!result.success) {
      return NextResponse.json({ error: result.message }, { status: 500 })
    }

    // 更新激活码备注（记录发送历史）
    const newNote = activationCode.note
      ? `${activationCode.note}\n已发送至: ${email} (${new Date().toLocaleString("zh-CN")})`
      : `已发送至: ${email} (${new Date().toLocaleString("zh-CN")})`

    await prisma.activationCode.update({
      where: { id: codeId },
      data: { note: newNote },
    })

    return NextResponse.json({
      success: true,
      message: `激活码已发送至 ${email}`,
    })
  } catch (error) {
    console.error("发送激活码邮件失败:", error)
    return NextResponse.json({ error: "发送失败" }, { status: 500 })
  }
}
