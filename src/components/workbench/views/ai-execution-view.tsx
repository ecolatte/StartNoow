'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createPortal } from 'react-dom'
import {
    Loader2,
    ExternalLink,
    CircleDashed,
    PlayCircle,
    AlertTriangle,
    CheckCircle2,
    XCircle,
    SlidersHorizontal,
    Bot,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import { cn } from '@/lib/utils'
import {
    drainWorkspaceWorker,
    getWorkspaceAiConfigurationOverview,
    getWorkspaceExecutionOverview,
    pauseWorkspaceWorker,
    resumeWorkspaceWorker,
} from '@/app/actions/task-runtime'
import { useUIStore } from '@/stores/ui-store'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { buildAiExecutionFilterHref, readAiExecutionBoardFilters } from '@/lib/navigation/ai-execution-filters'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import {
    EXECUTION_BOARD_FILTER_ALL as FILTER_ALL,
    buildExecutionBoardEmployeeOptions,
    buildExecutionBoardEmployeeStats,
    buildExecutionBoardProjectOptions,
    buildExecutionBoardRepositoryOptions,
    buildExecutionBoardStatusOptions,
    computeExecutionBoardOverview,
    describeExecutionBoardRepository,
    filterExecutionBoardItems,
    flattenExecutionBoardLanes,
    rebuildExecutionBoardLanes,
    type ExecutionBoardEmployeeStat,
    type ExecutionBoardFilterOption,
    type ExecutionBoardLaneId,
} from '@/lib/ai/runtime/execution-board-filters'
import {
    getRuntimeEngineLabel,
    resolveRuntimeSessionBadge,
} from '@/lib/ai/runtime/runtime-session-display'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'

interface AiExecutionViewProps {
    workspaceId?: string
}

type AiExecutionLaneId = ExecutionBoardLaneId

type AiExecutionCard = {
    id: string
    title: string
    projectId: string | null
    projectName: string
    projectColor: string | null
    repositoryId: string | null
    repositoryName: string
    repositoryProvider: string | null
    aiEmployeeId: string | null
    aiEmployeeName: string
    executionState: string | null
    executionSummary: string | null
    executionBlockerCode: string | null
    latestOutcomeStatus: string | null
    runStatus: string | null
    currentStage: string | null
    currentAttemptNo: number | null
    updatedAt: string | null
    finishedAt: string | null
    summary: string
    lastRunId: string | null
    runtimeEngine: string | null
    runtimeSessionRef: string | null
    logicalSessionId: string | null
    runtimeSessionResumable: boolean | null
    resumeTokenPresent: boolean | null
}

type AiExecutionLane = {
    id: AiExecutionLaneId
    label: string
    count: number
    items: AiExecutionCard[]
}

type AiExecutionEmployeeStat = ExecutionBoardEmployeeStat

type AiExecutionOverviewData = {
    overview: {
        waitingPickupCount: number
        activeCount: number
        blockedCount: number
        completedTodayCount: number
        trackedTaskCount: number
    }
    employeeStats: AiExecutionEmployeeStat[]
    lanes: AiExecutionLane[]
}

type WorkspaceAiConfigurationOverviewData = {
    success: true
    summary: {
        activeEmployeeCount: number
        activeRuntimeProfileCount: number
        manualMcpProfileCount: number
        employeesWithoutDefaultProfileCount: number
        activeLocalAccessTokenCount: number
        expiringLocalAccessTokenCount: number
        onlineWorkerCount: number
        busyWorkerCount: number
        errorWorkerCount: number
        offlineWorkerCount: number
    }
    aiEmployees: Array<{
        id: string
        code: string
        name: string
        maxConcurrency: number
        defaultRuntimeProfileId: string | null
        defaultRuntimeProfileName: string | null
        updatedAt: string | null
    }>
    runtimeProfiles: Array<{
        id: string
        code: string
        name: string
        adapterType: string
        localCodingDriver: string | null
        dispatchMode: string
        readinessMode: string
        permissionPreset: string | null
        updatedAt: string | null
    }>
    localRuntimeWorkers: Array<{
        workerId: string
        employeeId: string | null
        employeeName: string | null
        tool: string
        clientId: string
        hostLabel: string | null
        status: 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'STOPPED'
        effectiveStatus: 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'OFFLINE'
        controlState: 'RUNNING' | 'PAUSED' | 'DRAINING'
        policyMode: 'MANUAL_PICKUP_ONLY' | 'PAUSED' | 'DRAINING'
        summary: string | null
        pauseReason: string | null
        pauseMode: string | null
        drainReason: string | null
        lastHeartbeatAt: string
        updatedAt: string
    }>
}

type AiExecutionFilterCard = AiExecutionCard & {
    laneId: AiExecutionLaneId
}

type AiExecutionFilteredLane = {
    id: AiExecutionLaneId
    label: string
    count: number
    items: AiExecutionFilterCard[]
}

type AiMemberConsoleEntry = WorkspaceAiConfigurationOverviewData['aiEmployees'][number] & {
    stats: AiExecutionEmployeeStat
    currentItems: AiExecutionFilterCard[]
    latestItem: AiExecutionFilterCard | null
    latestCompletedItem: AiExecutionFilterCard | null
    latestBlockedItem: AiExecutionFilterCard | null
    workers: WorkspaceAiConfigurationOverviewData['localRuntimeWorkers']
    onlineWorkerCount: number
    busyWorkerCount: number
    offlineWorkerCount: number
    pausedWorkerCount: number
    drainingWorkerCount: number
}

type FilterOption = ExecutionBoardFilterOption
type LocalRuntimeWorkerItem = WorkspaceAiConfigurationOverviewData['localRuntimeWorkers'][number]
type WorkerControlAction = 'pause' | 'resume' | 'drain'

const EXECUTION_STATE_LABELS: Record<string, string> = {
    WAITING_LOCAL_PICKUP: '等待本地领取',
    PICKED_UP: '已领取',
    NEED_MORE_WORK: '需要继续处理',
    BLOCKED: '执行阻塞',
    PENDING_REVIEW: '待审阅',
    COMPLETED: '已完成',
    FAILED: '已失败',
}

const STAGE_LABELS: Record<string, string> = {
    DISPATCHING: '分派中',
    PICKUP: '等待领取',
    PREFLIGHT: '前置检查',
    RUNNING: '执行中',
    BLOCKED: '阻塞处理中',
    DELIVERING: '整理交付',
    COMPLETED: '已完成',
}

const OUTCOME_LABELS: Record<string, string> = {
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

const LANE_STYLES: Record<AiExecutionLaneId, { icon: React.ElementType; accent: string }> = {
    WAITING_LOCAL_PICKUP: {
        icon: CircleDashed,
        accent: 'text-sky-700 dark:text-sky-300',
    },
    ACTIVE: {
        icon: PlayCircle,
        accent: 'text-emerald-700 dark:text-emerald-300',
    },
    BLOCKED: {
        icon: AlertTriangle,
        accent: 'text-amber-700 dark:text-amber-300',
    },
    COMPLETED: {
        icon: CheckCircle2,
        accent: 'text-green-700 dark:text-green-300',
    },
    FAILED: {
        icon: XCircle,
        accent: 'text-rose-700 dark:text-rose-300',
    },
    CANCELED: {
        icon: XCircle,
        accent: 'text-muted-foreground',
    },
}

const AI_MEMBER_LANE_STYLES: Record<AiExecutionLaneId, string> = {
    WAITING_LOCAL_PICKUP: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
    ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
    BLOCKED: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
    COMPLETED: 'border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/50 dark:text-green-200',
    FAILED: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200',
    CANCELED: 'border-border/70 bg-muted text-muted-foreground dark:bg-muted/40',
}

const AI_MEMBER_LANE_LABELS: Record<AiExecutionLaneId, string> = {
    WAITING_LOCAL_PICKUP: '待领取',
    ACTIVE: '进行中',
    BLOCKED: '已阻塞',
    COMPLETED: '已完成',
    FAILED: '已失败',
    CANCELED: '已取消',
}

const PANEL_CLASS = 'rounded-[22px] border border-border/70 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.18)]'
const SUBTLE_PANEL_CLASS = 'rounded-[18px] border border-border/60 bg-background'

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

function toTimestamp(value: string | null | undefined): number {
    if (!value) {
        return 0
    }

    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

function describeWorkerToolName(tool: LocalRuntimeWorkerItem['tool']) {
    switch (tool) {
        case 'claude_code':
            return 'Claude Code'
        case 'codex':
            return 'Codex'
        default:
            return '兼容客户端'
    }
}

function describeWorkerStatus(worker: LocalRuntimeWorkerItem) {
    switch (worker.effectiveStatus) {
        case 'STARTING':
            return '启动中'
        case 'IDLE':
            return '空闲'
        case 'BUSY':
            return '执行中'
        case 'ERROR':
            return '异常'
        case 'OFFLINE':
            return worker.status === 'STOPPED' ? '已停止' : '离线'
        default:
            return '未知'
    }
}

function describeWorkerControlState(controlState: LocalRuntimeWorkerItem['controlState']) {
    switch (controlState) {
        case 'PAUSED':
            return '已暂停'
        case 'DRAINING':
            return '排空中'
        case 'RUNNING':
        default:
            return '运行中'
    }
}

function getWorkerStatusBadgeClass(worker: LocalRuntimeWorkerItem) {
    switch (worker.effectiveStatus) {
        case 'BUSY':
            return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
        case 'ERROR':
            return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200'
        case 'OFFLINE':
            return 'border-border/70 bg-muted text-muted-foreground dark:bg-muted/40'
        default:
            return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
    }
}

function getWorkerControlBadgeClass(controlState: LocalRuntimeWorkerItem['controlState']) {
    switch (controlState) {
        case 'PAUSED':
            return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
        case 'DRAINING':
            return 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/50 dark:text-violet-200'
        case 'RUNNING':
        default:
            return 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-200'
    }
}

function describeWorkerPauseMode(value: string | null | undefined) {
    switch (value) {
        case 'IMMEDIATE_PAUSE':
            return '立即暂停'
        case 'NO_NEW_PICKUPS':
            return '停止新任务领取'
        default:
            return null
    }
}

function describeWorkerPolicyMode(value: LocalRuntimeWorkerItem['policyMode']) {
    switch (value) {
        case 'PAUSED':
            return '暂停'
        case 'DRAINING':
            return '排空'
        case 'MANUAL_PICKUP_ONLY':
        default:
            return '手动领取'
    }
}

function getWorkerGovernanceSummary(worker: LocalRuntimeWorkerItem) {
    if (worker.controlState === 'DRAINING') {
        return worker.drainReason ?? '不再领取新任务，等待当前任务完成。'
    }

    if (worker.controlState === 'PAUSED') {
        const parts = [worker.pauseReason, describeWorkerPauseMode(worker.pauseMode)].filter((value): value is string => Boolean(value))
        return parts.length > 0 ? parts.join(' · ') : '当前已暂停领取新任务。'
    }

    return worker.summary ?? '当前按手动领取模式运行。'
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

export function AiExecutionView({ workspaceId }: AiExecutionViewProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const currentContext = useUIStore((state) => state.currentContext)
    const resolvedWorkspaceId = workspaceId || currentContext.workspaceId || null
    const searchParamsKey = searchParams.toString()
    const restoredFilters = React.useMemo(
        () => readAiExecutionBoardFilters(new URLSearchParams(searchParamsKey), {
            allValue: FILTER_ALL,
            includeProjectFilter: true,
        }),
        [searchParamsKey]
    )
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState<string | null>(null)
    const [data, setData] = React.useState<AiExecutionOverviewData | null>(null)
    const [aiConfigError, setAiConfigError] = React.useState<string | null>(null)
    const [aiConfig, setAiConfig] = React.useState<WorkspaceAiConfigurationOverviewData | null>(null)
    const [statusFilter, setStatusFilter] = React.useState(restoredFilters.statusFilter)
    const [employeeFilter, setEmployeeFilter] = React.useState(restoredFilters.employeeFilter)
    const [projectFilter, setProjectFilter] = React.useState(restoredFilters.projectFilter)
    const [repositoryFilter, setRepositoryFilter] = React.useState(restoredFilters.repositoryFilter)
    const [controllingWorker, setControllingWorker] = React.useState<{
        workerId: string
        action: WorkerControlAction
    } | null>(null)

    useOperationScope({
        workspaceId: resolvedWorkspaceId,
        surface: 'dashboard',
        subView: 'ai-execution',
        rootEntity: resolvedWorkspaceId
            ? {
                type: 'workspace',
                id: resolvedWorkspaceId,
            }
            : undefined,
        enabled: Boolean(resolvedWorkspaceId),
    })

    const loadOverview = React.useCallback(async () => {
        if (!resolvedWorkspaceId) {
            setData(null)
            setError('当前没有可用的团队')
            setLoading(false)
            return
        }

        setLoading(true)
        setError(null)
        setAiConfigError(null)

        try {
            const [executionResult, configResult] = await Promise.all([
                getWorkspaceExecutionOverview(resolvedWorkspaceId),
                getWorkspaceAiConfigurationOverview(resolvedWorkspaceId),
            ])

            if (!executionResult.success) {
                setData(null)
                setError(executionResult.message ?? '读取 AI 执行概况失败')
                return
            }

            setData({
                overview: executionResult.overview,
                employeeStats: executionResult.employeeStats,
                lanes: executionResult.lanes,
            })

            if (!configResult.success) {
                setAiConfig(null)
                setAiConfigError(configResult.message ?? '读取智能成员配置失败')
            } else {
                setAiConfig(configResult as WorkspaceAiConfigurationOverviewData)
            }
        } catch (loadError) {
            console.error('Failed to load AI execution overview:', loadError)
            setData(null)
            setError('读取 AI 执行概况失败')
        } finally {
            setLoading(false)
        }
    }, [resolvedWorkspaceId])

    React.useEffect(() => {
        void loadOverview()
    }, [loadOverview])

    React.useEffect(() => {
        const handleAiRefresh = () => {
            void loadOverview()
        }

        window.addEventListener('ai-refresh-task', handleAiRefresh as EventListener)
        return () => {
            window.removeEventListener('ai-refresh-task', handleAiRefresh as EventListener)
        }
    }, [loadOverview])

    React.useEffect(() => {
        setStatusFilter(restoredFilters.statusFilter)
        setEmployeeFilter(restoredFilters.employeeFilter)
        setProjectFilter(restoredFilters.projectFilter)
        setRepositoryFilter(restoredFilters.repositoryFilter)
    }, [
        restoredFilters.employeeFilter,
        restoredFilters.projectFilter,
        restoredFilters.repositoryFilter,
        restoredFilters.statusFilter,
    ])

    const allItems = React.useMemo<AiExecutionFilterCard[]>(
        () => flattenExecutionBoardLanes(data?.lanes ?? []),
        [data]
    )

    const statusOptions = React.useMemo<FilterOption[]>(
        () => buildExecutionBoardStatusOptions(data?.lanes ?? []),
        [data]
    )

    const employeeOptions = React.useMemo<FilterOption[]>(
        () => {
            const options = new Map<string, string>(
                buildExecutionBoardEmployeeOptions(allItems).map((option) => [option.value, option.label] as const)
            )

            for (const employee of aiConfig?.aiEmployees ?? []) {
                options.set(employee.id, employee.name)
            }

            return Array.from(options.entries())
                .map(([value, label]) => ({ value, label }))
                .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN'))
        },
        [aiConfig, allItems]
    )

    const projectOptions = React.useMemo<FilterOption[]>(
        () => buildExecutionBoardProjectOptions(allItems),
        [allItems]
    )

    const repositoryOptions = React.useMemo<FilterOption[]>(
        () => buildExecutionBoardRepositoryOptions(allItems),
        [allItems]
    )

    React.useEffect(() => {
        if (!data) {
            return
        }

        if (statusFilter !== FILTER_ALL && !statusOptions.some((option) => option.value === statusFilter)) {
            setStatusFilter(FILTER_ALL)
        }
        if (employeeFilter !== FILTER_ALL && !employeeOptions.some((option) => option.value === employeeFilter)) {
            setEmployeeFilter(FILTER_ALL)
        }
        if (projectFilter !== FILTER_ALL && !projectOptions.some((option) => option.value === projectFilter)) {
            setProjectFilter(FILTER_ALL)
        }
        if (repositoryFilter !== FILTER_ALL && !repositoryOptions.some((option) => option.value === repositoryFilter)) {
            setRepositoryFilter(FILTER_ALL)
        }
    }, [data, employeeFilter, employeeOptions, projectFilter, projectOptions, repositoryFilter, repositoryOptions, statusFilter, statusOptions])

    const filteredItems = React.useMemo(
        () =>
            filterExecutionBoardItems(allItems, {
                statusFilter,
                employeeFilter,
                projectFilter,
                repositoryFilter,
            }),
        [allItems, employeeFilter, projectFilter, repositoryFilter, statusFilter]
    )

    const filteredLanes = React.useMemo<AiExecutionFilteredLane[]>(
        () => rebuildExecutionBoardLanes(data?.lanes ?? [], filteredItems),
        [data, filteredItems]
    )

    const filteredOverview = React.useMemo(
        () => computeExecutionBoardOverview(filteredLanes, filteredItems),
        [filteredItems, filteredLanes]
    )

    const memberConsoleItems = React.useMemo(
        () =>
            filterExecutionBoardItems(allItems, {
                statusFilter: FILTER_ALL,
                employeeFilter,
                projectFilter,
                repositoryFilter,
            }),
        [allItems, employeeFilter, projectFilter, repositoryFilter]
    )

    const memberConsoleEmployeeStats = React.useMemo(
        () => buildExecutionBoardEmployeeStats(memberConsoleItems),
        [memberConsoleItems]
    )

    const memberConsoleSummary = React.useMemo(
        () => memberConsoleEmployeeStats.reduce((summary, stat) => ({
            activeCount: summary.activeCount + stat.activeCount,
            waitingPickupCount: summary.waitingPickupCount + stat.waitingPickupCount,
            blockedCount: summary.blockedCount + stat.blockedCount,
        }), {
            activeCount: 0,
            waitingPickupCount: 0,
            blockedCount: 0,
        }),
        [memberConsoleEmployeeStats]
    )

    const aiMemberConsoleEntries = React.useMemo<AiMemberConsoleEntry[]>(() => {
        if (!aiConfig) {
            return []
        }

        const statsMap = new Map(
            memberConsoleEmployeeStats.map((stat) => [stat.employeeId, stat] as const)
        )
        const itemsByEmployee = new Map<string, AiExecutionFilterCard[]>()

        for (const item of memberConsoleItems) {
            if (!item.aiEmployeeId) {
                continue
            }

            const list = itemsByEmployee.get(item.aiEmployeeId) ?? []
            list.push(item)
            itemsByEmployee.set(item.aiEmployeeId, list)
        }

        const workersByEmployee = new Map<string, LocalRuntimeWorkerItem[]>()
        for (const worker of aiConfig.localRuntimeWorkers ?? []) {
            if (!worker.employeeId) {
                continue
            }

            const list = workersByEmployee.get(worker.employeeId) ?? []
            list.push(worker)
            workersByEmployee.set(worker.employeeId, list)
        }

        const employees = employeeFilter !== FILTER_ALL
            ? aiConfig.aiEmployees.filter((employee) => employee.id === employeeFilter)
            : aiConfig.aiEmployees

        return employees.map((employee) => {
            const items = [...(itemsByEmployee.get(employee.id) ?? [])].sort((left, right) =>
                toTimestamp(right.updatedAt) - toTimestamp(left.updatedAt)
            )
            const workers = [...(workersByEmployee.get(employee.id) ?? [])].sort((left, right) =>
                Math.max(toTimestamp(right.lastHeartbeatAt), toTimestamp(right.updatedAt))
                - Math.max(toTimestamp(left.lastHeartbeatAt), toTimestamp(left.updatedAt))
            )
            const currentItems = items.filter((item) =>
                item.laneId === 'WAITING_LOCAL_PICKUP'
                || item.laneId === 'ACTIVE'
                || item.laneId === 'BLOCKED'
            ).slice(0, 3)
            const latestCompletedItem = [...items]
                .filter((item) => item.laneId === 'COMPLETED')
                .sort((left, right) => toTimestamp(right.finishedAt || right.updatedAt) - toTimestamp(left.finishedAt || left.updatedAt))[0] ?? null
            const latestBlockedItem = [...items]
                .filter((item) => item.laneId === 'BLOCKED')
                .sort((left, right) => toTimestamp(right.updatedAt) - toTimestamp(left.updatedAt))[0] ?? null

            return {
                ...employee,
                stats: statsMap.get(employee.id) ?? {
                    employeeId: employee.id,
                    employeeName: employee.name,
                    activeCount: 0,
                    waitingPickupCount: 0,
                    blockedCount: 0,
                    completedTodayCount: 0,
                },
                currentItems,
                latestItem: items[0] ?? null,
                latestCompletedItem,
                latestBlockedItem,
                workers,
                onlineWorkerCount: workers.filter((worker) => worker.effectiveStatus !== 'OFFLINE').length,
                busyWorkerCount: workers.filter((worker) => worker.effectiveStatus === 'BUSY').length,
                offlineWorkerCount: workers.filter((worker) => worker.effectiveStatus === 'OFFLINE').length,
                pausedWorkerCount: workers.filter((worker) => worker.controlState === 'PAUSED').length,
                drainingWorkerCount: workers.filter((worker) => worker.controlState === 'DRAINING').length,
            }
        })
    }, [aiConfig, employeeFilter, memberConsoleEmployeeStats, memberConsoleItems])

    const hasActiveFilters =
        statusFilter !== FILTER_ALL
        || employeeFilter !== FILTER_ALL
        || projectFilter !== FILTER_ALL
        || repositoryFilter !== FILTER_ALL

    const resetFilters = React.useCallback(() => {
        setStatusFilter(FILTER_ALL)
        setEmployeeFilter(FILTER_ALL)
        setProjectFilter(FILTER_ALL)
        setRepositoryFilter(FILTER_ALL)
    }, [])

    const focusEmployee = React.useCallback((employeeId: string) => {
        setEmployeeFilter(employeeId)
    }, [])

    const clearEmployeeFocus = React.useCallback(() => {
        setEmployeeFilter(FILTER_ALL)
    }, [])

    const isControllingWorkerAction = React.useCallback((
        workerId: string,
        action?: WorkerControlAction
    ) => {
        if (!controllingWorker || controllingWorker.workerId !== workerId) {
            return false
        }

        return action ? controllingWorker.action === action : true
    }, [controllingWorker])

    const handlePauseWorker = React.useCallback(async (workerId: string) => {
        if (!resolvedWorkspaceId) {
            toast.error('当前没有可用的团队')
            return
        }

        setControllingWorker({ workerId, action: 'pause' })
        try {
            const result = await pauseWorkspaceWorker(resolvedWorkspaceId, workerId, {
                reason: '由 AI 控制台手动暂停',
                effectiveMode: 'NO_NEW_PICKUPS',
            })

            if (!result.success) {
                toast.error(result.message ?? '暂停 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已暂停')
            await loadOverview()
        } catch (workerError) {
            console.error('Failed to pause worker from AI execution view:', workerError)
            toast.error(workerError instanceof Error ? workerError.message : '暂停 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'pause'
                    ? null
                    : current
            ))
        }
    }, [loadOverview, resolvedWorkspaceId])

    const handleResumeWorker = React.useCallback(async (workerId: string) => {
        if (!resolvedWorkspaceId) {
            toast.error('当前没有可用的团队')
            return
        }

        setControllingWorker({ workerId, action: 'resume' })
        try {
            const result = await resumeWorkspaceWorker(resolvedWorkspaceId, workerId)

            if (!result.success) {
                toast.error(result.message ?? '恢复 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已恢复运行')
            await loadOverview()
        } catch (workerError) {
            console.error('Failed to resume worker from AI execution view:', workerError)
            toast.error(workerError instanceof Error ? workerError.message : '恢复 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'resume'
                    ? null
                    : current
            ))
        }
    }, [loadOverview, resolvedWorkspaceId])

    const handleDrainWorker = React.useCallback(async (workerId: string) => {
        if (!resolvedWorkspaceId) {
            toast.error('当前没有可用的团队')
            return
        }

        setControllingWorker({ workerId, action: 'drain' })
        try {
            const result = await drainWorkspaceWorker(resolvedWorkspaceId, workerId, {
                reason: '由 AI 控制台手动排空',
            })

            if (!result.success) {
                toast.error(result.message ?? '排空 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已进入排空状态')
            await loadOverview()
        } catch (workerError) {
            console.error('Failed to drain worker from AI execution view:', workerError)
            toast.error(workerError instanceof Error ? workerError.message : '排空 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'drain'
                    ? null
                    : current
            ))
        }
    }, [loadOverview, resolvedWorkspaceId])

    const openAiMcpSettings = React.useCallback(() => {
        router.push('/dashboard?view=settings&tab=ai_mcp')
    }, [router])

    const aiExecutionReturnHref = React.useMemo(() => {
        if (!resolvedWorkspaceId) {
            return '/dashboard?view=ai-execution'
        }

        return buildAiExecutionFilterHref(
            `/dashboard?view=ai-execution&id=${resolvedWorkspaceId}`,
            {
                statusFilter,
                employeeFilter,
                projectFilter,
                repositoryFilter,
            },
            {
                allValue: FILTER_ALL,
                includeProjectFilter: true,
            }
        )
    }, [employeeFilter, projectFilter, repositoryFilter, resolvedWorkspaceId, statusFilter])

    const openTaskDetail = React.useCallback((taskId: string) => {
        router.push(buildTaskDetailUrl({
            taskId,
            returnTrail: [
                {
                    label: 'AI控制台',
                    href: aiExecutionReturnHref,
                },
            ],
        }))
    }, [aiExecutionReturnHref, router])

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                加载 AI 执行概况...
            </div>
        )
    }

    if (error) {
        return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{error}</div>
    }

    if (!data) {
        return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">暂无 AI 执行数据</div>
    }

    return (
        <div className="flex h-full flex-col overflow-hidden bg-background">
            <HeaderPortal targetId="workbench-header-actions">
                <div className="text-xs text-muted-foreground">
                    当前显示 {filteredOverview.trackedTaskCount} / {data.overview.trackedTaskCount}
                </div>
            </HeaderPortal>

            <div className="flex-1 overflow-auto">
                <div className="mx-auto max-w-[1520px] space-y-4 px-5 py-4 lg:px-6">
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                        <div
                            className={cn(PANEL_CLASS, 'px-4 py-3')}
                            data-testid="workspace-ai-overview-waiting"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">待本地执行</div>
                                <Badge variant="outline" className="border-sky-200 bg-sky-50 text-[10px] font-normal text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
                                    Local
                                </Badge>
                            </div>
                            <div className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{filteredOverview.waitingPickupCount}</div>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">等待你在本地通过兼容的 CLI / IDE 工具领取。</p>
                        </div>
                        <div
                            className={cn(PANEL_CLASS, 'px-4 py-3')}
                            data-testid="workspace-ai-overview-active"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">运行中任务</div>
                                <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-[10px] font-normal text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                                    Active
                                </Badge>
                            </div>
                            <div className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{filteredOverview.activeCount}</div>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">包括已领取和需要继续推进的任务。</p>
                        </div>
                        <div
                            className={cn(PANEL_CLASS, 'px-4 py-3')}
                            data-testid="workspace-ai-overview-blocked"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">阻塞任务</div>
                                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                                    Risk
                                </Badge>
                            </div>
                            <div className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{filteredOverview.blockedCount}</div>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">优先处理环境、权限或用户输入类阻塞。</p>
                        </div>
                        <div
                            className={cn(PANEL_CLASS, 'px-4 py-3')}
                            data-testid="workspace-ai-overview-completed-today"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">今日完成</div>
                                <Badge variant="outline" className="border-green-200 bg-green-50 text-[10px] font-normal text-green-700 dark:border-green-900 dark:bg-green-950/50 dark:text-green-200">
                                    Done
                                </Badge>
                            </div>
                            <div className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{filteredOverview.completedTodayCount}</div>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">按最新 run 的完成时间统计，包含待审阅结果。</p>
                        </div>
                    </div>

                    <div className={cn(PANEL_CLASS, 'px-4 py-3')}>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                            <div>
                                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                                    <SlidersHorizontal className="h-4 w-4" />
                                    视图筛选
                                </div>
                                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                                    可按状态、智能成员、项目和仓库收敛当前工作区的投影执行态。
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className="border-border/70 bg-muted text-[10px] font-normal text-muted-foreground">
                                    当前显示 {filteredOverview.trackedTaskCount} 个任务
                                </Badge>
                                {hasActiveFilters ? (
                                    <Badge variant="outline" className="border-border/70 bg-background text-[10px] font-normal text-muted-foreground">
                                        已启用筛选
                                    </Badge>
                                ) : null}
                                {hasActiveFilters ? (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 rounded-md px-2.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                        onClick={resetFilters}
                                    >
                                        清除筛选
                                    </Button>
                                ) : null}
                            </div>
                        </div>
                        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                            <div className="space-y-2">
                                <div className="text-[11px] font-medium text-muted-foreground">状态</div>
                                <Select value={statusFilter} onValueChange={setStatusFilter}>
                                    <SelectTrigger
                                        className="h-8 rounded-lg border-border/70 bg-background text-xs shadow-none"
                                        data-testid="workspace-ai-status-filter"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={FILTER_ALL}>全部状态</SelectItem>
                                        {statusOptions.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <div className="text-[11px] font-medium text-muted-foreground">智能成员</div>
                                <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                                    <SelectTrigger
                                        className="h-8 rounded-lg border-border/70 bg-background text-xs shadow-none"
                                        data-testid="workspace-ai-employee-filter"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={FILTER_ALL}>全部智能成员</SelectItem>
                                        {employeeOptions.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <div className="text-[11px] font-medium text-muted-foreground">项目</div>
                                <Select value={projectFilter} onValueChange={setProjectFilter}>
                                    <SelectTrigger
                                        className="h-8 rounded-lg border-border/70 bg-background text-xs shadow-none"
                                        data-testid="workspace-ai-project-filter"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={FILTER_ALL}>全部项目</SelectItem>
                                        {projectOptions.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <div className="text-[11px] font-medium text-muted-foreground">仓库</div>
                                <Select value={repositoryFilter} onValueChange={setRepositoryFilter}>
                                    <SelectTrigger
                                        className="h-8 rounded-lg border-border/70 bg-background text-xs shadow-none"
                                        data-testid="workspace-ai-repository-filter"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={FILTER_ALL}>全部仓库</SelectItem>
                                        {repositoryOptions.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>

                    <div className={cn(PANEL_CLASS, 'px-4 py-3')}>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                            <div>
                                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                                    <Bot className="h-4 w-4" />
                                   智能成员控制台
                                </div>
                                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                                    按成员查看当前工作、最近完成和阻塞事项。成员控制台会继承项目、仓库和成员筛选，但不会被状态筛选裁剪，避免你看不到成员全貌。
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {employeeFilter !== FILTER_ALL ? (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 rounded-md px-2.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                        onClick={clearEmployeeFocus}
                                    >
                                        显示全部成员
                                    </Button>
                                ) : null}
                            </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                            <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                {aiConfig?.summary.activeEmployeeCount ?? 0} 名智能成员
                            </Badge>
                            <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                {aiConfig?.summary.onlineWorkerCount ?? 0} 个在线 Worker
                            </Badge>
                            <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                {memberConsoleSummary.activeCount} 个进行中任务
                            </Badge>
                            <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                {memberConsoleSummary.waitingPickupCount} 个待领取任务
                            </Badge>
                            {(aiConfig?.summary.offlineWorkerCount ?? 0) > 0 ? (
                                <Badge variant="outline" className="border-border/70 bg-background text-[11px] font-normal text-muted-foreground">
                                    离线 Worker {aiConfig?.summary.offlineWorkerCount ?? 0}
                                </Badge>
                            ) : null}
                            {memberConsoleSummary.blockedCount > 0 ? (
                                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[11px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                                    阻塞 {memberConsoleSummary.blockedCount}
                                </Badge>
                            ) : null}
                            {statusFilter !== FILTER_ALL ? (
                                <Badge variant="outline" className="border-border/70 bg-background text-[11px] font-normal text-muted-foreground">
                                    已忽略状态筛选以展示成员全貌
                                </Badge>
                            ) : null}
                        </div>

                        <div className="mt-3">
                            {aiConfigError ? (
                                <div className="rounded-xl border border-dashed border-border/70 bg-background px-4 py-4 text-sm text-muted-foreground">
                                    {aiConfigError}
                                </div>
                            ) : aiMemberConsoleEntries.length > 0 ? (
                                <div className="grid gap-3 xl:grid-cols-2">
                                    {aiMemberConsoleEntries.map((employee) => (
                                        <div
                                            key={employee.id}
                                            data-testid={`ai-member-console-card-${employee.id}`}
                                            className={cn(
                                                'rounded-[22px] border border-border/70 bg-background px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors',
                                                employeeFilter === employee.id ? 'border-ring/50 bg-background' : null
                                            )}
                                        >
                                            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                                <div className="min-w-0 space-y-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <div className="flex h-8 w-8 items-center justify-center rounded-2xl border border-border/70 bg-background text-foreground">
                                                            <Bot className="h-3.5 w-3.5" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="truncate text-sm font-semibold text-foreground">{employee.name}</div>
                                                            <div className="text-xs text-muted-foreground">
                                                                成员编码：{employee.code}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2">
                                                        {employee.onlineWorkerCount > 0 ? (
                                                            <Badge variant="outline" className="border-border/70 bg-background text-[11px] font-normal text-foreground">
                                                                在线 Worker {employee.onlineWorkerCount}
                                                            </Badge>
                                                        ) : null}
                                                        {employee.stats.blockedCount > 0 ? (
                                                            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[11px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                                                                有阻塞任务
                                                            </Badge>
                                                        ) : null}
                                                        {employee.pausedWorkerCount > 0 ? (
                                                            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[11px] font-normal text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                                                                已暂停 {employee.pausedWorkerCount}
                                                            </Badge>
                                                        ) : null}
                                                        {employee.drainingWorkerCount > 0 ? (
                                                            <Badge variant="outline" className="border-violet-200 bg-violet-50 text-[11px] font-normal text-violet-700 dark:border-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
                                                                排空中 {employee.drainingWorkerCount}
                                                            </Badge>
                                                        ) : null}
                                                        {employeeFilter === employee.id ? (
                                                            <Badge variant="outline" className="border-border bg-muted text-[11px] font-normal text-foreground">
                                                                当前已聚焦
                                                            </Badge>
                                                        ) : null}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-7 rounded-md px-2.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                                        onClick={openAiMcpSettings}
                                                    >
                                                        打开 MCP 设置
                                                    </Button>
                                                    {employeeFilter === employee.id ? (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 rounded-md border-border/70 bg-background px-2.5 text-[11px] text-foreground"
                                                            onClick={clearEmployeeFocus}
                                                        >
                                                            取消聚焦
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-7 rounded-md border-border/70 bg-background px-2.5 text-[11px] text-foreground"
                                                            onClick={() => focusEmployee(employee.id)}
                                                        >
                                                            只看该成员
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                                <div className={cn(SUBTLE_PANEL_CLASS, 'px-3 py-2.5')}>
                                                    <div className="text-[11px] text-muted-foreground">待领取</div>
                                                    <div className="mt-1 text-lg font-semibold tracking-tight text-foreground">{employee.stats.waitingPickupCount}</div>
                                                </div>
                                                <div className={cn(SUBTLE_PANEL_CLASS, 'px-3 py-2.5')}>
                                                    <div className="text-[11px] text-muted-foreground">进行中</div>
                                                    <div className="mt-1 text-lg font-semibold tracking-tight text-foreground">{employee.stats.activeCount}</div>
                                                </div>
                                                <div className={cn(SUBTLE_PANEL_CLASS, 'px-3 py-2.5')}>
                                                    <div className="text-[11px] text-muted-foreground">阻塞</div>
                                                    <div className="mt-1 text-lg font-semibold tracking-tight text-foreground">{employee.stats.blockedCount}</div>
                                                </div>
                                                <div className={cn(SUBTLE_PANEL_CLASS, 'px-3 py-2.5')}>
                                                    <div className="text-[11px] text-muted-foreground">今日完成</div>
                                                    <div className="mt-1 text-lg font-semibold tracking-tight text-foreground">{employee.stats.completedTodayCount}</div>
                                                </div>
                                            </div>

                                            <div className="mt-3 rounded-[18px] border border-border/60 bg-background px-3 py-3">
                                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                                    <div>
                                                        <div className="text-xs font-medium text-foreground">Worker 运行态</div>
                                                        <div className="mt-1 text-xs leading-5 text-muted-foreground">
                                                            用来确认这个智能成员背后的本地执行端是否在线、是否暂停、以及是否仍能继续领取任务。
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2 text-[11px]">
                                                        <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                                            在线 {employee.onlineWorkerCount}
                                                        </Badge>
                                                        <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                                            执行中 {employee.busyWorkerCount}
                                                        </Badge>
                                                        <Badge variant="outline" className="border-border/70 bg-muted text-[11px] font-normal text-foreground">
                                                            离线 {employee.offlineWorkerCount}
                                                        </Badge>
                                                    </div>
                                                </div>

                                                <div className="mt-3 space-y-2">
                                                    {employee.workers.length > 0 ? employee.workers.slice(0, 2).map((worker) => (
                                                        <div
                                                            key={worker.workerId}
                                                            data-testid={`ai-member-console-worker-${worker.workerId}`}
                                                            className="rounded-xl border border-border/70 bg-background px-3 py-3"
                                                        >
                                                            <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                                                                <div className="min-w-0 space-y-2">
                                                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                                        <div className="truncate text-sm font-medium text-foreground">
                                                                            {describeWorkerToolName(worker.tool)} · {worker.hostLabel ?? worker.clientId}
                                                                        </div>
                                                                        <Badge variant="outline" className={cn('text-[10px] font-normal', getWorkerStatusBadgeClass(worker))}>
                                                                            {describeWorkerStatus(worker)}
                                                                        </Badge>
                                                                        <Badge variant="outline" className={cn('text-[10px] font-normal', getWorkerControlBadgeClass(worker.controlState))}>
                                                                            {describeWorkerControlState(worker.controlState)}
                                                                        </Badge>
                                                                    </div>
                                                                    <p className="line-clamp-2 break-words text-xs leading-5 text-muted-foreground">
                                                                        {getWorkerGovernanceSummary(worker)}
                                                                    </p>
                                                                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                                                                        <span>心跳 {formatRuntimeTimestamp(worker.lastHeartbeatAt) ?? '暂无'}</span>
                                                                        <span>策略 {describeWorkerPolicyMode(worker.policyMode)}</span>
                                                                    </div>
                                                                </div>
                                                                <div className="flex shrink-0 flex-wrap gap-2">
                                                                    {worker.controlState === 'RUNNING' ? (
                                                                        <ConfirmPopover
                                                                            title="暂停此 Worker？"
                                                                            description="暂停后，该 Worker 不会继续领取新的本地任务。"
                                                                            confirmText="确认暂停"
                                                                            variant="default"
                                                                            onConfirm={() => handlePauseWorker(worker.workerId)}
                                                                            disabled={isControllingWorkerAction(worker.workerId)}
                                                                        >
                                                                            <Button
                                                                                type="button"
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className="h-7 rounded-md border-border/70 bg-background px-2.5 text-[11px] text-foreground"
                                                                                disabled={isControllingWorkerAction(worker.workerId)}
                                                                            >
                                                                                {isControllingWorkerAction(worker.workerId, 'pause') ? (
                                                                                    <>
                                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                                        暂停中...
                                                                                    </>
                                                                                ) : (
                                                                                    '暂停'
                                                                                )}
                                                                            </Button>
                                                                        </ConfirmPopover>
                                                                    ) : (
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            size="sm"
                                                                            className="h-7 rounded-md border-border/70 bg-background px-2.5 text-[11px] text-foreground"
                                                                            onClick={() => void handleResumeWorker(worker.workerId)}
                                                                            disabled={isControllingWorkerAction(worker.workerId)}
                                                                        >
                                                                            {isControllingWorkerAction(worker.workerId, 'resume') ? (
                                                                                <>
                                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                                    恢复中...
                                                                                </>
                                                                            ) : (
                                                                                worker.controlState === 'DRAINING' ? '取消排空' : '恢复运行'
                                                                            )}
                                                                        </Button>
                                                                    )}

                                                                    {worker.controlState === 'RUNNING' ? (
                                                                        <ConfirmPopover
                                                                            title="将此 Worker 设为排空？"
                                                                            description="排空后，该 Worker 不再领取新任务，但会继续完成当前任务。"
                                                                            confirmText="确认排空"
                                                                            variant="default"
                                                                            onConfirm={() => handleDrainWorker(worker.workerId)}
                                                                            disabled={isControllingWorkerAction(worker.workerId)}
                                                                        >
                                                                            <Button
                                                                                type="button"
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className="h-7 rounded-md border-border/70 bg-background px-2.5 text-[11px] text-foreground"
                                                                                disabled={isControllingWorkerAction(worker.workerId)}
                                                                            >
                                                                                {isControllingWorkerAction(worker.workerId, 'drain') ? (
                                                                                    <>
                                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                                        排空中...
                                                                                    </>
                                                                                ) : (
                                                                                    '排空'
                                                                                )}
                                                                            </Button>
                                                                        </ConfirmPopover>
                                                                    ) : null}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )) : (
                                                        <div className="rounded-xl border border-dashed border-border/70 bg-background px-3 py-4 text-sm text-muted-foreground">
                                                            该成员当前还没有绑定到已上报心跳的本地 Worker。去 AI 设置的 MCP 页面生成令牌并启动本地 Worker 后，这里会显示运行态。
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                                                <div className="space-y-2">
                                                    <div className="text-xs font-medium text-foreground">当前工作</div>
                                                    {employee.currentItems.length > 0 ? employee.currentItems.map((item) => {
                                                        const runtimeEngine = getRuntimeEngineLabel(item.runtimeEngine)
                                                        const runtimeSessionBadge = resolveRuntimeSessionBadge({
                                                            laneId: item.laneId,
                                                            executionState: item.executionState,
                                                            runtimeSessionResumable: item.runtimeSessionResumable,
                                                        })

                                                        return (
                                                            <button
                                                                key={item.id}
                                                                type="button"
                                                                onClick={() => openTaskDetail(item.id)}
                                                                className="w-full overflow-hidden rounded-xl border border-border/70 bg-background px-3 py-3 text-left transition-colors hover:bg-muted"
                                                            >
                                                                <div className="flex items-start justify-between gap-3">
                                                                    <div className="min-w-0">
                                                                        <div className="line-clamp-2 break-words text-sm font-medium leading-5 text-foreground">{item.title}</div>
                                                                        <div className="mt-1 truncate text-xs text-muted-foreground">{item.projectName}</div>
                                                                        {(runtimeEngine || runtimeSessionBadge) ? (
                                                                            <div className="mt-2 flex min-w-0 flex-wrap gap-2">
                                                                                {runtimeEngine ? (
                                                                                    <Badge variant="outline" className="rounded-md border-border/70 bg-muted text-[10px] font-normal text-foreground">
                                                                                        {runtimeEngine}
                                                                                    </Badge>
                                                                                ) : null}
                                                                                {runtimeSessionBadge ? (
                                                                                    <Badge
                                                                                        variant="outline"
                                                                                        className={cn(
                                                                                            'rounded-md text-[10px] font-normal',
                                                                                            runtimeSessionBadge.tone === 'resume'
                                                                                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                                                                : 'border-sky-200 bg-sky-50/70 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
                                                                                        )}
                                                                                    >
                                                                                        {runtimeSessionBadge.label}
                                                                                    </Badge>
                                                                                ) : null}
                                                                            </div>
                                                                        ) : null}
                                                                    </div>
                                                                    <Badge
                                                                        variant="outline"
                                                                        className={cn('shrink-0 rounded-md text-[10px] font-normal', AI_MEMBER_LANE_STYLES[item.laneId])}
                                                                    >
                                                                        {AI_MEMBER_LANE_LABELS[item.laneId]}
                                                                    </Badge>
                                                                </div>
                                                                <p className="mt-2 line-clamp-2 break-words text-xs leading-5 text-muted-foreground">{item.summary}</p>
                                                                <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                                                                    <span>{item.currentAttemptNo ? `第 ${item.currentAttemptNo} 次尝试` : '暂无 attempt'}</span>
                                                                    <span className="shrink-0">{formatRuntimeTimestamp(item.updatedAt) ?? '暂无更新时间'}</span>
                                                                </div>
                                                            </button>
                                                        )
                                                    }) : (
                                                        <div className="rounded-xl border border-dashed border-border/70 bg-background px-3 py-4 text-sm text-muted-foreground">
                                                            当前筛选条件下没有正在由该成员处理的任务。
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="space-y-3">
                                                    <div className="space-y-2">
                                                        <div className="text-xs font-medium text-foreground">当前阻塞</div>
                                                        {employee.latestBlockedItem ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openTaskDetail(employee.latestBlockedItem!.id)}
                                                                className="w-full overflow-hidden rounded-xl border border-amber-200 bg-background dark:border-amber-900 px-3 py-3 text-left transition-colors hover:bg-amber-50/40 dark:hover:bg-amber-950/20"
                                                            >
                                                                <div className="line-clamp-2 break-words text-sm font-medium leading-5 text-foreground">{employee.latestBlockedItem.title}</div>
                                                                <div className="mt-1 truncate text-xs text-muted-foreground">{employee.latestBlockedItem.projectName}</div>
                                                                <p className="mt-2 line-clamp-3 break-words text-xs leading-5 text-muted-foreground">
                                                                    {employee.latestBlockedItem.executionSummary || employee.latestBlockedItem.summary}
                                                                </p>
                                                                <div className="mt-2 text-[11px] text-muted-foreground">
                                                                    最近更新时间 {formatRuntimeTimestamp(employee.latestBlockedItem.updatedAt) ?? '暂无'}
                                                                </div>
                                                            </button>
                                                        ) : (
                                                            <div className="rounded-xl border border-dashed border-border/70 bg-background px-3 py-4 text-sm text-muted-foreground">
                                                                当前没有阻塞任务。
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="space-y-2">
                                                        <div className="text-xs font-medium text-foreground">最近完成</div>
                                                        {employee.latestCompletedItem ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openTaskDetail(employee.latestCompletedItem!.id)}
                                                                className="w-full overflow-hidden rounded-xl border border-green-200 bg-background dark:border-green-900 px-3 py-3 text-left transition-colors hover:bg-green-50/40 dark:hover:bg-green-950/20"
                                                            >
                                                                <div className="line-clamp-2 break-words text-sm font-medium leading-5 text-foreground">{employee.latestCompletedItem.title}</div>
                                                                <div className="mt-1 truncate text-xs text-muted-foreground">{employee.latestCompletedItem.projectName}</div>
                                                                <p className="mt-2 line-clamp-3 break-words text-xs leading-5 text-muted-foreground">
                                                                    {employee.latestCompletedItem.executionSummary || employee.latestCompletedItem.summary}
                                                                </p>
                                                                <div className="mt-2 text-[11px] text-muted-foreground">
                                                                    完成于 {formatRuntimeTimestamp(employee.latestCompletedItem.finishedAt || employee.latestCompletedItem.updatedAt) ?? '暂无'}
                                                                </div>
                                                            </button>
                                                        ) : (
                                                            <div className="rounded-xl border border-dashed border-border/70 bg-background px-3 py-4 text-sm text-muted-foreground">
                                                                还没有可展示的最近完成结果。
                                                            </div>
                                                        )}
                                                    </div>

                                                    {employee.latestItem ? (
                                                        <div className="rounded-xl border border-border/70 bg-background px-3 py-3">
                                                            <div className="text-xs font-medium text-foreground">最近活动</div>
                                                            <div className="mt-2 line-clamp-2 break-words text-sm text-foreground">{employee.latestItem.title}</div>
                                                            <div className="mt-1 text-xs text-muted-foreground">
                                                                {AI_MEMBER_LANE_LABELS[employee.latestItem.laneId]} · {formatRuntimeTimestamp(employee.latestItem.updatedAt) ?? '暂无更新时间'}
                                                            </div>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="rounded-xl border border-dashed border-border/70 bg-background px-4 py-4 text-sm text-muted-foreground">
                                    当前筛选条件下没有可展示的智能成员控制台数据。
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="grid gap-3 xl:grid-cols-3">
                        {filteredLanes.map((lane) => {
                            const laneStyle = LANE_STYLES[lane.id]
                            const LaneIcon = laneStyle.icon

                            return (
                                <section
                                    key={lane.id}
                                    data-testid={`workspace-ai-lane-${lane.id}`}
                                    className={cn(PANEL_CLASS, 'p-3.5')}
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <div className={cn('flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-background', laneStyle.accent)}>
                                                <LaneIcon className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <div className={cn('text-sm font-medium', laneStyle.accent)}>{lane.label}</div>
                                                <div className="text-xs text-muted-foreground">{lane.count} 个任务</div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-3 space-y-2.5">
                                        {lane.items.length > 0 ? lane.items.map((task) => {
                                            const runtimeEngine = getRuntimeEngineLabel(task.runtimeEngine)
                                            const runtimeSessionBadge = resolveRuntimeSessionBadge({
                                                laneId: lane.id,
                                                executionState: task.executionState,
                                                runtimeSessionResumable: task.runtimeSessionResumable,
                                            })

                                            return (
                                                <button
                                                    key={task.id}
                                                    type="button"
                                                    data-testid={`workspace-ai-task-card-${task.id}`}
                                                    onClick={() => openTaskDetail(task.id)}
                                                    className="w-full overflow-hidden rounded-xl border border-border/70 bg-background p-3 text-left transition-colors hover:bg-muted/60"
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <div className="line-clamp-2 break-words text-sm font-medium leading-5 text-foreground">{task.title}</div>
                                                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                                <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border/70 bg-background px-2 py-0.5">
                                                                    <span
                                                                        className="h-2 w-2 rounded-full"
                                                                        style={{ backgroundColor: task.projectColor || '#94A3B8' }}
                                                                    />
                                                                    <span className="truncate">{task.projectName}</span>
                                                                </span>
                                                                <span className="max-w-full truncate rounded-full border border-border/70 bg-background px-2 py-0.5">
                                                                    {task.aiEmployeeName}
                                                                </span>
                                                                <span className="max-w-full truncate rounded-full border border-border/70 bg-background px-2 py-0.5">
                                                                    {describeExecutionBoardRepository(task.repositoryProvider, task.repositoryName)}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="shrink-0 text-muted-foreground/70">
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </div>
                                                    </div>

                                                    <div className="mt-2.5 flex min-w-0 flex-wrap gap-1.5">
                                                        {task.executionState ? (
                                                            <Badge variant="secondary" className="rounded-md bg-muted text-[10px] font-normal text-foreground">
                                                                {EXECUTION_STATE_LABELS[task.executionState] ?? task.executionState}
                                                            </Badge>
                                                        ) : null}
                                                        {task.currentStage ? (
                                                            <Badge variant="outline" className="rounded-md border-border/70 bg-background text-[10px] font-normal text-foreground">
                                                                {STAGE_LABELS[task.currentStage] ?? task.currentStage}
                                                            </Badge>
                                                        ) : null}
                                                        {runtimeEngine ? (
                                                            <Badge variant="outline" className="rounded-md border-border/70 bg-background text-[10px] font-normal text-foreground">
                                                                {runtimeEngine}
                                                            </Badge>
                                                        ) : null}
                                                        {runtimeSessionBadge ? (
                                                            <Badge
                                                                variant="outline"
                                                                className={cn(
                                                                    'rounded-md text-[10px] font-normal',
                                                                    runtimeSessionBadge.tone === 'resume'
                                                                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                                        : 'border-sky-200 bg-sky-50/70 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
                                                                )}
                                                            >
                                                                {runtimeSessionBadge.label}
                                                            </Badge>
                                                        ) : null}
                                                        {task.latestOutcomeStatus ? (
                                                            <Badge variant="outline" className="rounded-md border-border/70 bg-background text-[10px] font-normal text-foreground">
                                                                {OUTCOME_LABELS[task.latestOutcomeStatus] ?? task.latestOutcomeStatus}
                                                            </Badge>
                                                        ) : null}
                                                    </div>

                                                    <p className="mt-2.5 line-clamp-3 break-words text-sm leading-6 text-muted-foreground">
                                                        {task.summary}
                                                    </p>

                                                    <div className="mt-2.5 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                                                        <span>
                                                            {task.currentAttemptNo ? `第 ${task.currentAttemptNo} 次尝试` : '暂无 attempt'}
                                                        </span>
                                                        <span className="shrink-0">{formatRuntimeTimestamp(task.updatedAt) ?? '暂无更新时间'}</span>
                                                    </div>
                                                </button>
                                            )
                                        }) : (
                                            <div className="rounded-xl border border-dashed border-border/70 bg-background px-4 py-5 text-sm text-muted-foreground">
                                                当前筛选条件下没有落在这个状态分栏的任务。
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )
                        })}
                    </div>
                </div>
            </div>
        </div>
    )
}

export default AiExecutionView
