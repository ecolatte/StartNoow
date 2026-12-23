import { NextRequest, NextResponse } from "next/server"
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"

// GET - 搜索用户邮箱（用于自动补全）
export async function GET(request: NextRequest) {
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

  const searchParams = request.nextUrl.searchParams
  const query = searchParams.get("q") || ""
  const limit = Math.min(parseInt(searchParams.get("limit") || "10"), 20)

  if (!query || query.length < 2) {
    return NextResponse.json({ users: [] })
  }

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { email: { contains: query, mode: "insensitive" } },
        { name: { contains: query, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      email: true,
      name: true,
      plan: true,
    },
    take: limit,
    orderBy: { email: "asc" },
  })

  return NextResponse.json({ users })
}
