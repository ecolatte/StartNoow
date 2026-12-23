'use client'

import * as React from 'react'
import { Loader2, AlertCircle, Bell, BellOff } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'

import {
    getNotificationSettings,
    updateNotificationSettings,
    bulkUpdateNotificationSettings,
} from '@/app/actions/notification-settings'
import {
    NOTIFICATION_TYPE_CONFIG,
    type NotificationSettings,
    type NotificationType,
} from '@/lib/notification-config'

export function NotificationSettingsTab() {
    const [settings, setSettings] = React.useState<NotificationSettings | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState<string | null>(null)
    const [saving, setSaving] = React.useState(false)

    // 加载设置
    React.useEffect(() => {
        setLoading(true)
        setError(null)
        getNotificationSettings()
            .then(result => {
                if (result.success) {
                    setSettings(result.settings)
                } else {
                    setError(result.message || '加载失败')
                }
            })
            .catch(err => {
                console.error('Failed to load notification settings:', err)
                setError('加载设置失败')
            })
            .finally(() => {
                setLoading(false)
            })
    }, [])

    // 更新单个通知类型。一个开关同时控制弹窗和通知列表。
    const handleToggle = async (
        type: NotificationType,
        value: boolean
    ) => {
        if (!settings || saving) return

        // 乐观更新
        const newSettings = {
            ...settings,
            [type]: {
                toast: value,
                list: value,
            },
        }
        setSettings(newSettings)

        setSaving(true)
        try {
            const result = await updateNotificationSettings(newSettings)
            if (!result.success) {
                // 回滚
                setSettings(settings)
                toast.error(result.message)
            }
        } catch (err) {
            // 回滚
            setSettings(settings)
            toast.error('保存失败')
        } finally {
            setSaving(false)
        }
    }

    // 全部开启/关闭
    const handleBulkUpdate = async (enabled: boolean) => {
        if (saving) return

        setSaving(true)
        try {
            const result = await bulkUpdateNotificationSettings(enabled, 'all')
            if (result.success && result.settings) {
                setSettings(result.settings)
                toast.success(enabled ? '已全部开启' : '已全部关闭')
            } else {
                toast.error(result.message)
            }
        } catch (err) {
            toast.error('操作失败')
        } finally {
            setSaving(false)
        }
    }



    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin mb-2" />
                <p>加载中...</p>
            </div>
        )
    }

    if (error || !settings) {
        return (
            <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                <p>加载设置失败</p>
                {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
                <Button
                    variant="link"
                    onClick={() => {
                        setLoading(true)
                        setError(null)
                        getNotificationSettings()
                            .then(result => {
                                if (result.success) {
                                    setSettings(result.settings)
                                } else {
                                    setError(result.message || '加载失败')
                                }
                            })
                            .finally(() => setLoading(false))
                    }}
                >
                    重试
                </Button>
            </div>
        )
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* 快捷操作按钮 */}
            <div className="flex items-center justify-between">
                <div className="space-y-1">
                    <Label className="text-base">通知偏好</Label>
                    <p className="text-xs text-muted-foreground">
                        自定义各类通知是否显示在弹窗和通知列表中。
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => handleBulkUpdate(true)}
                        disabled={saving}
                    >
                        <Bell className="w-3.5 h-3.5 mr-1" />
                        全部开启
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => handleBulkUpdate(false)}
                        disabled={saving}
                    >
                        <BellOff className="w-3.5 h-3.5 mr-1" />
                        全部关闭
                    </Button>
                </div>
            </div>

            <Separator />

            {/* 通知选项列表 */}
            <div>
                {NOTIFICATION_TYPE_CONFIG.map(({ type, label }) => (
                    <div
                        key={type}
                        className="flex items-center justify-between py-4"
                    >
                        <div className="text-sm font-medium">{label}</div>
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">
                                {settings[type].toast && settings[type].list ? '已开启' : '已关闭'}
                            </span>
                            <Switch
                                checked={settings[type].toast && settings[type].list}
                                onCheckedChange={(checked) => handleToggle(type, checked)}
                                disabled={saving}
                                className="data-[state=checked]:bg-primary"
                            />
                        </div>
                    </div>
                ))}
            </div>

            {/* 保存状态提示 */}
            {saving && (
                <div className="flex items-center justify-center text-xs text-muted-foreground">
                    <Loader2 className="w-3 h-3 animate-spin mr-1" />
                    保存中...
                </div>
            )}
        </div>
    )
}
