"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useProjectDraftStore, type ProjectDraftField } from "@/stores/project-draft-store"
import {
    usePlanningSessionStore,
    type PlanningBlueprintPhase,
    type PlanningBlueprintSubtask,
    type PlanningBlueprintTask,
    type PlanningSessionApplyMode,
} from "@/stores/planning-session-store"
import {
    buildPlanningBlueprintFromInfoToolArgs,
    buildPlanningBlueprintFromStructureToolArgs,
    extractPlanningBlueprintFromToolPayload,
    normalizePlanningToolArgs,
    shouldApplyPlanningBlueprintUpdate,
} from "@/lib/ai/planning-blueprint-tool-sync"
import { useUIStore } from "@/stores/ui-store"
import { useWorkbenchStore } from "@/stores/workbench-store"
import { emitAiTaskMutationRefresh, emitEditorChange, emitManipulateDocumentWithCallback, getEditorState } from "@/lib/events"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"

type JsonRecord = Record<string, unknown>

type NavigationRecord = {
    action?: string
    target?: {
        view?: string
        id?: string
        projectId?: string
        highlightTaskId?: string
        expandParentTaskId?: string
    }
    triggerEvent?: {
        name: string
        data?: JsonRecord
    }
}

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
    fixed = fixed.replace(/([{,]\s*)([a-zA-Z_\u4e00-\u9fa5][a-zA-Z0-9_\u4e00-\u9fa5 ]*)\s*:/g, (match, prefix, key) => {
        const trimmedKey = key.trim()
        const mappedKey = keyMapping[trimmedKey] || trimmedKey
        return `${prefix}"${mappedKey}":`
    })

    // 5. 修复冒号后紧跟的未引用值
    for (let i = 0; i < 5; i++) {
        fixed = fixed.replace(/:\s*([^\[\]{}"',:\s][^\[\]{}"',\n]*?)(\s*[,}\]])/g, (match, value, ending) => {
            const trimmed = value.trim()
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
        .replace(/,\s*}/g, '}')
        .replace(/,\s*]/g, ']')
        .replace(/}\s*\./g, '}')

    return fixed
}

/**
 * 工具调用类型
 */
interface ToolInvocation {
    toolName: string
    args: JsonRecord
    result?: unknown
    state: 'pending' | 'result'
}

/**
 * 消息类型
 */
interface ChatMessage {
    id: string
    role: 'user' | 'assistant'
    content: string
    toolInvocations?: ToolInvocation[]
}

/**
 * 客户端工具执行结果
 */
export interface ClientToolResult {
    handled: boolean
    message?: string
    action?: 'navigate' | 'updateDraft' | 'updateDocument' | 'updateDocumentTitle' | 'generateAndWrite' | 'ui' | 'enterPlanningMode'
    payload?: unknown
    silent?: boolean
}

/**
 * 客户端工具列表 - 这些工具需要在前端执行
 */
export const CLIENT_SIDE_TOOLS = [

    'navigateTo',
    'openDocument',
    'openProject',
    // 'createDocument' 已移至服务端工具，通过 navigation 字段控制跳转
    'updateProjectDraft',
    'updateDocumentContent',
    'updateDocumentTitle',  // 🆕 修改文档标题
    'generateAndWrite',
    // Phase 3: UI 控制工具
    'fillForm',
    'toggleSidebar',
    'showNotification',
    'scrollToElement',
    'openDialog',
    'openSettings',
    'openTeamSettings',
    'copyToClipboard',
    // Phase 4: 文档精准编辑
    'manipulateDocument',  // 🆕 全能文档操作（核心）
    'patchDocument',       // 兼容旧版
    'applyPatch',          // 🆕 精准补丁（模糊匹配）
    'openArtifact',        // 🆕 打开 Artifact 分屏视图
    // Project Manager / Blueprint Planning
    'openBlueprint',
    'enterPlanningMode',
    'generateProjectPlan',
    'updateProjectBlueprint',
    'updateBlueprintStructure',
    'updateBlueprintPhase',
    'updateBlueprintTask',
    'updateBlueprintSubtask',
    'addBlueprintPhase',
    'addBlueprintTask',
    'addBlueprintSubtask',
    'moveBlueprintTask',
    'deleteBlueprintPhase',
    'deleteBlueprintTask',
    'deleteBlueprintSubtask',
    'closeBlueprint',
    // Phase 5: 文档内容读取（doc-assistant 专用）
    // 注意：readDocumentContent 是服务端工具，不在此列表中
    'getDocumentStructure', // 🆕 获取文档结构（Block + 大纲）- 客户端实时获取
    // Agentic Loop
    'createExecutionPlan',
    'requestConfirmation',
    // 注意：generateImage 不是客户端工具，它在服务端执行
] as const

export type ClientSideToolName = typeof CLIENT_SIDE_TOOLS[number]

const BLUEPRINT_OPEN_RESULT_DELAY_MS = 900
const BLUEPRINT_OPEN_TOOLS = ['openBlueprint', 'enterPlanningMode'] as const

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asWorkbenchData(value: unknown): Record<string, unknown> | undefined {
    const record = asRecord(value)
    return record ?? undefined
}

function asToolResultRecord(value: unknown): (JsonRecord & {
    data?: unknown
    success?: unknown
    navigation?: unknown
}) | null {
    return asRecord(value)
}

function isBlueprintOpenTool(toolName: string): boolean {
    return (BLUEPRINT_OPEN_TOOLS as readonly string[]).includes(toolName)
}

function isDevelopment() {
    return process.env.NODE_ENV === 'development'
}

function getPlanningWorkspaceId(args: JsonRecord | undefined, resultData?: JsonRecord | null) {
    return typeof args?.workspaceId === 'string'
        ? args.workspaceId
        : typeof resultData?.workspaceId === 'string'
            ? resultData.workspaceId
            : useUIStore.getState().getCurrentWorkspaceId()
}

function getPlanningProjectId(args: JsonRecord | undefined, resultData?: JsonRecord | null) {
    return typeof args?.projectId === 'string'
        ? args.projectId
        : typeof resultData?.projectId === 'string'
            ? resultData.projectId
            : null
}

function getPlanningApplyMode(projectId: string | null, args?: JsonRecord): PlanningSessionApplyMode {
    return args?.mode === 'create_new' || args?.mode === 'update_existing'
        ? args.mode
        : projectId
            ? 'update_existing'
            : 'create_new'
}

function getPlanningTitle(args?: JsonRecord): string | null {
    return typeof args?.title === 'string' && args.title.trim()
        ? args.title.trim()
        : null
}

function getPlanningTitleFromToolArgs(args?: JsonRecord): string | null {
    const explicitTitle = getPlanningTitle(args)
    if (explicitTitle) {
        return explicitTitle
    }

    const blueprint = asRecord(args?.blueprint)
    const blueprintName = blueprint?.name
    return typeof blueprintName === 'string' && blueprintName.trim()
        ? blueprintName.trim()
        : null
}

function ensurePlanningSessionFromToolArgs(args: JsonRecord | undefined, eventSummary = '项目规划工作台已打开') {
    const store = usePlanningSessionStore.getState()
    const workspaceId = getPlanningWorkspaceId(args)
    const projectId = getPlanningProjectId(args)
    const applyMode = getPlanningApplyMode(projectId, args)
    const title = getPlanningTitleFromToolArgs(args)

    if (!store.session) {
        store.startSession({
            workspaceId,
            projectId,
            applyMode,
            title,
            eventSummary,
        })
        return
    }

    if (store.session.status === 'PAUSED') {
        store.resumeSession()
    }
}

const GRANULAR_BLUEPRINT_TOOLS = [
    'updateBlueprintPhase',
    'updateBlueprintTask',
    'updateBlueprintSubtask',
    'addBlueprintPhase',
    'addBlueprintTask',
    'addBlueprintSubtask',
    'moveBlueprintTask',
    'deleteBlueprintPhase',
    'deleteBlueprintTask',
    'deleteBlueprintSubtask',
] as const

function toInteger(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
        return null
    }

    return value
}

