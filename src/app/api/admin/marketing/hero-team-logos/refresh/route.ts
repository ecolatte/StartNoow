import { NextRequest, NextResponse } from "next/server"

import { getAdminSession } from "@/lib/admin/auth"
import { refreshHeroTeamLogoSnapshot } from "@/lib/marketing/hero-team-logos"
import { prisma } from "@/lib/prisma"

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

function parseDryRun(searchParams: URLSearchParams): boolean {
  const raw = searchParams.get("dryRun")
  if (!raw) return false
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase())
}

export async function POST(request: NextRequest) {
  const admin = await checkAdmin()
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const dryRun = parseDryRun(searchParams)

  try {
    const snapshot = await refreshHeroTeamLogoSnapshot({ persist: !dryRun })
    return NextResponse.json({
      success: true,
      dryRun,
      snapshot,
      persisted: !dryRun,
    })
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "刷新失败",
      },
      { status: 500 }
    )
  }
}

