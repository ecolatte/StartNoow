import Link from "next/link"
import { ScrollText, Bell, Settings, Database, Mail, MessageSquare } from "lucide-react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

const systemModules = [
  {
    title: "反馈管理",
    description: "查看用户提交的反馈并跟进处理",
    href: "/admin/system/feedback",
    icon: MessageSquare,
  },
  {
    title: "审计日志",
    description: "查看管理员操作记录",
    href: "/admin/system/audit-logs",
    icon: ScrollText,
  },
  {
    title: "公告管理",
    description: "发布系统公告和维护通知",
    href: "/admin/system/announcements",
    icon: Bell,
  },
  {
    title: "全局配置",
    description: "管理系统全局配置项",
    href: "/admin/system/config",
    icon: Settings,
  },
]

const serviceStatus = [
  {
    name: "数据库",
    status: "正常",
    icon: Database,
    color: "text-green-500",
  },
  {
    name: "邮件服务",
    status: "正常",
    icon: Mail,
    color: "text-green-500",
  },
  {
    name: "短信服务",
    status: "正常",
    icon: MessageSquare,
    color: "text-green-500",
  },
]

export default function SystemPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">系统设置</h2>
        <p className="text-muted-foreground">
          管理系统配置和查看运行状态
        </p>
      </div>

      {/* 功能模块 */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {systemModules.map((module) => {
          const Icon = module.icon
          return (
            <Link key={module.href} href={module.href}>
              <Card className="transition-colors hover:bg-muted/50">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="rounded-lg bg-primary/10 p-2">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-base">{module.title}</CardTitle>
                      <CardDescription>{module.description}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            </Link>
          )
        })}
      </div>

      {/* 服务状态 */}
      <Card>
        <CardHeader>
          <CardTitle>服务状态</CardTitle>
          <CardDescription>
            各项服务的运行状态
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {serviceStatus.map((service) => {
              const Icon = service.icon
              return (
                <div
                  key={service.name}
                  className="flex items-center justify-between rounded-lg border p-4"
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`h-5 w-5 ${service.color}`} />
                    <span className="font-medium">{service.name}</span>
                  </div>
                  <span className={`text-sm font-medium ${service.color}`}>
                    {service.status}
                  </span>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* 环境信息 */}
      <Card>
        <CardHeader>
          <CardTitle>环境信息</CardTitle>
          <CardDescription>
            当前运行环境配置
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Node.js 版本</span>
              <span className="font-mono">{process.version}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">运行环境</span>
              <span className="font-mono">{process.env.NODE_ENV}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">时区</span>
              <span className="font-mono">{Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