function getRecordField<T extends JsonRecord>(args: JsonRecord, key: string): T | null {
    return asRecord(args[key]) as T | null
}

function applyGranularBlueprintTool(toolName: string, args: JsonRecord): boolean {
    const store = usePlanningSessionStore.getState()
    const eventSummary = typeof args.eventSummary === 'string' && args.eventSummary.trim()
        ? args.eventSummary.trim()
        : undefined

    switch (toolName) {
        case 'updateBlueprintPhase': {
            const phaseIndex = toInteger(args.phaseIndex)
            const updates = getRecordField<Partial<PlanningBlueprintPhase>>(args, 'updates')
            if (phaseIndex == null || !updates) return false
            store.updateBlueprintPhase(phaseIndex, updates, eventSummary)
            return true
        }
        case 'updateBlueprintTask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const taskIndex = toInteger(args.taskIndex)
            const updates = getRecordField<Partial<PlanningBlueprintTask>>(args, 'updates')
            if (phaseIndex == null || taskIndex == null || !updates) return false
            store.updateBlueprintTask(phaseIndex, taskIndex, updates, eventSummary)
            return true
        }
        case 'updateBlueprintSubtask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const taskIndex = toInteger(args.taskIndex)
            const subtaskIndex = toInteger(args.subtaskIndex)
            const updates = getRecordField<Partial<PlanningBlueprintSubtask>>(args, 'updates')
            if (phaseIndex == null || taskIndex == null || subtaskIndex == null || !updates) return false
            store.updateBlueprintSubtask(phaseIndex, taskIndex, subtaskIndex, updates, eventSummary)
            return true
        }
        case 'addBlueprintPhase': {
            const phase = getRecordField<PlanningBlueprintPhase>(args, 'phase')
            if (!phase) return false
            store.addBlueprintPhase(phase, eventSummary)
            return true
        }
        case 'addBlueprintTask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const task = getRecordField<PlanningBlueprintTask>(args, 'task')
            if (phaseIndex == null || !task) return false
            store.addBlueprintTask(phaseIndex, task, eventSummary)
            return true
        }
        case 'addBlueprintSubtask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const taskIndex = toInteger(args.taskIndex)
            const subtask = getRecordField<PlanningBlueprintSubtask>(args, 'subtask')
            if (phaseIndex == null || taskIndex == null || !subtask) return false
            store.addBlueprintSubtask(phaseIndex, taskIndex, subtask, eventSummary)
            return true
        }
        case 'moveBlueprintTask': {
            const fromPhaseIndex = toInteger(args.fromPhaseIndex)
            const fromTaskIndex = toInteger(args.fromTaskIndex)
            const toPhaseIndex = toInteger(args.toPhaseIndex)
            const toTaskIndex = args.toTaskIndex === undefined ? undefined : toInteger(args.toTaskIndex)
            if (
                fromPhaseIndex == null
                || fromTaskIndex == null
                || toPhaseIndex == null
                || toTaskIndex === null
            ) {
                return false
            }
            store.moveBlueprintTask(fromPhaseIndex, fromTaskIndex, toPhaseIndex, toTaskIndex, eventSummary)
            return true
        }
        case 'deleteBlueprintPhase': {
            const phaseIndex = toInteger(args.phaseIndex)
            if (phaseIndex == null) return false
            store.deleteBlueprintPhase(phaseIndex, eventSummary)
            return true
        }
        case 'deleteBlueprintTask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const taskIndex = toInteger(args.taskIndex)
            if (phaseIndex == null || taskIndex == null) return false
            store.deleteBlueprintTask(phaseIndex, taskIndex, eventSummary)
            return true
        }
        case 'deleteBlueprintSubtask': {
            const phaseIndex = toInteger(args.phaseIndex)
            const taskIndex = toInteger(args.taskIndex)
            const subtaskIndex = toInteger(args.subtaskIndex)
            if (phaseIndex == null || taskIndex == null || subtaskIndex == null) return false
            store.deleteBlueprintSubtask(phaseIndex, taskIndex, subtaskIndex, eventSummary)
            return true
        }
        default:
            return false
    }
}

