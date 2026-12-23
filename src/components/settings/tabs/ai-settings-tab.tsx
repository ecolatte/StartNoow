'use client'

import * as React from 'react'
import {
    Bot,
    Cable,
    Check,
    Clock3,
    Copy,
    Crown,
    KeyRound,
    Laptop,
    Loader2,
    PackageOpen,
    Plug,
    Search,
    ShieldCheck,
    Sparkles,
    Trash2,
    TriangleAlert,
    Zap,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { useUIStore } from '@/stores/ui-store'
import {
    createWorkspaceAiEmployee,
    drainWorkspaceWorker,
    getWorkspaceAiConfigurationOverview,
    getWorkspaceExecutionOverview,
    pauseWorkspaceWorker,
    resumeWorkspaceWorker,
    updateWorkspaceAiEmployee,
    updateWorkspaceAiEmployeeStatus,
} from '@/app/actions/task-runtime'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import { Textarea } from '@/components/ui/textarea'
import { buildStartNoowConnectionSnippets } from '@/lib/ai/mcp/connection-snippets'
import { cn } from '@/lib/utils'
import { AISkillSettingsPanel } from './ai-skill-settings-panel'

type LocalAccessTokenItem = {
    tokenId: string
    workspaceId: string
    employeeId?: string | null
    label?: string | null
    status: string
    scopes: string[]
    pickupSource?: string | null
    lastUsedAt?: string | null
    expiresAt?: string | null
    revokedAt?: string | null
    createdAt: string
}

type LocalAccessTokenListResponse = {
    items: LocalAccessTokenItem[]
}

type LocalAccessTokenIssueResponse = {
    tokenId: string
    token: string
    workspaceId: string
    employeeId?: string | null
    status: 'ACTIVE'
    scopes: string[]
    pickupSource?: string | null
    expiresAt?: string | null
    createdAt: string
}

type WorkspaceAiConfigurationOverviewData = {
    summary: {
        activeEmployeeCount: number
        inactiveEmployeeCount: number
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
        roleTitle: string | null
        description: string | null
        status: string
        isCore: boolean
        isDefaultRdEngineer: boolean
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
        dispatchMode: string | null
        readinessMode: string | null
        permissionPreset: string | null
        updatedAt: string | null
    }>
    localRuntimeWorkers: Array<{
        workerId: string
        employeeId: string | null
        employeeName: string | null
        pickupSource: string | null
        tool: string
        clientId: string
        clientVersion: string
        skillVersion: string | null
        hostLabel: string | null
        os: string | null
        status: 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'STOPPED'
        effectiveStatus: 'STARTING' | 'IDLE' | 'BUSY' | 'ERROR' | 'OFFLINE'
        summary: string | null
        currentRunId: string | null
        currentAttemptId: string | null
        lastHeartbeatAt: string
        lastSeenAt: string
        lastStartedAt: string
        lastStoppedAt: string | null
        policyRevision: number
        controlState: 'RUNNING' | 'PAUSED' | 'DRAINING'
        policyMode: 'MANUAL_PICKUP_ONLY' | 'PAUSED' | 'DRAINING'
        pauseRequested: boolean
        drainRequested: boolean
        pauseReason: string | null
        pauseMode: string | null
        drainReason: string | null
        autoPickupEnabled: boolean
        maxConcurrentRuns: number
        maxConcurrentRunsPerRepository: number
        updatedAt: string
    }>
}

type WorkspaceAiExecutionEmployeeStat = {
    employeeId: string
    employeeName: string
    activeCount: number
    waitingPickupCount: number
    blockedCount: number
    completedTodayCount: number
}

type WorkspaceAiExecutionLaneId =
    | 'WAITING_LOCAL_PICKUP'
    | 'ACTIVE'
    | 'BLOCKED'
    | 'COMPLETED'
    | 'FAILED'
    | 'CANCELED'

type WorkspaceAiExecutionCard = {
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
}

type WorkspaceAiExecutionLane = {
    id: WorkspaceAiExecutionLaneId
    label: string
    count: number
    items: WorkspaceAiExecutionCard[]
}

type WorkspaceAiExecutionOverviewData = {
    overview: {
        waitingPickupCount: number
        activeCount: number
        blockedCount: number
        completedTodayCount: number
        trackedTaskCount: number
    }
    employeeStats: WorkspaceAiExecutionEmployeeStat[]
    lanes: WorkspaceAiExecutionLane[]
}

type WorkspaceAiEmployeeItem = WorkspaceAiConfigurationOverviewData['aiEmployees'][number]
type LocalRuntimeWorkerItem = WorkspaceAiConfigurationOverviewData['localRuntimeWorkers'][number]

type AiEmployeeFormState = {
    name: string
    roleTitle: string
    description: string
    maxConcurrency: string
}

const PICKUP_SOURCE = 'startnoow_runtime_mcp'

const TOKEN_EXPIRY_PRESETS = [
    { value: '7d', label: '7 天' },
    { value: '30d', label: '30 天' },
    { value: '90d', label: '90 天' },
] as const

const AI_MEMBERS_CREATE_EVENT = 'startnoow-ai-members-create'
const AI_MEMBERS_OPEN_EXECUTION_EVENT = 'startnoow-ai-members-open-execution'

const EMPTY_AI_EMPLOYEE_FORM: AiEmployeeFormState = {
    name: '',
    roleTitle: '',
    description: '',
    maxConcurrency: '1',
}

function toAiEmployeeFormState(employee?: WorkspaceAiEmployeeItem | null): AiEmployeeFormState {
    if (!employee) {
        return EMPTY_AI_EMPLOYEE_FORM
    }

    return {
        name: employee.name,
        roleTitle: employee.roleTitle ?? '',
        description: employee.description ?? '',
        maxConcurrency: String(employee.maxConcurrency),
    }
}

function buildAiEmployeeCode(input: Pick<AiEmployeeFormState, 'name' | 'roleTitle'>): string {
    const source = input.roleTitle || input.name || 'member'
    const normalized = source
        .trim()
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48)

    const suffix = Date.now().toString(36).slice(-8)
    return `ai-${normalized || 'member'}-${suffix}`
}

function getAiEmployeeDisplayRoleTitle(employee: WorkspaceAiEmployeeItem): string {
    const roleTitle = employee.roleTitle ?? '未设置角色'

    if (!employee.isCore) {
        return roleTitle
    }

    return roleTitle.replace(/^AI\s*/, '') || roleTitle
}

function getAiEmployeeDisplayOrder(employee: WorkspaceAiEmployeeItem): number {
    if (employee.code === 'ai-project-manager') {
        return 0
    }

    if (employee.code === 'ai-rd-engineer') {
        return 1
    }

    return 2
}

function getMetricBadgeClassName(): string {
    return 'rounded-full border border-border/40 bg-muted/50 px-3 py-1 text-xs font-medium text-foreground shadow-none dark:border-border/50 dark:bg-muted/30'
}

function getEmployeeBadgeClassName(): string {
    return 'rounded-full border border-border/50 bg-muted/40 px-3 py-1 text-xs font-medium text-foreground shadow-none dark:border-border/60 dark:bg-muted/25'
}

function getEmployeeActionButtonClassName(): string {
    return 'h-6 px-2 text-xs font-medium shadow-none'
}

function formatDateTime(value: string | null | undefined) {
    if (!value) return '未设置'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return '无效时间'
    }

    return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function computeExpiresAt(preset: (typeof TOKEN_EXPIRY_PRESETS)[number]['value']) {
    const now = new Date()
    const next = new Date(now)

    switch (preset) {
        case '7d':
            next.setDate(next.getDate() + 7)
            break
        case '90d':
            next.setDate(next.getDate() + 90)
            break
        case '30d':
        default:
            next.setDate(next.getDate() + 30)
            break
    }

    return next.toISOString()
}

function getTokenStatusVariant(token: LocalAccessTokenItem): 'default' | 'secondary' | 'outline' {
    if (token.status === 'REVOKED') return 'outline'

    if (token.expiresAt) {
        const expiresAt = new Date(token.expiresAt)
        if (!Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
            return 'outline'
        }
    }

    return 'secondary'
}

function describeTokenStatus(token: LocalAccessTokenItem) {
    if (token.status === 'REVOKED') return '已撤销'

    if (token.expiresAt) {
        const expiresAt = new Date(token.expiresAt)
        if (!Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now()) {
            return '已过期'
        }
    }

    return '有效'
}

function describeClientName(driver: string | null | undefined) {
    switch (driver) {
        case 'CLAUDE_CODE':
            return 'Claude Code'
        case 'CODEX':
            return 'Codex'
        default:
            return '本地客户端'
    }
}

function describePermissionPresetLabel(value: string | null | undefined) {
    switch (value) {
        case 'RECOMMENDED':
            return '推荐'
        case 'CONSERVATIVE':
            return '谨慎'
        case 'ALL_OPEN':
            return '宽松'
        case 'READ_ONLY':
            return '只读'
        default:
            return '未设置'
    }
}

function describePickupSourceLabel(value: string | null | undefined) {
    if (!value || value === PICKUP_SOURCE) {
        return 'StartNoow 本地连接'
    }

    return '其他接入方式'
}

function describeWorkerToolName(tool: string | null | undefined) {
    switch (tool) {
        case 'claude_code':
            return 'Claude Code'
        case 'codex':
            return 'Codex'
        default:
            return '兼容客户端'
    }
}

