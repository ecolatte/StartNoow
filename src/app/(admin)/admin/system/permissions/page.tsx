"use client"

import React, { useState, useEffect } from "react"
import Link from "next/link"
import { ArrowLeft, Shield, Check, X, Info, Loader2, RefreshCw, Settings2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { toast } from "sonner"

// 工作空间角色
const WORKSPACE_ROLES = [
  { value: "OWNER", label: "所有者", color: "bg-purple-500" },
  { value: "ADMIN", label: "管理员", color: "bg-blue-500" },
  { value: "MEMBER", label: "成员", color: "bg-green-500" },
  { value: "EXTERNAL", label: "外部成员", color: "bg-orange-500" },
]

// 项目角色
const PROJECT_ROLES = [
  { value: "OWNER", label: "所有者", color: "bg-purple-500" },
  { value: "ADMIN", label: "管理员", color: "bg-blue-500" },
  { value: "MEMBER", label: "成员", color: "bg-green-500" },
  { value: "EXTERNAL", label: "外部成员", color: "bg-orange-500" },
]

// 操作类型
const ACTIONS = ["CREATE", "READ", "UPDATE", "DELETE", "MANAGE"] as const

// 资源类型映射
const RESOURCE_LABELS: Record<string, string> = {
  WORKSPACE: "团队",
  PROJECT: "项目",
  TASK: "任务",
  TASK_COMMENT: "任务评论",
  DOCUMENT: "文档",
  MEMBER: "成员",
  UPDATE: "项目更新",
  UPDATE_COMMENT: "项目更新评论",
  SETTINGS: "设置",
  CLIENT: "客户",
}

const ACTION_LABELS: Record<string, string> = {
  CREATE: "创建",
  READ: "查看",
  UPDATE: "编辑",
  DELETE: "删除",
  MANAGE: "管理",
}

// 特殊规则定义
const SPECIAL_RULES = [
  { resource: "TASK", ruleName: "creator_can_read", label: "任务创建者可查看", description: "任务创建者自动拥有查看权限" },
  { resource: "TASK", ruleName: "creator_can_update", label: "任务创建者可编辑", description: "任务创建者自动拥有编辑权限" },
  { resource: "TASK", ruleName: "creator_can_delete", label: "任务创建者可删除", description: "任务创建者自动拥有删除权限" },
  { resource: "TASK", ruleName: "assignee_can_read", label: "被指派人可查看", description: "任务被指派人自动拥有查看权限" },
  { resource: "TASK", ruleName: "assignee_can_update", label: "被指派人可编辑", description: "任务被指派人自动拥有编辑权限" },
  { resource: "TASK", ruleName: "assignee_can_delete", label: "被指派人可删除", description: "任务被指派人自动拥有删除权限" },
  { resource: "DOCUMENT", ruleName: "creator_can_read", label: "文档创建者可查看", description: "文档创建者自动拥有查看权限" },
  { resource: "DOCUMENT", ruleName: "creator_can_update", label: "文档创建者可编辑", description: "文档创建者自动拥有编辑权限" },
  { resource: "DOCUMENT", ruleName: "creator_can_delete", label: "文档创建者可删除", description: "文档创建者自动拥有删除权限" },
]

interface Permission {
  id: string
  role: string
  scope: string
  resource: string
  action: string
  allowed: boolean
}

interface PermissionRule {
  id: string
  resource: string
  ruleName: string
  enabled: boolean
  description?: string
}

export default function PermissionsPage() {
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [rules, setRules] = useState<PermissionRule[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState("workspace")

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    setLoading(true)
    try {
      const [permRes, ruleRes] = await Promise.all([
        fetch("/api/admin/permissions"),
        fetch("/api/admin/permission-rules"),
      ])

      if (permRes.ok) {
        const data = await permRes.json()
        setPermissions(data.permissions || [])
      }

      if (ruleRes.ok) {
        const data = await ruleRes.json()
        setRules(data.rules || [])
      }
    } catch {
      toast.error("加载权限配置失败")
    } finally {
      setLoading(false)
    }
  }

  const getPermission = (role: string, scope: string, resource: string, action: string) => {
    return permissions.find(
      (p) => p.role === role && p.scope === scope && p.resource === resource && p.action === action
    )
  }

  const getRuleEnabled = (resource: string, ruleName: string) => {
    const rule = rules.find((r) => r.resource === resource && r.ruleName === ruleName)
    return rule?.enabled ?? true // 默认启用
  }

  const handlePermissionToggle = async (
    role: string,
    scope: string,
    resource: string,
    action: string,
    allowed: boolean
  ) => {
    // 乐观更新
    setPermissions((prev) => {
      const existing = prev.find(
        (p) => p.role === role && p.scope === scope && p.resource === resource && p.action === action
      )
      if (existing) {
        return prev.map((p) => (p.id === existing.id ? { ...p, allowed } : p))
      }
      return [...prev, { id: `temp-${Date.now()}`, role, scope, resource, action, allowed }]
    })

    try {
      const res = await fetch("/api/admin/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, scope, resource, action, allowed }),
      })

      if (!res.ok) {
        toast.error("更新权限失败")
        fetchData()
      }
    } catch {
      toast.error("更新权限失败")
      fetchData()
    }
  }

  const handleRuleToggle = async (resource: string, ruleName: string, enabled: boolean) => {
    // 乐观更新
    setRules((prev) => {
      const existing = prev.find((r) => r.resource === resource && r.ruleName === ruleName)
      if (existing) {
        return prev.map((r) =>
          r.resource === resource && r.ruleName === ruleName ? { ...r, enabled } : r
        )
      }
      return [...prev, { id: `temp-${Date.now()}`, resource, ruleName, enabled }]
    })

    try {
      const res = await fetch("/api/admin/permission-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource, ruleName, enabled }),
      })

      if (!res.ok) {
        toast.error("更新规则失败")
        fetchData()
      }
    } catch {
      toast.error("更新规则失败")
      fetchData()
    }
  }

  const initDefaultPermissions = async () => {
    if (!confirm("确定要初始化默认权限配置吗？这将重置所有权限为默认值。")) return

    setSaving(true)
    try {
      const [permRes, ruleRes] = await Promise.all([
        fetch("/api/admin/permissions/init", { method: "POST" }),
        fetch("/api/admin/permission-rules", { method: "PUT" }),
      ])

      if (permRes.ok && ruleRes.ok) {
        toast.success("权限配置已初始化")
        fetchData()
      } else {
        toast.error("初始化失败")
      }
    } catch {
      toast.error("初始化失败")
    } finally {
      setSaving(false)
    }
  }

  // 渲染角色权限矩阵
  const renderRolePermissionMatrix = (
    scope: "WORKSPACE" | "PROJECT",
    resources: string[],
    roles: typeof WORKSPACE_ROLES
  ) => {
    return (
      <div className="border rounded-md overflow-hidden bg-background">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border/50">
              <TableHead className="w-[200px] pl-4 h-10">角色</TableHead>
              {ACTIONS.map((action) => (
                <TableHead key={action} className="text-center w-[80px] h-10">
                  {ACTION_LABELS[action]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {resources.map((resource) => (
              <React.Fragment key={resource}>
                {/* 资源分组标题 */}
                <TableRow className="bg-muted/30 hover:bg-muted/30 border-b border-border/50">
                  <TableCell colSpan={ACTIONS.length + 1} className="py-2 pl-4">
                    <div className="flex items-center gap-2 font-medium text-xs text-muted-foreground uppercase tracking-wider">
                      {scope === "WORKSPACE" ? <Shield className="w-3 h-3" /> : <Settings2 className="w-3 h-3" />}
                      {RESOURCE_LABELS[resource] || resource}
                    </div>
                  </TableCell>
                </TableRow>

                {/* 角色权限行 */}
                {roles.map((role) => (
                  <TableRow key={`${resource}-${role.value}`} className="hover:bg-muted/50 border-b border-border/50 last:border-0 data-[state=selected]:bg-muted">
                    <TableCell className="py-2 pl-12">
                      <div className="flex items-center gap-2">
                        <div className={`w-1.5 h-1.5 rounded-full ${role.color}`} />
                        <span className="text-sm font-medium text-foreground">{role.label}</span>
                      </div>
                    </TableCell>
                    {ACTIONS.map((action) => {
                      const perm = getPermission(role.value, scope, resource, action)
                      const allowed = perm?.allowed ?? false
                      return (
                        <TableCell key={action} className="text-center py-2">
                          <Switch
                            checked={allowed}
                            onCheckedChange={(checked) =>
                              handlePermissionToggle(role.value, scope, resource, action, checked)
                            }
                            className="scale-75 data-[state=checked]:bg-primary align-middle"
                          />
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
              </React.Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  // 渲染特殊规则配置
  const renderSpecialRules = () => {
    const taskRules = SPECIAL_RULES.filter((r) => r.resource === "TASK")
    const docRules = SPECIAL_RULES.filter((r) => r.resource === "DOCUMENT")

    return (
      <div className="border rounded-md overflow-hidden bg-background">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border/50">
              <TableHead className="w-[300px] pl-4 h-10">规则名称</TableHead>
              <TableHead className="pl-4 h-10">描述</TableHead>
              <TableHead className="w-[100px] text-center h-10">状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* 任务规则分组 */}
            <TableRow className="bg-muted/30 hover:bg-muted/30 border-b border-border/50">
              <TableCell colSpan={3} className="py-2 pl-4">
                <div className="flex items-center gap-2 font-medium text-xs text-muted-foreground uppercase tracking-wider">
                  <Settings2 className="w-3 h-3" />
                  任务特殊规则
                </div>
              </TableCell>
            </TableRow>
            {taskRules.map((rule) => (
              <TableRow key={rule.ruleName} className="hover:bg-muted/50 border-b border-border/50">
                <TableCell className="py-2 pl-12">
                  <span className="text-sm font-medium">{rule.label}</span>
                </TableCell>
                <TableCell className="py-2 pl-4 text-muted-foreground text-sm">
                  {rule.description}
                </TableCell>
                <TableCell className="py-2 text-center">
                  <Switch
                    checked={getRuleEnabled(rule.resource, rule.ruleName)}
                    onCheckedChange={(checked) =>
                      handleRuleToggle(rule.resource, rule.ruleName, checked)
                    }
                    className="scale-75"
                  />
                </TableCell>
              </TableRow>
            ))}

            {/* 文档规则分组 */}
            <TableRow className="bg-muted/30 hover:bg-muted/30 border-b border-border/50">
              <TableCell colSpan={3} className="py-2 pl-4">
                <div className="flex items-center gap-2 font-medium text-xs text-muted-foreground uppercase tracking-wider">
                  <Settings2 className="w-3 h-3" />
                  文档特殊规则
                </div>
              </TableCell>
            </TableRow>
            {docRules.map((rule) => (
              <TableRow key={rule.ruleName} className="hover:bg-muted/50 border-b border-border/50 last:border-0">
                <TableCell className="py-2 pl-12">
                  <span className="text-sm font-medium">{rule.label}</span>
                </TableCell>
                <TableCell className="py-2 pl-4 text-muted-foreground text-sm">
                  {rule.description}
                </TableCell>
                <TableCell className="py-2 text-center">
                  <Switch
                    checked={getRuleEnabled(rule.resource, rule.ruleName)}
                    onCheckedChange={(checked) =>
                      handleRuleToggle(rule.resource, rule.ruleName, checked)
                    }
                    className="scale-75"
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/admin/system">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回系统设置
        </Link>
      </Button>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">权限配置</h2>
          <p className="text-muted-foreground">管理角色权限矩阵 (RBAC)</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={fetchData} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            刷新
          </Button>
          <Button variant="outline" onClick={initDefaultPermissions} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            初始化默认权限
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex items-center justify-between">
          <TabsList>
            <TabsTrigger value="workspace">团队权限</TabsTrigger>
            <TabsTrigger value="project">项目权限</TabsTrigger>
            <TabsTrigger value="special">特殊规则</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="workspace" className="space-y-4">
          <div className="text-sm text-muted-foreground px-1">
            配置各角色在团队级别的资源操作权限
          </div>
          {renderRolePermissionMatrix(
            "WORKSPACE",
            ["WORKSPACE", "PROJECT", "TASK", "TASK_COMMENT", "DOCUMENT", "MEMBER", "SETTINGS", "CLIENT"],
            WORKSPACE_ROLES
          )}
        </TabsContent>

        <TabsContent value="project" className="space-y-4">
          <div className="text-sm text-muted-foreground px-1">
            配置各角色在项目级别的资源操作权限（含项目更新与更新评论）
          </div>
          {renderRolePermissionMatrix(
            "PROJECT",
            ["PROJECT", "TASK", "TASK_COMMENT", "DOCUMENT", "MEMBER", "UPDATE", "UPDATE_COMMENT"],
            PROJECT_ROLES
          )}
        </TabsContent>

        <TabsContent value="special" className="space-y-4">
          <div className="text-sm text-muted-foreground px-1">
            配置创建者和被指派人的自动权限。这些规则优先于角色权限检查。
          </div>
          {renderSpecialRules()}
        </TabsContent>
      </Tabs>

      {/* 说明卡片 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">权限说明</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-3">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-full bg-green-500/10">
                <Check className="h-3 w-3 text-green-500" />
              </div>
              <span>开启 = 有权限</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-full bg-red-500/10">
                <X className="h-3 w-3 text-red-400" />
              </div>
              <span>关闭 = 无权限</span>
            </div>
          </div>
          <div className="pt-2 border-t space-y-1">
            <p><strong>权限检查顺序：</strong></p>
            <ol className="list-decimal list-inside space-y-1 ml-2">
              <li>先检查特殊规则（创建者/被指派人权限）</li>
              <li>再检查角色权限（RBAC）</li>
            </ol>
          </div>
          <div className="pt-2 border-t space-y-1">
            <p><strong>角色说明：</strong></p>
            <ul className="list-disc list-inside space-y-1 ml-2">
              <li><strong>所有者 (OWNER)</strong>：团队/项目的所有者，拥有最高权限</li>
              <li><strong>管理员 (ADMIN)</strong>：团队管理员，拥有除删除/部分管理外的高权限</li>
              <li><strong>成员 (MEMBER)</strong>：普通成员，可参与协作</li>
              <li><strong>外部成员 (EXTERNAL)</strong>：外部协作者，权限受限</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
