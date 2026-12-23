'use client'

import { optionalFeaturesEnabled } from '@/lib/optional-features'
import * as React from 'react'
import type { Editor } from '@tiptap/react'
import TextareaAutosize from 'react-textarea-autosize'
import {
    Plus,
    Circle,
    LayoutGrid,
    Check,
    Bell,
    Copy,
    ExternalLink,
    Loader2,
    RefreshCcw,
    ChevronUp,
    ChevronDown,
    ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TaskStatus } from '@prisma/client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/components/ui/command'

import { AiEditor } from '@/components/editor/ai-editor'
import { ActivityTimeline } from '@/components/task/activity-timeline'
import { toast } from 'sonner'
import { formatTaskCode } from '@/lib/identifier'
import { StatusToggle } from '@/components/task/status-toggle'
import { PrioritySignal } from '@/components/task/priority-signal'
import { AssigneeSelector, type Member } from '@/components/task/assignee-selector'
import { DateTimeSelector } from '@/components/task/date-time-selector'
import { TaskFormDialog } from '@/components/task/task-form-dialog'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'
import { AdaptiveToolbar } from '@/components/ui/adaptive-toolbar'

import {
    getTask,
    updateTask,
    type TaskWithSubtasks
} from '@/app/actions/task'
import {
    getTaskExecutionRuntimeSummary,
    resolveTaskAskHumanRequest,
    startTaskExecutionRun,
} from '@/app/actions/task-runtime'
import { getWorkspaceAssignableMembers } from '@/app/actions/workspace'
import { getAllProjects, getProjectPhases } from '@/app/actions/project'
import { useTaskNavigationStore } from '@/stores/task-navigation-store'
import { useUIStore } from '@/stores/ui-store'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useRealtimeEvent } from '@/hooks/use-realtime'
import { RealtimeEventType } from '@/lib/realtime/types'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { WorkspaceBreadcrumb, type BreadcrumbItem } from '@/components/workbench/workspace-breadcrumb'
import { buildNestedTaskDetailUrl, buildTaskDetailBreadcrumbItems, getTaskDetailBackHref } from '@/lib/navigation/task-detail'
import {
    getAssignedMemberKey,
    mapWorkspaceAssignableMemberToOption,
    parseAssignableMemberKey,
    type WorkspaceAssignableMemberRecord,
} from '@/lib/assignable-members'
import {
    resolveRuntimeSessionBadge,
    resolveWaitingLocalPickupStatusLabel,
} from '@/lib/ai/runtime/runtime-session-display'

interface TaskDetailViewProps {
    taskId: string
    workspaceId?: string
    onClose?: () => void
}

type TaskDetailProjectOption = Awaited<ReturnType<typeof getAllProjects>>[number]
type TaskUpdateData = Parameters<typeof updateTask>[1]

const TASK_AI_SUMMARY_STATUS_LABELS: Record<string, string> = {
    PICKED_UP: 'AI 已领取',
    NEED_MORE_WORK: '继续处理中',
    BLOCKED: '等待人工处理',
    PENDING_REVIEW: '等待确认',
    COMPLETED: '已完成',
    FAILED: '执行失败',
}

const OUTCOME_STATUS_LABELS: Record<string, string> = {
    COMPLETED: '完成交付',
    PARTIAL: '部分完成',
    PENDING_REVIEW: '待审阅',
    BLOCKED_USER_INPUT: '等待用户输入',
    BLOCKED_ENVIRONMENT: '环境阻塞',
    FAILED_RETRYABLE: '可重试失败',
    FAILED_FATAL: '不可恢复失败',
    EXPIRED_PICKUP: '领取超时',
    ABANDONED: '已放弃',
}

const TASK_RUNTIME_RUN_STATUS_LABELS: Record<string, string> = {
    QUEUED: '排队中',
    WAITING_LOCAL_PICKUP: '待本地领取',
    ACTIVE: '执行中',
    BLOCKED: '已阻塞',
    COMPLETED: '已完成',
    FAILED: '执行失败',
    CANCELED: '已取消',
}

const TASK_RUNTIME_STAGE_LABELS: Record<string, string> = {
    DISPATCHING: '分派中',
    PICKUP: '等待领取',
    PREFLIGHT: '前置检查',
    RUNNING: '执行中',
    BLOCKED: '阻塞处理中',
    DELIVERING: '整理交付',
    COMPLETED: '已完成',
}

type TaskExecutionProjectedRun = {
    id: string
    status: string
    currentStage: string | null
    currentAttemptId: string | null
    currentAttemptNo: number | null
    blockerCode: string | null
    blockerSummary: string | null
    summary: string | null
    latestCompletionDecision: string | null
    latestOutcomeStatus: string | null
    runtimeSessionRef: string | null
    hostExecutionRef: string | null
    runtimeEngine: string | null
    logicalSessionId: string | null
    runtimeSessionResumable: boolean | null
    resumeTokenPresent: boolean | null
    deliveryStatus: string
    createdAt: string | null
    updatedAt: string | null
    startedAt: string | null
    finishedAt: string | null
}

type TaskExecutionRuntimeSummaryData = {
    taskProjection: {
        lastRunId: string | null
        executionState: string | null
        executionSummary: string | null
        executionBlockerCode: string | null
        latestOutcomeStatus: string | null
    }
    activePacket: {
        id: string
        version: number
        status: string
        packetVersion: string | null
        summary: string | null
        generatedAt: string | null
        problemStatement: string | null
        technicalGoal: string | null
        definitionOfDone: string | null
        targetRepositoryName: string | null
        targetModules: string[]
        targetPaths: string[]
        scopeIn: string[]
        scopeOut: string[]
        implementationSteps: string[]
        acceptanceCriteria: string[]
        recentClarifications: string[]
    } | null
    openAskHumanRequests: Array<{
        id: string
        taskId: string
        runId: string | null
        attemptId: string | null
        type: string
        status: string
        title: string
        question: string
        contextSummary: string | null
        impactSummary: string | null
        blockerCode: string | null
        options: Array<{
            value: string
            label: string
            description?: string | null
        }>
        recommendedOptionValue: string | null
        createdAt: string
        updatedAt: string
    }>
    latestRecoveryAction: {
        actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED' | 'TASK_RUNTIME_ASK_HUMAN_ESCALATED'
        recoveryKind: 'NEED_MORE_WORK' | 'BLOCKED' | null
        retryCount: number | null
        maxRetryCount: number | null
        summary: string | null
        blockerCode: string | null
        askHumanRequestId: string | null
        followUpRunId: string | null
        followUpAttemptId: string | null
        createdAt: string
    } | null
    currentRun: TaskExecutionProjectedRun | null
    blockerDetails: {
        code: string
        title: string
        description: string
        recommendedAction: string
        severity: string
    } | null
    localExecutionRouting: {
        projectId: string | null
        projectName: string | null
        repositoryId: string | null
        repositoryName: string | null
        repositoryPathHint: string | null
        workingDirectoryHint: string | null
        resolvedCwd: string | null
    } | null
    effectivePermissionPreset: string | null
}

function translateProjectAiExecutionHref(
    href: string | null | undefined,
    workspaceId?: string | null,
    projectId?: string | null
): string | null {
    if (!href) {
        return null
    }

    if (!workspaceId || !projectId) {
        return href
    }

    try {
        const url = new URL(href, 'http://localhost')
        if (url.pathname !== '/dashboard') {
            return href
        }

        if (url.searchParams.get('view') !== 'project' || url.searchParams.get('tab') !== 'ai-execution') {
            return href
        }

        const params = new URLSearchParams(url.searchParams.toString())
        params.set('view', 'ai-execution')
        params.set('id', workspaceId)
        params.set('aiProjectFilter', projectId)
        params.delete('projectId')
        params.delete('tab')

        return `/dashboard?${params.toString()}`
    } catch {
        return href
    }
}

function formatRuntimeTimestamp(value: string | null | undefined): string | null {
    if (!value) {
        return null
    }

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return null
    }

    return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function getProjectedRunTimestamp(run: TaskExecutionProjectedRun): string | null {
    return run.finishedAt ?? run.updatedAt ?? run.startedAt ?? run.createdAt
}

function joinSummaryValues(values: Array<string | null | undefined>): string | null {
    const normalized = values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value))

    return normalized.length > 0 ? normalized.join('，') : null
}

function getRecoveryKindLabel(kind: 'NEED_MORE_WORK' | 'BLOCKED' | null | undefined) {
    switch (kind) {
        case 'BLOCKED':
            return '阻塞恢复'
        case 'NEED_MORE_WORK':
            return '返工恢复'
        default:
            return '自动恢复'
    }
}

function getRecoveryActionLabel(
    actionType: 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED' | 'TASK_RUNTIME_ASK_HUMAN_ESCALATED'
) {
    return actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
        ? '已自动重试'
        : '已升级 Ask Human'
}

