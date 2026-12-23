'use client'

import { isDashboardViewAvailable } from '@/lib/optional-features'
import * as React from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { X, PanelRightOpen } from 'lucide-react'
import { MyTasksView } from '@/components/workbench/views/my-tasks-view'
import { useWorkbenchStore } from '@/stores/workbench-store'
import { useUIStore } from '@/stores/ui-store'
import { usePlanningSessionStore } from '@/stores/planning-session-store'
import { WorkbenchBreadcrumb } from './workbench-breadcrumb'
import { RightPanelContent } from './right-panel-content'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { cn } from '@/lib/utils'
import { markStartup, measureStartup } from '@/lib/startup-performance'
import type { MyTask } from '@/app/actions/dashboard'
import type { SettingsTab } from '@/components/settings/tabs'
import {
    ResizablePanelGroup,
    ResizablePanel,
    ResizableHandle,
} from '@/components/ui/resizable'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'

// Lazy load workspace components for better performance
const DashboardOverview = React.lazy(() =>
    import('@/components/workbench/dashboard-overview').then(m => ({ default: m.DashboardOverview }))
)
const ProjectWorkspace = React.lazy(() =>
    import('@/components/project/workspace/project-workspace').then(m => ({ default: m.ProjectWorkspace }))
)
const DocumentWorkspace = React.lazy(() =>
    import('@/components/docs/document-workspace').then(m => ({ default: m.DocumentWorkspace }))
)
const EnterpriseLibraryWorkspace = React.lazy(() =>
    import('@/components/enterprise-library/enterprise-library-workspace').then(m => ({ default: m.EnterpriseLibraryWorkspace }))
)
const ClientsWorkspace = React.lazy(() =>
    import('@/components/clients/clients-workspace').then(m => ({ default: m.ClientsWorkspace }))
)
const NewProjectWorkspace = React.lazy(() =>
    import('@/components/project/workspace/new-project-workspace').then(m => ({ default: m.NewProjectWorkspace }))
)
const ProjectsView = React.lazy(() =>
    import('@/components/project/projects-view').then(m => ({ default: m.ProjectsView }))
)
const NotificationsView = React.lazy(() =>
    import('@/components/workbench/views/notifications-view').then(m => ({ default: m.NotificationsView }))
)
const DocsExplorer = React.lazy(() =>
    import('@/components/workbench/views/docs-explorer').then(m => ({ default: m.DocsExplorer }))
)
const WeeklyPlanView = React.lazy(() =>
    import('@/components/workbench/views/weekly-plan-view').then(m => ({ default: m.WeeklyPlanView }))
)
const AiExecutionView = React.lazy(() =>
    import('@/components/workbench/views/ai-execution-view').then(m => ({ default: m.AiExecutionView }))
)
const TaskDetailView = React.lazy(() =>
    import('@/components/workbench/views/task-detail-view').then(m => ({ default: m.TaskDetailView }))
)
const WelcomeView = React.lazy(() =>
    import('@/components/workbench/views/welcome-view').then(m => ({ default: m.WelcomeView }))
)
const SettingsPage = React.lazy(() =>
    import('@/components/settings/settings-page').then(m => ({ default: m.SettingsPage }))
)
const PlanningWorkspaceOverlay = React.lazy(() =>
    import('@/components/project/planning-workspace-overlay').then(m => ({ default: m.PlanningWorkspaceOverlay }))
)

// ============================================
// Loading Fallback
// ============================================
const WORKSPACE_BOOTSTRAP_CACHE_VERSION = 1
const WORKSPACE_BOOTSTRAP_CACHE_KEY = `startnoow:workspace-bootstrap:v${WORKSPACE_BOOTSTRAP_CACHE_VERSION}`
const WORKSPACE_BOOTSTRAP_CACHE_TTL_MS = 1000 * 60 * 60 * 24
const WORKSPACE_SCOPED_VIEWS = new Set([
    'projects',
    'enterprise-library',
    'clients',
    'docs',
    'weekly-plan',
    'ai-execution',
])
const WORKSPACE_RESOURCE_PARAMS = [
    'projectId',
    'cycleId',
    'expandFolder',
    'folderId',
    'folderName',
    'isNew',
]

