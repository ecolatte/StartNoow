"use client"

import { useState, useEffect } from "react"
import { ArrowLeft, Loader2 } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "sonner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getAdminPlanDefaults } from "@/lib/plans"

interface PlanConfig {
  code: string
  name: string
  price: number
  workspaceLimit: number
  memberLimit: number
  tokenLimit: number
  features: string
}

const DEFAULT_PLANS: PlanConfig[] = getAdminPlanDefaults()

// 格式化 Token 显示
function formatToken(value: number): string {
  if (value < 0) return "无限"
  if (value >= 1000000) return `${value / 1000000}M`
  if (value >= 1000) return `${value / 1000}K`
  return value.toString()
}

// 格式化价格显示
function formatPrice(value: number): string {
  if (value < 0) return "联系我们"
  if (value === 0) return "免费"
  return `¥${value}/月`
}

// 格式化限制显示
function formatLimit(value: number): string {
  if (value < 0) return "无限"
  return value.toString()
}

export default function PlansConfigPage() {
  const [plans, setPlans] = useState<PlanConfig[]>(DEFAULT_PLANS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingCell, setEditingCell] = useState<{ planCode: string; field: keyof PlanConfig } | null>(null)

  // 加载配置
  useEffect(() => {
    const loadConfigs = async () => {
      try {
        const res = await fetch("/api/admin/system-config")
        if (res.ok) {
          const data = await res.json()
          const configs = data.configs || []
          
          // 从配置中读取套餐数据
          const updatedPlans = DEFAULT_PLANS.map(plan => {
            const prefix = `plan.${plan.code.toLowerCase()}.`
            const planConfigs = configs.filter((c: { key: string }) => c.key.startsWith(prefix))
            
            const getConfigValue = (key: string, defaultValue: number | string) => {
              const config = planConfigs.find((c: { key: string }) => c.key === `${prefix}${key}`)
              return config ? config.value : defaultValue
            }
            
            return {
              ...plan,
              price: Number(getConfigValue("price", plan.price)),
              workspaceLimit: Number(getConfigValue("workspace_limit", plan.workspaceLimit)),
              memberLimit: Number(getConfigValue("member_limit", plan.memberLimit)),
              tokenLimit: Number(getConfigValue("token_limit", plan.tokenLimit)),
              features: String(getConfigValue("features", plan.features)),
            }
          })
          
          setPlans(updatedPlans)
        }
      } catch (error) {
        console.error("加载配置失败:", error)
      } finally {
        setLoading(false)
      }
    }
    loadConfigs()
  }, [])

  // 保存配置
  const saveConfig = async (planCode: string, field: string, value: string | number) => {
    setSaving(true)
    try {
      const key = `plan.${planCode.toLowerCase()}.${field}`
      const res = await fetch("/api/admin/system-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key,
          value: String(value),
          category: "plan",
          description: `${planCode} 套餐 ${field} 配置`,
          isPublic: true,
        }),
      })
      
      if (!res.ok) throw new Error("保存失败")
      toast.success("配置已保存")
    } catch {
      toast.error("保存失败")
    } finally {
      setSaving(false)
      setEditingCell(null)
    }
  }

  // 更新本地状态
  const updatePlan = (planCode: string, field: keyof PlanConfig, value: string | number) => {
    setPlans(prev => prev.map(p => 
      p.code === planCode ? { ...p, [field]: value } : p
    ))
  }

  // 处理单元格编辑
  const handleCellClick = (planCode: string, field: keyof PlanConfig) => {
    if (field === "code" || field === "name") return // 不允许编辑代码和名称
    setEditingCell({ planCode, field })
  }

  // 处理输入变化
  const handleInputChange = (planCode: string, field: keyof PlanConfig, value: string) => {
    const numericFields = ["price", "workspaceLimit", "memberLimit", "tokenLimit"]
    if (numericFields.includes(field)) {
      updatePlan(planCode, field, value === "" ? 0 : Number(value))
    } else {
      updatePlan(planCode, field, value)
    }
  }

  // 处理输入完成
  const handleInputBlur = (planCode: string, field: keyof PlanConfig) => {
    const plan = plans.find(p => p.code === planCode)
    if (plan) {
      const fieldMap: Record<string, string> = {
        price: "price",
        workspaceLimit: "workspace_limit",
        memberLimit: "member_limit",
        tokenLimit: "token_limit",
        features: "features",
      }
      saveConfig(planCode, fieldMap[field] || field, plan[field])
    }
  }

  // 渲染可编辑单元格
  const renderEditableCell = (plan: PlanConfig, field: keyof PlanConfig, displayValue: string) => {
    const isEditing = editingCell?.planCode === plan.code && editingCell?.field === field
    
    if (isEditing) {
      return (
        <Input
          type={field === "features" ? "text" : "number"}
          value={plan[field]}
          onChange={(e) => handleInputChange(plan.code, field, e.target.value)}
          onBlur={() => handleInputBlur(plan.code, field)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleInputBlur(plan.code, field)
            if (e.key === "Escape") setEditingCell(null)
          }}
          className="h-8 w-full"
          autoFocus
        />
      )
    }
    
    return (
      <span 
        className="cursor-pointer hover:bg-muted px-2 py-1 rounded"
        onClick={() => handleCellClick(plan.code, field)}
      >
        {displayValue}
      </span>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/admin/billing">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">套餐配置</h2>
          <p className="text-muted-foreground">
            配置各套餐的价格、限额和功能（点击单元格编辑）
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            套餐对比
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          </CardTitle>
          <CardDescription>
            点击单元格可直接编辑，-1 表示无限制
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">套餐</TableHead>
                <TableHead className="w-28">价格</TableHead>
                <TableHead className="w-28">团队数量</TableHead>
                <TableHead className="w-28">成员数量</TableHead>
                <TableHead className="w-32">Token/月</TableHead>
                <TableHead>功能特性</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plans.map((plan) => (
                <TableRow key={plan.code}>
                  <TableCell className="font-medium">{plan.name}</TableCell>
                  <TableCell>
                    {renderEditableCell(plan, "price", formatPrice(plan.price))}
                  </TableCell>
                  <TableCell>
                    {renderEditableCell(plan, "workspaceLimit", formatLimit(plan.workspaceLimit))}
                  </TableCell>
                  <TableCell>
                    {renderEditableCell(plan, "memberLimit", formatLimit(plan.memberLimit))}
                  </TableCell>
                  <TableCell>
                    {renderEditableCell(plan, "tokenLimit", formatToken(plan.tokenLimit))}
                  </TableCell>
                  <TableCell className="max-w-xs">
                    {renderEditableCell(plan, "features", plan.features)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>说明</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>• <strong>价格</strong>：-1 表示&ldquo;联系我们&rdquo;，0 表示免费</p>
          <p>• <strong>团队/成员数量</strong>：-1 表示无限制</p>
          <p>• <strong>Token</strong>：-1 表示无限制，单位为个</p>
          <p>• <strong>功能特性</strong>：用英文逗号分隔多个特性</p>
        </CardContent>
      </Card>
    </div>
  )
}