function buildAiExecutionPickupText(input: {
    taskId: string
    taskTitle: string
    aiOwnerName: string
    statusLabel: string
    summaryText: string
    latestRecoveryAction: TaskExecutionRuntimeSummaryData['latestRecoveryAction']
    currentRun: TaskExecutionRuntimeSummaryData['currentRun']
    localExecutionRouting: TaskExecutionRuntimeSummaryData['localExecutionRouting']
    activePacket: TaskExecutionRuntimeSummaryData['activePacket']
    blockerCode: string | null
    blockerSummary: string | null
    effectivePermissionPreset: string | null
}) {
    const lines: string[] = [
        '[StartNoow AI 执行领取信息]',
        `任务：${input.taskTitle} (${input.taskId})`,
        `AI负责人：${input.aiOwnerName}`,
        `当前状态：${input.statusLabel}`,
        `最近摘要：${input.summaryText}`,
    ]

    if (input.currentRun) {
        const pickupModeBadge = resolveRuntimeSessionBadge({
            executionState: input.currentRun.status,
            runtimeSessionResumable: input.currentRun.runtimeSessionResumable,
        })

        lines.push(
            '',
            '运行信息：',
            `- Run ID: ${input.currentRun.id}`,
            `- Run 状态: ${TASK_RUNTIME_RUN_STATUS_LABELS[input.currentRun.status] ?? input.currentRun.status}`,
            `- Attempt ID: ${input.currentRun.currentAttemptId ?? '暂无'}`,
            `- Attempt No: ${input.currentRun.currentAttemptNo ?? '暂无'}`,
            `- 当前阶段: ${input.currentRun.currentStage ? (TASK_RUNTIME_STAGE_LABELS[input.currentRun.currentStage] ?? input.currentRun.currentStage) : '暂无'}`,
        )

        if (pickupModeBadge) {
            lines.push(`- 本地领取模式: ${pickupModeBadge.label}`)
        }

        if (
            input.currentRun.runtimeEngine
            || input.currentRun.runtimeSessionRef
            || input.currentRun.hostExecutionRef
            || input.currentRun.logicalSessionId
            || input.currentRun.runtimeSessionResumable !== null
            || input.currentRun.resumeTokenPresent !== null
        ) {
            lines.push('', '会话信息：')

            if (!input.currentRun.currentAttemptId && (
                input.currentRun.runtimeSessionRef
                || input.currentRun.logicalSessionId
                || input.currentRun.runtimeSessionResumable !== null
            )) {
                lines.push('- 会话来源: ExecutionThread Summary')
            }
            if (input.currentRun.runtimeEngine) {
                lines.push(`- Driver: ${input.currentRun.runtimeEngine}`)
            }
            if (input.currentRun.runtimeSessionRef) {
                lines.push(`- Runtime Session: ${input.currentRun.runtimeSessionRef}`)
            }
            if (input.currentRun.hostExecutionRef) {
                lines.push(`- Host Execution: ${input.currentRun.hostExecutionRef}`)
            }
            if (input.currentRun.logicalSessionId) {
                lines.push(`- Logical Session: ${input.currentRun.logicalSessionId}`)
            }
            if (input.currentRun.runtimeSessionResumable !== null) {
                lines.push(`- Resumable: ${input.currentRun.runtimeSessionResumable ? 'Yes' : 'No'}`)
            }
            if (input.currentRun.resumeTokenPresent !== null) {
                lines.push(`- Resume Token: ${input.currentRun.resumeTokenPresent ? 'Available' : 'Missing'}`)
            }
        }
    }

    if (input.latestRecoveryAction) {
        lines.push(
            '',
            '项目经理恢复动作：',
            `- 类型: ${getRecoveryKindLabel(input.latestRecoveryAction.recoveryKind)} / ${getRecoveryActionLabel(input.latestRecoveryAction.actionType)}`,
        )

        if (input.latestRecoveryAction.retryCount !== null) {
            const retryProgress = input.latestRecoveryAction.maxRetryCount !== null
                ? `${input.latestRecoveryAction.retryCount}/${input.latestRecoveryAction.maxRetryCount}`
                : String(input.latestRecoveryAction.retryCount)
            lines.push(`- 重试进度: ${retryProgress}`)
        }
        if (input.latestRecoveryAction.summary) {
            lines.push(`- 摘要: ${input.latestRecoveryAction.summary}`)
        }
        if (input.latestRecoveryAction.blockerCode) {
            lines.push(`- 阻塞码: ${input.latestRecoveryAction.blockerCode}`)
        }
        if (input.latestRecoveryAction.followUpRunId) {
            lines.push(`- Follow-up Run: ${input.latestRecoveryAction.followUpRunId}`)
        }
        if (input.latestRecoveryAction.followUpAttemptId) {
            lines.push(`- Follow-up Attempt: ${input.latestRecoveryAction.followUpAttemptId}`)
        }
        if (input.latestRecoveryAction.askHumanRequestId) {
            lines.push(`- Ask Human: ${input.latestRecoveryAction.askHumanRequestId}`)
        }
    }

    if (input.localExecutionRouting) {
        const projectLabel = input.localExecutionRouting.projectName && input.localExecutionRouting.projectId
            ? `${input.localExecutionRouting.projectName} (${input.localExecutionRouting.projectId})`
            : input.localExecutionRouting.projectName ?? input.localExecutionRouting.projectId
        const repositoryLabel = input.localExecutionRouting.repositoryName && input.localExecutionRouting.repositoryId
            ? `${input.localExecutionRouting.repositoryName} (${input.localExecutionRouting.repositoryId})`
            : input.localExecutionRouting.repositoryName ?? input.localExecutionRouting.repositoryId

        lines.push('', '本地执行路由：')

        if (projectLabel) {
            lines.push(`- 项目: ${projectLabel}`)
        }
        if (repositoryLabel) {
            lines.push(`- 仓库: ${repositoryLabel}`)
        }
        if (input.localExecutionRouting.resolvedCwd) {
            lines.push(`- Resolved CWD: ${input.localExecutionRouting.resolvedCwd}`)
        }
        if (input.localExecutionRouting.workingDirectoryHint) {
            lines.push(`- Working Directory Hint: ${input.localExecutionRouting.workingDirectoryHint}`)
        }
        if (input.localExecutionRouting.repositoryPathHint) {
            lines.push(`- Repository Path Hint: ${input.localExecutionRouting.repositoryPathHint}`)
        }
    }

    if (input.effectivePermissionPreset) {
        lines.push('', `权限方案：${input.effectivePermissionPreset}`)
    }

    if (input.activePacket) {
        const scopeInLabel = joinSummaryValues(input.activePacket.scopeIn)
        const scopeOutLabel = joinSummaryValues(input.activePacket.scopeOut)
        const targetModulesLabel = joinSummaryValues(input.activePacket.targetModules)
        const targetPathsLabel = joinSummaryValues(input.activePacket.targetPaths)

        lines.push('', '执行任务包：')

        if (input.activePacket.summary) {
            lines.push(`- 摘要: ${input.activePacket.summary}`)
        }
        if (input.activePacket.problemStatement) {
            lines.push(`- 问题定义: ${input.activePacket.problemStatement}`)
        }
        if (input.activePacket.technicalGoal) {
            lines.push(`- 技术目标: ${input.activePacket.technicalGoal}`)
        }
        if (input.activePacket.definitionOfDone) {
            lines.push(`- 完成定义: ${input.activePacket.definitionOfDone}`)
        }
        if (input.activePacket.targetRepositoryName) {
            lines.push(`- 目标仓库: ${input.activePacket.targetRepositoryName}`)
        }
        if (targetModulesLabel) {
            lines.push(`- 目标模块: ${targetModulesLabel}`)
        }
        if (targetPathsLabel) {
            lines.push(`- 目标路径: ${targetPathsLabel}`)
        }
        if (scopeInLabel) {
            lines.push(`- 范围内: ${scopeInLabel}`)
        }
        if (scopeOutLabel) {
            lines.push(`- 范围外: ${scopeOutLabel}`)
        }

        if (input.activePacket.implementationSteps.length > 0) {
            lines.push('- 实施步骤:')
            input.activePacket.implementationSteps.forEach((step, index) => {
                lines.push(`  ${index + 1}. ${step}`)
            })
        }

        if (input.activePacket.acceptanceCriteria.length > 0) {
            lines.push('- 验收标准:')
            input.activePacket.acceptanceCriteria.forEach((criterion) => {
                lines.push(`  - ${criterion}`)
            })
        }

        if (input.activePacket.recentClarifications.length > 0) {
            lines.push('- 最近澄清:')
            input.activePacket.recentClarifications.forEach((clarification) => {
                lines.push(`  - ${clarification}`)
            })
        }
    }

    if (input.blockerCode || input.blockerSummary) {
        lines.push('', '当前阻塞：')
        if (input.blockerCode) {
            lines.push(`- Blocker Code: ${input.blockerCode}`)
        }
        if (input.blockerSummary) {
            lines.push(`- Blocker Summary: ${input.blockerSummary}`)
        }
    }

    return lines.join('\n')
}

