'use client'

/**
 * DashboardOverview - The main calendar/task view for the workbench
 * 
 * This component provides two views:
 * 1. My Tasks - A list view of all assigned tasks
 * 2. Timeline - A calendar/timeline view of scheduled tasks
 */

import * as React from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import {
    getFilteredDashboardData,
    getFilteredTasks,
    getCrossWorkspaceProjects,
    getWorkspacesWithRole,
    type FilteredDashboardData,
    type CrossWorkspaceProject,
    type MyTask,
    type WorkspaceInfo,
} from '@/app/actions/dashboard'
import {
    GreetingSection,
    DailyTimeline,
} from '@/components/dashboard'
import { useUIStore } from '@/stores/ui-store'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { BarChart3, List, Inbox, Calendar, ListTodo } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { MyTasksView } from './views/my-tasks-view'
import { doesTaskIntersectDisplayedDates } from '@/lib/task-schedule'
import { splitTasksForTimeline } from '@/lib/task-timeline'



// ============================================
// Dashboard Overview Component
// ============================================

interface DashboardOverviewProps {
    projectId: string | null
    isFocused?: boolean
}

export function DashboardOverview({ projectId, isFocused = true }: DashboardOverviewProps) {
    const {
        selectedDate: storedDate,
        setSelectedDate,
        showDashboardTodo,
        toggleDashboardTodo,
        isDualDayView,
        isListView,
        toggleListView,
        setInboxTaskCount,
        setAiContext, // Destructure setAiContext
        getCurrentWorkspaceId,
    } = useUIStore()

    // Context for Dashboard
    React.useEffect(() => {
        if (!isFocused) return

        if (projectId) {
            setAiContext('project', projectId, { projectId, mode: 'overview' })
        } else {
            // For main dashboard view, use 'dashboard' or 'global'
            // If there's a specific 'dashboard' context type use that, otherwise global
            setAiContext('global')
        }

        return () => {
            if (isFocused) {
                setAiContext('global')
            }
        }
    }, [setAiContext, projectId, isFocused])

    const [tasks, setTasks] = React.useState<MyTask[]>([])
    const [unscheduledTasks, setUnscheduledTasks] = React.useState<MyTask[]>([])
    const [completedTasks, setCompletedTasks] = React.useState<MyTask[]>([])
    const [dashboardData, setDashboardData] = React.useState<FilteredDashboardData | null>(null)
    const [projects, setProjects] = React.useState<CrossWorkspaceProject[]>([])
    const [workspaces, setWorkspaces] = React.useState<WorkspaceInfo[]>([])

    // 筛选状态：workspaceId 为 null 表示全部，projectId 为 null 表示该 workspace 下所有项目
    const [filterWorkspaceId, setFilterWorkspaceId] = React.useState<string | null>(null)
    const [filterProjectId, setFilterProjectId] = React.useState<string | null>(null)
    const [filterMenuOpen, setFilterMenuOpen] = React.useState(false)

    // Ensure selectedDate is a Date object (zustand persist serializes dates)
    const selectedDate = React.useMemo(() => {
        if (storedDate instanceof Date) return storedDate
        if (typeof storedDate === 'string') return new Date(storedDate)
        return new Date()
    }, [storedDate])

    const [loading, setLoading] = React.useState(true)

    // 当前视图 Tab 状态
    const [activeView, setActiveView] = React.useState<'tasks' | 'timeline'>('tasks')
    const workspaceId = getCurrentWorkspaceId()

    useOperationScope({
        workspaceId,
        surface: 'dashboard',
        subView: activeView,
        rootEntity: workspaceId ? {
            type: 'workspace',
            id: workspaceId,
        } : undefined,
        focusedEntity: projectId ? {
            type: 'project',
            id: projectId,
        } : undefined,
        surfaceState: {
            filterWorkspaceId: filterWorkspaceId || undefined,
            filterProjectId: filterProjectId || undefined,
            selectedDate: selectedDate.toISOString(),
        },
        enabled: isFocused,
    })

    // Refresh data function
    const refreshData = React.useCallback(async () => {
        try {
            const [filteredData, myTasks, allProjects, allWorkspaces] = await Promise.all([
                getFilteredDashboardData(filterProjectId || undefined),
                getFilteredTasks(filterProjectId || undefined, filterWorkspaceId || undefined),
                getCrossWorkspaceProjects(),
                getWorkspacesWithRole(),
            ])

            // Separate tasks by type - API 已经按 workspaceId 过滤了
            const { scheduled, unscheduled, completed } = splitTasksForTimeline(myTasks)

            setTasks(scheduled)
            setUnscheduledTasks(unscheduled)
            setCompletedTasks(completed)
            setDashboardData(filteredData)
            setProjects(allProjects)
            setWorkspaces(allWorkspaces)
            // 侧边栏徽标使用真正的收件箱任务数量（无项目任务），避免与“待安排任务”混淆
            setInboxTaskCount(myTasks.filter(task => task.projectId === null).length)
        } catch (error) {
            console.error('Failed to load dashboard data:', error)
        } finally {
            setLoading(false)
        }
    }, [projectId, filterWorkspaceId, filterProjectId, setInboxTaskCount])

    // Load data
    React.useEffect(() => {
        setLoading(true)
        refreshData()
    }, [refreshData])

    // Listen for AI task creation refresh events
    React.useEffect(() => {
        if (typeof window === 'undefined') return

        const handleRefreshTasks = async () => {
            try {
                const myTasks = await getFilteredTasks(filterProjectId || undefined, filterWorkspaceId || undefined)
                const { scheduled, unscheduled, completed } = splitTasksForTimeline(myTasks)

                setTasks(scheduled)
                setUnscheduledTasks(unscheduled)
                setCompletedTasks(completed)
                // 侧边栏徽标使用真正的收件箱任务数量（无项目任务），避免与“待安排任务”混淆
                setInboxTaskCount(myTasks.filter(task => task.projectId === null).length)
            } catch (error) {
                console.error('Failed to refresh tasks:', error)
            }
        }

        window.addEventListener('ai-refresh-tasks', handleRefreshTasks)
        return () => window.removeEventListener('ai-refresh-tasks', handleRefreshTasks)
    }, [filterProjectId, filterWorkspaceId, setInboxTaskCount])

    // Listen for project created events to refresh project list
    React.useEffect(() => {
        if (typeof window === 'undefined') return

        const handleProjectCreated = () => {
            console.log('[DashboardOverview] project-created event received, refreshing data')
            refreshData()
        }

        window.addEventListener('project-created', handleProjectCreated)
        return () => window.removeEventListener('project-created', handleProjectCreated)
    }, [refreshData])

    // Listen for highlight-task events (from document @mention click)
    React.useEffect(() => {
        if (typeof window === 'undefined') return

        const handleHighlightTask = async (event: CustomEvent<{ taskId: string; taskTitle?: string }>) => {
            const { taskId } = event.detail
            console.log('[DashboardOverview] highlight-task event received:', taskId)

            // Find the task in our data to get its date
            const allTasks = [...tasks, ...unscheduledTasks, ...completedTasks]
            const task = allTasks.find(t => t.id === taskId)

            if (task && task.startTime) {
                // Jump to the task's date
                const taskDate = new Date(task.startTime)
                useUIStore.getState().setSelectedDate(taskDate)
            }

            // Update URL to trigger highlight in DailyTimeline
            const url = new URL(window.location.href)
            url.searchParams.set('highlightTaskId', taskId)
            window.history.replaceState({}, '', url.toString())

            // Clean up the URL after highlight animation
            setTimeout(() => {
                const cleanUrl = new URL(window.location.href)
                cleanUrl.searchParams.delete('highlightTaskId')
                window.history.replaceState({}, '', cleanUrl.toString())
            }, 2500)
        }

        window.addEventListener('highlight-task', handleHighlightTask as unknown as EventListener)
        return () => window.removeEventListener('highlight-task', handleHighlightTask as unknown as EventListener)
    }, [tasks, unscheduledTasks, completedTasks])

    // Task time update handler
    const handleTaskUpdate = React.useCallback((taskId: string, startTime: Date, endTime: Date) => {
        setUnscheduledTasks(prev => prev.filter(t => t.id !== taskId))
        setTasks(prev => {
            const existingTask = prev.find(t => t.id === taskId)
            if (existingTask) {
                return prev.map(t =>
                    t.id === taskId
                        ? { ...t, startTime, endTime }
                        : t
                )
            }
            const unscheduledTask = unscheduledTasks.find(t => t.id === taskId)
            if (unscheduledTask) {
                return [...prev, { ...unscheduledTask, startTime, endTime }]
            }
            return prev
        })
    }, [unscheduledTasks])

    // Task status toggle handler
    const handleTaskComplete = React.useCallback((taskId: string, newStatus: MyTask['status']) => {
        const taskInTasks = tasks.find(t => t.id === taskId)
        const taskInUnscheduled = unscheduledTasks.find(t => t.id === taskId)
        const taskInCompleted = completedTasks.find(t => t.id === taskId)
        const task = taskInTasks || taskInUnscheduled || taskInCompleted
        if (!task) return

        const isUndo = newStatus !== 'DONE'

        if (isUndo) {
            setCompletedTasks(prev => prev.filter(t => t.id !== taskId))
            const updatedTask = { ...task, status: newStatus }
            if (task.startTime) {
                setTasks(prev => {
                    if (prev.some(t => t.id === taskId)) {
                        return prev.map(t => t.id === taskId ? updatedTask : t)
                    }
                    return [...prev, updatedTask]
                })
            } else {
                setUnscheduledTasks(prev => {
                    if (prev.some(t => t.id === taskId)) {
                        return prev.map(t => t.id === taskId ? updatedTask : t)
                    }
                    return [...prev, updatedTask]
                })
            }
        } else {
            setTasks(prev => prev.map(t =>
                t.id === taskId ? { ...t, status: newStatus } : t
            ))
            setUnscheduledTasks(prev => prev.map(t =>
                t.id === taskId ? { ...t, status: newStatus } : t
            ))
            setCompletedTasks(prev => {
                if (prev.some(t => t.id === taskId)) return prev
                return [...prev, { ...task, status: 'DONE' as const }]
            })
        }
    }, [tasks, unscheduledTasks, completedTasks])

    // Task creation handler
    const handleTaskCreate = React.useCallback((task: MyTask) => {
        if (task.startTime) {
            setTasks(prev => [...prev, task])
        } else {
            setUnscheduledTasks(prev => [...prev, task])
        }
    }, [])

    // Filter tasks based on workspace and project selection
    const filteredTasks = React.useMemo(() => {
        let result = tasks
        if (filterWorkspaceId) {
            result = result.filter(task => {
                const taskProject = projects.find(p => p.id === task.projectId)
                return taskProject?.workspaceId === filterWorkspaceId || !task.projectId
            })
        }
        if (filterProjectId) {
            result = result.filter(task => task.projectId === filterProjectId)
        }
        return result
    }, [tasks, filterWorkspaceId, filterProjectId, projects])

    const filteredUnscheduledTasks = React.useMemo(() => {
        let result = unscheduledTasks
        if (filterWorkspaceId) {
            result = result.filter(task => {
                const taskProject = projects.find(p => p.id === task.projectId)
                return taskProject?.workspaceId === filterWorkspaceId || !task.projectId
            })
        }
        if (filterProjectId) {
            result = result.filter(task => task.projectId === filterProjectId)
        }
        return result
    }, [unscheduledTasks, filterWorkspaceId, filterProjectId, projects])

    const filteredCompletedTasks = React.useMemo(() => {
        let result = completedTasks
        if (filterWorkspaceId) {
            result = result.filter(task => {
                const taskProject = projects.find(p => p.id === task.projectId)
                return taskProject?.workspaceId === filterWorkspaceId || !task.projectId
            })
        }
        if (filterProjectId) {
            result = result.filter(task => task.projectId === filterProjectId)
        }
        return result
    }, [completedTasks, filterWorkspaceId, filterProjectId, projects])

    // 获取当前选中 workspace 下的项目列表
    const workspaceProjects = React.useMemo(() => {
        if (!filterWorkspaceId) return projects
        return projects.filter(p => p.workspaceId === filterWorkspaceId)
    }, [projects, filterWorkspaceId])

    // 获取当前筛选标签
    const filterLabel = React.useMemo(() => {
        if (!filterWorkspaceId && !filterProjectId) return '全部'
        if (filterProjectId) {
            const project = projects.find(p => p.id === filterProjectId)
            return project?.name || '项目'
        }
        if (filterWorkspaceId) {
            const workspace = workspaces.find(w => w.id === filterWorkspaceId)
            return workspace?.name || '团队'
        }
        return '全部'
    }, [filterWorkspaceId, filterProjectId, projects, workspaces])

    // 计算当前有效的 workspaceId (用于任务创建)
    const effectiveWorkspaceId = React.useMemo(() => {
        if (filterWorkspaceId) return filterWorkspaceId
        if (filterProjectId) {
            const project = projects.find(p => p.id === filterProjectId)
            if (project) return project.workspaceId
        }
        // 如果没有筛选，默认使用第一个工作区
        return workspaces.length > 0 ? workspaces[0].id : undefined
    }, [filterWorkspaceId, filterProjectId, projects, workspaces])

    if (loading) {
        return (
            <div className="h-full flex flex-col">
                <div className="flex items-center justify-between px-4 py-2 border-b border-border/40 shrink-0">
                    <div className="h-6 w-32 bg-muted/30 rounded animate-pulse" />
                    <div className="flex gap-1">
                        <div className="h-8 w-8 bg-muted/30 rounded animate-pulse" />
                        <div className="h-8 w-8 bg-muted/30 rounded animate-pulse" />
                    </div>
                </div>
                <div className="flex-1 flex flex-col p-4 space-y-4 overflow-hidden">
                    <div className="grid grid-cols-3 gap-3 shrink-0">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="h-20 bg-muted/30 rounded-lg animate-pulse" />
                        ))}
                    </div>
                    <div className="flex-1 bg-muted/30 rounded-lg animate-pulse" />
                </div>
            </div>
        )
    }

    return (
        <div className="h-full flex flex-col" key={projectId || 'all'}>
            {/* Header with Tab Navigation */}
            <div className="flex h-12 items-center justify-between px-4 border-b border-border/40 shrink-0">
                <Tabs value={activeView} onValueChange={(v) => setActiveView(v as 'tasks' | 'timeline')}>
                    <TabsList>
                        <TabsTrigger value="tasks" className="gap-1.5">
                            <ListTodo className="h-4 w-4" />
                            <span className="text-sm">我的任务</span>
                        </TabsTrigger>
                        <TabsTrigger value="timeline" className="gap-1.5">
                            <Calendar className="h-4 w-4" />
                            <span className="text-sm">日程</span>
                        </TabsTrigger>
                    </TabsList>
                </Tabs>
            </div>

            {/* Content based on active tab */}
            {activeView === 'tasks' ? (
                <div className="flex-1 overflow-hidden">
                    <MyTasksView isFocused={isFocused} />
                </div>
            ) : (
                <div className="flex-1 flex flex-col p-4 space-y-4 overflow-hidden">
                    <GreetingSection />

                    {/* Timeline */}
                    <div className="flex-1 min-h-0">
                        <DailyTimeline
                            isListView={isListView}
                            tasks={filteredTasks.filter(task => {
                                if (!task.startTime) return false
                                return doesTaskIntersectDisplayedDates(task, selectedDate, isDualDayView)
                            })}
                            inboxTasks={showDashboardTodo ? filteredUnscheduledTasks : []}
                            completedTasks={filteredCompletedTasks.filter(task => {
                                if (!task.startTime && !task.dueDate) return true
                                return doesTaskIntersectDisplayedDates(task, selectedDate, isDualDayView)
                            })}
                            selectedDate={selectedDate}
                            onDateChange={setSelectedDate}
                            onTaskUpdate={handleTaskUpdate}
                            onTaskComplete={handleTaskComplete}
                            onTaskCreate={handleTaskCreate}
                            onRefresh={refreshData}
                            showTodoPanel={showDashboardTodo}
                            projects={workspaceProjects.map(p => ({ id: p.id, name: p.name, color: p.color }))}
                            selectedProjectId={filterProjectId ?? undefined}
                            workspaceId={effectiveWorkspaceId}
                            toolbarActions={
                                <>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant={isListView ? "secondary" : "ghost"}
                                                size="icon"
                                                className="h-7 w-7"
                                                onClick={toggleListView}
                                            >
                                                {isListView ? <BarChart3 className="h-4 w-4 rotate-90" /> : <List className="h-4 w-4" />}
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom">
                                            {isListView ? '切换到日程' : '切换到列表视图'}
                                        </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant={showDashboardTodo ? "secondary" : "ghost"}
                                                size="icon"
                                                className="h-7 w-7"
                                                onClick={toggleDashboardTodo}
                                            >
                                                <Inbox className="h-4 w-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom">
                                            {showDashboardTodo ? '隐藏待安排任务' : '显示待安排任务'}
                                        </TooltipContent>
                                    </Tooltip>
                                </>
                            }
                        />
                    </div>
                </div>
            )}
        </div>
    )
}

export default DashboardOverview