function syncPlanningSessionFromToolResult(
    toolName: string,
    args: JsonRecord | undefined,
    result: unknown
) {
    args = normalizePlanningToolArgs(args)
    const store = usePlanningSessionStore.getState()
    const resultRecord = asRecord(result)
    const resultData = asRecord(resultRecord?.data)

    if (toolName === 'applyProjectBlueprint' && resultRecord?.success) {
        const projectId = typeof resultData?.projectId === 'string' ? resultData.projectId : null
        store.markApplied(projectId, '蓝图已写入项目结构')
        window.setTimeout(() => {
            usePlanningSessionStore.getState().clearSession()
        }, 300)
        return
    }

    if (
        ![
            'openBlueprint',
            'enterPlanningMode',
            'generateProjectPlan',
            'updateBlueprintStructure',
            'updateProjectBlueprint',
            ...GRANULAR_BLUEPRINT_TOOLS,
            'closeBlueprint',
            'openArtifact',
        ].includes(toolName)
    ) {
        return
    }

    if (toolName === 'closeBlueprint') {
        const mode = args?.mode === 'discard' ? 'discard' : 'pause'
        const reason = typeof args?.reason === 'string' ? args.reason : null
        if (mode === 'discard') {
            store.discardSession(reason ?? '规划已放弃')
            window.setTimeout(() => {
                usePlanningSessionStore.getState().clearSession()
            }, 300)
            return
        }

        store.pauseSession(reason ?? '规划已暂停，可稍后继续')
        return
    }

    if ((GRANULAR_BLUEPRINT_TOOLS as readonly string[]).includes(toolName)) {
        applyGranularBlueprintTool(toolName, args ?? {})
        return
    }

    const blueprint = toolName === 'updateBlueprintStructure'
        ? buildPlanningBlueprintFromStructureToolArgs(args, store.session?.blueprint ?? null) ?? extractPlanningBlueprintFromToolPayload(args, result)
        : toolName === 'updateProjectBlueprint'
            ? buildPlanningBlueprintFromInfoToolArgs(args, store.session?.blueprint ?? null) ?? extractPlanningBlueprintFromToolPayload(args, result)
            : extractPlanningBlueprintFromToolPayload(args, result)
    const workspaceId = getPlanningWorkspaceId(args, resultData)
    const projectId = getPlanningProjectId(args, resultData)
    const applyMode = getPlanningApplyMode(projectId, args)
    const title = getPlanningTitleFromToolArgs(args)

    if (shouldApplyPlanningBlueprintUpdate(blueprint, store.session?.blueprint ?? null)) {
        if (!store.session) {
            store.startSession({
                workspaceId,
                projectId,
                blueprint,
                applyMode,
                title,
                eventSummary: toolName === 'openArtifact' ? '项目蓝图已打开' : '项目经理更新了蓝图',
            })
            return
        }

        store.updateBlueprint({
            blueprint,
            eventSummary: toolName === 'updateBlueprintStructure'
                ? '项目经理更新了阶段与任务结构'
                : '项目经理更新了蓝图',
        })
        return
    }

    if (isBlueprintOpenTool(toolName)) {
        store.startSession({
            workspaceId,
            projectId,
            applyMode,
            title,
            eventSummary: '项目规划工作台已打开',
        })
    }
}

function maybeRequestPlanningInterrupt(toolName: string) {
    const session = usePlanningSessionStore.getState().session
    if (
        !session
        || session.status === 'PAUSED'
        || session.status === 'APPLIED'
        || session.status === 'DISCARDED'
        || [
            'openBlueprint',
            'enterPlanningMode',
            'generateProjectPlan',
            'updateBlueprintStructure',
            'updateProjectBlueprint',
            ...GRANULAR_BLUEPRINT_TOOLS,
            'closeBlueprint',
            'openArtifact',
            'applyProjectBlueprint',
        ].includes(toolName)
    ) {
        return
    }

    window.dispatchEvent(new CustomEvent('planning-session-interrupt-requested', {
        detail: {
            reason: '你正在项目规划过程中发起其他操作。可以暂停当前规划，新开或继续当前对话处理其他工作。',
            toolName,
        },
    }))
}

/**
 * 客户端工具执行器 Hook
 * 
 * 监听消息中的工具调用，自动执行客户端逻辑
 */
