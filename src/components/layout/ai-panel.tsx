"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import TextareaAutosize from 'react-textarea-autosize'
import {
    Bot, X, GripVertical, Send, Loader2, User, Wallet, FolderKanban, FileText, Globe,
    TrendingUp, TrendingDown, CheckCircle2, Search, ListTodo, Sparkles, Paperclip, ChevronDown, ChevronUp,
    ChevronRight, Brain, Navigation, Zap, Clock, CheckCircle, Circle, AlertCircle, Building2, Users,
    MoreHorizontal, Pencil, Plus, AtSign, Image as ImageIcon, FileUp, ArrowUp, Check, Trash2, Download, Calendar,
    FolderClosed, Square
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useUIStore, type AiContextType, type AiModelType, type ActiveContext, type AgentType, AI_MODEL_OPTIONS, AGENT_CONFIG, type RegionStack, REGION_OPTIONS } from "@/stores/ui-store"
import { usePlanningSessionStore } from "@/stores/planning-session-store"
import { useWorkbenchStore } from "@/stores/workbench-store"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { CommandSuggestions, useCommandExecution } from "@/components/layout/command-suggestions"
import { detectMentionTrigger, insertMention, convertMentionsToMarkdown } from "@/components/layout/mention-menu"
import { CategorizedMentionMenu } from "@/components/layout/categorized-mention-menu"
import { ShortcodeMenu, detectShortcodeTrigger, insertShortcode } from "@/components/layout/shortcode-menu"
import type { MentionItem } from "@/app/actions/mentions"
import { matchCommands, type Command } from "@/lib/ai/commands"
import { serializeContext, entityToContext, type MentionEntity } from "@/lib/ai/mentions"
import {
    type ChatAgentIdentity,
    getActiveRoleIdentity,
    getMentionedAiMemberIdentity,
    preferChatAgentIdentity,
} from "@/lib/ai/chat-agent-identity"
import {
    buildFullPath,
    hasSameScopeRoot,
    inferOperationSurface,
    type OperationScope,
} from "@/lib/ai/operation-scope"
import { FileChipsContainer } from "@/components/layout/file-chips"
import { processFile, type ProcessedFile } from "@/lib/utils/file-utils"
import { emitAiTaskMutationRefresh, emitEditorChange, getEditorState, onTriggerAiAgent, type TriggerAiAgentEvent } from "@/lib/events"
import { parseMessage } from "@/lib/ai/parser"
import { useClientToolExecutor, CLIENT_SIDE_TOOLS } from "./client-tool-executor"
import { AiEngineeringProposalCard } from "@/components/chat/ai-engineering-proposal-card"
import { MessageItem } from "@/components/chat/message-item"
import { TaskCreatedCard as ChatTaskCreatedCard } from "@/components/chat/task-created-card"
import {
    aggregateTaskScheduleDisplayTools,
    getTaskMutationSummary,
    TaskMutationCounts,
    type TaskMutationSummary,
} from "@/components/chat/task-mutation-summary"

// ============ UI Tools 类型定义（已移除 ui-tools.ts）============

type ProjectCardData = {
    projectId: string
    name: string
    status: 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED'
    clientName?: string
    progress?: number
    taskCount?: number
    completedTaskCount?: number
}

type TaskNewData = {
    projectId: string
    projectName: string
    title: string
    description?: string
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
    dueDate?: string
}

type TaskCreatedToolTask = {
    id?: string
    title?: string
    projectId?: string | null
    projectName?: string | null
    projectColor?: string | null
    startTime?: string | Date | null
    endTime?: string | Date | null
    dueDate?: string | Date | null
    assigneeName?: string | null
    assigneeNames?: string[] | null
}

type TaskCreatedToolResult = {
    success?: boolean
    error?: string
    task?: TaskCreatedToolTask
    data?: {
        task?: TaskCreatedToolTask
    }
}

type TemplateListData = {
    context?: string
    templates: Array<{
        id: string
        name: string
        description: string
        icon?: string
        category?: string
    }>
}

// 文档模板（已移除 ui-tools.ts，这里保留空数组）
const DOCUMENT_TEMPLATES: Array<{
    id: string
    name: string
    description: string
    icon?: string
    category?: string
    content?: string
}> = []

const MIN_WIDTH = 280
const MAX_WIDTH = 720

/**
 * 修复 AI 返回的格式错误的 JSON 字符串
 * 处理：未引用的中文键名/值、中文标点、全角括号、空格等
 */
