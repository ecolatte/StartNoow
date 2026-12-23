'use client'

import * as React from 'react'
import { ChevronRight, Loader2, Plus } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { type TaskDetailReturnTrailItem } from '@/lib/navigation/task-detail'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ShortcutKeycap } from '@/components/ui/shortcut-keycap'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
    getWeeklyPlanOverview,
    getWeeklyPlanDetail,
    resolveWeeklyPlanShortcut,
    type WeeklyPlanDetailData,
    type WeeklyPlanOverviewData,
    type WeeklyPlanOverviewItem,
} from '@/app/actions/weekly-plan'
import { createWeeklyPlanPlaceholder } from '@/app/actions/cycle'
import { getWorkspaceAssignableMembers } from '@/app/actions/workspace'
import { createTask } from '@/app/actions/task'
import { getPersonalDailyRhythmPanel, type PersonalDailyRhythmPanelData } from '@/app/actions/rhythm'
import {
    mapWorkspaceAssignableMemberToOption,
    type WorkspaceAssignableMemberRecord,
} from '@/lib/assignable-members'
import {
    DailyOffsetTrajectory,
    PersonalDailyRhythmPanel,
    WeeklyPlanProgressRing,
    WeeklyPlanTaskList,
    WeeklyPlanTrendChart,
} from '@/components/cycles'
import { getWeekNumber } from '@/lib/weekly-plan'
import {
    TaskFormDialog,
    type TaskFormData,
    type Member,
} from '@/components/task'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { useUIStore } from '@/stores/ui-store'

interface WeeklyPlanViewProps {
    workspaceId?: string
    routeId?: string
    cycleId?: string
}

function HeaderPortal({ targetId, children }: { targetId: string; children: React.ReactNode }) {
    const [mounted, setMounted] = React.useState(false)

    React.useEffect(() => {
        setMounted(true)
        return () => setMounted(false)
    }, [])

    if (!mounted) return null

    const el = document.getElementById(targetId)
    if (!el) return null

    return createPortal(children, el)
}

function getDefaultWeeklyPlanTaskDates(cycle: WeeklyPlanDetailData['cycle']) {
    const now = new Date()
    const isCurrentWeek = cycle.startDate.getTime() <= now.getTime() && cycle.endDate.getTime() >= now.getTime()

    if (isCurrentWeek) {
        const startDate = new Date(now)
        startDate.setSeconds(0, 0)
        const dueDate = new Date(startDate)
        dueDate.setHours(startDate.getHours() + 1)
        return { startDate, dueDate }
    }

    const startDate = new Date(cycle.startDate)
    startDate.setHours(9, 0, 0, 0)
    const dueDate = new Date(cycle.startDate)
    dueDate.setHours(18, 0, 0, 0)
    return { startDate, dueDate }
}

async function safeGetPersonalDailyRhythmPanel(workspaceId: string, referenceDate?: Date) {
    try {
        return await getPersonalDailyRhythmPanel(workspaceId, referenceDate)
    } catch (error) {
        console.error('Failed to load daily rhythm panel:', error)
        return null
    }
}