export function useClientToolExecutor(
    messages: ChatMessage[],
    onToolExecuted?: (toolName: string, result: ClientToolResult) => void,
    setMessages?: React.Dispatch<React.SetStateAction<ChatMessage[]>>
) {
    const router = useRouter()
    const updateProjectDraft = useProjectDraftStore((state) => state.updateDraft)
    const openRightPanel = useWorkbenchStore((state) => state.openRightPanel)
    const processedCallsRef = React.useRef<Set<string>>(new Set())

    // 工具执行函数
    const executeClientTool = React.useCallback((
        toolName: string,
        args: JsonRecord
    ): ClientToolResult => {
        maybeRequestPlanningInterrupt(toolName)

        // 文档内容更新
        if (toolName === 'updateDocumentContent') {
            const { operation, content } = args as {
                operation: 'replace' | 'append' | 'insert'
                content: string
            }
            emitEditorChange({
                operation,
                content,
                source: 'ai-panel',
                highlightDuration: 2500
            })
            return {
                handled: true,
                action: 'updateDocument',
                message: `✅ 已${operation === 'replace' ? '替换' : operation === 'append' ? '追加' : '插入'}文档内容`,
                silent: true,
            }
        }

        // 更新文档标题
        if (toolName === 'updateDocumentTitle') {
            const { newTitle } = args as { documentId?: string; newTitle: string }
            // 触发标题更新事件
            window.dispatchEvent(new CustomEvent('ai-update-document-title', {
                detail: { newTitle }
            }))
            return {
                handled: true,
                action: 'updateDocumentTitle',
                message: `✅ 已修改标题为: ${newTitle}`,
                silent: true,
            }
        }

        // 智能生成并写入文档
        if (toolName === 'generateAndWrite') {
            const { topic, operation = 'append' } = args as {
                instruction: string
                topic: string
                style?: string
                includeData?: boolean
                operation?: 'replace' | 'append' | 'insert'
            }

            // 这个工具的实际内容生成由 AI 在后续消息中完成
            // 前端只需要准备接收内容更新
            console.log(`📝 [ClientToolExecutor] generateAndWrite triggered for topic: ${topic}`)

            return {
                handled: true,
                action: 'generateAndWrite',
                message: `📝 正在生成「${topic}」...`,
                payload: { topic, operation },
            }
        }

        // 项目草稿更新
        if (toolName === 'updateProjectDraft') {
            const { field, value } = args as {
                field: ProjectDraftField
                value: unknown
            }
            updateProjectDraft(field, value)

            const fieldNames: Record<string, string> = {
                name: '项目名称',
                description: '项目描述',
                clientName: '客户名称',
                startDate: '开始日期',
            }
            return {
                handled: true,
                action: 'updateDraft',
                message: `✅ 已填写${fieldNames[field] || field}`,
                payload: { field, value },
            }
        }



        // 通用导航
        if (toolName === 'navigateTo') {
            const { destination, projectId, documentId, workspaceId } = args as {
                destination: 'home' | 'dashboard' | 'projects' | 'documents' | 'settings' | 'clients'
                projectId?: string
                documentId?: string
                workspaceId?: string
            }
            // home 和 dashboard 都映射到 /dashboard
            const routes: Record<string, string> = {
                home: '/dashboard',
                dashboard: '/dashboard',
                projects: '/dashboard', // 项目列表就在 dashboard 侧边栏
                documents: '/dashboard', // 文档就在 dashboard 侧边栏
                settings: '/dashboard?view=settings',
                clients: '/dashboard?view=clients',
            }
            let targetRoute = routes[destination] || '/dashboard'  // 默认跳转 dashboard，不是官网

            // 项目详情
            if (destination === 'projects' && projectId) {
                targetRoute = `/dashboard?view=project&id=${projectId}`
            }
            // 文档详情
            if (destination === 'documents' && documentId) {
                targetRoute = `/dashboard?view=doc&id=${documentId}`
            }
            // 客户管理需要 workspaceId
            if (destination === 'clients') {
                if (workspaceId) {
                    targetRoute = `/dashboard?view=clients&id=${workspaceId}`
                } else {
                    const currentWorkspaceId = useUIStore.getState().getCurrentWorkspaceId()
                    if (currentWorkspaceId) {
                        targetRoute = `/dashboard?view=clients&id=${currentWorkspaceId}`
                    }
                }
            }

            router.push(targetRoute)
            const destNames: Record<string, string> = {
                home: '首页',
                dashboard: '首页',
                projects: '项目',
                documents: '文档',
                settings: '设置',
                clients: '客户管理',
            }
            return {
                handled: true,
                action: 'navigate',
                message: `✅ 正在跳转到${destNames[destination] || destination}...`,
            }
        }

        // 打开文档 - 使用首页内容区打开
        if (toolName === 'openDocument') {
            const { documentId } = args as { documentId: string }
            // 使用首页内容区打开文档，而不是旧的 /docs/ 路由
            router.push(`/dashboard?view=doc&id=${documentId}`)
            return {
                handled: true,
                action: 'navigate',
                message: '✅ 正在打开文档...',
            }
        }

        // 打开项目 - 使用首页内容区打开
        if (toolName === 'openProject') {
            const { projectId } = args as { projectId: string }
            router.push(`/dashboard?view=project&id=${projectId}`)
            return {
                handled: true,
                action: 'navigate',
                message: '✅ 正在打开项目...',
            }
        }

        // ⚠️ createDocument 已移至服务端工具
        // 通过 navigation 字段自动跳转到新创建的文档详情页

        // ============================================
        // Phase 3: UI 控制工具
        // ============================================

        // 通用表单填充
        if (toolName === 'fillForm') {
            const { formId, fields, submit } = args as {
                formId?: string
                fields: Array<{ name: string; value: string | number | boolean | null }>
                submit?: boolean
            }
            // 通过自定义事件传递表单数据
            window.dispatchEvent(new CustomEvent('ai-fill-form', {
                detail: { formId, fields, submit }
            }))
            const fieldNames = fields.map(f => f.name).join(', ')
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已填充表单字段: ${fieldNames}`,
                payload: { formId, fields, submit },
            }
        }

        // 侧边栏控制
        if (toolName === 'toggleSidebar') {
            const { panel, sidebarAction } = args as {
                panel: 'ai' | 'navigation' | 'details'
                sidebarAction: 'open' | 'close' | 'toggle'
            }
            // 通过 UI Store 控制 AI 侧边栏
            if (panel === 'ai') {
                const state = useUIStore.getState()
                if (sidebarAction === 'toggle') {
                    state.toggleAIPanel()
                } else {
                    useUIStore.setState({ aiPanelOpen: sidebarAction === 'open' })
                }
            }
            // 其他面板通过事件处理
            window.dispatchEvent(new CustomEvent('ai-toggle-sidebar', {
                detail: { panel, action: sidebarAction }
            }))
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已${sidebarAction === 'open' ? '打开' : sidebarAction === 'close' ? '关闭' : '切换'}${panel}面板`,
            }
        }

        // 显示通知
        if (toolName === 'showNotification') {
            const { type, title, message } = args as {
                type: 'success' | 'error' | 'warning' | 'info'
                title: string
                message?: string
                duration?: number
            }
            // 通过自定义事件触发通知
            window.dispatchEvent(new CustomEvent('ai-notification', {
                detail: { type, title, message, duration: DEFAULT_TOAST_DURATION_MS }
            }))
            return {
                handled: true,
                action: 'ui',
                message: `📢 ${title}`,
                silent: true,
            }
        }

        // 滚动到元素
        if (toolName === 'scrollToElement') {
            const { elementId, selector, behavior = 'smooth' } = args as {
                elementId?: string
                selector?: string
                behavior?: 'smooth' | 'instant'
            }
            const element = elementId
                ? document.getElementById(elementId)
                : selector
                    ? document.querySelector(selector)
                    : null
            if (element) {
                element.scrollIntoView({ behavior, block: 'center' })
            }
            return {
                handled: true,
                action: 'ui',
                message: element ? '✅ 已滚动到目标位置' : '⚠️ 未找到目标元素',
            }
        }

        // 打开对话框
        if (toolName === 'openDialog') {
            const { dialogType, data } = args as {
                dialogType: 'create-task' | 'create-project' | 'confirm' | 'alert'
                data?: JsonRecord
            }
            window.dispatchEvent(new CustomEvent('ai-open-dialog', {
                detail: { dialogType, data }
            }))
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已打开${dialogType}对话框`,
            }
        }

        // 打开设置
        if (toolName === 'openSettings') {
            const { tab } = args as { tab?: string }
            // 使用自定义事件打开设置对话框
            window.dispatchEvent(new CustomEvent('ai-open-settings', {
                detail: { tab }
            }))
            const tabNames: Record<string, string> = {
                account: '账户设置',
                general: '通用设置',
                startnoow_ai: 'StartNoow AI 基础设置',
                ai_basic_settings: 'StartNoow AI 基础设置',
                ai_mcp: 'StartNoow AI MCP',
                ai_members: 'StartNoow 智能成员配置',
                notifications: '通知设置',
                orders: '订单管理',
                data: '数据管理',
                help: '帮助中心',
                about: '关于',
            }
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已打开${tab ? tabNames[tab] || '设置' : '设置'}`,
            }
        }

        // 打开团队设置
        if (toolName === 'openTeamSettings') {
            const { workspaceId } = args as { workspaceId?: string }
            // 使用自定义事件打开团队设置
            window.dispatchEvent(new CustomEvent('ai-open-team-settings', {
                detail: { workspaceId }
            }))
            return {
                handled: true,
                action: 'ui',
                message: '✅ 已打开团队设置',
            }
        }

        // 复制到剪贴板
        if (toolName === 'copyToClipboard') {
            const { text, showToast = true } = args as {
                text: string
                showToast?: boolean
            }
            navigator.clipboard.writeText(text).then(() => {
                if (showToast) {
                    window.dispatchEvent(new CustomEvent('ai-notification', {
                        detail: { type: 'success', title: '已复制到剪贴板', duration: DEFAULT_TOAST_DURATION_MS }
                    }))
                }
            }).catch(err => {
                console.error('复制失败:', err)
            })
            return {
                handled: true,
                action: 'ui',
                message: '✅ 已复制到剪贴板',
            }
        }

        // ============================================
        // Project Manager / Blueprint Planning
        // ============================================

        if (
            toolName === 'openBlueprint'
            || toolName === 'enterPlanningMode'
            || toolName === 'generateProjectPlan'
            || toolName === 'updateProjectBlueprint'
            || toolName === 'updateBlueprintStructure'
            || (GRANULAR_BLUEPRINT_TOOLS as readonly string[]).includes(toolName)
            || toolName === 'closeBlueprint'
        ) {
            if (isBlueprintOpenTool(toolName)) {
                ensurePlanningSessionFromToolArgs(args, '项目规划工作台已打开')
            }

            syncPlanningSessionFromToolResult(toolName, args, {
                success: true,
                data: args,
            })

            const messagesByTool: Record<string, string> = {
                openBlueprint: '📋 已打开项目规划工作台',
                enterPlanningMode: '📋 已打开项目规划工作台',
                generateProjectPlan: '📋 已生成项目蓝图',
                updateProjectBlueprint: '📋 已更新项目蓝图信息',
                updateBlueprintStructure: '📋 已更新项目结构',
                updateBlueprintPhase: '📋 已更新蓝图阶段',
                updateBlueprintTask: '📋 已更新蓝图任务',
                updateBlueprintSubtask: '📋 已更新蓝图子任务',
                addBlueprintPhase: '📋 已添加蓝图阶段',
                addBlueprintTask: '📋 已添加蓝图任务',
                addBlueprintSubtask: '📋 已添加蓝图子任务',
                moveBlueprintTask: '📋 已移动蓝图任务',
                deleteBlueprintPhase: '📋 已删除蓝图阶段',
                deleteBlueprintTask: '📋 已删除蓝图任务',
                deleteBlueprintSubtask: '📋 已删除蓝图子任务',
                closeBlueprint: args.mode === 'discard' ? '📋 已停止项目规划' : '📋 已暂停项目规划',
            }

            return {
                handled: true,
                action: toolName === 'closeBlueprint' ? 'ui' : 'enterPlanningMode',
                message: messagesByTool[toolName] || '📋 已更新项目蓝图',
                payload: args,
            }
        }

        // ============================================
        // Phase 4: 文档精准编辑
        // ============================================

        // 🆕 全能文档操作工具（核心工具）- 使用异步回调获取真实执行结果
        if (toolName === 'manipulateDocument') {
            // 兼容两种参数名称格式：
            // 1. 标准格式：content, targetText
            // 2. AI 可能使用的格式：replace, find
            const rawArgs = args as {
                action: 'overwrite' | 'insert' | 'replace'
                content?: string
                replace?: string  // AI 可能用 replace 代替 content
                scope?: 'selection' | 'first' | 'all'
                targetText?: string
                find?: string     // AI 可能用 find 代替 targetText
            }

            // 规范化参数名称
            const action = rawArgs.action
            const content = rawArgs.content || rawArgs.replace || ''
            const scope = rawArgs.scope
            const targetText = rawArgs.targetText || rawArgs.find

            // 先检查编辑器是否可用
            const editorState = getEditorState()
            if (!editorState) {
                return {
                    handled: true,
                    action: 'ui',
                    message: '⚠️ 编辑器未就绪，请先打开文档',
                    payload: { action, error: 'editor_not_ready' },
                }
            }

            const actionNames: Record<string, string> = {
                'overwrite': '重写文档',
                'insert': '插入内容',
                'replace': '替换内容',
            }
            const scopeNames: Record<string, string> = {
                'selection': '选区',
                'first': '首个匹配',
                'all': '全部',
            }
            const scopeInfo = action === 'replace' && scope ? ` (${scopeNames[scope] || scope})` : ''

            // 异步执行文档操作并等待结果
            emitManipulateDocumentWithCallback(
                { action, content, scope: scope || 'first', targetText },
                5000 // 5秒超时
            ).then(result => {
                if (!result.success) {
                    // 操作失败，发送通知
                    window.dispatchEvent(new CustomEvent('ai-notification', {
                        detail: {
                            type: 'warning',
                            title: '文档操作失败',
                            message: result.error || '未知错误',
                            duration: DEFAULT_TOAST_DURATION_MS
                        }
                    }))
                }
            })

            // 立即返回 pending 状态，让 UI 显示 "Editing..."
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已${actionNames[action] || '更新'}文档${scopeInfo}`,
                payload: { action, scope, contentLength: content.length },
            }
        }

        // 文档精准修改（兼容旧版）
        if (toolName === 'patchDocument') {
            const { strategy, target, content, matchCase } = args as {
                strategy: 'insert_after_heading' | 'search_and_replace' | 'append_to_section' | 'prepend_to_section'
                target: string
                content: string
                matchCase?: boolean
            }
            // 通过自定义事件传递精准编辑指令
            window.dispatchEvent(new CustomEvent('ai-patch-document', {
                detail: { strategy, target, content, matchCase }
            }))
            const strategyNames: Record<string, string> = {
                'insert_after_heading': '在标题后插入',
                'search_and_replace': '搜索替换',
                'append_to_section': '追加到章节',
                'prepend_to_section': '在章节开头插入',
            }
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已${strategyNames[strategy] || '修改'}文档内容`,
                payload: { strategy, target, content },
            }
        }

        // 🆕 精准补丁工具（模糊匹配 + Surgical Edit）
        if (toolName === 'applyPatch') {
            const { documentId, targetContext, replacement, matchThreshold = 0.6 } = args as {
                documentId: string
                targetContext: string
                replacement: string
                matchThreshold?: number
            }
            // 通过自定义事件传递精准补丁指令
            window.dispatchEvent(new CustomEvent('ai-apply-patch', {
                detail: { documentId, targetContext, replacement, matchThreshold }
            }))
            const preview = targetContext.length > 30 ? targetContext.slice(0, 30) + '...' : targetContext
            return {
                handled: true,
                action: 'ui',
                message: `✅ 已替换: "${preview}"`,
                payload: { documentId, targetContext, replacement },
            }
        }

        // 🆕 打开 Artifact 分屏视图 - 使用新的右侧面板
        if (toolName === 'openArtifact') {
            const { type, data, title } = args as {
                type: string
                data: unknown
                title?: string
            }

            const typeNames: Record<string, string> = {
                'research_report': '研究报告',
                'risk_report': '风险报告',
                'doc_outline': '文档大纲',
                'project_blueprint': '项目蓝图',
                'data_table': '数据表格',
                'chart': '图表',
            }

            // 🆕 risk_report 类型跳过右侧面板，由 tool-inline-renderer 在对话流中渲染
            if (type === 'risk_report') {
                return {
                    handled: true,
                    action: 'ui',
                    message: `📊 ${typeNames[type] || type}${title ? `: ${title}` : ''}`,
                    payload: { type, data, title },
                }
            }

            if (type === 'project_blueprint') {
                syncPlanningSessionFromToolResult(toolName, args, {
                    success: true,
                    data: { blueprint: data },
                })

                return {
                    handled: true,
                    action: 'enterPlanningMode',
                    message: `📋 已在左侧打开${typeNames[type] || type}${title ? `: ${title}` : ''}`,
                    payload: { type, data, title },
                }
            }

            // 其他类型使用 openRightPanel 在右侧打开 Artifact
            openRightPanel({
                type: 'artifact',
                artifactType: type,
                title: title || {
                    'research_report': '深度研究报告',
                    'doc_outline': '文档大纲',
                }[type] || 'Artifact',
                data: asWorkbenchData(data),
            })

            return {
                handled: true,
                action: 'ui',
                message: `📊 已在右侧面板打开${typeNames[type] || type}${title ? `: ${title}` : ''}`,
                payload: { type, data, title },
            }
        }

        // ============================================
        // Phase 5: 文档内容读取工具（doc-assistant 专用）
        // ============================================

        // 🆕 读取文档内容
        if (toolName === 'readDocumentContent') {
            const { scope = 'full', format = 'text' } = args as {
                scope?: 'full' | 'selection'
                format?: 'text' | 'html'
            }

            const editorState = getEditorState()
            if (!editorState) {
                return {
                    handled: true,
                    message: '⚠️ 编辑器未就绪，请先打开文档',
                    payload: { error: 'editor_not_ready' }
                }
            }

            let content: string
            if (scope === 'selection') {
                content = editorState.selectedText
                if (!content) {
                    return {
                        handled: true,
                        message: '⚠️ 未选中任何文本',
                        payload: { error: 'no_selection', content: '' }
                    }
                }
            } else {
                content = format === 'html' ? editorState.fullContent : editorState.plainText
            }

            return {
                handled: true,
                action: 'ui',
                message: `📄 已读取文档内容 (${content.length} 字符)`,
                payload: { content, charCount: content.length, scope, format }
            }
        }

        // 🆕 获取文档结构（Block + 大纲）
        if (toolName === 'getDocumentStructure') {
            const editorState = getEditorState()
            if (!editorState) {
                return {
                    handled: true,
                    message: '⚠️ 编辑器未就绪，请先打开文档',
                    payload: { error: 'editor_not_ready' }
                }
            }

            return {
                handled: true,
                action: 'ui',
                message: '📊 已获取文档结构',
                payload: {
                    structure: editorState.jsonContent,
                    outline: editorState.outline || [],
                    charCount: editorState.charCount,
                    isEmpty: editorState.isEmpty,
                }
            }
        }

        // ============================================
        // Agentic Loop: 计划与确认
        // ============================================

        // 创建执行计划
        if (toolName === 'createExecutionPlan') {
            const { goal, steps, estimatedTime } = args as {
                goal: string
                steps: Array<{
                    id: number
                    action: string
                    tool?: string
                    dependsOn?: number[]
                    requiresConfirmation?: boolean
                }>
                estimatedTime?: string
            }
            // 通过自定义事件传递执行计划
            window.dispatchEvent(new CustomEvent('ai-execution-plan', {
                detail: { goal, steps, estimatedTime, status: 'pending', currentStep: 0 }
            }))
            return {
                handled: true,
                action: 'ui',
                message: `📋 已创建执行计划：${goal}（${steps.length} 步骤）`,
                payload: { goal, steps },
            }
        }

        // 请求用户确认
        if (toolName === 'requestConfirmation') {
            const { pendingAction, reason, options } = args as {
                pendingAction?: string
                reason?: string
                options?: Array<{ label: string; value: string }>
            }
            // 通过自定义事件请求确认
            window.dispatchEvent(new CustomEvent('ai-request-confirmation', {
                detail: { action: pendingAction || args.action, reason, options }
            }))
            return {
                handled: true,
                action: 'ui',
                message: `⚠️ 需要确认：${pendingAction || args.action}`,
                payload: { pendingAction, reason, options },
            }
        }



        return { handled: false }
    }, [openRightPanel, router, updateProjectDraft])

    // 监听消息变化，执行工具调用
    // 关键：在 pending 状态就立即执行，不等待 result
    React.useEffect(() => {
        // 遍历所有消息，查找未处理的工具调用
        messages.forEach(message => {
            if (message.role !== 'assistant') return
            if (!message.toolInvocations || message.toolInvocations.length === 0) return

            message.toolInvocations.forEach(invocation => {
                // 生成唯一 ID 防止重复执行（只用 toolName + args，不用 state）
                const callId = `${message.id}-${invocation.toolName}-${JSON.stringify(invocation.args)}`

                // 检查是否已处理
                if (processedCallsRef.current.has(callId)) return

                // 只处理客户端工具 - 在 pending 状态就执行！
                if (CLIENT_SIDE_TOOLS.includes(invocation.toolName as ClientSideToolName)) {
                    console.log(`🚀 [ClientToolExecutor] Detected tool call: ${invocation.toolName}`, {
                        args: invocation.args,
                        state: invocation.state,
                        messageId: message.id,
                    })

                    // 立即标记为已处理，防止重复执行
                    processedCallsRef.current.add(callId)

                    // 使用 setTimeout 确保在下一个事件循环执行（避免 React 批量更新问题）
                    setTimeout(() => {
                        const result = executeClientTool(invocation.toolName, invocation.args)
                        if (result.handled) {
                            console.log(`✅ [ClientToolExecutor] Executed: ${invocation.toolName}`, result.message)
                            onToolExecuted?.(invocation.toolName, result)

                            // 🆕 更新消息的 toolInvocations 状态，将工具状态从 'pending' 更新为 'result'
                            if (setMessages) {
                                const markToolResult = () => {
                                    setMessages(prevMessages => prevMessages.map(m => {
                                        if (m.id !== message.id) return m
                                        if (!m.toolInvocations) return m

                                        return {
                                            ...m,
                                            toolInvocations: m.toolInvocations.map(t => {
                                                // 匹配工具调用（通过 toolName + args 匹配，因为客户端工具没有 toolCallId）
                                                const isMatch = t.toolName === invocation.toolName &&
                                                    JSON.stringify(t.args) === JSON.stringify(invocation.args)
                                                if (!isMatch) return t

                                                return {
                                                    ...t,
                                                    state: 'result' as const,
                                                    result: {
                                                        success: true,
                                                        message: result.message,
                                                        payload: result.payload,
                                                    }
                                                }
                                            })
                                        }
                                    }))
                                }

                                if (isBlueprintOpenTool(invocation.toolName)) {
                                    window.setTimeout(markToolResult, BLUEPRINT_OPEN_RESULT_DELAY_MS)
                                } else {
                                    markToolResult()
                                }
                            }
                        }
                    }, 0)
                }

                // 🆕 处理服务端工具的导航指令（如 createProject, createTask 返回的 navigation）
                if (invocation.state === 'result' && invocation.result) {
                    const resultCallId = `${callId}-result`
                    const isNewResult = !processedCallsRef.current.has(resultCallId)

                    const resultRecord = asToolResultRecord(invocation.result)
                    const resultData = asRecord(resultRecord?.data)
                    const refreshInfo = asRecord(resultData?._refresh)
                    const navigation = asRecord(resultRecord?.navigation) as NavigationRecord | null

                    if (isNewResult) {
                        processedCallsRef.current.add(resultCallId)
                        syncPlanningSessionFromToolResult(
                            invocation.toolName,
                            invocation.args,
                            invocation.result
                        )

                        if (isDevelopment()) {
                            console.debug(`[ClientToolExecutor] Tool result for ${invocation.toolName}:`, {
                                success: resultRecord?.success,
                                hasNavigation: !!navigation,
                                navigation,
                                refreshInfo,
                            })
                        }
                    }

                    // 🔄 处理刷新事件（从 data._refresh 中读取）
                    if (refreshInfo) {
                        const refreshCallId = `${callId}-refresh`
                        if (!processedCallsRef.current.has(refreshCallId)) {
                            processedCallsRef.current.add(refreshCallId)

                            if (refreshInfo.type === 'tasks') {
                                // 触发任务列表刷新事件
                                console.log(`🔄 [ClientToolExecutor] Dispatching ai-refresh-tasks event`)
                                window.dispatchEvent(new CustomEvent('ai-refresh-tasks', {
                                    detail: {
                                        projectId: refreshInfo.projectId,
                                        taskId: refreshInfo.taskId
                                    }
                                }))
                            }

                            if (refreshInfo.type === 'task') {
                                // 触发任务相关刷新事件（详情、列表、项目摘要）
                                console.log(`🔄 [ClientToolExecutor] Dispatching ai-refresh-task event for task:`, refreshInfo.taskId)
                                emitAiTaskMutationRefresh({
                                    taskId: typeof refreshInfo.taskId === 'string' ? refreshInfo.taskId : undefined,
                                    projectId: typeof refreshInfo.projectId === 'string' ? refreshInfo.projectId : undefined,
                                })
                            }

                            if (refreshInfo.type === 'project') {
                                // 触发项目刷新事件
                                console.log(`🔄 [ClientToolExecutor] Dispatching ai-refresh-project event`)
                                window.dispatchEvent(new CustomEvent('ai-refresh-project', {
                                    detail: { projectId: refreshInfo.projectId }
                                }))
                            }
                        }
                    }

                    if (navigation) {
                        const navCallId = `${callId}-navigation`
                        if (processedCallsRef.current.has(navCallId)) return

                        const nav = navigation
                        if (nav.action === 'navigate' && nav.target?.view) {
                            // 🆕 处理触发事件 (Trigger Event)
                            if (nav.triggerEvent) {
                                console.log(`⚡ [ClientToolExecutor] Triggering event:`, nav.triggerEvent)

                                // 通用事件触发
                                window.dispatchEvent(new CustomEvent(nav.triggerEvent.name, {
                                    detail: nav.triggerEvent.data
                                }))
                            }

                            // 1. 如果有 highlightTaskId，设置到 UI Store（用于任务列表高亮）
                            // 必须在检查是否跳转之前设置，因为即使在当前页面也需要触发高亮
                            if (nav.target.highlightTaskId) {
                                const { setHighlightTaskId } = useUIStore.getState()
                                setHighlightTaskId(nav.target.highlightTaskId)
                                console.log(`✨ [ClientToolExecutor] Set highlight task ID: ${nav.target.highlightTaskId}`)
                            }

                            // 2. 如果有 expandParentTaskId，设置到 UI Store（用于展开父任务）
                            if (nav.target.expandParentTaskId) {
                                const { setExpandParentTaskId } = useUIStore.getState()
                                setExpandParentTaskId(nav.target.expandParentTaskId)
                                console.log(`📂 [ClientToolExecutor] Set expand parent task ID: ${nav.target.expandParentTaskId}`)
                            }

                            // 检查是否已在目标页面
                            const currentParams = new URLSearchParams(window.location.search)
                            const currentView = currentParams.get('view')
                            const currentId = currentParams.get('id')

                            // 🆕 如果当前在文档详情页，跳过导航，避免打断用户的文档编辑操作
                            if (currentView === 'doc-detail') {
                                console.log(`[ClientToolExecutor] Currently in doc-detail view, skip navigation to preserve editing context`)
                                processedCallsRef.current.add(navCallId)
                                return
                            }

                            // 处理 ID 比较：URL 中的 null 和 nav 中的 undefined 都表示没有 ID
                            const navId = nav.target.id
                            const isSameId = (currentId ?? undefined) === navId

                            if (currentView === nav.target.view && isSameId) {
                                console.log(`[ClientToolExecutor] Already on target page, skip navigation`)
                                processedCallsRef.current.add(navCallId)
                                return
                            }

                            // 标记为已处理
                            processedCallsRef.current.add(navCallId)

                            // 构建目标路由并导航
                            const params = new URLSearchParams()
                            params.set('view', nav.target.view)
                            if (nav.target.id) params.set('id', nav.target.id)
                            if (nav.target.projectId) params.set('projectId', nav.target.projectId)

                            const targetRoute = `/dashboard?${params.toString()}`
                            console.log(`🧭 [ClientToolExecutor] Navigating to: ${targetRoute}`)

                            // 延迟导航，确保 AI 响应完成后再跳转
                            setTimeout(() => {
                                router.push(targetRoute)
                            }, 500)
                        } else if (nav.action === 'stay') {
                            // 🆕 处理 stay 导航模式：不进行页面跳转，UI 刷新由 _refresh 事件处理
                            processedCallsRef.current.add(navCallId)
                            console.log(`[ClientToolExecutor] Staying on current page, refresh handled by _refresh event`)
                        }
                    }
                }
            })
        })
    }, [messages, executeClientTool, onToolExecuted, router, setMessages])

    // 清理函数
    const clearProcessedCalls = React.useCallback(() => {
        processedCallsRef.current.clear()
    }, [])

    return {
        executeClientTool,
        clearProcessedCalls,
    }
}
