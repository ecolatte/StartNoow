import { redirect, notFound } from "next/navigation"

export const dynamic = 'force-dynamic'
import { getAdminSession } from "@/lib/admin/auth"
import { prisma } from "@/lib/prisma"
import { AdminSidebar, AdminHeader } from "@/components/admin"
import { getConfig } from "@/lib/config"
import type { Metadata } from "next"

export async function generateMetadata(): Promise<Metadata> {
  const siteName = await getConfig("general.site_name", "StartNoow")
  return {
    title: {
      default: `管理后台 - ${siteName} - The Intelligent OS for Business`,
      template: `%s - ${siteName}`,
    },
    description:
      "An Agentic AI team hub that combines Projects and Docs. The IDE for your team.",
  }
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getAdminSession()

  // 权限校验：只有管理员可以访问
  // 未登录管理员重定向到管理员登录页面
  if (!session?.id) {
    redirect("/admin-login")
  }

  // 检查 AdminUser 表
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { id: true, status: true },
  })

  if (!admin) {
    notFound() // 返回 404 伪装成页面不存在
  }

  if (admin.status === "BANNED") {
    redirect("/admin-login?error=banned")
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AdminSidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <AdminHeader />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  )
}