export function WeeklyPlanView({ workspaceId, routeId, cycleId }: WeeklyPlanViewProps) {
    const router = useRouter()
    const { data: session } = useSession()
    const currentUserId = session?.user?.id
    const currentContext = useUIStore((state) => state.currentContext)
    const resolvedWorkspaceId = workspaceId || currentContext.workspaceId || null

    const [loading, setLoading] = React.useState(true)
    const [overviewData, setOverviewData] = React.useState<WeeklyPlanOverviewData | null>(null)
    const [detailData, setDetailData] = React.useState<WeeklyPlanDetailData | null>(null)
    const [dailyRhythmPanelData, setDailyRhythmPanelData] = React.useState<PersonalDailyRhythmPanelData | null>(null)
    const [dailyRhythmPanelLoading, setDailyRhythmPanelLoading] = React.useState(false)
    const [members, setMembers] = React.useState<Member[]>([])
    const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
    const [irsDetailOpen, setIRSDetailOpen] = React.useState(false)
    const [futurePlanDialogOpen, setFuturePlanDialogOpen] = React.useState(false)
    const [futurePlanDate, setFuturePlanDate] = React.useState('')
    const [creatingFuturePlan, setCreatingFuturePlan] = React.useState(false)
    const [shortcutEmpty, setShortcutEmpty] = React.useState<'current' | 'next' | null>(null)

    useOperationScope({
        workspaceId: resolvedWorkspaceId,
        surface: 'weekly-plan',
        subView: cycleId ? 'detail' : (routeId || 'overview'),
        rootEntity: resolvedWorkspaceId ? {
            type: 'workspace',
            id: resolvedWorkspaceId,
        } : undefined,
        surfaceState: {
            cycleId: cycleId || detailData?.cycle.id,
            shortcut: routeId,
        },
        enabled: Boolean(resolvedWorkspaceId),
    })

    const loadMembers = React.useCallback(async () => {
        if (!resolvedWorkspaceId) return

        const result = await getWorkspaceAssignableMembers(resolvedWorkspaceId)
        if (result.success && result.members) {
            setMembers((result.members as WorkspaceAssignableMemberRecord[]).map(mapWorkspaceAssignableMemberToOption))
        }
    }, [resolvedWorkspaceId])

    const loadOverview = React.useCallback(async () => {
        if (!resolvedWorkspaceId) return

        setDailyRhythmPanelLoading(true)
        try {
            const [data, panelData] = await Promise.all([
                getWeeklyPlanOverview(resolvedWorkspaceId),
                safeGetPersonalDailyRhythmPanel(resolvedWorkspaceId),
            ])
            setOverviewData(data)
            setDetailData(null)
            setDailyRhythmPanelData(panelData)
        } finally {
            setDailyRhythmPanelLoading(false)
        }
    }, [resolvedWorkspaceId])

    const loadDetail = React.useCallback(async (targetCycleId: string) => {
        if (!resolvedWorkspaceId) return

        setDailyRhythmPanelLoading(true)
        const data = await getWeeklyPlanDetail(targetCycleId)
        setDetailData(data)
        setOverviewData(null)
        if (!data) {
            setDailyRhythmPanelData(null)
            setDailyRhythmPanelLoading(false)
            return
        }

        try {
            const panelData = await safeGetPersonalDailyRhythmPanel(resolvedWorkspaceId, data.cycle.endDate)
            setDailyRhythmPanelData(panelData)
        } finally {
            setDailyRhythmPanelLoading(false)
        }
    }, [resolvedWorkspaceId])

    const refreshCurrentView = React.useCallback(async () => {
        if (!resolvedWorkspaceId) return

        if (cycleId) {
            await loadDetail(cycleId)
            return
        }

        await loadOverview()
    }, [cycleId, loadDetail, loadOverview, resolvedWorkspaceId])

    const taskDetailReturnTrail = React.useMemo((): TaskDetailReturnTrailItem[] => {
        if (!detailData) {
            return []
        }

        const params = new URLSearchParams({ view: 'weekly-plan', cycleId: detailData.cycle.id })
        if (routeId) {
            params.set('id', routeId)
        }

        return [
            { label: '周计划', href: '/dashboard?view=weekly-plan' },
            {
                label: formatCompactDateRange(detailData.cycle.startDate, detailData.cycle.endDate),
                href: `/dashboard?${params.toString()}`,
            },
        ]
    }, [detailData, routeId])

    React.useEffect(() => {
        void loadMembers()
    }, [loadMembers])

    React.useEffect(() => {
        let cancelled = false

        async function run() {
            if (!resolvedWorkspaceId) {
                setLoading(false)
                return
            }

            setLoading(true)
            setShortcutEmpty(null)

            try {
                if (cycleId) {
                    if (!cancelled) {
                        setDailyRhythmPanelLoading(true)
                    }
                    const data = await getWeeklyPlanDetail(cycleId)
                    if (!cancelled) {
                        setDetailData(data)
                        setOverviewData(null)
                    }
                    if (data && resolvedWorkspaceId) {
                        const panelData = await safeGetPersonalDailyRhythmPanel(resolvedWorkspaceId, data.cycle.endDate)
                        if (!cancelled) {
                            setDailyRhythmPanelData(panelData)
                        }
                    } else if (!cancelled) {
                        setDailyRhythmPanelData(null)
                    }
                    return
                }

                if (routeId === 'current' || routeId === 'next') {
                    const resolvedCycleId = await resolveWeeklyPlanShortcut(resolvedWorkspaceId, routeId)

                    if (cancelled) return

                    if (resolvedCycleId) {
                        router.replace(`/dashboard?view=weekly-plan&id=${routeId}&cycleId=${resolvedCycleId}`)
                        return
                    }

                    setDetailData(null)
                    setOverviewData(null)
                    setDailyRhythmPanelData(null)
                    setShortcutEmpty(routeId)
                    return
                }

                if (!cancelled) {
                    setDailyRhythmPanelLoading(true)
                }
                const [data, panelData] = await Promise.all([
                    getWeeklyPlanOverview(resolvedWorkspaceId),
                    safeGetPersonalDailyRhythmPanel(resolvedWorkspaceId),
                ])
                if (!cancelled) {
                    setOverviewData(data)
                    setDetailData(null)
                    setDailyRhythmPanelData(panelData)
                }
            } catch (error) {
                console.error('Failed to load weekly plan data:', error)
                if (!cancelled) {
                    toast.error('加载周计划失败')
                }
            } finally {
                if (!cancelled) {
                    setLoading(false)
                    setDailyRhythmPanelLoading(false)
                }
            }
        }

        void run()

        return () => {
            cancelled = true
        }
    }, [cycleId, resolvedWorkspaceId, routeId, router])

    React.useEffect(() => {
        if (!cycleId || !detailData) return

        const handleKeyDown = (e: KeyboardEvent) => {
            if (document.querySelector('[role="dialog"]')) return

            if (
                e.key === 'c' &&
                !e.metaKey &&
                !e.ctrlKey &&
                !e.altKey &&
                !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
            ) {
                e.preventDefault()
                setCreateDialogOpen(true)
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [cycleId, detailData])

    const handleTaskCreate = async (data: TaskFormData) => {
        if (!resolvedWorkspaceId || !detailData) return

        try {
            await createTask({
                title: data.title,
                description: data.description,
                status: data.status || 'TODO',
                priority: data.priority || 'NONE',
                assigneeId: data.assigneeId || currentUserId || undefined,
                workspaceId: resolvedWorkspaceId,
                projectId: data.projectId || undefined,
                startTime: data.startDate || undefined,
                dueDate: data.dueDate || undefined,
                reminderTime: data.reminderTime || undefined,
            })
            toast.success('任务创建成功')
            setCreateDialogOpen(false)
            await refreshCurrentView()
        } catch (error) {
            console.error('Failed to create weekly plan task:', error)
            toast.error('创建任务失败')
        }
    }

    const handleCreateFuturePlan = async () => {
        if (!resolvedWorkspaceId || !futurePlanDate) return

        setCreatingFuturePlan(true)
        try {
            const result = await createWeeklyPlanPlaceholder(resolvedWorkspaceId, new Date(`${futurePlanDate}T09:00:00`))
            if (!result.success || !result.cycle) {
                toast.error(result.message || '创建远期周计划失败')
                return
            }

            setFuturePlanDialogOpen(false)
            setFuturePlanDate('')
            router.push(`/dashboard?view=weekly-plan&cycleId=${result.cycle.id}`)
        } catch (error) {
            console.error('Failed to create future weekly plan:', error)
            toast.error('创建远期周计划失败')
        } finally {
            setCreatingFuturePlan(false)
        }
    }

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (!resolvedWorkspaceId) {
        return <EmptyState title="缺少团队上下文" description="切换到一个团队后再查看周计划。" />
    }

    if (!cycleId && shortcutEmpty) {
        return (
            <EmptyState
                title={`暂无${shortcutEmpty === 'current' ? '本周' : '下周'}周期`}
                description="当前快捷入口还没有对应的周期，周期生成后这里会自动展示。"
            />
        )
    }

    if (cycleId) {
        if (!detailData) {
            return <EmptyState title="未找到该周计划" description="这个周期可能已被删除，或者当前团队不可访问。" />
        }

        const defaultTaskDates = getDefaultWeeklyPlanTaskDates(detailData.cycle)

        return (
            <div className="flex h-full flex-col">
                <HeaderPortal targetId="workbench-header-inline">
                    <div className="ml-4 flex items-center">
                        <Badge variant={detailData.cycle.status === 'ACTIVE' ? 'default' : 'secondary'} className="h-6">
                            {getCycleStatusLabel(detailData.cycle.status)}
                        </Badge>
                    </div>
                </HeaderPortal>

                <HeaderPortal targetId="workbench-header-actions">
                    <Button
                        size="sm"
                        className="ml-auto h-8 min-w-[112px] justify-between gap-3 px-3 text-xs"
                        onClick={() => setCreateDialogOpen(true)}
                    >
                        <span className="flex items-center gap-1.5">
                            <Plus className="h-3.5 w-3.5" />
                            <span>新建任务</span>
                        </span>
                        <ShortcutKeycap shortcut="C" />
                    </Button>
                </HeaderPortal>

                <ScrollArea className="flex-1 overflow-hidden">
                    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-6 pb-12">
                        <section className="pb-2">
                            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex items-center gap-4">
                                    <ProgressRingSummaryPill percent={detailData.summary.progressPercent} />
                                    <div>
                                        <div className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">{formatWeekLabel(detailData.cycle.startDate)}</div>
                                        <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-foreground">{formatDateRange(detailData.cycle.startDate, detailData.cycle.endDate)}</h2>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                                    <ProgressSummaryPill percent={detailData.summary.progressPercent} />
                                    <SummaryPill label="总任务" value={detailData.summary.totalTasks} />
                                    <SummaryPill label="开始任务" value={detailData.summary.startedTasks} />
                                    <IRSSummaryPill
                                        value={formatSignedScore(detailData.summary.irsScore)}
                                        onClick={() => setIRSDetailOpen(true)}
                                    />
                                </div>
                            </div>

                            <div className="mt-6">
                                <WeeklyPlanTrendChart trendWindow={detailData.trendWindow} showMetrics={false} />
                            </div>
                        </section>

                        <WeeklyPlanTaskList
                            tasks={detailData.tasks}
                            onRefresh={refreshCurrentView}
                            taskDetailReturnTrail={taskDetailReturnTrail}
                        />
                    </div>
                </ScrollArea>

                <TaskFormDialog
                    open={createDialogOpen}
                    onOpenChange={setCreateDialogOpen}
                    mode="create"
                    title="新建周计划任务"
                    initialData={{
                        status: 'TODO',
                        priority: 'NONE',
                        assigneeId: currentUserId || null,
                        startDate: defaultTaskDates.startDate,
                        dueDate: defaultTaskDates.dueDate,
                    }}
                    workspaceId={resolvedWorkspaceId}
                    currentUserId={currentUserId}
                    members={members}
                    onSubmit={handleTaskCreate}
                />

                <WeeklyPlanIRSDetailDialog
                    open={irsDetailOpen}
                    onOpenChange={setIRSDetailOpen}
                    detailData={detailData}
                    dailyRhythmPanelData={dailyRhythmPanelData}
                    dailyRhythmPanelLoading={dailyRhythmPanelLoading}
                />
            </div>
        )
    }

    const items = overviewData?.items || []
    const now = Date.now()
    const nextCycleId = items
        .filter((item) => item.startDate.getTime() > now)
        .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0]?.id ?? null

    return (
        <div className="flex h-full flex-col">
            <HeaderPortal targetId="workbench-header-actions">
                <Button
                    size="sm"
                    className="ml-auto h-8 gap-2 px-3 text-xs"
                    onClick={() => setFuturePlanDialogOpen(true)}
                >
                    <Plus className="h-3.5 w-3.5" />
                    <span>创建远期周计划</span>
                </Button>
            </HeaderPortal>

            <ScrollArea className="flex-1 overflow-hidden [&_[data-slot=scroll-area-scrollbar]]:z-30 [&_[data-slot=scroll-area-viewport]]:pr-3">
                <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-6 pb-12">
                    <div className="sticky top-0 z-20 -mx-6 bg-background/95 px-6 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/85">
                        <DailyOffsetTrajectory
                            data={dailyRhythmPanelData}
                            loading={dailyRhythmPanelLoading}
                            onOpenDetail={() => setIRSDetailOpen(true)}
                        />
                    </div>

                    {items.length === 0 ? (
                        <EmptyState title="暂无周计划" description="团队还没有任何周期，生成后这里会按时间轴显示所有周计划。" />
                    ) : (
                        <div className="px-1">
                            {items.map((item, index) => (
                                <WeeklyPlanTimelineItem
                                    key={item.id}
                                    item={item}
                                    isFirst={index === 0}
                                    isLast={index === items.length - 1}
                                    expanded={item.id === overviewData?.expandedCycleId}
                                    trendChart={item.id === overviewData?.expandedCycleId && overviewData?.expandedTrendWindow ? (
                                        <WeeklyPlanTrendChart trendWindow={overviewData.expandedTrendWindow} compact />
                                    ) : null}
                                    onClick={() => {
                                        const params = new URLSearchParams()
                                        params.set('view', 'weekly-plan')
                                        params.set('cycleId', item.id)

                                        if (item.id === overviewData?.expandedCycleId) {
                                            params.set('id', 'current')
                                        } else if (item.id === nextCycleId) {
                                            params.set('id', 'next')
                                        }

                                        router.push(`/dashboard?${params.toString()}`)
                                    }}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </ScrollArea>

            <Dialog open={futurePlanDialogOpen} onOpenChange={setFuturePlanDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogTitle>创建远期周计划</DialogTitle>
                    <div className="space-y-3">
                        <p className="text-sm text-muted-foreground">选择任意日期，系统会自动创建该日期所在周的周计划。</p>
                        <Input
                            type="date"
                            value={futurePlanDate}
                            onChange={(event) => setFuturePlanDate(event.target.value)}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setFuturePlanDialogOpen(false)}>
                            取消
                        </Button>
                        <Button onClick={handleCreateFuturePlan} disabled={!futurePlanDate || creatingFuturePlan}>
                            {creatingFuturePlan ? '创建中...' : '创建'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <WeeklyPlanIRSDetailDialog
                open={irsDetailOpen}
                onOpenChange={setIRSDetailOpen}
                detailData={null}
                dailyRhythmPanelData={dailyRhythmPanelData}
                dailyRhythmPanelLoading={dailyRhythmPanelLoading}
            />
        </div>
    )
}

function WeeklyPlanTimelineItem({
    item,
    isFirst,
    expanded,
    trendChart,
    isLast,
    onClick,
}: {
    item: WeeklyPlanOverviewItem
    isFirst: boolean
    expanded: boolean
    trendChart: React.ReactNode
    isLast: boolean
    onClick: () => void
}) {
    return (
        <div className="group grid grid-cols-[22px_14px_minmax(0,1fr)] gap-1.5 py-1">
            <div className="pt-3.5 text-right tabular-nums transition-colors group-hover:text-foreground">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors group-hover:text-foreground/70">{formatTimelineMonth(item.startDate)}</div>
                <div className="mt-0.5 pr-1 text-[15px] font-semibold text-muted-foreground tabular-nums">{item.startDate.getDate()}</div>
            </div>

            <div className="relative flex justify-center">
                {!isFirst && <div className="absolute top-0 bottom-[calc(100%-17px)] w-px bg-border/70" />}
                {!isLast && <div className="absolute top-[17px] bottom-[-10px] w-px bg-border/70" />}
                <div
                    className={cn(
                        'relative z-10 mt-[17px] h-2.5 w-2.5 rounded-full border-2 bg-background ring-[3px] ring-background transition-all',
                        expanded ? 'border-foreground' : 'border-muted-foreground/40 group-hover:border-foreground/70 group-hover:scale-110',
                    )}
                />
            </div>

            <div className="min-w-0 pb-1">
                <button
                    onClick={onClick}
                    className={cn(
                        'w-full rounded-md px-1 py-3 text-left transition-all duration-150',
                        'hover:bg-foreground/[0.035] hover:translate-x-[2px]'
                    )}
                >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-[15px] font-medium tracking-[-0.02em] text-foreground">{formatDateRange(item.startDate, item.endDate)}</h3>
                                <Badge variant={item.status === 'ACTIVE' ? 'default' : 'secondary'} className="h-5 rounded-md border border-border/50 bg-transparent px-1.5 text-[10px] font-medium text-muted-foreground shadow-none">
                                    {getCycleStatusLabel(item.status)}
                                </Badge>
                            </div>
                            <p className="mt-1 text-[12px] text-muted-foreground">
                                {item.name}
                                {' · '}
                                {item.startedTasks} 已开始
                                {' · '}
                                周 IRS 偏移 {item.irsScore > 0 ? '+' : ''}{item.irsScore.toFixed(1)}
                            </p>
                        </div>

                        <div className="flex items-center gap-3 self-start lg:pl-6">
                            <div className="flex w-[68px] items-center justify-start gap-2 tabular-nums">
                                <WeeklyPlanProgressRing percent={item.progressPercent} size={18} strokeWidth={2} />
                                <div className="text-[13px] font-semibold text-foreground">{item.progressPercent}%</div>
                            </div>
                            <div className="w-[40px] text-right text-[12px] tabular-nums text-muted-foreground">
                                {item.completedTasks}/{item.totalTasks}
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground/80" />
                        </div>
                    </div>
                </button>

                {expanded && trendChart ? (
                    <div className="mt-0.5 px-1 pb-3">
                        {trendChart}
                    </div>
                ) : null}
            </div>
        </div>
    )
}

function WeeklyPlanIRSDetailDialog({
    open,
    onOpenChange,
    detailData,
    dailyRhythmPanelData,
    dailyRhythmPanelLoading,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    detailData: WeeklyPlanDetailData | null
    dailyRhythmPanelData: PersonalDailyRhythmPanelData | null
    dailyRhythmPanelLoading: boolean
}) {
    const latestIRSScore = dailyRhythmPanelData?.latestPoint?.offsetScore ?? null
    const anchorDateLabel = dailyRhythmPanelData
        ? formatCompactDate(dailyRhythmPanelData.anchorDate)
        : '--'

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100svh-3rem)] gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <DialogHeader className="border-b border-border/70 px-6 py-5 pr-12">
                    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                        <div>
                            <DialogTitle className="text-xl tracking-[-0.03em]">IRS 详情</DialogTitle>
                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                                <DialogDescription>
                                    {detailData
                                        ? `${formatDateRange(detailData.cycle.startDate, detailData.cycle.endDate)} · ${formatWeekLabel(detailData.cycle.startDate)}`
                                        : '个人 14 天偏移轨迹'}
                                </DialogDescription>
                                <span className="text-sm text-muted-foreground">截至 {anchorDateLabel}</span>
                            </div>
                        </div>
                        <div className="text-left md:text-right">
                            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                                {detailData ? '周 IRS 偏移' : '今日 IRS 偏移'}
                            </div>
                            <div className="mt-1 text-2xl font-semibold tracking-[-0.04em] text-foreground">
                                {detailData
                                    ? formatSignedScore(detailData.summary.irsScore)
                                    : latestIRSScore === null ? '--' : formatSignedScore(latestIRSScore)}
                            </div>
                        </div>
                    </div>
                </DialogHeader>

                <div className="max-h-[calc(100svh-11rem)] space-y-6 overflow-y-auto px-6 py-6">
                    {detailData ? (
                        <section>
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <div>
                                    <h3 className="text-sm font-medium text-foreground">周计划任务与 IRS 趋势</h3>
                                    <p className="mt-1 text-xs text-muted-foreground">柱状表示任务数量，折线表示周级健康偏移。</p>
                                </div>
                            </div>
                            <WeeklyPlanTrendChart trendWindow={detailData.trendWindow} />
                        </section>
                    ) : null}

                    <PersonalDailyRhythmPanel
                        data={dailyRhythmPanelData}
                        loading={dailyRhythmPanelLoading}
                    />
                </div>
            </DialogContent>
        </Dialog>
    )
}

function EmptyState({ title, description }: { title: string; description: string }) {
    return (
        <div className="flex h-full items-center justify-center px-6">
            <div className="max-w-md px-8 py-12 text-center">
                <div className="text-lg font-semibold text-foreground">{title}</div>
                <div className="mt-2 text-sm text-muted-foreground">{description}</div>
            </div>
        </div>
    )
}

function IRSSummaryPill({ value, onClick }: { value: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="group -m-2 rounded-md p-2 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            aria-label="打开 IRS 详情"
        >
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                <span>周 IRS 偏移</span>
                <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-1 text-lg font-semibold tracking-[-0.03em] text-foreground">{value}</div>
        </button>
    )
}

function SummaryPill({ label, value }: { label: string; value: string | number }) {
    return (
        <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
            <div className="mt-1 text-lg font-semibold tracking-[-0.03em] text-foreground">{value}</div>
        </div>
    )
}

function ProgressSummaryPill({ percent }: { percent: number }) {
    return (
        <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">完成率</div>
            <div className="mt-1 text-lg font-semibold tracking-[-0.03em] text-foreground">{percent}%</div>
        </div>
    )
}

function ProgressRingSummaryPill({ percent }: { percent: number }) {
    return (
        <div
            className="group relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-200 hover:scale-[1.04]"
            title={`${percent}%`}
        >
            <WeeklyPlanProgressRing
                percent={percent}
                size={40}
                strokeWidth={5}
                className="transition-opacity duration-200 group-hover:opacity-90"
            />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[9px] font-semibold tracking-[-0.02em] text-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                {percent}%
            </span>
        </div>
    )
}

function formatDateRange(startDate: Date, endDate: Date) {
    return `${startDate.getMonth() + 1}月${startDate.getDate()}日 - ${endDate.getMonth() + 1}月${endDate.getDate()}日`
}

function formatWeekLabel(startDate: Date) {
    return `Week ${getWeekNumber(startDate)}`
}

function formatCompactDateRange(startDate: Date, endDate: Date) {
    return `${startDate.getMonth() + 1}/${startDate.getDate()} - ${endDate.getMonth() + 1}/${endDate.getDate()}`
}

function formatCompactDate(date: Date) {
    return `${date.getMonth() + 1}/${date.getDate()}`
}

function formatSignedScore(score: number) {
    if (score > 0) return `+${score.toFixed(1)}`
    if (score < 0) return score.toFixed(1)
    return '0.0'
}

function formatTimelineMonth(date: Date) {
    return `${date.getMonth() + 1}月`
}

function getCycleStatusLabel(status: WeeklyPlanOverviewItem['status']) {
    switch (status) {
        case 'ACTIVE':
            return 'Current'
        case 'PLANNED':
            return 'Planned'
        case 'COMPLETED':
            return 'Completed'
        default:
            return status
    }
}
