'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    FileText,
    FolderKanban,
    TrendingUp,
    CheckCircle2,
    Search,
    PenLine,
    ListTodo,
    Loader2,
    ChevronRight,
    ExternalLink,
    Sparkles,
    Database,
    Brain,
    CircleDollarSign,
    Calendar,
    Trash2,
} from 'lucide-react'
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { TaskCreatedCard } from './task-created-card'
import { InlineRiskReport } from './skill-cards/inline-risk-report'
import {
    coercePositiveInteger,
    getTaskMutationSummary,
    TaskMutationCounts,
} from './task-mutation-summary'

interface ToolInlineRendererProps {
    toolName: string
    args: Record<string, any>
    result?: any
    state: 'pending' | 'result' | 'error'
    onTemplateSelect?: (templateId: string) => void
    className?: string
}

// 工具配置映射
const TOOL_CONFIG: Record<string, {
    icon: React.ElementType
    label: string
    color: string
    getDescription: (args: Record<string, any>, result?: any) => string
    /** 特殊渲染类型 */
    specialRender?: 'blueprint' | 'task' | 'risk_report'
}> = {
    createTask: {
        icon: CheckCircle2,
        label: '新建任务',
        color: 'text-green-500',
        getDescription: (args) => `新建任务: ${args.title || '新任务'}`,
        specialRender: 'task',
    },
    applyProjectBlueprint: {
        icon: FolderKanban,
        label: '应用规划',
        color: 'text-indigo-500',
        getDescription: (args, result) => {
            const projectName = result?.data?.projectName || args.blueprint?.name || '当前项目'
            const stats = result?.data?.stats || result?.data?.blueprintSummary || {}
            const phaseCount = stats.phasesCreated ?? stats.phaseCount
            const taskCount = stats.tasksCreated ?? stats.taskCount
            if (typeof phaseCount === 'number' || typeof taskCount === 'number') {
                return `已应用到「${projectName}」: ${phaseCount || 0} 阶段 / ${taskCount || 0} 任务`
            }
            return `应用规划: ${projectName}`
        },
    },
    previewAiEngineeringTaskProposal: {
        icon: Sparkles,
        label: '预览 AI 研发提案',
        color: 'text-amber-500',
        getDescription: (args) => `待确认提案: ${args.title || '新任务'}`,
    },
    confirmAiEngineeringTaskProposal: {
        icon: CheckCircle2,
        label: '确认 AI 研发提案',
        color: 'text-green-500',
        getDescription: (args) => `确认研发提案: ${args.title || '新任务'}`,
        specialRender: 'task',
    },
    updateTask: {
        icon: PenLine,
        label: '更新任务',
        color: 'text-amber-500',
        getDescription: (args) => `更新任务: ${args.title || args.taskTitle || '任务'}`,
    },
    updateTaskSchedule: {
        icon: Calendar,
        label: '更新任务排期',
        color: 'text-amber-500',
        getDescription: () => '更新任务排期',
    },
    applyTaskScheduleShift: {
        icon: Calendar,
        label: '更新级联排期',
        color: 'text-amber-500',
        getDescription: (args, result) => {
            const count = coercePositiveInteger(result?.data?.changeCount)
                ?? coercePositiveInteger(args.changes?.length)
            return count ? `更新 ${count} 个任务排期` : '更新任务排期'
        },
    },
    batchManageTasks: {
        icon: ListTodo,
        label: '批量管理任务',
        color: 'text-amber-500',
        getDescription: () => '批量管理任务',
    },
    deleteTask: {
        icon: Trash2,
        label: '删除任务',
        color: 'text-red-500',
        getDescription: (args) => `删除任务: ${args.title || args.taskTitle || '任务'}`,
    },
    searchDocuments: {
        icon: Search,
        label: '搜索文档',
        color: 'text-purple-500',
        getDescription: (args) => `搜索: "${args.query || ''}"`,
    },
    listProjects: {
        icon: FolderKanban,
        label: '获取项目列表',
        color: 'text-blue-500',
        getDescription: () => '获取项目列表',
    },
    updateDocumentContent: {
        icon: PenLine,
        label: '更新文档',
        color: 'text-amber-500',
        getDescription: (args, result) => {
            const docName = result?.documentTitle || args.targetLocation || '文档'
            return `已更新 "${docName}"`
        },
    },
    patchDocument: {
        icon: PenLine,
        label: '编辑文档',
        color: 'text-amber-500',
        getDescription: (args) => `编辑: ${args.target || '文档'}`,
    },
    manipulateDocument: {
        icon: FileText,
        label: '文档已更新',
        color: 'text-amber-500',
        getDescription: (args, result) => {
            const actionMap: Record<string, string> = {
                'overwrite': '重写文档',
                'insert': '插入内容',
                'replace': '替换内容',
            }
            const scopeMap: Record<string, string> = {
                'selection': '选区',
                'first': '',
                'all': '全部',
            }
            const action = actionMap[args.action] || '更新文档'
            const scope = args.scope && args.scope !== 'first' ? `(${scopeMap[args.scope]})` : ''

            // 如果是批量替换，显示数量
            if (args.scope === 'all' && args.targetText) {
                return `已替换所有「${args.targetText.slice(0, 10)}${args.targetText.length > 10 ? '...' : ''}」`
            }

            return `${action}${scope}`
        },
    },
    listTasks: {
        icon: ListTodo,
        label: '获取任务列表',
        color: 'text-indigo-500',
        getDescription: () => '获取任务列表',
    },
    suggestDocumentTemplates: {
        icon: Sparkles,
        label: '推荐模板',
        color: 'text-pink-500',
        getDescription: () => '推荐文档模板',
    },
    readDocumentContent: {
        icon: FileText,
        label: '读取文档',
        color: 'text-cyan-500',
        getDescription: (args) => `读取文档内容`,
    },
    rememberUserFact: {
        icon: Brain,
        label: '记住偏好',
        color: 'text-violet-500',
        getDescription: (args) => `已记住: ${args.key}`,
    },
    getUserPreferences: {
        icon: Database,
        label: '获取偏好',
        color: 'text-violet-500',
        getDescription: () => '获取用户偏好',
    },
    openArtifact: {
        icon: FileText,
        label: '打开报告',
        color: 'text-purple-500',
        getDescription: (args) => {
            const typeNames: Record<string, string> = {
                'risk_report': '合同风险评估',
                'research_report': '研究报告',
            }
            return args.title || typeNames[args.type] || '查看报告'
        },
        specialRender: 'risk_report',
    },
}