function fixMalformedJson(jsonStr: string): string {
    let fixed = jsonStr

    // 1. 修复中文标点和全角字符
    fixed = fixed
        .replace(/：/g, ':')
        .replace(/，/g, ',')
        .replace(/；/g, ';')
        .replace(/"/g, '"').replace(/"/g, '"')
        .replace(/'/g, "'").replace(/'/g, "'")
        .replace(/［/g, '[').replace(/］/g, ']')
        .replace(/｛/g, '{').replace(/｝/g, '}')
        .replace(/【/g, '[').replace(/】/g, ']')

    // 2. 移除键名前的空格: " title" -> "title"
    fixed = fixed.replace(/"(\s+)([^"]+)"(\s*):/g, '"$2"$3:')

    // 3. 替换中文键名为英文
    const keyMapping: Record<string, string> = {
        '名称': 'name',
        '标题': 'title',
        '子任务': 'subtasks',
        '任务': 'tasks',
        '阶段': 'phases',
    }
    for (const [cn, en] of Object.entries(keyMapping)) {
        fixed = fixed.replace(new RegExp(`"${cn}"\\s*:`, 'g'), `"${en}":`)
    }

    // 4. 修复未引用的键名（包括中文和英文）
    // 匹配 { key: 或 , key: 格式，其中 key 没有引号
    fixed = fixed.replace(/([{,]\s*)([a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5 ]*)\s*:/g, (match, prefix, key) => {
        const trimmedKey = key.trim()
        // 映射中文键名
        const mappedKey = keyMapping[trimmedKey] || trimmedKey
        return `${prefix}"${mappedKey}":`
    })

    // 5. 修复冒号后紧跟的未引用值（在逗号或括号之前）
    // 匹配 :"值" 或 : 值, 或 : 值} 或 : 值]
    for (let i = 0; i < 5; i++) {
        fixed = fixed.replace(/:\s*([^\[\]{}"',:\s][^\[\]{}"',\n]*?)(\s*[,}\]])/g, (match, value, ending) => {
            const trimmed = value.trim()
            // 跳过数字、布尔值、null、已引用的值
            if (/^-?\d+\.?\d*$/.test(trimmed) ||
                /^(true|false|null)$/i.test(trimmed) ||
                /^["']/.test(trimmed)) {
                return match
            }
            return `:"${trimmed}"${ending}`
        })

        // 修复数组中未引用的元素
        fixed = fixed.replace(/\[\s*([^\[\]{}"',\s][^\[\]{}"',]*?)(\s*[,\]])/g, (match, value, ending) => {
            const trimmed = value.trim()
            if (/^-?\d+\.?\d*$/.test(trimmed) ||
                /^(true|false|null)$/i.test(trimmed) ||
                /^["'{]/.test(trimmed)) {
                return match
            }
            return `["${trimmed}"${ending}`
        })

        // 修复逗号后的数组元素
        fixed = fixed.replace(/,\s*([^\[\]{}"',:\s][^\[\]{}"',]*?)(\s*[,\]])/g, (match, value, ending) => {
            const trimmed = value.trim()
            if (/^-?\d+\.?\d*$/.test(trimmed) ||
                /^(true|false|null)$/i.test(trimmed) ||
                /^["'{]/.test(trimmed)) {
                return match
            }
            return `,"${trimmed}"${ending}`
        })
    }

    // 6. 清理多余的逗号和修复结构
    fixed = fixed
        .replace(/,\s*}/g, '}')  // 移除对象末尾多余逗号
        .replace(/,\s*]/g, ']')  // 移除数组末尾多余逗号
        .replace(/}\s*\./g, '}') // 移除末尾多余的点

    return fixed
}

// 全局思考状态指示器 - 思考中展开，完成后保持展开
function ThinkingIndicator({
    content,
    isThinking,
}: {
    content: string
    isThinking: boolean
}) {
    const [isExpanded, setIsExpanded] = React.useState(true)
    const [wasThinking, setWasThinking] = React.useState(false)
    const contentRef = React.useRef<HTMLDivElement>(null)

    // 思考中保持展开，结束后不自动折叠
    React.useEffect(() => {
        if (isThinking) {
            setWasThinking(true)
            setIsExpanded(true)
        }
    }, [isThinking])

    // 自动滚动到底部（思考中时）
    React.useEffect(() => {
        if (isThinking && contentRef.current && isExpanded) {
            requestAnimationFrame(() => {
                if (contentRef.current) {
                    contentRef.current.scrollTop = contentRef.current.scrollHeight
                }
            })
        }
    }, [content, isThinking, isExpanded])

    // 没有思考内容时不显示
    if (!content && !isThinking) return null

    return (
        <div className={cn(
            "sticky top-0 z-10 mx-2 mb-3",
            "rounded-lg border shadow-sm",
            "transition-all duration-300",
            isThinking
                ? "border-primary/30 bg-gradient-to-r from-primary/5 to-primary/10"
                : "border-border/50 bg-muted/30"
        )}>
            {/* Header - 可点击展开/收起 */}
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className={cn(
                    "flex items-center gap-2 w-full px-3 py-2",
                    "text-sm font-medium transition-colors",
                    isThinking ? "text-primary" : "text-muted-foreground"
                )}
            >
                <Brain className={cn("h-3.5 w-3.5 shrink-0", isThinking && "animate-pulse")} />
                <span className="flex-1 text-left">
                    {isThinking ? "AI 正在思考..." : "思考完成"}
                </span>
                {isThinking ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                    <span className="text-xs text-muted-foreground/60">点击查看</span>
                )}
                <ChevronDown className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200",
                    !isExpanded && "-rotate-90"
                )} />
            </button>

            {/* Content - Terminal 风格，带动画 */}
            <div className={cn(
                "overflow-hidden transition-all duration-300",
                isExpanded ? "max-h-[120px] opacity-100" : "max-h-0 opacity-0"
            )}>
                {content && (
                    <div
                        ref={contentRef}
                        className={cn(
                            "border-t border-border/30",
                            "max-h-[120px] overflow-y-auto",
                            "scrollbar-thin scrollbar-thumb-primary/20"
                        )}
                    >
                        <div className="px-3 py-2 font-mono text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">
                            <span className="text-primary/40 select-none">{'> '}</span>
                            {content}
                            {isThinking && (
                                <span className="inline-block w-1.5 h-3 ml-0.5 bg-primary/60 animate-[blink_1s_step-end_infinite] rounded-sm align-middle" />
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}

/**
 * 清洗消息内容，移除所有 thought 和 system_context 标签
 * 这是渲染层的最后一道防线，确保标签不会泄露到 UI
 */
function cleanMessageContent(content: string): string {
    if (!content) return ''

    let cleaned = content

    // 1. 移除 <system_context>...</system_context> 标签（AI 可能回显用户消息中的上下文）
    cleaned = cleaned.replace(/<system_context>[\s\S]*?<\/system_context>/g, '')

    // 2. 移除尚未闭合的 <system_context>...
    cleaned = cleaned.replace(/<system_context>[\s\S]*/g, '')

    // 3. 移除完整的 <thought>...</thought> 标签
    cleaned = cleaned.replace(/<thought>[\s\S]*?<\/thought>/g, '')

    // 4. 移除尚未闭合的 <thought>... (流式输出时)
    cleaned = cleaned.replace(/<thought>[\s\S]*/g, '')

    // 5. 移除可能残留的部分标签 (如 "<thou", "</tho" 等)
    cleaned = cleaned.replace(/<\/?t(?:h(?:o(?:u(?:g(?:ht?)?)?)?)?)?>?$/g, '')

    return cleaned.trim()
}

/**
 * 去除紧邻重复的文本片段（处理流式渲染中的重复模式）
 * 支持三种场景：
 * 1. 短词重复: "目前目前" -> "目前"
 * 2. 长句重复: "今天是周末，可以稀微放松一下哦。今天是周末，可以稀微放松一下哦。" -> "今天是周末，可以稀微放松一下哦。"
 * 3. 部分重复: "你好，测试！🎉今天你好，测试！🎉今天是周末" -> "你好，测试！🎉今天是周末"
 */
function deduplicateAdjacentText(text: string): string {
    if (!text) return ''

    let result = text

    // 1. 短词重复 (2-10 个中文字符)
    result = result.replace(/([\u4e00-\u9fa5]{2,10})\1+/g, '$1')

    // 2. 英文单词重复
    result = result.replace(/\b(\w{2,20})\s+\1\b/gi, '$1')

    // 3. 标点后的重复 (如 "。内容内容" -> "。内容")
    result = result.replace(/([。！？，、；：])([\S]{2,10})\2+/g, '$1$2')

    // 4. 长句重复 (15-100 字符) - 使用滑动窗口检测
    // 匹配重复的长句子片段
    result = result.replace(/([\u4e00-\u9fa5a-zA-Z0-9，。！？、：；""''（）\s\-\.\!\?\,\:\;]{15,100})\1+/g, '$1')

    // 5. 句子级重复 - 以标点符号分隔的完整句子
    // 处理 "A。A。" 或 "A！A！" 这种模式
    result = result.replace(/(.{10,80}[。！？\.\!\?])(\s*)\1+/g, '$1$2')

    // 6. 处理以emoji分隔的重复（如 "🎉xxx🎉xxx" 变成 "🎉xxx"）
    // 匹配 emoji 后面紧跟的重复内容
    result = result.replace(/([\u{1F300}-\u{1F9FF}][\u4e00-\u9fa5a-zA-Z0-9，。！？、\s]{5,50})\1+/gu, '$1')

    // 7. 最后的兜底：检测任何长度超过 20 字符的紧邻重复
    // 使用更激进的策略，但限制匹配长度防止误删
    for (let len = 50; len >= 20; len -= 10) {
        const pattern = new RegExp(`(.{${len}})(\\1)+`, 'g')
        result = result.replace(pattern, '$1')
    }

    return result
}


/**
 * 清洁消息渲染器 - 纯函数组件
 * 负责清洗和去重 AI 回复内容
 */
function CleanMessageRenderer({ content }: { content: string }) {
    // 1. 清洗标签
    let cleaned = cleanMessageContent(content)

    // 2. 去除重复
    cleaned = deduplicateAdjacentText(cleaned)

    if (!cleaned) return null

    // AI 消息直接显示文字，无背景卡片
    return (
        <div className="text-sm">
            <div className="whitespace-pre-wrap">{cleaned}</div>
        </div>
    )
}

// ============================================
// 执行时间线组件 - 显示 AI 思考和执行过程
// ============================================

interface ExecutionStep {
    id: string
    type: 'thinking' | 'tool_call' | 'tool_result'
    status: 'pending' | 'running' | 'completed' | 'error'
    title: string
    detail?: string
    timestamp: number
    toolName?: string
    blockChanges?: { added: number; removed: number }
    searchResultCount?: number
    errorMessage?: string  // 🆕 工具执行失败时的错误信息
    mutationSummary?: TaskMutationSummary
}

// 搜索步骤显示组件
function SearchStepDisplay({ status, resultCount }: { status: 'running' | 'completed' | 'error' | 'pending'; resultCount?: number }) {
    if (status === 'running') {
        return (
            <span className="flex items-center gap-2 text-xs text-blue-500 animate-pulse">
                <span>Searching web...</span>
            </span>
        )
    }

    if (status === 'completed') {
        return (
            <span className="flex items-center gap-2 text-xs text-green-600">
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

// 工具名称映射
const TOOL_DISPLAY_NAMES: Record<string, { icon: React.ElementType; name: string; color: string }> = {
    previewAiEngineeringTaskProposal: { icon: Sparkles, name: '预览 AI 研发提案', color: 'text-amber-500' },
    confirmAiEngineeringTaskProposal: { icon: CheckCircle2, name: '确认 AI 研发提案', color: 'text-green-500' },
    createTask: { icon: CheckCircle2, name: '新建任务', color: 'text-green-500' },
    updateTask: { icon: Pencil, name: '更新任务', color: 'text-amber-500' },
    deleteTask: { icon: Trash2, name: '删除任务', color: 'text-red-500' },
    deleteProject: { icon: FolderClosed, name: 'Deleted', color: 'text-red-500' },
    searchDocuments: { icon: Search, name: '搜索文档', color: 'text-purple-500' },
    listProjects: { icon: FolderKanban, name: '获取项目列表', color: 'text-blue-500' },
    updateDocumentContent: { icon: FileText, name: '更新文档', color: 'text-amber-500' },
    generateAndWrite: { icon: Sparkles, name: '生成内容', color: 'text-amber-500' },
    navigateTo: { icon: Navigation, name: '页面跳转', color: 'text-purple-500' },
    updateProjectDraft: { icon: FileText, name: '填充表单', color: 'text-blue-500' },
    fillForm: { icon: FileText, name: '填充表单', color: 'text-blue-500' },
    toggleSidebar: { icon: ChevronRight, name: '控制面板', color: 'text-gray-500' },
    showNotification: { icon: AlertCircle, name: '显示通知', color: 'text-amber-500' },
    scrollToElement: { icon: ChevronDown, name: '滚动页面', color: 'text-gray-500' },
    openDialog: { icon: FileText, name: '打开对话框', color: 'text-purple-500' },
    copyToClipboard: { icon: FileText, name: '复制内容', color: 'text-green-500' },
    webSearch: { icon: Globe, name: '联网搜索', color: 'text-blue-500' },
    // Phase 4: 文档精准编辑
    readProjectProgress: { icon: FolderKanban, name: 'Read project', color: 'text-blue-500' },
    readDocumentContent: { icon: FileText, name: 'Read', color: 'text-purple-500' },
    patchDocument: { icon: Pencil, name: 'Updated', color: 'text-amber-500' },
    manipulateDocument: { icon: Pencil, name: 'Updated', color: 'text-amber-500' },
    // Agentic Loop
    createExecutionPlan: { icon: ListTodo, name: '创建执行计划', color: 'text-indigo-500' },
    requestConfirmation: { icon: AlertCircle, name: '请求确认', color: 'text-orange-500' },
    // AI Image Generation
    generateImage: { icon: Sparkles, name: 'Generated image', color: 'text-purple-500' },
    // Project Manager / Blueprint
    generateProjectPlan: { icon: FolderKanban, name: '生成项目蓝图', color: 'text-indigo-500' },
    updateBlueprintStructure: { icon: FolderKanban, name: '更新项目结构', color: 'text-indigo-500' },
    openBlueprint: { icon: FolderKanban, name: '打开规划工作台', color: 'text-indigo-500' },
    closeBlueprint: { icon: FolderKanban, name: '更新规划状态', color: 'text-gray-500' },
    updateProjectBlueprint: { icon: FileText, name: '更新蓝图', color: 'text-amber-500' },
    addBlueprintPhase: { icon: FolderKanban, name: '添加阶段', color: 'text-green-500' },
    updateBlueprintPhase: { icon: FolderKanban, name: '更新阶段', color: 'text-amber-500' },
    updateBlueprintTask: { icon: CheckCircle2, name: '更新蓝图任务', color: 'text-amber-500' },
    updateBlueprintSubtask: { icon: CheckCircle2, name: '更新蓝图子任务', color: 'text-amber-500' },
    addBlueprintTask: { icon: CheckCircle2, name: '添加任务', color: 'text-green-500' },
    addBlueprintSubtask: { icon: CheckCircle2, name: '添加蓝图子任务', color: 'text-green-500' },
    moveBlueprintTask: { icon: FolderKanban, name: '移动蓝图任务', color: 'text-indigo-500' },
    deleteBlueprintPhase: { icon: FolderClosed, name: '删除蓝图阶段', color: 'text-red-500' },
    deleteBlueprintTask: { icon: CheckCircle2, name: '删除蓝图任务', color: 'text-red-500' },
    deleteBlueprintSubtask: { icon: CheckCircle2, name: '删除蓝图子任务', color: 'text-red-500' },
    updateTaskSchedule: { icon: Calendar, name: '更新任务排期', color: 'text-amber-500' },
    previewTaskScheduleShift: { icon: FolderKanban, name: '预览级联排期', color: 'text-indigo-500' },
    applyTaskScheduleShift: { icon: Calendar, name: '应用级联排期', color: 'text-amber-500' },
    batchManageTasks: { icon: ListTodo, name: '批量管理任务', color: 'text-amber-500' },
    enterPlanningMode: { icon: FolderKanban, name: '进入规划工作台', color: 'text-indigo-500' },
    openArtifact: { icon: FileText, name: '打开报告', color: 'text-purple-500' },
}

function ExecutionTimeline({
    thought,
    toolInvocations,
    isThinking,
    isLoading,
}: {
    thought?: string | null
    toolInvocations?: ToolInvocation[]
    isThinking: boolean
    isLoading: boolean
}) {
    const [isExpanded, setIsExpanded] = React.useState(true)
    const contentRef = React.useRef<HTMLDivElement>(null)

    // 没有任何执行内容时不显示
    const hasContent = thought || (toolInvocations && toolInvocations.length > 0)
    if (!hasContent && !isLoading) return null

    // 计算执行步骤
    const steps: ExecutionStep[] = []

    // 添加思考步骤
    if (thought) {
        steps.push({
            id: 'thinking',
            type: 'thinking',
            status: isThinking ? 'running' : 'completed',
            title: '分析请求',
            detail: thought,
            timestamp: Date.now(),
        })
    }

    // 添加工具调用步骤
    const displayInvocations = toolInvocations ? aggregateTaskScheduleDisplayTools<ToolInvocation>(toolInvocations) : []
    displayInvocations.forEach((inv, idx) => {
        const toolInfo = TOOL_DISPLAY_NAMES[inv.toolName] || {
            icon: Zap,
            name: inv.toolName,
            color: 'text-gray-500'
        }

        // 🆕 提取错误信息
        const isError = inv.result?.success === false
        let errorMessage: string | undefined
        if (isError) {
            errorMessage = inv.result?.error
                || inv.result?.message
                || inv.result?.errorMessage
                || '操作执行失败'
        }

        steps.push({
            id: `tool-${idx}`,
            type: inv.state === 'pending' ? 'tool_call' : 'tool_result',
            status: inv.state === 'pending' ? 'running' : (isError ? 'error' : 'completed'),
            title: toolInfo.name,
            detail: inv.args ? formatToolArgs(inv.toolName, inv.args, inv.result) : undefined,
            timestamp: Date.now() + idx,
            toolName: inv.toolName,
            blockChanges: getBlockChanges(inv.toolName, inv.result) ?? undefined,
            searchResultCount: inv.toolName === 'webSearch' ? getSearchResultCount(inv.result) : undefined,
            mutationSummary: getTaskMutationSummary(inv) ?? undefined,
            errorMessage,  // 🆕 传递错误信息
        })
    })

    // 如果正在加载但没有步骤，显示等待状态
    if (steps.length === 0 && isLoading) {
        steps.push({
            id: 'waiting',
            type: 'thinking',
            status: 'running',
            title: '正在处理...',
            timestamp: Date.now(),
        })
    }

    // 🆕 聚合相同的连续步骤（如多次 "Editing document" 合并为 "Edited document ×4"）
    const aggregatedSteps: (ExecutionStep & { count?: number })[] = []
    for (const step of steps) {
        const lastGroup = aggregatedSteps[aggregatedSteps.length - 1]
        // 只聚合同类型的工具调用步骤
        if (lastGroup &&
            lastGroup.toolName &&
            lastGroup.toolName === step.toolName &&
            lastGroup.title === step.title) {
            // 合并到同一组
            lastGroup.count = (lastGroup.count || 1) + 1
            // 更新状态为最新的（如果任何一个是 running，则显示 running）
            if (step.status === 'running') {
                lastGroup.status = 'running'
            } else if (step.status === 'error' && lastGroup.status !== 'running') {
                lastGroup.status = 'error'
            }
            // 累加 blockChanges
            if (step.blockChanges && lastGroup.blockChanges) {
                lastGroup.blockChanges.added += step.blockChanges.added
                lastGroup.blockChanges.removed += step.blockChanges.removed
            }
        } else {
            aggregatedSteps.push({ ...step, count: 1 })
        }
    }

    // 使用聚合后的步骤
    const displaySteps = aggregatedSteps.map(step => ({
        ...step,
        title: step.count && step.count > 1 && !step.mutationSummary ? `${step.title} ×${step.count}` : step.title
    }))

    // 自动滚动
    React.useEffect(() => {
        if (isExpanded && contentRef.current) {
            contentRef.current.scrollTop = contentRef.current.scrollHeight
        }
    }, [displaySteps.length, isExpanded])

    const hasRunningStep = displaySteps.some(s => s.status === 'running')
    const allCompleted = displaySteps.length > 0 && displaySteps.every(s => s.status === 'completed')

    const completedCount = displaySteps.filter(s => s.status === 'completed').length
    const totalCount = displaySteps.length

    return (
        <div className={cn(
            "rounded-md border mb-2 overflow-hidden",
            "transition-all duration-200",
            hasRunningStep
                ? "border-primary/30 bg-primary/5 dark:bg-primary/10"
                : allCompleted
                    ? "border-green-500/20 bg-green-500/5 dark:bg-green-500/10"
                    : "border-border/40 bg-muted/20"
        )}>
            {/* Header - 更紧凑 */}
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className={cn(
                    "flex items-center gap-1.5 w-full px-2.5 py-1.5",
                    "text-xs font-medium transition-colors hover:bg-muted/30"
                )}
            >
                <ChevronRight className={cn(
                    "h-3 w-3 shrink-0 transition-transform duration-150 text-muted-foreground",
                    isExpanded && "rotate-90"
                )} />
                <span className={cn(
                    "flex-1 text-left",
                    hasRunningStep ? "text-foreground" : "text-muted-foreground"
                )}>
                    {completedCount} / {totalCount} tasks done
                </span>
                {hasRunningStep && (
                    <Loader2 className="h-3 w-3 animate-spin text-primary" />
                )}
            </button>

            {/* Timeline Content - 更紧凑 */}
            <div className={cn(
                "overflow-hidden transition-all duration-200",
                isExpanded ? "max-h-[180px] opacity-100" : "max-h-0 opacity-0"
            )}>
                <div
                    ref={contentRef}
                    className="border-t border-border/20 max-h-[180px] overflow-y-auto"
                >
                    <div className="px-2.5 py-1.5 space-y-0.5">
                        {displaySteps.map((step, idx) => (
                            <ExecutionStepItem
                                key={step.id}
                                step={step}
                                isLast={idx === displaySteps.length - 1}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}

// 单个执行步骤 - Cascade 风格紧凑设计
function ExecutionStepItem({ step, isLast }: { step: ExecutionStep; isLast: boolean }) {
    // 判断是否为文档编辑工具
    const isDocumentEdit = step.toolName && ['patchDocument', 'manipulateDocument', 'updateDocumentContent'].includes(step.toolName)
    // 判断是否为搜索工具
    const isWebSearch = step.toolName === 'webSearch'

    // 文档编辑显示 - 参考 IDE Edited 组件风格
    if (isDocumentEdit) {
        return (
            <div className="flex flex-col gap-0.5 py-0.5">
                <div className="flex items-start gap-1.5">
                    {/* Status Icon - 与第一行居中对齐 */}
                    <div className="flex h-4 w-4 shrink-0 items-center justify-center mt-px">
                        {step.status === 'running' ? (
                            <Loader2 className="h-3 w-3 animate-spin text-primary" />
                        ) : step.status === 'completed' ? (
                            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : step.status === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                        ) : (
                            <Circle className="h-3 w-3 text-muted-foreground/50" />
                        )}
                    </div>

                    {/* Content - IDE Edited 风格 */}
                    <div className="flex-1 flex items-center gap-1.5 min-w-0 text-xs">
                        <span className={cn(
                            "shrink-0",
                            step.status === 'running' ? "text-foreground" :
                                step.status === 'error' ? "text-red-500" : "text-muted-foreground"
                        )}>
                            {step.status === 'error' ? 'Edit Failed' : 'Edited'}
                        </span>

                        {/* 文档名称 - 灰色显示，末尾截断 */}
                        {step.detail && step.status !== 'error' && (
                            <span className="text-muted-foreground/70 truncate">
                                {step.detail}
                            </span>
                        )}

                        {/* 增删数量 - +N -N 格式 */}
                        {step.blockChanges && step.status === 'completed' && (
                            <span className="flex items-center gap-1 font-medium shrink-0 ml-auto">
                                {step.blockChanges.added > 0 && (
                                    <span className="text-green-500">+{step.blockChanges.added}</span>
                                )}
                                {step.blockChanges.removed > 0 && (
                                    <span className="text-red-500">-{step.blockChanges.removed}</span>
                                )}
                            </span>
                        )}
                    </div>
                </div>

                {/* 🆕 错误信息显示 */}
                {step.status === 'error' && step.errorMessage && (
                    <div className="ml-5.5 pl-0.5 text-xs text-red-500/80 bg-red-500/5 rounded px-1.5 py-0.5 border border-red-500/10">
                        {step.errorMessage}
                    </div>
                )}
            </div>
        )
    }

    // 搜索工具显示 - 整体连续文本，换行显示
    if (isWebSearch) {
        return (
            <div className="flex flex-col gap-0.5 py-0.5">
                <div className="flex items-start gap-1.5">
                    {/* Status Icon - 与第一行居中对齐 */}
                    <div className="flex h-4 w-4 shrink-0 items-center justify-center mt-px">
                        {step.status === 'running' ? (
                            <Loader2 className="h-3 w-3 animate-spin text-primary" />
                        ) : step.status === 'completed' ? (
                            <Globe className="h-3.5 w-3.5 text-green-500" />
                        ) : step.status === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                        ) : (
                            <Circle className="h-3 w-3 text-muted-foreground/50" />
                        )}
                    </div>

                    {/* Content - 连续文本换行显示 */}
                    <div className="flex-1 min-w-0 text-xs">
                        {step.status === 'error' ? (
                            <span className="text-red-500">Search Failed</span>
                        ) : (
                            <SearchStepDisplay status={step.status} resultCount={step.searchResultCount} />
                        )}
                        {step.detail && step.status !== 'error' && (
                            <span className={cn(
                                "text-muted-foreground/60 ml-1",
                                step.status === 'running' && "text-foreground/70"
                            )}>
                                for "{step.detail}"
                            </span>
                        )}
                    </div>
                </div>

                {/* 🆕 错误信息显示 */}
                {step.status === 'error' && step.errorMessage && (
                    <div className="ml-5.5 pl-0.5 text-xs text-red-500/80 bg-red-500/5 rounded px-1.5 py-0.5 border border-red-500/10">
                        {step.errorMessage}
                    </div>
                )}
            </div>
        )
    }

    // 默认显示 - 其他工具
    return (
        <div className="flex flex-col gap-0.5 py-0.5">
            <div className="flex items-center gap-1.5">
                {/* Status Icon - 更小更精致 */}
                <div className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {step.status === 'running' ? (
                        <Loader2 className="h-3 w-3 animate-spin text-primary" />
                    ) : step.status === 'completed' ? (
                        <CheckCircle className="h-3.5 w-3.5 text-green-500" />
                    ) : step.status === 'error' ? (
                        <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                    ) : (
                        <Circle className="h-3 w-3 text-muted-foreground/50" />
                    )}
                </div>

                {/* Content - 单行紧凑 */}
                <span className={cn(
                    "text-xs truncate",
                    step.status === 'running' ? "text-foreground" :
                        step.status === 'completed' ? "text-muted-foreground" :
                            step.status === 'error' ? "text-red-500" :
                                "text-muted-foreground/70"
                )}>
                    {step.status === 'error' ? `${step.title} 失败` : step.title}
                    {step.detail && step.status !== 'error' && (
                        <span className="text-muted-foreground/50 ml-1">
                            {step.detail}
                        </span>
                    )}
                </span>
                {step.mutationSummary && step.status !== 'error' && (
                    <TaskMutationCounts summary={step.mutationSummary} />
                )}
            </div>

            {/* 🆕 错误信息显示 */}
            {step.status === 'error' && step.errorMessage && (
                <div className="ml-5.5 pl-0.5 text-xs text-red-500/80 bg-red-500/5 rounded px-1.5 py-0.5 border border-red-500/10">
                    {step.errorMessage}
                </div>
            )}
        </div>
    )
}

// 格式化工具参数为可读文本
function formatToolArgs(toolName: string, args: Record<string, any>, result?: any): string {
    switch (toolName) {
        case 'previewAiEngineeringTaskProposal':
        case 'confirmAiEngineeringTaskProposal':
        case 'createTask':
            return args.title || '新任务'
        case 'deleteTask':
            return args.taskTitle || '任务'
        case 'searchDocuments':
            return args.query || '搜索'
        case 'readDocumentContent':
            return args.docTitle || args.docId || '文档'
        case 'updateDocumentContent':
        case 'patchDocument':
        case 'manipulateDocument':
            return args.docTitle || args.docId || '文档'
        case 'generateAndWrite':
            return args.topic || '生成内容'
        case 'updateProjectDraft':
            const fieldNames: Record<string, string> = {
                name: '项目名称', description: '项目描述', clientName: '客户名称', startDate: '开始日期',
            }
            return `${fieldNames[args.field] || args.field}: ${args.value}`
        case 'navigateTo':
            const destNames: Record<string, string> = {
                projects: '项目列表', documents: '文档中心',
            }
            return destNames[args.destination] || args.destination
        case 'fillForm':
            return args.fields?.map((f: any) => f.name).join(', ') || '表单字段'
        default:
            return ''
    }
}

// 获取文档编辑的 block 变化数据
function getBlockChanges(toolName: string, result?: any): { added: number; removed: number } | null {
    if (!result) return null

    // 文档编辑工具
    if (['patchDocument', 'manipulateDocument', 'updateDocumentContent'].includes(toolName)) {
        // 尝试从 result 中获取变化数据
        if (result.blocksAdded !== undefined || result.blocksRemoved !== undefined) {
            return {
                added: result.blocksAdded || 0,
                removed: result.blocksRemoved || 0,
            }
        }
        // 如果没有详细数据，显示默认值
        if (result.success) {
            return { added: 1, removed: 0 }
        }
    }
    return null
}

// 工具调用结果类型
interface ToolInvocation {
    toolCallId?: string
    toolName: string
    args: Record<string, any>
    result?: any
    state: 'pending' | 'result'
}

type BlueprintPhasePreview = {
    tasks?: unknown[]
}

function getBlueprintPhasePreview(value: unknown): BlueprintPhasePreview[] {
    if (!Array.isArray(value)) {
        return []
    }

    return value.map((phase) => {
        if (!phase || typeof phase !== 'object' || Array.isArray(phase)) {
            return {}
        }

        const tasks = (phase as { tasks?: unknown }).tasks
        return {
            tasks: Array.isArray(tasks) ? tasks : [],
        }
    })
}

interface ChatMessage {
    id: string
    role: 'user' | 'assistant'
    content: string
    toolInvocations?: ToolInvocation[]
    // 🆕 智能体身份信息
    agentId?: string
    agentName?: string
    agentIcon?: string
    showAgentIdentity?: boolean
    // 🆕 AI 思考过程（Qwen Thinking Mode）
    reasoning?: string
}



// 项目草稿更新成功提示组件
function ProjectDraftUpdateCard({ field, value, reason }: { field: string; value?: any; reason?: string }) {
    const fieldNames: Record<string, string> = {
        name: '项目名称',
        description: '项目描述',
        clientName: '客户名称',
        startDate: '开始日期',
    }

    // 格式化显示值
    const formatValue = (val: any): string => {
        if (val === null || val === undefined || val === '') return '(空)'
        if (typeof val === 'number') return `¥${val.toLocaleString()}`
        if (typeof val === 'string' && val.length > 30) return val.slice(0, 30) + '...'
        return String(val)
    }

    return (
        <div className="rounded-lg border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 p-2.5">
            <div className="flex items-start gap-2">
                <span className="text-base shrink-0">📝</span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm text-blue-700 dark:text-blue-400">
                        <span className="font-medium">已更新字段:</span>{' '}
                        <span className="text-blue-600 dark:text-blue-300">{fieldNames[field] || field}</span>
                        {value !== undefined && (
                            <>
                                {' → '}
                                <span className="font-mono text-xs bg-blue-100 dark:bg-blue-900/50 px-1.5 py-0.5 rounded">
                                    {formatValue(value)}
                                </span>
                            </>
                        )}
                    </p>
                    {reason && (
                        <p className="text-xs text-muted-foreground mt-1">
                            {reason}
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

// 工具执行摘要组件 - 简短描述已执行的操作
function ToolExecutionSummary({
    toolName,
    args,
    result
}: {
    toolName: string
    args?: Record<string, any>
    result?: any
}) {
    // 根据工具名生成简短描述
    const getSummary = () => {
        switch (toolName) {
            case 'previewAiEngineeringTaskProposal':
                return { icon: '🧩', text: `已生成研发提案: ${args?.title || '新任务'}`, color: 'text-amber-600' }
            case 'confirmAiEngineeringTaskProposal':
            case 'createTask':
                return { icon: '✅', text: `已新建任务: ${args?.title || '新任务'}`, color: 'text-green-600' }
            case 'updateTask':
            case 'updateTaskSchedule':
                return { icon: '✏️', text: '已更新任务', color: 'text-amber-600' }
            case 'applyTaskScheduleShift':
                return { icon: '🗓️', text: '已更新任务排期', color: 'text-amber-600' }
            case 'batchManageTasks':
                return { icon: '📋', text: '已批量管理任务', color: 'text-amber-600' }
            case 'deleteTask':
                return { icon: '🗑️', text: `已删除任务: ${args?.title || args?.taskTitle || '任务'}`, color: 'text-red-600' }
            case 'searchDocuments':
                return { icon: '🔍', text: `已搜索: ${args?.query || '文档'}`, color: 'text-purple-600' }
            case 'listProjects':
                return { icon: '📁', text: '已获取项目列表', color: 'text-blue-600' }
            case 'updateDocumentContent':
                const op = { replace: '替换', append: '追加', insert: '插入' }[args?.operation as string] || '更新'
                return { icon: '✏️', text: `已${op}文档内容`, color: 'text-green-600' }
            case 'generateAndWrite':
                return { icon: '📝', text: `已生成并写入: ${args?.topic || '内容'}`, color: 'text-amber-600' }
            case 'navigateTo':
                const dest = { projects: '项目', documents: '文档' }[args?.destination as string] || args?.destination
                return { icon: '🚀', text: `已跳转到${dest}`, color: 'text-purple-600' }
            case 'updateProjectDraft':
                return { icon: '📋', text: `已更新: ${args?.field || '字段'}`, color: 'text-blue-600' }
            default:
                return { icon: '⚡', text: `已执行: ${toolName}`, color: 'text-gray-600' }
        }
    }

    const summary = getSummary()
    const mutationSummary = getTaskMutationSummary({ toolName, args, result, state: 'result' })

    return (
        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/50 text-xs">
            <span>{summary.icon}</span>
            <span className={cn("font-medium", summary.color)}>{summary.text}</span>
            {mutationSummary && <TaskMutationCounts summary={mutationSummary} />}
            {result?.success === false && (
                <span className="text-red-500 ml-1">失败</span>
            )}
        </div>
    )
}

// 导航成功提示组件
function NavigationCard({ destination }: { destination: string }) {
    return (
        <div className="rounded-lg border border-purple-200 bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950/20 dark:to-pink-950/20 p-3">
            <div className="flex items-center gap-2">
                <Navigation className="h-5 w-5 text-purple-600" />
                <p className="text-sm font-medium text-purple-700 dark:text-purple-400">
                    正在跳转到{destination}...
                </p>
            </div>
        </div>
    )
}

// 文档更新成功提示组件
function DocumentUpdateCard({ operation, thought, onUndo }: { operation: string; thought?: string; onUndo?: () => void }) {
    const operationText = {
        replace: '替换',
        append: '追加',
        insert: '插入',
    }[operation] || operation

    return (
        <div className="rounded-lg border border-green-200 bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950/20 dark:to-emerald-950/20 p-2.5">
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                    <span className="text-base shrink-0">✏️</span>
                    <div>
                        <p className="text-sm text-green-700 dark:text-green-400">
                            <span className="font-medium">文档已修改</span>
                            <span className="text-green-600/70 dark:text-green-400/70 ml-1">
                                ({operationText})
                            </span>
                        </p>
                        {thought && (
                            <p className="text-[13px] leading-6 text-zinc-800 dark:text-zinc-200 mt-1">
                                {thought}
                            </p>
                        )}
                    </div>
                </div>
                {onUndo && (
                    <button
                        onClick={onUndo}
                        className="text-xs text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 underline underline-offset-2 shrink-0"
                    >
                        撤销
                    </button>
                )}
            </div>
        </div>
    )
}

// 快捷指令配置
const QUICK_ACTIONS: Record<AiContextType, { label: string; message: string }[]> = {
    project: [
        { label: '未完成任务', message: '还有哪些未完成任务？' },
        { label: '新建任务', message: '帮我新建一个任务' },
        { label: '项目进度', message: '当前项目进度如何？' },
    ],
    doc: [
        { label: '添加项目总结', message: '在文档中添加项目进度总结' },
        { label: '润色内容', message: '帮我润色文档内容' },
        { label: '扩写内容', message: '帮我扩写这段内容' },
    ],
    client: [
        { label: '查看联系人', message: '这个客户的联系人是谁？' },
        { label: '添加联系人', message: '给这个客户添加一个联系人' },
        { label: '关联项目', message: '这个客户有哪些项目？' },
    ],
    clients: [
        { label: '新建客户', message: '新建一个客户' },
        { label: '查看客户', message: '列出所有客户' },
        { label: '搜索客户', message: '搜索客户' },
    ],
    global: [
        { label: '新建项目', message: '新建一个项目' },
        { label: '查看项目', message: '列出所有项目' },
        { label: '新建文档', message: '新建一个文档' },
    ],
    planning: [
        { label: '生成蓝图', message: '请项目经理根据项目描述生成项目蓝图' },
        { label: '添加阶段', message: '请项目经理添加一个新的项目阶段' },
        { label: '细化任务', message: '请项目经理细化当前的任务分解' },
        { label: '检查风险', message: '请项目经理检查当前项目风险和下一步动作' },
    ],
}

// AI 上下文配置
const AI_CONTEXT_CONFIG = {
    project: {
        label: '项目助手',
        icon: FolderKanban,
        color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    },
    doc: {
        label: '文档助手',
        icon: FileText,
        color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    },
    client: {
        label: '客户助手',
        icon: Building2,
        color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    },
    clients: {
        label: '客户管理',
        icon: Users,
        color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    },
    global: {
        label: '通用助手',
        icon: Globe,
        color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400',
    },
    planning: {
        label: '项目经理',
        icon: FolderKanban,
        color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400',
    },
} as const

function isPlanningContinuationMessage(message: string) {
    const normalized = message.trim().toLowerCase()
    if (!normalized) {
        return true
    }

    return /继续|规划|蓝图|项目|阶段|任务|结构|拆解|补齐|调整|修改|写入|应用|落库|创建项目|确认创建|暂停|停止|放弃|resume|continue|blueprint|planning|project|phase|task|apply/.test(normalized)
}

export function AIPanel() {
    const {
        aiPanelOpen, aiPanelWidth, toggleAIPanel, setAIPanelWidth,
        aiContext, contextId, contextData, selectedRegion, setSelectedRegion,
        selectedModel, setSelectedModel, // 保留旧版以兼容
        operationScope,
        activeContext, setActiveContext,
        activeAgent, agentNames, setAgentName, getAgentDisplayName,
        pendingAiMessage, pendingAiIdentity, setPendingAiMessage, setPendingAiIdentity,
        getCurrentWorkspaceId
    } = useUIStore()
    const planningSession = usePlanningSessionStore((state) => state.session)
    const pausePlanningSession = usePlanningSessionStore((state) => state.pauseSession)
    const [planningInterruptRequest, setPlanningInterruptRequest] = React.useState<{
        messageContent: string
        isHidden: boolean
        agentIdentityOverride: ChatAgentIdentity | null
    } | null>(null)
    const pathname = usePathname() // 当前页面路径
    const searchParams = useSearchParams() // 当前查询参数
    const router = useRouter() // 用于导航
    const [isResizing, setIsResizing] = React.useState(false)
    const panelRef = React.useRef<HTMLDivElement>(null)
    const messagesEndRef = React.useRef<HTMLDivElement>(null)

    // 监听 AI 助手触发事件
    React.useEffect(() => {
        const unsubscribe = onTriggerAiAgent((payload: TriggerAiAgentEvent) => {
            const { command, text, mode = 'chat' } = payload

            // 1. 确保面板打开
            if (!aiPanelOpen) {
                toggleAIPanel()
            }

            // 2. 构建提示词
            let prompt = ''
            switch (command) {
                case 'polish':
                    prompt = `请帮我润色这段内容：\n\n${text}`
                    break
                case 'translate':
                    prompt = `请将这段内容翻译成英文：\n\n${text}`
                    break
                case 'expand':
                    prompt = `请帮我扩写这段内容：\n\n${text}`
                    break
                case 'shorten':
                    prompt = `请帮我精简这段内容：\n\n${text}`
                    break
                case 'generate_image':
                    prompt = `请根据这段文字生成一张图片：\n\n${text}`
                    break
                default:
                    prompt = `${command}：\n\n${text}`
            }

            // 3. 执行操作
            if (mode === 'execute') {
                // 需要确保组件已挂载且 sendMessage 可用
                // 使用 setTimeout 确保状态更新
                setTimeout(() => {
                    sendMessage(prompt)
                }, 100)
            } else {
                setInput(prompt)
                // 聚焦输入框
                setTimeout(() => {
                    textareaRef.current?.focus()
                }, 100)
            }
        })

        return () => {
            unsubscribe()
        }
    }, [aiPanelOpen, toggleAIPanel])

    // 监听 AI 设置变更，同步到 store
    React.useEffect(() => {
        const handleSettingsChange = () => {
            try {
                const saved = localStorage.getItem('hymind_ai_names')
                if (saved) {
                    const parsed = JSON.parse(saved)
                    // 映射关系：settings中的key -> store中的AgentType
                    if (parsed.assistant) setAgentName('personal', parsed.assistant)
                    if (parsed.project) setAgentName('project', parsed.project)
                    if (parsed.legal) setAgentName('legal', parsed.legal)
                    // 注意：store 中暂时没有 ops 类型，暂不处理
                }
            } catch (e) {
                console.error('Failed to sync AI names', e)
            }
        }

        window.addEventListener('ai-settings-changed', handleSettingsChange)
        // 初始化加载
        handleSettingsChange()

        return () => window.removeEventListener('ai-settings-changed', handleSettingsChange)
    }, [setAgentName])

    // Hydration 安全：mounted 后才显示动态内容
    const [isMounted, setIsMounted] = React.useState(false)
    React.useEffect(() => {
        setIsMounted(true)
    }, [])

    // 修改昵称 Dialog 状态
    const [isNicknameDialogOpen, setIsNicknameDialogOpen] = React.useState(false)
    const [nicknameInput, setNicknameInput] = React.useState('')

    // Simple chat state
    const [messages, setMessages] = React.useState<ChatMessage[]>([])
    const [input, setInput] = React.useState('')
    const [isLoading, setIsLoading] = React.useState(false)
    const [error, setError] = React.useState<Error | null>(null)

    // 🛑 AbortController for stopping AI requests
    const abortControllerRef = React.useRef<AbortController | null>(null)

    // 指令联想状态
    const [commandSelectedIndex, setCommandSelectedIndex] = React.useState(0)
    const { executeCommand } = useCommandExecution()

    // 文件上传状态
    const [attachedFiles, setAttachedFiles] = React.useState<ProcessedFile[]>([])
    const [isDragging, setIsDragging] = React.useState(false)
    const fileInputRef = React.useRef<HTMLInputElement>(null)

    // 文档写入状态（用于显示状态行）
    const [isWritingToDoc, setIsWritingToDoc] = React.useState(false)

    // @ Mention 状态
    const [mentionState, setMentionState] = React.useState<{
        isOpen: boolean
        query: string
        startIndex: number
    }>({ isOpen: false, query: '', startIndex: -1 })
    const [mentionSelectedIndex, setMentionSelectedIndex] = React.useState(0)
    const [mentionedEntities, setMentionedEntities] = React.useState<MentionEntity[]>([])
    const [mentionResults, setMentionResults] = React.useState<MentionEntity[]>([])
    const textareaRef = React.useRef<HTMLTextAreaElement>(null)
    const lastOperationScopeRef = React.useRef<OperationScope | null>(null)

    // @Agent 选择状态
    const [agentMenuState, setAgentMenuState] = React.useState<{
        isOpen: boolean
        query: string
        startIndex: number
    }>({ isOpen: false, query: '', startIndex: -1 })
    const [agentSelectedIndex, setAgentSelectedIndex] = React.useState(0)
    const [agentItemsCount, setAgentItemsCount] = React.useState(0)
    const isSelectingMentionRef = React.useRef(false) // 用于阻止选择时发送消息

    // 快捷码状态 (t1, p1, d1 等)
    const [shortcodeState, setShortcodeState] = React.useState<{
        isOpen: boolean
        shortcodeType: 't' | 'p' | 'd' | null
        number: string
        startIndex: number
    }>({ isOpen: false, shortcodeType: null, number: '', startIndex: -1 })
    const [shortcodeSelectedIndex, setShortcodeSelectedIndex] = React.useState(0)
    const setActiveAgent = useUIStore((s) => s.setActiveAgent)

    // 处理模板选择
    const handleTemplateSelect = React.useCallback((templateId: string) => {
        const template = DOCUMENT_TEMPLATES.find(t => t.id === templateId)
        if (template) {
            // 触发文档更新事件
            setIsWritingToDoc(true)
            emitEditorChange({ operation: 'replace', content: template.content || '' })
            setTimeout(() => setIsWritingToDoc(false), 1500)

            // 添加确认消息
            const confirmMessage: ChatMessage = {
                id: Date.now().toString(),
                role: 'assistant',
                content: `✅ 已插入「${template.name}」模板，请根据需要修改内容。`,
            }
            setMessages(prev => [...prev, confirmMessage])
        }
    }, [])


    // 处理文件选择
    const handleFileSelect = async (files: FileList | null) => {
        if (!files || files.length === 0) return

        for (const file of Array.from(files)) {
            try {
                const processed = await processFile(file)
                setAttachedFiles(prev => [...prev, processed])

            } catch (err) {
                console.error('File processing error:', err)
            }
        }
    }

    // 移除附件
    const handleRemoveFile = (id: string) => {
        setAttachedFiles(prev => prev.filter(f => f.id !== id))
    }

    // 拖拽事件处理
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(true)
    }

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(false)
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(false)
        handleFileSelect(e.dataTransfer.files)
    }

    const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const value = e.target.value
        const cursorPos = e.target.selectionStart || 0
        console.log('⌨️ AI输入框变化:', value)
        setInput(value)

        // 输入变化时重置指令选中索引
        setCommandSelectedIndex(0)

        // 优先检测快捷码 (t1, p1, d1 等)
        const shortcodeTrigger = detectShortcodeTrigger(value, cursorPos)
        const currentWorkspaceId = getCurrentWorkspaceId()
        console.log('🔍 快捷码检测:', { value, cursorPos, shortcodeTrigger, workspaceId: currentWorkspaceId })

        if (shortcodeTrigger.isTriggered && shortcodeTrigger.shortcodeType) {
            console.log('✅ 触发快捷码菜单:', shortcodeTrigger)
            setShortcodeState({
                isOpen: true,
                shortcodeType: shortcodeTrigger.shortcodeType,
                number: shortcodeTrigger.number,
                startIndex: shortcodeTrigger.startIndex
            })
            setShortcodeSelectedIndex(0)
            // 关闭其他菜单
            setMentionState({ isOpen: false, query: '', startIndex: -1 })
            setAgentMenuState({ isOpen: false, query: '', startIndex: -1 })
            return
        } else {
            setShortcodeState({ isOpen: false, shortcodeType: null, number: '', startIndex: -1 })
        }

        // 检测 @ 触发 - 统一使用分类引用菜单
        const mentionTrigger = detectMentionTrigger(value, cursorPos)
        if (mentionTrigger.isTriggered) {
            // 显示分类引用菜单（包含 Agent、项目、文档、任务）
            setAgentMenuState({
                isOpen: true,
                query: mentionTrigger.query,
                startIndex: mentionTrigger.startIndex
            })
            setAgentSelectedIndex(0)
            setMentionState({ isOpen: false, query: '', startIndex: -1 })
        } else {
            setMentionState({ isOpen: false, query: '', startIndex: -1 })
            setAgentMenuState({ isOpen: false, query: '', startIndex: -1 })
        }
    }

    // 处理指令选中
    const handleCommandSelect = (command: Command) => {
        executeCommand(command.action)
        setInput('')
        setCommandSelectedIndex(0)
    }

    // 处理快捷码选中
    const handleShortcodeSelect = (entity: MentionEntity) => {
        if (!textareaRef.current) return

        const cursorPos = textareaRef.current.selectionStart || input.length
        const { newText, newCursorPosition } = insertShortcode(
            input,
            cursorPos,
            entity,
            shortcodeState.startIndex
        )

        setInput(newText)
        setMentionedEntities(prev => [...prev, entity])
        setShortcodeState({ isOpen: false, shortcodeType: null, number: '', startIndex: -1 })

        // 恢复焦点并设置光标位置
        setTimeout(() => {
            if (textareaRef.current) {
                textareaRef.current.focus()
                textareaRef.current.setSelectionRange(newCursorPosition, newCursorPosition)
            }
        }, 0)
    }

    // 处理 @ mention 选中
    const handleMentionSelect = (entity: MentionEntity) => {
        if (!textareaRef.current) return

        const cursorPos = textareaRef.current.selectionStart || input.length
        const { newText, newCursorPosition } = insertMention(
            input,
            cursorPos,
            entity,
            mentionState.startIndex
        )

        setInput(newText)
        setMentionedEntities(prev => [...prev, entity])
        setMentionState({ isOpen: false, query: '', startIndex: -1 })

        // 恢复焦点并设置光标位置
        setTimeout(() => {
            if (textareaRef.current) {
                textareaRef.current.focus()
                textareaRef.current.setSelectionRange(newCursorPosition, newCursorPosition)
            }
        }, 0)
    }

    // 关闭 mention 菜单
    const closeMentionMenu = () => {
        setMentionState({ isOpen: false, query: '', startIndex: -1 })
    }

    // 处理分类菜单选择 - 插入 @名称 文本（不切换角色）
    const handleCategorizedMentionSelect = (item: MentionItem) => {
        // 在光标位置插入 @名称
        if (agentMenuState.startIndex >= 0) {
            const beforeAt = input.slice(0, agentMenuState.startIndex)
            const afterQuery = input.slice(agentMenuState.startIndex + agentMenuState.query.length + 1) // +1 for @
            const insertText = `@${item.name} `
            const newText = beforeAt + insertText + afterQuery
            const newCursorPosition = beforeAt.length + insertText.length

            setInput(newText)

            // 可解析的引用项需要进入 mentionedEntities，发送时再转成 mention markdown
            if (
                item.type === 'agent'
                || item.type === 'project'
                || item.type === 'document'
                || item.type === 'task'
                || item.type === 'member'
                || item.type === 'client'
            ) {
                const entity: MentionEntity = {
                    id: item.id,
                    type: item.type,
                    name: item.name,
                    metadata: item.metadata
                }
                setMentionedEntities(prev => {
                    const exists = prev.some(current => current.type === entity.type && current.id === entity.id)
                    return exists ? prev : [...prev, entity]
                })
            }

            // 恢复焦点并设置光标位置
            setTimeout(() => {
                if (textareaRef.current) {
                    textareaRef.current.focus()
                    textareaRef.current.setSelectionRange(newCursorPosition, newCursorPosition)
                }
            }, 0)
        }

        // 关闭菜单
        setAgentMenuState({ isOpen: false, query: '', startIndex: -1 })
    }

    // 关闭分类菜单
    const closeCategorizedMenu = () => {
        setAgentMenuState({ isOpen: false, query: '', startIndex: -1 })
    }

    // 处理键盘事件，支持 Ctrl+Enter 发送、@ mention 导航和指令导航
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        // 快捷码菜单导航（最高优先级）
        if (shortcodeState.isOpen) {
            if (e.key === 'ArrowUp') {
                e.preventDefault()
                setShortcodeSelectedIndex(prev => Math.max(0, prev - 1))
                return
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault()
                setShortcodeSelectedIndex(prev => prev + 1)
                return
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                e.stopPropagation()
                // 设置标志阻止发送消息
                isSelectingMentionRef.current = true
                // 触发选择
                const menuElement = document.querySelector(`[data-shortcode-index="${shortcodeSelectedIndex}"]`) as HTMLButtonElement
                if (menuElement) {
                    menuElement.click()
                }
                // 延迟重置标志
                setTimeout(() => {
                    isSelectingMentionRef.current = false
                }, 100)
                return
            }
            if (e.key === 'Escape') {
                e.preventDefault()
                setShortcodeState({ isOpen: false, shortcodeType: null, number: '', startIndex: -1 })
                return
            }
        }

        // 分类引用菜单导航（第二优先级）
        if (agentMenuState.isOpen) {
            if (agentItemsCount > 0) {
                if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setAgentSelectedIndex(prev =>
                        prev <= 0 ? agentItemsCount - 1 : prev - 1
                    )
                    return
                }
                if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setAgentSelectedIndex(prev =>
                        prev >= agentItemsCount - 1 ? 0 : prev + 1
                    )
                    return
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault()
                    e.stopPropagation()
                    // 设置标志阻止发送消息
                    isSelectingMentionRef.current = true
                    // 触发选择 - 通过模拟点击当前选中项
                    const menuElement = document.querySelector(`[data-index="${agentSelectedIndex}"]`) as HTMLButtonElement
                    if (menuElement) {
                        menuElement.click()
                    }
                    // 延迟重置标志
                    setTimeout(() => {
                        isSelectingMentionRef.current = false
                    }, 100)
                    return
                }
            }
            // 菜单打开时，Enter/Tab/Escape 都要阻止默认行为
            if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                e.stopPropagation()
                return
            }
            if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                closeCategorizedMenu()
                return
            }
        }

        // @ Mention 菜单导航
        if (mentionState.isOpen && mentionResults.length > 0) {
            if (e.key === 'ArrowUp') {
                e.preventDefault()
                setMentionSelectedIndex(prev =>
                    prev <= 0 ? mentionResults.length - 1 : prev - 1
                )
                return
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault()
                setMentionSelectedIndex(prev =>
                    prev >= mentionResults.length - 1 ? 0 : prev + 1
                )
                return
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                const selectedEntity = mentionResults[mentionSelectedIndex]
                if (selectedEntity) {
                    handleMentionSelect(selectedEntity)
                }
                return
            }
            if (e.key === 'Escape') {
                e.preventDefault()
                closeMentionMenu()
                return
            }
        } else if (mentionState.isOpen) {
            // 菜单打开但没有结果时，Escape 关闭菜单
            if (e.key === 'Escape') {
                e.preventDefault()
                closeMentionMenu()
                return
            }
        }

        const suggestions = matchCommands(input)

        // 如果有指令建议，处理导航键
        if (suggestions.length > 0 && !mentionState.isOpen) {
            if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCommandSelectedIndex(prev =>
                    prev <= 0 ? suggestions.length - 1 : prev - 1
                )
                return
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCommandSelectedIndex(prev =>
                    prev >= suggestions.length - 1 ? 0 : prev + 1
                )
                return
            }
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                e.preventDefault()
                handleCommandSelect(suggestions[commandSelectedIndex])
                return
            }
            if (e.key === 'Tab') {
                e.preventDefault()
                handleCommandSelect(suggestions[commandSelectedIndex])
                return
            }
            if (e.key === 'Escape') {
                setInput('')
                return
            }
        }

        // Enter 发送消息，Shift+Enter 换行
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            // 检查是否正在选择 mention，如果是则不发送
            if (!isLoading && !isSelectingMentionRef.current) {
                sendMessage(input)
            }
        }
    }

    // 发送消息的核心函数
    // isHidden: 是否为隐式消息（不显示用户消息，只显示 AI 回复）
    const sendMessage = async (
        messageContent: string,
        isHidden: boolean = false,
        agentIdentityOverride: ChatAgentIdentity | null = null
    ) => {
        if ((!messageContent.trim() && attachedFiles.length === 0) || isLoading) {
            return
        }

        const isPlanningActive = Boolean(
            planningSession
            && planningSession.status !== 'PAUSED'
            && planningSession.status !== 'APPLIED'
            && planningSession.status !== 'DISCARDED'
            && planningSession.status !== 'IDLE'
        )
        if (
            !isHidden
            && isPlanningActive
            && !isPlanningContinuationMessage(messageContent)
        ) {
            setPlanningInterruptRequest({
                messageContent,
                isHidden,
                agentIdentityOverride,
            })
            window.dispatchEvent(new CustomEvent('planning-session-interrupt-requested', {
                detail: {
                    reason: '当前项目规划尚未完成。建议先暂停当前规划，或新开一个对话处理其他工作，之后再回来继续。',
                    source: 'chat-submit',
                },
            }))
            return
        }

        // 构建消息内容（包含附件）
        let fullContent = messageContent.trim()
        const imageAttachments: { type: 'image'; url: string }[] = []
        const explicitAiMemberIdentity = preferChatAgentIdentity(
            getMentionedAiMemberIdentity(mentionedEntities),
            agentIdentityOverride
        )

        // 🎯 上下文注入：将 @mentioned 实体转换为上下文块
        let hasNewMention = false
        // 保存用于显示的消息（带 Markdown mention 格式）
        let displayContent = fullContent


        // 🎯 上下文注入策略：explicit (mention) > implicit (active tab) > history (sticky)

        let contextToInject = null

        if (mentionedEntities.length > 0) {
            // 1. 显式 Mention：最高优先级
            const contextBlocks = mentionedEntities.map(entityToContext)
            const contextPrefix = serializeContext(contextBlocks)
            // 发送给 AI 的消息：上下文 + 原始文本（@Name 格式）
            fullContent = contextPrefix + fullContent
            // 显示给用户的消息：转换 @Name 为 Markdown 链接（用于渲染 MentionChip）
            displayContent = convertMentionsToMarkdown(displayContent, mentionedEntities)
            console.log('[AI Panel] Context injected (Explicit):', { entities: mentionedEntities.length, contextBlocks })
            hasNewMention = true

            // 📌 更新 UIStore 的 activeContext (用于 Sticky 效果，但优先级低于 Active Tab)
            const lastEntity = mentionedEntities[mentionedEntities.length - 1]
            if (lastEntity.type === 'project' || lastEntity.type === 'document') {
                setActiveContext({
                    type: lastEntity.type === 'document' ? 'doc' : 'project',
                    id: lastEntity.id,
                    name: lastEntity.name,
                    updatedAt: Date.now(),
                })
            }
        } else {
            // 2. 隐式 Active Tab Context：如果没有显式 Mention，则注入当前 URL 视图的上下文
            // 这是 "Browser-native proactive context" 的核心实现
            // 从 URL 参数获取当前视图信息
            const currentView = searchParams.get('view')
            const currentId = searchParams.get('id')

            if (currentView && currentId) {
                // 仅注入文档和项目类型的视图上下文
                if (currentView === 'doc') {
                    contextToInject = {
                        type: 'doc',
                        id: currentId,
                        name: '当前文档'  // 实际名称会从 contextData 获取
                    }
                } else if (currentView === 'project') {
                    contextToInject = {
                        type: 'project',
                        id: currentId,
                        name: '当前项目'  // 实际名称会从 contextData 获取
                    }
                }
            }

            // 如果此时还没有 URL Context，才考虑使用 sticky activeContext (Context Glue)
            // 但用户明确要求 "always knows which page the user is actively operating on"，
            // 所以 ActiveTab 应该覆盖旧的 Sticky Context，除非我们想支持 "跨 Tab 问答"
            // 目前策略：Active Tab 优先。如果 Active Tab 是 Dashboard (无特定上下文)，则可以使用 Sticky Context?
            // 简单起见，且符合 "Fix AI Document Context" 目标，我们优先注入 Active Tab。

            if (contextToInject) {
                const implicitContext = `<active_context type="${contextToInject.type}" id="${contextToInject.id}" name="${contextToInject.name}" />\n\n`
                fullContent = implicitContext + fullContent
                console.log('[AI Panel] Context injected (Implicit/Tab):', contextToInject)
            } else if (activeContext) {
                // 3. Fallback to Sticky Context (if Active Tab has no context, e.g. Dashboard)
                const contextAge = Date.now() - activeContext.updatedAt
                const isExpired = contextAge > 10 * 60 * 1000 // 10分钟过期
                if (!isExpired) {
                    const implicitContext = `<active_context type="${activeContext.type}" id="${activeContext.id}" name="${activeContext.name}" />\n\n`
                    fullContent = implicitContext + fullContent
                    console.log('[AI Panel] Context injected (Sticky):', activeContext)
                }
            }
        }

        // 处理附件
        for (const file of attachedFiles) {
            if (file.type === 'image') {
                // 图片作为多模态附件
                imageAttachments.push({ type: 'image', url: file.content })
            } else if (file.type === 'excel' || file.type === 'csv') {
                // 表格数据添加到消息
                fullContent += `\n\n[附件: ${file.name}]\n表格数据:\n${file.content}`
            } else if (file.type === 'text' || file.type === 'word') {
                // 文本/Word 内容添加到消息
                fullContent += `\n\n[附件: ${file.name}]\n${file.content}`
            }
        }

        // 用于显示的用户消息（不包含系统上下文，只显示用户输入的内容 + mention 渲染）
        const userMessage: ChatMessage = {
            id: Date.now().toString(),
            role: 'user',
            content: displayContent || '请分析这些文件',
        }

        // 用于发送给 AI 的完整消息（包含系统上下文）
        const aiMessageContent = fullContent || '请分析这些文件'

        // 清空已选中的实体
        setMentionedEntities([])

        // 隐式消息不显示用户消息，只显示 AI 回复
        if (!isHidden) {
            setMessages(prev => [...prev, userMessage])
        }
        setInput('')
        setAttachedFiles([]) // 清空附件
        setIsLoading(true)
        setError(null)

        // 🛑 Create new AbortController for this request
        abortControllerRef.current = new AbortController()

        try {
            console.log('[AI Panel] Sending request...', { aiContext, contextId, hasImages: imageAttachments.length > 0 })

            // 📝 隐式上下文：获取当前编辑器状态
            const editorState = getEditorState()
            const activeDocContent = editorState?.plainText?.slice(0, 2000) || undefined

            // 提取 HTML 结构信息（标题标签等），帮助 AI 匹配格式
            const extractHtmlStructure = (html: string): string => {
                // 提取所有标题标签，保留前10个
                const headingMatches = html.match(/<h[1-6][^>]*>.*?<\/h[1-6]>/gi) || []
                return headingMatches.slice(0, 10).join('\n')
            }
            const docHtmlStructure = editorState?.fullContent
                ? extractHtmlStructure(editorState.fullContent)
                : undefined

            const activeDocInfo = editorState ? {
                isEmpty: editorState.isEmpty,
                charCount: editorState.charCount,
                hasSelection: !!editorState.selectedText,
                selectedText: editorState.selectedText?.slice(0, 500),
                htmlStructure: docHtmlStructure, // 📌 新增：HTML 结构信息
            } : undefined

            // 构建发送给 AI 的消息历史：历史消息 + 当前消息（含系统上下文）
            const messagesForAI = [
                ...messages.map(m => ({ role: m.role, content: m.content })),
                { role: 'user' as const, content: aiMessageContent }
            ]

            const workspaceId = getCurrentWorkspaceId()
            const currentFullPath = buildFullPath(pathname, searchParams)
            const currentOperationScope: OperationScope | null = operationScope || (workspaceId
                ? {
                    workspaceId,
                    surface: inferOperationSurface(pathname, Object.fromEntries(searchParams.entries())),
                    fullPath: currentFullPath,
                    rootEntity: { type: 'workspace', id: workspaceId },
                    revision: Date.now(),
                }
                : null)
            const previousOperationScope = lastOperationScopeRef.current
            const operationScopeChanged =
                previousOperationScope !== null
                && currentOperationScope !== null
                && !hasSameScopeRoot(previousOperationScope, currentOperationScope)

            // 🎯 计算最终发送给 API 的 Context 参数
            // 如果有隐式 ActiveTab 上下文，优先使用它
            let apiContextType = aiContext
            let apiContextId = contextId
            let apiContextData = contextData
            const apiContextDataWithPlanning = planningSession
                ? {
                    ...apiContextData,
                    planningSessionStatus: planningSession.status,
                    planningSessionTitle: planningSession.title,
                    planningSessionApplyMode: planningSession.applyMode,
                    planningBlueprint: planningSession.blueprint,
                }
                : apiContextData

            if (contextToInject) {
                apiContextType = contextToInject.type as AiContextType
                apiContextId = contextToInject.id
                // 构建 contextData 以满足后端 prompt 需求
                if (contextToInject.type === 'doc') {
                    apiContextData = {
                        ...apiContextDataWithPlanning,
                        docTitle: contextToInject.name,
                        // 确保 id 也在 data 中
                        docId: contextToInject.id
                    }
                } else if (contextToInject.type === 'project') {
                    apiContextData = {
                        ...apiContextDataWithPlanning,
                        projectName: contextToInject.name,
                        projectId: contextToInject.id
                    }
                }
                console.log('[AI Panel] Using ActiveTab context for API:', { type: apiContextType, id: apiContextId, name: contextToInject.name })
            } else {
                apiContextData = apiContextDataWithPlanning
            }


            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include', // 确保携带认证 cookie
                signal: abortControllerRef.current?.signal, // 🛑 Add abort signal
                body: JSON.stringify({
                    messages: messagesForAI,
                    operationScope: currentOperationScope,
                    previousOperationScope,
                    operationScopeChanged,
                    turnExplicitTargets: mentionedEntities,
                    context: apiContextType, // 使用计算后的 Context
                    contextId: apiContextId, // 使用计算后的 ID
                    contextData: apiContextData, // 使用计算后的 Data
                    currentPath: pathname, // 🎯 注入当前页面路径
                    currentQueryParams: Object.fromEntries(searchParams.entries()),
                    region: selectedRegion, // 🌍 区域模型堆栈 (新版)
                    model: selectedModel, // 旧版模型选择 (兼容)
                    agentType: activeAgent, // 🤖 智能体角色
                    agentName: getAgentDisplayName(activeAgent), // 智能体名称
                    attachments: imageAttachments.length > 0 ? imageAttachments : undefined,
                    // 📌 隐式上下文注入
                    activeDocContent,
                    activeDocInfo,
                    activeContext: activeContext || undefined,
                    planningSession: planningSession || undefined,
                }),
            })

            lastOperationScopeRef.current = currentOperationScope


            const contentType = response.headers.get('content-type')


            // 检查是否被重定向到登录页
            if (response.url.includes('/login')) {
                throw new Error('会话已过期，请刷新页面重新登录')
            }

            // 检查 Content-Type 是否正确
            if (!contentType?.includes('text/plain') && !contentType?.includes('text/event-stream') && !contentType?.includes('application/json')) {
                console.error('[AI Panel] ⚠️ Unexpected content type:', contentType)
                if (contentType?.includes('text/html')) {
                    throw new Error('会话已过期，请刷新页面重新登录')
                }
            }

            if (!response.ok) {
                if (contentType?.includes('application/json')) {
                    const errorData = await response.json()
                    throw new Error(errorData.error || '请求失败')
                }
                throw new Error(`请求失败: ${response.status}`)
            }

            const reader = response.body?.getReader()
            const decoder = new TextDecoder()

            const assistantMessageId = (Date.now() + 1).toString()
            const assistantMessage: ChatMessage = {
                id: assistantMessageId,
                role: 'assistant',
                content: '',
                toolInvocations: [],
                ...explicitAiMemberIdentity,
            }
            setMessages(prev => [...prev, assistantMessage])

            if (reader) {
                let chunkCount = 0
                let buffer = '' // 用于处理跨 chunk 的行

                // 处理单行数据的函数
                const processLine = (line: string) => {
                    if (!line.trim()) return

                    console.log('[AI Panel] Processing line:', line)

                    // AI SDK 流式协议格式: "数字:JSON数据"
                    const match = line.match(/^(\w):(.*)$/)
                    if (!match) {
                        // 不是协议格式，可能是纯文本
                        setMessages(prev => {
                            const lastIndex = prev.length - 1
                            const lastMsg = prev[lastIndex]
                            if (lastMsg?.role === 'assistant') {
                                // 🔧 关键修复：创建新对象而不是修改旧对象
                                // React Strict Mode 会调用更新函数两次，直接修改会导致内容重复
                                return [
                                    ...prev.slice(0, lastIndex),
                                    { ...lastMsg, content: lastMsg.content + line }
                                ]
                            }
                            return prev
                        })
                        return
                    }

                    const [, type, data] = match

                    try {
                        if (type === '0') {
                            // 文本内容
                            const text = JSON.parse(data) as string
                            setMessages(prev => {
                                const lastIndex = prev.length - 1
                                const lastMsg = prev[lastIndex]
                                if (lastMsg?.role === 'assistant') {
                                    // 🔧 关键修复：创建新对象而不是修改旧对象
                                    return [
                                        ...prev.slice(0, lastIndex),
                                        { ...lastMsg, content: lastMsg.content + text }
                                    ]
                                }
                                return prev
                            })
                        } else if (type === 'r') {
                            // 🆕 AI 思考过程（Qwen Thinking Mode）
                            const reasoningText = JSON.parse(data) as string
                            setMessages(prev => {
                                const lastIndex = prev.length - 1
                                const lastMsg = prev[lastIndex]
                                if (lastMsg?.role === 'assistant') {
                                    return [
                                        ...prev.slice(0, lastIndex),
                                        { ...lastMsg, reasoning: (lastMsg.reasoning || '') + reasoningText }
                                    ]
                                }
                                return prev
                            })
                        } else if (type === 'd') {
                            const finishData = JSON.parse(data) as {
                                activeRole?: {
                                    id?: string | null
                                    name?: string | null
                                    displayName?: string | null
                                    avatar?: string | null
                                } | null
                            }
                            const resolvedIdentity = preferChatAgentIdentity(
                                getActiveRoleIdentity(finishData.activeRole),
                                explicitAiMemberIdentity
                            )

                            if (resolvedIdentity) {
                                setMessages(prev => {
                                    const lastIndex = prev.length - 1
                                    const lastMsg = prev[lastIndex]
                                    if (lastMsg?.role === 'assistant') {
                                        return [
                                            ...prev.slice(0, lastIndex),
                                            { ...lastMsg, ...resolvedIdentity }
                                        ]
                                    }
                                    return prev
                                })
                            }
                        } else if (type === '9') {
                            // 工具调用开始
                            const rawToolCall = JSON.parse(data) as {
                                toolCallId: string
                                toolName: string
                                args: Record<string, any> | string
                            }

                            // 🔧 修复：如果 args 是字符串，尝试解析为对象
                            let parsedArgs = rawToolCall.args
                            if (typeof rawToolCall.args === 'string') {
                                const argsStr = rawToolCall.args
                                try {
                                    parsedArgs = JSON.parse(argsStr)
                                    console.log('[AI Panel] 🔧 Parsed args from string to object')
                                } catch {
                                    // 尝试修复常见的 JSON 格式错误（AI 模型有时返回不规范的 JSON）
                                    console.warn('[AI Panel] ⚠️ First parse failed, attempting to fix JSON format...')
                                    try {
                                        const fixedJson = fixMalformedJson(argsStr)
                                        parsedArgs = JSON.parse(fixedJson)
                                        console.log('[AI Panel] 🔧 Successfully parsed args after fixing JSON format')
                                    } catch (e2) {
                                        console.error('[AI Panel] ❌ Failed to parse args even after fix:', e2)
                                        console.log('[AI Panel] Raw args:', argsStr.substring(0, 300))
                                    }
                                }
                            }

                            const toolCall = {
                                ...rawToolCall,
                                args: parsedArgs as Record<string, any>
                            }
                            console.log('[AI Panel] 🔧 Tool call detected:', toolCall.toolName, toolCall.args)

                            setMessages(prev => {
                                const lastIndex = prev.length - 1
                                const lastMsg = prev[lastIndex]
                                if (lastMsg?.role === 'assistant') {
                                    const invocations = lastMsg.toolInvocations || []
                                    // 使用 toolCallId 检查是否已存在
                                    if (!invocations.find(i => i.toolCallId === toolCall.toolCallId)) {
                                        const newInvocation = {
                                            toolCallId: toolCall.toolCallId,
                                            toolName: toolCall.toolName,
                                            args: toolCall.args,
                                            state: 'pending' as const,
                                        }
                                        // 🔧 关键修复：创建新对象
                                        console.log('[AI Panel] 🔧 Added tool invocation:', newInvocation)
                                        return [
                                            ...prev.slice(0, lastIndex),
                                            { ...lastMsg, toolInvocations: [...invocations, newInvocation] }
                                        ]
                                    }
                                }
                                return prev
                            })
                        } else if (type === 'a') {
                            // 工具调用结果
                            const toolResult = JSON.parse(data) as {
                                toolCallId: string
                                result: any
                            }
                            console.log('[AI Panel] Tool result:', toolResult.toolCallId, toolResult.result)

                            // 处理各种工具的导航指令（支持 navigate 和 navigation 字段）
                            const navData = toolResult.result?.navigate || toolResult.result?.navigation
                            if (navData) {
                                // 🆕 如果是新版 NavigationDirective 格式（带 target 字段），
                                // 由 client-tool-executor.tsx 统一处理，这里跳过旧版导航逻辑
                                // 避免两套导航机制竞争导致页面跳转到错误位置
                                if (navData.target && navData.action) {
                                    console.log('[AI Panel] Navigation handled by ClientToolExecutor, skipping legacy nav:', navData)
                                } else if (navData.action === 'stay') {
                                    // 新版 stay 指令：明确不跳转，仅保留后续建议/提示
                                    console.log('[AI Panel] Navigation action=stay, skipping legacy navigation')
                                } else {
                                    // 规范化导航对象（旧版格式：直接包含 view/id/destination 等字段）
                                    let dest = navData.destination
                                    if (!dest) {
                                        if (navData.view === 'project' && navData.id) dest = `/dashboard?view=project&id=${navData.id}`
                                        else if (navData.view === 'doc' && navData.id) dest = `/dashboard?view=doc&id=${navData.id}`
                                        else if (navData.path) dest = navData.path
                                        else dest = '/dashboard'
                                    }

                                    const nav = {
                                        destination: dest,
                                        ...navData // 保留其他字段
                                    } as {
                                        destination: string
                                        tab?: string
                                        clientId?: string
                                        id?: string
                                    }


                                    console.log('[AI Panel] 🚀 Navigation triggered:', nav)

                                    // 🔧 检测客户操作并触发刷新事件
                                    if (nav.destination === '/clients') {
                                        // 确定是什么客户操作
                                        const getClientAction = (toolCallId: string): 'create' | 'update' | 'delete' | 'addContact' => {
                                            // 从 messages 中查找对应的工具调用
                                            for (const msg of messages) {
                                                if (msg.toolInvocations) {
                                                    const inv = msg.toolInvocations.find(i => i.toolCallId === toolCallId)
                                                    if (inv) {
                                                        if (inv.toolName === 'createClient') return 'create'
                                                        if (inv.toolName === 'updateClient') return 'update'
                                                        if (inv.toolName === 'deleteClient') return 'delete'
                                                        if (inv.toolName === 'addClientContact') return 'addContact' // 添加联系人专用
                                                    }
                                                }
                                            }
                                            return 'update' // 默认
                                        }

                                        const action = getClientAction(toolResult.toolCallId)
                                        console.log('[AI Panel] 🏢 Client operation detected:', action, nav.clientId)

                                        // 立即触发客户列表刷新事件
                                        window.dispatchEvent(new CustomEvent('ai-client-operation', {
                                            detail: {
                                                action,
                                                clientId: nav.clientId || toolResult.result?.client?.id,
                                            }
                                        }))
                                    }
                                    setTimeout(() => {
                                        // 构建 URL，包含 tab 和高亮参数
                                        let url = nav.destination
                                        const params = new URLSearchParams()
                                        if (nav.tab) params.set('tab', nav.tab)
                                        if (nav.clientId) params.set('id', nav.clientId)

                                        const queryString = params.toString()
                                        if (queryString) url += `?${queryString}`

                                        router.push(url)

                                    }, 800)
                                } // end else (legacy nav format)
                            }

                            setMessages(prev => {
                                // 🔧 遍历所有消息查找匹配的工具调用，而不仅仅是最后一条
                                // 防止流式更新与状态批处理导致的不一致
                                return prev.map(msg => {
                                    if (msg.role === 'assistant' && msg.toolInvocations && msg.toolInvocations.length > 0) {
                                        const hasMatch = msg.toolInvocations.some(inv => inv.toolCallId === toolResult.toolCallId)
                                        if (hasMatch) {
                                            const updatedInvocations = msg.toolInvocations.map(inv => {
                                                if (inv.toolCallId === toolResult.toolCallId) {
                                                    return {
                                                        ...inv,
                                                        result: toolResult.result,
                                                        state: 'result' as const,
                                                    }
                                                }
                                                return inv
                                            })

                                            if (toolResult.result?.success === false) {
                                                const noticeId = toolResult.toolCallId
                                                if (!processedToolErrorNoticesRef.current.has(noticeId)) {
                                                    processedToolErrorNoticesRef.current.add(noticeId)
                                                    const errorText = toolResult.result?.message || toolResult.result?.error || '操作失败'
                                                    return {
                                                        ...msg,
                                                        content: `${msg.content}\n\n❌ ${errorText}`,
                                                        toolInvocations: updatedInvocations,
                                                    }
                                                }
                                            }

                                            return { ...msg, toolInvocations: updatedInvocations }
                                        }
                                    }
                                    return msg
                                })
                            })

                            // 🔄 处理刷新信号（兼容 refreshTasks / data._refresh）
                            const refreshInfo = toolResult.result?.data?._refresh || toolResult.result?._refresh
                            if (toolResult.result?.refreshTasks || refreshInfo?.type === 'tasks') {
                                console.log('[AI Panel] 🔄 Triggering ai-refresh-tasks')
                                window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
                                    detail: { projectId: refreshInfo?.projectId, taskId: refreshInfo?.taskId }
                                }))
                            }
                            if (toolResult.result?.refreshTask || refreshInfo?.type === 'task') {
                                console.log('[AI Panel] 🔄 Triggering ai-refresh-task')
                                emitAiTaskMutationRefresh({
                                    taskId: refreshInfo?.taskId ?? toolResult.result?.taskId,
                                    projectId: refreshInfo?.projectId ?? toolResult.result?.projectId,
                                })
                            }
                            if (toolResult.result?.refreshProject || refreshInfo?.type === 'project') {
                                console.log('[AI Panel] 🔄 Triggering ai-refresh-project')
                                window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                                    detail: { projectId: refreshInfo?.projectId }
                                }))
                            }
                        }
                    } catch (parseError) {
                        console.warn('[AI Panel] Failed to parse:', line, parseError)
                    }
                }

                while (true) {
                    const { done, value } = await reader.read()
                    if (done) {
                        console.log('[AI Panel] Stream done, total chunks:', chunkCount, 'remaining buffer:', buffer)
                        // 处理 buffer 中剩余的数据
                        if (buffer.trim()) {
                            processLine(buffer)
                        }
                        break
                    }

                    chunkCount++
                    const chunk = decoder.decode(value, { stream: true })
                    buffer += chunk

                    console.log('[AI Panel] Raw chunk:', JSON.stringify(chunk))

                    // 按行处理
                    const lines = buffer.split('\n')
                    buffer = lines.pop() || ''

                    for (const line of lines) {
                        processLine(line)
                    }
                }
            } else {
                console.log('[AI Panel] No reader available')
            }
        } catch (err) {
            // 🛑 Handle abort error gracefully
            if (err instanceof Error && err.name === 'AbortError') {
                console.log('[AI Panel] Request aborted by user')
                setMessages(prev => {
                    const lastIndex = prev.length - 1
                    const lastMsg = prev[lastIndex]
                    if (lastMsg?.role === 'assistant') {
                        // 如果有内容则保留并添加终止标记，否则显示终止消息
                        const content = lastMsg.content.trim()
                        return [
                            ...prev.slice(0, lastIndex),
                            { ...lastMsg, content: content ? content + '\n\n🛑 *已停止生成*' : '🛑 已停止生成' }
                        ]
                    }
                    return prev
                })
            } else {
                console.error('[AI Panel] Error:', err)
                const errorMessage = err instanceof Error ? err.message : '未知错误'
                setError(new Error(errorMessage))
                setMessages(prev => {
                    const lastIndex = prev.length - 1
                    const lastMsg = prev[lastIndex]
                    if (lastMsg?.role === 'assistant' && !lastMsg.content) {
                        // 🔧 关键修复：创建新对象
                        return [
                            ...prev.slice(0, lastIndex),
                            { ...lastMsg, content: `❌ 请求失败: ${errorMessage}` }
                        ]
                    }
                    return prev
                })
            }
        } finally {
            setIsLoading(false)
            abortControllerRef.current = null // 🛑 Clean up
        }
    }

    // 🛑 Stop AI generation
    const stopGeneration = React.useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort()
            console.log('[AI Panel] Stopping generation...')
        }
    }, [])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        // 如果正在选择 mention 或菜单打开，不发送消息
        if (isSelectingMentionRef.current || agentMenuState.isOpen || mentionState.isOpen) {
            return
        }
        await sendMessage(input)
    }

    // 快捷指令点击
    const handleQuickAction = (message: string) => {
        sendMessage(message)
    }

    // 监听快捷指令的 AI 消息发送事件
    React.useEffect(() => {
        const handleAiSendMessage = (event: CustomEvent<{ message: string }>) => {
            const { message } = event.detail
            sendMessage(message)
        }

        window.addEventListener('ai-send-message', handleAiSendMessage as EventListener)
        return () => {
            window.removeEventListener('ai-send-message', handleAiSendMessage as EventListener)
        }
    }, [sendMessage])

    // Auto-scroll to bottom when new messages arrive or tool invocations change
    React.useEffect(() => {
        // 使用 requestAnimationFrame 确保 DOM 更新后再滚动
        requestAnimationFrame(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
        })
    }, [messages, isLoading])



    // 🔧 客户端工具执行器 (使用独立的 Hook)
    // 传入 setMessages 以便工具执行后更新状态
    useClientToolExecutor(messages, (toolName, result) => {
        if (result.action === 'updateDocument') {
            setIsWritingToDoc(true)
            setTimeout(() => setIsWritingToDoc(false), 1500)
        }
    }, setMessages)

    // 🔄 监听服务端工具结果，检测需要刷新的场景
    // 使用 ref 跟踪已处理的工具调用，避免重复触发
    const processedToolCallsRef = React.useRef<Set<string>>(new Set())
    const processedToolErrorNoticesRef = React.useRef<Set<string>>(new Set())

    React.useEffect(() => {
        const lastMessage = messages[messages.length - 1]
        if (lastMessage?.role !== 'assistant' || !lastMessage.toolInvocations) return

        lastMessage.toolInvocations.forEach(invocation => {
            const toolCallId = invocation.toolCallId || `${lastMessage.id}-${invocation.toolName}`

            // 跳过已处理的工具调用
            if (processedToolCallsRef.current.has(toolCallId)) return

            // ❌ 工具执行失败：补充错误提示，避免模型文本误导为“已创建”
            if (invocation.state === 'result' && invocation.result?.success === false) {
                const noticeId = toolCallId
                if (!processedToolErrorNoticesRef.current.has(noticeId)) {
                    processedToolErrorNoticesRef.current.add(noticeId)
                    const errorText = invocation.result?.message || invocation.result?.error || '操作失败'
                    setMessages(prev => prev.map(msg => {
                        if (msg.id !== lastMessage.id) return msg
                        return { ...msg, content: `${msg.content}\n\n❌ ${errorText}` }
                    }))
                }
            }

            const refreshInfo = invocation.result?.data?._refresh || invocation.result?._refresh
            const shouldRefreshTasks = invocation.result?.refreshTasks || refreshInfo?.type === 'tasks'
            const shouldRefreshTask = invocation.result?.refreshTask || refreshInfo?.type === 'task'
            const shouldRefreshProject = invocation.result?.refreshProject || refreshInfo?.type === 'project'

            if (invocation.state === 'result' && (shouldRefreshTasks || shouldRefreshTask || shouldRefreshProject)) {
                console.log('[AI Panel] 🔄 Triggering refresh for:', invocation.toolName, refreshInfo)
                processedToolCallsRef.current.add(toolCallId)

                if (shouldRefreshTasks) {
                    window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
                        detail: { projectId: refreshInfo?.projectId, taskId: refreshInfo?.taskId }
                    }))
                }
                if (shouldRefreshTask) {
                    emitAiTaskMutationRefresh({
                        taskId: refreshInfo?.taskId ?? invocation.result?.taskId,
                        projectId: refreshInfo?.projectId ?? invocation.result?.projectId,
                    })
                }
                if (shouldRefreshProject) {
                    window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                        detail: { projectId: refreshInfo?.projectId }
                    }))
                }
            }
        })
    }, [messages])

    // 📅 监听每日早报事件
    React.useEffect(() => {
        const handleDailyBriefing = (event: CustomEvent<{ prompt: string; data: any }>) => {
            const { prompt } = event.detail
            console.log('[AI Panel] 📅 Received daily briefing event')

            // 发送隐式消息给 AI（不显示用户消息，只显示 AI 回复）
            sendMessage(prompt, true)
        }

        window.addEventListener('ai-daily-briefing', handleDailyBriefing as EventListener)
        return () => {
            window.removeEventListener('ai-daily-briefing', handleDailyBriefing as EventListener)
        }
    }, [sendMessage])

    // 处理确认操作
    const handleConfirmAction = React.useCallback((action: string, toolCallId?: string) => {
        console.log('[AI Panel] Confirm action:', action, toolCallId)
        // 发送确认消息给 AI，让它继续执行
        sendMessage(`确认执行：${action}`)
    }, [sendMessage])

    // 处理取消操作
    const handleCancelAction = React.useCallback((toolCallId?: string) => {
        console.log('[AI Panel] Cancel action:', toolCallId)
        // 发送取消消息给 AI
        sendMessage('取消操作')
    }, [sendMessage])

    // Human-in-the-Loop: 处理用户响应
    const handleHumanResponse = React.useCallback((toolCallId: string, result: string) => {
        console.log('[AI Panel] 🧑 Human response:', toolCallId, result)

        // 查找对应的 askHuman 工具调用，获取原始问题上下文
        let originalQuestion = ''
        let originalContext = ''
        let onConfirmPlan: any = null

        for (const msg of messages) {
            if (msg.role === 'assistant' && msg.toolInvocations) {
                const matchedInv = msg.toolInvocations.find(inv => inv.toolCallId === toolCallId)
                if (matchedInv && matchedInv.toolName === 'askHuman') {
                    originalQuestion = matchedInv.args?.question || ''
                    originalContext = matchedInv.args?.context || ''
                    onConfirmPlan = matchedInv.args?._onConfirmPlan
                    break
                }
            }
        }

        // 更新工具调用状态为已响应
        setMessages(prev => prev.map(msg => {
            if (msg.role === 'assistant' && msg.toolInvocations) {
                const hasMatch = msg.toolInvocations.some(inv => inv.toolCallId === toolCallId)
                if (hasMatch) {
                    const updatedInvocations = msg.toolInvocations.map(inv => {
                        if (inv.toolCallId === toolCallId) {
                            return {
                                ...inv,
                                state: 'result' as const,
                                result: { userResponse: result, responded: true }
                            }
                        }
                        return inv
                    })
                    return { ...msg, toolInvocations: updatedInvocations }
                }
            }
            return msg
        }))

        // 发送用户响应给 AI 继续执行
        // 格式化响应消息让 AI 理解上下文，包含原始问题以便 AI 继续执行
        let responseMessage = `[用户响应] ${result}`
        if (result === 'confirmed') {
            // 如果有 onConfirmPlan，包含执行计划信息
            if (onConfirmPlan) {
                responseMessage = `[HITL 确认] 用户已确认执行操作。${originalContext ? `操作目标: ${originalContext}` : ''}\n\n请执行以下操作计划：\n- 计划类型: ${onConfirmPlan.type}\n- 执行步骤: ${JSON.stringify(onConfirmPlan.atomicSteps || [])}\n\n请立即调用相应的工具完成操作。`
            } else if (originalContext) {
                responseMessage = `[用户响应] 用户已确认执行操作。${originalContext ? `操作目标: ${originalContext}` : ''} 请继续执行。`
            }
        } else if (result === 'cancelled') {
            responseMessage = `[用户响应] 用户取消了操作。请确认取消并询问是否需要其他帮助。`
        }
        sendMessage(responseMessage, true) // 隐式发送，不显示用户消息
    }, [sendMessage, setMessages, messages])

    // 监听来自其他组件的 AI 消息请求
    React.useEffect(() => {
        if (pendingAiMessage) {
            // 发送消息
            sendMessage(pendingAiMessage, false, pendingAiIdentity)
            // 清空待发送消息
            setPendingAiMessage(null)
            setPendingAiIdentity(null)
        }
    }, [pendingAiIdentity, pendingAiMessage, sendMessage, setPendingAiIdentity, setPendingAiMessage])

    // Handle resize - 使用本地 state 驱动拖拽，松开时保存到 store
    const [localWidth, setLocalWidth] = React.useState(aiPanelWidth)

    // 同步 store 中的宽度到本地
    React.useEffect(() => {
        if (aiPanelWidth && aiPanelWidth !== localWidth && !isResizing) {
            setLocalWidth(aiPanelWidth)
        }
    }, [aiPanelWidth])

    const handleMouseDown = React.useCallback((e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setIsResizing(true)
        document.body.style.cursor = 'col-resize'
    }, [])

    const stopResizing = React.useCallback(() => {
        setIsResizing(false)
        document.body.style.cursor = ''
        // 松开时保存到 store
        setAIPanelWidth(localWidth)
    }, [localWidth, setAIPanelWidth])

    const resize = React.useCallback((e: MouseEvent) => {
        if (!isResizing) return

        // 计算目标宽度：窗口宽度 - 鼠标X坐标
        let newWidth = window.innerWidth - e.clientX

        // 磁吸逻辑：如果在默认宽度附近 (±15px)，则吸附
        const DEFAULT_WIDTH = 360
        const SNAP_THRESHOLD = 15

        if (Math.abs(newWidth - DEFAULT_WIDTH) < SNAP_THRESHOLD) {
            newWidth = DEFAULT_WIDTH
        }

        // 限制最大最小宽度
        if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
            setLocalWidth(newWidth)
        }
    }, [isResizing])

    React.useEffect(() => {
        if (isResizing) {
            document.addEventListener('mousemove', resize)
            document.addEventListener('mouseup', stopResizing)
        }
        return () => {
            document.removeEventListener('mousemove', resize)
            document.removeEventListener('mouseup', stopResizing)
        }
    }, [isResizing, resize, stopResizing])

    if (!aiPanelOpen) {
        return (
            <Button
                variant="ghost"
                size="icon"
                onClick={toggleAIPanel}
                className="fixed right-4 bottom-4 h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 hover:text-primary-foreground"
            >
                <Bot className="h-5 w-5" />
            </Button>
        )
    }

    return (
        <div
            ref={panelRef}
            data-ai-panel
            style={{ width: localWidth }}
            className={cn(
                "relative flex flex-col border-l border-border/40 shrink-0",
                // 移除父级背景，改用独立层
                "h-full max-h-full",
                "hidden md:flex",
                isResizing && "select-none"
            )}
        >
            {/* 1. Gradient Orbs Layer (Bottom) */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none">
                <div className="absolute -top-[20%] -right-[10%] w-[500px] h-[500px] rounded-full bg-gradient-to-br from-blue-500/30 to-purple-500/30 dark:from-blue-500/20 dark:to-purple-500/20 blur-[80px] animate-nebula" />
                <div className="absolute -bottom-[10%] -left-[10%] w-[400px] h-[400px] rounded-full bg-gradient-to-tr from-indigo-500/30 to-cyan-500/30 dark:from-indigo-500/20 dark:to-cyan-500/20 blur-[80px] animate-nebula-reverse" />
                <div className="absolute top-[40%] left-[20%] w-[300px] h-[300px] rounded-full bg-pink-500/25 dark:bg-pink-500/15 blur-[60px] animate-pulse" />
            </div>

            {/* 2. Glassmorphism Layer (Middle) */}
            <div className="absolute inset-0 z-0 bg-background/20 backdrop-blur-xl supports-[backdrop-filter]:bg-background/20" />

            {/* 3. Content Layer (Top) */}
            <div className="relative z-10 flex flex-col h-full min-h-0">

                {/* Resize Handle */}
                <div
                    onMouseDown={(e) => {
                        console.log('[AI Panel] Resize handle clicked')
                        handleMouseDown(e)
                    }}
                    className={cn(
                        "absolute top-0 bottom-0 w-4 cursor-col-resize z-50 transition-colors",
                        "-left-2",
                        "flex items-center justify-center group",
                        isResizing ? "bg-primary/10" : "hover:bg-primary/5",
                        localWidth === 360 && "bg-blue-500/10"
                    )}
                >
                    <div className={cn(
                        "w-0.5 h-full transition-all duration-200",
                        localWidth === 360 ? "bg-blue-500" : "bg-border group-hover:bg-primary/50"
                    )} />

                    <div className={cn(
                        "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity p-1 rounded-sm bg-background/80 shadow-sm border",
                        isResizing || localWidth === 360 ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                    )}>
                        <GripVertical className={cn(
                            "h-3 w-3",
                            localWidth === 360 ? "text-blue-500" : "text-muted-foreground"
                        )} />
                    </div>
                </div>

                {/* Header */}
                <div className="flex h-8 items-center justify-between border-b border-border/40 px-3 shrink-0 text-sm">
                    <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground text-xs" suppressHydrationWarning>
                            {isMounted ? getAgentDisplayName(activeAgent) : AGENT_CONFIG[activeAgent].defaultName}
                        </span>
                    </div>
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={toggleAIPanel} className="h-8 w-8">
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                {/* 修改昵称 Dialog */}
                <Dialog open={isNicknameDialogOpen} onOpenChange={setIsNicknameDialogOpen}>
                    <DialogContent className="sm:max-w-[400px]">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <span className="text-xl">{AGENT_CONFIG[activeAgent].icon}</span>
                                修改昵称
                            </DialogTitle>
                            <DialogDescription>
                                为 {AGENT_CONFIG[activeAgent].defaultName} 设置一个自定义名称
                            </DialogDescription>
                        </DialogHeader>
                        <div className="py-4">
                            <Label htmlFor="nickname" className="text-right">
                                昵称
                            </Label>
                            <Input
                                id="nickname"
                                value={nicknameInput}
                                onChange={(e) => setNicknameInput(e.target.value)}
                                placeholder={AGENT_CONFIG[activeAgent].defaultName}
                                className="mt-2"
                            />
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setIsNicknameDialogOpen(false)}>
                                取消
                            </Button>
                            <Button onClick={() => {
                                if (nicknameInput.trim()) {
                                    setAgentName(activeAgent, nicknameInput.trim())
                                }
                                setIsNicknameDialogOpen(false)
                            }}>
                                保存
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                <Dialog open={Boolean(planningInterruptRequest)} onOpenChange={(open) => {
                    if (!open) {
                        setPlanningInterruptRequest(null)
                    }
                }}>
                    <DialogContent className="sm:max-w-[440px]">
                        <DialogHeader>
                            <DialogTitle>当前项目规划尚未完成</DialogTitle>
                            <DialogDescription>
                                可以先暂停当前规划，再处理这条新消息；也可以取消发送，回到规划工作台继续补齐蓝图。
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setPlanningInterruptRequest(null)}>
                                继续规划
                            </Button>
                            <Button
                                onClick={() => {
                                    const pending = planningInterruptRequest
                                    if (!pending) return

                                    pausePlanningSession('规划已暂停，可稍后继续')
                                    setPlanningInterruptRequest(null)
                                    window.setTimeout(() => {
                                        sendMessage(
                                            pending.messageContent,
                                            pending.isHidden,
                                            pending.agentIdentityOverride
                                        )
                                    }, 0)
                                }}
                            >
                                暂停并发送
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Chat Messages Area */}
                <div className="flex-1 min-h-0 overflow-auto px-2.5 py-2 space-y-2" id="ai-chat-messages">
                    {messages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
                            <Bot className="h-12 w-12 mb-4 text-muted-foreground/30" strokeWidth={1.5} />
                            <p className="text-[15px] text-foreground" suppressHydrationWarning>
                                你好！我是 {isMounted ? getAgentDisplayName(activeAgent) : AGENT_CONFIG[activeAgent].defaultName}
                            </p>
                            <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">输入消息开始对话，@ 引用项目或切换智能体</p>
                        </div>
                    ) : (
                        messages.map((message, index) => {
                            const parsed = message.role === 'assistant'
                                ? parseMessage(message.content)
                                : null
                            const isLastMessage = index === messages.length - 1

                            return (
                                <MessageItem
                                    key={message.id}
                                    role={message.role}
                                    content={message.content}
                                    parsed={parsed}
                                    toolInvocations={message.toolInvocations}
                                    isLoading={isLoading}
                                    isLastMessage={isLastMessage}
                                    onTemplateSelect={handleTemplateSelect}
                                    onConfirmAction={handleConfirmAction}
                                    onCancelAction={handleCancelAction}
                                    onHumanResponse={handleHumanResponse}
                                    onNextStepClick={(prompt) => sendMessage(prompt)}
                                    agentId={message.agentId}
                                    agentName={message.agentName}
                                    agentIcon={message.agentIcon}
                                    showAgentIdentity={message.showAgentIdentity}
                                    enableAnimation={isLastMessage && message.role === 'assistant'}
                                    reasoning={message.reasoning}
                                />
                            )
                        })
                    )}

                    {error && (
                        <div className="rounded-lg px-4 py-2 bg-destructive/10 text-destructive text-sm">
                            错误: {error.message}
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                {/* Writing Status Line */}
                {isWritingToDoc && (
                    <div className="px-4 py-2 border-t border-border/40 bg-amber-50/50 dark:bg-amber-950/20">
                        <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                            <span className="animate-pulse">⚡️</span>
                            <span>Writing to document...</span>
                        </div>
                    </div>
                )}

                {/* Quick Actions */}
                <div className="shrink-0 px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                        {QUICK_ACTIONS[aiContext].map((action, index) => (
                            <button
                                key={index}
                                onClick={() => handleQuickAction(action.message)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                            >
                                <Sparkles className="h-3 w-3" />
                                {action.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Input Area */}
                <div className="shrink-0 px-3 pb-3 pt-2 border-t border-border/40">
                    <form onSubmit={handleSubmit}>
                        {/* Hidden File Input */}
                        <input
                            ref={fileInputRef}
                            type="file"
                            className="hidden"
                            accept=".xlsx,.xls,.csv,.pdf,.txt,.md,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx"
                            multiple
                            onChange={(e) => handleFileSelect(e.target.files)}
                        />

                        <div
                            className={cn(
                                "relative rounded-xl border border-input bg-background/80 shadow-sm", // 略微增加输入框背景透明度
                                "transition-all duration-200",
                                "focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 focus-within:shadow-md",
                                isDragging && "border-primary/60 bg-primary/5 ring-2 ring-primary/20"
                            )}
                            onDragOver={handleDragOver}
                            onDragLeave={handleDragLeave}
                            onDrop={handleDrop}
                        >
                            {/* Command Suggestions */}
                            <CommandSuggestions
                                inputValue={input}
                                onSelect={handleCommandSelect}
                                onClose={() => setInput('')}
                                selectedIndex={commandSelectedIndex}
                                onSelectedIndexChange={setCommandSelectedIndex}
                            />

                            {/* 分类引用菜单 (Cursor/Windsurf 风格) */}
                            {agentMenuState.isOpen && (
                                <CategorizedMentionMenu
                                    query={agentMenuState.query}
                                    onSelect={handleCategorizedMentionSelect}
                                    onClose={closeCategorizedMenu}
                                    selectedIndex={agentSelectedIndex}
                                    onSelectedIndexChange={setAgentSelectedIndex}
                                    onItemsCountChange={setAgentItemsCount}
                                />
                            )}

                            {/* 快捷码菜单 (t1, p1, d1 等) */}
                            {shortcodeState.isOpen && shortcodeState.shortcodeType && (
                                <ShortcodeMenu
                                    shortcodeType={shortcodeState.shortcodeType}
                                    number={shortcodeState.number}
                                    onSelect={handleShortcodeSelect}
                                    onClose={() => setShortcodeState({ isOpen: false, shortcodeType: null, number: '', startIndex: -1 })}
                                    selectedIndex={shortcodeSelectedIndex}
                                    onSelectedIndexChange={setShortcodeSelectedIndex}
                                    workspaceId={getCurrentWorkspaceId() || undefined}
                                />
                            )}

                            {/* Drag Overlay */}
                            {isDragging && (
                                <div className="absolute inset-0 flex items-center justify-center bg-primary/5 rounded-xl z-10">
                                    <p className="text-sm text-primary font-medium">释放以上传文件</p>
                                </div>
                            )}

                            {/* File Chips */}
                            {attachedFiles.length > 0 && (
                                <div className="pt-2">
                                    <FileChipsContainer
                                        files={attachedFiles}
                                        onRemove={handleRemoveFile}
                                    />
                                </div>
                            )}

                            {/* TextArea - 始终可输入，仅发送按钮在加载时禁用 */}
                            <div className="px-3 pt-3 pb-2">
                                <TextareaAutosize
                                    ref={textareaRef}
                                    value={input}
                                    onChange={handleInputChange}
                                    onKeyDown={handleKeyDown}
                                    placeholder={isLoading ? "AI 处理中，可继续输入..." : "输入消息，@ 引用项目或智能体..."}
                                    minRows={1}
                                    maxRows={6}
                                    className={cn(
                                        "w-full resize-none bg-transparent text-sm text-foreground",
                                        "placeholder:text-muted-foreground",
                                        "focus:outline-none",
                                        "leading-relaxed"
                                    )}
                                />
                            </div>

                            {/* Control Bar */}
                            <div className="flex items-center justify-between px-2 pb-2">
                                {/* Left Controls */}
                                <div className="flex items-center gap-1">
                                    {/* Attachment Menu */}
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                                disabled={isLoading}
                                            >
                                                <Plus className="h-4 w-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="start" className="w-48">
                                            <DropdownMenuItem onClick={() => setInput(prev => prev + '@')}>
                                                <AtSign className="mr-2 h-4 w-4" />
                                                <span>Mentions</span>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                                                <ImageIcon className="mr-2 h-4 w-4" />
                                                <span>Upload Image</span>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                                                <FileUp className="mr-2 h-4 w-4" />
                                                <span>Upload File</span>
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>

                                    {/* Region Selector (区域选择器) */}
                                    <RegionSelector
                                        value={selectedRegion}
                                        onChange={setSelectedRegion}
                                        disabled={isLoading}
                                    />
                                </div>

                                {/* Right Controls */}
                                <div className="flex items-center gap-1">
                                    {/* Send / Stop Button */}
                                    {isLoading ? (
                                        // 🛑 Stop Button - Red, prominent
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={stopGeneration}
                                            className={cn(
                                                "h-7 w-7 rounded-full transition-all duration-200",
                                                "bg-red-500 text-white hover:bg-red-600 shadow-sm",
                                                "animate-pulse"
                                            )}
                                            title="停止生成"
                                        >
                                            <Square className="h-2.5 w-2.5 fill-current" />
                                        </Button>
                                    ) : (
                                        // ➡️ Send Button
                                        <Button
                                            type="submit"
                                            variant="ghost"
                                            size="icon"
                                            className={cn(
                                                "h-7 w-7 rounded-full transition-all duration-200",
                                                (input ?? '').trim() || attachedFiles.length > 0
                                                    ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground shadow-sm"
                                                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                                            )}
                                            disabled={(!(input ?? '').trim() && attachedFiles.length === 0)}
                                        >
                                            <ArrowUp className="h-4 w-4" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Keyboard Hint */}
                        <p className="text-[10px] text-muted-foreground/60 text-center mt-1.5">
                            <kbd className="px-1 py-0.5 rounded bg-muted/50 text-[9px] font-mono">Enter</kbd>
                            {' 发送 · '}
                            <kbd className="px-1 py-0.5 rounded bg-muted/50 text-[9px] font-mono">Shift+Enter</kbd>
                            {' 换行'}
                        </p>
                    </form>
                </div>
            </div>
        </div>
    )
}

// 上下文徽章组件
function ContextBadge({
    context,
    contextData
}: {
    context: AiContextType
    contextData: Record<string, any> | null
}) {
    const config = AI_CONTEXT_CONFIG[context]
    const Icon = config.icon

    // 获取显示名称
    const getDisplayName = () => {
        if (context === 'project' && contextData?.projectName) {
            return contextData.projectName
        }
        if (context === 'doc' && contextData?.docTitle) {
            return contextData.docTitle
        }
        return config.label
    }

    // global 模式不显示徽章
    if (context === 'global') {
        return null
    }

    return (
        <div className={cn(
            "flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium",
            config.color
        )}>
            <Icon className="h-3 w-3" />
            <span className="max-w-[100px] truncate">{getDisplayName()}</span>
        </div>
    )
}

// 任务创建成功卡片
function TaskCreatedCard({ data }: { data: TaskCreatedToolResult }) {
    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to create'}
                </span>
            </div>
        )
    }

    const task = data.task || data.data?.task
    if (!task?.id) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    未获取到新任务信息
                </span>
            </div>
        )
    }

    return (
        <ChatTaskCreatedCard
            taskId={task.id}
            title={task?.title || '未命名任务'}
            projectId={task?.projectId}
            projectColor={task?.projectColor}
            startTime={task?.startTime}
            endTime={task?.endTime}
            dueDate={task?.dueDate}
            assigneeName={task?.assigneeName}
            assigneeNames={task?.assigneeNames}
            projectName={task?.projectName}
            className="my-1"
        />
    )
}