type WorkspaceBootstrapTeam = {
    id: string
    name: string
    role: string
    slug?: string | null
    avatar?: string
}

type WorkspaceBootstrapResponse = {
    userId: string
    workspaces?: WorkspaceBootstrapTeam[]
    workspaceId: string | null
    workspace?: WorkspaceBootstrapTeam | null
    isPersonal?: boolean
}

type AppBootstrapResponse = WorkspaceBootstrapResponse & {
    initialTasks?: {
        userId: string
        workspaceId: string
        tab: 'assigned' | 'inbox' | 'all'
        tasks: MyTask[]
        fetchedAt?: string
    } | null
}

type StoredWorkspaceBootstrap = {
    cachedAt: number
    data: WorkspaceBootstrapResponse
}

function LoadingFallback() {
    return (
        <div className="flex h-full items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
    )
}

function PlanningOverlayFallback() {
    return (
        <div className="absolute inset-0 z-20 bg-background">
            <div className="flex h-12 items-center border-b border-border/70 px-4">
                <div className="h-7 w-7 rounded-md bg-muted" />
                <div className="ml-3 h-4 w-36 rounded bg-muted" />
            </div>
            <div className="grid h-[calc(100%-3rem)] grid-cols-[minmax(0,1fr)_300px] overflow-hidden">
                <div className="px-8 py-8">
                    <div className="h-8 w-72 rounded bg-muted" />
                    <div className="mt-4 h-3 w-full max-w-2xl rounded bg-muted/70" />
                    <div className="mt-8 space-y-4">
                        <div className="h-20 rounded-md border border-border/70 bg-card" />
                        <div className="h-20 rounded-md border border-border/70 bg-card" />
                    </div>
                </div>
                <div className="border-l border-border/70 bg-muted/20 p-5">
                    <div className="h-4 w-24 rounded bg-muted" />
                    <div className="mt-6 h-1.5 rounded bg-muted" />
                </div>
            </div>
        </div>
    )
}

function isSameWorkspaceContext(
    left: ReturnType<typeof useUIStore.getState>['currentContext'],
    right: ReturnType<typeof useUIStore.getState>['currentContext']
): boolean {
    if (left.type !== right.type) {
        return false
    }

    if (left.type === 'TEAM' && right.type === 'TEAM') {
        return left.workspaceId === right.workspaceId
            && left.workspaceName === right.workspaceName
            && left.role === right.role
    }

    return left.workspaceId === right.workspaceId
        && left.workspaceName === right.workspaceName
}

function isWorkspaceBootstrapLike(value: unknown): value is WorkspaceBootstrapResponse {
    if (!value || typeof value !== 'object') return false
    const data = value as Partial<WorkspaceBootstrapResponse>
    return typeof data.userId === 'string' && Array.isArray(data.workspaces)
}

function readStoredWorkspaceBootstrap(): WorkspaceBootstrapResponse | null {
    if (typeof window === 'undefined') return null

    try {
        const raw = window.localStorage.getItem(WORKSPACE_BOOTSTRAP_CACHE_KEY)
        if (!raw) return null

        const stored = JSON.parse(raw) as StoredWorkspaceBootstrap
        if (
            !stored ||
            typeof stored.cachedAt !== 'number' ||
            Date.now() - stored.cachedAt > WORKSPACE_BOOTSTRAP_CACHE_TTL_MS ||
            !isWorkspaceBootstrapLike(stored.data)
        ) {
            return null
        }

        return stored.data
    } catch {
        return null
    }
}

function writeStoredWorkspaceBootstrap(data: WorkspaceBootstrapResponse) {
    if (typeof window === 'undefined') return

    try {
        window.localStorage.setItem(
            WORKSPACE_BOOTSTRAP_CACHE_KEY,
            JSON.stringify({
                cachedAt: Date.now(),
                data,
            } satisfies StoredWorkspaceBootstrap)
        )
    } catch {
        // localStorage can be unavailable or full; server bootstrap remains authoritative.
    }
}

