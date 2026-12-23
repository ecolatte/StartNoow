'use client'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import * as React from 'react'
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Loader2, AlertCircle, Lock, Bot } from "lucide-react"
import { GLOBAL_ICONS } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/stores/ui-store'
import {
    getNavigationSettings,
    updateNavigationSettings,
    type NavigationSettings,
    type NavigationPermissions,
} from '@/app/actions/navigation-settings'

interface NavigationItemProps {
    icon: React.ElementType
    label: string
    description: string
    checked: boolean
    disabled: boolean
    locked?: boolean
    lockReason?: string
    saving: boolean
    onChange: (checked: boolean) => void
}

function NavigationItem({
    icon: Icon,
    label,
    description,
    checked,
    disabled,
    locked,
    lockReason,
    saving,
    onChange,
}: NavigationItemProps) {
    return (
        <div className={cn(
            "flex items-center justify-between py-3",
            disabled && "opacity-50"
        )}>
            <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-md bg-muted flex items-center justify-center">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                        <Label className="text-sm font-medium">{label}</Label>
                        {locked && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Lock className="h-3 w-3" />
                                <span>{lockReason}</span>
                            </div>
                        )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {description}
                    </p>
                </div>
            </div>
            <Switch
                checked={checked}
                onCheckedChange={onChange}
                disabled={disabled || locked || saving}
            />
        </div>
    )
}

export function NavigationTab() {
    const { currentContext } = useUIStore()
    const [loading, setLoading] = React.useState(true)
    const [saving, setSaving] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [settings, setSettings] = React.useState<NavigationSettings>({
        weeklyPlan: true,
        aiConsole: false,
        clients: true,
        enterpriseLibrary: false,
        starredProjects: true,
    })
    const [permissions, setPermissions] = React.useState<NavigationPermissions>({
        canViewNavigation: false,
        canViewAiConsole: false,
        canViewClients: false,
        canViewEnterpriseLibrary: false,
        canViewWeeklyPlan: false,
        canViewStarredProjects: false,
    })
    const workspaceId = currentContext.workspaceId

    // 加载设置
    React.useEffect(() => {
        if (!workspaceId) return

        const loadSettings = async () => {
            setLoading(true)
            setError(null)
            try {
                const result = await getNavigationSettings(workspaceId)
                setSettings(result.settings)
                setPermissions(result.permissions)
            } catch (err) {
                console.error('Failed to load navigation settings:', err)
                setError('加载设置失败')
            } finally {
                setLoading(false)
            }
        }

        loadSettings()
    }, [workspaceId])

    // 处理设置变更
    const handleSettingChange = async (key: keyof NavigationSettings, value: boolean) => {
        if (!workspaceId || saving) return

        setSaving(true)
        try {
            const result = await updateNavigationSettings(workspaceId, { [key]: value })
            if (result.success) {
                setSettings(prev => ({ ...prev, [key]: value }))
                // 触发全局事件通知 sidebar 更新
                window.dispatchEvent(new Event('navigation-settings-changed'))
            } else {
                setError(result.message)
            }
        } catch (err) {
            console.error('Failed to update navigation settings:', err)
            setError('保存设置失败')
        } finally {
            setSaving(false)
        }
    }

    if (!workspaceId) {
        return (
            <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                <AlertCircle className="h-10 w-10 mb-2 opacity-20" />
                <p>请先选择一个工作空间</p>
            </div>
        )
    }

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin mb-2" />
                <p>加载中...</p>
            </div>
        )
    }

    // EXTERNAL 角色无法看到导航设置
    if (!permissions.canViewNavigation) {
        return (
            <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                <Lock className="h-10 w-10 mb-2 opacity-20" />
                <p>您没有权限访问此设置</p>
                <p className="text-xs mt-1">请联系 Workspace Owner</p>
            </div>
        )
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* 说明 */}
            <div className="p-3 rounded-lg bg-muted/50 border border-border/50">
                <p className="text-sm text-muted-foreground">
                    开启后，相应功能将显示在侧边栏中。星标默认开启，{optionalFeaturesEnabled ? 'AI 控制台和' : ''}企业资料库默认关闭。
                </p>
            </div>

            {error && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
                    {error}
                </div>
            )}

            {/* 功能开关列表 */}
            <div className="divide-y divide-border/40">
                {/* 星标 */}
                {permissions.canViewStarredProjects && (
                    <NavigationItem
                        icon={GLOBAL_ICONS.starred}
                        label="星标"
                        description="在侧边栏显示已星标的项目和文档快捷入口"
                        checked={settings.starredProjects}
                        disabled={false}
                        saving={saving}
                        onChange={(checked) => handleSettingChange('starredProjects', checked)}
                    />
                )}

                {/* 周计划 */}
                {permissions.canViewWeeklyPlan && (
                    <NavigationItem
                        icon={GLOBAL_ICONS.weeklyPlan}
                        label="周计划"
                        description="在侧边栏显示周计划入口，管理每周任务安排"
                        checked={settings.weeklyPlan}
                        disabled={false}
                        saving={saving}
                        onChange={(checked) => handleSettingChange('weeklyPlan', checked)}
                    />
                )}

                {/* 客户 */}
                {permissions.canViewClients && (
                    <NavigationItem
                        icon={GLOBAL_ICONS.clients}
                        label="客户"
                        description="在侧边栏显示客户管理入口，维护客户信息"
                        checked={settings.clients}
                        disabled={false}
                        saving={saving}
                        onChange={(checked) => handleSettingChange('clients', checked)}
                    />
                )}

                {/* 企业资料库 */}
                {permissions.canViewEnterpriseLibrary && (
                    <NavigationItem
                        icon={GLOBAL_ICONS.enterpriseLibrary}
                        label="企业资料库"
                        description="在侧边栏更多中显示企业资料库入口，沉淀可解析、可授权的企业知识原料"
                        checked={settings.enterpriseLibrary}
                        disabled={false}
                        saving={saving}
                        onChange={(checked) => handleSettingChange('enterpriseLibrary', checked)}
                    />
                )}

                {/* AI 控制台 */}
                {permissions.canViewAiConsole && (
                    <NavigationItem
                        icon={Bot}
                        label="AI控制台"
                        description="在侧边栏显示 AI 控制台入口，查看和跟进 AI 执行任务"
                        checked={settings.aiConsole}
                        disabled={false}
                        saving={saving}
                        onChange={(checked) => handleSettingChange('aiConsole', checked)}
                    />
                )}
            </div>
        </div>
    )
}
