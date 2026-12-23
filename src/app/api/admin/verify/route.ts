import { NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

// GET - 验证当前用户是否是管理员
export async function GET() {
  try {
    const session = await getAdminSession()

    if (!session?.id) {
      return NextResponse.json({ isAdmin: false })
    }

    const admin = await prisma.adminUser.findUnique({
      where: { id: session.id },
      select: { id: true, email: true, name: true, status: true },
    })

    if (!admin) {
      return NextResponse.json({ isAdmin: false })
    }

    if (admin.status === "BANNED") {
      return NextResponse.json({ isAdmin: false, banned: true })
    }

    return NextResponse.json({
      isAdmin: true,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
      },
    })
  } catch (error) {
    console.error("Admin verify error:", error)
    return NextResponse.json(
      { isAdmin: false, error: "验证失败" },
      { status: 500 }
    )
  }
}