// 任务删除结果卡片 - IDE 风格
function TaskDeletedCard({ data }: { data: any }) {
    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to delete'}
                </span>
            </div>
        )
    }

    const task = data?.deletedTask

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 select-text">
            {/* 任务图标 */}
            <ListTodo className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                {/* Deleted 文字 */}
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Deleted</span>

                {/* 任务名称 */}
                {task?.title && (
                    <span className="text-[11px] text-muted-foreground line-through break-all">
                        {task.title}
                    </span>
                )}

                {/* 项目名称 */}
                {task?.projectName && (
                    <div className="inline-flex items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">from</span>
                        <span className="text-[11px] text-muted-foreground break-all">
                            {task.projectName}
                        </span>
                    </div>
                )}
            </div>
        </div>
    )
}

// 项目删除结果卡片 - IDE 风格
function ProjectDeletedCard({ data }: { data: any }) {
    // 删除成功后触发刷新
    React.useEffect(() => {
        if (data?.success && data?.deletedProject) {
            console.log('[ProjectDeletedCard] Triggering refresh events for deleted project:', data.deletedProject.name)
            // 触发资源管理器刷新（更新侧边栏项目列表）
            window.dispatchEvent(new CustomEvent('explorer-refresh'))
            // 触发任务列表刷新（更新主视图）
            window.dispatchEvent(new CustomEvent('ai-refresh-tasks'))
        }
    }, [data?.success, data?.deletedProject])

    // 需要确认的情况
    if (data?.requiresConfirmation) {
        return (
            <div className="flex flex-col gap-1.5 py-1 my-1 select-text">
                <div className="flex items-start gap-2">
                    <FolderClosed className="h-3.5 w-3.5 mt-0.5 text-amber-500 shrink-0" />
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed">
                        {data.confirmationMessage}
                    </span>
                </div>
                {data.confirmationDetails && (
                    <div className="ml-5.5 pl-0.5 text-[10px] text-muted-foreground space-y-0.5">
                        {data.confirmationDetails.map((detail: string, i: number) => (
                            <div key={i}>• {detail}</div>
                        ))}
                    </div>
                )}
            </div>
        )
    }

    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to delete project'}
                </span>
            </div>
        )
    }

    const project = data?.deletedProject

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 select-text">
            {/* 项目图标 */}
            <FolderClosed className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                {/* Deleted 标签 - 红色背景 */}
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 dark:text-red-400 text-[10px] font-medium leading-none">
                    Deleted
                </span>

                {/* 项目名称 - 灰色背景 + 删除线 */}
                {project?.name && (
                    <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[11px] transition-colors break-all">
                        <span className="line-through">{project.name}</span>
                    </div>
                )}
            </div>
        </div>
    )
}