function selectWorkspaceContext(
    currentContext: ReturnType<typeof useUIStore.getState>['currentContext'],
    teams: WorkspaceBootstrapTeam[],
    bootstrapWorkspace?: WorkspaceBootstrapTeam | null,
    bootstrapWorkspaceId?: string | null
) {
    if (bootstrapWorkspace) {
        const defaultExists = teams.some((team) => team.id === bootstrapWorkspaceId)
        if (defaultExists) {
            return {
                type: 'TEAM',
                workspaceId: bootstrapWorkspace.id,
                workspaceName: bootstrapWorkspace.name,
                role: bootstrapWorkspace.role,
            } as const
        }
    }

    const currentWsId = currentContext.workspaceId
    const currentExists = teams.some((team) => team.id === currentWsId)
    if (currentExists && currentContext.type === 'TEAM') {
        return currentContext
    }

    if (teams.length > 0) {
        const firstTeam = teams[0]
        return {
            type: 'TEAM',
            workspaceId: firstTeam.id,
            workspaceName: firstTeam.name,
            role: firstTeam.role,
        } as const
    }

    return { type: 'PERSONAL' } as const
}

function normalizeBootstrapTeams(teams: WorkspaceBootstrapTeam[]) {
    return teams.map((team) => ({
        id: team.id,
        name: team.name,
        role: team.role,
        slug: team.slug ?? undefined,
        avatar: team.avatar,
    }))
}

// ============================================
// Stable empty callbacks (避免无限渲染循环)
// ============================================
const noop = () => { }

// ============================================
// Main Content Panel
// ============================================

interface MainContentProps {
    view: string
    id?: string
    searchParams: URLSearchParams
    workspaceId?: string | null
    initialTasks?: AppBootstrapResponse['initialTasks']
}

