'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { X, ArrowRight, MoreHorizontal, Building2, Wallet, Bot, LibraryBig } from 'lucide-react'
import { GLOBAL_ICONS } from '@/lib/icons'
import { UpgradePlanDialog } from '@/components/settings/upgrade-plan-dialog'
import { CreateTeamDialog } from '@/components/settings/create-team-dialog'
import { JoinTeamDialog } from '@/components/settings/join-team-dialog'
import { cn } from '@/lib/utils'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useUIStore } from '@/stores/ui-store'
import { WorkspaceSwitcher } from '@/components/layout/sidebar/workspace-switcher'
import { NavButton } from '@/components/layout/sidebar/nav-button'
import { WeeklyPlanNav } from '@/components/layout/sidebar/weekly-plan-nav'
import { useSidebarDialogs } from '@/hooks/use-sidebar-dialogs'
import { getCycleSettings, dismissUnlockCard, type CycleSettings } from '@/app/actions/cycle-settings'
import { getNavigationSettings, type NavigationSettings, type NavigationPermissions } from '@/app/actions/navigation-settings'
import { getStarredProjects, type StarredProject } from '@/app/actions/starred-projects'
import { getStarredDocuments, type StarredDocument } from '@/app/actions/starred-docs'
import { useRealtimeEvent } from '@/hooks/use-realtime'
import { markStartup, measureStartup, scheduleAfterFirstPaint } from '@/lib/startup-performance'

interface ProjectExplorerProps {
    className?: string
    width?: number
}

