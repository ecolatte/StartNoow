'use client'

import { isSettingsTabAvailable } from '@/lib/optional-features'
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
    ArrowLeft,
    Bell,
    Bot,
    CircleHelp,
    Compass,
    Info,
    PackageOpen,
    Plug,
    Settings,
    Sparkles,
    User,
    Users,
} from 'lucide-react'

import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import type { CanonicalSettingsTab } from '@/components/settings/tabs'
import { normalizeSettingsTab } from '@/components/settings/tabs'
import { GLOBAL_ICONS } from '@/lib/icons'

type SettingsNavItem = {
    id: CanonicalSettingsTab
    label: string
    icon: React.ElementType
}

const SETTINGS_GROUPS = ([
    {
        label: '个人',
        items: [
            { id: 'account', label: '用户信息', icon: User },
            { id: 'general', label: '通用', icon: Settings },
            { id: 'notifications', label: '通知', icon: Bell },
            { id: 'navigation', label: '侧边栏', icon: Compass },
        ],
    },
    {
        label: '团队',
        items: [
            { id: 'workspace', label: '团队信息', icon: GLOBAL_ICONS.workspace },
            { id: 'team_members', label: '团队成员', icon: Users },
        ],
    },
    {
        label: 'StartNoow AI',
        items: [
            { id: 'ai_basic_settings', label: '基础设置', icon: Sparkles },
            { id: 'ai_members', label: '智能成员', icon: Bot },
            { id: 'ai_skills', label: 'SKILL', icon: PackageOpen },
            { id: 'ai_mcp', label: 'MCP', icon: Plug },
            { id: 'weekly_plan', label: 'IRS', icon: GLOBAL_ICONS.weeklyPlan },
        ],
    },
    {
        label: '支持',
        items: [
            { id: 'help', label: '帮助', icon: CircleHelp },
            { id: 'about', label: '关于', icon: Info },
        ],
    },
] satisfies Array<{ label: string; items: SettingsNavItem[] }>).map(group => ({
    ...group,
    items: group.items.filter(item => isSettingsTabAvailable(item.id)),
}))

interface SettingsSidebarProps {
    className?: string
    isCollapsed?: boolean
}

export function SettingsSidebar({ className, isCollapsed = false }: SettingsSidebarProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const activeTab = normalizeSettingsTab(searchParams.get('tab')) ?? 'account'

    const navigateToTab = (tab: CanonicalSettingsTab) => {
        const params = new URLSearchParams(searchParams.toString())
        params.set('view', 'settings')
        params.set('tab', tab)
        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    }

    const goBack = () => {
        router.push('/dashboard?view=my-tasks')
    }

    if (isCollapsed) {
        return (
            <div className={cn('flex h-full flex-col items-center px-3 py-3', className)}>
                <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-black transition-colors hover:bg-black/3 dark:text-foreground/80 dark:hover:bg-white/5"
                    onClick={goBack}
                    title="返回"
                >
                    <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="mt-4 flex flex-col gap-1">
                    {SETTINGS_GROUPS.flatMap(group => group.items).map((item) => {
                        const Icon = item.icon
                        const isActive = activeTab === item.id
                        return (
                            <button
                                key={item.id}
                                type="button"
                                className={cn(
                                    'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                                    isActive
                                        ? 'bg-black/6 text-black dark:bg-white/8 dark:text-foreground'
                                        : 'text-black hover:bg-black/3 dark:text-foreground/80 dark:hover:bg-white/5 dark:hover:text-foreground'
                                )}
                                onClick={() => navigateToTab(item.id)}
                                title={item.label}
                            >
                                <Icon className="h-4 w-4" />
                            </button>
                        )
                    })}
                </div>
            </div>
        )
    }

    return (
        <div className={cn('flex h-full flex-col', className)}>
            <div className="px-3 pt-2 mb-1">
                <div className="h-10 w-full flex items-center">
                    <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-black transition-colors hover:bg-black/3 dark:text-foreground/80 dark:hover:bg-white/5 dark:hover:text-foreground"
                        onClick={goBack}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        返回
                    </button>
                </div>
            </div>

            <ScrollArea className="flex-1 min-h-0">
                <div className="space-y-5 px-3 py-1 pb-4">
                    {SETTINGS_GROUPS.map((group) => (
                        <div key={group.label}>
                            <div className="px-2 py-1 text-xs font-medium text-muted-foreground/70">
                                {group.label}
                            </div>
                            <div className="space-y-0.5">
                                {group.items.map((item) => {
                                    const Icon = item.icon
                                    const isActive = activeTab === item.id
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => navigateToTab(item.id)}
                                            className={cn(
                                                'flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors',
                                                isActive
                                                    ? 'bg-black/6 text-black dark:bg-white/8 dark:text-foreground'
                                                    : 'text-black hover:bg-black/3 hover:text-black dark:text-foreground/80 dark:hover:bg-white/5 dark:hover:text-foreground'
                                            )}
                                        >
                                            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                                                <Icon className="h-4 w-4" />
                                            </span>
                                            <span className="break-words">{item.label}</span>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            </ScrollArea>
        </div>
    )
}