// 任务更新结果卡片 - IDE 风格
function TaskUpdatedCard({ data }: { data: any }) {
    const router = useRouter()

    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to update'}
                </span>
            </div>
        )
    }

    const { task } = data

    // 点击任务名称：跳转到 Dashboard 对应日期并高亮
    const handleTaskClick = () => {
        if (task?.startTime || task?.dueDate) {
            const dateStr = (task.startTime || task.dueDate).split('T')[0]
            router.push(`/dashboard?date=${dateStr}&highlightTaskId=${task.id}`)
        } else {
            router.push('/dashboard')
        }
    }

    // 点击项目名称：跳转到项目页面
    const handleProjectClick = () => {
        if (task?.projectId) {
            router.push(`/dashboard?view=project&id=${task.projectId}`)
        }
    }

    // 格式化时间显示
    const formatTime = (isoStr: string | null) => {
        if (!isoStr) return null
        const d = new Date(isoStr)
        return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    }

    const startStr = formatTime(task?.startTime)
    const endStr = formatTime(task?.endTime)
    const timeDisplay = startStr && endStr
        ? `${startStr}-${endStr}`
        : startStr || null

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 group select-text">
            {/* 编辑图标 */}
            <Pencil className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            {/* 内容区域 */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Updated</span>

                {/* 任务名称 - @ 样式 */}
                {task && (
                    <button
                        onClick={handleTaskClick}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] font-medium transition-colors text-left break-all"
                    >
                        <span>@{task.title}</span>
                    </button>
                )}

                {/* 时间信息 */}
                {timeDisplay && (
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                        → {timeDisplay}
                    </span>
                )}

                {/* 项目名称 */}
                {task?.projectName && (
                    <div className="inline-flex items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">in</span>
                        <button
                            onClick={handleProjectClick}
                            className="text-[11px] text-muted-foreground hover:text-foreground hover:underline transition-colors text-left break-all"
                        >
                            {task.projectName}
                        </button>
                    </div>
                )}
            </div>
        </div>
    )
}

