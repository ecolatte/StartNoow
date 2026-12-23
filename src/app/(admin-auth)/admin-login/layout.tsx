import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "管理员登录",
  description: "系统管理后台登录",
}

export default function AdminAuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