function MainContent({ view, id, searchParams, workspaceId, initialTasks }: MainContentProps) {
    const router = useRouter()
    const expandFolder = searchParams.get('expandFolder')
    const weeklyPlanCycleId = searchParams.get('cycleId') || undefined

    const currentContext = useUIStore((state) => state.currentContext)
    const planningSession = usePlanningSessionStore((state) => state.session)
    const shouldShowPlanningOverlay = Boolean(
        planningSession
        && planningSession.status !== 'PAUSED'
        && planningSession.status !== 'APPLIED'
        && planningSession.status !== 'DISCARDED'
        && planningSession.status !== 'IDLE'
    )

    // 处理项目点击 - 导航到项目详情页
    const handleProjectClick = React.useCallback((projectId: string) => {
        router.push(`/dashboard?view=project&id=${projectId}`)
    }, [router])

    // 处理文档点击 - 导航到文档详情页
    const handleDocClick = React.useCallback((docId: string, title?: string, folderId?: string, folderName?: string, isNew?: boolean) => {
        const params = new URLSearchParams()
        params.set('view', 'doc')
        params.set('id', docId)

        if (folderId) params.set('folderId', folderId)
        if (folderName) params.set('folderName', encodeURIComponent(folderName))
        if (isNew) params.set('isNew', 'true')

        router.push(`/dashboard?${params.toString()}`)
    }, [router])

    // 处理文档删除 - 导航回文档列表
    const handleDocDelete = React.useCallback(() => {
        const wsId = currentContext?.type === 'PERSONAL' ? 'personal' : currentContext?.workspaceId
        if (wsId) {
            const folderId = searchParams.get('folderId')
            const params = new URLSearchParams()
            params.set('view', 'docs')
            params.set('id', wsId)

            if (folderId) {
                params.set('expandFolder', folderId)
            }

            router.push(`/dashboard?${params.toString()}`)
        } else {
            router.push('/dashboard?view=my-tasks')
        }
    }, [router, searchParams, currentContext])

    useOperationScope({
        workspaceId,
        surface: 'new-project',
        rootEntity: workspaceId ? {
            type: 'workspace',
            id: workspaceId,
        } : undefined,
        focusedEntity: planningSession?.projectId ? {
            type: 'project',
            id: planningSession.projectId,
            name: planningSession.title,
        } : undefined,
        surfaceState: {
            mode: planningSession?.applyMode ?? 'create_new',
            planningSessionStatus: planningSession?.status,
            planningSessionId: planningSession?.id,
        },
        enabled: Boolean(
            workspaceId
            && planningSession
            && planningSession.status !== 'PAUSED'
            && planningSession.status !== 'APPLIED'
            && planningSession.status !== 'DISCARDED'
            && planningSession.status !== 'IDLE'
        ),
    })

    return (
        <div className="relative h-full min-h-0">
            <React.Suspense fallback={<LoadingFallback />}>
            {/* 任务页面（默认首页） */}
            {(view === 'my-tasks' || view === 'dashboard' || !view) && (
                <MyTasksView isFocused={true} initialTasks={initialTasks} />
            )}

            {/* 日历视图 */}
            {view === 'calendar' && (
                <DashboardOverview projectId={null} isFocused={true} />
            )}

            {/* Project */}
            {view === 'project' && id && (
                <ProjectWorkspace
                    key={id}
                    projectId={id}
                    onDocOpen={handleDocClick}
                    onTitleChange={noop}
                    isFocused={true}
                />
            )}

            {/* Document */}
            {view === 'doc' && id && (
                <DocumentWorkspace
                    key={id}
                    docId={id}
                    onTitleChange={noop}
                    onDelete={handleDocDelete}
                    isFocused={true}
                />
            )}

            {/* Enterprise Library */}
            {view === 'enterprise-library' && id && (
                <EnterpriseLibraryWorkspace key={id} workspaceId={id} isFocused={true} />
            )}

            {/* Clients */}
            {view === 'clients' && id && (
                <ClientsWorkspace key={id} workspaceId={id} isFocused={true} />
            )}

            {/* New Project */}
            {view === 'new-project' && (
                <NewProjectWorkspace />
            )}

            {/* Projects List */}
            {view === 'projects' && id && (
                <ProjectsView
                    key={id}
                    workspaceId={id}
                    onProjectClick={handleProjectClick}
                />
            )}

            {/* Notifications */}
            {view === 'notifications' && (
                <NotificationsView />
            )}

            {/* Docs Explorer */}
            {view === 'docs' && id && (
                <DocsExplorer
                    key={id}
                    workspaceId={id}
                    initialExpandFolder={expandFolder || undefined}
                    onDocClick={handleDocClick}
                />
            )}

            {/* Weekly Plan */}
            {view === 'weekly-plan' && (
                <WeeklyPlanView
                    key={workspaceId ?? 'no-workspace'}
                    workspaceId={workspaceId ?? undefined}
                    routeId={id}
                    cycleId={weeklyPlanCycleId}
                />
            )}

            {/* AI Execution */}
            {view === 'ai-execution' && (
                <AiExecutionView
                    key={id ?? 'no-workspace'}
                    workspaceId={id}
                />
            )}

            {/* Settings */}
            {view === 'settings' && (
                <SettingsPage defaultTab={(searchParams.get('tab') || undefined) as SettingsTab | undefined} />
            )}

            {/* Task Detail */}
            {view === 'task-detail' && id && (
                <TaskDetailView
                    taskId={id}
                />
            )}
            </React.Suspense>
            {shouldShowPlanningOverlay && (
                <React.Suspense fallback={<PlanningOverlayFallback />}>
                    <PlanningWorkspaceOverlay workspaceId={workspaceId ?? null} />
                </React.Suspense>
            )}
        </div>
    )
}

// ============================================
// Workbench Layout
// ============================================