// 客户创建成功卡片 - IDE 风格
function ClientCreatedCard({ data }: { data: any }) {
    const router = useRouter()
    const getCurrentWorkspaceId = useUIStore((state) => state.getCurrentWorkspaceId)

    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to create client'}
                </span>
            </div>
        )
    }

    const { client } = data

    // 点击客户名称：跳转到客户页面
    const handleClientClick = () => {
        const workspaceId = getCurrentWorkspaceId()
        if (workspaceId) {
            router.push(`/dashboard?view=clients&id=${workspaceId}`)
        } else {
            router.push('/dashboard')
        }
    }

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 group select-text">
            {/* 客户图标 */}
            <User className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            {/* 内容区域 */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Created</span>

                {/* 客户名称 - @ 样式，可点击 */}
                {client && (
                    <button
                        onClick={handleClientClick}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-[11px] font-medium transition-colors text-left break-all"
                    >
                        <span>@{client.name}</span>
                    </button>
                )}

                {/* 地区和行业信息 */}
                {(client?.region || client?.industry) && (
                    <span className="text-[10px] text-muted-foreground">
                        ({[client.region, client.industry].filter(Boolean).join(' · ')})
                    </span>
                )}
            </div>
        </div>
    )
}

// 客户更新结果卡片 - IDE 风格
function ClientUpdatedCard({ data }: { data: any }) {
    const router = useRouter()
    const getCurrentWorkspaceId = useUIStore((state) => state.getCurrentWorkspaceId)

    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to update client'}
                </span>
            </div>
        )
    }

    const { client } = data

    // 点击客户名称：跳转到客户页面
    const handleClientClick = () => {
        const workspaceId = getCurrentWorkspaceId()
        if (workspaceId) {
            router.push(`/dashboard?view=clients&id=${workspaceId}`)
        } else {
            router.push('/dashboard')
        }
    }

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 group select-text">
            {/* 编辑图标 */}
            <Pencil className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            {/* 内容区域 */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Updated</span>

                {/* 客户名称 - @ 样式 */}
                {client && (
                    <button
                        onClick={handleClientClick}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] font-medium transition-colors text-left break-all"
                    >
                        <span>@{client.name}</span>
                    </button>
                )}

                {/* 更新的字段信息 */}
                {(client?.region || client?.industry) && (
                    <span className="text-[10px] text-muted-foreground">
                        ({[client.region, client.industry].filter(Boolean).join(' · ')})
                    </span>
                )}
            </div>
        </div>
    )
}

