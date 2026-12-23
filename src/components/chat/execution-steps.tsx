'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    Loader2,
    FileText,
    Search,
    PenLine,
    CircleDollarSign,
    CheckCircle2,
    Sparkles,
    Brain,
    Trash2,
    ListTodo,
    Image as ImageIcon,
    Download,
    Plus,
    X,
    ChevronDown,
    ChevronRight,
    CornerDownRight,
    FolderX,
    Globe,
    Milestone,
    Calendar,
    Users,
    FileEdit,
    Lightbulb,
    Layout,
    FolderKanban,
    Settings2,
    Info,
    SquareCheckBig,
    Undo2,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { emitManipulateDocument } from '@/lib/events'
import { AiEngineeringProposalCard } from './ai-engineering-proposal-card'
import { TaskCreatedCard } from './task-created-card'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { InlineRiskReport } from './skill-cards/inline-risk-report'
import { useUIStore } from '@/stores/ui-store'
import type { NextStepSuggestion } from '@/lib/ai/tools/types'
import {
    aggregateTaskScheduleDisplayTools,
    coercePositiveInteger,
    getTaskMutationSummary,
    TaskMutationCounts,
} from './task-mutation-summary'

// 工具调用类型 (复用 existing types)
interface ToolInvocation {
    toolCallId?: string
    toolName: string
    args: Record<string, any>
    result?: any
    state: 'pending' | 'result' | 'error'
}

type BlueprintTaskPreview = {
    tasks?: unknown[]
}

const BLUEPRINT_OPEN_MIN_PENDING_MS = 900

function isBlueprintOpenToolName(toolName: string): boolean {
    return toolName === 'openBlueprint' || toolName === 'enterPlanningMode'
}

function getToolRenderKey(tool: ToolInvocation, index: number): string {
    return tool.toolCallId || `${index}-${tool.toolName}-${JSON.stringify(tool.args ?? {})}`
}