function getWorkerStatusVariant(worker: LocalRuntimeWorkerItem): 'default' | 'secondary' | 'outline' | 'destructive' {
    switch (worker.effectiveStatus) {
        case 'BUSY':
            return 'default'
        case 'ERROR':
            return 'destructive'
        case 'OFFLINE':
            return 'outline'
        default:
            return 'secondary'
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

function getWorkerControlStateVariant(controlState: LocalRuntimeWorkerItem['controlState']): 'default' | 'secondary' | 'outline' {
    switch (controlState) {
        case 'DRAINING':
            return 'default'
        case 'PAUSED':
            return 'outline'
        case 'RUNNING':
        default:
            return 'secondary'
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

function describeWorkerPolicyMode(policyMode: LocalRuntimeWorkerItem['policyMode']) {
    switch (policyMode) {
        case 'PAUSED':
            return '暂停接单'
        case 'DRAINING':
            return '排空中'
        case 'MANUAL_PICKUP_ONLY':
        default:
            return '仅手动领取'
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

function describeWorkerControlNote(worker: LocalRuntimeWorkerItem) {
    if (worker.controlState === 'DRAINING') {
        return worker.drainReason ?? '不再领取新任务，等待当前任务自然完成。'
    }

    if (worker.controlState === 'PAUSED') {
        const parts = [
            worker.pauseReason,
            describeWorkerPauseMode(worker.pauseMode),
        ].filter((value): value is string => Boolean(value))

        return parts.length > 0
            ? parts.join(' · ')
            : '已暂停接收新的本地领取请求。'
    }

    return '平台只保留手动领取模式，不会自动远程拉起本地客户端。'
}

type AiSettingsErrorDisplay = {
    kind: 'setup' | 'error'
    badge: string
    title: string
    description: string
    details?: string
}

function isMissingLocalAccessTokenTableMessage(message: string | null | undefined) {
    if (!message) {
        return false
    }

    return /local[_ ]access[_ ]tokens|localAccessToken/i.test(message)
        && /(does not exist|不存在|未初始化|迁移)/i.test(message)
}

function toAiSettingsErrorDisplay(
    message: string | null | undefined,
    fallbackTitle: string
): AiSettingsErrorDisplay | null {
    if (!message) {
        return null
    }

    if (isMissingLocalAccessTokenTableMessage(message)) {
        return {
            kind: 'setup',
            badge: '尚未完成初始化',
            title: '本地执行功能还没准备好',
            description: '当前团队还没有完成本地执行初始化，所以暂时不能查看或生成访问令牌。完成系统更新后再试即可。',
        }
    }

    return {
        kind: 'error',
        badge: '加载失败',
        title: fallbackTitle,
        description: message,
        details: '你可以稍后重试；如果持续失败，请根据这里的提示检查权限、数据库迁移或服务端日志。',
    }
}

function SettingsSectionRow({
    icon,
    title,
    description,
    action,
    children,
}: {
    icon: React.ReactNode
    title: string
    description?: string
    action?: React.ReactNode
    children?: React.ReactNode
}) {
    return (
        <div className="py-5 first:pt-0 last:pb-0">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="max-w-[760px] space-y-1">
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {icon}
                        <span>{title}</span>
                    </div>
                    {description ? (
                        <p className="text-sm leading-6 text-muted-foreground">
                            {description}
                        </p>
                    ) : null}
                </div>
                {action ? <div className="shrink-0">{action}</div> : null}
            </div>
            {children ? <div className="mt-4">{children}</div> : null}
        </div>
    )
}

function CopyableSnippetCard({
    title,
    description,
    snippet,
    copied,
    onCopy,
}: {
    title: string
    description: string
    snippet: string
    copied: boolean
    onCopy: () => void
}) {
    return (
        <div className="min-w-0 rounded-2xl border border-border/50 bg-muted/20 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium text-foreground">{title}</div>
                    <p className="text-xs leading-5 text-muted-foreground">{description}</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={onCopy} className="shrink-0">
                    {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                    {copied ? '已复制' : '复制'}
                </Button>
            </div>

            <pre className="mt-4 max-w-full overflow-x-auto rounded-xl border border-border/40 bg-background px-3 py-3 text-xs leading-6 text-foreground whitespace-pre-wrap break-all">
                <code className="whitespace-pre-wrap break-all">{snippet}</code>
            </pre>
        </div>
    )
}

function SettingsErrorCallout({
    error,
    onRetry,
}: {
    error: AiSettingsErrorDisplay
    onRetry: () => void
}) {
    const isSetup = error.kind === 'setup'

    return (
        <div className={`rounded-2xl border px-4 py-4 shadow-sm ${
            isSetup
                ? 'border-amber-300/60 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                : 'border-destructive/30 bg-destructive/10 text-destructive'
        }`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                    isSetup
                        ? 'border-amber-300/70 bg-background/80 text-amber-600'
                        : 'border-destructive/30 bg-background/80 text-destructive'
                }`}>
                    <TriangleAlert className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge
                                variant="outline"
                                className={isSetup ? 'border-amber-400/60 bg-amber-500/10 text-amber-700 dark:text-amber-200' : 'border-destructive/30 bg-destructive/10 text-destructive'}
                            >
                                {error.badge}
                            </Badge>
                            <p className="text-sm font-semibold leading-6">
                                {error.title}
                            </p>
                        </div>
                        <p className={`text-sm leading-6 ${isSetup ? 'text-amber-900/80 dark:text-amber-50/80' : 'text-destructive/90'}`}>
                            {error.description}
                        </p>
                        {error.details ? (
                            <p className={`text-xs leading-5 ${isSetup ? 'text-amber-900/70 dark:text-amber-50/70' : 'text-destructive/80'}`}>
                                {error.details}
                            </p>
                        ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant={isSetup ? 'secondary' : 'outline'}
                            size="sm"
                            onClick={onRetry}
                        >
                            刷新重试
                        </Button>
                        {isSetup ? (
                            <span className="text-xs text-amber-900/70 dark:text-amber-50/70">
                                完成初始化后再次进入此页即可恢复正常。
                            </span>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    )
}

function SummaryMetricCard({
    label,
    value,
    hint,
}: {
    label: string
    value: React.ReactNode
    hint?: string
}) {
    return (
        <div className="rounded-2xl border border-border/50 bg-background px-4 py-4 shadow-sm">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-2 text-2xl font-semibold text-foreground">{value}</div>
            {hint ? (
                <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
            ) : null}
        </div>
    )
}

type AISettingsSection = 'basics' | 'mcp' | 'members' | 'skills'

const AI_SETTINGS_SECTION_META: Record<AISettingsSection, {
    title: string
    badge: string
    badgeClassName: string
    description: string
    highlights: Array<{
        icon: React.ElementType
        label: string
    }>
}> = {
    basics: {
        title: '基础设置',
        badge: '个人偏好',
        badgeClassName: 'bg-blue-500/10 text-blue-500 hover:bg-blue-500/20',
        description: '这里保留你对 StartNoow AI 的基础偏好，包括智能任务规划、数据共享和对话历史保留策略。',
        highlights: [
            { icon: Sparkles, label: '智能任务规划' },
            { icon: Search, label: '智能搜索' },
            { icon: Zap, label: '工作流自动化' },
        ],
    },
    mcp: {
        title: 'MCP',
        badge: '本地执行',
        badgeClassName: 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20',
        description: '这里集中管理 StartNoow 本地执行相关的 MCP 配置，包括运行时准备情况、访问令牌、连接模板和接入步骤。',
        highlights: [
            { icon: Cable, label: '本地执行' },
            { icon: KeyRound, label: '访问令牌' },
            { icon: Laptop, label: '连接模板' },
        ],
    },
    members: {
        title: '智能成员',
        badge: '团队编排',
        badgeClassName: 'bg-cyan-500/10 text-cyan-600 hover:bg-cyan-500/20',
        description: '智能成员是团队里的 AI 角色，负责规划、执行和协作。',
        highlights: [
            { icon: Bot, label: '成员配置' },
            { icon: ShieldCheck, label: '执行权限' },
            { icon: Clock3, label: '工作概况' },
        ],
    },
    skills: {
        title: 'SKILL',
        badge: '可插拔能力',
        badgeClassName: 'bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300',
        description: 'SKILL 是可被智能成员加载的通用能力包。这里管理团队可用的 SKILL，以及它们与智能成员的连接关系。',
        highlights: [
            { icon: PackageOpen, label: 'SKILL 库' },
            { icon: Plug, label: '成员连接' },
            { icon: ShieldCheck, label: '权限边界' },
        ],
    },
}

export function AISettingsTab({
    section = 'basics',
}: {
    section?: AISettingsSection
}) {
    const router = useRouter()
    const workspaceId = useUIStore((state) => state.currentContext.workspaceId ?? null)
    const workspaceName = useUIStore((state) => state.currentContext.workspaceName ?? '当前团队')
    const sectionMeta = AI_SETTINGS_SECTION_META[section]
    const needsTokens = section === 'mcp'
    const needsWorkspaceAiOverview = section === 'mcp' || section === 'members' || section === 'skills'
    const needsWorkspaceExecutionOverview = section === 'members'

    const [aiDataSharing, setAiDataSharing] = React.useState(false)
    const [aiHistoryDuration, setAiHistoryDuration] = React.useState('forever')

    const [smartScheduleEnabled, setSmartScheduleEnabled] = React.useState(false)
    const [isLoadingSmartSchedule, setIsLoadingSmartSchedule] = React.useState(true)

    const [tokensLoading, setTokensLoading] = React.useState(false)
    const [tokensError, setTokensError] = React.useState<string | null>(null)
    const [tokens, setTokens] = React.useState<LocalAccessTokenItem[]>([])
    const [issuingToken, setIssuingToken] = React.useState(false)
    const [revokingTokenId, setRevokingTokenId] = React.useState<string | null>(null)
    const [tokenLabel, setTokenLabel] = React.useState('')
    const [tokenExpiryPreset, setTokenExpiryPreset] = React.useState<(typeof TOKEN_EXPIRY_PRESETS)[number]['value']>('30d')
    const [issuedToken, setIssuedToken] = React.useState<LocalAccessTokenIssueResponse | null>(null)
    const [copiedIssuedToken, setCopiedIssuedToken] = React.useState(false)
    const [copiedSnippetKey, setCopiedSnippetKey] = React.useState<string | null>(null)
    const [workspaceAiOverviewLoading, setWorkspaceAiOverviewLoading] = React.useState(false)
    const [workspaceAiOverviewError, setWorkspaceAiOverviewError] = React.useState<string | null>(null)
    const [workspaceAiOverview, setWorkspaceAiOverview] = React.useState<WorkspaceAiConfigurationOverviewData | null>(null)
    const [employeeEditorOpen, setEmployeeEditorOpen] = React.useState(false)
    const [editingEmployee, setEditingEmployee] = React.useState<WorkspaceAiEmployeeItem | null>(null)
    const [employeeForm, setEmployeeForm] = React.useState<AiEmployeeFormState>(EMPTY_AI_EMPLOYEE_FORM)
    const [savingEmployee, setSavingEmployee] = React.useState(false)
    const [updatingEmployeeStatusId, setUpdatingEmployeeStatusId] = React.useState<string | null>(null)
    const [controllingWorker, setControllingWorker] = React.useState<{
        workerId: string
        action: 'pause' | 'resume' | 'drain'
    } | null>(null)
    const [workspaceExecutionOverviewLoading, setWorkspaceExecutionOverviewLoading] = React.useState(false)
    const [workspaceExecutionOverviewError, setWorkspaceExecutionOverviewError] = React.useState<string | null>(null)
    const [workspaceExecutionOverview, setWorkspaceExecutionOverview] = React.useState<WorkspaceAiExecutionOverviewData | null>(null)
    const [runtimeBaseUrl, setRuntimeBaseUrl] = React.useState('http://127.0.0.1:3000')

    React.useEffect(() => {
        fetch('/api/user/ai-settings')
            .then(res => res.json())
            .then(data => {
                setSmartScheduleEnabled(data.autoScheduleEnabled ?? false)
                setIsLoadingSmartSchedule(false)
            })
            .catch(error => {
                console.error('Failed to load smart schedule setting', error)
                setIsLoadingSmartSchedule(false)
            })
    }, [])

    React.useEffect(() => {
        if (typeof window !== 'undefined') {
            setRuntimeBaseUrl(window.location.origin)
        }
    }, [])

    const loadTokens = React.useCallback(async () => {
        if (!workspaceId) {
            setTokens([])
            setTokensError(null)
            setTokensLoading(false)
            return
        }

        setTokensLoading(true)
        setTokensError(null)

        try {
            const response = await fetch(`/api/ai/local-access-tokens?workspaceId=${encodeURIComponent(workspaceId)}`)
            const payload = await response.json().catch(() => null)

            if (!response.ok) {
                throw new Error(payload?.error ?? '读取本地访问令牌失败')
            }

            const data = payload as LocalAccessTokenListResponse
            setTokens(data.items ?? [])
        } catch (error) {
            console.error('Failed to load local access tokens', error)
            setTokensError(error instanceof Error ? error.message : '读取本地访问令牌失败')
        } finally {
            setTokensLoading(false)
        }
    }, [workspaceId])

    React.useEffect(() => {
        if (!needsTokens) {
            setTokens([])
            setTokensError(null)
            setTokensLoading(false)
            return
        }

        void loadTokens()
    }, [loadTokens, needsTokens])

    const loadWorkspaceAiOverview = React.useCallback(async () => {
        if (!workspaceId) {
            setWorkspaceAiOverview(null)
            setWorkspaceAiOverviewError(null)
            setWorkspaceAiOverviewLoading(false)
            return
        }

        setWorkspaceAiOverviewLoading(true)
        setWorkspaceAiOverviewError(null)

        try {
            const result = await getWorkspaceAiConfigurationOverview(workspaceId)

            if (!result.success || !result.summary || !result.aiEmployees || !result.runtimeProfiles) {
                setWorkspaceAiOverview(null)
                setWorkspaceAiOverviewError(result.message ?? '读取团队 AI 配置失败')
                return
            }

            setWorkspaceAiOverview({
                summary: result.summary,
                aiEmployees: result.aiEmployees,
                runtimeProfiles: result.runtimeProfiles,
                localRuntimeWorkers: result.localRuntimeWorkers ?? [],
            })
        } catch (error) {
            console.error('Failed to load workspace ai overview', error)
            setWorkspaceAiOverview(null)
            setWorkspaceAiOverviewError(error instanceof Error ? error.message : '读取团队 AI 配置失败')
        } finally {
            setWorkspaceAiOverviewLoading(false)
        }
    }, [workspaceId])

    React.useEffect(() => {
        if (!needsWorkspaceAiOverview || !workspaceId) {
            setWorkspaceAiOverview(null)
            setWorkspaceAiOverviewError(null)
            setWorkspaceAiOverviewLoading(false)
            return
        }

        void loadWorkspaceAiOverview()
    }, [loadWorkspaceAiOverview, needsWorkspaceAiOverview, workspaceId])

    const loadWorkspaceExecutionOverview = React.useCallback(async () => {
        if (!workspaceId) {
            setWorkspaceExecutionOverview(null)
            setWorkspaceExecutionOverviewError(null)
            setWorkspaceExecutionOverviewLoading(false)
            return
        }

        setWorkspaceExecutionOverviewLoading(true)
        setWorkspaceExecutionOverviewError(null)

        try {
            const result = await getWorkspaceExecutionOverview(workspaceId)

            if (!result.success) {
                setWorkspaceExecutionOverview(null)
                setWorkspaceExecutionOverviewError(result.message ?? '读取智能成员执行概况失败')
                return
            }

            setWorkspaceExecutionOverview({
                overview: result.overview,
                employeeStats: result.employeeStats,
                lanes: result.lanes,
            })
        } catch (error) {
            console.error('Failed to load workspace execution overview', error)
            setWorkspaceExecutionOverview(null)
            setWorkspaceExecutionOverviewError(error instanceof Error ? error.message : '读取智能成员执行概况失败')
        } finally {
            setWorkspaceExecutionOverviewLoading(false)
        }
    }, [workspaceId])

    React.useEffect(() => {
        if (!needsWorkspaceExecutionOverview || !workspaceId) {
            setWorkspaceExecutionOverview(null)
            setWorkspaceExecutionOverviewError(null)
            setWorkspaceExecutionOverviewLoading(false)
            return
        }

        void loadWorkspaceExecutionOverview()
    }, [loadWorkspaceExecutionOverview, needsWorkspaceExecutionOverview, workspaceId])

    const handleSmartScheduleChange = async (enabled: boolean) => {
        setSmartScheduleEnabled(enabled)
        try {
            await fetch('/api/user/ai-settings', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ autoScheduleEnabled: enabled }),
            })
        } catch (error) {
            console.error('Failed to update smart schedule setting', error)
            setSmartScheduleEnabled(!enabled)
        }
    }

    const handleIssueToken = async () => {
        if (!workspaceId || issuingToken) return

        setIssuingToken(true)
        try {
            const response = await fetch('/api/ai/local-access-tokens', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    workspaceId,
                    label: tokenLabel.trim() || undefined,
                    pickupSource: PICKUP_SOURCE,
                    scopes: [],
                    expiresAt: computeExpiresAt(tokenExpiryPreset),
                }),
            })
            const payload = await response.json().catch(() => null)

            if (!response.ok) {
                throw new Error(payload?.error ?? '签发本地访问令牌失败')
            }

            const issued = payload as LocalAccessTokenIssueResponse
            setIssuedToken(issued)
            setCopiedIssuedToken(false)
            setTokenLabel('')
            toast.success('本地访问令牌已生成')
            await loadTokens()
        } catch (error) {
            console.error('Failed to issue local access token', error)
            toast.error(error instanceof Error ? error.message : '签发本地访问令牌失败')
        } finally {
            setIssuingToken(false)
        }
    }

    const handleRevokeToken = async (tokenId: string) => {
        setRevokingTokenId(tokenId)
        try {
            const response = await fetch(`/api/ai/local-access-tokens/${tokenId}`, {
                method: 'DELETE',
            })
            const payload = await response.json().catch(() => null)

            if (!response.ok) {
                throw new Error(payload?.error ?? '撤销本地访问令牌失败')
            }

            toast.success('本地访问令牌已撤销')
            await loadTokens()
        } catch (error) {
            console.error('Failed to revoke local access token', error)
            toast.error(error instanceof Error ? error.message : '撤销本地访问令牌失败')
        } finally {
            setRevokingTokenId(null)
        }
    }

    const handleCopyIssuedToken = async () => {
        if (!issuedToken?.token) return

        try {
            await navigator.clipboard.writeText(issuedToken.token)
            setCopiedIssuedToken(true)
            toast.success('令牌已复制')
        } catch (error) {
            console.error('Failed to copy local access token', error)
            toast.error('复制失败，请手动复制')
        }
    }

    const handleCopySnippet = React.useCallback(async (key: string, snippet: string) => {
        try {
            await navigator.clipboard.writeText(snippet)
            setCopiedSnippetKey(key)
            toast.success('配置片段已复制')
            window.setTimeout(() => {
                setCopiedSnippetKey(current => current === key ? null : current)
            }, 1500)
        } catch (error) {
            console.error('Failed to copy connection snippet', error)
            toast.error('复制失败，请手动复制')
        }
    }, [])

    const openWorkspaceAiExecution = React.useCallback(() => {
        if (!workspaceId) return
        router.push(`/dashboard?view=ai-execution&id=${workspaceId}`)
    }, [router, workspaceId])
    const isControllingWorkerAction = React.useCallback((
        workerId: string,
        action?: 'pause' | 'resume' | 'drain'
    ) => {
        if (!controllingWorker || controllingWorker.workerId !== workerId) {
            return false
        }

        return action ? controllingWorker.action === action : true
    }, [controllingWorker])

    const handlePauseWorker = async (workerId: string) => {
        if (!workspaceId) return

        setControllingWorker({ workerId, action: 'pause' })
        try {
            const result = await pauseWorkspaceWorker(workspaceId, workerId, {
                reason: '由 AI 设置页手动暂停',
                effectiveMode: 'NO_NEW_PICKUPS',
            })

            if (!result.success) {
                toast.error(result.message ?? '暂停 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已暂停')
            await loadWorkspaceAiOverview()
        } catch (error) {
            console.error('Failed to pause worker', error)
            toast.error(error instanceof Error ? error.message : '暂停 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'pause'
                    ? null
                    : current
            ))
        }
    }

    const handleResumeWorker = async (workerId: string) => {
        if (!workspaceId) return

        setControllingWorker({ workerId, action: 'resume' })
        try {
            const result = await resumeWorkspaceWorker(workspaceId, workerId)

            if (!result.success) {
                toast.error(result.message ?? '恢复 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已恢复运行')
            await loadWorkspaceAiOverview()
        } catch (error) {
            console.error('Failed to resume worker', error)
            toast.error(error instanceof Error ? error.message : '恢复 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'resume'
                    ? null
                    : current
            ))
        }
    }

    const handleDrainWorker = async (workerId: string) => {
        if (!workspaceId) return

        setControllingWorker({ workerId, action: 'drain' })
        try {
            const result = await drainWorkspaceWorker(workspaceId, workerId, {
                reason: '由 AI 设置页手动排空',
            })

            if (!result.success) {
                toast.error(result.message ?? '排空 Worker 失败')
                return
            }

            toast.success(result.message ?? 'Worker 已进入排空状态')
            await loadWorkspaceAiOverview()
        } catch (error) {
            console.error('Failed to drain worker', error)
            toast.error(error instanceof Error ? error.message : '排空 Worker 失败')
        } finally {
            setControllingWorker((current) => (
                current?.workerId === workerId && current.action === 'drain'
                    ? null
                    : current
            ))
        }
    }

    const handleEmployeeEditorOpenChange = React.useCallback((open: boolean) => {
        setEmployeeEditorOpen(open)
        if (!open) {
            setEditingEmployee(null)
            setEmployeeForm(EMPTY_AI_EMPLOYEE_FORM)
        }
    }, [])
    const handleCreateEmployee = React.useCallback(() => {
        setEditingEmployee(null)
        setEmployeeForm(EMPTY_AI_EMPLOYEE_FORM)
        setEmployeeEditorOpen(true)
    }, [])
    const handleEditEmployee = React.useCallback((employee: WorkspaceAiEmployeeItem) => {
        setEditingEmployee(employee)
        setEmployeeForm(toAiEmployeeFormState(employee))
        setEmployeeEditorOpen(true)
    }, [])
    const handleEmployeeFormChange = React.useCallback((
        field: keyof AiEmployeeFormState,
        value: string
    ) => {
        setEmployeeForm((current) => ({
            ...current,
            [field]: value,
        }))
    }, [])
    React.useEffect(() => {
        if (section !== 'members') {
            return
        }

        const handleCreate = () => handleCreateEmployee()
        const handleOpenExecution = () => openWorkspaceAiExecution()

        window.addEventListener(AI_MEMBERS_CREATE_EVENT, handleCreate)
        window.addEventListener(AI_MEMBERS_OPEN_EXECUTION_EVENT, handleOpenExecution)

        return () => {
            window.removeEventListener(AI_MEMBERS_CREATE_EVENT, handleCreate)
            window.removeEventListener(AI_MEMBERS_OPEN_EXECUTION_EVENT, handleOpenExecution)
        }
    }, [handleCreateEmployee, openWorkspaceAiExecution, section])
    const handleSubmitEmployee = React.useCallback(async () => {
        if (!workspaceId || savingEmployee) {
            return
        }

        const payload = {
            name: employeeForm.name,
            roleTitle: employeeForm.roleTitle,
            description: employeeForm.description,
            maxConcurrency: Number(employeeForm.maxConcurrency),
        }

        setSavingEmployee(true)
        try {
            const result = editingEmployee
                ? await updateWorkspaceAiEmployee(workspaceId, editingEmployee.id, payload)
                : await createWorkspaceAiEmployee(workspaceId, {
                    code: buildAiEmployeeCode({
                        name: employeeForm.name,
                        roleTitle: employeeForm.roleTitle,
                    }),
                    ...payload,
                })

            if (!result.success) {
                toast.error(result.message ?? '保存智能成员失败')
                return
            }

            toast.success(result.message ?? '智能成员已保存')
            handleEmployeeEditorOpenChange(false)
            await loadWorkspaceAiOverview()
            if (needsWorkspaceExecutionOverview) {
                await loadWorkspaceExecutionOverview()
            }
        } catch (error) {
            console.error('Failed to save ai employee', error)
            toast.error(error instanceof Error ? error.message : '保存智能成员失败')
        } finally {
            setSavingEmployee(false)
        }
    }, [
        editingEmployee,
        employeeForm.description,
        employeeForm.maxConcurrency,
        employeeForm.name,
        employeeForm.roleTitle,
        handleEmployeeEditorOpenChange,
        loadWorkspaceAiOverview,
        loadWorkspaceExecutionOverview,
        needsWorkspaceExecutionOverview,
        savingEmployee,
        workspaceId,
    ])
    const handleUpdateEmployeeStatus = React.useCallback(async (
        employeeId: string,
        status: 'ACTIVE' | 'INACTIVE'
    ) => {
        if (!workspaceId) {
            return
        }

        setUpdatingEmployeeStatusId(employeeId)
        try {
            const result = await updateWorkspaceAiEmployeeStatus(workspaceId, employeeId, status)
            if (!result.success) {
                toast.error(result.message ?? '更新智能成员状态失败')
                return
            }

            toast.success(result.message ?? '智能成员状态已更新')
            await loadWorkspaceAiOverview()
            if (needsWorkspaceExecutionOverview) {
                await loadWorkspaceExecutionOverview()
            }
        } catch (error) {
            console.error('Failed to update ai employee status', error)
            toast.error(error instanceof Error ? error.message : '更新智能成员状态失败')
        } finally {
            setUpdatingEmployeeStatusId(null)
        }
    }, [loadWorkspaceAiOverview, loadWorkspaceExecutionOverview, needsWorkspaceExecutionOverview, workspaceId])
    const workspaceAiOverviewErrorDisplay = React.useMemo(
        () => toAiSettingsErrorDisplay(workspaceAiOverviewError, '团队 AI 配置读取失败'),
        [workspaceAiOverviewError]
    )
    const workspaceExecutionOverviewErrorDisplay = React.useMemo(
        () => toAiSettingsErrorDisplay(workspaceExecutionOverviewError, '智能成员执行概况读取失败'),
        [workspaceExecutionOverviewError]
    )
    const tokensErrorDisplay = React.useMemo(
        () => toAiSettingsErrorDisplay(tokensError, '本地访问令牌读取失败'),
        [tokensError]
    )
    const connectionSnippets = React.useMemo(
        () => (
            workspaceId
                ? buildStartNoowConnectionSnippets({
                    baseUrl: runtimeBaseUrl,
                    workspaceId,
                })
                : null
        ),
        [runtimeBaseUrl, workspaceId]
    )
    const issuedTokenSnippets = React.useMemo(
        () => (
            workspaceId && issuedToken?.token
                ? buildStartNoowConnectionSnippets({
                    baseUrl: runtimeBaseUrl,
                    workspaceId,
                    localAccessToken: issuedToken.token,
                })
                : null
        ),
        [issuedToken?.token, runtimeBaseUrl, workspaceId]
    )
    const workspaceExecutionSummary = React.useMemo(() => {
        const overview = workspaceExecutionOverview?.overview
        const employeeStats = workspaceExecutionOverview?.employeeStats ?? []

        return {
            trackedTaskCount: overview?.trackedTaskCount ?? 0,
            activeCount: overview?.activeCount ?? 0,
            waitingPickupCount: overview?.waitingPickupCount ?? 0,
            blockedCount: overview?.blockedCount ?? 0,
            completedTodayCount: overview?.completedTodayCount ?? 0,
            activeEmployeeCount: employeeStats.filter((stat) =>
                stat.activeCount > 0 || stat.waitingPickupCount > 0 || stat.blockedCount > 0
            ).length,
            blockedEmployeeCount: employeeStats.filter((stat) => stat.blockedCount > 0).length,
        }
    }, [workspaceExecutionOverview])

    return (
        <>
            <div className="space-y-10 animate-in fade-in duration-300">
                <div className="border-b border-border/40 pb-8">
                    <div className="space-y-4">
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-medium text-foreground">StartNoow AI · {sectionMeta.title}</h2>
                            <Badge
                                variant="secondary"
                                className={cn(
                                    'border-0 text-[11px] font-medium px-1.5 py-0 h-5',
                                    sectionMeta.badgeClassName
                                )}
                            >
                                <Sparkles className="mr-1 h-2.5 w-2.5" />
                                {sectionMeta.badge}
                            </Badge>
                        </div>
                        <p className="text-[14px] leading-relaxed text-muted-foreground">
                            {sectionMeta.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 text-[13px] text-muted-foreground">
                            {sectionMeta.highlights.map(({ icon: Icon, label }) => (
                                <span key={label} className="flex items-center gap-1.5">
                                    <Icon className="h-3.5 w-3.5" />
                                    {label}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>

                {section === 'basics' ? (
                    <div className="space-y-8">
                        <div className="flex items-center justify-between">
                            <div className="space-y-1.5">
                                <Label className="text-[15px] font-medium">智能任务规划</Label>
                                <p className="text-[14px] text-muted-foreground max-w-[400px]">
                                    开启后，AI 将自动为未安排时间的任务分配最佳时间槽和优先级权重。
                                </p>
                            </div>
                            <Switch
                                checked={smartScheduleEnabled}
                                onCheckedChange={handleSmartScheduleChange}
                                disabled={isLoadingSmartSchedule}
                            />
                        </div>

                        <div className="h-px bg-border/40" />

                        <div className="flex items-center justify-between">
                            <div className="space-y-1.5">
                                <Label className="text-[15px] font-medium">共享数据以改进 AI</Label>
                                <p className="text-[14px] text-muted-foreground max-w-[400px]">
                                    允许与 StartNoow 共享此团队的数据，帮助改进模型。即表示你同意<span className="underline cursor-pointer hover:text-foreground">补充条款</span>。
                                </p>
                            </div>
                            <Switch checked={aiDataSharing} onCheckedChange={setAiDataSharing} />
                        </div>

                        <div className="h-px bg-border/40" />

                        <div className="flex items-center justify-between">
                            <div className="space-y-1.5">
                                <Label className="text-[15px] font-medium">AI 历史保存时长</Label>
                                <p className="text-[14px] text-muted-foreground">选择对话历史保留的时间。</p>
                            </div>
                            <Select value={aiHistoryDuration} onValueChange={setAiHistoryDuration}>
                                <SelectTrigger className="w-[140px]">
                                    <SelectValue placeholder="选择时长" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="forever">永久</SelectItem>
                                    <SelectItem value="1year">1年</SelectItem>
                                    <SelectItem value="6months">半年</SelectItem>
                                    <SelectItem value="3months">1季度</SelectItem>
                                    <SelectItem value="1month">1月</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                ) : null}

                {section === 'mcp' ? (
                    <div className="space-y-4">
                        {!workspaceId ? (
                            <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                当前未选中团队，无法查看 MCP 配置。请先切换到个人或团队。
                            </div>
                        ) : (
                            <div className="space-y-0 divide-y divide-border/40">
                                <SettingsSectionRow
                                    icon={<ShieldCheck className="h-4 w-4 text-emerald-600" />}
                                    title="团队准备情况"
                                    description="这里汇总当前团队是否已经具备本地执行所需的智能成员、执行配置和访问令牌。"
                                    action={(
                                        <Button variant="outline" size="sm" onClick={openWorkspaceAiExecution} className="w-full lg:w-auto">
                                            查看 AI 执行看板
                                        </Button>
                                    )}
                                >
                                    {workspaceAiOverviewLoading ? (
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            加载团队信息中...
                                        </div>
                                    ) : workspaceAiOverviewErrorDisplay ? (
                                        <SettingsErrorCallout
                                            error={workspaceAiOverviewErrorDisplay}
                                            onRetry={() => router.refresh()}
                                        />
                                    ) : workspaceAiOverview ? (
                                        <div className="space-y-4">
                                            <div className="flex flex-wrap gap-2">
                                                <Badge variant="secondary">{workspaceAiOverview.summary.activeEmployeeCount} 名智能成员</Badge>
                                                <Badge variant="secondary">{workspaceAiOverview.summary.activeRuntimeProfileCount} 套执行方式</Badge>
                                                <Badge variant="secondary">{workspaceAiOverview.summary.activeLocalAccessTokenCount} 个有效访问令牌</Badge>
                                                <Badge variant="secondary">{workspaceAiOverview.summary.onlineWorkerCount} 个在线 Worker</Badge>
                                                {workspaceAiOverview.summary.expiringLocalAccessTokenCount > 0 ? (
                                                    <Badge variant="outline">{workspaceAiOverview.summary.expiringLocalAccessTokenCount} 个令牌即将到期</Badge>
                                                ) : null}
                                                {workspaceAiOverview.summary.errorWorkerCount > 0 ? (
                                                    <Badge variant="destructive">{workspaceAiOverview.summary.errorWorkerCount} 个 Worker 异常</Badge>
                                                ) : null}
                                            </div>

                                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                                                <SummaryMetricCard
                                                    label="智能成员"
                                                    value={workspaceAiOverview.summary.activeEmployeeCount}
                                                    hint="已接入当前团队的智能成员数量"
                                                />
                                                <SummaryMetricCard
                                                    label="执行配置"
                                                    value={workspaceAiOverview.summary.activeRuntimeProfileCount}
                                                    hint="可用于本地执行的运行时配置"
                                                />
                                                <SummaryMetricCard
                                                    label="MCP 配置"
                                                    value={workspaceAiOverview.summary.manualMcpProfileCount}
                                                    hint="当前支持手工领取的 MCP 执行配置"
                                                />
                                                <SummaryMetricCard
                                                    label="有效令牌"
                                                    value={workspaceAiOverview.summary.activeLocalAccessTokenCount}
                                                    hint={workspaceAiOverview.summary.expiringLocalAccessTokenCount > 0 ? `${workspaceAiOverview.summary.expiringLocalAccessTokenCount} 个即将到期` : '暂无即将到期令牌'}
                                                />
                                                <SummaryMetricCard
                                                    label="在线 Worker"
                                                    value={workspaceAiOverview.summary.onlineWorkerCount}
                                                    hint={workspaceAiOverview.summary.busyWorkerCount > 0 ? `${workspaceAiOverview.summary.busyWorkerCount} 个正在执行` : '当前没有执行中的本地 Worker'}
                                                />
                                            </div>
                                        </div>
                                    ) : null}
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Cable className="h-4 w-4 text-sky-600" />}
                                    title="执行配置"
                                    description="MCP 入口只保留运行时配置与接入方式，不再混放智能成员详情。"
                                >
                                    {workspaceAiOverviewLoading ? (
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            加载执行配置中...
                                        </div>
                                    ) : workspaceAiOverviewErrorDisplay ? (
                                        <SettingsErrorCallout
                                            error={workspaceAiOverviewErrorDisplay}
                                            onRetry={() => router.refresh()}
                                        />
                                    ) : workspaceAiOverview?.runtimeProfiles.length ? (
                                        <div className="divide-y divide-border/40 rounded-lg bg-muted/20">
                                            {workspaceAiOverview.runtimeProfiles.map((profile) => (
                                                <div key={profile.id} className="flex items-start justify-between gap-4 px-4 py-3">
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-medium text-foreground">{profile.name}</div>
                                                        <div className="mt-1 text-xs text-muted-foreground">
                                                            适用客户端：{describeClientName(profile.localCodingDriver)}
                                                        </div>
                                                        <div className="mt-1 text-xs text-muted-foreground">
                                                            调度方式：{profile.dispatchMode ?? '未设置'}
                                                        </div>
                                                    </div>
                                                    <div className="shrink-0 text-xs text-muted-foreground">
                                                        权限：{describePermissionPresetLabel(profile.permissionPreset)}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                            还没有可用的执行方式。
                                        </div>
                                    )}
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<ShieldCheck className="h-4 w-4 text-emerald-600" />}
                                    title="执行方式"
                                    description="任务会先进入待处理列表，由你在本地手动开始执行。平台负责记录进度和结果，不会远程启动你的本地工具。"
                                >
                                    <Badge variant="secondary">本地手动执行</Badge>
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Laptop className="h-4 w-4 text-sky-600" />}
                                    title="可用客户端"
                                    description="你可以在常用的本地开发工具里接入 StartNoow，然后读取任务、开始执行并回传结果。"
                                >
                                    <div className="flex flex-wrap gap-2">
                                        <Badge variant="secondary">Claude Code</Badge>
                                        <Badge variant="secondary">Codex</Badge>
                                    </div>
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Zap className="h-4 w-4 text-amber-600" />}
                                    title="Worker 状态"
                                    description="这里显示最近向平台上报心跳的本地 Worker，用来确认 AI研发工程师是否已经真正在线、是否正在执行、以及哪里出了问题。"
                                >
                                    {workspaceAiOverviewLoading ? (
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            加载 Worker 状态中...
                                        </div>
                                    ) : workspaceAiOverviewErrorDisplay ? (
                                        <SettingsErrorCallout
                                            error={workspaceAiOverviewErrorDisplay}
                                            onRetry={() => router.refresh()}
                                        />
                                    ) : workspaceAiOverview?.localRuntimeWorkers.length ? (
                                        <div className="space-y-4">
                                            <div className="flex flex-wrap gap-2">
                                                <Badge variant="secondary">{workspaceAiOverview.summary.onlineWorkerCount} 个在线</Badge>
                                                <Badge variant="secondary">{workspaceAiOverview.summary.busyWorkerCount} 个执行中</Badge>
                                                {workspaceAiOverview.summary.errorWorkerCount > 0 ? (
                                                    <Badge variant="destructive">{workspaceAiOverview.summary.errorWorkerCount} 个异常</Badge>
                                                ) : null}
                                                {workspaceAiOverview.summary.offlineWorkerCount > 0 ? (
                                                    <Badge variant="outline">{workspaceAiOverview.summary.offlineWorkerCount} 个离线</Badge>
                                                ) : null}
                                            </div>

                                            <div className="grid gap-3 xl:grid-cols-2">
                                                {workspaceAiOverview.localRuntimeWorkers.map((worker) => (
                                                    <div key={worker.workerId} className="rounded-2xl border border-border/50 bg-background px-4 py-4 shadow-sm">
                                                        <div className="flex items-start justify-between gap-4">
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <div className="text-sm font-medium text-foreground">
                                                                        {worker.employeeName ?? '未绑定智能成员'}
                                                                    </div>
                                                                    <Badge variant={getWorkerStatusVariant(worker)}>
                                                                        {describeWorkerStatus(worker)}
                                                                    </Badge>
                                                                    <Badge variant={getWorkerControlStateVariant(worker.controlState)}>
                                                                        {describeWorkerControlState(worker.controlState)}
                                                                    </Badge>
                                                                </div>
                                                                <div className="mt-1 text-xs text-muted-foreground">
                                                                    {describeWorkerToolName(worker.tool)} · {worker.hostLabel ?? worker.clientId}
                                                                </div>
                                                            </div>
                                                            <div className="shrink-0 text-xs text-muted-foreground">
                                                                心跳：{formatDateTime(worker.lastHeartbeatAt)}
                                                            </div>
                                                        </div>

                                                        <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                                                            <div>
                                                                <span className="text-foreground/80">接入方式：</span>
                                                                {describePickupSourceLabel(worker.pickupSource)}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">客户端：</span>
                                                                {worker.clientVersion}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">运行平台：</span>
                                                                {worker.os ?? '未上报'}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">最近启动：</span>
                                                                {formatDateTime(worker.lastStartedAt)}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">调度模式：</span>
                                                                {describeWorkerPolicyMode(worker.policyMode)}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">策略版本：</span>
                                                                r{worker.policyRevision}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">自动接单：</span>
                                                                {worker.autoPickupEnabled ? '开启' : '关闭'}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">并发限制：</span>
                                                                {worker.maxConcurrentRuns} / 仓库 {worker.maxConcurrentRunsPerRepository}
                                                            </div>
                                                            <div>
                                                                <span className="text-foreground/80">策略更新时间：</span>
                                                                {formatDateTime(worker.updatedAt)}
                                                            </div>
                                                            <div className="sm:col-span-2">
                                                                <span className="text-foreground/80">当前 Run：</span>
                                                                {worker.currentRunId && worker.currentAttemptId
                                                                    ? `${worker.currentRunId} / ${worker.currentAttemptId}`
                                                                    : '空闲中'}
                                                            </div>
                                                            <div className="sm:col-span-2">
                                                                <span className="text-foreground/80">控制说明：</span>
                                                                {describeWorkerControlNote(worker)}
                                                            </div>
                                                            <div className="sm:col-span-2">
                                                                <span className="text-foreground/80">状态摘要：</span>
                                                                {worker.summary ?? '暂无摘要'}
                                                            </div>
                                                        </div>

                                                        <div className="mt-4 flex flex-wrap gap-2">
                                                            {worker.controlState === 'RUNNING' ? (
                                                                <ConfirmPopover
                                                                    title="暂停此 Worker？"
                                                                    description="暂停后，本地 Worker 下次心跳会收到暂停指令，不再继续新的本地领取。"
                                                                    confirmText="确认暂停"
                                                                    variant="default"
                                                                    onConfirm={() => handlePauseWorker(worker.workerId)}
                                                                    disabled={isControllingWorkerAction(worker.workerId)}
                                                                >
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="sm"
                                                                        disabled={isControllingWorkerAction(worker.workerId)}
                                                                    >
                                                                        {isControllingWorkerAction(worker.workerId, 'pause') ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
                                                                    onClick={() => void handleResumeWorker(worker.workerId)}
                                                                    disabled={isControllingWorkerAction(worker.workerId)}
                                                                >
                                                                    {isControllingWorkerAction(worker.workerId, 'resume') ? (
                                                                        <>
                                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
                                                                    description="排空后，Worker 不再领取新任务，但会继续把当前任务执行完成并正常回传结果。"
                                                                    confirmText="确认排空"
                                                                    variant="default"
                                                                    onConfirm={() => handleDrainWorker(worker.workerId)}
                                                                    disabled={isControllingWorkerAction(worker.workerId)}
                                                                >
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="sm"
                                                                        disabled={isControllingWorkerAction(worker.workerId)}
                                                                    >
                                                                        {isControllingWorkerAction(worker.workerId, 'drain') ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
                                                ))}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                            还没有本地 Worker 上报心跳。生成访问令牌后，运行 Claude Code 或 Codex worker，列表里就会出现在线状态。
                                        </div>
                                    )}
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<TriangleAlert className="h-4 w-4 text-amber-600" />}
                                    title="平台边界"
                                    description="平台只保存任务、执行配置和执行结果，不会接管你本地使用的模型、账号或登录状态。"
                                />

                                <SettingsSectionRow
                                    icon={<KeyRound className="h-4 w-4 text-amber-600" />}
                                    title="访问令牌"
                                    description={`为团队 ${workspaceName} 生成一次性展示的访问令牌，用来让本地连接读取任务并回传结果。`}
                                    action={(
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => void loadTokens()}
                                            disabled={tokensLoading}
                                            className="w-full lg:w-auto"
                                        >
                                            {tokensLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                            刷新列表
                                        </Button>
                                    )}
                                >
                                    <div className="space-y-4">
                                        {tokensErrorDisplay ? (
                                            <SettingsErrorCallout
                                                error={tokensErrorDisplay}
                                                onRetry={() => void loadTokens()}
                                            />
                                        ) : null}

                                        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_160px_auto]">
                                            <div className="space-y-2">
                                                <Label htmlFor="local-token-label">令牌名称</Label>
                                                <Input
                                                    id="local-token-label"
                                                    placeholder="例如：我的 MacBook / 办公室电脑"
                                                    value={tokenLabel}
                                                    onChange={(event) => setTokenLabel(event.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label>有效期</Label>
                                                <Select value={tokenExpiryPreset} onValueChange={(value) => setTokenExpiryPreset(value as typeof tokenExpiryPreset)}>
                                                    <SelectTrigger>
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {TOKEN_EXPIRY_PRESETS.map((preset) => (
                                                            <SelectItem key={preset.value} value={preset.value}>
                                                                {preset.label}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="flex items-end">
                                                <Button onClick={handleIssueToken} disabled={issuingToken} className="w-full lg:w-auto">
                                                    {issuingToken ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                                                    生成令牌
                                                </Button>
                                            </div>
                                        </div>

                                        <p className="text-xs leading-5 text-muted-foreground">
                                            令牌生成后只会展示一次。关闭弹窗后不会再次显示，请立刻复制到你的本地连接工具中。
                                        </p>

                                        <div className="overflow-hidden rounded-lg border border-border/50 bg-background">
                                            <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
                                                <div>
                                                    <div className="text-sm font-medium text-foreground">已生成的访问令牌</div>
                                                    <div className="mt-1 text-xs text-muted-foreground">
                                                        你可以在这里查看使用情况，并在不需要时立即撤销。
                                                    </div>
                                                </div>
                                                <Badge variant="outline">{tokens.length} 个</Badge>
                                            </div>

                                            {tokensLoading ? (
                                                <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    加载访问令牌中...
                                                </div>
                                            ) : tokens.length === 0 ? (
                                                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                                                    还没有访问令牌，先生成一个用于本地接入。
                                                </div>
                                            ) : (
                                                <div className="divide-y divide-border/40">
                                                    {tokens.map((token) => (
                                                        <div key={token.tokenId} className="flex items-start justify-between gap-4 px-4 py-4">
                                                            <div className="min-w-0 flex-1 space-y-3">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <div className="text-sm font-medium text-foreground">
                                                                        {token.label?.trim() || '未命名令牌'}
                                                                    </div>
                                                                    <Badge variant={getTokenStatusVariant(token)}>
                                                                        {describeTokenStatus(token)}
                                                                    </Badge>
                                                                </div>

                                                                <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
                                                                    <div>
                                                                        <span className="text-foreground/80">创建时间：</span>
                                                                        {formatDateTime(token.createdAt)}
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-foreground/80">最近使用：</span>
                                                                        {formatDateTime(token.lastUsedAt)}
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-foreground/80">到期时间：</span>
                                                                        {formatDateTime(token.expiresAt)}
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-foreground/80">接入方式：</span>
                                                                        {describePickupSourceLabel(token.pickupSource)}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            <div className="shrink-0">
                                                                {token.status === 'REVOKED' ? (
                                                                    <span className="text-xs text-muted-foreground">已撤销</span>
                                                                ) : (
                                                                    <ConfirmPopover
                                                                        title="撤销此令牌？"
                                                                        description="撤销后，本地连接将无法继续使用该令牌读取任务。"
                                                                        onConfirm={() => handleRevokeToken(token.tokenId)}
                                                                        disabled={revokingTokenId === token.tokenId}
                                                                        variant="destructive"
                                                                    >
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            className="h-8 w-8"
                                                                            disabled={revokingTokenId === token.tokenId}
                                                                        >
                                                                            {revokingTokenId === token.tokenId ? (
                                                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                                            ) : (
                                                                                <Trash2 className="h-4 w-4" />
                                                                            )}
                                                                        </Button>
                                                                    </ConfirmPopover>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Clock3 className="h-4 w-4 text-sky-600" />}
                                    title="连接模板"
                                    description="下面的片段可以直接复制到本地仓库根目录终端。优先使用 Codex MCP 安装片段，它会注册稳定的全局 MCP；其余片段用于手动 worker 或直启 MCP。生成令牌后，把占位符替换成新令牌即可。"
                                >
                                    {connectionSnippets ? (
                                        <div className="grid gap-3 grid-cols-1">
                                            <CopyableSnippetCard
                                                title="通用环境变量"
                                                description="先导出当前团队的基础连接变量，后面的命令都依赖这些值。"
                                                snippet={connectionSnippets.commonEnv}
                                                copied={copiedSnippetKey === 'common-env'}
                                                onCopy={() => void handleCopySnippet('common-env', connectionSnippets.commonEnv)}
                                            />
                                            <CopyableSnippetCard
                                                title="Codex MCP 安装"
                                                description="在仓库根目录执行一次即可把 StartNoow 注册到 Codex。它会写入稳定的全局 MCP 启动命令，避免 stdio 握手被 npm 输出污染。"
                                                snippet={connectionSnippets.codexMcpInstall}
                                                copied={copiedSnippetKey === 'codex-mcp-install'}
                                                onCopy={() => void handleCopySnippet('codex-mcp-install', connectionSnippets.codexMcpInstall)}
                                            />
                                            <CopyableSnippetCard
                                                title="Claude Code Worker"
                                                description="直接轮询并执行分配给 Claude Code 的本地任务，适合当前手工 MCP 路线。"
                                                snippet={connectionSnippets.claudeCodeWorker}
                                                copied={copiedSnippetKey === 'claude-worker'}
                                                onCopy={() => void handleCopySnippet('claude-worker', connectionSnippets.claudeCodeWorker)}
                                            />
                                            <CopyableSnippetCard
                                                title="Claude Code MCP"
                                                description="直接启动通用 StartNoow MCP stdio server，供 Claude Code 或其他兼容 MCP 客户端接入。这里不再经过 npm run，避免握手输出被污染。"
                                                snippet={connectionSnippets.claudeCodeMcp}
                                                copied={copiedSnippetKey === 'claude-mcp'}
                                                onCopy={() => void handleCopySnippet('claude-mcp', connectionSnippets.claudeCodeMcp)}
                                            />
                                            <CopyableSnippetCard
                                                title="Codex Worker"
                                                description="直接轮询待领取任务并在本地执行，适合当前已接通的 Codex 手工 MCP 路线。"
                                                snippet={connectionSnippets.codexWorker}
                                                copied={copiedSnippetKey === 'codex-worker'}
                                                onCopy={() => void handleCopySnippet('codex-worker', connectionSnippets.codexWorker)}
                                            />
                                        </div>
                                    ) : (
                                        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                            选择团队后，这里会生成可直接复制的连接模板。
                                        </div>
                                    )}
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Clock3 className="h-4 w-4 text-sky-600" />}
                                    title="接入步骤"
                                    description="按下面的顺序完成一次本地接入，之后就可以在你的开发工具里处理 StartNoow 下发的任务。"
                                >
                                    <div className="space-y-3">
                                        {[
                                            '先为当前团队生成一个访问令牌。',
                                            '如果你用 Codex，优先复制“Codex MCP 安装”并在本地仓库根目录执行一次。',
                                            '如果你用 Claude Code 或需要手动调试，再复制对应的 worker 或 MCP 直启片段。',
                                            '使用这个连接读取待处理任务，开始执行后再把进度和结果回传回来。',
                                        ].map((step, index) => (
                                            <div key={step} className="flex items-start gap-3 py-1">
                                                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                                                    {index + 1}
                                                </div>
                                                <p className="text-sm leading-6 text-muted-foreground">
                                                    {step}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </SettingsSectionRow>
                            </div>
                        )}
                    </div>
                ) : null}

                {section === 'members' ? (
                    <div className="space-y-4">
                        {!workspaceId ? (
                            <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                当前未选中团队，无法查看智能成员配置。请先切换到个人或团队。
                            </div>
                        ) : (
                            <div className="space-y-0 divide-y divide-border/40">
                                <SettingsSectionRow
                                    icon={<Bot className="h-4 w-4 text-cyan-600" />}
                                    title="成员配置"
                                >
                                    <div className="space-y-4">
                                    {workspaceAiOverviewLoading ? (
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            加载智能成员配置中...
                                        </div>
                                    ) : workspaceAiOverviewErrorDisplay ? (
                                        <SettingsErrorCallout
                                            error={workspaceAiOverviewErrorDisplay}
                                            onRetry={() => router.refresh()}
                                        />
                                    ) : workspaceAiOverview ? (
                                        <div className="space-y-4">
                                            <div className="flex flex-wrap gap-2">
                                                <Badge variant="outline" className={getMetricBadgeClassName()}>{workspaceAiOverview.summary.activeEmployeeCount} 名智能成员</Badge>
                                                {workspaceAiOverview.summary.inactiveEmployeeCount > 0 ? (
                                                    <Badge variant="outline" className={getMetricBadgeClassName()}>{workspaceAiOverview.summary.inactiveEmployeeCount} 名成员已停用</Badge>
                                                ) : null}
                                                <Badge variant="outline" className={getMetricBadgeClassName()}>{workspaceAiOverview.summary.activeRuntimeProfileCount} 套执行方式</Badge>
                                                {workspaceAiOverview.summary.employeesWithoutDefaultProfileCount > 0 ? (
                                                    <Badge variant="outline" className={getMetricBadgeClassName()}>研发工程师待设置执行方式</Badge>
                                                ) : null}
                                            </div>

                                            {workspaceAiOverview.aiEmployees.length === 0 ? (
                                                <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                                    <p>当前团队还没有任何智能成员。</p>
                                                    <p className="mt-2">
                                                        系统会自动初始化 AI项目经理和 AI研发工程师；如果你有自定义角色，也可以直接点击“新增智能成员”。
                                                    </p>
                                                </div>
                                            ) : (
                                                <div className="grid gap-3">
                                                    {[...workspaceAiOverview.aiEmployees]
                                                        .sort((left, right) => (
                                                            getAiEmployeeDisplayOrder(left) - getAiEmployeeDisplayOrder(right)
                                                            || left.name.localeCompare(right.name, 'zh-CN')
                                                        ))
                                                        .map((employee) => (
                                                        <div
                                                            key={employee.id}
                                                            className={cn(
                                                                'rounded-2xl border border-border/60 px-4 py-4 dark:border-border/70',
                                                                employee.status === 'ACTIVE' ? '' : 'border-border/40 opacity-75 dark:border-border/50'
                                                            )}
                                                        >
                                                            <div className="space-y-4">
                                                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                                                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                                                                        <div className="text-sm font-medium text-foreground">{employee.name}</div>
                                                                        <div className="text-xs text-muted-foreground">
                                                                            {getAiEmployeeDisplayRoleTitle(employee)}
                                                                        </div>
                                                                        <span className="h-3 w-px bg-border/70" aria-hidden="true" />
                                                                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                                                            {employee.status === 'ACTIVE' ? '启用中' : '已停用'}
                                                                            <span
                                                                                className={cn(
                                                                                    'h-1.5 w-1.5 rounded-full',
                                                                                    employee.status === 'ACTIVE'
                                                                                        ? 'bg-emerald-500'
                                                                                        : 'bg-muted-foreground/45'
                                                                                )}
                                                                                aria-hidden="true"
                                                                            />
                                                                        </span>
                                                                    </div>

                                                                    <div className="flex shrink-0 flex-wrap gap-2">
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            size="sm"
                                                                            className={getEmployeeActionButtonClassName()}
                                                                            onClick={() => handleEditEmployee(employee)}
                                                                            disabled={updatingEmployeeStatusId === employee.id}
                                                                        >
                                                                            编辑资料
                                                                        </Button>
                                                                        {employee.status === 'ACTIVE' ? (
                                                                            <ConfirmPopover
                                                                                title="停用智能成员"
                                                                                description="停用后，该成员不会再用于新任务分配或自动执行。若仍有未完成任务，系统会阻止停用。"
                                                                                confirmText="确认停用"
                                                                                onConfirm={() => handleUpdateEmployeeStatus(employee.id, 'INACTIVE')}
                                                                                disabled={updatingEmployeeStatusId === employee.id}
                                                                            >
                                                                                <Button
                                                                                    type="button"
                                                                                    variant="outline"
                                                                                    size="sm"
                                                                                    className={getEmployeeActionButtonClassName()}
                                                                                    disabled={updatingEmployeeStatusId === employee.id}
                                                                                >
                                                                                    {updatingEmployeeStatusId === employee.id ? (
                                                                                        <>
                                                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                            处理中...
                                                                                        </>
                                                                                    ) : (
                                                                                        '停用成员'
                                                                                    )}
                                                                                </Button>
                                                                            </ConfirmPopover>
                                                                        ) : (
                                                                            <Button
                                                                                type="button"
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className={getEmployeeActionButtonClassName()}
                                                                                onClick={() => void handleUpdateEmployeeStatus(employee.id, 'ACTIVE')}
                                                                                disabled={updatingEmployeeStatusId === employee.id}
                                                                            >
                                                                                {updatingEmployeeStatusId === employee.id ? (
                                                                                    <>
                                                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                        启用中...
                                                                                    </>
                                                                                ) : (
                                                                                    '重新启用'
                                                                                )}
                                                                            </Button>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                    <div className="flex flex-wrap gap-2">
                                                                        {employee.isCore ? (
                                                                        <Badge variant="outline" className={getEmployeeBadgeClassName()}>系统默认</Badge>
                                                                    ) : null}
                                                                    {employee.isDefaultRdEngineer ? (
                                                                        <Badge variant="outline" className={getEmployeeBadgeClassName()}>
                                                                            {employee.defaultRuntimeProfileName ? '已设置执行方式' : '待设置执行方式'}
                                                                        </Badge>
                                                                    ) : null}
                                                                </div>

                                                                <div className="space-y-2 text-xs leading-5 text-muted-foreground">
                                                                    {employee.isDefaultRdEngineer ? (
                                                                        <div>
                                                                            <span className="text-foreground/80">默认运行方式：</span>
                                                                            {employee.defaultRuntimeProfileName ?? '自动选择'}
                                                                        </div>
                                                                    ) : null}
                                                                    <div className="w-full rounded-xl border border-amber-200/70 bg-amber-50/80 px-3 py-2 text-left text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-50">
                                                                        <div className="flex items-center justify-between gap-3">
                                                                            <div className="flex min-w-0 items-center gap-2">
                                                                                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                                                                                    <Crown className="h-4 w-4" />
                                                                                </span>
                                                                                <span className="text-[11px] font-medium uppercase tracking-wide text-amber-700/90 dark:text-amber-200/90">席位数</span>
                                                                                <span className="text-sm font-semibold text-amber-950 dark:text-amber-50">
                                                                                    {employee.maxConcurrency}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-foreground/80">最近更新：</span>
                                                                        {formatDateTime(employee.updatedAt)}
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-foreground/80">说明：</span>
                                                                        {employee.description ?? '未设置'}
                                                                    </div>
                                                                </div>
                                                                {employee.isDefaultRdEngineer ? (
                                                                    <div className="h-px bg-border/50 dark:bg-border/60" />
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ) : null}
                                    </div>
                                </SettingsSectionRow>

                                <SettingsSectionRow
                                    icon={<Clock3 className="h-4 w-4 text-sky-600" />}
                                    title="工作概况"
                                    description="设置页只保留智能成员工作摘要；完整过程、阻塞和成果请到 AI 执行页查看。"
                                    action={(
                                        <Button variant="outline" size="sm" onClick={openWorkspaceAiExecution} className="w-full lg:w-auto">
                                            打开 AI 执行页
                                        </Button>
                                    )}
                                >
                                    {workspaceExecutionOverviewLoading ? (
                                        <div className="flex items-center text-sm text-muted-foreground">
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            加载智能成员工作概况中...
                                        </div>
                                    ) : workspaceExecutionOverviewErrorDisplay ? (
                                        <SettingsErrorCallout
                                            error={workspaceExecutionOverviewErrorDisplay}
                                            onRetry={() => router.refresh()}
                                        />
                                    ) : workspaceExecutionSummary.trackedTaskCount === 0 ? (
                                        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                                            还没有可以展示的智能成员工作概况。给智能成员分配任务后，这里会在设置页显示轻量摘要，完整工作过程会进入 AI 执行页。
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            <div className="rounded-2xl border border-border/60 bg-muted/20 px-4 py-4 text-sm leading-6 text-muted-foreground">
                                                智能成员的配置、权限和令牌在设置页维护；任务处理进度、阻塞和结果统一在 AI 执行页监控。
                                            </div>
                                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                                <SummaryMetricCard label="已跟踪 AI任务" value={workspaceExecutionSummary.trackedTaskCount} />
                                                <SummaryMetricCard label="进行中" value={workspaceExecutionSummary.activeCount} />
                                                <SummaryMetricCard label="待领取" value={workspaceExecutionSummary.waitingPickupCount} />
                                                <SummaryMetricCard label="阻塞" value={workspaceExecutionSummary.blockedCount} />
                                                <SummaryMetricCard label="今日完成" value={workspaceExecutionSummary.completedTodayCount} />
                                                <SummaryMetricCard label="当前有工作的智能成员" value={workspaceExecutionSummary.activeEmployeeCount} />
                                            </div>

                                            <div className="flex flex-wrap gap-2">
                                                <Badge variant="secondary">{workspaceExecutionOverview?.employeeStats.length ?? 0} 名智能成员已纳入监控</Badge>
                                                {workspaceExecutionSummary.blockedEmployeeCount > 0 ? (
                                                    <Badge variant="outline">{workspaceExecutionSummary.blockedEmployeeCount} 名智能成员存在阻塞</Badge>
                                                ) : null}
                                            </div>

                                            {workspaceExecutionOverview?.employeeStats.length ? (
                                                <div className="grid gap-3 xl:grid-cols-2">
                                                    {workspaceExecutionOverview.employeeStats.map((stat) => (
                                                        <div key={stat.employeeId} className="rounded-2xl border border-border/50 bg-background px-4 py-4 shadow-sm">
                                                            <div className="flex items-start justify-between gap-4">
                                                                <div className="text-sm font-medium text-foreground">{stat.employeeName}</div>
                                                                <Badge variant={stat.blockedCount > 0 ? 'outline' : 'secondary'}>
                                                                    {stat.blockedCount > 0 ? '存在阻塞' : '运行正常'}
                                                                </Badge>
                                                            </div>
                                                            <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                                                                <div>
                                                                    <span className="text-foreground/80">进行中：</span>
                                                                    {stat.activeCount}
                                                                </div>
                                                                <div>
                                                                    <span className="text-foreground/80">待领取：</span>
                                                                    {stat.waitingPickupCount}
                                                                </div>
                                                                <div>
                                                                    <span className="text-foreground/80">阻塞：</span>
                                                                    {stat.blockedCount}
                                                                </div>
                                                                <div>
                                                                    <span className="text-foreground/80">今日完成：</span>
                                                                    {stat.completedTodayCount}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </div>
                                    )}
                                </SettingsSectionRow>
                            </div>
                        )}
                    </div>
                ) : null}

                {section === 'skills' ? (
                    <AISkillSettingsPanel
                        workspaceId={workspaceId}
                        workspaceName={workspaceName}
                        employees={workspaceAiOverview?.aiEmployees ?? []}
                        employeesLoading={workspaceAiOverviewLoading}
                        employeesError={workspaceAiOverviewError}
                        onRetryEmployees={() => void loadWorkspaceAiOverview()}
                    />
                ) : null}
            </div>

            <Dialog open={employeeEditorOpen} onOpenChange={handleEmployeeEditorOpenChange}>
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>{editingEmployee ? '编辑智能成员' : '新增智能成员'}</DialogTitle>
                        <DialogDescription>
                            维护团队里的智能成员资料、角色定位与席位数。研发工程师的本地执行方式会在成员列表中单独设置。
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 py-1">
                        <div className="grid gap-2">
                            <Label htmlFor="ai-employee-name">成员名称</Label>
                            <Input
                                id="ai-employee-name"
                                value={employeeForm.name}
                                onChange={(event) => handleEmployeeFormChange('name', event.target.value)}
                                placeholder="例如：沈砚之"
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="ai-employee-role-title">角色名称</Label>
                            <Input
                                id="ai-employee-role-title"
                                value={employeeForm.roleTitle}
                                onChange={(event) => handleEmployeeFormChange('roleTitle', event.target.value)}
                                placeholder="例如：AI研发工程师"
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="ai-employee-description">角色说明</Label>
                            <Textarea
                                id="ai-employee-description"
                                value={employeeForm.description}
                                onChange={(event) => handleEmployeeFormChange('description', event.target.value)}
                                placeholder="说明这个智能成员主要负责什么、适合处理哪些任务。"
                                rows={4}
                            />
                        </div>

                        <div className="grid gap-2 md:max-w-[320px]">
                            <Label htmlFor="ai-employee-max-concurrency" className="flex items-center gap-2">
                                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                                    <Crown className="h-4 w-4" />
                                </span>
                                <span>席位数</span>
                                <Badge variant="outline" className="border-amber-300/70 bg-amber-50 text-[10px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                    已购买
                                </Badge>
                            </Label>
                            <div className="rounded-xl border border-amber-200/70 bg-amber-50/80 px-3 py-3 shadow-sm dark:border-amber-500/30 dark:bg-amber-500/10">
                                <Input
                                    id="ai-employee-max-concurrency"
                                    value={employeeForm.maxConcurrency}
                                    readOnly
                                    disabled
                                    className="border-amber-200/70 bg-background/90 text-foreground shadow-none dark:border-amber-500/30"
                                />
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleEmployeeEditorOpenChange(false)}
                            disabled={savingEmployee}
                        >
                            取消
                        </Button>
                        <Button type="button" onClick={() => void handleSubmitEmployee()} disabled={savingEmployee}>
                            {savingEmployee ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    保存中...
                                </>
                            ) : (
                                editingEmployee ? '保存修改' : '创建成员'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(issuedToken)} onOpenChange={(open) => !open && setIssuedToken(null)}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>本地访问令牌已生成</DialogTitle>
                        <DialogDescription>
                            该令牌只会展示这一次。关闭后不会再次返回明文，请立即复制并保存到你的本地 MCP 环境。
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4">
                        <div className="rounded-lg border border-amber-300/50 bg-amber-500/10 px-3 py-3 text-sm text-amber-700 dark:text-amber-300">
                            令牌一旦泄露即可用于访问当前团队的本地执行接口。若怀疑泄露，请立刻在上方列表中撤销。
                        </div>

                        <div className="space-y-2">
                            <Label>访问令牌</Label>
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <Input
                                    value={issuedToken?.token ?? ''}
                                    readOnly
                                    className="min-w-0 flex-1 font-mono text-xs break-all"
                                />
                                <Button variant="outline" onClick={handleCopyIssuedToken} className="shrink-0">
                                    {copiedIssuedToken ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                                    {copiedIssuedToken ? '已复制' : '复制'}
                                </Button>
                            </div>
                        </div>

                        {issuedTokenSnippets ? (
                            <div className="grid gap-3">
                                <CopyableSnippetCard
                                    title="一次性环境变量片段"
                                    description="这段环境变量已包含刚刚生成的明文令牌。关闭弹窗后，平台不会再次展示这个 token。"
                                    snippet={issuedTokenSnippets.commonEnv}
                                    copied={copiedSnippetKey === 'issued-token-env'}
                                    onCopy={() => void handleCopySnippet('issued-token-env', issuedTokenSnippets.commonEnv)}
                                />
                                <CopyableSnippetCard
                                    title="Codex 一次性安装片段"
                                    description="如果你使用 Codex，优先复制这段并在本地仓库根目录执行。它已内嵌当前明文令牌，可直接完成 MCP 注册。"
                                    snippet={issuedTokenSnippets.codexMcpInstall}
                                    copied={copiedSnippetKey === 'issued-token-codex-install'}
                                    onCopy={() => void handleCopySnippet('issued-token-codex-install', issuedTokenSnippets.codexMcpInstall)}
                                />
                            </div>
                        ) : null}

                        <div className="grid gap-3 md:grid-cols-2 text-sm">
                            <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-3">
                                <div className="text-muted-foreground">团队</div>
                                <div className="mt-1 font-medium">{workspaceName}</div>
                            </div>
                            <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-3">
                                <div className="text-muted-foreground">过期时间</div>
                                <div className="mt-1 font-medium">{formatDateTime(issuedToken?.expiresAt)}</div>
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button onClick={() => setIssuedToken(null)}>我已保存</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