// 客户删除结果卡片 - IDE 风格
function ClientDeletedCard({ data }: { data: any }) {
    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to delete client'}
                </span>
            </div>
        )
    }

    const { client } = data

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 group select-text">
            {/* 删除图标 */}
            <Trash2 className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />

            {/* 内容区域 */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Deleted</span>

                {/* 客户名称 - 删除线样式 */}
                {client && (
                    <span className="text-[11px] text-red-500/80 line-through">
                        {client.name}
                    </span>
                )}
            </div>
        </div>
    )
}

// 联系人创建结果卡片 - IDE 风格
function ContactCreatedCard({ data }: { data: any }) {
    const router = useRouter()
    const getCurrentWorkspaceId = useUIStore((state) => state.getCurrentWorkspaceId)

    if (!data?.success) {
        return (
            <div className="flex items-start gap-2 py-0.5 my-1">
                <X className="h-3.5 w-3.5 mt-0.5 text-red-500 shrink-0" />
                <span className="text-[11px] text-red-500 leading-relaxed break-all">
                    {data?.error || 'Failed to add contact'}
                </span>
            </div>
        )
    }

    const { contact } = data

    // 点击联系人名称：跳转到客户页面
    const handleContactClick = () => {
        const workspaceId = getCurrentWorkspaceId()
        if (workspaceId) {
            router.push(`/dashboard?view=clients&id=${workspaceId}`)
        } else {
            router.push('/dashboard')
        }
    }

    return (
        <div className="flex items-start gap-2 py-0.5 my-1 group select-text">
            {/* 成功图标 */}
            <Check className="h-3.5 w-3.5 mt-0.5 text-green-500 shrink-0" />

            {/* 内容区域 */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Created contact</span>

                {/* 联系人名称 - @ 样式，可点击 */}
                {contact && (
                    <button
                        onClick={handleContactClick}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-green-500/10 hover:bg-green-500/20 text-green-600 dark:text-green-400 text-[11px] font-medium transition-colors text-left break-all"
                    >
                        <span>@{contact.name}</span>
                    </button>
                )}

                {/* 角色和所属客户 */}
                {(contact?.role || contact?.clientName) && (
                    <span className="text-[10px] text-muted-foreground">
                        ({[contact.role, contact.clientName].filter(Boolean).join(' · ')})
                    </span>
                )}
            </div>
        </div>
    )
}

// 文档搜索结果卡片 - 紧凑版
function DocumentSearchCard({ data }: { data: any }) {
    if (!data?.success) {
        return (
            <div className="flex items-center gap-2 p-2 rounded-md border bg-background border-l-4 border-l-red-500 my-1">
                <X className="h-3 w-3 text-red-500 shrink-0" />
                <span className="text-xs text-red-600">搜索失败</span>
            </div>
        )
    }

    const { documents, message } = data

    return (
        <div className="flex flex-col gap-1 p-2 rounded-md border bg-background border-l-4 border-l-purple-500 my-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Search className="h-3 w-3" />
                <span>{message}</span>
            </div>
            {documents && documents.length > 0 && (
                <div className="pl-5 space-y-0.5">
                    {documents.slice(0, 3).map((doc: any) => (
                        <div key={doc.id} className="flex items-center gap-1 text-[10px]">
                            <FileText className="h-2.5 w-2.5 text-purple-600 shrink-0" />
                            <span className="truncate text-foreground">{doc.title}</span>
                            <span className="text-muted-foreground shrink-0">{doc.projectName}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

// 项目列表卡片 - 紧凑版
function ProjectListCard({ data }: { data: any }) {
    if (!data?.success) {
        return (
            <div className="flex items-center gap-2 p-2 rounded-md border bg-background border-l-4 border-l-red-500 my-1">
                <X className="h-3 w-3 text-red-500 shrink-0" />
                <span className="text-xs text-red-600">获取项目列表失败</span>
            </div>
        )
    }

    const { projects } = data

    return (
        <div className="flex flex-col gap-1 p-2 rounded-md border bg-background border-l-4 border-l-blue-500 my-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <FolderKanban className="h-3 w-3" />
                <span>{projects?.length || 0} 个项目</span>
            </div>
            {projects && projects.length > 0 && (
                <div className="pl-5 space-y-0.5">
                    {projects.slice(0, 5).map((project: any) => (
                        <div key={project.id} className="flex items-center gap-1 text-[10px]">
                            <FolderKanban className="h-2.5 w-2.5 text-blue-600 shrink-0" />
                            <span className="truncate text-foreground">{project.name}</span>
                            <span className="text-muted-foreground shrink-0 flex items-center gap-0.5">
                                <ListTodo className="h-2.5 w-2.5" />
                                {project.taskCount}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

// 区域选择器组件 (新版 - 替代 ModelSelector)
function RegionSelector({
    value,
    onChange,
    disabled
}: {
    value: RegionStack
    onChange: (region: RegionStack) => void
    disabled?: boolean
}) {
    const currentRegion = REGION_OPTIONS.find(r => r.value === value) || REGION_OPTIONS[0]

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                    disabled={disabled}
                >
                    <ChevronUp className="h-3 w-3 opacity-50" />
                    <span className="max-w-[100px] truncate">{currentRegion.label}</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[200px]">
                {REGION_OPTIONS.map((region) => (
                    <DropdownMenuItem
                        key={region.value}
                        onSelect={() => onChange(region.value)}
                        className={cn(
                            "flex flex-col items-start gap-0.5 cursor-pointer py-2",
                            value === region.value && "bg-accent"
                        )}
                    >
                        <span className="text-xs font-medium">{region.label}</span>
                        <span className="text-[10px] text-muted-foreground">
                            {region.desc}
                        </span>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

// 模型选择器组件 (旧版 - 保留用于兼容)
/** @deprecated 请使用 RegionSelector 替代 */
function ModelSelector({
    value,
    onChange,
    disabled
}: {
    value: AiModelType
    onChange: (model: AiModelType) => void
    disabled?: boolean
}) {
    const currentModel = AI_MODEL_OPTIONS.find(m => m.value === value) || AI_MODEL_OPTIONS[0]

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                    disabled={disabled}
                >
                    <ChevronUp className="h-3 w-3 opacity-50" />
                    <span className="max-w-[140px] truncate">{currentModel.label}</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[180px]">
                {/* Auto Mode - 单独显示 */}
                <DropdownMenuItem
                    onSelect={() => onChange('auto')}
                    className={cn(
                        "flex items-center gap-2 cursor-pointer",
                        value === 'auto' && "bg-accent"
                    )}
                >
                    <span className="text-xs font-medium">Auto Mode</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {/* 其他模型选项 */}
                {AI_MODEL_OPTIONS.filter(m => m.value !== 'auto').map((model) => (
                    <DropdownMenuItem
                        key={model.value}
                        onSelect={() => onChange(model.value)}
                        className={cn(
                            "flex items-center gap-2 cursor-pointer",
                            value === model.value && "bg-accent"
                        )}
                    >
                        <span className="text-xs font-medium">{model.label}</span>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

// ============ Generative UI 卡片组件 ============

// 项目详情卡片
function ProjectDetailCard({ data }: { data: ProjectCardData }) {
    const statusColors = {
        ACTIVE: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
        COMPLETED: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
        PAUSED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
        CANCELLED: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    }
    const statusLabels = {
        ACTIVE: '进行中',
        COMPLETED: '已完成',
        PAUSED: '已暂停',
        CANCELLED: '已取消',
    }

    return (
        <div className="rounded-xl border border-border/60 bg-gradient-to-br from-background to-muted/30 p-4 shadow-sm">
            <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <FolderKanban className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <h4 className="font-semibold text-foreground">{data.name}</h4>
                        {data.clientName && (
                            <p className="text-xs text-muted-foreground">客户: {data.clientName}</p>
                        )}
                    </div>
                </div>
                <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium", statusColors[data.status])}>
                    {statusLabels[data.status]}
                </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
                {data.progress !== undefined && (
                    <div className="bg-muted/50 rounded-lg p-2">
                        <p className="text-xs text-muted-foreground">进度</p>
                        <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-primary rounded-full transition-all"
                                    style={{ width: `${data.progress}%` }}
                                />
                            </div>
                            <span className="font-medium text-xs">{data.progress}%</span>
                        </div>
                    </div>
                )}
                {data.taskCount !== undefined && (
                    <div className="bg-muted/50 rounded-lg p-2">
                        <p className="text-xs text-muted-foreground">任务</p>
                        <p className="font-medium">
                            {data.completedTaskCount || 0}/{data.taskCount} 完成
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}

// 新建任务确认卡片
function TaskNewConfirmCard({
    data,
    onConfirm,
    onCancel
}: {
    data: TaskNewData
    onConfirm: () => void
    onCancel: () => void
}) {
    const [isCreating, setIsCreating] = React.useState(false)

    const handleConfirm = async () => {
        setIsCreating(true)
        onConfirm()
    }

    const priorityColors = {
        LOW: 'bg-gray-100 text-gray-600',
        MEDIUM: 'bg-blue-100 text-blue-600',
        HIGH: 'bg-orange-100 text-orange-600',
        URGENT: 'bg-red-100 text-red-600',
    }

    return (
        <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 p-4">
            <div className="flex items-start gap-3 mb-3">
                <div className="h-10 w-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center shrink-0">
                    <ListTodo className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-foreground">创建新任务</h4>
                    <p className="text-xs text-muted-foreground">项目: {data.projectName}</p>
                </div>
            </div>

            <div className="bg-white/60 dark:bg-black/20 rounded-lg p-3 mb-3">
                <p className="font-medium text-sm">{data.title}</p>
                {data.description && (
                    <p className="text-xs text-muted-foreground mt-1">{data.description}</p>
                )}
                <div className="flex items-center gap-2 mt-2">
                    {data.priority && (
                        <span className={cn("px-2 py-0.5 rounded text-xs", priorityColors[data.priority])}>
                            {data.priority}
                        </span>
                    )}
                    {data.dueDate && (
                        <span className="text-xs text-muted-foreground">
                            截止: {data.dueDate}
                        </span>
                    )}
                </div>
            </div>

            <div className="flex gap-2">
                <Button
                    size="sm"
                    onClick={handleConfirm}
                    disabled={isCreating}
                    className="flex-1"
                >
                    {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />}
                    确认创建
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onCancel}
                    disabled={isCreating}
                >
                    取消
                </Button>
            </div>
        </div>
    )
}

// 文档模板列表卡片
function TemplateListCard({
    data,
    onSelectTemplate
}: {
    data: TemplateListData
    onSelectTemplate: (templateId: string) => void
}) {
    // 使用传入的模板或默认模板
    const templates = data.templates.length > 0
        ? data.templates
        : DOCUMENT_TEMPLATES.map(t => ({
            id: t.id,
            name: t.name,
            description: t.description,
            icon: t.icon,
            category: t.category,
        }))

    return (
        <div className="rounded-xl border border-purple-200 bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950/20 dark:to-pink-950/20 p-4">
            <div className="flex items-center gap-2 mb-3">
                <div className="h-8 w-8 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                    <FileText className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                    <h4 className="font-semibold text-foreground">选择模板</h4>
                    {data.context && (
                        <p className="text-xs text-muted-foreground">{data.context}</p>
                    )}
                </div>
            </div>

            <div className="space-y-2">
                {templates.map((template) => (
                    <button
                        key={template.id}
                        onClick={() => onSelectTemplate(template.id)}
                        className={cn(
                            "w-full text-left p-3 rounded-lg transition-all",
                            "bg-white/60 dark:bg-black/20 hover:bg-white dark:hover:bg-black/30",
                            "border border-transparent hover:border-purple-300 dark:hover:border-purple-700",
                            "group"
                        )}
                    >
                        <div className="flex items-start gap-2">
                            <span className="text-lg">{template.icon || '📄'}</span>
                            <div className="flex-1 min-w-0">
                                <p className="font-medium text-sm group-hover:text-purple-700 dark:group-hover:text-purple-400">
                                    {template.name}
                                </p>
                                <p className="text-xs text-muted-foreground line-clamp-1">
                                    {template.description}
                                </p>
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-purple-600 shrink-0 mt-0.5" />
                        </div>
                    </button>
                ))}
            </div>
        </div>
    )
}

// 内容生成中卡片
function GeneratingContentCard({ topic }: { topic?: string }) {
    return (
        <div className="rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/20 dark:to-orange-950/20 p-3">
            <div className="flex items-center gap-2">
                <div className="relative">
                    <Sparkles className="h-4 w-4 text-amber-600 animate-pulse" />
                </div>
                <div className="flex-1">
                    <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                        正在生成内容...
                    </p>
                    {topic && (
                        <p className="text-xs text-amber-600/70 dark:text-amber-400/70 mt-0.5">
                            主题: {topic}
                        </p>
                    )}
                </div>
                <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
            </div>
        </div>
    )
}

// 内容生成完成卡片
function ContentGeneratedCard({ topic, operation }: { topic?: string; operation?: string }) {
    const opText = {
        replace: '已替换',
        append: '已追加',
        insert: '已插入',
    }[operation || 'append'] || '已写入'

    return (
        <div className="rounded-lg border border-green-200 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950/20 dark:to-emerald-950/20 p-3">
            <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <div>
                    <p className="text-sm font-medium text-green-700 dark:text-green-400">
                        {opText}文档内容
                    </p>
                    {topic && (
                        <p className="text-xs text-green-600/70 dark:text-green-400/70 mt-0.5">
                            「{topic}」
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

// 确认操作卡片组件
function ConfirmationCard({
    action,
    reason,
    onConfirm,
    onCancel,
}: {
    action: string
    reason?: string
    onConfirm: () => void
    onCancel: () => void
}) {
    return (
        <div className="rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-950/20 dark:to-amber-950/20 p-3">
            <div className="flex items-start gap-2">
                <AlertCircle className="h-5 w-5 text-orange-500 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-orange-700 dark:text-orange-400">
                        确认操作
                    </p>
                    <p className="text-sm text-orange-600/80 dark:text-orange-400/80 mt-1">
                        {action}
                    </p>
                    {reason && (
                        <p className="text-xs text-orange-500/70 dark:text-orange-400/60 mt-1">
                            {reason}
                        </p>
                    )}
                    <div className="flex gap-2 mt-3">
                        <Button
                            size="sm"
                            variant="destructive"
                            onClick={onConfirm}
                            className="h-7 px-3 text-xs"
                        >
                            确认执行
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={onCancel}
                            className="h-7 px-3 text-xs"
                        >
                            取消
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}

// 工具调用加载状态组件 - 紧凑版
function ToolPendingCard({ toolName, args }: { toolName: string; args?: Record<string, any> }) {
    const getLoadingMessage = () => {
        switch (toolName) {
            case 'previewAiEngineeringTaskProposal':
                return args?.title ? `Preparing "${args.title}"...` : 'Preparing engineering proposal...'
            case 'confirmAiEngineeringTaskProposal':
                return args?.title ? `Confirming "${args.title}"...` : 'Confirming engineering proposal...'
            case 'createTask':
                return args?.title ? `Creating "${args.title}"...` : 'Creating task...'
            case 'updateTask':
                return 'Updating task...'
            case 'updateTaskSchedule':
                return 'Updating task schedule...'
            case 'applyTaskScheduleShift':
                return 'Updating task schedules...'
            case 'batchManageTasks':
                return 'Managing tasks...'
            case 'deleteTask':
                return 'Deleting task...'
            case 'searchDocuments':
                return args?.query ? `Searching "${args.query}"...` : 'Searching...'
            case 'searchKnowledgeBase':
                return args?.query ? `Searching "${args.query}"...` : 'Searching knowledge base...'
            case 'webSearch':
                return args?.query ? `Searching web: "${args.query}"...` : 'Searching web...'
            case 'listProjects':
                return 'Loading projects...'
            case 'updateProjectDraft':
                return args?.field ? `Filling ${args.field}...` : 'Updating form...'
            case 'updateDocumentContent':
                return 'Updating document...'
            case 'openBlueprint':
            case 'enterPlanningMode':
                return '正在打开项目规划工作台...'
            case 'generateProjectPlan':
                return '正在生成项目蓝图...'
            case 'updateProjectBlueprint':
                return '正在更新项目蓝图...'
            case 'updateBlueprintStructure':
                return '正在更新项目结构...'
            case 'closeBlueprint':
                return '正在更新规划状态...'
            default:
                return `Running ${toolName}...`
        }
    }

    return (
        <div className="flex items-center gap-1.5 py-0.5 my-1">
            <Loader2 className="h-3 w-3 animate-spin text-muted-foreground shrink-0" />
            <span className="text-[11px] text-muted-foreground">{getLoadingMessage()}</span>
        </div>
    )
}

// 工具结果渲染器
function ToolResultRenderer({
    toolName,
    result,
    args,
    state,
    onTemplateSelect,
    onTaskConfirm,
    onTaskCancel,
    onConfirmAction,
    onCancelAction,
}: {
    toolName: string
    result: any
    args?: Record<string, any>
    state: 'pending' | 'result'
    onTemplateSelect?: (templateId: string) => void
    onTaskConfirm?: () => void
    onTaskCancel?: () => void
    onConfirmAction?: (action: string) => void
    onCancelAction?: () => void
}) {
    // 工具调用进行中 - 显示加载状态
    if (state === 'pending') {
        // 某些工具不显示 pending 状态
        if (toolName === 'updateDocumentContent') return null
        if (toolName === 'generateAndWrite') return <GeneratingContentCard topic={args?.topic} />

        // 🎨 AI 图片生成 - 显示生成中状态
        if (toolName === 'generateImage') {
            return (
                <div className="rounded-xl border border-purple-200 dark:border-purple-800/50 bg-gradient-to-br from-purple-50 via-indigo-50 to-blue-50 dark:from-purple-950/30 dark:via-indigo-950/30 dark:to-blue-950/30 p-4">
                    <div className="flex items-center gap-3 mb-3">
                        <div className="relative">
                            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-500 flex items-center justify-center">
                                <Sparkles className="w-5 h-5 text-white" />
                            </div>
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-purple-400 rounded-full animate-ping" />
                        </div>
                        <div>
                            <p className="text-sm font-medium text-purple-700 dark:text-purple-300">正在生成图片...</p>
                            <p className="text-xs text-purple-500/70">{args?.style} · {args?.aspectRatio}</p>
                        </div>
                    </div>
                    <div className="relative aspect-video rounded-lg bg-gradient-to-br from-purple-100 to-indigo-100 dark:from-purple-900/30 dark:to-indigo-900/30 flex items-center justify-center">
                        <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground line-clamp-2 italic">"{args?.prompt}"</p>
                </div>
            )
        }

        return <ToolPendingCard toolName={toolName} args={args} />
    }

    // 工具调用完成 - 显示结果
    switch (toolName) {
        case 'previewAiEngineeringTaskProposal':
            if (result?.data?.proposal) {
                return <AiEngineeringProposalCard proposal={result.data.proposal} />
            }
            return null
        case 'confirmAiEngineeringTaskProposal':
        case 'createTask':
            return <TaskCreatedCard data={result} />
        case 'deleteTask':
            return <TaskDeletedCard data={result} />
        case 'deleteProject':
            return <ProjectDeletedCard data={result} />
        case 'updateTask':
            return <TaskUpdatedCard data={result} />
        case 'createClient':
            return <ClientCreatedCard data={result} />
        case 'updateClient':
            return <ClientUpdatedCard data={result} />
        case 'deleteClient':
            return <ClientDeletedCard data={result} />
        case 'addClientContact':
            return <ContactCreatedCard data={result} />
        case 'requestConfirmation':
            // 显示确认卡片，带有确认和取消按钮
            return (
                <ConfirmationCard
                    action={args?.action || result?.pendingAction || '执行操作'}
                    reason={args?.reason || result?.reason}
                    onConfirm={() => onConfirmAction?.(args?.action || result?.pendingAction || '')}
                    onCancel={() => onCancelAction?.()}
                />
            )
        case 'searchDocuments':
            return <DocumentSearchCard data={result} />
        case 'searchKnowledgeBase':
            // 知识库搜索结果
            if (result?.results && result.results.length > 0) {
                return (
                    <div className="rounded-lg border border-purple-200 bg-gradient-to-br from-purple-50 to-indigo-50 dark:from-purple-950/20 dark:to-indigo-950/20 p-2.5">
                        <div className="flex items-start gap-2">
                            <span className="text-base shrink-0">🔍</span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-purple-700 dark:text-purple-400">
                                    找到 {result.results.length} 条相关内容
                                </p>
                                <div className="mt-1.5 space-y-1">
                                    {result.results.slice(0, 3).map((item: any, idx: number) => (
                                        <p key={idx} className="text-xs text-muted-foreground truncate">
                                            • {item.title}
                                        </p>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }
            return null
        case 'webSearch':
            // 联网搜索结果
            if (result?.success && result.results) {
                return (
                    <div className="rounded-lg border border-blue-200 bg-gradient-to-br from-blue-50 to-sky-50 dark:from-blue-950/20 dark:to-sky-950/20 p-2.5">
                        <div className="flex items-start gap-2">
                            <span className="text-base shrink-0">🌐</span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
                                    联网搜索完成
                                </p>
                                {result.answer && (
                                    <p className="text-xs text-foreground/80 mt-1 line-clamp-2">
                                        {result.answer}
                                    </p>
                                )}
                                <div className="mt-1.5 space-y-1">
                                    {result.results.slice(0, 3).map((item: any, idx: number) => (
                                        <a
                                            key={idx}
                                            href={item.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 hover:underline truncate"
                                        >
                                            <span className="truncate">{item.title}</span>
                                        </a>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )
            } else if (result?.error) {
                return (
                    <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/20 p-2.5">
                        <div className="flex items-center gap-2">
                            <span className="text-base">⚠️</span>
                            <span className="text-sm text-red-600 dark:text-red-400">{result.error}</span>
                        </div>
                    </div>
                )
            }
            return null
        case 'listProjects':
            return <ProjectListCard data={result} />
        case 'updateDocumentContent':
            // 显示简洁的文档更新确认卡片
            return <DocumentUpdateCard operation={args?.operation || 'replace'} thought={args?.thought} />
        case 'updateProjectDraft':
            // 项目草稿更新，显示字段名和值
            return (
                <ProjectDraftUpdateCard
                    field={args?.field || ''}
                    value={args?.value}
                    reason={args?.reason}
                />
            )
        case 'navigateToProjectCreation':
            // 导航到项目创建页面
            return <NavigationCard destination="项目创建页面" />
        case 'navigateTo':
            // 通用导航
            const destNames: Record<string, string> = {
                projects: '项目列表',
                documents: '文档中心',
                settings: '系统设置',
                dashboard: '仪表盘',
            }
            return <NavigationCard destination={destNames[args?.destination] || args?.destination} />
        case 'openDocument':
            return <NavigationCard destination={`文档 ${args?.documentId}`} />
        case 'createDocument':
            // 创建新文档
            return (
                <div className="rounded-lg border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/20 dark:to-teal-950/20 p-2.5">
                    <div className="flex items-start gap-2">
                        <span className="text-base shrink-0">📄</span>
                        <div>
                            <p className="text-sm text-emerald-700 dark:text-emerald-400">
                                <span className="font-medium">正在新建文档</span>
                            </p>
                            <p className="text-xs text-emerald-600/70 dark:text-emerald-400/70">
                                {args?.title}{args?.templateId && ` (${args.templateId})`}
                                {args?.projectId && ' · 关联项目'}
                            </p>
                        </div>
                    </div>
                </div>
            )
        case 'generateAndWrite':
            // 智能生成并写入
            return <ContentGeneratedCard topic={args?.topic} operation={args?.operation} />
        case 'patchDocument':
            // 精准文档编辑
            const strategyNames: Record<string, string> = {
                'insert_after_heading': '在标题后插入',
                'search_and_replace': '搜索替换',
                'append_to_section': '追加到章节',
                'prepend_to_section': '在章节开头插入',
            }
            return (
                <div className="rounded-lg border border-green-200 bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950/20 dark:to-emerald-950/20 p-2.5">
                    <div className="flex items-start gap-2">
                        <span className="text-base shrink-0">✏️</span>
                        <div>
                            <p className="text-sm text-green-700 dark:text-green-400">
                                <span className="font-medium">文档已修改</span>
                                <span className="text-green-600/70 dark:text-green-400/70 ml-1">
                                    ({strategyNames[args?.strategy] || args?.strategy}: {args?.target})
                                </span>
                            </p>
                        </div>
                    </div>
                </div>
            )
        case 'manipulateDocument':
            // 🆕 全能文档操作工具
            const manipulateActionNames: Record<string, string> = {
                'overwrite': '重写文档',
                'insert': '插入内容',
                'replace': '替换内容',
            }
            return (
                <div className="rounded-lg border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 p-2.5">
                    <div className="flex items-start gap-2">
                        <span className="text-base shrink-0">📝</span>
                        <div>
                            <p className="text-sm text-blue-700 dark:text-blue-400">
                                <span className="font-medium">{manipulateActionNames[args?.action] || '更新文档'}</span>
                                <span className="text-blue-600/70 dark:text-blue-400/70 ml-1">
                                    ({args?.content?.length || 0} 字符)
                                </span>
                            </p>
                        </div>
                    </div>
                </div>
            )

        // ============ 蓝图编辑工具 ============
        case 'openBlueprint':
        case 'enterPlanningMode':
        case 'generateProjectPlan': {
            const blueprint = args?.blueprint || args?.data
            const phases = getBlueprintPhasePreview(blueprint?.phases)
            const phaseCount = phases.length
            const taskCount = phases.reduce((sum, phase) => sum + (phase.tasks?.length || 0), 0)
            return (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                    <div className="flex items-start gap-2">
                        <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        <div>
                            <p className="text-sm text-indigo-700 dark:text-indigo-400">
                                <span className="font-medium">项目蓝图已打开</span>
                            </p>
                            <p className="mt-0.5 text-xs text-indigo-600/70 dark:text-indigo-400/70">
                                {phaseCount > 0 ? `${phaseCount} 个阶段、${taskCount} 个任务` : '左侧规划工作台已准备就绪'}
                            </p>
                        </div>
                    </div>
                </div>
            )
        }
        case 'updateBlueprintStructure':
            // 🔧 专用渲染：只显示摘要，不渲染复杂对象
            const structurePhases = getBlueprintPhasePreview(args?.phases || args?.blueprint?.phases)
            const phaseCount = structurePhases.length
            const taskCount = structurePhases.reduce((sum, phase) => sum + (phase.tasks?.length || 0), 0) || 0
            return (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                    <div className="flex items-start gap-2">
                        <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        <div>
                            <p className="text-sm text-indigo-700 dark:text-indigo-400">
                                <span className="font-medium">项目结构已更新</span>
                            </p>
                            <p className="text-xs text-indigo-600/70 dark:text-indigo-400/70 mt-0.5">
                                包含 {phaseCount} 个阶段、{taskCount} 个任务
                            </p>
                        </div>
                    </div>
                </div>
            )
        case 'updateProjectBlueprint':
            // 🔧 专用渲染：显示更新的字段
            const updatedFields = args?.updates && typeof args.updates === 'object'
                ? Object.keys(args.updates)
                : args?.field
                    ? [args.field]
                    : []
            const fieldNames: Record<string, string> = {
                name: '项目名称',
                summary: '项目简介',
                description: '项目描述',
                clientName: '客户名称',
                startDate: '开始日期',
                endDate: '结束日期',
                status: '项目状态',
                health: '健康状态',
            }
            return (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/20">
                    <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                                <span className="font-medium">
                                    已更新{updatedFields.length > 0 ? updatedFields.map((field: string) => fieldNames[field] || field).join('、') : '项目蓝图'}
                                </span>
                            </p>
                            {args?.value && (
                                <p className="text-xs text-amber-600/70 dark:text-amber-400/70 mt-0.5 truncate max-w-[200px]">
                                    {String(args.value)}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )
        case 'closeBlueprint':
            return (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/40">
                    <div className="flex items-start gap-2">
                        <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                        <div>
                            <p className="text-sm text-zinc-700 dark:text-zinc-300">
                                <span className="font-medium">{args?.mode === 'discard' ? '项目规划已停止' : '项目规划已暂停'}</span>
                            </p>
                            {args?.reason ? (
                                <p className="mt-0.5 text-xs text-zinc-500">{String(args.reason)}</p>
                            ) : null}
                        </div>
                    </div>
                </div>
            )
        case 'modifyProjectStructure':
            // 🔧 专用渲染：显示修改操作
            const actionNames: Record<string, string> = {
                add_phase: '添加阶段',
                add_task: '添加任务',
                add_subtask: '添加子任务',
                remove_phase: '删除阶段',
                remove_task: '删除任务',
            }
            return (
                <div className="rounded-lg border border-cyan-200 bg-gradient-to-br from-cyan-50 to-teal-50 dark:from-cyan-950/20 dark:to-teal-950/20 p-2.5">
                    <div className="flex items-start gap-2">
                        <span className="text-base shrink-0">🔧</span>
                        <div>
                            <p className="text-sm text-cyan-700 dark:text-cyan-400">
                                <span className="font-medium">{actionNames[args?.action] || '修改结构'}</span>
                            </p>
                        </div>
                    </div>
                </div>
            )

        // ============ Generative UI 工具 ============
        case 'showProjectCard':
            return <ProjectDetailCard data={result?.data || args} />
        case 'showTaskNew':
            return (
                <TaskNewConfirmCard
                    data={result?.data || args}
                    onConfirm={onTaskConfirm || (() => { })}
                    onCancel={onTaskCancel || (() => { })}
                />
            )
        case 'showTemplateList':
            return (
                <TemplateListCard
                    data={result?.data || args || { templates: [] }}
                    onSelectTemplate={onTemplateSelect || (() => { })}
                />
            )

        // ============ AI Image Generation ============
        case 'generateImage':
            // 显示生成结果或错误
            if (result?.success && result?.imageUrl) {
                return (
                    <div className="rounded-xl border border-green-200 dark:border-green-800/50 bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50 dark:from-green-950/30 dark:via-emerald-950/30 dark:to-teal-950/30 p-4">
                        <div className="flex items-center gap-2 mb-3">
                            <div className="w-6 h-6 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                                <Check className="w-3.5 h-3.5 text-green-600" />
                            </div>
                            <span className="text-sm font-medium text-green-700 dark:text-green-300">图片生成完成</span>
                            {result?.provider && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/30 text-green-600">
                                    {result.provider === 'google' ? 'Imagen 3' : '通义万相'}
                                </span>
                            )}
                        </div>
                        <div className="rounded-lg overflow-hidden bg-black/5 dark:bg-white/5">
                            <img src={result.imageUrl} alt="AI Generated" className="w-full object-contain max-h-[300px]" />
                        </div>
                        <div className="flex items-center gap-2 mt-3">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const link = document.createElement('a')
                                    link.href = result.imageUrl
                                    link.download = `ai-image-${Date.now()}.png`
                                    link.click()
                                }}
                                className="flex-1 h-8 text-xs"
                            >
                                <Download className="w-3.5 h-3.5 mr-1.5" />
                                下载
                            </Button>
                        </div>
                    </div>
                )
            } else if (result?.error) {
                return (
                    <div className="rounded-xl border border-red-200 dark:border-red-800/50 bg-gradient-to-br from-red-50 to-orange-50 dark:from-red-950/30 dark:to-orange-950/30 p-4">
                        <div className="flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
                            <div>
                                <p className="text-sm font-medium text-red-700 dark:text-red-300">图片生成失败</p>
                                <p className="text-xs text-red-500/80 mt-1">{result.error}</p>
                            </div>
                        </div>
                    </div>
                )
            }
            return null


        default:
            // 🔧 默认显示简洁的工具调用信息（安全兜底）
            if (!result) return null

            // 安全地获取消息文本，防止渲染对象导致崩溃
            const getMessage = () => {
                if (!result?.message) return null
                if (typeof result.message === 'string') return result.message
                // 如果 message 是对象，转换为 JSON 字符串
                try {
                    return JSON.stringify(result.message)
                } catch {
                    return '[无法显示]'
                }
            }
            const messageText = getMessage()

            return (
                <div className="rounded-lg border border-border/40 bg-muted/30 p-2.5">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                        <div className="text-sm">
                            <span className="font-medium text-foreground">{toolName}</span>
                            {messageText && (
                                <span className="text-muted-foreground ml-1">- {messageText}</span>
                            )}
                        </div>
                    </div>
                </div>
            )
    }
}
