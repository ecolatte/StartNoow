'use client'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
    ArrowRight,
    Check,
    Circle,
    CalendarClock,
    Clock3,
    FileText,
    FolderKanban,
    MessageSquareText,
    Pause,
    Play,
    Trash2,
    X,
} from 'lucide-react'
import { applyPlanningBlueprint } from '@/app/actions/project-blueprint'
import type { BlueprintInput } from '@/app/actions/project'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
    getPlanningBlueprintStats,
    type PlanningBlueprint,
    usePlanningSessionStore,
} from '@/stores/planning-session-store'
import { useUIStore } from '@/stores/ui-store'
import { PROJECT_MANAGER_CHAT_IDENTITY } from '@/lib/ai/project-manager-ui'
import { cn } from '@/lib/utils'
import {
    formatBlueprintDateRange,
    formatBlueprintTaskSchedule,
} from './planning-workspace-utils'

type PlanningWorkspaceProps = {
    workspaceId: string | null
    projectId?: string | null
    compactEmptyState?: boolean
}

function normalizeBlueprintForAction(blueprint: PlanningBlueprint): BlueprintInput {
    return {
        name: blueprint.name?.trim() || '未命名项目',
        description: blueprint.description ?? undefined,
        summary: blueprint.summary ?? undefined,
        clientName: blueprint.clientName ?? undefined,
        clientId: blueprint.clientId ?? undefined,
        startDate: blueprint.startDate ?? undefined,
        endDate: blueprint.endDate ?? undefined,
        status: blueprint.status as BlueprintInput['status'],
        health: blueprint.health as BlueprintInput['health'],
        icon: blueprint.icon ?? undefined,
        color: blueprint.color ?? undefined,
        phases: (blueprint.phases ?? []).map((phase) => ({
            title: phase.title,
            description: phase.description ?? undefined,
            startDate: phase.startDate ?? undefined,
            endDate: phase.endDate ?? undefined,
            tasks: (phase.tasks ?? []).map((task) => ({
                title: task.title,
                description: task.description ?? undefined,
                priority: task.priority ?? undefined,
                startTime: task.startTime ?? undefined,
                endTime: task.endTime ?? undefined,
                dueDate: task.dueDate ?? undefined,
                subtasks: (task.subtasks ?? []).map((subtask) => ({ title: subtask.title })),
            })),
        })),
    }
}

function getStatusLabel(status: string) {
    switch (status) {
        case 'PAUSED':
            return '已暂停'
        case 'READY_TO_APPLY':
            return '可落地'
        case 'APPLIED':
            return '已写入'
        case 'DISCARDED':
            return '已放弃'
        case 'INTERRUPTED':
            return '已中断'
        case 'ACTIVE':
        default:
            return '规划中'
    }
}

