'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
    Bot,
    CheckCircle2,
    FolderKanban,
    GitBranch,
    Loader2,
    PlayCircle,
    ShieldAlert,
    Wrench,
    AlertTriangle,
} from 'lucide-react'
import { toast } from 'sonner'
import { confirmAiEngineeringTaskProposal as confirmAiEngineeringTaskProposalAction } from '@/app/actions/ai-engineering-task-proposal'
import type { AiEngineeringTaskProposal } from '@/lib/ai/engineering-task-proposal'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '@/components/ui/card'
import { TaskCreatedCard } from './task-created-card'

interface AiEngineeringProposalCardProps {
    proposal: AiEngineeringTaskProposal
    className?: string
}

interface CreatedTaskSummary {
    id: string
    title: string
    projectId?: string | null
    projectName?: string | null
    projectColor?: string | null
    startTime?: string | Date | null
    endTime?: string | Date | null
    dueDate?: string | Date | null
    assigneeName?: string | null
    assigneeNames?: string[] | null
    executionStart?: TaskExecutionStartSummary | null
}

type ActionCreatedTaskLike = {
    id: string
    title: string
    projectId?: string | null
    projectName?: string | null
    projectColor?: string | null
    startTime?: string | Date | null
    endTime?: string | Date | null
    dueDate?: string | Date | null
    assigneeName?: string | null
    assigneeNames?: string[] | null
}

type TaskExecutionStartSummary = {
    success: boolean
    message?: string
    run?: {
        runId: string
        attemptId: string
        attemptNo: number
        executionThreadId: string
        runtimeProfileId: string
        dispatchMode: string
        requiresPickupLease: boolean
        runStatus: string
        attemptStatus: string
        publishedAt: string
    } | null
} | null

function priorityLabel(priority?: AiEngineeringTaskProposal['priority']): string {
    const map: Record<NonNullable<AiEngineeringTaskProposal['priority']>, string> = {
        URGENT: '紧急',
        HIGH: '高优先级',
        MEDIUM: '中优先级',
        LOW: '低优先级',
        NONE: '无优先级',
    }

    return map[priority ?? 'MEDIUM']
}

function renderList(values: string[]) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {values.map((value) => (
                <Badge key={value} variant="outline" className="bg-background/70">
                    {value}
                </Badge>
            ))}
        </div>
    )
}