// 搜索步骤显示组件
function SearchStepDisplay({ status, resultCount }: { status: 'pending' | 'result' | 'error', resultCount?: number }) {
    if (status === 'pending') {
        return (
            <span className="inline-flex items-center gap-2 text-xs text-blue-500 animate-pulse">
                <span>Searching web...</span>
            </span>
        )
    }

    if (status === 'result') {
        return (
            <span className="inline-flex items-center gap-2 text-xs text-green-600">
                <span>Searched</span>
                {resultCount !== undefined && (
                    <span className="px-1.5 py-0.5 bg-green-100 dark:bg-green-900/30 rounded-full text-[10px] font-medium">
                        {resultCount} results
                    </span>
                )}
            </span>
        )
    }

    return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function getSearchResultCount(result: unknown): number | undefined {
    if (!isRecord(result)) return undefined

    const data = isRecord(result.data) ? result.data : null
    const totalResults = data?.totalResults
    if (typeof totalResults === 'number') return totalResults

    const dataResults = data?.results
    if (Array.isArray(dataResults)) return dataResults.length

    const directResults = result.results
    if (Array.isArray(directResults)) return directResults.length

    return undefined
}

interface ExecutionStepsProps {
    tools: ToolInvocation[]
    className?: string
    onConfirmAction?: (action: string, toolCallId?: string) => void
    onCancelAction?: (toolCallId?: string) => void
    /** 点击下一步建议时的回调，传入建议的 prompt */
    onNextStepClick?: (prompt: string) => void
}

// 动词映射配置
interface VerbConfig {
    pending: string
    result: string
    icon: React.ElementType
    colorClass: string
    showBlockChanges?: boolean  // 是否显示文档块增删数量
}

const TOOL_VERBS: Record<string, VerbConfig> = {
    // Reading
    readDocumentContent: { pending: 'Reading', result: 'Read', icon: FileText, colorClass: 'text-blue-500' },
    listProjects: { pending: 'Fetching', result: 'Fetched', icon: FileText, colorClass: 'text-blue-500' },
    listTasks: { pending: 'Fetching', result: 'Fetched', icon: ListTodo, colorClass: 'text-blue-500' },
    getProject: { pending: 'Fetching', result: 'Fetched', icon: FileText, colorClass: 'text-blue-500' },
    getUserPreferences: { pending: 'Reading', result: 'Read', icon: Brain, colorClass: 'text-purple-500' },

    // Changing - 显示块增删数量
    manipulateDocument: { pending: 'Editing', result: 'Edited', icon: PenLine, colorClass: 'text-amber-500', showBlockChanges: true },
    updateDocumentContent: { pending: 'Editing', result: 'Edited', icon: PenLine, colorClass: 'text-amber-500', showBlockChanges: true },
    patchDocument: { pending: 'Patching', result: 'Edited', icon: PenLine, colorClass: 'text-amber-500', showBlockChanges: true },
    updateProjectDraft: { pending: 'Updating', result: 'Updated', icon: PenLine, colorClass: 'text-amber-500' },
    updateTask: { pending: 'Updating', result: 'Updated', icon: PenLine, colorClass: 'text-amber-500' },
    updateTaskSchedule: { pending: 'Updating', result: 'Updated', icon: Calendar, colorClass: 'text-amber-500' },
    previewTaskScheduleShift: { pending: 'Previewing', result: 'Previewed', icon: Calendar, colorClass: 'text-blue-500' },
    applyTaskScheduleShift: { pending: 'Updating', result: 'Updated', icon: Calendar, colorClass: 'text-amber-500' },
    batchManageTasks: { pending: 'Managing', result: 'Managed', icon: ListTodo, colorClass: 'text-amber-500' },
    rememberUserFact: { pending: 'Memorizing', result: 'Memorized', icon: Brain, colorClass: 'text-purple-500' },

    // Creating
    createProject: { pending: 'Creating', result: 'Created', icon: Plus, colorClass: 'text-green-500' },
    previewAiEngineeringTaskProposal: { pending: 'Preparing', result: 'Prepared', icon: Lightbulb, colorClass: 'text-amber-500' },
    confirmAiEngineeringTaskProposal: { pending: 'Confirming', result: 'Created', icon: CheckCircle2, colorClass: 'text-green-500' },
    createTask: { pending: 'Creating', result: 'Created', icon: CheckCircle2, colorClass: 'text-green-500' },
    createTransaction: { pending: 'Creating', result: 'Created', icon: CircleDollarSign, colorClass: 'text-green-500' },
    createDocument: { pending: 'Creating', result: 'Created', icon: FileText, colorClass: 'text-green-500' },
    generateImage: { pending: 'Generating', result: 'Generated', icon: Sparkles, colorClass: 'text-pink-500' },

    // Deleting
    deleteTask: { pending: 'Deleting', result: 'Deleted', icon: Trash2, colorClass: 'text-red-500' },
    deleteProject: { pending: 'Deleting', result: 'Deleted', icon: FolderX, colorClass: 'text-red-500' },

    // Navigation
    navigateToPage: { pending: 'Navigating to', result: 'Navigated to', icon: CornerDownRight, colorClass: 'text-zinc-500' },
    navigateToProjectCreation: { pending: 'Navigating to', result: 'Navigated to', icon: CornerDownRight, colorClass: 'text-zinc-500' },

    // Searching
    searchDocuments: { pending: 'Searching', result: 'Searched', icon: Search, colorClass: 'text-blue-400' },
    webSearch: { pending: 'Searching Web', result: 'Searched Web', icon: Globe, colorClass: 'text-blue-500' },
    listUndoableOperations: { pending: 'Listing undoable', result: 'Listed undoable', icon: ListTodo, colorClass: 'text-indigo-500' },
    previewUndoOperation: { pending: 'Previewing undo', result: 'Previewed undo', icon: Undo2, colorClass: 'text-indigo-500' },
    undoLastOperation: { pending: 'Undoing', result: 'Undid', icon: Undo2, colorClass: 'text-indigo-500' },

    // Project Manager / Blueprint
    openBlueprint: { pending: '打开规划工作台', result: '规划工作台已打开', icon: Layout, colorClass: 'text-indigo-500' },
    closeBlueprint: { pending: '更新规划状态', result: '规划状态已更新', icon: Layout, colorClass: 'text-zinc-500' },
    addBlueprintPhase: { pending: 'Adding phase', result: 'Added phase', icon: Milestone, colorClass: 'text-green-500' },
    updateBlueprintPhase: { pending: 'Updating phase', result: 'Updated phase', icon: Milestone, colorClass: 'text-amber-500' },
    addBlueprintTask: { pending: 'Adding task', result: 'Added task', icon: CheckCircle2, colorClass: 'text-green-500' },
    // Backward-compatible blueprint tool names
    generateProjectPlan: { pending: 'Generating blueprint', result: 'Generated blueprint', icon: FolderKanban, colorClass: 'text-indigo-500' },
    updateBlueprintStructure: { pending: 'Updating structure', result: 'Updated structure', icon: FolderKanban, colorClass: 'text-indigo-500' },
    enterPlanningMode: { pending: '进入规划工作台', result: '规划工作台已打开', icon: Layout, colorClass: 'text-indigo-500' },

    // Project Management - 项目管理工具
    updateProject: { pending: 'Updating project', result: 'Updated project', icon: FolderKanban, colorClass: 'text-amber-500' },
    applyProjectBlueprint: { pending: '应用规划', result: '规划已应用', icon: FolderKanban, colorClass: 'text-indigo-500' },
    getProjectDetail: { pending: 'Fetching project', result: 'Fetched project', icon: FolderKanban, colorClass: 'text-blue-500' },
    queryProjects: { pending: 'Querying projects', result: 'Queried projects', icon: FolderKanban, colorClass: 'text-blue-500' },
    manageProjectPhases: { pending: 'Managing phases', result: 'Managed phases', icon: Milestone, colorClass: 'text-indigo-500' },
    manageProjectUpdates: { pending: 'Managing updates', result: 'Managed updates', icon: FileEdit, colorClass: 'text-amber-500' },

    // Client Management - 客户管理工具
    createClient: { pending: 'Creating client', result: 'Created client', icon: Users, colorClass: 'text-green-500' },
    updateClient: { pending: 'Updating client', result: 'Updated client', icon: Users, colorClass: 'text-amber-500' },
    deleteClient: { pending: 'Deleting client', result: 'Deleted client', icon: Users, colorClass: 'text-amber-500' },
    listClients: { pending: 'Fetching clients', result: 'Fetched clients', icon: Users, colorClass: 'text-blue-500' },

    // Artifact - 报告展示
    openArtifact: { pending: 'Opening artifact', result: 'Open Artifact', icon: FileText, colorClass: 'text-purple-500' },
}

// 获取主要对象名称 (文件名, 任务名等)
function getTargetName(toolName: string, args: Record<string, any>, result?: any): string {
    if (!args) return ''

    // 优先使用结果中的确切名称 (如果有)
    if (result?.title) return result.title
    if (result?.name) return result.name

    switch (toolName) {
        case 'readDocumentContent':
            // 优先使用执行结果中的文档标题
            return result?.data?.title || args.docTitle || 'document'
        case 'manipulateDocument':
        case 'updateDocumentContent':
        case 'patchDocument':
            return (args.docTitle || 'document').split('/').pop() || 'document'
        case 'createTask':
        case 'previewAiEngineeringTaskProposal':
        case 'confirmAiEngineeringTaskProposal':
        case 'updateTask':
        case 'deleteTask':
            return args.title || args.taskTitle || 'task'
        case 'updateTaskSchedule':
            return 'task schedule'
        case 'previewTaskScheduleShift':
        case 'applyTaskScheduleShift': {
            const count = coercePositiveInteger(result?.data?.changeCount) ?? coercePositiveInteger(args.changes?.length)
            return count ? `${count} task schedules` : 'task schedules'
        }
        case 'batchManageTasks':
            return 'tasks'
        case 'deleteProject':
            return result?.deletedProject?.name || args.projectName || 'project'
        case 'createDocument':
            return args.title || 'document'
        case 'createTransaction':
            return args.description || 'transaction'
        case 'searchDocuments':
            return `"${args.query}"`
        case 'webSearch':
            return `"${args.query}"`
        case 'generateImage':
            return args.prompt ? (args.prompt.length > 20 ? args.prompt.slice(0, 20) + '...' : args.prompt) : 'image'
        case 'navigateToPage':
            return args.path || 'page'
        // Blueprint tools
        case 'openBlueprint':
        case 'enterPlanningMode':
            return args.projectName || ''
        case 'updateBlueprintStructure':
        case 'generateProjectPlan': {
            const phases = Array.isArray(args.phases)
                ? args.phases as BlueprintTaskPreview[]
                : []
            const phaseCount = phases.length
            const taskCount = phases.reduce((sum, phase) => sum + (phase.tasks?.length || 0), 0)
            return phaseCount > 0 ? `${phaseCount} phases, ${taskCount} tasks` : ''
        }
        case 'addBlueprintPhase':
            return args.phase?.title || args.title || ''
        case 'updateBlueprintPhase':
            return `phase ${(args.phaseIndex ?? 0) + 1}`
        case 'addBlueprintTask':
            return args.task?.title || args.title || ''
        // Project Management tools
        case 'applyProjectBlueprint': {
            const stats = result?.data?.stats || result?.data?.blueprintSummary || {}
            const phaseCount = stats.phasesCreated ?? stats.phaseCount
            const taskCount = stats.tasksCreated ?? stats.taskCount
            if (typeof phaseCount === 'number' || typeof taskCount === 'number') {
                return `${phaseCount || 0} phases, ${taskCount || 0} tasks`
            }
            const phases = args.blueprint?.phases || []
            const fallbackTaskCount = phases.reduce((sum: number, p: any) => sum + (p.tasks?.length || 0), 0)
            return phases.length > 0 ? `${phases.length} phases, ${fallbackTaskCount} tasks` : args.blueprint?.name || ''
        }
        case 'updateProject':
        case 'getProjectDetail':
            return result?.project?.name || args.projectName || ''
        case 'queryProjects':
            return args.search ? `"${args.search}"` : ''
        case 'manageProjectPhases': {
            // 从 operations 数组中获取操作信息
            const ops = args.operations || []
            if (ops.length === 0) return ''
            if (ops.length === 1) {
                const op = ops[0]
                if (op.action === 'create') return op.name || ''
                if (op.action === 'update') return op.name || ''
                if (op.action === 'delete') return op.phaseId || ''
                if (op.action === 'delete_all') return 'all milestones'
            }
            return `${ops.length} operations`
        }
        case 'manageProjectUpdates': {
            const op = args.operation || {}
            if (op.action === 'publish') return 'update'
            if (op.action === 'delete') return 'update'
            if (op.action === 'comment') return 'comment'
            if (op.action === 'delete_comment') return 'comment'
            return ''
        }
        // Client Management tools
        case 'createClient':
        case 'updateClient':
            return result?.client?.name || args.name || ''
        case 'deleteClient':
            return result?.deletedClient?.name || args.clientName || ''
        case 'listClients':
            return ''
        case 'listUndoableOperations': {
            const count = toolResultCount(result)
            return count > 0 ? `${count} operations` : 'operations'
        }
        case 'undoLastOperation':
            return result?.data?.undoneOperationId || args.operationId || 'last operation'
        case 'previewUndoOperation':
            return result?.data?.operation?.operationId || args.operationId || `#${args.rank || 1}`
        default:
            return ''
    }
}

function toolResultCount(result?: any): number {
    const operations = result?.data?.operations
    return Array.isArray(operations) ? operations.length : 0
}

function formatUndoableToolName(toolName: string): string {
    const map: Record<string, string> = {
        confirmAiEngineeringTaskProposal: '确认 AI 研发提案',
        createTask: '新建任务',
        updateTask: '更新任务',
        deleteTask: '删除任务',
        batchManageTasks: '批量任务操作',
        createProject: '新建项目',
        updateProject: '更新项目',
        deleteProject: '删除项目',
        applyProjectBlueprint: '应用规划',
        manageProjectPhases: '管理阶段',
        createDocument: '新建文档',
        deleteDocument: '删除文档',
    }
    return map[toolName] || toolName
}

// NextSteps 图标映射
const NEXT_STEP_ICONS: Record<string, React.ElementType> = {
    milestone: Milestone,
    task: SquareCheckBig,
    plan: Lightbulb,
    member: Users,
    document: FileEdit,
    calendar: Calendar,
    info: Info,
}

function getNavigationHintTitle(toolName: string) {
    if (toolName === 'createProject') {
        return '下一步建议'
    }

    if (toolName === 'applyProjectBlueprint') {
        return '规划已应用'
    }

    return '操作提示'
}

export function ExecutionSteps({ tools, className, onConfirmAction, onCancelAction, onNextStepClick }: ExecutionStepsProps) {
    const router = useRouter()
    const getCurrentWorkspaceId = useUIStore((state) => state.getCurrentWorkspaceId)
    const [blueprintOpenFirstSeen, setBlueprintOpenFirstSeen] = React.useState<Record<string, number>>({})
    const [blueprintOpenRenderTime, setBlueprintOpenRenderTime] = React.useState(0)

    // 监听删除项目成功后触发刷新
    React.useEffect(() => {
        const deleteProjectTool = tools.find(
            t => t.toolName === 'deleteProject' && t.state === 'result' && t.result?.success && t.result?.deletedProject
        )
        if (deleteProjectTool) {
            console.log('[ExecutionSteps] Project deleted, triggering refresh:', deleteProjectTool.result.deletedProject.name)
            // 触发资源管理器刷新（更新侧边栏项目列表）
            window.dispatchEvent(new CustomEvent('explorer-refresh'))
            // 触发任务列表刷新（更新主视图）
            window.dispatchEvent(new CustomEvent('ai-refresh-tasks'))
            // 触发项目列表刷新（更新项目列表视图）
            window.dispatchEvent(new CustomEvent('ai-refresh-project'))
        }
    }, [tools])

    const displayTools = React.useMemo(
        () => aggregateTaskScheduleDisplayTools<ToolInvocation>(tools || []),
        [tools]
    )

    React.useEffect(() => {
        const timers: number[] = []
        const now = Date.now()
        let sawBlueprintOpenTool = false
        let firstSeenChanged = false
        const nextFirstSeen = { ...blueprintOpenFirstSeen }

        displayTools.forEach((tool, index) => {
            if (!isBlueprintOpenToolName(tool.toolName)) {
                return
            }

            sawBlueprintOpenTool = true
            const key = getToolRenderKey(tool, index)
            const firstSeen = nextFirstSeen[key] ?? now
            if (!nextFirstSeen[key]) {
                nextFirstSeen[key] = firstSeen
                firstSeenChanged = true
            }

            if (tool.state !== 'pending') {
                const remaining = BLUEPRINT_OPEN_MIN_PENDING_MS - (now - firstSeen)
                if (remaining > 0) {
                    timers.push(window.setTimeout(() => {
                        setBlueprintOpenRenderTime(Date.now())
                    }, remaining))
                }
            }
        })

        if (sawBlueprintOpenTool) {
            setBlueprintOpenRenderTime(now)
        }

        if (firstSeenChanged) {
            setBlueprintOpenFirstSeen(nextFirstSeen)
        }

        return () => {
            timers.forEach((timer) => window.clearTimeout(timer))
        }
    }, [blueprintOpenFirstSeen, displayTools])

    if (!tools || tools.length === 0) return null

    return (
        <div className={cn("flex flex-col gap-2 my-2 font-mono", className)}>
            {displayTools.map((tool, index) => {
                // 智能生成工具显示名称：将 camelCase 转换为空格分隔的可读格式
                const formatToolName = (name: string): string => {
                    // 将 camelCase 转换为 space-separated
                    return name
                        .replace(/([A-Z])/g, ' $1')
                        .replace(/^./, (str) => str.toUpperCase())
                        .trim()
                }

                const config = TOOL_VERBS[tool.toolName] || {
                    pending: 'Running',
                    result: 'Ran',
                    icon: Sparkles,
                    colorClass: 'text-zinc-500'
                }

                const firstSeenAt = blueprintOpenFirstSeen[getToolRenderKey(tool, index)]
                const shouldHoldBlueprintPending = Boolean(
                    isBlueprintOpenToolName(tool.toolName)
                    && tool.state !== 'pending'
                    && (
                        !firstSeenAt
                        || blueprintOpenRenderTime - firstSeenAt < BLUEPRINT_OPEN_MIN_PENDING_MS
                    )
                )
                const isPending = tool.state === 'pending' || shouldHoldBlueprintPending
                const isError = tool.state === 'error'
                const verb = isPending ? config.pending : config.result
                const mutationSummary = getTaskMutationSummary(tool)
                // 如果没有特定的 target，对于未知工具显示格式化的工具名称
                const target = getTargetName(tool.toolName, tool.args, tool.result)
                    || (TOOL_VERBS[tool.toolName] ? '' : formatToolName(tool.toolName))
                const Icon = config.icon

                return (
                    <div key={tool.toolCallId || index} className="flex flex-col items-start w-full animate-in fade-in slide-in-from-top-1 duration-200">
                        {/* Step Line */}
                        <div className="flex items-start gap-2.5 text-xs w-full py-0.5">
                            {/* Status Icon */}
                            <div className="shrink-0 w-3.5 h-3.5 flex items-center justify-center mt-px">
                                {isPending ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />
                                ) : isError ? (
                                    <X className="w-3.5 h-3.5 text-red-500" />
                                ) : (
                                    <Icon className={cn("w-3.5 h-3.5", config.colorClass)} />
                                )}
                            </div>

                            {/* Verb & Target */}
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 flex-1 min-w-0 text-zinc-600 dark:text-zinc-400">
                                <span className={cn(
                                    "font-medium",
                                    isPending ? "text-zinc-500 animate-pulse" : config.colorClass
                                )}>
                                    {verb}{isPending && <span className="inline-flex w-4"><span className="animate-ellipsis">...</span></span>}
                                </span>
                                {(() => {
                                    if (!target) return null

                                    // 仅在成功完成后才显示为链接
                                    if (!isPending && !isError && tool.result?.success) {
                                        // 任务链接
                                        if ((tool.toolName === 'createTask' || tool.toolName === 'confirmAiEngineeringTaskProposal' || tool.toolName === 'updateTask') && tool.result.task) {
                                            const t = tool.result.task
                                            const dateStr = t.dueDate
                                                ? new Date(t.dueDate).toISOString().split('T')[0]
                                                : new Date().toISOString().split('T')[0]

                                            return (
                                                <div className="flex items-center gap-1.5 overflow-hidden">
                                                    <button
                                                        type="button"
                                                        onClick={() => router.push(buildTaskDetailUrl({
                                                            taskId: t.id,
                                                            returnLabel: '任务',
                                                            returnHref: `/dashboard?date=${dateStr}&highlightTaskId=${t.id}`,
                                                        }))}
                                                        className="truncate hover:underline hover:text-primary cursor-pointer text-left transition-colors"
                                                        title="点击查看任务"
                                                    >
                                                        {target}
                                                    </button>
                                                    {t.projectName && (
                                                        <span className="text-muted-foreground text-[10px] shrink-0 flex items-center gap-1">
                                                            <span className="opacity-50">in</span>
                                                            <span className="truncate max-w-[80px]" title={t.projectName}>{t.projectName}</span>
                                                        </span>
                                                    )}
                                                </div>
                                            )
                                        }

                                        // 删除任务（带项目名）
                                        if (tool.toolName === 'deleteTask' && tool.result.deletedTask) {
                                            const t = tool.result.deletedTask
                                            return (
                                                <div className="flex items-center gap-1.5 overflow-hidden">
                                                    <span className="truncate line-through opacity-70" title={target}>
                                                        {target}
                                                    </span>
                                                    {t.projectName && (
                                                        <span className="text-muted-foreground text-[10px] shrink-0 flex items-center gap-1">
                                                            <span className="opacity-50">in</span>
                                                            <span className="truncate max-w-[80px]" title={t.projectName}>{t.projectName}</span>
                                                        </span>
                                                    )}
                                                </div>
                                            )
                                        }

                                        // 删除项目
                                        if (tool.toolName === 'deleteProject' && tool.result.deletedProject) {
                                            return (
                                                <span className="truncate line-through opacity-70" title={target}>
                                                    {target}
                                                </span>
                                            )
                                        }

                                        // 项目链接
                                        if ((tool.toolName === 'createProject' || tool.toolName === 'getProject') && tool.result.project?.id) {
                                            return (
                                                <span
                                                    role="button"
                                                    onClick={() => router.push(`/dashboard?view=project&id=${tool.result.project.id}`)}
                                                    className="truncate opacity-90 hover:opacity-100 hover:underline hover:text-primary cursor-pointer text-left transition-colors"
                                                    title="点击查看项目"
                                                >
                                                    {target}
                                                </span>
                                            )
                                        }

                                        // 客户链接
                                        if ((tool.toolName === 'createClient' || tool.toolName === 'updateClient') && tool.result.client?.id) {
                                            const workspaceId = getCurrentWorkspaceId()
                                            return (
                                                <span
                                                    role="button"
                                                    onClick={() => workspaceId ? router.push(`/dashboard?view=clients&id=${workspaceId}`) : router.push('/dashboard')}
                                                    className="truncate opacity-90 hover:opacity-100 hover:underline hover:text-primary cursor-pointer text-left transition-colors"
                                                    title="点击查看客户"
                                                >
                                                    {target}
                                                </span>
                                            )
                                        }
                                    }

                                    // 默认非链接文本
                                    return (
                                        <span className="opacity-90 break-all" title={target}>
                                            {target}
                                        </span>
                                    )
                                })()}

                                {mutationSummary && <TaskMutationCounts summary={mutationSummary} />}

                                {/* 搜索可视化组件 */}
                                {tool.toolName === 'webSearch' && (
                                    <SearchStepDisplay
                                        status={tool.state}
                                        resultCount={getSearchResultCount(tool.result)}
                                    />
                                )}

                                {/* 文档内容变化量 - 从 args.content 估算行数 */}
                                {config.showBlockChanges && !isPending && !isError && (
                                    (() => {
                                        // 从 args.content 估算新增内容行数
                                        const content = tool.args?.content || ''
                                        const lineCount = content.split('\n').length
                                        const action = tool.args?.action || tool.result?.documentAction

                                        // 对于 replace 操作，显示替换的行数
                                        // 对于 insert 操作，显示新增的行数
                                        // 对于 overwrite 操作，显示总行数
                                        if (lineCount > 0) {
                                            return (
                                                <span className="flex items-center gap-1 text-[11px] font-medium shrink-0 ml-auto">
                                                    {action === 'replace' ? (
                                                        <>
                                                            <span className="text-green-500">+{lineCount}</span>
                                                            <span className="text-red-500">-{lineCount}</span>
                                                        </>
                                                    ) : action === 'insert' ? (
                                                        <span className="text-green-500">+{lineCount}</span>
                                                    ) : (
                                                        <span className="text-blue-500">{lineCount} lines</span>
                                                    )}
                                                </span>
                                            )
                                        }
                                        return null
                                    })()
                                )}
                            </div>

                            {/* Error Message */}
                            {isError && (
                                <span className="text-red-500 ml-auto text-[10px] truncate max-w-[100px]">
                                    Failed
                                </span>
                            )}
                        </div>

                        {/* Result Content (Inline) */}
                        {!isPending && !isError && tool.result && (
                            <div className="pl-6 w-full">
                                {/* Image Result */}
                                {tool.toolName === 'generateImage' && tool.result.success && tool.result.imageUrl && (
                                    <div className="mt-1.5 mb-2 rounded border border-border bg-muted/20 max-w-[240px] overflow-hidden group">
                                        <div className="relative aspect-video w-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={tool.result.imageUrl}
                                                alt="Generated"
                                                className="object-contain w-full h-full"
                                                draggable
                                                onDragStart={(e) => {
                                                    e.dataTransfer.setData('text/html', `<img src="${tool.result.imageUrl}" alt="AI Generated" />`)
                                                    e.dataTransfer.effectAllowed = 'copy'
                                                }}
                                            />
                                            {/* Hover Actions */}
                                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                                <Button size="icon" variant="secondary" className="h-7 w-7 rounded-full" onClick={() => window.open(tool.result.imageUrl, '_blank')} title="Open">
                                                    <Download className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button size="icon" variant="default" className="h-7 w-7 rounded-full" onClick={() => emitManipulateDocument({ action: 'insert', content: `<img src="${tool.result.imageUrl}" alt="AI Generated" />` })} title="Insert">
                                                    <Plus className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {tool.toolName === 'previewAiEngineeringTaskProposal' && tool.result?.success && tool.result?.data?.proposal && (
                                    <div className="mt-1 mb-1 w-[calc(100%+1.5rem)] -ml-6">
                                        <AiEngineeringProposalCard
                                            proposal={tool.result.data.proposal}
                                        />
                                    </div>
                                )}

                                {/* Task Created Result */}
                                {(tool.toolName === 'createTask' || tool.toolName === 'confirmAiEngineeringTaskProposal') && tool.result?.success && (tool.result.task || tool.result.data?.task) && (
                                    <div className="mt-1 mb-1 w-[calc(100%+1.5rem)] -ml-6">
                                        <TaskCreatedCard
                                            taskId={tool.result.task?.id || tool.result.data?.task?.id}
                                            title={tool.result.task?.title || tool.result.data?.task?.title}
                                            projectId={tool.result.task?.projectId || tool.result.data?.task?.projectId}
                                            projectColor={tool.result.task?.projectColor || tool.result.data?.task?.projectColor}
                                            startTime={tool.result.task?.startTime || tool.result.data?.task?.startTime}
                                            endTime={tool.result.task?.endTime || tool.result.data?.task?.endTime}
                                            dueDate={tool.result.task?.dueDate || tool.result.data?.task?.dueDate}
                                            assigneeName={tool.result.task?.assigneeName || tool.result.data?.task?.assigneeName}
                                            assigneeNames={tool.result.task?.assigneeNames || tool.result.data?.task?.assigneeNames}
                                            projectName={tool.result.task?.projectName || tool.result.data?.task?.projectName}
                                        />
                                    </div>
                                )}

                                {/* Risk Report (openArtifact with risk_report type) */}
                                {tool.toolName === 'openArtifact' && tool.args?.type === 'risk_report' && tool.args?.data && (
                                    <div className="mt-2 mb-1 w-[calc(100%+1.5rem)] -ml-6">
                                        <InlineRiskReport
                                            data={tool.args.data}
                                            title={tool.args.title}
                                        />
                                    </div>
                                )}

                                {/* Undo Preview Details */}
                                {tool.toolName === 'previewUndoOperation' && tool.result?.success && tool.result?.data?.operation && (
                                    <div className="mt-1 mb-1 rounded-md border border-indigo-200/60 bg-indigo-50/40 dark:bg-indigo-950/20 px-2 py-1.5 max-w-[420px]">
                                        <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                                            将撤销 #{tool.result.data.operation.rank}: {formatUndoableToolName(tool.result.data.operation.toolName)}
                                        </div>
                                        <div className="text-[10px] text-muted-foreground truncate">
                                            {tool.result.data.operation.operationId}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Error Details */}
                        {isError && tool.result?.error && (
                            <div className="pl-6 w-full text-[10px] text-red-500 mt-0.5">
                                {tool.result.error}
                            </div>
                        )}

                        {/* Next Steps 下一步建议 */}
                        {!isPending && !isError && tool.result?.success && tool.result?.navigation?.nextSteps && onNextStepClick && (
                            <div className="pl-6 w-full mt-3 mb-1">
                                {typeof tool.result.navigation.followUp === 'string' && tool.result.navigation.followUp.trim().length > 0 ? (
                                    <div className="mb-2.5 max-w-[420px] rounded-xl border border-zinc-200/80 bg-zinc-50/90 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                                        <div className="flex items-start gap-2">
                                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                                            <div className="min-w-0">
                                                <div className="text-[11px] font-medium text-zinc-900 dark:text-zinc-100">
                                                    {getNavigationHintTitle(tool.toolName)}
                                                </div>
                                                <p className="mt-1 text-[11px] leading-5 text-zinc-600 break-words dark:text-zinc-400">
                                                    {tool.result.navigation.followUp.trim()}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                ) : null}
                                <div className="grid grid-cols-2 gap-2 max-w-[400px]">
                                    {(tool.result.navigation.nextSteps as NextStepSuggestion[]).map((step, stepIndex) => {
                                        const StepIcon = step.icon ? NEXT_STEP_ICONS[step.icon] : Sparkles
                                        return (
                                            <button
                                                key={stepIndex}
                                                onClick={() => {
                                                    const projectId = tool.result?.project?.id || tool.result?.data?.id || tool.result?.data?.project?.id
                                                    const projectName = tool.result?.project?.name || tool.result?.data?.name || ''

                                                    // 处理特殊操作
                                                    if (step.prompt === '[ACTION:INVITE_MEMBERS]') {
                                                        if (projectId) {
                                                            window.dispatchEvent(new CustomEvent('ai-open-project-members', {
                                                                detail: { projectId }
                                                            }))
                                                        }
                                                        return
                                                    }

                                                    if (step.prompt === '[ACTION:CREATE_TASK]') {
                                                        if (projectId) {
                                                            window.dispatchEvent(new CustomEvent('ai-open-create-task', {
                                                                detail: { projectId, projectName }
                                                            }))
                                                        }
                                                        return
                                                    }

                                                    if (step.prompt === '[ACTION:CREATE_MILESTONE]') {
                                                        if (projectId) {
                                                            window.dispatchEvent(new CustomEvent('ai-create-milestone', {
                                                                detail: { projectId }
                                                            }))
                                                            // 同时发送消息告知用户
                                                            onNextStepClick('请在左侧页面中的阶段输入框中输入阶段名称。')
                                                        }
                                                        return
                                                    }

                                                    if (step.prompt === '[ACTION:SUPPLEMENT_INFO]') {
                                                        // 发送补充信息提示语
                                                        const supplementPrompt = `你可以补充项目信息，例如：
- 项目名称
- 项目描述
- 客户名称
- 项目预算
- 项目日期范围（开始和结束日期）

只需输入已知的信息即可，不需要全部填写。你也可以直接告诉我项目目标，我会请项目经理继续拆解蓝图。`
                                                        onNextStepClick(supplementPrompt)
                                                        return
                                                    }

                                                    onNextStepClick(step.prompt)
                                                }}
                                                className={cn(
                                                    'group flex items-center justify-center gap-1.5 px-3 py-1.5',
                                                    'text-xs font-medium w-full',
                                                    'rounded-lg border border-border/60',
                                                    'bg-muted/30 hover:bg-muted/60',
                                                    'text-foreground/80 hover:text-foreground',
                                                    'transition-all duration-150',
                                                    'hover:shadow-sm hover:border-primary/30'
                                                )}
                                                title={step.description}
                                            >
                                                <StepIcon className="w-3 h-3 text-primary/70 group-hover:text-primary shrink-0" />
                                                <span className="truncate">{step.label}</span>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
