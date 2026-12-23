import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { isFeedbackCategory } from "@/lib/feedback"

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json({ error: "请先登录后再提交反馈" }, { status: 401 })
    }

    const body = await request.json()
    const content = typeof body?.content === "string" ? body.content.trim() : ""
    const categoryInput = typeof body?.category === "string" ? body.category : "GENERAL"
    const category = isFeedbackCategory(categoryInput) ? categoryInput : "GENERAL"
    const contactEmailInput =
      typeof body?.contactEmail === "string" ? body.contactEmail.trim() : ""
    const workspaceIdInput =
      typeof body?.workspaceId === "string" ? body.workspaceId.trim() : ""

    if (content.length < 10) {
      return NextResponse.json({ error: "反馈内容至少需要 10 个字符" }, { status: 400 })
    }

    if (content.length > 2000) {
      return NextResponse.json({ error: "反馈内容不能超过 2000 个字符" }, { status: 400 })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: "用户不存在" }, { status: 404 })
    }

    let workspaceId: string | null = null
    let workspaceNameSnapshot: string | null = null

    if (workspaceIdInput) {
      const membership = await prisma.workspaceMember.findUnique({
        where: {
          userId_workspaceId: {
            userId,
            workspaceId: workspaceIdInput,
          },
        },
        select: {
          workspace: {
            select: {
              id: true,
              name: true,
              displayName: true,
            },
          },
        },
      })

      if (!membership?.workspace) {
        return NextResponse.json({ error: "无权关联该团队" }, { status: 403 })
      }

      workspaceId = membership.workspace.id
      workspaceNameSnapshot =
        membership.workspace.displayName || membership.workspace.name
    }

    const feedback = await prisma.userFeedback.create({
      data: {
        userId,
        workspaceId,
        category,
        content,
        contactEmail: contactEmailInput || user.email,
        source: "HELP_PAGE",
        userNameSnapshot: user.name,
        userEmailSnapshot: user.email,
        workspaceNameSnapshot,
      },
      select: {
        id: true,
        createdAt: true,
      },
    })

    return NextResponse.json({ feedback })
  } catch (error) {
    console.error("提交反馈失败:", error)
    return NextResponse.json({ error: "提交失败，请稍后重试" }, { status: 500 })
  }
}