function formatDateTime(value?: string | null): string | null {
    if (!value) return null

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return null

    return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function getRunStatusLabel(status?: string | null): string {
    const map: Record<string, string> = {
        QUEUED: '排队中',
        WAITING_LOCAL_PICKUP: '待本地领取',
        ACTIVE: '执行中',
        BLOCKED: '已阻塞',
        COMPLETED: '已完成',
        FAILED: '执行失败',
        CANCELED: '已取消',
    }

    return map[status ?? ''] || '执行已启动'
}

function getDispatchModeLabel(mode?: string | null): string {
    const map: Record<string, string> = {
        USER_MANUAL_MCP: '本地 MCP 领取',
        PLATFORM_DIRECT: '平台直连执行',
    }

    return map[mode ?? ''] || '已进入执行链'
}

function Section({
    title,
    children,
}: {
    title: string
    children: React.ReactNode
}) {
    return (
        <div className="space-y-1.5">
            <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {title}
            </div>
            <div className="text-sm text-foreground/90">
                {children}
            </div>
        </div>
    )
}

export function AiEngineeringProposalCard({
    proposal,
    className,
}: AiEngineeringProposalCardProps) {
    const router = useRouter()
    const [isPending, startTransition] = React.useTransition()
    const [dismissed, setDismissed] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [createdTask, setCreatedTask] = React.useState<CreatedTaskSummary | null>(null)

    const handleRefresh = (task: CreatedTaskSummary) => {
        window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
            detail: {
                taskId: task.id,
                projectId: task.projectId ?? undefined,
            },
        }))
        window.dispatchEvent(new CustomEvent('ai-refresh-task', {
            detail: {
                taskId: task.id,
                projectId: task.projectId ?? undefined,
            },
        }))

        if (task.projectId) {
            window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                detail: { projectId: task.projectId },
            }))
        }
    }

    const handleConfirm = () => {
        setError(null)

        startTransition(() => {
            void (async () => {
                try {
                    const result = await confirmAiEngineeringTaskProposalAction(proposal)

                    if (!result.success || !result.task) {
                        const message = result.message || '确认 AI 研发任务提案失败'
                        setError(message)
                        toast.error(message)
                        return
                    }

                    const actionTask = result.task as ActionCreatedTaskLike
                    const task: CreatedTaskSummary = {
                        id: actionTask.id,
                        title: actionTask.title,
                        projectId: actionTask.projectId ?? proposal.projectId,
                        projectName: actionTask.projectName ?? proposal.projectName,
                        projectColor: actionTask.projectColor ?? null,
                        startTime: actionTask.startTime ?? null,
                        endTime: actionTask.endTime ?? null,
                        dueDate: actionTask.dueDate ?? null,
                        assigneeName: actionTask.assigneeName ?? proposal.targetAiEmployeeName,
                        assigneeNames: actionTask.assigneeNames ?? (proposal.targetAiEmployeeName ? [proposal.targetAiEmployeeName] : null),
                        executionStart: (result.executionStart as TaskExecutionStartSummary | undefined) ?? null,
                    }

                    setCreatedTask(task)
                    setDismissed(false)
                    handleRefresh(task)
                    toast.success(result.message || 'AI 研发任务提案已确认并创建执行任务')
                } catch (actionError) {
                    const message = actionError instanceof Error ? actionError.message : '确认 AI 研发任务提案失败'
                    setError(message)
                    toast.error(message)
                }
            })()
        })
    }

    const handleOpenTask = () => {
        if (!createdTask?.id) return

        router.push(buildTaskDetailUrl({
            taskId: createdTask.id,
            source: createdTask.projectId ? 'project' : undefined,
            sourceProjectId: createdTask.projectId ?? undefined,
            sourceProjectName: createdTask.projectName ?? proposal.projectName ?? undefined,
        }))
    }

    if (createdTask) {
        const executionStart = createdTask.executionStart ?? null
        const startedRun = executionStart?.success ? executionStart.run ?? null : null
        const startedAt = formatDateTime(startedRun?.publishedAt)

        return (
            <div className={cn('space-y-3 rounded-xl border border-green-200/70 bg-green-50/60 p-3 dark:border-green-900/40 dark:bg-green-950/20', className)}>
                <div className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-300">
                    <CheckCircle2 className="h-4 w-4" />
                    AI 研发任务已创建并进入执行链
                </div>
                <TaskCreatedCard
                    taskId={createdTask.id}
                    title={createdTask.title}
                    projectId={createdTask.projectId}
                    projectColor={createdTask.projectColor}
                    startTime={createdTask.startTime}
                    endTime={createdTask.endTime}
                    dueDate={createdTask.dueDate}
                    assigneeName={createdTask.assigneeName}
                    assigneeNames={createdTask.assigneeNames}
                    projectName={createdTask.projectName}
                />
                {startedRun && (
                    <div className="rounded-lg border border-sky-200/70 bg-sky-50/70 px-3 py-2 dark:border-sky-900/40 dark:bg-sky-950/20">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-sky-700 dark:text-sky-300">
                            <PlayCircle className="h-4 w-4" />
                            {getRunStatusLabel(startedRun.runStatus)}
                        </div>
                        <div className="mt-1 grid gap-1 text-xs text-sky-900/80 dark:text-sky-100/80">
                            <div>派发方式：{getDispatchModeLabel(startedRun.dispatchMode)}</div>
                            <div>Run ID：{startedRun.runId}</div>
                            <div>Attempt：#{startedRun.attemptNo} · {startedRun.attemptStatus}</div>
                            {startedAt && <div>发布时间：{startedAt}</div>}
                        </div>
                    </div>
                )}
                {executionStart && !executionStart.success && (
                    <div className="rounded-lg border border-amber-200/70 bg-amber-50/70 px-3 py-2 dark:border-amber-900/40 dark:bg-amber-950/20">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="h-4 w-4" />
                            任务已创建，但自动启动执行失败
                        </div>
                        <div className="mt-1 text-xs text-amber-900/80 dark:text-amber-100/80">
                            {executionStart.message || '请进入任务详情查看原因并手动重试。'}
                        </div>
                    </div>
                )}
                <div className="flex items-center gap-2">
                    <Button size="sm" onClick={handleOpenTask}>
                        打开任务详情
                    </Button>
                </div>
            </div>
        )
    }

    if (dismissed) {
        return (
            <div className={cn('flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2', className)}>
                <div className="text-xs text-muted-foreground">
                    该 AI 研发任务提案已暂不创建
                </div>
                <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setDismissed(false)}
                >
                    重新查看
                </Button>
            </div>
        )
    }

    const scopeIn = proposal.scopeIn ?? []
    const deliverables = proposal.deliverables ?? []
    const acceptanceCriteria = proposal.acceptanceCriteria ?? []
    const risks = [...(proposal.risks ?? []), ...(proposal.limitations ?? []), ...(proposal.constraints ?? [])]
    const targetFootprint = [
        proposal.targetRepositoryName,
        ...(proposal.targetModules ?? []),
        ...(proposal.targetPaths ?? []),
    ].filter((value): value is string => Boolean(value && value.trim().length > 0))
    const decisionBoundaries = proposal.humanDecisionBoundaries ?? []

    return (
        <Card className={cn('w-full border-amber-200/70 bg-linear-to-br from-amber-50/95 via-background to-background dark:border-amber-900/40 dark:from-amber-950/20', className)}>
            <CardHeader className="gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-amber-600 text-white hover:bg-amber-600">
                        待确认提案
                    </Badge>
                    <Badge variant="outline">
                        {priorityLabel(proposal.priority)}
                    </Badge>
                    {proposal.projectName && (
                        <Badge variant="outline">
                            <FolderKanban className="h-3 w-3" />
                            {proposal.projectName}
                        </Badge>
                    )}
                    {proposal.phaseName && (
                        <Badge variant="outline">
                            {proposal.phaseName}
                        </Badge>
                    )}
                </div>
                <div className="space-y-1">
                    <CardTitle className="text-base leading-6">
                        {proposal.title}
                    </CardTitle>
                    <CardDescription className="text-xs leading-5">
                        确认后会创建正式执行任务，并交给 智能研发工程师进入 Runtime / MCP 执行链。
                    </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        <Bot className="h-3.5 w-3.5" />
                        {proposal.targetAiEmployeeName || proposal.targetAiEmployeeId}
                    </span>
                    {proposal.targetRepositoryName && (
                        <span className="inline-flex items-center gap-1.5">
                            <GitBranch className="h-3.5 w-3.5" />
                            {proposal.targetRepositoryName}
                        </span>
                    )}
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                <Section title="业务目标">
                    <p className="leading-6">{proposal.businessGoal}</p>
                </Section>

                <Section title="业务背景">
                    <p className="leading-6 whitespace-pre-wrap">{proposal.businessContext}</p>
                </Section>

                {proposal.whyNow && (
                    <Section title="Why Now">
                        <p className="leading-6">{proposal.whyNow}</p>
                    </Section>
                )}

                {scopeIn.length > 0 && (
                    <Section title="范围内">
                        {renderList(scopeIn)}
                    </Section>
                )}

                {targetFootprint.length > 0 && (
                    <Section title="目标仓库 / 模块 / 路径">
                        <div className="flex items-start gap-2 rounded-lg border border-border/60 bg-background/70 px-3 py-2">
                            <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                            <div className="flex flex-wrap gap-1.5">
                                {targetFootprint.map((item) => (
                                    <Badge key={item} variant="secondary">
                                        {item}
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    </Section>
                )}

                {(deliverables.length > 0 || acceptanceCriteria.length > 0) && (
                    <div className="grid gap-4 md:grid-cols-2">
                        {deliverables.length > 0 && (
                            <Section title="交付物">
                                {renderList(deliverables)}
                            </Section>
                        )}
                        {acceptanceCriteria.length > 0 && (
                            <Section title="验收标准">
                                {renderList(acceptanceCriteria)}
                            </Section>
                        )}
                    </div>
                )}

                {risks.length > 0 && (
                    <Section title="风险与限制">
                        <div className="space-y-2 rounded-lg border border-red-200/60 bg-red-50/60 px-3 py-2 dark:border-red-900/30 dark:bg-red-950/20">
                            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                执行前需要注意
                            </div>
                            <div className="space-y-1 text-sm text-red-900/80 dark:text-red-100/80">
                                {risks.map((item) => (
                                    <div key={item}>- {item}</div>
                                ))}
                            </div>
                        </div>
                    </Section>
                )}

                {decisionBoundaries.length > 0 && (
                    <Section title="人工决策边界">
                        <div className="space-y-1 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-sm">
                            {decisionBoundaries.map((item) => (
                                <div key={item}>- {item}</div>
                            ))}
                        </div>
                    </Section>
                )}

                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
                        {error}
                    </div>
                )}
            </CardContent>

            <CardFooter className="flex items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                    该操作会正式创建任务，并触发后续执行。
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending}
                        onClick={() => setDismissed(true)}
                    >
                        暂不创建
                    </Button>
                    <Button
                        size="sm"
                        disabled={isPending}
                        onClick={handleConfirm}
                    >
                        {isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                        确认并创建
                    </Button>
                </div>
            </CardFooter>
        </Card>
    )
}
