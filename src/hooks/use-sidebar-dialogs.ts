"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useUIStore } from "@/stores/ui-store"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"

export interface SidebarDialogState {
    showSettings: boolean
    settingsDefaultTab: string | undefined
    showUpgrade: boolean
    showCreateTeam: boolean
    showJoinTeam: boolean
}

export interface SidebarDialogActions {
    openSettings: (tab?: string) => void
    closeSettings: () => void
    openUpgrade: () => void
    closeUpgrade: () => void
    openCreateTeam: () => void
    closeCreateTeam: () => void
    openJoinTeam: () => void
    closeJoinTeam: () => void
    setSettingsOpen: (open: boolean) => void
    setUpgradeOpen: (open: boolean) => void
    setCreateTeamOpen: (open: boolean) => void
    setJoinTeamOpen: (open: boolean) => void
}

export function useSidebarDialogs(): [SidebarDialogState, SidebarDialogActions] {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { currentContext } = useUIStore()
    const searchParamsString = searchParams?.toString()

    const [showSettings, setShowSettings] = React.useState(false)
    const [settingsDefaultTab, setSettingsDefaultTab] = React.useState<string | undefined>(undefined)
    const [showUpgrade, setShowUpgrade] = React.useState(false)
    const [showCreateTeam, setShowCreateTeam] = React.useState(false)
    const [showJoinTeam, setShowJoinTeam] = React.useState(false)

    // 监听 URL 参数，自动打开设置
    React.useEffect(() => {
        if (searchParams?.get('view') === 'settings') {
            const tab = searchParams.get('tab')
            if (tab) setSettingsDefaultTab(tab)
            setShowSettings(false)
        }
    }, [searchParamsString, searchParams])

    // 全局快捷键 Cmd+, (或 Ctrl+,) 打开设置
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Cmd+, (macOS) 或 Ctrl+, (Windows/Linux)
            if ((e.metaKey || e.ctrlKey) && e.key === ',') {
                e.preventDefault()
                const currentView = new URLSearchParams(window.location.search).get('view')
                if (currentView === 'settings') {
                    router.push('/dashboard?view=my-tasks')
                } else {
                    router.push('/dashboard?view=settings')
                }
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [router])

    // 监听 AI 工具事件 - 打开设置/团队设置
    React.useEffect(() => {
        const handleOpenSettings = (e: CustomEvent<{ tab?: string }>) => {
            const tab = e.detail?.tab
            const params = new URLSearchParams()
            params.set('view', 'settings')
            if (tab) params.set('tab', tab)
            router.push(`/dashboard?${params.toString()}`)
        }

        const handleOpenTeamSettings = () => {
            if (currentContext.type === 'TEAM' && currentContext.workspaceId) {
                router.push('/dashboard?view=settings&tab=team_members')
            } else {
                window.dispatchEvent(new CustomEvent('ai-notification', {
                    detail: {
                        type: 'warning',
                        title: '请先切换到团队工作空间',
                        duration: DEFAULT_TOAST_DURATION_MS
                    }
                }))
            }
        }

        window.addEventListener('ai-open-settings', handleOpenSettings as EventListener)
        window.addEventListener('ai-open-team-settings', handleOpenTeamSettings as EventListener)
        return () => {
            window.removeEventListener('ai-open-settings', handleOpenSettings as EventListener)
            window.removeEventListener('ai-open-team-settings', handleOpenTeamSettings as EventListener)
        }
    }, [currentContext, router])

    const state: SidebarDialogState = {
        showSettings,
        settingsDefaultTab,
        showUpgrade,
        showCreateTeam,
        showJoinTeam,
    }

    const actions: SidebarDialogActions = {
        openSettings: (tab?: string) => {
            const params = new URLSearchParams()
            params.set('view', 'settings')
            if (tab) params.set('tab', tab)
            router.push(`/dashboard?${params.toString()}`)
        },
        closeSettings: () => {
            setShowSettings(false)
            setSettingsDefaultTab(undefined)
        },
        openUpgrade: () => setShowUpgrade(true),
        closeUpgrade: () => setShowUpgrade(false),
        openCreateTeam: () => setShowCreateTeam(true),
        closeCreateTeam: () => setShowCreateTeam(false),
        openJoinTeam: () => setShowJoinTeam(true),
        closeJoinTeam: () => setShowJoinTeam(false),
        setSettingsOpen: (open: boolean) => {
            setShowSettings(open)
            if (!open) setSettingsDefaultTab(undefined)
        },
        setUpgradeOpen: setShowUpgrade,
        setCreateTeamOpen: setShowCreateTeam,
        setJoinTeamOpen: setShowJoinTeam,
    }

    return [state, actions]
}