// 默认配置
const DEFAULT_CONFIG = {
    icon: Sparkles,
    label: '执行操作',
    color: 'text-zinc-500',
    getDescription: (args: Record<string, any>) => JSON.stringify(args).slice(0, 50),
}

/**
 * 内联工具渲染器 - 胶囊/极简行样式
 * 
 * 已完成：显示为可展开的内联胶囊
 * 执行中：显示带 shimmer 效果的加载状态
 */
export function ToolInlineRenderer({
    toolName,
    args,
    result,
    state,
    onTemplateSelect,
    className,
}: ToolInlineRendererProps) {
    const [isOpen, setIsOpen] = React.useState(false)
    const config = TOOL_CONFIG[toolName] || DEFAULT_CONFIG
    const Icon = config.icon
    const description = config.getDescription(args, result)
    const mutationSummary = getTaskMutationSummary({ toolName, args, result, state })

    // 执行中状态 - Shimmer 效果
    if (state === 'pending') {
        return (
            <div
                className={cn(
                    'inline-flex items-center gap-2 px-3 py-1.5',
                    'rounded-full',
                    'bg-zinc-100 dark:bg-zinc-800',
                    'relative overflow-hidden',
                    className
                )}
            >
                {/* Shimmer 动画 */}
                <div
                    className={cn(
                        'absolute inset-0',
                        'bg-linear-to-r from-transparent via-white/20 to-transparent',
                        'animate-shimmer'
                    )}
                    style={{
                        backgroundSize: '200% 100%',
                    }}
                />

                {/* 内容 */}
                <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin relative z-10" />
                <span className="text-xs text-zinc-500 dark:text-zinc-400 relative z-10">
                    {config.label}...
                </span>
                {mutationSummary && (
                    <span className="relative z-10">
                        <TaskMutationCounts summary={mutationSummary} />
                    </span>
                )}
            </div>
        )
    }

    // 错误状态
    if (state === 'error') {
        return (
            <div
                className={cn(
                    'inline-flex items-center gap-2 px-3 py-1.5',
                    'rounded-full',
                    'bg-red-50 dark:bg-red-950/30',
                    'text-red-600 dark:text-red-400',
                    className
                )}
            >
                <Icon className="w-3.5 h-3.5" />
                <span className="text-xs">{config.label} 失败</span>
            </div>
        )
    }

    // 工具执行成功但业务逻辑失败（success: false）
    if (state === 'result' && result && result.success === false) {
        // 🔍 DEBUG: 打印错误结果
        console.log('[ToolInlineRenderer] 🔍 Error result:', {
            toolName,
            result: JSON.stringify(result).slice(0, 500),
            errorMessage: result.errorMessage,
            error: result.error,
            message: result.message,
        })
        return (
            <div
                className={cn(
                    'inline-flex items-center gap-2 px-3 py-1.5',
                    'rounded-full',
                    'bg-amber-50 dark:bg-amber-950/30',
                    'text-amber-600 dark:text-amber-400',
                    'border border-amber-200/50 dark:border-amber-800/50',
                    className
                )}
            >
                <Icon className="w-3.5 h-3.5" />
                <span className="text-xs">
                    {result.errorMessage || result.error || result.message || `${config.label} 失败`}
                </span>
            </div>
        )
    }


    // 特殊渲染：任务创建卡片
    if (state === 'result' && config.specialRender === 'task' && result?.success && (result?.task || result?.data?.task)) {
        const task = result.task || result.data.task
        return (
            <TaskCreatedCard
                taskId={task.id}
                title={task.title}
                projectId={task.projectId}
                projectColor={task.projectColor}
                startTime={task.startTime}
                endTime={task.endTime}
                dueDate={task.dueDate}
                assigneeName={task.assigneeName}
                assigneeNames={task.assigneeNames}
                projectName={task.projectName}
                className={className}
            />
        )
    }

    // 特殊渲染：风险报告卡片
    if (toolName === 'openArtifact') {
        console.log('[ToolInlineRenderer] 🔍 openArtifact debug:', {
            toolName,
            state,
            argsType: args?.type,
            hasData: !!args?.data,
            argsKeys: args ? Object.keys(args) : [],
            args: JSON.stringify(args).slice(0, 500),
        })

        if (args?.type === 'risk_report' && args?.data) {
            return (
                <InlineRiskReport
                    data={args.data}
                    title={args.title}
                    className={className}
                />
            )
        }
    }

    // 已完成状态 - 可展开查看详情
    return (
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
            <CollapsibleTrigger asChild>
                <button
                    className={cn(
                        'inline-flex items-center gap-2 px-3 py-1.5',
                        'rounded-full',
                        'bg-zinc-50 dark:bg-zinc-800/50',
                        'hover:bg-zinc-100 dark:hover:bg-zinc-800',
                        'border border-zinc-200/50 dark:border-zinc-700/50',
                        'transition-colors duration-150',
                        'focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/30',
                        'group',
                        className
                    )}
                >
                    <Icon className={cn('w-3.5 h-3.5', config.color)} />
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                        {description}
                    </span>
                    {mutationSummary && <TaskMutationCounts summary={mutationSummary} />}
                    <ChevronRight
                        className={cn(
                            'w-3 h-3 text-zinc-400',
                            'transition-transform duration-200',
                            isOpen && 'rotate-90'
                        )}
                    />
                </button>
            </CollapsibleTrigger>

            <CollapsibleContent
                className={cn(
                    'overflow-hidden',
                    'data-[state=open]:animate-collapsible-down',
                    'data-[state=closed]:animate-collapsible-up'
                )}
            >
                <div
                    className={cn(
                        'mt-2 p-3',
                        'rounded-lg',
                        'bg-zinc-50 dark:bg-zinc-900/50',
                        'border border-zinc-200/50 dark:border-zinc-800',
                        'text-xs'
                    )}
                >
                    {/* 参数 */}
                    {args && Object.keys(args).length > 0 && (
                        <div className="mb-2">
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                                参数
                            </div>
                            <pre className="font-mono text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">
                                {JSON.stringify(args, null, 2)}
                            </pre>
                        </div>
                    )}

                    {/* 结果 */}
                    {result && (
                        <div>
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                                结果
                            </div>
                            <pre className="font-mono text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap max-h-[150px] overflow-auto">
                                {typeof result === 'string'
                                    ? result
                                    : JSON.stringify(result, null, 2)
                                }
                            </pre>
                        </div>
                    )}

                    {/* 模板选择按钮 (特殊处理) */}
                    {toolName === 'suggestDocumentTemplates' && result?.templates && onTemplateSelect && (
                        <div className="mt-2 flex flex-wrap gap-2">
                            {result.templates.map((template: { id: string; name: string }) => (
                                <button
                                    key={template.id}
                                    onClick={() => onTemplateSelect(template.id)}
                                    className={cn(
                                        'inline-flex items-center gap-1.5 px-2.5 py-1',
                                        'rounded-md',
                                        'bg-primary/10 text-primary',
                                        'hover:bg-primary/20',
                                        'text-xs font-medium',
                                        'transition-colors'
                                    )}
                                >
                                    <ExternalLink className="w-3 h-3" />
                                    {template.name}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </CollapsibleContent>
        </Collapsible>
    )
}