export function TaskDetailView({ taskId, workspaceId }: TaskDetailViewProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { data: session } = useSession()
    const currentContext = useUIStore((state) => state.currentContext)
    const currentUserId = session?.user?.id
    const [task, setTask] = React.useState<TaskWithSubtasks | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [members, setMembers] = React.useState<Member[]>([])
    const [projects, setProjects] = React.useState<TaskDetailProjectOption[]>([])
    const [phases, setPhases] = React.useState<{ id: string; name: string; status: string }[]>([])
    const [runtimeSummary, setRuntimeSummary] = React.useState<TaskExecutionRuntimeSummaryData | null>(null)
    const [runtimeSummaryError, setRuntimeSummaryError] = React.useState<string | null>(null)
    const [isRuntimeSummaryLoading, setIsRuntimeSummaryLoading] = React.useState(true)
    const [askHumanResponses, setAskHumanResponses] = React.useState<Record<string, string>>({})
    const [selectedAskHumanOptions, setSelectedAskHumanOptions] = React.useState<Record<string, string>>({})
    const [resolvingAskHumanRequestId, setResolvingAskHumanRequestId] = React.useState<string | null>(null)
    const [isRestartingExecution, setIsRestartingExecution] = React.useState(false)

    const [titleStartValue, setTitleStartValue] = React.useState('')
    const [showSubtaskCreator, setShowSubtaskCreator] = React.useState(false)
    const [description, setDescription] = React.useState('')
    const [isSubtasksCollapsed, setIsSubtasksCollapsed] = React.useState(false)
    const descriptionEditorRef = React.useRef<Editor | null>(null)
    const [focusedPropertyIndex, setFocusedPropertyIndex] = React.useState<number | null>(null)
    const propertyRefs = React.useRef<(HTMLDivElement | null)[]>([])
    const resolvedWorkspaceId = workspaceId || task?.workspaceId || (currentContext.type === 'TEAM'
        ? currentContext.workspaceId
        : currentContext.workspaceId || 'personal')
    const breadcrumbItems = React.useMemo((): BreadcrumbItem[] => (
        buildTaskDetailBreadcrumbItems(searchParams, {
            title: task?.title,
            parent: task?.parent,
        }).map((item) => item.href
            ? {
                ...item,
                href: translateProjectAiExecutionHref(item.href, task?.workspaceId, task?.projectId) ?? item.href,
            }
            : item)
    ), [searchParams, task?.parent, task?.projectId, task?.title, task?.workspaceId])

    const taskDetailBackHref = React.useMemo(
        () => translateProjectAiExecutionHref(
            getTaskDetailBackHref(searchParams),
            task?.workspaceId,
            task?.projectId
        ),
        [searchParams, task?.projectId, task?.workspaceId]
    )

    useOperationScope({
        workspaceId: resolvedWorkspaceId,
        surface: 'task-detail',
        rootEntity: {
            type: 'task',
            id: taskId,
            name: task?.title || undefined,
        },
        surfaceState: {
            projectId: task?.projectId || undefined,
        },
    })

    // 任务导航
    const { getPrevTaskId, getNextTaskId, getPosition } = useTaskNavigationStore()
    const prevTaskId = getPrevTaskId(taskId)
    const nextTaskId = getNextTaskId(taskId)
    const position = getPosition(taskId)

    const fetchTask = React.useCallback(async () => {
        setRuntimeSummaryError(null)
        setIsRuntimeSummaryLoading(true)

        try {
            const [taskResult, runtimeResult] = await Promise.allSettled([
                getTask(taskId),
                getTaskExecutionRuntimeSummary(taskId),
            ])

            if (taskResult.status === 'fulfilled') {
                const data = taskResult.value
                if (data) {
                    setTask(data as TaskWithSubtasks)
                    setTitleStartValue(data.title)
                    setDescription(data.description || '')
                } else {
                    setTask(null)
                }
            } else {
                console.error('Failed to fetch task:', taskResult.reason)
            }

            if (runtimeResult.status === 'fulfilled') {
                const result = runtimeResult.value
                if (result.success && result.summary) {
                    setRuntimeSummary(result.summary)
                } else {
                    setRuntimeSummary(null)
                    setRuntimeSummaryError(result.message ?? '读取 AI 执行概况失败')
                }
            } else {
                console.error('Failed to fetch task execution runtime summary:', runtimeResult.reason)
                setRuntimeSummary(null)
                setRuntimeSummaryError('读取 AI 执行概况失败')
            }
        } catch (error) {
            console.error('Failed to fetch task:', error)
        } finally {
            setLoading(false)
            setIsRuntimeSummaryLoading(false)
        }
    }, [taskId])

    React.useEffect(() => {
        fetchTask()
    }, [fetchTask])

    // 监听 AI 刷新任务事件
    React.useEffect(() => {
        const handleAiRefreshTask = (event: CustomEvent<{ taskId: string; projectId?: string }>) => {
            if (event.detail.taskId === taskId) {
                console.log('[TaskDetailView] AI refresh task event received:', event.detail)
                fetchTask()
            }
        }

        window.addEventListener('ai-refresh-task', handleAiRefreshTask as EventListener)
        return () => {
            window.removeEventListener('ai-refresh-task', handleAiRefreshTask as EventListener)
        }
    }, [taskId, fetchTask])

    // 快捷键 C：打开新建子任务弹窗（仅父任务）
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!task) return

            // 仅在父任务详情页生效
            if (task?.parentId) return

            // 检查是否按下了 C 键（不区分大小写）
            if (e.key.toLowerCase() !== 'c') return

            // 如果有修饰键，不处理
            if (e.metaKey || e.ctrlKey || e.altKey) return

            // 检查是否有对话框打开（Radix UI Dialog / AlertDialog 等）
            const hasOpenDialog = document.querySelector('[role="dialog"]')
            if (hasOpenDialog) return

            // 检查当前焦点是否在编辑框中
            const activeElement = document.activeElement as HTMLElement | null
            if (activeElement) {
                const tagName = activeElement.tagName.toLowerCase()
                if (
                    tagName === 'input' ||
                    tagName === 'textarea' ||
                    activeElement.isContentEditable
                ) {
                    return
                }
            }

            e.preventDefault()
            setShowSubtaskCreator(true)
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => {
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [task, task?.parentId])

    // 监听任务删除事件，当当前任务被删除时跳转到正确的页面
    useRealtimeEvent(RealtimeEventType.TASK_DELETED, (event) => {
        const payload = event.payload
        if (payload.taskId === taskId) {
            router.push(taskDetailBackHref || '/dashboard?view=my-tasks')
        }
    })

    useRealtimeEvent(RealtimeEventType.TASK_UPDATED, (event) => {
        const payload = event.payload
        if (payload.taskId === taskId) {
            fetchTask()
        }
    })

    useRealtimeEvent(RealtimeEventType.TASK_STATUS_CHANGED, (event) => {
        const payload = event.payload
        if (payload.taskId === taskId) {
            fetchTask()
        }
    })

    React.useEffect(() => {
        const wsId = workspaceId || task?.workspaceId
        if (!wsId) return

        const loadAuxData = async () => {
            const [membersRes, projectsRes] = await Promise.all([
                getWorkspaceAssignableMembers(wsId),
                getAllProjects(wsId),
            ])

            if (membersRes.success && membersRes.members) {
                setMembers((membersRes.members as WorkspaceAssignableMemberRecord[]).map(mapWorkspaceAssignableMemberToOption))
            }

            setProjects(Array.isArray(projectsRes) ? projectsRes : [])
        }
        loadAuxData()
    }, [workspaceId, task?.workspaceId])

    // 加载项目的里程碑
    React.useEffect(() => {
        if (!task?.projectId) {
            setPhases([])
            return
        }

        const loadPhases = async () => {
            try {
                const projectPhases = await getProjectPhases(task.projectId!)
                setPhases(projectPhases.map(p => ({
                    id: p.id,
                    name: p.name,
                    status: p.status,
                })))
            } catch (error) {
                console.error('Failed to load project phases:', error)
                setPhases([])
            }
        }
        loadPhases()
    }, [task?.projectId])

    const handleSubtaskStatusUpdate = async (subtaskId: string, status: TaskStatus) => {
        if (!task) return

        // Optimistic update
        setTask(prev => prev ? {
            ...prev,
            subtasks: prev.subtasks.map(t =>
                t.id === subtaskId ? { ...t, status } : t
            )
        } : null)

        try {
            await updateTask(subtaskId, { status })
            await fetchTask()
        } catch (error) {
            console.error('Failed to update subtask status:', error)
            toast.error('更新子任务状态失败')
            await fetchTask()
        }
    }

    const handleUpdate = async (data: TaskUpdateData) => {
        if (!task) return

        if (data.assigneeId !== undefined) {
            const parsedAssignee = parseAssignableMemberKey(data.assigneeId)
            setTask(prev => prev ? {
                ...prev,
                ...data,
                assigneeId: parsedAssignee?.memberType === 'human' ? parsedAssignee.userId : null,
                assignedAiEmployeeId: parsedAssignee?.memberType === 'ai' ? parsedAssignee.aiEmployeeId : null,
            } : null)
        } else {
            setTask(prev => prev ? { ...prev, ...data } : null)
        }

        try {
            const result = await updateTask(task.id, data)
            if (!result.success) {
                console.error('Failed to update task:', result.message)
                // 更新失败时恢复原数据
                await fetchTask()
                return
            }
            // 当 projectId 变化时，需要刷新任务数据以同步子任务的项目归属
            if (data.projectId !== undefined) {
                await fetchTask()
            }
        } catch (error) {
            console.error('Failed to update task:', error)
            await fetchTask()
        }
    }

    const handleTitleBlur = () => {
        if (task && task.title !== titleStartValue) {
            handleUpdate({ title: task.title })
            setTitleStartValue(task.title)
        }
    }

    const handleTitleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
        const title = event.target.value.replace(/\s*[\r\n]+\s*/g, ' ')
        setTask(prev => prev ? { ...prev, title } : null)
    }

    const handleResolveAskHuman = React.useCallback(async (requestId: string) => {
        if (!task || resolvingAskHumanRequestId) {
            return
        }

        const response = askHumanResponses[requestId]?.trim() ?? ''
        const selectedOptionValue = selectedAskHumanOptions[requestId] ?? null

        if (!response && !selectedOptionValue) {
            toast.error('请先输入答复或选择一个建议选项')
            return
        }

        setResolvingAskHumanRequestId(requestId)
        try {
            const result = await resolveTaskAskHumanRequest(task.id, requestId, {
                response,
                selectedOptionValue,
            })

            if (!result.success) {
                toast.error(result.message ?? '提交 Ask Human 答复失败')
                return
            }

            setAskHumanResponses(prev => {
                const next = { ...prev }
                delete next[requestId]
                return next
            })
            setSelectedAskHumanOptions(prev => {
                const next = { ...prev }
                delete next[requestId]
                return next
            })
            toast.success(
                result.notice
                ?? (result.restartedRun
                    ? '已提交 Ask Human 答复，任务已重新进入待执行。'
                    : (result.remainingOpenAskHumanCount ?? 0) > 0
                        ? `已提交 Ask Human 答复，仍有 ${result.remainingOpenAskHumanCount ?? 0} 个待确认项。`
                        : '已提交 Ask Human 答复')
            )
            await fetchTask()
        } catch (error) {
            console.error('Failed to resolve ask human request:', error)
            toast.error('提交 Ask Human 答复失败')
        } finally {
            setResolvingAskHumanRequestId(null)
        }
    }, [askHumanResponses, fetchTask, resolvingAskHumanRequestId, selectedAskHumanOptions, task])

    const saveDescription = React.useCallback(async (content: string) => {
        if (!task) return
        await updateTask(task.id, { description: content })
    }, [task])

    React.useEffect(() => {
        if (!task || description === task.description) return
        const timer = setTimeout(() => saveDescription(description), 1000)
        return () => clearTimeout(timer)
    }, [description, task, saveDescription])

    // 处理属性工具栏的 Tab 键切换
    const handleToolbarKeyDown = React.useCallback((e: React.KeyboardEvent) => {
        // 获取当前可见属性数量（根据条件动态计算）
        const getVisiblePropertyCount = () => {
            let count = 6 // 优先级、状态、负责人、日期、项目、周计划
            if (task?.reminderTime) count++ // 提醒
            if (task?.projectId && phases.length > 0) count++ // 里程碑
            return count
        }

        const propertyCount = getVisiblePropertyCount()

        if (e.key === 'Tab') {
            e.preventDefault()
            e.stopPropagation()

            if (e.shiftKey) {
                // Shift+Tab: 向前切换
                setFocusedPropertyIndex(prev => {
                    if (prev === null || prev === 0) return propertyCount - 1
                    return prev - 1
                })
            } else {
                // Tab: 向后切换
                setFocusedPropertyIndex(prev => {
                    if (prev === null) return 0
                    if (prev === propertyCount - 1) return 0
                    return prev + 1
                })
            }
        } else if (e.key === 'Escape') {
            // Escape: 退出聚焦模式
            setFocusedPropertyIndex(null)
        } else if (e.key === 'Enter' || e.key === ' ') {
            // Enter 或 Space: 触发当前聚焦项的点击
            if (focusedPropertyIndex !== null && propertyRefs.current[focusedPropertyIndex]) {
                const button = propertyRefs.current[focusedPropertyIndex]?.querySelector('button')
                if (button) {
                    button.click()
                }
            }
        }
    }, [task?.reminderTime, task?.projectId, phases.length, focusedPropertyIndex])

    // 当聚焦属性变化时，滚动到可见区域
    React.useEffect(() => {
        if (focusedPropertyIndex !== null && propertyRefs.current[focusedPropertyIndex]) {
            propertyRefs.current[focusedPropertyIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
        }
    }, [focusedPropertyIndex])


    if (loading) {
        return <div className="flex items-center justify-center h-full text-muted-foreground">加载中...</div>
    }

    if (!task) {
        return <div className="flex items-center justify-center h-full text-muted-foreground">任务不存在</div>
    }

    const currentProject = projects.find(p => p.id === task.projectId)
    const executionProjection = runtimeSummary?.taskProjection ?? {
        lastRunId: task.lastRunId ?? null,
        executionState: task.executionState ?? null,
        executionSummary: task.executionSummary ?? null,
        executionBlockerCode: task.executionBlockerCode ?? null,
        latestOutcomeStatus: task.latestOutcomeStatus ?? null,
    }
    const currentExecutionRun = runtimeSummary?.currentRun ?? null
    const activePacket = runtimeSummary?.activePacket ?? null
    const openAskHumanRequests = runtimeSummary?.openAskHumanRequests ?? []
    const latestRecoveryAction = runtimeSummary?.latestRecoveryAction ?? null
    const latestOutcomeLabel = executionProjection.latestOutcomeStatus
        ? OUTCOME_STATUS_LABELS[executionProjection.latestOutcomeStatus] ?? executionProjection.latestOutcomeStatus
        : null
    const runtimeSummaryText = currentExecutionRun?.summary
        ?? latestRecoveryAction?.summary
        ?? executionProjection.executionSummary
        ?? (task.assignedAiEmployeeId
            ? '已配置 AI 执行，当前还没有新的执行反馈。'
            : '尚未配置 AI 执行。')
    const runtimeBlockerDetails = runtimeSummary?.blockerDetails ?? null
    const runtimeBlockerSummary = currentExecutionRun?.blockerSummary
        ?? runtimeBlockerDetails?.description
        ?? (executionProjection.executionState === 'BLOCKED' ? executionProjection.executionSummary : null)
    const runtimeBlockerCode = currentExecutionRun?.blockerCode
        ?? executionProjection.executionBlockerCode
        ?? runtimeBlockerDetails?.code
        ?? null
    const assignedMemberKey = getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId)
    const isAiOwnedTask = Boolean(task.assignedAiEmployeeId)
    const assignedAiMember = isAiOwnedTask
        ? members.find((member) => member.id === assignedMemberKey && member.memberType === 'ai') ?? null
        : null
    const aiOwnerName = assignedAiMember?.name
        || assignedAiMember?.subtitle
        || task.assignedAiEmployeeId
        || '智能成员'
    const aiSummaryStatusLabel = openAskHumanRequests.length > 0
        ? '待确认'
        : executionProjection.executionState === 'WAITING_LOCAL_PICKUP'
            ? resolveWaitingLocalPickupStatusLabel(currentExecutionRun?.runtimeSessionResumable ?? null)
        : executionProjection.executionState
            ? TASK_AI_SUMMARY_STATUS_LABELS[executionProjection.executionState] ?? '处理中'
            : latestOutcomeLabel
                ?? (runtimeSummaryError ? '摘要暂不可用' : '已接手')
    const latestAiActivityTime = currentExecutionRun
        ? formatRuntimeTimestamp(getProjectedRunTimestamp(currentExecutionRun))
        : latestRecoveryAction
            ? formatRuntimeTimestamp(latestRecoveryAction.createdAt)
        : null
    const aiSummaryText = runtimeSummaryText || (runtimeSummaryError ? '当前无法读取 AI 摘要，请稍后重试。' : '暂无摘要')
    const localExecutionRouting = runtimeSummary?.localExecutionRouting ?? null
    const effectivePermissionPreset = runtimeSummary?.effectivePermissionPreset ?? null
    const recoveryActionLabel = latestRecoveryAction
        ? getRecoveryActionLabel(latestRecoveryAction.actionType)
        : null
    const recoveryKindLabel = latestRecoveryAction
        ? getRecoveryKindLabel(latestRecoveryAction.recoveryKind)
        : null
    const recoveryActionHint = latestRecoveryAction
        ? latestRecoveryAction.actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
            ? '项目经理已补充上下文并创建新的后续执行。'
            : '项目经理已停止继续自动重试，改为等待你的确认。'
        : null
    const runtimeLinkageEntries = currentExecutionRun
        ? [
            {
                label: 'Run',
                value: currentExecutionRun.id,
            },
            {
                label: 'Attempt',
                value: currentExecutionRun.currentAttemptId,
            },
            {
                label: 'Driver',
                value: currentExecutionRun.runtimeEngine,
            },
            {
                label: 'Runtime Session',
                value: currentExecutionRun.runtimeSessionRef,
            },
            {
                label: 'Host Execution',
                value: currentExecutionRun.hostExecutionRef,
            },
            {
                label: 'Logical Session',
                value: currentExecutionRun.logicalSessionId,
            },
            {
                label: 'Resumable',
                value:
                    currentExecutionRun.runtimeSessionResumable === null
                        ? null
                        : currentExecutionRun.runtimeSessionResumable
                            ? 'Yes'
                            : 'No',
            },
            {
                label: 'Resume Token',
                value:
                    currentExecutionRun.resumeTokenPresent === null
                        ? null
                        : currentExecutionRun.resumeTokenPresent
                            ? 'Available'
                            : 'Missing',
            },
        ].filter((entry): entry is { label: string; value: string } => Boolean(entry.value))
        : []
    const activePacketSummaryEntries = activePacket
        ? [
            {
                label: '目标仓库',
                value: activePacket.targetRepositoryName,
            },
            {
                label: '目标模块',
                value: activePacket.targetModules.length > 0 ? activePacket.targetModules.join('，') : null,
            },
            {
                label: '目标路径',
                value: activePacket.targetPaths.length > 0 ? activePacket.targetPaths.join('，') : null,
            },
            {
                label: '范围内',
                value: activePacket.scopeIn.length > 0 ? activePacket.scopeIn.join('，') : null,
            },
            {
                label: '范围外',
                value: activePacket.scopeOut.length > 0 ? activePacket.scopeOut.join('，') : null,
            },
        ].filter((entry): entry is { label: string; value: string } => Boolean(entry.value))
        : []
    const hasPendingExecution = executionProjection.executionState === 'WAITING_LOCAL_PICKUP'
        || executionProjection.executionState === 'PICKED_UP'
        || executionProjection.executionState === 'NEED_MORE_WORK'
    const restartActionLabel = executionProjection.lastRunId || currentExecutionRun ? '重新派发执行' : '启动 AI 执行'
    const restartDisabledReason = openAskHumanRequests.length > 0
        ? '当前存在待确认项，请先提交 Ask Human 答复。'
        : hasPendingExecution
            ? '当前执行仍在进行中，无需重新派发。'
            : null
    const aiExecutionViewHref = (() => {
        const params = new URLSearchParams()
        params.set('view', 'ai-execution')
        if (task.workspaceId) {
            params.set('id', task.workspaceId)
        }
        if (task.projectId) {
            params.set('aiProjectFilter', task.projectId)
        }
        if (task.assignedAiEmployeeId) {
            params.set('aiEmployeeFilter', task.assignedAiEmployeeId)
        }
        if (localExecutionRouting?.repositoryId) {
            params.set('aiRepositoryFilter', localExecutionRouting.repositoryId)
        }
        return `/dashboard?${params.toString()}`
    })()
    const pickupInfoText = buildAiExecutionPickupText({
        taskId: task.id,
        taskTitle: task.title,
        aiOwnerName,
        statusLabel: aiSummaryStatusLabel,
        summaryText: aiSummaryText,
        latestRecoveryAction,
        currentRun: currentExecutionRun,
        localExecutionRouting,
        activePacket,
        blockerCode: runtimeBlockerCode,
        blockerSummary: runtimeBlockerSummary,
        effectivePermissionPreset,
    })
    const recoveryActionEntries = latestRecoveryAction
        ? [
            {
                label: '时间',
                value: formatRuntimeTimestamp(latestRecoveryAction.createdAt),
                monospace: false,
            },
            {
                label: 'Follow-up Run',
                value: latestRecoveryAction.followUpRunId,
                monospace: true,
            },
            {
                label: 'Follow-up Attempt',
                value: latestRecoveryAction.followUpAttemptId,
                monospace: true,
            },
            {
                label: 'Ask Human',
                value: latestRecoveryAction.askHumanRequestId,
                monospace: true,
            },
            {
                label: '阻塞码',
                value: latestRecoveryAction.blockerCode,
                monospace: false,
            },
        ].filter((entry): entry is { label: string; value: string; monospace: boolean } => Boolean(entry.value))
        : []
    const localExecutionRoutingEntries = localExecutionRouting
        ? [
            {
                label: 'Project',
                value:
                    localExecutionRouting.projectName && localExecutionRouting.projectId
                        ? `${localExecutionRouting.projectName} (${localExecutionRouting.projectId})`
                        : localExecutionRouting.projectName ?? localExecutionRouting.projectId,
                monospace: false,
            },
            {
                label: 'Repository',
                value:
                    localExecutionRouting.repositoryName && localExecutionRouting.repositoryId
                        ? `${localExecutionRouting.repositoryName} (${localExecutionRouting.repositoryId})`
                        : localExecutionRouting.repositoryName ?? localExecutionRouting.repositoryId,
                monospace: false,
            },
            {
                label: 'Resolved CWD',
                value: localExecutionRouting.resolvedCwd,
                monospace: true,
            },
            {
                label: 'Working Directory Hint',
                value: localExecutionRouting.workingDirectoryHint,
                monospace: true,
            },
            {
                label: 'Repository Path Hint',
                value: localExecutionRouting.repositoryPathHint,
                monospace: true,
            },
        ].filter((entry): entry is { label: string; value: string; monospace: boolean } => Boolean(entry.value))
        : []
    const wsId = workspaceId || task?.workspaceId
    const hasReminder = Boolean(task.reminderTime)
    const hasPhase = Boolean(task.projectId && phases.length > 0)
    const reminderPropertyIndex = 5
    const phasePropertyIndex = reminderPropertyIndex + (hasReminder ? 1 : 0)
    const cyclePropertyIndex = reminderPropertyIndex + (hasReminder ? 1 : 0) + (hasPhase ? 1 : 0)

    const dispatchAiRefreshEvents = () => {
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
                detail: {
                    projectId: task.projectId,
                },
            }))
        }
    }

    const handleRestartAiExecution = async () => {
        if (isRestartingExecution || restartDisabledReason) {
            if (restartDisabledReason) {
                toast.error(restartDisabledReason)
            }
            return
        }

        setIsRestartingExecution(true)

        try {
            const result = await startTaskExecutionRun(task.id, {
                generationReason: 'TASK_DETAIL_MANUAL_RESTART',
                triggerType: 'MANUAL_RESTART',
                reason: 'TASK_DETAIL_MANUAL_RESTART',
            })

            if (!result.success) {
                toast.error(result.message ?? '重新派发 AI 执行失败')
                return
            }

            dispatchAiRefreshEvents()
            toast.success(
                result.run?.runStatus
                    ? `已重新派发 AI 执行，当前状态：${TASK_RUNTIME_RUN_STATUS_LABELS[result.run.runStatus] ?? result.run.runStatus}`
                    : '已重新派发 AI 执行'
            )
            await fetchTask()
        } catch (error) {
            console.error('Failed to restart AI execution:', error)
            toast.error('重新派发 AI 执行失败')
        } finally {
            setIsRestartingExecution(false)
        }
    }

    const handleCopyPickupInfo = async () => {
        try {
            await navigator.clipboard.writeText(pickupInfoText)
            toast.success('本地领取信息已复制')
        } catch (error) {
            console.error('Failed to copy AI pickup info:', error)
            toast.error('复制本地领取信息失败')
        }
    }

    return (
        <div className="flex h-full bg-background">
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                {/* 面包屑 + 任务导航栏 */}
                <div className="flex items-center justify-between h-10 border-b border-border/40 shrink-0" style={{ paddingLeft: '36px', paddingRight: '28px' }}>
                    <WorkspaceBreadcrumb items={breadcrumbItems} />
                    <div className="flex items-center gap-2">
                        {position && position.total > 1 ? (
                            <div className="flex items-center gap-1">
                            <span className="mr-1 shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                                {position.current}/{position.total}
                            </span>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                disabled={!prevTaskId}
                                onClick={() => prevTaskId && router.push(buildNestedTaskDetailUrl(prevTaskId, searchParams))}
                            >
                                <ChevronUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                disabled={!nextTaskId}
                                onClick={() => nextTaskId && router.push(buildNestedTaskDetailUrl(nextTaskId, searchParams))}
                            >
                                <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                            </div>
                        ) : null}
                    </div>
                </div>
                <ScrollArea className="flex-1 overflow-auto">
                    <div className="mx-auto max-w-4xl p-8 space-y-4">
                        <div className="space-y-4">
                            <TextareaAutosize
                                value={task.title}
                                onChange={handleTitleChange}
                                onBlur={handleTitleBlur}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault()
                                        descriptionEditorRef.current?.commands.focus()
                                    }
                                }}
                                className="w-full resize-none overflow-hidden border-none bg-transparent px-0 text-3xl font-bold leading-tight shadow-none outline-none placeholder:text-muted-foreground focus-visible:ring-0"
                                minRows={1}
                                placeholder="任务标题"
                            />
                            <div
                                tabIndex={0}
                                onKeyDown={handleToolbarKeyDown}
                                onBlur={(e) => {
                                    // 如果焦点移出工具栏容器，则清除聚焦状态
                                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                        setFocusedPropertyIndex(null)
                                    }
                                }}
                                className="outline-none"
                            >
                                <AdaptiveToolbar className="mt-1.5 min-h-[28px]">
                                    {/* 1. 优先级 */}
                                    <div
                                        ref={el => { propertyRefs.current[0] = el }}
                                        className={cn(
                                            "rounded-md transition-colors",
                                            focusedPropertyIndex === 0 && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        <PrioritySignal
                                            priority={task.priority}
                                            onChange={(val) => handleUpdate({ priority: val })}
                                            showLabel
                                            className="h-7 px-2 text-xs gap-1.5 font-normal hover:bg-muted/50 transition-colors rounded-md border-0"
                                        />
                                    </div>

                                    {/* 2. 状态 */}
                                    <div
                                        ref={el => { propertyRefs.current[1] = el }}
                                        className={cn(
                                            "rounded-md transition-colors",
                                            focusedPropertyIndex === 1 && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        <StatusToggle
                                            status={task.status}
                                            onChange={(val) => handleUpdate({ status: val })}
                                            showLabel
                                            className="h-7 px-2 text-xs gap-1.5 font-normal hover:bg-muted/50 transition-colors rounded-md border-0"
                                        />
                                    </div>

                                    {/* 3. 负责人 */}
                                    <div
                                        ref={el => { propertyRefs.current[2] = el }}
                                        className={cn(
                                            "rounded-md transition-colors",
                                            focusedPropertyIndex === 2 && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        <AssigneeSelector
                                            value={assignedMemberKey}
                                            onChange={(id) => handleUpdate({ assigneeId: id })}
                                            members={members}
                                            size="sm"
                                            className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 border-0 shadow-none bg-transparent"
                                        />
                                    </div>

                                    {/* 4. 日期 */}
                                    <div
                                        ref={el => { propertyRefs.current[3] = el }}
                                        className={cn(
                                            "rounded-md transition-colors",
                                            focusedPropertyIndex === 3 && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        <DateTimeRangePicker
                                            value={{
                                                start: task.startTime ? new Date(task.startTime) : null,
                                                end: task.endTime ? new Date(task.endTime) : null,
                                            }}
                                            onChange={({ start, end }) => handleUpdate({ startTime: start, endTime: end })}
                                            showTime
                                            requireEndAfterStart
                                            minEndOffsetMs={60_000}
                                            deferOnChange
                                            placeholder="日期"
                                            startLabel="开始"
                                            endLabel="结束"
                                            display="singleLine"
                                            buttonVariant="ghost"
                                            buttonSize="sm"
                                            buttonClassName="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md"
                                        />
                                    </div>

                                    {/* 5. 项目 */}
                                    <div
                                        ref={el => { propertyRefs.current[4] = el }}
                                        className={cn(
                                            "flex items-center rounded-md transition-colors",
                                            focusedPropertyIndex === 4 && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        {task.parentId ? (
                                            <div className="flex items-center gap-1.5 px-2 h-7 rounded-md hover:bg-muted/50 text-xs transition-colors text-muted-foreground cursor-default">
                                                {currentProject ? (
                                                    <>
                                                        <span
                                                            className="w-3.5 h-3.5 rounded-sm shrink-0"
                                                            style={{ backgroundColor: currentProject.color || '#6366F1' }}
                                                        />
                                                        <span className="truncate max-w-[120px]">{currentProject.name}</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <LayoutGrid className="w-3.5 h-3.5" />
                                                        <span>收件箱</span>
                                                    </>
                                                )}
                                            </div>
                                        ) : (
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button variant="ghost" size="sm" className="h-7 text-xs px-2 gap-1.5 font-normal text-muted-foreground hover:text-foreground">
                                                        {currentProject ? (
                                                            <>
                                                                <span
                                                                    className="w-3.5 h-3.5 rounded-sm shrink-0"
                                                                    style={{ backgroundColor: currentProject.color || '#6366F1' }}
                                                                />
                                                                <span className="truncate max-w-[120px]">{currentProject.name}</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <LayoutGrid className="w-3.5 h-3.5" />
                                                                <span>收件箱</span>
                                                            </>
                                                        )}
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-[200px] p-0" align="start">
                                                    <Command>
                                                        <CommandInput placeholder="搜索项目..." />
                                                        <CommandList>
                                                            <CommandEmpty>未找到项目</CommandEmpty>
                                                            <CommandGroup>
                                                                <CommandItem
                                                                    value="none"
                                                                    onSelect={() => handleUpdate({ projectId: null })}
                                                                >
                                                                    <LayoutGrid className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                                                                    <span>收件箱</span>
                                                                    {!task.projectId && (
                                                                        <Check className="w-3.5 h-3.5 ml-auto" />
                                                                    )}
                                                                </CommandItem>
                                                                {projects.map((project) => (
                                                                    <CommandItem
                                                                        key={project.id}
                                                                        value={project.name}
                                                                        onSelect={() => handleUpdate({ projectId: project.id })}
                                                                    >
                                                                        <span
                                                                            className="w-3 h-3 rounded-sm mr-2 shrink-0"
                                                                            style={{ backgroundColor: project.color || '#6366F1' }}
                                                                        />
                                                                        <span className="truncate">{project.name}</span>
                                                                        {task.projectId === project.id && (
                                                                            <Check className="w-3.5 h-3.5 ml-auto" />
                                                                        )}
                                                                    </CommandItem>
                                                                ))}
                                                            </CommandGroup>
                                                        </CommandList>
                                                    </Command>
                                                </PopoverContent>
                                            </Popover>
                                        )}
                                    </div>

                                    {/* 6. 提醒 */}
                                    {hasReminder ? (
                                        <div
                                            ref={el => { propertyRefs.current[reminderPropertyIndex] = el }}
                                            className={cn(
                                                "rounded-md transition-colors",
                                                focusedPropertyIndex === reminderPropertyIndex && "bg-muted ring-2 ring-primary/50"
                                            )}
                                        >
                                            <DateTimeSelector
                                                value={task.reminderTime ? new Date(task.reminderTime) : null}
                                                onChange={(date) => handleUpdate({ reminderTime: date })}
                                                placeholder="提醒"
                                                icon={Bell}
                                                className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 border-0 shadow-none bg-transparent"
                                            />
                                        </div>
                                    ) : null}

                                    {/* 7. 阶段 */}
                                    {hasPhase && (
                                        <div
                                            ref={el => { propertyRefs.current[phasePropertyIndex] = el }}
                                            className={cn(
                                                "flex items-center rounded-md transition-colors",
                                                focusedPropertyIndex === phasePropertyIndex && "bg-muted ring-2 ring-primary/50"
                                            )}
                                        >
                                            {task.parentId ? (
                                                <div className="flex items-center gap-1.5 px-2 h-7 rounded-md hover:bg-muted/50 text-xs transition-colors text-muted-foreground cursor-default">
                                                    {task.phaseId ? (
                                                        <>
                                                            <Circle className="w-3.5 h-3.5 text-blue-500 fill-blue-500" />
                                                            <span className="truncate max-w-[100px]">{phases.find(p => p.id === task.phaseId)?.name || '未知阶段'}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Circle className="w-3.5 h-3.5 text-muted-foreground" />
                                                            <span className="text-muted-foreground">未规划</span>
                                                        </>
                                                    )}
                                                </div>
                                            ) : (
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <Button variant="ghost" size="sm" className="h-7 text-xs px-2 gap-1.5 font-normal text-muted-foreground hover:text-foreground">
                                                            {task.phaseId ? (
                                                                <>
                                                                    <Circle className="w-3.5 h-3.5 text-blue-500 fill-blue-500" />
                                                                    <span className="truncate max-w-[100px]">{phases.find(p => p.id === task.phaseId)?.name || '未知阶段'}</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Circle className="w-3.5 h-3.5 text-muted-foreground" />
                                                                    <span className="text-muted-foreground">未规划</span>
                                                                </>
                                                            )}
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-[200px] p-0" align="start">
                                                        <Command>
                                                            <CommandInput placeholder="搜索阶段..." />
                                                            <CommandList>
                                                                <CommandEmpty>未找到阶段</CommandEmpty>
                                                                <CommandGroup>
                                                                    <CommandItem
                                                                        value="none"
                                                                        onSelect={() => handleUpdate({ phaseId: null })}
                                                                    >
                                                                        <Circle className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                                                                        <span>未规划 (Backlog)</span>
                                                                        {!task.phaseId && (
                                                                            <Check className="w-3.5 h-3.5 ml-auto" />
                                                                        )}
                                                                    </CommandItem>
                                                                    {phases.map((phase) => (
                                                                        <CommandItem
                                                                            key={phase.id}
                                                                            value={phase.name}
                                                                            onSelect={() => handleUpdate({ phaseId: phase.id })}
                                                                        >
                                                                            <Circle className="w-3.5 h-3.5 mr-2 text-blue-500 fill-blue-500" />
                                                                            <span className="truncate">{phase.name}</span>
                                                                            {task.phaseId === phase.id && (
                                                                                <Check className="w-3.5 h-3.5 ml-auto" />
                                                                            )}
                                                                        </CommandItem>
                                                                    ))}
                                                                </CommandGroup>
                                                            </CommandList>
                                                        </Command>
                                                    </PopoverContent>
                                                </Popover>
                                            )}
                                        </div>
                                    )}

                                    {/* 8. 周计划 */}
                                    <div
                                        ref={el => { propertyRefs.current[cyclePropertyIndex] = el }}
                                        className={cn(
                                            "rounded-md transition-colors px-2 py-1.5",
                                            focusedPropertyIndex === cyclePropertyIndex && "bg-muted ring-2 ring-primary/50"
                                        )}
                                    >
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs text-muted-foreground">周计划</span>
                                            {task.weeklyPlans.length > 0 ? (
                                                task.weeklyPlans.map((weeklyPlan) => (
                                                    <button
                                                        key={weeklyPlan.id}
                                                        type="button"
                                                        onClick={() => router.push(`/dashboard?view=weekly-plan&cycleId=${weeklyPlan.id}`)}
                                                    >
                                                        <Badge variant="secondary" className="cursor-pointer rounded-md text-[10px] font-normal hover:bg-accent">
                                                            {weeklyPlan.startDate.getMonth() + 1}/{weeklyPlan.startDate.getDate()}-{weeklyPlan.endDate.getMonth() + 1}/{weeklyPlan.endDate.getDate()}
                                                        </Badge>
                                                    </button>
                                                ))
                                            ) : (
                                                <span className="text-xs text-muted-foreground">未归属周计划</span>
                                            )}
                                        </div>
                                    </div>
                                </AdaptiveToolbar>
                            </div>
                        </div>

                        {isAiOwnedTask ? (
                            <div className="rounded-xl border border-border/60 bg-muted/20 p-4" data-testid="task-ai-summary-panel">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="space-y-1">
                                        <div className="text-sm font-medium">AI 摘要</div>
                                        <p className="text-xs text-muted-foreground">
                                            当前由 {aiOwnerName} 负责。你可以在这里继续派发、复制领取信息，完整过程请到 AI 执行页查看。
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {isRuntimeSummaryLoading ? (
                                            <div className="flex items-center text-xs text-muted-foreground">
                                                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                                                同步中...
                                            </div>
                                        ) : null}
                                        <Badge variant="secondary" className="rounded-md text-[10px] font-normal">
                                            {aiSummaryStatusLabel}
                                        </Badge>
                                    </div>
                                </div>

                                <div className="mt-4 space-y-4">
                                    <div
                                        className="rounded-lg border bg-background/80 px-4 py-3"
                                        data-testid="task-ai-summary-actions-panel"
                                    >
                                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                            <div className="space-y-1">
                                                <div className="text-[11px] text-muted-foreground">执行控制</div>
                                                <p className="text-sm leading-6 text-foreground">
                                                    可以直接重新派发当前任务，或将领取上下文复制给本地 Codex / Claude Code。
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    onClick={() => {
                                                        void handleRestartAiExecution()
                                                    }}
                                                    disabled={isRestartingExecution || Boolean(restartDisabledReason)}
                                                    data-testid="task-ai-summary-restart-button"
                                                >
                                                    {isRestartingExecution ? (
                                                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <RefreshCcw className="mr-2 h-3.5 w-3.5" />
                                                    )}
                                                    {restartActionLabel}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => {
                                                        void handleCopyPickupInfo()
                                                    }}
                                                    data-testid="task-ai-summary-copy-pickup-button"
                                                >
                                                    <Copy className="mr-2 h-3.5 w-3.5" />
                                                    复制本地领取信息
                                                </Button>
                                                {optionalFeaturesEnabled && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => router.push(aiExecutionViewHref)}
                                                        data-testid="task-ai-summary-open-execution-button"
                                                    >
                                                        <ExternalLink className="mr-2 h-3.5 w-3.5" />
                                                        打开 AI 执行页
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                        {restartDisabledReason ? (
                                            <p className="mt-3 text-xs text-muted-foreground">
                                                {restartDisabledReason}
                                            </p>
                                        ) : null}
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <div className="rounded-lg border bg-background/80 px-3 py-3">
                                            <div className="text-[11px] text-muted-foreground">AI 负责人</div>
                                            <div className="mt-1 text-sm font-medium text-foreground" data-testid="task-ai-summary-owner">
                                                {aiOwnerName}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border bg-background/80 px-3 py-3">
                                            <div className="text-[11px] text-muted-foreground">最近状态</div>
                                            <div className="mt-1 text-sm font-medium text-foreground" data-testid="task-ai-summary-status">
                                                {aiSummaryStatusLabel}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border bg-background/80 px-3 py-3">
                                            <div className="text-[11px] text-muted-foreground">最近更新时间</div>
                                            <div className="mt-1 text-sm font-medium text-foreground" data-testid="task-ai-summary-updated-at">
                                                {latestAiActivityTime ?? '暂无'}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="rounded-lg border bg-background/80 px-4 py-3">
                                        <div className="text-[11px] text-muted-foreground">最近 AI 动作摘要</div>
                                        <p className="mt-1 text-sm leading-6 text-foreground" data-testid="task-ai-summary-text">
                                            {aiSummaryText}
                                        </p>
                                    </div>

                                    {latestRecoveryAction ? (
                                        <div
                                            className={cn(
                                                'rounded-lg border px-4 py-3',
                                                latestRecoveryAction.actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
                                                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                                                    : 'border-amber-200 bg-amber-50/80 text-amber-950'
                                            )}
                                            data-testid="task-ai-recovery-panel"
                                        >
                                            <div className="flex flex-wrap items-center gap-2">
                                                <div className="text-[11px] font-medium">项目经理恢复动作</div>
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        'text-[10px] font-normal',
                                                        latestRecoveryAction.actionType === 'TASK_RUNTIME_AUTO_RETRY_TRIGGERED'
                                                            ? 'border-emerald-300 bg-white/80 text-emerald-700'
                                                            : 'border-amber-300 bg-white/80 text-amber-700'
                                                    )}
                                                >
                                                    {recoveryActionLabel}
                                                </Badge>
                                                <Badge variant="outline" className="text-[10px] font-normal">
                                                    {recoveryKindLabel}
                                                </Badge>
                                                {latestRecoveryAction.retryCount !== null ? (
                                                    <Badge variant="secondary" className="text-[10px] font-normal">
                                                        第 {latestRecoveryAction.retryCount}
                                                        {latestRecoveryAction.maxRetryCount !== null
                                                            ? ` / ${latestRecoveryAction.maxRetryCount}`
                                                            : ''} 次
                                                    </Badge>
                                                ) : null}
                                            </div>
                                            <p className="mt-2 text-sm leading-6">
                                                {latestRecoveryAction.summary ?? recoveryActionHint}
                                            </p>
                                            {recoveryActionHint && latestRecoveryAction.summary && latestRecoveryAction.summary !== recoveryActionHint ? (
                                                <p className="mt-2 text-xs leading-5 text-current/75">
                                                    {recoveryActionHint}
                                                </p>
                                            ) : null}
                                            {recoveryActionEntries.length > 0 ? (
                                                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                                    {recoveryActionEntries.map(entry => (
                                                        <div
                                                            key={entry.label}
                                                            className="rounded-md border border-current/10 bg-white/70 px-3 py-2"
                                                        >
                                                            <div className="text-[10px] uppercase tracking-wide text-current/60">
                                                                {entry.label}
                                                            </div>
                                                            <div
                                                                className={cn(
                                                                    'mt-1 text-xs text-current',
                                                                    entry.monospace && 'break-all font-mono'
                                                                )}
                                                            >
                                                                {entry.value}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    {activePacket ? (
                                        <div
                                            className="rounded-lg border bg-background/80 px-4 py-3"
                                            data-testid="task-ai-packet-summary-panel"
                                        >
                                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                                <div>
                                                    <div className="text-[11px] text-muted-foreground">执行任务包</div>
                                                    <div className="mt-1 text-sm font-medium text-foreground">
                                                        {activePacket.summary ?? '已生成执行任务包'}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Badge variant="outline" className="rounded-md text-[10px] font-normal">
                                                        v{activePacket.version}
                                                    </Badge>
                                                    {effectivePermissionPreset ? (
                                                        <Badge variant="secondary" className="rounded-md text-[10px] font-normal">
                                                            {effectivePermissionPreset}
                                                        </Badge>
                                                    ) : null}
                                                </div>
                                            </div>

                                            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                                                <div className="rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        问题定义
                                                    </div>
                                                    <p className="mt-1 text-sm leading-6 text-foreground">
                                                        {activePacket.problemStatement ?? '暂无'}
                                                    </p>
                                                </div>
                                                <div className="rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        技术目标
                                                    </div>
                                                    <p className="mt-1 text-sm leading-6 text-foreground">
                                                        {activePacket.technicalGoal ?? '暂无'}
                                                    </p>
                                                </div>
                                                <div className="rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        完成定义
                                                    </div>
                                                    <p className="mt-1 text-sm leading-6 text-foreground">
                                                        {activePacket.definitionOfDone ?? '暂无'}
                                                    </p>
                                                </div>
                                            </div>

                                            {activePacketSummaryEntries.length > 0 ? (
                                                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                                    {activePacketSummaryEntries.map(entry => (
                                                        <div key={entry.label} className="rounded-md border bg-muted/30 px-3 py-2">
                                                            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                                {entry.label}
                                                            </div>
                                                            <div className="mt-1 text-xs leading-5 text-foreground">
                                                                {entry.value}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : null}

                                            {activePacket.implementationSteps.length > 0 ? (
                                                <div className="mt-3 rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        实施步骤
                                                    </div>
                                                    <div className="mt-2 space-y-2">
                                                        {activePacket.implementationSteps.map((step, index) => (
                                                            <div key={`${activePacket.id}-step-${index}`} className="flex gap-2 text-sm leading-6 text-foreground">
                                                                <span className="font-mono text-xs text-muted-foreground">
                                                                    {index + 1}.
                                                                </span>
                                                                <span>{step}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}

                                            {activePacket.acceptanceCriteria.length > 0 ? (
                                                <div className="mt-3 rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        验收标准
                                                    </div>
                                                    <div className="mt-2 space-y-2">
                                                        {activePacket.acceptanceCriteria.map((criterion, index) => (
                                                            <div key={`${activePacket.id}-acceptance-${index}`} className="flex gap-2 text-sm leading-6 text-foreground">
                                                                <span className="text-muted-foreground">•</span>
                                                                <span>{criterion}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}

                                            {activePacket.recentClarifications.length > 0 ? (
                                                <div className="mt-3 rounded-md border bg-muted/20 px-3 py-3">
                                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                        最近澄清
                                                    </div>
                                                    <div className="mt-2 space-y-2">
                                                        {activePacket.recentClarifications.map((clarification, index) => (
                                                            <div key={`${activePacket.id}-clarification-${index}`} className="flex gap-2 text-sm leading-6 text-foreground">
                                                                <span className="text-muted-foreground">•</span>
                                                                <span>{clarification}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    {runtimeLinkageEntries.length > 0 ? (
                                        <div className="rounded-lg border bg-background/80 px-4 py-3">
                                            <div className="text-[11px] text-muted-foreground">Runtime Linkage</div>
                                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                {runtimeLinkageEntries.map(entry => (
                                                    <div key={entry.label} className="rounded-md border bg-muted/30 px-3 py-2">
                                                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                            {entry.label}
                                                        </div>
                                                        <div className="mt-1 break-all font-mono text-xs text-foreground">
                                                            {entry.value}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {localExecutionRoutingEntries.length > 0 ? (
                                        <div className="rounded-lg border bg-background/80 px-4 py-3">
                                            <div className="text-[11px] text-muted-foreground">本地执行路由</div>
                                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                {localExecutionRoutingEntries.map(entry => (
                                                    <div key={entry.label} className="rounded-md border bg-muted/30 px-3 py-2">
                                                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                                            {entry.label}
                                                        </div>
                                                        <div
                                                            className={cn(
                                                                "mt-1 text-xs text-foreground",
                                                                entry.monospace && "break-all font-mono"
                                                            )}
                                                        >
                                                            {entry.value}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {runtimeBlockerSummary || runtimeBlockerCode ? (
                                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <div className="text-[11px] font-medium">当前阻塞</div>
                                                {runtimeBlockerCode ? (
                                                    <Badge variant="outline" className="border-amber-300 bg-white/70 text-[10px] font-normal text-amber-700">
                                                        {runtimeBlockerCode}
                                                    </Badge>
                                                ) : null}
                                            </div>
                                            {runtimeBlockerDetails?.title ? (
                                                <div className="mt-1 text-sm font-medium text-amber-900">
                                                    {runtimeBlockerDetails.title}
                                                </div>
                                            ) : null}
                                            <p className="mt-1 text-sm leading-6">
                                                {runtimeBlockerSummary ?? '当前执行存在阻塞，等待处理。'}
                                            </p>
                                            {runtimeBlockerDetails?.recommendedAction ? (
                                                <p className="mt-2 text-xs leading-5 text-amber-900/80">
                                                    建议：{runtimeBlockerDetails.recommendedAction}
                                                </p>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    {openAskHumanRequests.length > 0 ? (
                                        <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <div className="text-[11px] font-medium text-sky-900">待确认项</div>
                                                <Badge variant="outline" className="border-sky-300 bg-white/80 text-[10px] font-normal text-sky-700">
                                                    {openAskHumanRequests.length} 个 Ask Human
                                                </Badge>
                                            </div>
                                            <p className="mt-2 text-sm leading-6 text-sky-950/90">
                                                当前执行需要你补充信息或确认决策，提交答复后可继续推进。
                                            </p>
                                            <div className="mt-3 space-y-3">
                                                {openAskHumanRequests.map((request) => {
                                                    const selectedOptionValue = selectedAskHumanOptions[request.id] ?? ''
                                                    const isResolving = resolvingAskHumanRequestId === request.id

                                                    return (
                                                        <div
                                                            key={request.id}
                                                            className="rounded-md border border-sky-200/80 bg-white/85 px-3 py-3"
                                                        >
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <div className="text-sm font-medium text-sky-950">
                                                                    {request.title}
                                                                </div>
                                                                <Badge variant="secondary" className="text-[10px] font-normal">
                                                                    {request.type}
                                                                </Badge>
                                                                {request.blockerCode ? (
                                                                    <Badge variant="outline" className="text-[10px] font-normal">
                                                                        {request.blockerCode}
                                                                    </Badge>
                                                                ) : null}
                                                            </div>
                                                            <p className="mt-2 text-sm leading-6 text-foreground">
                                                                {request.question}
                                                            </p>
                                                            {request.contextSummary ? (
                                                                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                                                                    背景：{request.contextSummary}
                                                                </p>
                                                            ) : null}
                                                            {request.impactSummary ? (
                                                                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                                                    影响：{request.impactSummary}
                                                                </p>
                                                            ) : null}
                                                            {request.options.length > 0 ? (
                                                                <div className="mt-3 flex flex-wrap gap-2">
                                                                    {request.options.map((option) => {
                                                                        const isSelected = selectedOptionValue === option.value
                                                                        const isRecommended = request.recommendedOptionValue === option.value

                                                                        return (
                                                                            <Button
                                                                                key={`${request.id}-${option.value}`}
                                                                                type="button"
                                                                                variant={isSelected ? 'default' : 'outline'}
                                                                                size="sm"
                                                                                className="h-auto min-h-8 px-3 py-2 text-left"
                                                                                onClick={() => {
                                                                                    setSelectedAskHumanOptions(prev => ({
                                                                                        ...prev,
                                                                                        [request.id]: option.value,
                                                                                    }))
                                                                                }}
                                                                            >
                                                                                {isRecommended ? `${option.label}（推荐）` : option.label}
                                                                            </Button>
                                                                        )
                                                                    })}
                                                                </div>
                                                            ) : null}
                                                            <div className="mt-3">
                                                                <Textarea
                                                                    value={askHumanResponses[request.id] ?? ''}
                                                                    onChange={(event) => {
                                                                        const nextValue = event.target.value
                                                                        setAskHumanResponses(prev => ({
                                                                            ...prev,
                                                                            [request.id]: nextValue,
                                                                        }))
                                                                    }}
                                                                    placeholder="输入你的答复，说明确认结果、补充信息或选项理由。"
                                                                    className="min-h-24 bg-background"
                                                                />
                                                            </div>
                                                            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                                                <div className="text-xs text-muted-foreground">
                                                                    创建时间：{formatRuntimeTimestamp(request.createdAt) ?? '未知'}
                                                                </div>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() => {
                                                                        void handleResolveAskHuman(request.id)
                                                                    }}
                                                                    disabled={isResolving}
                                                                >
                                                                    {isResolving ? '提交中...' : '提交答复'}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}

                        <div className="space-y-2">
                            <AiEditor
                                content={description}
                                onChange={(html) => setDescription(html)}
                                onEditorReady={(editor) => { descriptionEditorRef.current = editor }}
                                placeholder="添加描述..."
                                minHeight="120px"
                                variant="minimal"
                                className="border-none bg-transparent"
                            />
                        </div>

                        {/* 子任务区域（只有非子任务才能添加子任务，限制为2级） */}
                        {!task.parentId && (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <button
                                        onClick={() => setIsSubtasksCollapsed(!isSubtasksCollapsed)}
                                        className="text-sm font-medium text-muted-foreground flex items-center gap-2 hover:text-foreground transition-colors"
                                    >
                                        <ChevronRight className={cn(
                                            "w-4 h-4 transition-transform duration-200",
                                            !isSubtasksCollapsed && "rotate-90"
                                        )} />
                                        子任务
                                        <span className="text-xs bg-muted px-1.5 py-0.5 rounded-full">
                                            {task.subtasks?.length || 0}
                                        </span>
                                    </button>
                                    <div className="h-px flex-1 bg-border/40 mx-4" />
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={() => setShowSubtaskCreator(true)}
                                    >
                                        <Plus className="w-4 h-4" />
                                    </Button>
                                </div>

                                {!isSubtasksCollapsed && (
                                    <div className="space-y-1 pl-4">
                                        {task.subtasks?.map(subtask => {
                                            return (
                                                <div
                                                    key={subtask.id}
                                                    className={cn(
                                                        "flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 group cursor-pointer transition-colors",
                                                        subtask.status === 'ARCHIVED' && "opacity-60"
                                                    )}
                                                    onClick={() => router.push(buildNestedTaskDetailUrl(subtask.id, searchParams))}
                                                >
                                                    <div onClick={(e) => e.stopPropagation()}>
                                                        <StatusToggle
                                                            status={subtask.status}
                                                            onChange={(s) => handleSubtaskStatusUpdate(subtask.id, s)}
                                                        />
                                                    </div>
                                                    <span className={cn(
                                                        "flex-1 text-sm truncate",
                                                        subtask.status === 'ARCHIVED' && "line-through text-muted-foreground"
                                                    )}>
                                                        {subtask.title}
                                                    </span>
                                                    <div className="opacity-0 group-hover:opacity-100 text-xs text-muted-foreground">
                                                        {formatTaskCode(subtask.number)}
                                                    </div>
                                                    {getAssignedMemberKey(subtask.assigneeId, subtask.assignedAiEmployeeId) && (
                                                        <Avatar className="w-5 h-5">
                                                            <AvatarFallback className="text-[9px]">
                                                                {members.find(m => m.id === getAssignedMemberKey(subtask.assigneeId, subtask.assignedAiEmployeeId))?.name?.slice(0, 1) || 'U'}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                    )}
                                                </div>
                                            )
                                        })}

                                        {/* 没有子任务时显示默认创建按钮 */}
                                        {(!task.subtasks || task.subtasks.length === 0) && !showSubtaskCreator && (
                                            <button
                                                onClick={() => setShowSubtaskCreator(true)}
                                                className="w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-muted-foreground border border-dashed border-border rounded-lg hover:border-primary/50 hover:text-foreground transition-colors"
                                            >
                                                <span className="flex items-center gap-2">
                                                    <Plus className="h-4 w-4" />
                                                    <span>新建子任务...</span>
                                                </span>
                                                <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground opacity-100">
                                                    C
                                                </kbd>
                                            </button>
                                        )}

                                        {/* 子任务创建对话框 */}
                                        <TaskFormDialog
                                            open={showSubtaskCreator}
                                            onOpenChange={setShowSubtaskCreator}
                                            mode="create"
                                            title="新建子任务"
                                            workspaceId={wsId!}
                                            currentUserId={currentUserId}
                                            projects={projects}
                                            selectedProjectId={task.projectId}
                                            members={members}
                                            isSubtask={true}
                                            onSubmit={async (data) => {
                                                try {
                                                    const { createTask } = await import('@/app/actions/task')
                                                    const result = await createTask({
                                                        title: data.title,
                                                        description: data.description,
                                                        status: data.status,
                                                        priority: data.priority,
                                                        assigneeId: data.assigneeId || undefined,
                                                        startTime: data.startDate || undefined,
                                                        dueDate: data.dueDate || undefined,
                                                        workspaceId: wsId!,
                                                        projectId: task.projectId,
                                                        parentId: task.id
                                                    })
                                                    if (result.success) {
                                                        setShowSubtaskCreator(false)
                                                        await fetchTask()
                                                    } else {
                                                        console.error('Create subtask failed:', result.message)
                                                    }
                                                } catch (error) {
                                                    console.error('Create subtask error:', error)
                                                }
                                            }}
                                        />
                                    </div>
                                )}
                            </div>
                        )}




                        <div className="mt-16">
                            <ActivityTimeline taskId={task.id} />
                        </div>

                        {/* 底部留白，防止被 AI 输入框遮挡 */}
                        <div className="h-24" />
                    </div>
                </ScrollArea>
            </div>


        </div >
    )
}
