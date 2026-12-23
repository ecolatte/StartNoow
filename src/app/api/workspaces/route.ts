import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from "@/lib/current-user"

async function getDefaultWorkspaceTimeZone(userId: string): Promise<string> {
  const profile = await prisma.userAIProfile.findUnique({
    where: { userId },
    select: { timezone: true },
  })

  return profile?.timezone || "UTC"
}

// GET - 获取用户的工作空间列表
export async function GET() {
  try {
    const currentUser = await getCurrentDbUser()
    if (!currentUser) {
      return NextResponse.json({ error: STALE_SESSION_MESSAGE }, { status: 401 })
    }

    const [ownedWorkspaces, memberships] = await Promise.all([
      prisma.workspace.findMany({
        where: { ownerId: currentUser.id },
        select: {
          id: true,
          name: true,
          slug: true,
          plan: true,
          planExpiresAt: true,
        },
      }),
      prisma.workspaceMember.findMany({
        where: { userId: currentUser.id },
        include: {
          workspace: {
            select: {
              id: true,
              name: true,
              slug: true,
              plan: true,
              planExpiresAt: true,
            },
          },
        },
      }),
    ])

    const workspaces = new Map<string, {
      id: string
      name: string
      slug: string | null
      plan: string
      planExpiresAt: Date | null
      role: string
    }>()

    for (const workspace of ownedWorkspaces) {
      workspaces.set(workspace.id, {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        plan: workspace.plan,
        planExpiresAt: workspace.planExpiresAt,
        role: "OWNER",
      })
    }

    for (const membership of memberships) {
      workspaces.set(membership.workspace.id, {
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        plan: membership.workspace.plan,
        planExpiresAt: membership.workspace.planExpiresAt,
        role: membership.role,
      })
    }

    return NextResponse.json({ workspaces: Array.from(workspaces.values()) })
  } catch (error) {
    console.error("获取工作空间失败:", error)
    return NextResponse.json({ error: "获取失败" }, { status: 500 })
  }
}

// POST - 创建新工作空间
export async function POST(request: NextRequest) {
  try {
    const currentUser = await getCurrentDbUser()
    if (!currentUser) {
      return NextResponse.json({ error: STALE_SESSION_MESSAGE }, { status: 401 })
    }

    const body = await request.json()
    const { name } = body

    if (!name || !name.trim()) {
      return NextResponse.json({ error: "请输入团队名称" }, { status: 400 })
    }

    // 生成唯一的 slug
    const baseSlug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
    
    let slug = baseSlug || "team"
    let counter = 1
    
    // 确保 slug 唯一
    while (await prisma.workspace.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`
      counter++
    }

    // 创建工作空间和成员关系
    const timezone = await getDefaultWorkspaceTimeZone(currentUser.id)
    const workspace = await prisma.workspace.create({
      data: {
        name: name.trim(),
        slug,
        timezone,
        ownerId: currentUser.id,
        members: {
          create: {
            userId: currentUser.id,
            role: "OWNER",
          },
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
      },
    })

    return NextResponse.json({
      success: true,
      workspace,
    })
  } catch (error) {
    console.error("创建工作空间失败:", error)
    return NextResponse.json({ error: "创建失败" }, { status: 500 })
  }
}