function CompletionChecklist({ blueprint }: { blueprint: PlanningBlueprint | null }) {
    const stats = getPlanningBlueprintStats(blueprint)
    const items = [
        {
            label: '项目目标',
            done: Boolean(blueprint?.name?.trim() || blueprint?.summary?.trim() || blueprint?.description?.trim()),
        },
        {
            label: '阶段结构',
            done: stats.phaseCount > 0,
        },
        {
            label: '任务骨架',
            done: stats.taskCount > 0,
        },
        {
            label: '时间边界',
            done: Boolean(blueprint?.startDate || blueprint?.endDate),
        },
    ]
    const completion = Math.round((items.filter((item) => item.done).length / items.length) * 100)

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">蓝图完整度</span>
                <span className="text-muted-foreground">{completion}%</span>
            </div>
            <Progress value={completion} className="h-1.5 bg-muted" />
            <div className="grid gap-2 sm:grid-cols-2">
                {items.map((item) => (
                    <div key={item.label} className="flex items-center gap-2 text-xs text-muted-foreground">
                        {item.done ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                            <Circle className="h-3.5 w-3.5 text-muted-foreground/70" />
                        )}
                        <span className={item.done ? 'text-foreground' : undefined}>{item.label}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}

function EmptyPlanningState({
    onStart,
    onResume,
    pausedTitle,
    compact,
}: {
    onStart: () => void
    onResume?: () => void
    pausedTitle?: string | null
    compact?: boolean
}) {
    const hasPausedSession = Boolean(pausedTitle)

    return (
        <div className={cn(
            'flex h-full min-h-[420px] items-center justify-center bg-background px-6',
            compact && 'min-h-[360px]'
        )}>
            <div className="w-full max-w-2xl text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-muted/40">
                    <FolderKanban className="h-6 w-6 text-foreground" />
                </div>
                <h2 className="mt-6 text-2xl font-semibold tracking-tight text-foreground">
                    {hasPausedSession ? '项目规划已暂停' : '项目规划工作台'}
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                    {hasPausedSession
                        ? `「${pausedTitle}」已保留，可以随时恢复继续规划。`
                        : '在右侧与项目经理描述目标、范围和约束。蓝图会在这里临时展开，确认后写入正式项目结构并自动关闭。'}
                </p>
                <div className="mt-7 flex items-center justify-center gap-2">
                    {hasPausedSession && onResume ? (
                        <Button type="button" size="sm" onClick={onResume}>
                            <Play className="h-4 w-4" />
                            恢复规划
                        </Button>
                    ) : (
                        <Button type="button" size="sm" onClick={onStart}>
                            <MessageSquareText className="h-4 w-4" />
                            开始规划
                        </Button>
                    )}
                </div>
            </div>
        </div>
    )
}

export function PlanningWorkspace({
    workspaceId,
    projectId,
    compactEmptyState,
}: PlanningWorkspaceProps) {
    const router = useRouter()
    const session = usePlanningSessionStore((state) => state.session)
    const startSession = usePlanningSessionStore((state) => state.startSession)
    const pauseSession = usePlanningSessionStore((state) => state.pauseSession)
    const resumeSession = usePlanningSessionStore((state) => state.resumeSession)
    const markApplied = usePlanningSessionStore((state) => state.markApplied)
    const discardSession = usePlanningSessionStore((state) => state.discardSession)
    const clearSession = usePlanningSessionStore((state) => state.clearSession)
    const setActiveAgent = useUIStore((state) => state.setActiveAgent)
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const [isApplying, setIsApplying] = React.useState(false)
    const [applyError, setApplyError] = React.useState<string | null>(null)
    const [discardOpen, setDiscardOpen] = React.useState(false)
    const [interruptOpen, setInterruptOpen] = React.useState(false)
    const [interruptReason, setInterruptReason] = React.useState<string | null>(null)

    const blueprint = session?.blueprint ?? null
    const stats = getPlanningBlueprintStats(blueprint)
    const canApply = Boolean(blueprint && (blueprint.phases?.length ?? 0) > 0 && stats.taskCount > 0)
    const isPaused = session?.status === 'PAUSED'

    const handleStart = React.useCallback(() => {
        startSession({
            workspaceId,
            projectId,
            applyMode: projectId ? 'update_existing' : 'create_new',
            eventSummary: '等待项目经理生成蓝图',
        })
        setActiveAgent('project')
        triggerAiMessage('帮我规划一个新项目，先生成项目蓝图。', PROJECT_MANAGER_CHAT_IDENTITY, 'project-manager')
    }, [projectId, setActiveAgent, startSession, triggerAiMessage, workspaceId])

    const handleContinue = React.useCallback(() => {
        if (isPaused) {
            resumeSession()
        }
        setActiveAgent('project')
        triggerAiMessage('继续刚才的项目规划，请基于当前蓝图补齐缺口并说明下一步。', PROJECT_MANAGER_CHAT_IDENTITY, 'project-manager')
    }, [isPaused, resumeSession, setActiveAgent, triggerAiMessage])

    const handleApply = React.useCallback(async () => {
        if (!blueprint || !workspaceId) {
            return
        }

        setIsApplying(true)
        setApplyError(null)

        try {
            const actionBlueprint = normalizeBlueprintForAction(blueprint)
            const mode = projectId || session?.applyMode === 'update_existing'
                ? 'update_existing'
                : 'create_new'
            const result = await applyPlanningBlueprint({
                workspaceId,
                projectId: projectId || session?.projectId || null,
                mode,
                blueprint: actionBlueprint,
            })

            if (!result.success || !result.projectId) {
                setApplyError(result.message || '蓝图写入失败')
                return
            }

            markApplied(result.projectId, '蓝图已写入项目结构')
            window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                detail: { projectId: result.projectId },
            }))
            window.dispatchEvent(new CustomEvent('project-created-with-id', {
                detail: { projectId: result.projectId },
            }))
            clearSession()
            router.push(`/dashboard?view=project&id=${result.projectId}`)
        } catch (error) {
            setApplyError(error instanceof Error ? error.message : '蓝图写入失败')
        } finally {
            setIsApplying(false)
        }
    }, [blueprint, clearSession, markApplied, projectId, router, session?.applyMode, session?.projectId, workspaceId])

    React.useEffect(() => {
        if (!session || session.status === 'APPLIED' || session.status === 'DISCARDED') {
            return
        }

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault()
            event.returnValue = ''
        }

        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload)
        }
    }, [session])

    React.useEffect(() => {
        const handleInterrupt = (event: Event) => {
            const detail = 'detail' in event
                ? (event as CustomEvent<{ reason?: string }>).detail
                : undefined
            setInterruptReason(detail?.reason ?? null)
            setInterruptOpen(true)
        }

        window.addEventListener('planning-session-interrupt-requested', handleInterrupt)
        return () => {
            window.removeEventListener('planning-session-interrupt-requested', handleInterrupt)
        }
    }, [])

    if (!session || session.status === 'IDLE' || session.status === 'APPLIED' || session.status === 'DISCARDED') {
        return <EmptyPlanningState compact={compactEmptyState} onStart={handleStart} />
    }

    if (session.status === 'PAUSED') {
        return (
            <EmptyPlanningState
                compact={compactEmptyState}
                onStart={handleStart}
                onResume={handleContinue}
                pausedTitle={session.title}
            />
        )
    }

    return (
        <div className="flex h-full min-h-0 flex-col bg-background">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border/70 px-4">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-muted/40">
                        <FolderKanban className="h-4 w-4 text-foreground" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h1 className="truncate text-sm font-semibold text-foreground">
                                {session.title}
                            </h1>
                            <Badge variant="outline" className="h-5 rounded-md px-1.5 text-[10px] font-medium">
                                {getStatusLabel(session.status)}
                            </Badge>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" className="h-8 px-2" onClick={() => pauseSession()}>
                        <Pause className="h-4 w-4" />
                        暂停
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="h-8 px-2" onClick={() => setDiscardOpen(true)}>
                        <X className="h-4 w-4" />
                        关闭
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        className="h-8 px-3"
                        disabled={!canApply || isApplying}
                        onClick={handleApply}
                    >
                        <ArrowRight className="h-4 w-4" />
                        {isApplying ? '应用中' : '应用规划'}
                    </Button>
                </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] overflow-hidden">
                <main className="min-w-0 overflow-auto">
                    <div className="mx-auto max-w-5xl px-8 py-8">
                        <div className="border-b border-border pb-6">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                                        Planning Workspace
                                    </p>
                                    <h2 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
                                        {blueprint?.name || '正在收敛项目蓝图'}
                                    </h2>
                                    <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                                        {blueprint?.summary || blueprint?.description || '项目经理会把目标、阶段、任务和风险整理成可落地结构。'}
                                    </p>
                                </div>
                                <div className="grid min-w-[260px] grid-cols-3 gap-4 text-right">
                                    <div>
                                        <div className="text-2xl font-semibold text-foreground">{stats.phaseCount}</div>
                                        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">阶段</div>
                                    </div>
                                    <div>
                                        <div className="text-2xl font-semibold text-foreground">{stats.taskCount}</div>
                                        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">任务</div>
                                    </div>
                                    <div>
                                        <div className="text-2xl font-semibold text-foreground">{stats.subtaskCount}</div>
                                        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">子任务</div>
                                    </div>
                                </div>
                            </div>

                            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1.5">
                                    <Clock3 className="h-3.5 w-3.5" />
                                    {formatBlueprintDateRange(blueprint?.startDate, blueprint?.endDate)}
                                </span>
                                {optionalFeaturesEnabled && blueprint?.clientName ? (
                                    <span>客户：{blueprint.clientName}</span>
                                ) : null}
                                {session.lastEventSummary ? (
                                    <span>{session.lastEventSummary}</span>
                                ) : null}
                            </div>
                        </div>

                        {applyError ? (
                            <div className="mt-5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                                {applyError}
                            </div>
                        ) : null}

                        <div className="mt-8 space-y-5">
                            {(blueprint?.phases ?? []).length > 0 ? (
                                blueprint?.phases?.map((phase, phaseIndex) => (
                                    <section key={`${phase.title}-${phaseIndex}`} className="border-b border-border/70 pb-5 last:border-b-0">
                                        <div className="flex gap-4">
                                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                                                {phaseIndex + 1}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <h3 className="text-base font-semibold text-foreground">{phase.title}</h3>
                                                        {phase.description ? (
                                                            <p className="mt-1 text-sm leading-6 text-muted-foreground">{phase.description}</p>
                                                        ) : null}
                                                    </div>
                                                    <span className="text-xs text-muted-foreground">
                                                        {formatBlueprintDateRange(phase.startDate, phase.endDate)}
                                                    </span>
                                                </div>

                                                <div className="mt-4 space-y-2">
                                                    {(phase.tasks ?? []).length > 0 ? (
                                                        phase.tasks?.map((task, taskIndex) => {
                                                            const taskSchedule = formatBlueprintTaskSchedule(task.startTime, task.endTime, task.dueDate)
                                                            return (
                                                                <div key={`${task.title}-${taskIndex}`} className="group rounded-md border border-border/70 bg-card px-3 py-3 transition-colors hover:border-border">
                                                                    <div className="flex items-start gap-3">
                                                                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="flex flex-wrap items-center gap-2">
                                                                                <p className="text-sm font-medium text-foreground">{task.title}</p>
                                                                                {task.priority ? (
                                                                                    <Badge variant="secondary" className="h-5 rounded px-1.5 text-[10px]">
                                                                                        {task.priority}
                                                                                    </Badge>
                                                                                ) : null}
                                                                            </div>
                                                                            {task.description ? (
                                                                                <p className="mt-1 text-sm leading-6 text-muted-foreground">{task.description}</p>
                                                                            ) : null}
                                                                            {taskSchedule ? (
                                                                                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                                                    <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                                                                                    <span>{taskSchedule}</span>
                                                                                </div>
                                                                            ) : null}
                                                                            {(task.subtasks ?? []).length > 0 ? (
                                                                                <div className="mt-2 flex flex-wrap gap-1.5">
                                                                                    {task.subtasks?.map((subtask, subtaskIndex) => (
                                                                                        <span
                                                                                            key={`${subtask.title}-${subtaskIndex}`}
                                                                                            className="rounded border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground"
                                                                                        >
                                                                                            {subtask.title}
                                                                                        </span>
                                                                                    ))}
                                                                                </div>
                                                                            ) : null}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )
                                                        })
                                                    ) : (
                                                        <p className="rounded-md border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
                                                            该阶段还没有任务骨架。
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </section>
                                ))
                            ) : (
                                <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center">
                                    <p className="text-sm font-medium text-foreground">蓝图尚未生成</p>
                                    <p className="mt-2 text-sm text-muted-foreground">
                                        继续在右侧描述项目目标，项目经理会把阶段与任务结构显示在这里。
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </main>

                <aside className="min-h-0 border-l border-border/70 bg-muted/20">
                    <div className="flex h-full flex-col overflow-auto p-5">
                        <div className="space-y-2">
                            <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                                Control
                            </p>
                            <h3 className="text-sm font-semibold text-foreground">规划控制</h3>
                            <p className="text-xs leading-5 text-muted-foreground">
                                规划期间可以暂停或继续。确认前不会写入正式项目结构。
                            </p>
                        </div>

                        <div className="mt-6">
                            <CompletionChecklist blueprint={blueprint} />
                        </div>

                        <div className="mt-6 space-y-2">
                            <Button type="button" size="sm" variant="outline" className="w-full justify-start" onClick={handleContinue}>
                                {isPaused ? <Play className="h-4 w-4" /> : <MessageSquareText className="h-4 w-4" />}
                                {isPaused ? '恢复规划' : '继续调整蓝图'}
                            </Button>
                            <Button type="button" size="sm" variant="outline" className="w-full justify-start" onClick={() => pauseSession()}>
                                <Pause className="h-4 w-4" />
                                暂停，稍后继续
                            </Button>
                            <Button type="button" size="sm" variant="ghost" className="w-full justify-start text-destructive hover:text-destructive" onClick={() => setDiscardOpen(true)}>
                                <Trash2 className="h-4 w-4" />
                                放弃本次规划
                            </Button>
                        </div>

                        <div className="mt-auto pt-6">
                            <div className="rounded-md border border-border bg-background p-3 text-xs leading-5 text-muted-foreground">
                                打断规划时，建议先暂停本次规划，再新开一个对话处理其他工作。回到这里后可以继续使用当前蓝图。
                            </div>
                        </div>
                    </div>
                </aside>
            </div>

            <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>停止当前项目规划？</AlertDialogTitle>
                        <AlertDialogDescription>
                            当前蓝图尚未写入正式项目。你可以暂停保留上下文，也可以放弃本次规划。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>继续规划</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-secondary text-secondary-foreground hover:bg-secondary/80"
                            onClick={() => {
                                pauseSession('规划已暂停，可稍后继续')
                                setDiscardOpen(false)
                            }}
                        >
                            暂停保留
                        </AlertDialogAction>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => {
                                discardSession()
                                clearSession()
                                setDiscardOpen(false)
                            }}
                        >
                            放弃规划
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={interruptOpen} onOpenChange={setInterruptOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>当前项目规划尚未完成</AlertDialogTitle>
                        <AlertDialogDescription>
                            {interruptReason || '你正在切换到其他操作。建议先暂停当前规划，之后可以回到这里继续。'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>继续规划</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-secondary text-secondary-foreground hover:bg-secondary/80"
                            onClick={() => {
                                pauseSession('规划已暂停，可稍后继续')
                                setInterruptOpen(false)
                            }}
                        >
                            暂停并处理其他工作
                        </AlertDialogAction>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => {
                                discardSession()
                                clearSession()
                                setInterruptOpen(false)
                            }}
                        >
                            停止规划
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
