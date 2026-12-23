"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Building2,
  Users,
  Bot,
  CreditCard,
  Settings,
  Shield,
  Key,
  Brain,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Logo } from "@/components/common/logo"

const navItems = [
  {
    title: "仪表盘",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    title: "团队管理",
    href: "/admin/tenants",
    icon: Building2,
  },
  {
    title: "用户管理",
    href: "/admin/users",
    icon: Users,
  },
  {
    title: "AI 运维",
    href: "/admin/ai-ops",
    icon: Bot,
    children: [
      { title: "消耗监控", href: "/admin/ai-ops" },
      { title: "模型配置", href: "/admin/ai-ops/models" },
      { title: "Prompt 管理", href: "/admin/ai-ops/prompts" },
    ],
  },
  {
    title: "AI 智能分析",
    href: "/admin/ai-intelligence",
    icon: Brain,
    children: [
      { title: "概览", href: "/admin/ai-intelligence" },
      { title: "用户画像", href: "/admin/ai-intelligence/profiles" },
      { title: "行为追踪", href: "/admin/ai-intelligence/behaviors" },
      { title: "权重学习", href: "/admin/ai-intelligence/weights" },
    ],
  },
  {
    title: "激活码管理",
    href: "/admin/activation-codes",
    icon: Key,
  },
  {
    title: "订阅与账单",
    href: "/admin/billing/plans",
    icon: CreditCard,
    children: [
      { title: "套餐配置", href: "/admin/billing/plans" },
      { title: "订单列表", href: "/admin/billing/orders" },
      { title: "手动补单", href: "/admin/billing/manual" },
    ],
  },
  {
    title: "系统设置",
    href: "/admin/system",
    icon: Settings,
    children: [
      { title: "系统概览", href: "/admin/system" },
      { title: "全局配置", href: "/admin/system/config" },
      { title: "权限配置", href: "/admin/system/permissions" },
      { title: "反馈管理", href: "/admin/system/feedback" },
      { title: "公告管理", href: "/admin/system/announcements" },
      { title: "审计日志", href: "/admin/system/audit-logs" },
    ],
  },
]

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <aside className="flex h-full w-64 flex-col border-r bg-muted/30">
      {/* Logo */}
      <div className="flex h-14 items-center border-b px-4">
        <Link href="/admin" className="flex items-center gap-2">
          <Logo className="h-6 w-6" />
          <span className="font-semibold">管理后台</span>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-4">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const isActive = item.children
              ? item.children.some((child) => pathname === child.href)
              : pathname === item.href
            const Icon = item.icon

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.title}
                </Link>

                {/* 子菜单 */}
                {item.children && isActive && (
                  <ul className="ml-7 mt-1 space-y-1">
                    {item.children.map((child) => (
                      <li key={child.href}>
                        <Link
                          href={child.href}
                          className={cn(
                            "block rounded-md px-3 py-1.5 text-sm transition-colors",
                            pathname === child.href
                              ? "text-primary font-medium"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {child.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t p-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Shield className="h-3 w-3" />
          <span>超级管理员模式</span>
        </div>
      </div>
    </aside>
  )
}