export function ProjectExplorer({ className, width }: ProjectExplorerProps) {
    const isCollapsed = width !== undefined && width < 100
    const router = useRouter()
    const searchParams = useSearchParams()

    // Dialog states via custom hook
    const [dialogState, dialogActions] = useSidebarDialogs()

    // Store data
    const { inboxTaskCount, currentContext } = useUIStore()
    const [unreadNotificationCount, setUnreadNotificationCount] = React.useState(0)

    // Cycle settings state
    const [cycleEnabled, setCycleEnabled] = React.useState<boolean>(false)
    const [cycleUnlockStatus, setCycleUnlockStatus] = React.useState<CycleSettings['unlockStatus'] | null>(null)
    const [showUnlockCard, setShowUnlockCard] = React.useState(false)

    // Navigation settings state
    const [navSettings, setNavSettings] = React.useState<NavigationSettings>({
        weeklyPlan: true,
        aiConsole: false,
        clients: true,
        enterpriseLibrary: false,
        starredProjects: true,
    })
    const [navPermissions, setNavPermissions] = React.useState<NavigationPermissions | null>(null)

    // 星标项目状态
    const [starredProjects, setStarredProjects] = React.useState<StarredProject[]>([])
    const [starredDocs, setStarredDocs] = React.useState<StarredDocument[]>([])

    // 加载周计划设置
    React.useEffect(() => {
        let cancelled = false
        const loadCycleSettings = async () => {
            markStartup('sidebar:cycle-settings:start')
            try {
                const settings = await getCycleSettings()
                if (cancelled) return
                setCycleEnabled(settings.enabled)
                setCycleUnlockStatus(settings.unlockStatus)
                if (settings.unlockStatus.level >= 1 &&
                    settings.unlockStatus.justUnlocked &&
                    !settings.unlockStatus.unlockCardDismissed &&
                    !settings.enabled) {
                    setShowUnlockCard(true)
                } else if (settings.enabled) {
                    setShowUnlockCard(false)
                }
            } catch (error) {
                console.error('Failed to load cycle settings:', error)
            } finally {
                markStartup('sidebar:cycle-settings:end')
                measureStartup('sidebar:cycle-settings', 'sidebar:cycle-settings:start', 'sidebar:cycle-settings:end')
            }
        }
        const cancelInitialLoad = scheduleAfterFirstPaint(loadCycleSettings, { delayMs: 600, timeoutMs: 4000 })

        const handleCycleSettingsChange = () => loadCycleSettings()
        window.addEventListener('cycle-settings-changed', handleCycleSettingsChange)
        return () => {
            cancelled = true
            cancelInitialLoad()
            window.removeEventListener('cycle-settings-changed', handleCycleSettingsChange)
        }
    }, [])

    // 加载导航设置
    React.useEffect(() => {
        let cancelled = false
        const loadNavigationSettings = async () => {
            if (!currentContext.workspaceId) return
            markStartup('sidebar:navigation-settings:start')
            try {
                const result = await getNavigationSettings(currentContext.workspaceId)
                if (cancelled) return
                setNavSettings(result.settings)
                setNavPermissions(result.permissions)
            } catch (error) {
                console.error('Failed to load navigation settings:', error)
            } finally {
                markStartup('sidebar:navigation-settings:end')
                measureStartup('sidebar:navigation-settings', 'sidebar:navigation-settings:start', 'sidebar:navigation-settings:end')
            }
        }

        setNavPermissions(null)
        setStarredProjects([])
        setStarredDocs([])
        if (!currentContext.workspaceId) return

        const cancelInitialLoad = scheduleAfterFirstPaint(loadNavigationSettings, { delayMs: 600, timeoutMs: 4000 })

        const handleNavigationSettingsChange = () => loadNavigationSettings()
        window.addEventListener('navigation-settings-changed', handleNavigationSettingsChange)
        return () => {
            cancelled = true
            cancelInitialLoad()
            window.removeEventListener('navigation-settings-changed', handleNavigationSettingsChange)
        }
    }, [currentContext.workspaceId])

    // 加载星标项
    React.useEffect(() => {
        let cancelled = false
        const loadStarredItems = async () => {
            if (!currentContext.workspaceId) {
                setStarredProjects([])
                setStarredDocs([])
                return
            }

            if (!navPermissions) return

            if (!navSettings.starredProjects || !navPermissions.canViewStarredProjects) {
                if (cancelled) return
                setStarredProjects([])
                setStarredDocs([])
                return
            }

            markStartup('sidebar:starred:start')
            try {
                const [projects, docs] = await Promise.all([
                    getStarredProjects(currentContext.workspaceId),
                    getStarredDocuments(currentContext.workspaceId),
                ])
                if (cancelled) return
                setStarredProjects(projects)
                setStarredDocs(docs)
            } catch (error) {
                console.error('Failed to load starred items:', error)
            } finally {
                markStartup('sidebar:starred:end')
                measureStartup('sidebar:starred', 'sidebar:starred:start', 'sidebar:starred:end')
            }
        }

        void loadStarredItems()

        const handleStarredItemsChange = () => loadStarredItems()
        window.addEventListener('starred-projects-changed', handleStarredItemsChange)
        window.addEventListener('starred-docs-changed', handleStarredItemsChange)
        window.addEventListener('starred-items-changed', handleStarredItemsChange)
        window.addEventListener('doc-title-updated', handleStarredItemsChange as EventListener)

        return () => {
            cancelled = true
            window.removeEventListener('starred-projects-changed', handleStarredItemsChange)
            window.removeEventListener('starred-docs-changed', handleStarredItemsChange)
            window.removeEventListener('starred-items-changed', handleStarredItemsChange)
            window.removeEventListener('doc-title-updated', handleStarredItemsChange as EventListener)
        }
    }, [currentContext.workspaceId, navSettings.starredProjects, navPermissions])

    // 使用实时更新 hook 监听通知数量变化
    useRealtimeEvent('NOTIFICATION_COUNT', (event) => {
        const { count } = event.payload
        if (typeof count === 'number') {
            setUnreadNotificationCount(count)
        }
    })

    // 手动操作时也立即触发刷新（保留兼容性）
    React.useEffect(() => {
        const handleNotificationUpdate = () => {
            // 发送刷新事件，RealtimeProvider 会自动重连
            window.dispatchEvent(new CustomEvent('realtime-reconnect'))
        }
        window.addEventListener('notification-update', handleNotificationUpdate)
        return () => window.removeEventListener('notification-update', handleNotificationUpdate)
    }, [])

    // 判断是否当前选中
    const isActive = (view: string, id?: string) => {
        const currentView = searchParams.get('view') || 'my-tasks'
        const currentId = searchParams.get('id')
        const currentProjectId = searchParams.get('projectId')

        if ((view === 'my-tasks' || view === 'dashboard') && currentProjectId) {
            return false
        }

        if (view === 'my-tasks' || view === 'dashboard') {
            return currentView === 'my-tasks' || currentView === 'dashboard' || !currentView
        }

        if (view === 'calendar' || view === 'notifications') {
            return currentView === view
        }

        if (view === 'weekly-plan' && id) {
            return currentView === 'weekly-plan' && currentId === id
        }

        // 星标项目：检查 view=project 且 projectId 匹配
        if (view === 'starred-project' && id) {
            return currentView === 'project' && currentProjectId === id
        }

        // 项目导航：当有 projectId 参数时（星标项目选中），不高亮项目按钮
        if (view === 'projects' && currentView === 'project') {
            return !currentProjectId
        }

        if (id) {
            return currentView === view && currentId === id
        }

        return currentView === view
    }

    const navigateTo = (view: string, id?: string) => {
        const params = new URLSearchParams()
        params.set('view', view)
        if (id) params.set('id', id)
        router.push(`/dashboard?${params.toString()}`)
    }

    const openSettingsPage = React.useCallback((tab?: string) => {
        const params = new URLSearchParams()
        params.set('view', 'settings')
        if (tab) params.set('tab', tab)
        router.push(`/dashboard?${params.toString()}`)
    }, [router])

    const workspaceId = currentContext.workspaceId
    const hasStarredItems = starredProjects.length > 0 || starredDocs.length > 0
    const canViewStarredProjects = Boolean(navSettings.starredProjects && navPermissions?.canViewStarredProjects)
    const canViewWeeklyPlan = Boolean(navSettings.weeklyPlan && navPermissions?.canViewWeeklyPlan)
    const canViewAiConsole = Boolean(navSettings.aiConsole && navPermissions?.canViewAiConsole)
    const canViewClients = Boolean(navSettings.clients && navPermissions?.canViewClients)
    const canViewEnterpriseLibrary = Boolean(navSettings.enterpriseLibrary && navPermissions?.canViewEnterpriseLibrary)
    const hasMoreItems = canViewClients || canViewEnterpriseLibrary || canViewAiConsole
    const isMoreActive = Boolean(
        (workspaceId && isActive('ai-execution', workspaceId)) ||
        (workspaceId && isActive('clients', workspaceId)) ||
        (workspaceId && isActive('enterprise-library', workspaceId))
    )

    return (
        <div className={cn("flex flex-col h-full", className)}>
            {/* Workspace 选择器 */}
            <div className="px-3 pt-2 mb-1">
                <div className="h-10 w-full flex items-center">
                    <WorkspaceSwitcher
                        collapsed={isCollapsed}
                        onShowSettings={openSettingsPage}
                        onShowUpgrade={dialogActions.openUpgrade}
                        onShowCreateTeam={dialogActions.openCreateTeam}
                        onShowJoinTeam={dialogActions.openJoinTeam}
                    />
                </div>
            </div>

            <ScrollArea className="flex-1 min-h-0">
                <div className="px-3 py-1 space-y-0.5">
                    {/* 通知 */}
                    <NavButton
                        icon={GLOBAL_ICONS.notifications}
                        label="通知"
                        isActive={isActive('notifications')}
                        isCollapsed={isCollapsed}
                        badge={unreadNotificationCount}
                        onClick={() => navigateTo('notifications')}
                    />

                    {/* 任务 */}
                    <NavButton
                        icon={GLOBAL_ICONS.tasks}
                        label="任务"
                        isActive={isActive('my-tasks')}
                        isCollapsed={isCollapsed}
                        badge={inboxTaskCount}
                        onClick={() => navigateTo('my-tasks')}
                    />

                    {/* 项目 */}
                    <NavButton
                        icon={GLOBAL_ICONS.projects}
                        label="项目"
                        isActive={isActive('projects', workspaceId)}
                        isCollapsed={isCollapsed}
                        onClick={() => workspaceId && router.push(`/dashboard?view=projects&id=${workspaceId}`)}
                    />

                    {/* 文档 */}
                    <NavButton
                        icon={GLOBAL_ICONS.documents}
                        label="文档"
                        isActive={isActive('docs', workspaceId)}
                        isCollapsed={isCollapsed}
                        onClick={() => workspaceId && router.push(`/dashboard?view=docs&id=${workspaceId}`)}
                    />

                    {/* 更多功能 */}
                    {hasMoreItems && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    className={cn(
                                        "w-full flex items-center py-2 text-sm rounded-lg transition-colors",
                                        isCollapsed ? "justify-center px-0" : "justify-between px-2",
                                        isMoreActive
                                            ? "bg-black/6 dark:bg-white/8 text-black dark:text-foreground"
                                            : "text-black dark:text-foreground/80 hover:bg-black/3 dark:hover:bg-white/5 hover:text-black dark:hover:text-foreground"
                                    )}
                                >
                                    <div className={cn("flex gap-2 min-w-0", isCollapsed ? "items-center" : "items-start text-left")}>
                                        <div className={cn("w-4 h-4 flex items-center justify-center shrink-0", !isCollapsed && "mt-0.5")}>
                                            <MoreHorizontal className="h-4 w-4" />
                                        </div>
                                        {!isCollapsed && <span className="break-words">更多</span>}
                                    </div>
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-48 ml-2">
                                {/* 客户 */}
                                {canViewClients && (
                                    <DropdownMenuItem onClick={() => workspaceId && navigateTo('clients', workspaceId)}>
                                        <Building2 className="mr-2 h-4 w-4" />
                                        <span>客户</span>
                                    </DropdownMenuItem>
                                )}
                                {canViewEnterpriseLibrary && (
                                    <>
                                        <div className="-mx-1 my-1 h-px bg-border" />
                                        <DropdownMenuItem onClick={() => workspaceId && navigateTo('enterprise-library', workspaceId)}>
                                            <LibraryBig className="mr-2 h-4 w-4" />
                                            <span>企业资料库</span>
                                        </DropdownMenuItem>
                                    </>
                                )}
                                {/* AI 控制台 */}
                                {canViewAiConsole && (
                                    <DropdownMenuItem onClick={() => workspaceId && navigateTo('ai-execution', workspaceId)}>
                                        <Bot className="mr-2 h-4 w-4" />
                                        <span>AI控制台</span>
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}

                    {/* 星标 - 需要导航设置开启且有权限 */}
                    {canViewStarredProjects && hasStarredItems && (
                        <>
                            <div className="h-3" />
                            <div className={cn(
                                "px-2 py-1 text-xs font-medium text-muted-foreground/70",
                                isCollapsed && "hidden"
                            )}>
                                星标
                            </div>
                            {starredProjects.map(project => (
                                <NavButton
                                    key={project.id}
                                    icon={GLOBAL_ICONS.starredProjects}
                                    label={project.name}
                                    isActive={isActive('starred-project', project.id)}
                                    isCollapsed={isCollapsed}
                                    onClick={() => router.push(`/dashboard?view=project&projectId=${project.id}`)}
                                    iconColor={project.color || undefined}
                                />
                            ))}
                            {starredDocs.map(doc => (
                                <NavButton
                                    key={doc.id}
                                    icon={GLOBAL_ICONS.documents}
                                    label={doc.title.trim() || '未命名文档'}
                                    isActive={isActive('doc', doc.id)}
                                    isCollapsed={isCollapsed}
                                    onClick={() => router.push(`/dashboard?view=doc&id=${doc.id}`)}
                                />
                            ))}
                        </>
                    )}

                    {/* 周计划 - 需要功能开启且用户有权限且导航设置开启 */}
                    {cycleEnabled && canViewWeeklyPlan && (
                        <>
                            <div className="h-5" />
                            <WeeklyPlanNav isCollapsed={isCollapsed} workspaceId={workspaceId} />
                        </>
                    )}


                </div>
            </ScrollArea>

            {/* 周计划解锁提示卡片 */}
            {showUnlockCard && !isCollapsed && !cycleEnabled && cycleUnlockStatus && (
                <UnlockCard
                    level={cycleUnlockStatus.level}
                    onDismiss={async () => {
                        setShowUnlockCard(false)
                        await dismissUnlockCard()
                    }}
                    onOpenSettings={() => {
                        openSettingsPage('weekly_plan')
                    }}
                />
            )}

            {/* Dialogs */}
            <UpgradePlanDialog open={dialogState.showUpgrade} onOpenChange={dialogActions.setUpgradeOpen} />
            <CreateTeamDialog open={dialogState.showCreateTeam} onOpenChange={dialogActions.setCreateTeamOpen} />
            <JoinTeamDialog open={dialogState.showJoinTeam} onOpenChange={dialogActions.setJoinTeamOpen} />
        </div>
    )
}

// 解锁提示卡片组件
function UnlockCard({
    level,
    onDismiss,
    onOpenSettings
}: {
    level: number
    onDismiss: () => void
    onOpenSettings: () => void
}) {
    return (
        <div className="px-3 pb-2 shrink-0">
            <div className="relative overflow-hidden rounded-xl p-4 shadow-sm border border-purple-100/50 group">
                <div className="absolute inset-0 bg-linear-to-br from-indigo-50/90 via-purple-50/90 to-pink-50/90" />
                <div className="absolute -right-4 -top-4 w-24 h-24 bg-purple-200/30 rounded-full blur-2xl group-hover:bg-purple-200/40 transition-colors" />
                <div className="relative z-10">
                    <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                            <p className="text-sm font-semibold text-slate-800">周计划已解锁！</p>
                            <p className="text-xs text-slate-500">Level {level} 功能已就绪</p>
                        </div>
                        <button
                            onClick={onDismiss}
                            className="text-slate-400 hover:text-slate-600 transition-colors shrink-0"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <button
                        onClick={onOpenSettings}
                        className="mt-3 w-full py-2 px-3 bg-white/60 hover:bg-white/90 backdrop-blur-sm rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1 shadow-sm border border-white/50 text-slate-700"
                    >
                        前往设置开启
                        <ArrowRight className="h-3 w-3 opacity-70" />
                    </button>
                </div>
            </div>
        </div>
    )
}