export function WorkbenchLayout() {
    const searchParams = useSearchParams()
    const router = useRouter()
    // 使用选择器避免不必要的重新渲染
    const currentContext = useUIStore((state) => state.currentContext)
    const setAvailableTeams = useUIStore((state) => state.setAvailableTeams)
    const switchContext = useUIStore((state) => state.switchContext)
    const {
        isRightPanelOpen,
        rightPanelContent,
        rightPanelSize,
        closeRightPanel,
        toggleRightPanel,
        setRightPanelSize,
    } = useWorkbenchStore()
    const [isInitialized, setIsInitialized] = React.useState(false)
    const [initialTasks, setInitialTasks] = React.useState<AppBootstrapResponse['initialTasks']>(null)
    const latestContextRef = React.useRef(currentContext)

    React.useEffect(() => {
        latestContextRef.current = currentContext
    }, [currentContext])

    // 应用启动时从后端获取最新的工作空间数据
    React.useEffect(() => {
        let cancelled = false

        const applyBootstrap = (data: WorkspaceBootstrapResponse) => {
            const teams = normalizeBootstrapTeams(data.workspaces ?? [])
            setAvailableTeams(teams)

            const nextContext = selectWorkspaceContext(
                latestContextRef.current,
                teams,
                data.workspace,
                data.workspaceId
            )

            if (!isSameWorkspaceContext(latestContextRef.current, nextContext)) {
                switchContext(nextContext)
                latestContextRef.current = nextContext
            }
        }

        const cachedBootstrap = readStoredWorkspaceBootstrap()
        if (cachedBootstrap) {
            markStartup('workspace-bootstrap:cache-hit')
            applyBootstrap(cachedBootstrap)
            setIsInitialized(true)
        }

        const initWorkspaces = async () => {
            markStartup('workspace-bootstrap:fetch:start')
            try {
                const taskTab = useUIStore.getState().getPageTab('my-tasks', 'assigned')
                const response = await fetch(`/api/app/bootstrap?taskTab=${encodeURIComponent(taskTab)}`, { cache: 'no-store' })
                if (!response.ok) {
                    throw new Error(`Failed to fetch app bootstrap: ${response.status}`)
                }

                const bootstrap = await response.json() as AppBootstrapResponse

                if (cancelled) return

                applyBootstrap(bootstrap)
                setInitialTasks(bootstrap.initialTasks ?? null)
                writeStoredWorkspaceBootstrap(bootstrap)
            } catch (error) {
                console.error('Failed to initialize workspaces:', error)
            } finally {
                if (!cancelled) {
                    setIsInitialized(true)
                    markStartup('workspace-bootstrap:fetch:end')
                    measureStartup('workspace-bootstrap:fetch', 'workspace-bootstrap:fetch:start', 'workspace-bootstrap:fetch:end')
                }
            }
        }

        void initWorkspaces()

        return () => {
            cancelled = true
        }
    }, [setAvailableTeams, switchContext])

    // Parse current view from URL
    const requestedView = searchParams.get('view') || 'my-tasks'
    const view = isDashboardViewAvailable(requestedView) ? requestedView : 'my-tasks'
    // 对于需要 workspaceId 的视图，如果 URL 中没有 id，则使用 currentContext.workspaceId
    const urlId = searchParams.get('id')
    const projectId = searchParams.get('projectId') // 星标项目使用 projectId 参数
    const currentWorkspaceId = currentContext.workspaceId ?? null
    // project 视图优先使用 projectId（星标项目），然后使用 id
    const routeId = (view === 'project' ? (projectId || urlId) : urlId) || (WORKSPACE_SCOPED_VIEWS.has(view) ? currentWorkspaceId : undefined)
    const id = routeId ?? undefined
    const hasWorkspace = Boolean(currentWorkspaceId)
    const workspaceRouteMismatch = Boolean(
        isInitialized
        && hasWorkspace
        && WORKSPACE_SCOPED_VIEWS.has(view)
        && urlId
        && urlId !== currentWorkspaceId
    )
    const showRightPanel = view !== 'settings' && isRightPanelOpen && rightPanelContent

    // Handle panel resize
    const handlePanelResize = React.useCallback((sizes: number[]) => {
        if (sizes.length >= 2) {
            setRightPanelSize(sizes[1])
        }
    }, [setRightPanelSize])

    React.useEffect(() => {
        if (!workspaceRouteMismatch || !currentWorkspaceId) return

        const params = new URLSearchParams(searchParams.toString())
        params.set('view', view)
        params.set('id', currentWorkspaceId)
        WORKSPACE_RESOURCE_PARAMS.forEach((param) => params.delete(param))
        router.replace(`/dashboard?${params.toString()}`)
    }, [currentWorkspaceId, router, searchParams, view, workspaceRouteMismatch])

    // 等待初始化完成
    if (!isInitialized || workspaceRouteMismatch) {
        return <LoadingFallback />
    }

    // 如果没有工作空间，显示欢迎页面
    if (!hasWorkspace) {
        return (
            <div className="flex h-full flex-col overflow-hidden">
                <React.Suspense fallback={<LoadingFallback />}>
                    <WelcomeView />
                </React.Suspense>
            </div>
        )
    }

    return (
        <div className="flex h-full flex-col overflow-hidden">
            {/* 主内容区域 */}
            {showRightPanel ? (
                <ResizablePanelGroup
                    orientation="horizontal"
                    onLayoutChange={(layout) => {
                        // layout 是 Record<string, number>
                        const sizes = Object.values(layout)
                        handlePanelResize(sizes)
                    }}
                    className="flex-1"
                >
                    {/* 主面板（左侧） */}
                    <ResizablePanel
                        defaultSize={100 - rightPanelSize}
                        minSize={30}
                        className="flex min-w-0 flex-col overflow-hidden"
                    >
                        {/* 面包屑导航 */}
                        {view !== 'settings' && <WorkbenchBreadcrumb view={view} id={id} searchParams={searchParams} />}

                        {/* 主内容 */}
                        <div className="flex-1 min-w-0 overflow-hidden">
                            <MainContent view={view} id={id} searchParams={searchParams} workspaceId={currentWorkspaceId} initialTasks={initialTasks} />
                        </div>
                    </ResizablePanel>

                    {/* 分隔线 - 增强可视性和点击区域 */}
                    <ResizableHandle
                        withHandle
                        className="w-2 bg-transparent hover:bg-primary/10 transition-colors data-[resize-handle-active]:bg-primary/20"
                    />

                    {/* 右侧辅助面板（Artifacts） */}
                    <ResizablePanel
                        defaultSize={rightPanelSize}
                        minSize={20}
                        maxSize={75}
                        className="flex flex-col overflow-hidden border-l border-border/40"
                    >
                        {/* 右侧面板头部 */}
                        <div className="flex h-10 items-center justify-between border-b border-border/40 bg-muted/20 px-3">
                            <span className="text-sm font-medium truncate">
                                {rightPanelContent.title || 'Artifact'}
                            </span>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <button
                                        type="button"
                                        onClick={closeRightPanel}
                                        className="flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom">关闭面板</TooltipContent>
                            </Tooltip>
                        </div>

                        {/* 右侧面板内容 - 增加最小宽度防止内容挤压 */}
                        <div className="flex-1 overflow-auto">
                            <div className="min-w-[320px] h-full">
                                <RightPanelContent content={rightPanelContent} />
                            </div>
                        </div>
                    </ResizablePanel>
                </ResizablePanelGroup>
            ) : (
                /* 单面板模式 */
                <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                    {/* 面包屑导航 */}
                    {view !== 'settings' && <WorkbenchBreadcrumb view={view} id={id} searchParams={searchParams} />}

                    {/* 主内容 */}
                    <div className="flex-1 min-w-0 overflow-hidden">
                        <MainContent view={view} id={id} searchParams={searchParams} workspaceId={currentWorkspaceId} initialTasks={initialTasks} />
                    </div>
                </div>
            )}

            {/* 右侧面板切换按钮（当有内容但已关闭时显示） */}
            {view !== 'settings' && !isRightPanelOpen && rightPanelContent && (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <button
                            type="button"
                            onClick={toggleRightPanel}
                            className={cn(
                                "fixed bottom-4 right-4 z-50",
                                "flex h-10 w-10 items-center justify-center rounded-full",
                                "bg-primary text-primary-foreground shadow-lg",
                                "hover:bg-primary/90 transition-colors"
                            )}
                        >
                            <PanelRightOpen className="h-5 w-5" />
                        </button>
                    </TooltipTrigger>
                    <TooltipContent side="left">打开辅助面板</TooltipContent>
                </Tooltip>
            )}
        </div>
    )
}

export default WorkbenchLayout
